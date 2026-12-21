/**
 * Central configuration.
 *
 * Reads `.env` (if present) with a tiny hand-rolled parser so that the project
 * keeps a single npm dependency. Every setting has a safe offline default, so
 * the assistant boots and can be demonstrated without any API key at all.
 */
// Holds API keys: importing this file from a Client Component fails the build.
import 'server-only';
import path from 'node:path';

// Next.js loads .env files itself, so the hand-rolled loader from ass3 is gone.
export const ROOT = process.cwd();
// Vercel functions can only write to /tmp.
const DATA_DIR = process.env.VERCEL ? '/tmp/awaaz' : path.join(ROOT, 'data');

const env = (key, fallback = '') => (process.env[key] ?? '').trim() || fallback;
const bool = (key, fallback) => {
  const v = env(key);
  if (!v) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
};

const openaiKey = env('OPENAI_API_KEY');
const groqKey = env('GROQ_API_KEY');

/**
 * Resolve an `auto` provider setting into the best option actually available.
 */
function resolve(setting, candidates, fallback) {
  if (setting !== 'auto') return setting;
  for (const [name, available] of candidates) if (available) return name;
  return fallback;
}

const sttSetting = env('STT_PROVIDER', 'auto');
const nluSetting = env('NLU_PROVIDER', 'auto');
const ttsSetting = env('TTS_PROVIDER', 'auto');

export const config = {
  port: Number(env('PORT', '3000')),
  publicUrl: env('PUBLIC_URL', `http://localhost:${env('PORT', '3000')}`),
  currency: env('DEFAULT_CURRENCY', 'PKR'),
  logLevel: env('LOG_LEVEL', 'info'),

  stt: {
    provider: resolve(sttSetting, [['openai', !!openaiKey], ['groq', !!groqKey]], 'browser'),
    openaiModel: env('OPENAI_STT_MODEL', 'whisper-1'),
    groqModel: env('GROQ_STT_MODEL', 'whisper-large-v3'),
  },
  nlu: {
    provider: resolve(nluSetting, [['llm', !!openaiKey]], 'rules'),
    model: env('OPENAI_NLU_MODEL', 'gpt-4o-mini'),
  },
  tts: {
    provider: resolve(ttsSetting, [['openai', !!openaiKey]], 'none'),
    model: env('OPENAI_TTS_MODEL', 'gpt-4o-mini-tts'),
    voice: env('OPENAI_TTS_VOICE', 'alloy'),
  },

  keys: { openai: openaiKey, groq: groqKey },

  twilio: {
    accountSid: env('TWILIO_ACCOUNT_SID'),
    authToken: env('TWILIO_AUTH_TOKEN'),
    from: env('TWILIO_WHATSAPP_FROM', 'whatsapp:+14155238886'),
    validateSignature: bool('TWILIO_VALIDATE_SIGNATURE', true),
    get enabled() { return !!(this.accountSid && this.authToken); },
  },
  meta: {
    verifyToken: env('META_VERIFY_TOKEN', 'awaaz-verify-token'),
    accessToken: env('META_ACCESS_TOKEN'),
    phoneNumberId: env('META_PHONE_NUMBER_ID'),
    appSecret: env('META_APP_SECRET'),
    get enabled() { return !!(this.accessToken && this.phoneNumberId); },
  },

  store: {
    driver: 'json',
    jsonFile: path.join(DATA_DIR, 'awaaz.json'),
  },

  paths: {
    root: ROOT,
    data: DATA_DIR,
    media: path.join(DATA_DIR, 'media'),
  },
};

/** True when nothing external is configured - used to show the demo banner. */
export const isOfflineDemo = !openaiKey && !groqKey;

export default config;
