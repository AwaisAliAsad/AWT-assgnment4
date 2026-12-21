import { getStore } from '@/lib/awaaz/db/index.js';
import { requireOwner } from '@/lib/dal.js';
import { productPatchSchema, parseJson } from '@/lib/validation.js';
import { DEMO_CHANNEL } from '@/lib/shop.js';

// Owner edits a product from the dashboard (rename, price, low-stock level).
export async function PATCH(request, { params }) {
  const { session, response: denied } = await requireOwner(request);
  if (denied) return denied;

  const { id } = await params;
  const { data, response } = await parseJson(request, productPatchSchema);
  if (response) return response;

  const store = getStore();
  const business = store.getOrCreateBusiness(DEMO_CHANNEL, session.shop);
  // The product must belong to this owner's shop (no editing by guessed id).
  if (!store.listProducts(business.id).some((p) => p.id === id)) {
    return Response.json({ error: 'not found' }, { status: 404 });
  }
  return Response.json(store.updateProduct(id, data));
}
