import { getStore } from '@/lib/awaaz/db/index.js';
import { handleMessage } from '@/lib/awaaz/pipeline/orchestrator.js';

export async function POST(request) {
  try {
    const body = await request.json();
    const { waId = '+920000000000', text, wantVoice = true } = body;
    if (!text) return Response.json({ error: 'text is required' }, { status: 400 });

    const result = await handleMessage({
      store: getStore(), channel: 'simulator', waId, text: text.trim(), wantVoice,
    });
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err.message, stack: err.stack }, { status: 500 });
  }
}
