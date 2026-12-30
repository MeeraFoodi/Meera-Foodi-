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

## Operations (v1.4.0)

After login the console has an **Operations** workspace backed by `/v1/admin/ops/*` (`src/partners.mjs` + `src/admin.mjs`):

- **Overview:** partner counts by type/status, pending products, ledger totals, recent audit.
- **Partners:** filter by type/status, open a partner to see the application data, photo thumbnails, history, products and ledger; record a decision (`approve` / `reject` / `needs_info` with note); add ledger entries (`earning`, `payout`, `commission`, `fee`, `adjustment`). Approved riders/merchants see the result and their balance in the partner portal (mobile + website).
- When `/v1/admin/ops/overview` or `/v1/admin/ops/partners` returns `listLimited:true` (Cloudflare free-tier daily KV list quota exhausted, so legacy records may not be indexed yet), the Overview and Applications tabs show a warning alert instead of silently showing incomplete counts; opening a partner or a rider phone-OTP login repairs that partner's lookup indexes.
- **Products:** moderation queue of merchant products (approve / reject with reason); only approved products appear in the public `/catalogue`.
- **Reviews:** customer product-review moderation queue (pending / approved / rejected / all) with approve and reject-with-reason; only approved reviews appear publicly and count toward product/store ratings.
- **Fees:** edit and save the transparent rider/merchant commission and payout schedule (`fees:v1`), used by both portals immediately.
- **Orders:** browse order and booking lists; on an order that is still `searching`, `accepted` or `arrived` an admin can assign an approved rider (the rider list shows live online / busy state, assigning pushes both customer and rider and writes an `order.assigned` audit entry), cancel with a required reason (`order.cancelled`), or send a customer message (`order.message`; requires a reachable notify key and is blocked on delivered / cancelled / expired orders).
- **Coupons:** create, edit, pause and delete coupon codes stored in KV (`coupons:v1`; audit `coupon.saved` / `coupon.deleted`). Fields: code, kind (`percent`, `flat`, `delivery`), value, cap, minimum order, optional expiry, colours, emoji and Bangla/English title and description. Active public coupons are served by `GET /v1/coupons` and immediately drive the customer app's Offers tab and checkout chips, and the website offers/cart pages. When no coupon record exists the Worker serves three defaults (`MEERA20`, `FREEDEL`, `FLAT50`).
- **Payouts:** review payout requests from approved merchants and riders (`pending` / `approved` / `paid` / `rejected`), with totals. Approve a pending request, mark an approved request paid (records the net payout and fee entries in the partner ledger) or reject with a required note; audit `payout.approved` / `payout.paid` / `payout.rejected`.
- **Audit:** recent admin actions.

All of these routes enforce `super_admin` server-side and are locked to `ADMIN_ORIGIN`. CSP in `_headers` allows images from `https://api.meerafoodi.xyz` (partner photos / product thumbs).

## Honest limits

- Cloudflare KV stores partner applications, media, products, fees, ledger entries, coupons, store availability, payout requests, ride/parcel bookings and catalogue orders (customer order/booking history is kept on the device as capability IDs), but there is no payment gateway, payout automation or wallet; background push (FCM) is live for customer and rider devices. Payout requests are approved and marked paid manually by an admin (the ledger is updated when paid; no bank transfer is sent automatically). The website store checkout is not wired to the Worker order API (the Flutter customer app places live catalogue orders).
- Face verification is manual: the partner submits a selfie and a ready time, and the admin reviews it (no automatic face-match provider).
- Cloudflare KV free tier allows ≈ 1,000 writes/day across the Worker; partner uploads are capped at 80/IP/day and 450 KB per photo.
- The console requires a real browser with WebAuthn support (Chrome/Safari on a phone or computer with a
  screen lock). It cannot be tested from a terminal; UI checks were done with jsdom + mocked/live API.
