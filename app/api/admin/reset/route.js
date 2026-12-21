import { getStore } from '@/lib/awaaz/db/index.js';
import { requireOwner } from '@/lib/dal.js';
import { DEMO_CHANNEL } from '@/lib/shop.js';

export async function POST(request) {
  const { session, response } = await requireOwner(request);
  if (response) return response;
  const store = getStore();
  const business = store.getOrCreateBusiness(DEMO_CHANNEL, session.shop);
  store.reset(business.id);
  store.setPending(business.id, null);
  return Response.json({ ok: true });
}
