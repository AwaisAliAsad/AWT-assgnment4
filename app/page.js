import config, { isOfflineDemo } from '@/lib/awaaz/config.js';
import Simulator from '@/components/Simulator';

export const dynamic = 'force-dynamic';

export default function Home() {
  // The simulator shows which providers are active in its status bar.
  return <Simulator config={config} offline={isOfflineDemo} />;
}
