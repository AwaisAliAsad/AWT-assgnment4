import { getStore } from '@/lib/awaaz/db/index.js';
import { aggregate } from '@/lib/awaaz/domain/engine.js';

export function GET(request) {
  const { searchParams } = new URL(request.url);
  const waId = searchParams.get('waId') ?? '+920000000000';
  const store = getStore();
  const business = store.getOrCreateBusiness('simulator', waId);
  return Response.json({
    business,
    products: store.listProducts(business.id),
    parties: store.listParties(business.id),
    transactions: store.listTransactions(business.id).slice(-25).reverse(),
    today: aggregate({ store, business }, 'today'),
  });
}
