import { getStore } from '@/lib/awaaz/db/index.js';
import { aggregate } from '@/lib/awaaz/domain/engine.js';
import { DEMO_WA_ID, DEMO_CHANNEL } from '@/lib/shop.js';

// Public snapshot for the simulator. It always shows the demo shop, so a
// caller cannot read another shop's books by changing a query parameter.
export function GET() {
  const store = getStore();
  const business = store.getOrCreateBusiness(DEMO_CHANNEL, DEMO_WA_ID);
  return Response.json({
    business: { wa_id: business.wa_id, language: business.language },
    products: store.listProducts(business.id),
    parties: store.listParties(business.id),
    transactions: store.listTransactions(business.id).slice(-25).reverse(),
    today: aggregate({ store, business }, 'today'),
  });
}
