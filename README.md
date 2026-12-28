# Meera Foodi

Super-app for food, grocery, shopping, rides, parcels and custom requests — starting in Bangladesh (BDT, +880, Asia/Dhaka).

- Website (live): **https://meerafoodi.xyz** — customer home, `/stores`, `/offers`, `/catalogue` (public shop catalogue fed by approved merchant products), `/merchant` and `/rider` partner portals (applications, documents, fees, payout account, earnings ledger, products, rider alert sound — backed by the Worker partner API); live MapLibre + OpenStreetMap maps on order/ride/parcel tracking, rider GPS sharing on `/rider` (v1.2); public `/about`, `/contact`, `/privacy`, `/terms`, `/refund`, `/account-delete`, `/download` pages and `/sitemap.xml`. Admin is **not** on the public site — it runs on its own private, unguessable subdomain (`apps/console`) protected by server-side passkey / Google Authenticator 2FA.
- Android APK: **GitHub Releases → `v1.4.0`** (`MeeraFoodi-v1.4.0.apk`), built by GitHub Actions
- Auth gateway + map API (live): **https://api.meerafoodi.xyz** — Cloudflare Worker for SMS OTP (SMSGate), email verification (Resend), Google Sign-In, road routing (`/v1/route`: OpenRouteService or public OSRM) and rider GPS tracking (`/v1/track/*`); status is honest via `GET /v1/config`

## Monorepo

- `apps/web` — Next.js (TypeScript) website: customer landing, public shop catalogue (`/catalogue`) and partner portals (`/merchant`, `/rider` via `src/components/PartnerPortal.tsx` + `src/lib/partner.ts`), exported as a static site to `apps/web/out` and deployed to Cloudflare Pages. `src/components/LiveMap.tsx` renders the MapLibre/OSM map (vendored UMD build in `public/vendor/`) with Worker road routes and live rider GPS on `/orders/track`, `/ride` and `/parcel`; `src/components/RiderGps.tsx` is the “Share live GPS” panel on `/rider` (browser geolocation, push every 5 s); `src/lib/livemap.ts` holds the API helpers.
- `apps/mobile/web` — the Meera Foodi customer app (offline-first SPA: mandatory onboarding + customer login/registration on first launch (registration lets the customer choose SMS or email OTP before the account is created), Google sign-in button, SMS OTP login, email verification, home with photo banners, stores with photos, cart, checkout, live OpenStreetMap order/ride/parcel tracking, wallet, profile with email/mobile verification, settings, help, policies, partner applications). Brand fonts, logos, photos, the vendored MapLibre GL JS 5.24.2 build (`vendor/`) and the Dhaka map mosaic fallback are bundled (`img/CREDITS.md`, `vendor/MAPLIBRE-LICENSE.txt`). Order/ride/parcel tracking use MapLibre + OpenStreetMap tiles, Worker road routes and live rider GPS (polled by the app); the bundled mosaic stays as the offline/WebGL-less fallback.
- `apps/android` — Android shell + build script (`aapt2` + `javac` + `d8` + `zipalign` + `apksigner`, no Gradle) that packages `apps/mobile/web` into the APK. `INTERNET` permission is used for the auth gateway and remote product images; `meerafoodi://oauth` deep link returns from Google Sign-In.
- `apps/console` — private admin console (standalone static HTML/CSS/JS, own Cloudflare Pages project on an unguessable subdomain; the hostname and bootstrap token live only in gitignored env/Cloudflare, never in this repo). Talks only to the Worker's `/v1/admin/*` routes: first-run enrollment with the bootstrap token → platform passkey (WebAuthn) → Google Authenticator TOTP; later logins use passkey or TOTP; optional trusted device for 72 h before automatic lock-out; server-side `super_admin` role checks; audit log. See `apps/console/README.md`.
- `services/cloudflare-worker` — auth gateway + map + partner API Worker (KV + HMAC tokens + rate limits): `/v1/otp/*`, `/v1/email/*`, `/v1/auth/google/*`, `/v1/route`, `/v1/track/push`, `/v1/track/get`, `/v1/partner/*` (rider/merchant applications, photo media, products, payout account, earnings; `src/partners.mjs`), `/v1/catalog/products`, `/v1/media/<id>`, `/v1/config`, `/v1/health`, and `/v1/admin/*` (2FA security in `src/admin.mjs` + partner/product/fee/ledger operations under `/v1/admin/ops/*`). See `services/cloudflare-worker/README.md` for setup (SMSGate, Resend, Google OAuth, admin security) and `scripts/deploy-worker.mjs`.
- `apps/mobile` (Expo/React Native) — not used; see `DECISIONS.md` for why the Android app is a native WebView shell around the bundled app.
- `services/api` — NestJS API: not connected in this release (see `DECISIONS.md`).
- `packages/shared` — shared design tokens and types.
- `assets/brand` — final brand assets (never modify).
- `docs/` — product brief and build notes.

## Android APK

Built automatically by `.github/workflows/android.yml` on every push to `main` that touches `apps/android`, `apps/mobile/web` or the workflow. The workflow:

1. Sets up Java 17 and uses the Android SDK preinstalled on the runner.
2. Runs `apps/android/build-apk.sh` (bundles `apps/mobile/web`, compiles resources, builds and signs the APK).
3. Uploads the APK as a workflow artifact and attaches it to the GitHub Release `v1.4.0`.

Signing: CI signs with `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` repository secrets. If `ANDROID_KEYSTORE_B64` is not set, the script generates a one-off keystore and the workflow uploads it as a 1-day artifact so it can be stored as a secret.

Local build (needs JDK 17 + Android SDK build-tools + platform):

```bash
ANDROID_HOME=/path/to/android-sdk apps/android/build-apk.sh
# → apps/android/build/MeeraFoodi-v1.4.0.apk
```

## Web

```bash
pnpm install
pnpm dev:web          # local dev
pnpm build:web        # static export to apps/web/out
pnpm deploy:pages     # build + deploy to Cloudflare Pages (needs CLOUDFLARE_API_TOKEN)
```

## Auth gateway (Worker)

```bash
node --test services/cloudflare-worker/test/*.test.mjs   # local tests (auth/map Worker + admin 2FA), mocked providers
cp services/cloudflare-worker/.env.example services/cloudflare-worker/.env   # fill provider secrets
node scripts/deploy-worker.mjs                                 # deploy to api.meerafoodi.xyz
```

**Honest status:** the Worker is deployed and reachable. **Resend email verification is enabled** (`email:true`, sender `Meera Foodi <no-reply@meerafoodi.xyz>`; test sends accepted, wrong code rejected as `code_invalid`). **SMSGate is configured** (`sms:true`) with the new SMSGate account `P1Q9DO`, device `EBBQRn4CYWWJWIf0vX9Qa` (`motorola/malmo_gn`, state Active) and SIM 1 (`01917406407`, Banglalink), GSM-7 English OTP text. **SMS delivery now works end-to-end:** after the gateway phone was given the Android SMS permission, a live login OTP to `01917406407` was sent by `POST /v1/otp/send` (`ok:true`), SMSGate reports the message **`Delivered`** (Pending → Processed → Sent → Delivered), and `POST /v1/otp/verify` with that code returned `{ok:true, verified:true, token, phone:"+8801917406407"}`. The Worker still polls the queued SMSGate message briefly for immediate handset failures and returns `502 sms_permission_missing` / `sms_send_failed` (instead of a false `ok:true`) when the phone reports an error such as a missing `SEND_SMS` permission. Keep the SMSGate app open and online with battery optimisation off; an OTP can take ~10–30 s to arrive. **Google Sign-In** is configured and verified end-to-end in the browser with `mdreanislam6@gmail.com` (OAuth callback → one-time ticket → profile exchange; `google:true`). **Live maps** use MapLibre GL JS 5.24.2 (BSD-3, vendored UMD build) with OpenStreetMap raster tiles; road routes and durations come from Worker `/v1/route`, which uses **OpenRouteService** (`api.heigit.org/openrouteservice/v2`, key configured as the `ORS_API_KEY` secret in the gitignored `services/cloudflare-worker/.env`; verified live `provider:"openrouteservice"`) and falls back to the public **OSRM** router if ORS fails. Note: `api.openrouteservice.org` is deprecated by HeiGIT and is being shut down in November 2026, so the Worker already uses the new `api.heigit.org` host. **Rider GPS tracking** uses Worker `/v1/track/push` and `/v1/track/get` (KV, 1 h TTL, 4 s write throttle); the rider shares phone GPS from the website `/rider` portal with the booking tracking code and the customer map polls it every 4 s. Google Maps was retired after Cloud billing failed (`OR_BACR2_59`) and Static Maps returned 403. In-app password login works offline on-device; registration and the website `/login` page use real one-time codes (SMS or email, chosen by the customer). bKash/Nagad/Card payments remain disabled (“শীঘ্রই আসছে”). The website also publishes `/about`, `/contact`, `/privacy`, `/terms`, `/refund`, `/account-delete` (with a button that deletes this browser's local data) and `/download` (latest APK link, version and SHA-256). The public `/admin` page was removed (`/admin` → 404) and replaced by the private console. Mobile **Forgot password** now supports SMS OTP and email OTP reset (plus the recovery-code fallback) for accounts registered on the device. The policy texts describe how the product actually works today and should be reviewed by a lawyer before commercial launch.

## Partner platform (v1.4.0)

- Rider and merchant applications are submitted from the mobile app (Settings → Partner) **and** the website (`/merchant`, `/rider`) to the Worker API: personal details, NID front/back, driving licence or trade licence + photo, vehicle/shop photos, selfie + “Face Verification ready time”, present & permanent address, payout account (bKash/Nagad/Bank), consent.
- The transparent commission/fee schedule is fetched live from `GET /v1/partner/fees` and shown before submitting; `feesSnapshot` is stored with each application.
- Automatic checks validate formats, uploads and duplicate phone/NID; the application then waits as `pending_review` for Meera Foodi admin approval within 24 hours (`reviewDueAt`). **Face matching is not automatic** (`faceCheck: "manual_review"`) — no face-match provider is connected.
- After approval, merchants manage products (own uploaded photo or `https://meerafoodi.xyz/img/...` library URL) which go to admin moderation before appearing in `/catalogue`; riders pick and preview an incoming-ride alert sound. Everyone has a separate profile/session (`meerafoodi.partner.v1`) from the customer account.
- Money records are a server-side ledger (`earning`, `payout`, `commission`, `fee`, `adjustment`) kept by admin in the private console; the partner portal shows entries and balance.
- Limits: Cloudflare KV is the only store (free tier ≈ 1,000 writes/day, photos ≤ 450 KB each, 80 uploads/IP/day); online ordering/payment for catalogue products and server-side ride dispatch (for live incoming-ride alerts) are **not built**; admin approves manually after reviewing the selfie.

## Status

See `PROGRESS.md`, `PLAN.md`, `DECISIONS.md`, `AGENTS.md` and `docs/MeeraFoodi_Build_Prompt.md`.
