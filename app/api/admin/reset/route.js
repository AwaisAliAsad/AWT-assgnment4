import { getStore } from '@/lib/awaaz/db/index.js';
import { DEMO_WA_ID, DEMO_CHANNEL } from '@/lib/shop.js';

// Protected by middleware.js
export function POST() {
  const store = getStore();
  const business = store.getOrCreateBusiness(DEMO_CHANNEL, DEMO_WA_ID);
  store.reset(business.id);
  store.setPending(business.id, null);
  return Response.json({ ok: true });
}
