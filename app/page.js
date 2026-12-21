import config, { isOfflineDemo } from '@/lib/awaaz/config.js';
import Simulator from '@/components/Simulator';

export default function Home() {
  // Props of a Client Component are serialised into the page, so send a
  // small object with only what the status bar shows, never the config.
  const status = {
    mode: isOfflineDemo ? 'offline-demo' : 'connected',
    stt: config.stt.provider, nlu: config.nlu.provider, tts: config.tts.provider,
  };
  return <Simulator status={status} />;
}
