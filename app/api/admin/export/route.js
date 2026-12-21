import { getStore } from '@/lib/awaaz/db/index.js';
import { requireOwner } from '@/lib/dal.js';
import { DEMO_CHANNEL } from '@/lib/shop.js';

// Full export of the owner's own books.
export async function GET(request) {
  const { session, response } = await requireOwner(request);
  if (response) return response;
  const store = getStore();
  const business = store.getOrCreateBusiness(DEMO_CHANNEL, session.shop);
  return Response.json({
    business,
    products: store.listProducts(business.id),
    parties: store.listParties(business.id),
    transactions: store.listTransactions(business.id),
  });
}
