# Awaaz on Next.js — Assignment 4 (CSC337)

Assignment 3's Awaaz WhatsApp business assistant, ported from Express to the
Next.js App Router, then hardened. Each security fix is its own commit:

| Commit | Change |
|---|---|
| Port Awaaz (Assignment 3) to Next.js | vulnerable baseline (Next 15.2.2) |
| Add security headers and a nonce-based CSP | `next.config.mjs`, `proxy.js` |
| Keep secrets on the server | `/api/transcribe`, `server-only`, no `NEXT_PUBLIC_` key |
| Validate Route Handler input with zod | `lib/validation.js` |
| Check authorization in the data layer | `lib/session.js`, `lib/dal.js` |
| Drop dangerouslySetInnerHTML | `lib/format.js` |
| Rate-limit Route Handlers (429) | `lib/rateLimit.js` |
| Upgrade Next.js to 16.5.3 | `npm audit`: 0 vulnerabilities |

Evidence (terminal output and screenshots, before and after) is in `evidence/`;
`scripts/evidence.sh before|after [url]` collects it again.

## Run locally

```bash
npm install
cp .env.example .env.local   # set ADMIN_PASSWORD and SESSION_SECRET
npm run build && npm start
```

## Deploy to Vercel

Import the repository in Vercel, and under Settings → Environment Variables set
`ADMIN_PASSWORD`, `SESSION_SECRET` (32+ random characters, e.g. `openssl rand -hex 32`),
and optionally `OPENAI_API_KEY`, `STT_PROVIDER=openai`, `NLU_PROVIDER=rules`, `TTS_PROVIDER=none`.
Data is kept in `/tmp` on Vercel, so it resets when the function restarts (demo only).
