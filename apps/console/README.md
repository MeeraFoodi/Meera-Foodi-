# Meera Foodi private admin console

Static, dependency-free admin console (HTML/CSS/JS) served from its own Cloudflare Pages project on an
**unguessable private subdomain** (never named `admin`). It talks only to the auth Worker
(`services/cloudflare-worker/src/admin.mjs`), which enforces every security rule server-side:

- Origin lock: only the console's own origin is allowed (`ADMIN_HOST` / `ADMIN_ORIGIN`).
- First-run enrollment (once): `ADMIN_BOOTSTRAP_TOKEN` → platform passkey (WebAuthn, UV required) →
  Google Authenticator compatible TOTP (both factors mandatory).
- Login: passkey **or** Google Authenticator 6-digit code.
- "Trust this device" keeps an opaque device token for **72 hours** so the console re-opens without a
  prompt; once 72 hours pass the server expires the trust and session, and the UI locks immediately
  (requires passkey/TOTP again). A normal lock keeps the trusted device; "Lock & forget device" removes it.
- 10 failed attempts in 15 minutes lock the client IP out (`too_many_attempts`).
- `/v1/admin/ops/*` routes check `super_admin` **server-side** (403 otherwise).

No secrets live in this folder. Page/asset headers (`_headers`) send `noindex` + strict CSP, and
`robots.txt` disallows everything.

## Deploy

The private hostname and bootstrap token live only in gitignored files
(`services/cloudflare-worker/.env`, `~/.config/opencode/secrets/meera-admin.env`) and Cloudflare — never put them in tracked files, docs, issues or commits.

Deploy the Worker first (so `ADMIN_HOST` / `ADMIN_ORIGIN` / `ADMIN_BOOTSTRAP_TOKEN` are live). Then export only the two values the Pages deploy needs (`PAGES_CONSOLE_PROJECT`, `ADMIN_HOST`) from the env files and run:

```bash
export $(grep -E '^(PAGES_CONSOLE_PROJECT|ADMIN_HOST)=' services/cloudflare-worker/.env | tr -d '\r')
node scripts/deploy-pages.mjs --dir=apps/console/public \
  --project="$PAGES_CONSOLE_PROJECT" --domains="$ADMIN_HOST" --skip-build
```

(`deploy-pages.mjs` also reads `services/cloudflare-worker/.env` itself as a non-overriding fallback, so `node scripts/deploy-pages.mjs --dir=apps/console/public --skip-build` works too once `PAGES_CONSOLE_PROJECT` is in that file.)

The script creates the Pages project if needed, uploads the static files, attaches `ADMIN_HOST`
as a custom domain and creates the proxied DNS CNAME to `<project>.pages.dev`.

## Honest limits

- Orders, wallets and merchant/rider applications still live in the customer app/website local storage;
  there is no server-side database yet, so this console currently shows auth security status and the
  audit log only.
- The console requires a real browser with WebAuthn support (Chrome/Safari on a phone or computer with a
  screen lock). It cannot be tested from a terminal.
