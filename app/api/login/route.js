import { createHash, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { loginSchema, parseJson } from '@/lib/validation.js';
import { createSession, SESSION_COOKIE, SESSION_TTL_SECONDS } from '@/lib/session.js';
import { DEMO_WA_ID } from '@/lib/shop.js';
import { limitOr429 } from '@/lib/rateLimit.js';

const digest = (s) => createHash('sha256').update(String(s)).digest();

export async function POST(request) {
  // 5 password attempts per 15 minutes per client (brute-force guard).
  const limited = limitOr429(request, 'login', { limit: 5, windowMs: 15 * 60_000 });
  if (limited) return limited;

  const { data, response } = await parseJson(request, loginSchema);
  if (response) return response;

  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || !timingSafeEqual(digest(data.password), digest(expected))) {
    return Response.json({ error: 'wrong password' }, { status: 401 });
  }

  // The token lives in an httpOnly cookie: page scripts (and XSS) cannot read it.
  (await cookies()).set(SESSION_COOKIE, await createSession({ role: 'owner', shop: DEMO_WA_ID }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return Response.json({ ok: true });
}
