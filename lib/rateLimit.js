// Fixed-window rate limiter kept in memory. Good enough for one server
// instance; on Vercel each function instance has its own memory, so a shared
// store (Redis, Upstash, Vercel KV) is the production choice.
const windows = new Map();

export function rateLimit(key, { limit = 10, windowMs = 60_000 } = {}) {
  const now = Date.now();
  let w = windows.get(key);
  if (!w || now >= w.reset) {
    w = { count: 0, reset: now + windowMs };
    windows.set(key, w);
  }
  w.count += 1;
  if (windows.size > 10_000) for (const [k, v] of windows) if (now >= v.reset) windows.delete(k);
  return { ok: w.count <= limit, remaining: Math.max(0, limit - w.count), retryAfter: Math.ceil((w.reset - now) / 1000) };
}

export function clientIp(request) {
  return request.headers.get('x-real-ip')
    ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim()
    ?? 'local';
}

/** 429 response, or null when the caller may continue. */
export function limitOr429(request, name, options) {
  const r = rateLimit(`${name}:${clientIp(request)}`, options);
  if (r.ok) return null;
  return Response.json(
    { error: 'too many requests, try again later' },
    { status: 429, headers: { 'Retry-After': String(r.retryAfter) } },
  );
}
