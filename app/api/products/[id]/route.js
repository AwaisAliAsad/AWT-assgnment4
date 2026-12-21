import { getStore } from '@/lib/awaaz/db/index.js';
import { productPatchSchema, parseJson } from '@/lib/validation.js';

// Owner edits a product from the dashboard (rename, price, low-stock level).
export async function PATCH(request, { params }) {
  const { id } = await params;
  const { data, response } = await parseJson(request, productPatchSchema);
  if (response) return response;
  const updated = getStore().updateProduct(id, data);
  if (!updated) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(updated);
}
