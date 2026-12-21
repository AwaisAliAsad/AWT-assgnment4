import { getStore } from '@/lib/awaaz/db/index.js';

// Owner edits a product from the dashboard (rename, price, stock).
export async function PATCH(request, { params }) {
  const { id } = await params;
  const body = await request.json();
  const updated = getStore().updateProduct(id, body);
  if (!updated) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(updated);
}
