import { getStore } from '@/lib/awaaz/db/index.js';
import { handleMessage } from '@/lib/awaaz/pipeline/orchestrator.js';
import { messageSchema, parseJson, serverError } from '@/lib/validation.js';

export async function POST(request) {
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
