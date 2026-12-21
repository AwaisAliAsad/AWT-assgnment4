import { getStore } from '@/lib/awaaz/db/index.js';
import { handleMessage } from '@/lib/awaaz/pipeline/orchestrator.js';
import { messageSchema, parseJson, serverError } from '@/lib/validation.js';
import { limitOr429 } from '@/lib/rateLimit.js';

export async function POST(request) {
  // 10 messages a minute per client: stops scripted floods of the NLU and Whisper.
  const limited = limitOr429(request, 'message', { limit: 10, windowMs: 60_000 });
  if (limited) return limited;

  const { data, response } = await parseJson(request, messageSchema);
  if (response) return response;
  try {
    const result = await handleMessage({
      store: getStore(), channel: 'simulator', waId: data.waId, text: data.text, wantVoice: data.wantVoice,
    });
    return Response.json(result);
  } catch (err) {
    return serverError(err, 'api/message');
  }
}
