/**
 * Clarification loop.
 *
 * The problem statement is explicit: "If a request is unclear, it should ask
 * for clarification instead of recording an incorrect transaction." This
 * module decides when to ask, remembers what was asked, and merges the
 * owner's answer back into the half-built intent.
 */
import { spec } from '../domain/intents.js';
import { tokenize } from '../nlu/numbers.js';

/** Below this the assistant confirms before writing to the books. */
export const CONFIRM_THRESHOLD = 0.35;
export const MAX_ATTEMPTS = 2;

const YES = new Set(['haan', 'han', 'ha', 'hanji', 'jee', 'ji', 'jihan', 'yes', 'y', 'ok', 'okay',
  'theek', 'thik', 'sahi', 'bilkul', 'done', 'confirm', 'karo', 'kardo',
  'ہاں', 'جی', 'جی_ہاں', 'ٹھیک', 'صحیح', 'بالکل', 'درست', 'हाँ', 'हां', 'जी', 'ਹਾਂ',
  'هو', 'آو', 'ها', 'آهي', 'بلې']);
const NO = new Set(['nahi', 'nahin', 'nai', 'na', 'no', 'n', 'ghalat', 'galat', 'cancel', 'rehne',
  'نہیں', 'نہ', 'ناں', 'غلط', 'منسوخ', 'नहीं', 'ना', 'ਨਹੀਂ', 'نه', 'نا']);

export const isYes = (text) => tokenize(text).some((t) => YES.has(t));
export const isNo = (text) => tokenize(text).some((t) => NO.has(t));

/** Slot -> question key asked for it. */
const QUESTION_FOR = {
  product: 'ask_product',
  qty: 'ask_qty',
  amount: 'ask_amount',
  unitPrice: 'ask_price',
  party: 'ask_party',
};

/**
 * Which required slots are still empty?
 * `softRequired` slots (like the money on a sale) are only asked for when the
 * assistant cannot derive them from the catalogue.
 */
export function missingSlots(intent, slots, { knownPrice = null } = {}) {
  const rules = spec(intent);
  const missing = rules.required.filter((key) => slots[key] == null || slots[key] === '');

  for (const key of rules.softRequired) {
    if (slots[key] != null) continue;
    if (key === 'amount') {
      // Price can come from the slot, or from what this product last sold for.
      if (slots.unitPrice != null || knownPrice != null) continue;
      missing.push('unitPrice');
    } else {
      missing.push(key);
    }
  }
  return [...new Set(missing)];
}

/** Build the pending-question state stored against the conversation. */
export function buildPending(intent, slots, missing, { attempts = 0, language = 'ur' } = {}) {
  return {
    kind: 'slot',
    intent,
    slots,
    missing,
    asked: missing[0] ?? null,
    question: QUESTION_FOR[missing[0]] ?? 'ask_generic',
    attempts,
    language,
    createdAt: new Date().toISOString(),
  };
}

export function buildConfirmation(intent, slots, { language = 'ur', attempts = 0 } = {}) {
  return {
    kind: 'confirm',
    intent,
    slots,
    missing: [],
    asked: 'confirm',
    question: 'confirm_action',
    attempts,
    language,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Merge the owner's answer into the pending intent.
 *
 * The answer is usually terse ("180", "cheeni", "Ali"), so the slot that was
 * asked for is filled from whatever the NLU could pull out of it.
 */
export function mergeAnswer(pending, understanding) {
  const slots = { ...pending.slots };
  const incoming = understanding.slots ?? {};
  const asked = pending.asked;

  const numericAnswer = incoming.bareValue
    ?? incoming.qty ?? incoming.amount ?? incoming.unitPrice ?? null;

  // Guard against reading the wrong kind of answer. "دو کلو" replying to
  // "what rate?" is a quantity - the owner is correcting the question, not
  // quoting a price - so it must never land in a money slot.
  const answeredWithQuantity = incoming.qty != null && incoming.unit != null
    && incoming.unitPrice == null && incoming.amount == null;
  if ((asked === 'unitPrice' || asked === 'amount') && answeredWithQuantity) {
    slots.qty = incoming.qty;
    slots.unit = incoming.unit;
    return slots;
  }

  switch (asked) {
    case 'qty':
      if (numericAnswer != null) slots.qty = numericAnswer;
      if (incoming.unit) slots.unit = incoming.unit;
      break;
    case 'amount':
      if (numericAnswer != null) slots.amount = numericAnswer;
      break;
    case 'unitPrice':
      if (numericAnswer != null) slots.unitPrice = numericAnswer;
      break;
    case 'product':
      if (incoming.product) {
        slots.product = incoming.product;
        slots.productKey = incoming.productKey ?? null;
        if (incoming.unit) slots.unit = incoming.unit;
      }
      break;
    case 'party':
      if (incoming.party) slots.party = incoming.party;
      break;
    default:
      break;
  }

  // Anything else the answer happened to contain is useful too - except the
  // money slot we did *not* ask about. "180 rupay" answering "what rate?" is a
  // rate, never a 180-rupee total, and letting it backfill `amount` would
  // silently record the wrong figure.
  const ambiguous = { unitPrice: 'amount', amount: 'unitPrice', qty: 'amount' };
  const skip = new Set([asked, ambiguous[asked]].filter(Boolean));
  for (const key of ['qty', 'unit', 'unitPrice', 'amount', 'product', 'productKey', 'party', 'paymentMode']) {
    if (skip.has(key)) continue;
    if (slots[key] == null && incoming[key] != null) slots[key] = incoming[key];
  }

  if (slots.qty != null && slots.unitPrice != null) {
    slots.amount = Math.round(slots.qty * slots.unitPrice * 100) / 100;
  }
  return slots;
}

/**
 * Should a fresh message abandon the pending question?
 * A clearly-understood new instruction wins; a terse answer does not.
 */
export function supersedesPending(pending, understanding, rawText) {
  if (!pending) return false;
  if (understanding.intent === 'undo_last') return true;

  const pendProduct = pending.slots?.product;
  const nowProduct = understanding.slots?.product;
  const pendKey = pending.slots?.productKey ?? null;
  const nowKey = understanding.slots?.productKey ?? null;

  // Naming a *different* item always starts over, however short the message:
  // "چاول بیچے ہیں" while we are still asking about sugar is a new
  // instruction, not an answer. Matching canonical keys mean the same item
  // under another name ("cheeni" / "چینی"), which is an answer.
  const sameItem = pendKey && nowKey && pendKey === nowKey;
  if (pendProduct && nowProduct && !sameItem
    && String(pendProduct).toLowerCase() !== String(nowProduct).toLowerCase()
    && understanding.confidence >= 0.35) {
    return true;
  }

  const tokens = tokenize(rawText);
  if (tokens.length <= 4) return false;          // terse replies are answers
  if (understanding.confidence < 0.5) return false;
  return understanding.intent !== pending.intent;
}

export default {
  missingSlots, buildPending, buildConfirmation, mergeAnswer,
  supersedesPending, isYes, isNo, CONFIRM_THRESHOLD, MAX_ATTEMPTS,
};
