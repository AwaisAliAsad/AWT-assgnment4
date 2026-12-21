/**
 * Speech-to-text.
 *
 * Providers, in order of preference:
 *   openai  - Whisper via the OpenAI API (best multilingual accuracy)
 *   groq    - whisper-large-v3 on Groq (fast, generous free tier)
 *   browser - the client already transcribed it (Web Speech API in the
 *             simulator); we simply pass the text through
 *   mock    - deterministic stub for tests
 *
 * All providers return the same shape so the orchestrator never branches.
 */
import config from '../config.js';
import logger from '../util/logger.js';

/** @typedef {{text:string, language:string|null, provider:string, durationMs:number}} Transcript */

async function transcribeOpenAICompatible({ audio, filename, mimeType, endpoint, apiKey, model, languageHint }) {
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mimeType || 'audio/ogg' }), filename || 'voice.ogg');
  form.append('model', model);
  form.append('response_format', 'verbose_json');
  // Whisper does well on this region's languages when nudged with a prompt.
  form.append('prompt', 'Pakistani shopkeeper dictating sales, purchases, stock and accounts. '
    + 'Languages: Urdu, Pashto, Punjabi, Sindhi, Saraiki, Balochi, Hindi, English.');
  if (languageHint) form.append('language', languageHint);

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) throw new Error(`STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  return { text: (json.text ?? '').trim(), language: json.language ?? null };
}

/**
 * Transcribe a voice note.
 * @param {{audio?:Buffer, mimeType?:string, filename?:string, text?:string, languageHint?:string}} input
 * @returns {Promise<Transcript>}
 */
export async function transcribe(input = {}) {
  const started = Date.now();
  const provider = input.provider ?? config.stt.provider;

  // The client did the recognition (browser simulator, or a text message).
  if (input.text && (provider === 'browser' || !input.audio)) {
    return { text: input.text.trim(), language: input.languageHint ?? null, provider: 'browser', durationMs: 0 };
  }

  try {
    if (provider === 'openai' && config.keys.openai) {
      const r = await transcribeOpenAICompatible({
        ...input,
        endpoint: 'https://api.openai.com/v1/audio/transcriptions',
        apiKey: config.keys.openai,
        model: config.stt.openaiModel,
      });
      return { ...r, provider: 'openai', durationMs: Date.now() - started };
    }
    if (provider === 'groq' && config.keys.groq) {
      const r = await transcribeOpenAICompatible({
        ...input,
        endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
        apiKey: config.keys.groq,
        model: config.stt.groqModel,
      });
      return { ...r, provider: 'groq', durationMs: Date.now() - started };
    }
  } catch (err) {
    logger.warn('STT failed:', err.message);
    if (input.text) {
      return { text: input.text.trim(), language: null, provider: 'fallback-text', durationMs: Date.now() - started };
    }
    return { text: '', language: null, provider: 'failed', error: err.message, durationMs: Date.now() - started };
  }

  // No speech provider available.
  return {
    text: (input.text ?? '').trim(),
    language: input.languageHint ?? null,
    provider: input.text ? 'passthrough' : 'unavailable',
    durationMs: Date.now() - started,
  };
}

export default transcribe;
