import { transcribe } from '@/lib/awaaz/pipeline/stt.js';
import { limitOr429 } from '@/lib/rateLimit.js';

const MAX_BYTES = 5 * 1024 * 1024;

// Speech-to-text runs here so the Whisper key never reaches the browser.
export async function POST(request) {
  const limited = limitOr429(request, 'transcribe', { limit: 10, windowMs: 60_000 });
  if (limited) return limited;

  const form = await request.formData().catch(() => null);
  const audio = form?.get('audio');
  if (!(audio instanceof Blob) || !audio.type.startsWith('audio/') || audio.size > MAX_BYTES) {
    return Response.json({ error: 'an audio file up to 5 MB is required' }, { status: 400 });
  }
  const result = await transcribe({
    audio: Buffer.from(await audio.arrayBuffer()),
    mimeType: audio.type, filename: 'voice.webm',
  });
  return Response.json({ text: result.text });
}
