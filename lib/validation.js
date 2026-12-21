import { z } from 'zod';

// WhatsApp ids are phone numbers in E.164 form.
const waId = z.string().regex(/^\+?[1-9]\d{9,14}$/, 'must be a phone number like +923001234567');

export const messageSchema = z.object({
  waId: waId.default('+920000000000'),
  text: z.string().trim().min(1, 'text is required').max(500, 'text is longer than 500 characters'),
  wantVoice: z.boolean().default(true),
}).strict();

// Only these fields of a product may be changed from the dashboard. Anything
// else (business_id, stock_qty, cost_price, id …) is rejected, not copied.
export const productPatchSchema = z.object({
  name: z.string().trim().min(1).max(60),
  sale_price: z.number().nonnegative().max(10_000_000),
  low_stock: z.number().int().nonnegative().max(1_000_000),
}).partial().strict()
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');

export const loginSchema = z.object({ password: z.string().min(1).max(200) }).strict();

/** Read a JSON body and validate it. Returns { data } or { response } (400). */
export async function parseJson(request, schema) {
  let body;
  try {
    body = await request.json();
  } catch {
    return { response: Response.json({ error: 'body must be valid JSON' }, { status: 400 }) };
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ field: i.path.join('.') || '(body)', message: i.message }));
    return { response: Response.json({ error: 'invalid request', issues }, { status: 400 }) };
  }
  return { data: result.data };
}

/** Log the real error on the server; give the client nothing internal. */
export function serverError(err, where) {
  console.error(`[${where}]`, err);
  return Response.json({ error: 'internal error' }, { status: 500 });
}
