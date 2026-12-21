import { getStore } from '@/lib/awaaz/db/index.js';
import { DEMO_WA_ID, DEMO_CHANNEL } from '@/lib/shop.js';

// Full export of the shop's books. Protected by middleware.js
export function GET() {
  const store = getStore();
  const business = store.getOrCreateBusiness(DEMO_CHANNEL, DEMO_WA_ID);
  return Response.json({
    business,
    products: store.listProducts(business.id),
    parties: store.listParties(business.id),
    transactions: store.listTransactions(business.id),
  });
}
