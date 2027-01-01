# Meera Foodi private admin console

Static, dependency-free admin console (HTML/CSS/JS) served from its own Cloudflare Pages project on an
**unguessable private subdomain** (never named `admin`). It talks only to the auth Worker
(`services/cloudflare-worker/src/admin.mjs`), which enforces every security rule server-side:

- Origin lock: only the console's own origin is allowed (`ADMIN_HOST` / `ADMIN_ORIGIN`).
- First-run enrollment (once): `ADMIN_BOOTSTRAP_TOKEN` → platform passkey (WebAuthn, UV required) →
  Google Authenticator compatible TOTP (both factors mandatory).
- Login: passkey **or** Google Authenticator 6-digit TOTP **or** a one-time recovery code. The same admin
  account can hold several passkeys (one per phone/computer, up to `ADMIN_MAX_PASSKEYS`, default 10);
  any of them can sign in.
- **Security & account** (More → Security & account) manages the account:
  - **Passkeys:** list (label + created date), remove any passkey except the last one
    (`last_passkey`), and "Create passkey on this device" from an already signed-in session.
  - **One-time setup link:** create a single-use link (valid `ADMIN_SETUP_TTL`, default 15 minutes) on
    the old device and open it on the new phone to create a passkey there without an OTP. The code is
    stored hashed in KV and consumed on first successful setup.
  - **Authenticator (TOTP):** show the current secret (QR + manual key) to add the same account to a
    second Authenticator app without affecting the old phone, and reset to a new secret in two steps
    (pending secret expires after 15 minutes or 5 wrong codes; old codes stop working once verified).
  - **Recovery codes:** generate `ADMIN_RECOVERY_CODES` (default 8) one-time codes shown once, hashed
    in KV; generating a new batch invalidates the old codes.
  - **Lock all other sessions:** revokes every other admin session and clears all trusted devices,
    keeping the current session.
  - **Desktop mode** switch (also available in More).
- TOTP codes are replay-protected per secret and globally (`lastStep`), so a code cannot be reused
  across the current or a pending secret.
- "Trust this device" keeps an opaque device token for **72 hours** so the console re-opens without a
  prompt; once 72 hours pass the server expires the trust and session, and the UI locks immediately
  (requires passkey/TOTP again). A normal lock keeps the trusted device; "Lock & forget device" removes it.
- 10 failed attempts in 15 minutes lock the client IP out (`too_many_attempts`).
- `/v1/admin/ops/*` routes check `super_admin` **server-side** (403 otherwise).

No secrets live in this folder. Page/asset headers (`_headers`) send `noindex` + strict CSP, and
`robots.txt` disallows everything. QR codes for TOTP/setup links are generated locally by the
vendored `public/vendor/qrcode.js` (qrcode-generator 1.4.4, MIT) and rendered as SVG via DOM, so the
strict CSP (`script-src 'self'; style-src 'self'`) needs no inline scripts/styles.

## Layout mode

The console opens in the **mobile app-style layout on every device** (centered 480px app view with a
compact sticky white header showing the fixed orange **Admin Console** title and the bottom tab bar:
Overview, Orders, Applications, Products, More). The current section name and description appear inside
the scrolling content, so the header never shifts between sections; desktop mode uses the same fixed
compact header above the wide workspace. The **More** tab now opens **Settings** only — a single
settings group (Security & account, Audit log, Delivery, Platform control, Payments, Fees) plus a
**Reports & system status** card holding the current-status summary, CSV export buttons, the catalogue
rebuild tool and recent admin activity (all moved out of Overview), and it holds the **Desktop mode**
switch, which turns on the wide sidebar layout (18 sidebar sections); the same switch is available in
**Security & account** on desktop. The choice is stored per browser (`localStorage` key `mfc.mode`); mobile is the default when
nothing is stored. All UI copy is English-only, and local Poppins fonts are bundled under
`public/fonts/` (CSP allows `font-src 'self'`).

Browser and phone **Back** stay inside the console: every tab, Overview module, person/order/booking/
application/customer detail and People-profile jump is mirrored in `history.state`, so Back walks
detail → list → module → previous tab and Forward reopens it. In-app back buttons share the same
history entries, and the root Overview entry exits the site normally. Login/lock starts a fresh
history epoch so stale states from a previous session are ignored.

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

## Operations & control center

After login the console has a **Control** workspace (People, Customers, Delivery, Platform control, Payments) and an **Operations** workspace backed by `/v1/admin/ops/*` (`src/partners.mjs` + `src/control.mjs` + `src/platform.mjs` + `src/delivery.mjs` + `src/admin.mjs`):

- **People (unified profiles):** one directory for every customer, rider and merchant with **All people / Customers / Riders / Merchants** filter chips, status filter, search and a multi-badge row per person (Active/Suspended/Deleted, application status, rider Online/Offline, merchant Store open/paused/busy/closed, Notice, Docs missing, order/booking counts, profile-request count, Order history only, Restorable snapshot). Global search (`/v1/admin/ops/search`) matches people, orders, bookings, products and support tickets. Bulk actions (max 50 selected) support suspend, activate/restore, delete (with literal `DELETE` confirmation) and approve for applications, with per-item results.
  - **Profile layout:** mobile stacks the summary above horizontally scrollable tabs with a sticky quick-action bar; desktop shows a sticky left summary card and tabbed workspace on the right. Tabs: **Overview** (linked identities, saved profiles, profile requests, admin notes, or partner details/store/active task/commission override), **Orders** (admin cancel with reason for open orders), **Bookings** (admin cancel with reason for active bookings), **Products** (merchant approve/reject/delete with reason + typed product ID), **Ledger** (balance, manual entry form, ledger CSV), **Documents & verification** (photos, open issues, manual approve/reject with note), **Reviews**, **Activity** (timeline of audit, orders, bookings, ledger and notes) and **Admin actions** (every sensitive control).
  - **Admin edit:** directly edit customer name/phone/email or rider full name/phone/email/NID/licence/vehicle or merchant shop/owner/phone/email/category/trade licence/NID. Changing phone or email requires a change note because old identity history stays linked; duplicate phone/email is rejected server-side.
  - **Customer controls:** edit, message/notify (inbox + registered push devices, saved to notes), reset device notifications, refund/compensation note (optional amount, saved to notes/timeline), open profile-change requests, cancel active orders/bookings, suspend (reason + typed confirmation), reactivate and permanently delete (reason + typed confirmation; saved profiles and pending requests snapshotted for restore, past orders/bookings kept). Restore recreates saved profiles/requests and lifts blocks.
  - **Merchant controls:** store state (open / pause / busy / closed until tomorrow / closed + minutes), prep time, open hours and customer notice; product approve/reject/delete; per-partner commission override (0–40%, typed `CONFIRM`, empty falls back to global fees); ledger adjustment; permanent delete (typed partner ID; products/store state/override/online state snapshotted) and restore from the snapshot.
  - **Rider controls:** documents/face verification decision, vehicle/licence/profile edit, force offline + release active order/booking back to dispatch (typed rider ID; reassign from Orders), commission override, payouts/ledger, permanent delete (typed rider ID) and restore. Suspending a rider also forces them offline and sends a rider push.
  - Sensitive actions need a reason and typed confirmation, send an in-app/push notification where a channel exists, and append an audit entry plus profile timeline/notes. `GET /v1/admin/ops/people`, `GET /v1/admin/ops/people/detail?type=&key=`, `POST /v1/admin/ops/people/bulk`, `POST /v1/admin/ops/people/notify`.
- **Customers (shortcut):** the older customer list/detail workspace remains available with search, history, suspend/reactivate/delete (now requiring reason + typed confirmation) and a shortcut into unified People. Customer identities are blocked on the server for OTP, email, Google login, ordering, booking, custom orders, support and profile edits; every action is audited (`customer.suspended` / `customer.activated` / `customer.deleted` / `customer.edited` / `customer.notified` / `customer.note_added` / `customer.devices_reset`).
- **Platform control:** maintenance mode + message, public notice banner, support phone/email, feature switches (food, grocery, shop, pharmacy, ride, parcel, custom orders, merchant/rider applications, support tickets, payout requests), ride fares and custom-order charges. All values are enforced server-side in the route modules and exposed without secrets through `GET /v1/config` (`settings`). Audit `settings.updated`.
- **Delivery (charges):** dedicated module for food delivery charges (store-fee mode or distance mode with base, per-km, minimum, maximum and free-delivery order threshold), parcel delivery charges (base fare per document/food/gift/other, per-km, minimum/maximum fare and inter-district surcharge) and district-wise pickup/drop/per-km charges for all 64 districts of Bangladesh (search + division filter, suggested-rate fill, clear-all, enable switch). Saved through `PUT /v1/admin/ops/settings` under `pricing.delivery` (and `pricing.parcel` / `pricing.parcelPerKm`), normalised server-side in `src/platform.mjs` + `src/delivery.mjs`, applied to new store orders (`orders.mjs`), parcel bookings (`bookings.mjs`) and custom orders (`custom_orders.mjs`), and published through `GET /v1/config`. District rates only apply while the district switch is on, so existing flat fees stay unchanged by default. Audit `settings.updated`.
- **Payments (control panel only):** cash-on-delivery on/off, prepared online method preferences (bKash, Nagad, SSLCOMMERZ, Card), provider/mode/merchant ID/store ID/public key/API URL/secret key (secret is write-only: masked as saved/not set in responses and never exposed publicly), minimum/maximum order amount, checkout note and refund-policy note. Online charging is **not integrated** yet: saving `payments.online = true` is rejected with `409 online_payment_not_integrated`, and turning cash off blocks new orders, bookings and custom orders server-side. Audit `settings.updated` (secret key value is never logged). Below the settings, the **Payment log** (`GET /v1/admin/ops/payments/log`) lists delivered cash orders, completed bookings and partner payouts with summary totals (cash today/all-time, online total stays zero while no gateway is connected, payouts pending/paid) and a payment CSV export.
- **Overview (big-icon module dashboard):** the default screen is a grid of large icon tiles — People, Customers, Riders, Merchants, Orders, Delivery, Applications, Products, Payments, Bookings, Support, Review queue, Profile changes, Coupons, Payouts, Fees, Audit log and Platform control (most-needed first) with live count badges from `GET /v1/admin/ops/dashboard` — e.g. riders/merchants totals, orders and bookings open + today, applications pending/overdue, products pending, cash-on-delivery payments, payout pending count/amount, open/total tickets, pending/approved reviews, pending profile requests, active coupon count, ride/parcel commission percentages, and maintenance/switched-off feature state. A compact chip row above the grid shows today's orders/bookings, cash today, open tickets and pending reviews/profile changes. The grid heading is "Dashboard controls". Tapping a tile opens that module's **full controls inline** with a "← Back to Overview" header — the same panels as the nav sections (order/booking edit + assign + cancel + message, People profiles, delivery charges, payment settings + payment log, product moderation, fees, platform control, …). The **Riders** and **Merchants** modules include a quick status badge bar (All, Pending review, Needs info, Online/Active, Suspended, Deleted with live per-type counts from `statusCounts`) that filters the list in one tap. Overview also has the global search box (`/v1/admin/ops/search`). It deliberately carries no long text blocks: current status, CSV exports (`/v1/admin/ops/export?type=people|orders|bookings|payments|products|ledger`), the catalogue rebuild tool and recent admin activity live in **More → Settings**.
- **Applications:** filter by type/status, open a partner to see the application data, photo thumbnails, history, products and ledger; record a decision (`approve` / `reject` / `needs_info` with note); add ledger entries (`earning`, `payout`, `commission`, `fee`, `adjustment`). Approved riders/merchants see the result and their balance in the partner portal (mobile + website). Partner **Account control** lets an admin suspend (reason + typed partner ID required; blocks partner login/OTP/Google and portal auth, drops the rider from the online queue and pushes the rider), reactivate, or delete permanently (reason + typed partner ID; removes the application record, phone/email indexes, catalogue products and rider online entry, writes a restorable snapshot/tombstone that blocks re-applying with the same phone/email; past orders and ledger history stay). Deleted partners are restored from their unified People profile; audit `partner.suspended` / `partner.activated` / `partner.deleted` / `partner.restored`.
- When `/v1/admin/ops/overview` or `/v1/admin/ops/partners` returns `listLimited:true` (Cloudflare free-tier daily KV list quota exhausted, so legacy records may not be indexed yet), the Overview and Applications tabs show a warning alert instead of silently showing incomplete counts; opening a partner or a rider phone-OTP login repairs that partner's lookup indexes.
- **Products:** moderation queue of merchant products (approve / reject with reason); only approved products appear in the public `/catalogue`.
- **Reviews:** customer product-review moderation queue (pending / approved / rejected / all) with approve and reject-with-reason; only approved reviews appear publicly and count toward product/store ratings.
- **Fees:** edit and save the transparent rider/merchant commission and payout schedule (`fees:v1`), used by both portals immediately.
- **Orders:** browse order and booking lists; on an order that is still `searching`, `accepted` or `arrived` an admin can assign an approved rider (the rider list shows live online / busy state, assigning pushes both customer and rider and writes an `order.assigned` audit entry), cancel with a required reason (`order.cancelled`), or send a customer message (`order.message`; requires a reachable notify key and is blocked on delivered / cancelled / expired orders), and **edit** the order's customer name/phone, drop label and note (`POST /v1/admin/ops/orders/<id>/edit`). On a live ride/parcel booking the admin can **edit** customer name/phone, drop label and note (`POST /v1/admin/ops/bookings/<id>/edit`), **assign or reassign an approved rider** (`POST /v1/admin/ops/bookings/<id>/assign`, typed rider ID, busy/mismatch checks), send the customer a message (`booking.message`) or cancel with a required reason (`booking.cancelled`), which notifies the customer and frees the rider. Every detail view links straight into the unified People profiles (customer, rider, shop).
- **Coupons:** create, edit, pause and delete coupon codes stored in KV (`coupons:v1`; audit `coupon.saved` / `coupon.deleted`). Fields: code, kind (`percent`, `flat`, `delivery`), value, cap, minimum order, optional expiry, colours, emoji and Bangla/English title and description. Active public coupons are served by `GET /v1/coupons` and immediately drive the customer app's Offers tab and checkout chips, and the website offers/cart pages. When no coupon record exists the Worker serves three defaults (`MEERA20`, `FREEDEL`, `FLAT50`).
- **Payouts:** review payout requests from approved merchants and riders (`pending` / `approved` / `paid` / `rejected`), with totals. Approve a pending request, mark an approved request paid (records the net payout and fee entries in the partner ledger) or reject with a required note; audit `payout.approved` / `payout.paid` / `payout.rejected`.
- **Audit:** recent admin actions, including the new people/profile edit, notify, note, verify, store, commission, unassign, restore and product delete entries.

All of these routes enforce `super_admin` server-side and are locked to `ADMIN_ORIGIN`. CSP in `_headers` allows images from `https://api.meerafoodi.xyz` (partner photos / product thumbs) and keeps `style-src 'self'; script-src 'self'` (no inline styles or scripts; the console renders DOM nodes only).

## Honest limits

- Cloudflare KV stores partner applications, media, products, fees, ledger entries, coupons, store availability, payout requests, ride/parcel bookings, catalogue orders, platform settings (`settings:v1`), customer blocks (`cblock:<key>`, delete snapshots inside the block), customer admin notes (`cnotes:<key>`), per-partner commission overrides (`poverride:<id>`) and partner deletion tombstones/snapshots (`pdel:<id>`, `pdelidx:*`). There is **no integrated online payment gateway**, payout automation or wallet: the payment panel saves gateway preferences/keys for later but cash on delivery is the only live method (saving online = true is rejected). The payment log is a read-only record of delivered cash orders, completed bookings and payouts — it does not move money. Background push (FCM) is live for customer and rider devices. Payout requests are approved and marked paid manually by an admin (the ledger is updated when paid; no bank transfer is sent automatically). The website store checkout is not wired to the Worker order API (the Flutter customer app places live catalogue orders).
- Face verification is manual: the partner submits a selfie and a ready time, and the admin reviews it (no automatic face-match provider).
- Cloudflare KV free tier allows ≈ 1,000 writes/day across the Worker; partner uploads are capped at 80/IP/day and 450 KB per photo.
- The console requires a real browser with WebAuthn support (Chrome/Safari on a phone or computer with a
  screen lock). It cannot be tested from a terminal; UI checks were done with jsdom + mocked/live API.
