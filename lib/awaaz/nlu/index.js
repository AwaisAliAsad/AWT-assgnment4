/**
 * Understanding facade.
 *
 * Strategy:
 *   1. If an LLM is configured, ask it first (best at free-form speech).
 *   2. Always run the rule engine too - it is instant and offline.
 *   3. Take the LLM result when it is confident, otherwise the rules result,
 *      and backfill any slot the winner left empty from the other.
 *
 * This keeps the assistant useful with no API key at all, which is how the
 * project is demonstrated.
 */
import config from '../config.js';
import logger from '../util/logger.js';
import { understand as understandWithRules } from './rules.js';
import { understandWithLLM } from './llm.js';
import { detectLanguage } from './lexicon.js';

const SLOT_KEYS = ['product', 'productKey', 'qty', 'unit', 'unitPrice', 'amount', 'party',
  'partyKind', 'paymentMode', 'period', 'label', 'bareValue'];

function mergeSlots(primary = {}, secondary = {}) {
  const out = { ...primary };
  for (const key of SLOT_KEYS) {
    if (out[key] == null && secondary[key] != null) out[key] = secondary[key];
  }
  if (out.qty != null && out.unitPrice != null && out.amount == null) {
    out.amount = Math.round(out.qty * out.unitPrice * 100) / 100;
  }
  return out;
}

/**
 * @param {string} text
 * @param {{knownProducts?: Array}} options
 */
export async function understand(text, options = {}) {
  const rules = understandWithRules(text, options);

  if (config.nlu.provider !== 'llm') return rules;

  const llm = await understandWithLLM(text, options);
  if (!llm) {
    logger.debug('NLU: falling back to rules');
    return { ...rules, engine: 'rules(fallback)' };
  }

  // Prefer whichever brain is more sure, but never lose a slot the other found.
  const llmWins = llm.confidence >= rules.confidence;
  const winner = llmWins ? llm : rules;
  const other = llmWins ? rules : llm;
  return {
    ...winner,
    slots: mergeSlots(winner.slots, other.slots),
    language: winner.language ?? detectLanguage(text),
    engine: `${winner.engine}+${other.engine}`,
    alternatives: { llm: { intent: llm.intent, confidence: llm.confidence }, rules: { intent: rules.intent, confidence: rules.confidence } },
  };
}

export { understandWithRules };
export default understand;
