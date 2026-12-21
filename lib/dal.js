// Data access layer: every server-side read or write of owner data goes
// through here, and here is where authorization is checked. The proxy (middleware) only
// redirects early; it is not trusted on its own (see CVE-2025-29927).
import 'server-only';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, verifySession } from './session.js';

export async function getSession() {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value);
}

/**
 * For Route Handlers. Returns { session } for the owner, otherwise
 * { response } with 401 (not logged in) or 403 (logged in, not allowed).
 * State-changing requests must also come from this site's own pages (CSRF).
 */
export async function requireOwner(request) {
  const session = await getSession();
  if (!session) return { response: Response.json({ error: 'unauthorized' }, { status: 401 }) };
  if (session.role !== 'owner') return { response: Response.json({ error: 'forbidden' }, { status: 403 }) };

  if (request && !['GET', 'HEAD'].includes(request.method)) {
    const origin = request.headers.get('origin');
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
    if (!origin || new URL(origin).host !== host) {
      return { response: Response.json({ error: 'forbidden: cross-site request' }, { status: 403 }) };
    }
  }
  return { session };
}
