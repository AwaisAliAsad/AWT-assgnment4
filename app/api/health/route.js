import config, { isOfflineDemo } from '@/lib/awaaz/config.js';

export function GET() {
  return Response.json({
    ok: true,
    mode: isOfflineDemo ? 'offline-demo' : 'connected',
    providers: { stt: config.stt.provider, nlu: config.nlu.provider, tts: config.tts.provider },
  });
}
