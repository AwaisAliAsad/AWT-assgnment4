/**
 * Text-to-speech for the spoken reply.
 *
 * With an OpenAI key the reply is synthesised server-side and sent back as a
 * WhatsApp voice note. Without a key the pipeline returns `null` and the reply
 * goes out as text - the browser simulator then speaks it locally with the Web
 * Speech API, so the voice-in / voice-out demo still works offline.
 */
import fs from 'node:fs';
import path from 'node:path';
import config from '../config.js';
import logger from '../util/logger.js';
import { shortId } from '../util/id.js';
import { LANGUAGES } from '../nlu/lexicon.js';

/** @returns {Promise<{url:string, file:string, mimeType:string}|null>} */
export async function synthesize(text, { language = 'ur' } = {}) {
  if (!text || config.tts.provider === 'none' || !config.keys.openai) return null;
  try {
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.keys.openai}`,
      },
      body: JSON.stringify({
        model: config.tts.model,
        voice: config.tts.voice,
        input: text,
        response_format: 'opus',
        instructions: `Speak naturally in ${LANGUAGES[language]?.name ?? 'Urdu'}, warm and clear, as if talking to a shopkeeper.`,
      }),
    });
    if (!res.ok) throw new Error(`TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);

    fs.mkdirSync(config.paths.media, { recursive: true });
    const name = `${shortId('REPLY')}.ogg`;
    const file = path.join(config.paths.media, name);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    return { url: `${config.publicUrl}/media/${name}`, file, mimeType: 'audio/ogg' };
  } catch (err) {
    logger.warn('TTS failed:', err.message);
    return null;
  }
}

export default synthesize;
