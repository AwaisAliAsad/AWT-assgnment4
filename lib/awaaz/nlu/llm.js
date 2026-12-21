/**
 * LLM-backed understanding (optional).
 *
 * When an OpenAI key is configured the model does the heavy lifting for
 * free-form sentences; the rule engine stays as the safety net. The prompt
 * forces a strict JSON shape identical to the rule engine's output so the rest
 * of the pipeline cannot tell which brain answered.
 */
import config from '../config.js';
import logger from '../util/logger.js';
import { INTENT_NAMES } from '../domain/intents.js';

const SYSTEM_PROMPT = `You convert a Pakistani shopkeeper's spoken instruction into a structured business command.

The speaker may use Urdu, Pashto, Punjabi, Sindhi, Saraiki, Balochi, Hindi or English, in native script or roman transliteration, and may mix them freely.

Return ONLY a JSON object with this exact shape:
{
  "intent": one of ${JSON.stringify(INTENT_NAMES)},
  "confidence": 0..1,
  "language": ISO code - one of "ur","ps","pa","sd","skr","bal","hi","en",
  "slots": {
    "product": string|null,      // item name exactly as spoken
    "qty": number|null,          // quantity, numerals only
    "unit": one of "kg","g","l","ml","packet","dozen","piece","bag","carton","box","bottle","tin","meter","bundle","maund","unit"|null,
    "unitPrice": number|null,    // price per unit
    "amount": number|null,       // total money for the transaction
    "party": string|null,        // customer or supplier name
    "partyKind": "customer"|"supplier"|null,
    "paymentMode": "cash"|"credit"|null,
    "period": "today"|"yesterday"|"week"|"month"|"all"|null,
    "label": string|null         // short description for an expense/income
  }
}

Rules:
- Convert spoken numbers to digits ("aik hazar aath sau" -> 1800, "ڈیڑھ" -> 1.5).
- If quantity and unit price are both present, set amount = qty * unitPrice.
- "udhaar"/"ادھار"/"khata" means paymentMode "credit".
- Never invent a value you did not hear: leave it null so the assistant can ask.
- Set confidence below 0.4 when the instruction is genuinely ambiguous.
- Output JSON only, no prose, no markdown fences.`;

/**
 * @returns {Promise<object|null>} understanding, or null if the call failed.
 */
export async function understandWithLLM(text, { signal } = {}) {
  if (!config.keys.openai) return null;
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.keys.openai}`,
      },
      body: JSON.stringify({
        model: config.nlu.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
      }),
    });
    if (!res.ok) {
      logger.warn('LLM NLU failed', res.status, (await res.text()).slice(0, 200));
      return null;
    }
    const json = await res.json();
    const parsed = JSON.parse(json.choices?.[0]?.message?.content ?? '{}');
    if (!parsed.intent || !INTENT_NAMES.includes(parsed.intent)) return null;
    return {
      intent: parsed.intent,
      confidence: Number(parsed.confidence ?? 0.7),
      language: parsed.language ?? 'ur',
      slots: { bareValue: null, ...(parsed.slots ?? {}) },
      engine: 'llm',
    };
  } catch (err) {
    logger.warn('LLM NLU error:', err.message);
    return null;
  }
}

export default understandWithLLM;
