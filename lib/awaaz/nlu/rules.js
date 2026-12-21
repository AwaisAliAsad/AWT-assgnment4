/**
 * Rule-based natural-language understanding.
 *
 * This is the offline brain of the assistant: it turns a free-form spoken
 * sentence in any of the supported languages into a structured intent with
 * slots, without needing an LLM or an internet connection. When an LLM key is
 * configured the LLM runs first and this engine becomes the fallback - so the
 * product keeps working when the network or the API budget does not.
 *
 * Pipeline:  tokenize -> detect language -> score intents -> fill slots
 */
import { tokenize, extractNumbers, isNumberToken } from './numbers.js';
import { spec as intentSpec } from '../domain/intents.js';
import {
  detectLanguage, INTENT_KEYWORDS, isUnitToken, normalizeUnit, lookupProduct,
  STRICT_MONEY_WORDS, MONEY_WORDS, RATE_MARKERS, CREDIT_WORDS, CASH_WORDS,
  PARTY_MARKERS, SUPPLIER_WORDS, CUSTOMER_WORDS, periodFor, STOPWORDS, VERB_TOKENS,
  EXPENSE_CATEGORIES,
} from './lexicon.js';

/* ------------------------------------------------------------------ *
 * Intent scoring
 * ------------------------------------------------------------------ */

function scoreIntents(tokens) {
  const scores = {};
  for (const [intent, groups] of Object.entries(INTENT_KEYWORDS)) {
    let total = 0;
    for (const [weight, words] of Object.entries(groups)) {
      const set = new Set(words);
      for (const t of tokens) if (set.has(t)) total += Number(weight);
    }
    if (total > 0) scores[intent] = total;
  }
  return scores;
}

/**
 * Context-sensitive corrections. Keyword counting alone cannot tell
 * "cheeni kitni hai" (stock query) from "aaj kitni sale hui" (report), so a
 * few structural signals nudge the winner.
 */
function disambiguate(scores, ctx) {
  const bump = (intent, by) => { scores[intent] = (scores[intent] ?? 0) + by; };
  const { hasProduct, hasPeriod, hasMoney, hasQty, hasCredit, hasParty } = ctx;

  if (hasProduct) {
    for (const i of ['record_sale', 'record_purchase', 'add_stock', 'check_stock', 'set_price']) {
      if (scores[i]) bump(i, 1.5);
    }
  } else {
    // No product named: a question is far more likely to be about the books.
    for (const i of ['report_summary', 'report_sales', 'report_profit', 'check_dues']) {
      if (scores[i]) bump(i, 1.5);
    }
    if (scores.check_stock) bump('check_stock', -1.5);
  }

  if (hasPeriod && !hasQty) {
    for (const i of ['report_summary', 'report_sales', 'report_profit']) if (scores[i]) bump(i, 1.5);
  }
  if (hasMoney && !hasProduct) {
    for (const i of ['record_expense', 'record_income', 'record_payment_in']) if (scores[i]) bump(i, 1);
  }
  // "Ali ko 2 kilo chawal udhaar diye" - a credit *sale*, not a dues query.
  if (hasCredit && hasProduct && hasQty) {
    bump('record_sale', 3);
    bump('check_dues', -2);
  }
  if (hasCredit && hasParty && hasMoney && !hasProduct) {
    bump('record_payment_in', 1);
  }
  return scores;
}

/* ------------------------------------------------------------------ *
 * Slot extraction helpers
 * ------------------------------------------------------------------ */

const near = (tokens, i, offset) => tokens[i + offset] ?? '';

/** Does a rate marker follow within the next few tokens? */
function hasRateMarkerAfter(tokens, index, span = 4) {
  for (let i = index; i <= index + span && i < tokens.length; i += 1) {
    if (RATE_MARKERS.has(tokens[i])) return true;
  }
  return false;
}

/**
 * Classify every number in the sentence as a quantity, a per-unit rate or a
 * plain money amount, using the words immediately around it.
 */
function classifyNumbers(tokens, numbers) {
  const out = [];
  for (const n of numbers) {
    const after1 = near(tokens, n.end, 0);
    const after2 = near(tokens, n.end, 1);
    const before1 = n.start > 0 ? tokens[n.start - 1] : '';

    const unitAfter = isUnitToken(after1) ? normalizeUnit(after1) : null;
    const moneyAfter = STRICT_MONEY_WORDS.has(after1);
    const moneyBefore = STRICT_MONEY_WORDS.has(before1);

    let role = 'unknown';
    let unit = null;

    if (unitAfter && !moneyBefore) {
      role = 'qty';
      unit = unitAfter;
    } else if (moneyAfter || moneyBefore) {
      // "180 rupay kilo ke hisaab se" / "180 rupay per kg" => a rate.
      const unitFollows = isUnitToken(after2) ? normalizeUnit(after2) : null;
      if (unitFollows || hasRateMarkerAfter(tokens, n.end, 4)) {
        role = 'rate';
        unit = unitFollows;
      } else {
        role = 'amount';
      }
    } else if (RATE_MARKERS.has(after1)) {
      role = 'rate';
    }

    out.push({ ...n, role, unit });
  }

  // Fallback shaping when the sentence was terse ("10 cheeni 180").
  const unknowns = out.filter((n) => n.role === 'unknown');
  if (unknowns.length === 2 && !out.some((n) => n.role === 'qty')) {
    unknowns[0].role = 'qty';
    unknowns[1].role = 'rate';
  } else if (unknowns.length === 1 && !out.some((n) => n.role !== 'unknown')) {
    unknowns[0].role = 'quantity_or_amount';
  }
  return out;
}

/** True when a token could stand for a product or a person's name. */
function isNameCandidate(token) {
  if (!token || token.length < 2) return false;
  if (STOPWORDS.has(token) || VERB_TOKENS.has(token)) return false;
  if (isNumberToken(token) || isUnitToken(token)) return false;
  if (MONEY_WORDS.has(token) || RATE_MARKERS.has(token)) return false;
  if (CREDIT_WORDS.has(token) || CASH_WORDS.has(token)) return false;
  if (PARTY_MARKERS.has(token) || periodFor(token)) return false;
  if (SUPPLIER_WORDS.has(token) || CUSTOMER_WORDS.has(token)) return false;
  return true;
}

/**
 * Find the product being talked about.
 * Known catalogue words win; otherwise the most plausible free noun is used,
 * so the shopkeeper's own product names ("surf excel", "mobile card") work.
 */
function extractProduct(tokens, numbers, knownProducts = [], excludeIndex = -1) {
  // 1. catalogue hit
  for (let i = 0; i < tokens.length; i += 1) {
    if (i === excludeIndex) continue;
    const hit = lookupProduct(tokens[i]);
    if (hit) return { raw: tokens[i], key: hit.key, unit: hit.unit, source: 'lexicon', index: i };
  }
  // 2. an existing product of this shop (handles custom names + typos)
  const lower = tokens.join(' ');
  for (const p of knownProducts) {
    const name = String(p.name).toLowerCase();
    if (name && lower.includes(name)) {
      const index = tokens.indexOf(name.split(' ')[0]);
      return { raw: name, key: p.canonical_key, unit: p.unit, source: 'catalog', index };
    }
  }
  // 3. free noun, preferring the token right after a quantity
  const qty = numbers.find((n) => n.role === 'qty');
  const order = [];
  if (qty) {
    const afterUnit = qty.end + (isUnitToken(tokens[qty.end]) ? 1 : 0);
    for (let i = afterUnit; i < tokens.length; i += 1) order.push(i);
    for (let i = qty.start - 1; i >= 0; i -= 1) order.push(i);
  } else {
    for (let i = 0; i < tokens.length; i += 1) order.push(i);
  }
  for (const i of order) {
    if (i === excludeIndex) continue;
    if (isNameCandidate(tokens[i])) {
      // Join an adjacent second noun ("cold drink", "surf excel").
      const next = tokens[i + 1];
      const raw = isNameCandidate(next) && !lookupProduct(next) ? `${tokens[i]} ${next}` : tokens[i];
      return { raw, key: null, unit: null, source: 'freeform', index: i };
    }
  }
  return null;
}

/**
 * Find a person's name. Urdu/Punjabi/Sindhi mark the role with a postposition
 * ("Ali ko" = to Ali, "Ali se" = from Ali), which also tells us the direction
 * of money.
 */
function extractParty(tokens, productIndex) {
  for (let i = 1; i < tokens.length; i += 1) {
    if (!PARTY_MARKERS.has(tokens[i])) continue;
    const candidate = tokens[i - 1];
    if (i - 1 === productIndex) continue;
    if (!isNameCandidate(candidate)) continue;
    if (lookupProduct(candidate)) continue;
    return { name: candidate, marker: tokens[i], index: i - 1 };
  }
  // "supplier ko 5000 diye" - the role word itself becomes the party label.
  for (let i = 0; i < tokens.length; i += 1) {
    if (SUPPLIER_WORDS.has(tokens[i])) return { name: tokens[i], marker: 'role', index: i, kind: 'supplier' };
    if (CUSTOMER_WORDS.has(tokens[i])) return { name: tokens[i], marker: 'role', index: i, kind: 'customer' };
  }
  return null;
}

/** Restore the original casing/spelling of a token for display. */
function originalForm(rawText, token) {
  const words = String(rawText).split(/\s+/);
  const found = words.find((w) => w.toLowerCase().replace(/[.,،۔?!؟:;]/g, '') === token);
  return found ? found.replace(/[.,،۔?!؟:;]/g, '') : token;
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

/**
 * Understand a message.
 * @param {string} text        transcribed utterance
 * @param {object} options     { knownProducts, knownParties }
 * @returns {{intent:string, confidence:number, language:string, slots:object, tokens:string[]}}
 */
export function understand(text, options = {}) {
  const { knownProducts = [] } = options;
  const tokens = tokenize(text);
  const language = detectLanguage(text, tokens);

  if (!tokens.length) {
    return { intent: 'unknown', confidence: 0, language, slots: {}, tokens, engine: 'rules' };
  }

  const rawNumbers = extractNumbers(tokens);
  const numbers = classifyNumbers(tokens, rawNumbers);

  // Party is resolved first: "Ali ko ..." must not let "Ali" be mistaken for
  // a product name further down.
  const party = extractParty(tokens, -1);
  const product = extractProduct(tokens, numbers, knownProducts, party?.index ?? -1);

  const qtyNum = numbers.find((n) => n.role === 'qty');
  const rateNum = numbers.find((n) => n.role === 'rate');
  const amountNum = numbers.find((n) => n.role === 'amount');
  const looseNum = numbers.find((n) => n.role === 'quantity_or_amount');

  const hasCredit = tokens.some((t) => CREDIT_WORDS.has(t));
  const hasCash = tokens.some((t) => CASH_WORDS.has(t));
  const periodToken = tokens.map(periodFor).find(Boolean) ?? null;

  const ctx = {
    hasProduct: !!product && product.source !== 'freeform',
    hasFreeProduct: !!product,
    hasPeriod: !!periodToken,
    hasMoney: !!(rateNum || amountNum) || tokens.some((t) => STRICT_MONEY_WORDS.has(t)),
    hasQty: !!qtyNum,
    hasCredit,
    hasParty: !!party,
  };

  const baseScores = scoreIntents(tokens);
  // "bijli", "kiraya", "petrol" ... are expense categories, not verbs.
  const categoryHit = tokens.find((t) => EXPENSE_CATEGORIES.has(t)) ?? null;
  if (categoryHit) baseScores.record_expense = (baseScores.record_expense ?? 0) + 2;

  const scores = disambiguate(baseScores, ctx);
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [bestIntent, bestScore] = ranked[0] ?? [null, 0];
  const secondScore = ranked[1]?.[1] ?? 0;

  let intent = bestScore > 0 ? bestIntent : 'unknown';
  let confidence = bestScore > 0 ? Math.min(0.98, bestScore / (bestScore + secondScore + 2)) : 0;

  if (intent === 'unknown' && qtyNum && ctx.hasFreeProduct) {
    // Quantity + product but no verb: most likely a sale, but far from certain,
    // so hand it to the clarification layer rather than guessing silently.
    intent = 'record_sale';
    confidence = 0.25;
  }

  const rules = intentSpec(intent);

  // A short message that is essentially just a number is nearly always an
  // answer to a question the assistant itself asked.
  const bareValue = tokens.length <= 4 && rawNumbers.length === 1 && !ctx.hasProduct
    ? rawNumbers[0].value : null;

  let qty = qtyNum?.value ?? null;
  let amount = amountNum?.value ?? null;
  let unitPrice = rateNum?.value ?? null;

  if (looseNum) {
    if (['record_sale', 'record_purchase', 'add_stock', 'check_stock'].includes(intent)) {
      qty ??= looseNum.value;
    } else if (intent === 'set_price') {
      unitPrice ??= looseNum.value;
    } else {
      amount ??= looseNum.value;
    }
  }
  // "cheeni ka rate 200 rakho" - the money figure *is* the price.
  if (intent === 'set_price' && unitPrice == null && amount != null) {
    unitPrice = amount;
    amount = null;
  }

  let partyKind = party?.kind ?? null;
  if (!partyKind && party) {
    partyKind = ['record_purchase', 'record_payment_out'].includes(intent) ? 'supplier' : 'customer';
  }
  // "Ali se 500 rupay mile" - money came *from* Ali, so he is paying us back.
  if (intent === 'record_payment_in' && party?.marker && ['ko', 'کو', 'को'].includes(party.marker)) {
    partyKind = 'supplier';
    intent = 'record_payment_out';
  }

  // Intents that do not deal in goods must not carry a product slot; the noun
  // they picked up is a *label* instead ("bijli ka bill" -> label "bijli").
  let productSlot = null;
  let label = null;
  if (product) {
    const display = product.source === 'lexicon' ? product.raw : originalForm(text, product.raw.split(' ')[0]);
    if (rules.usesProduct) productSlot = product.raw === display ? product.raw : display;
  }
  // A free-text description is only meaningful on a cash-book entry.
  if (['record_expense', 'record_income'].includes(intent)) {
    label = categoryHit ?? (product?.source === 'freeform' ? product.raw : null);
  }

  const slots = {
    product: productSlot,
    productKey: rules.usesProduct ? (product?.key ?? null) : null,
    productSource: rules.usesProduct ? (product?.source ?? null) : null,
    // `unknown` covers terse replies to our own questions ("دو کلو"), so the
    // quantity must survive even without a classified intent.
    qty: rules.usesProduct || ['check_stock', 'unknown'].includes(intent) ? qty : null,
    unit: qtyNum?.unit ?? (rules.usesProduct ? product?.unit ?? null : null),
    unitPrice,
    rateUnit: rateNum?.unit ?? null,
    amount,
    label,
    party: rules.usesParty && party ? originalForm(text, party.name) : null,
    partyKind: rules.usesParty ? partyKind : null,
    paymentMode: hasCredit ? 'credit' : hasCash ? 'cash' : null,
    period: periodToken,
    bareValue,
  };

  // Derived: total = quantity x unit price.
  if (slots.qty != null && slots.unitPrice != null && slots.amount == null) {
    slots.amount = Math.round(slots.qty * slots.unitPrice * 100) / 100;
    slots.amountDerived = true;
  }

  return { intent, confidence, language, slots, tokens, engine: 'rules', scores };
}

export default understand;
