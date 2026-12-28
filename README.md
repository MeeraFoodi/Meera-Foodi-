# Meera Foodi

Super-app for food, grocery, shopping, rides, parcels and custom requests — starting in Bangladesh (BDT, +880, Asia/Dhaka).

- Website (live): **https://meerafoodi.xyz** — customer home, `/stores`, `/offers`, `/merchant`, `/rider`, `/admin`; live MapLibre + OpenStreetMap maps on order/ride/parcel tracking, and rider GPS sharing on `/rider` (v1.2)
- Android APK: **GitHub Releases → `v1.3.1`** (`MeeraFoodi-v1.3.1.apk`), built by GitHub Actions
- Auth gateway + map API (live): **https://api.meerafoodi.xyz** — Cloudflare Worker for SMS OTP (SMSGate), email verification (Resend), Google Sign-In, road routing (`/v1/route`: OpenRouteService or public OSRM) and rider GPS tracking (`/v1/track/*`); status is honest via `GET /v1/config`

## Monorepo

- `apps/web` — Next.js (TypeScript) website: customer landing, partner portals and admin, exported as a static site to `apps/web/out` and deployed to Cloudflare Pages. `src/components/LiveMap.tsx` renders the MapLibre/OSM map (vendored UMD build in `public/vendor/`) with Worker road routes and live rider GPS on `/orders/track`, `/ride` and `/parcel`; `src/components/RiderGps.tsx` is the “Share live GPS” panel on `/rider` (browser geolocation, push every 5 s); `src/lib/livemap.ts` holds the API helpers.
- `apps/mobile/web` — the Meera Foodi customer app (offline-first SPA: mandatory onboarding + customer login/registration on first launch (registration lets the customer choose SMS or email OTP before the account is created), Google sign-in button, SMS OTP login, email verification, home with photo banners, stores with photos, cart, checkout, live OpenStreetMap order/ride/parcel tracking, wallet, profile with email/mobile verification, settings, help, policies, partner applications). Brand fonts, logos, photos, the vendored MapLibre GL JS 5.24.2 build (`vendor/`) and the Dhaka map mosaic fallback are bundled (`img/CREDITS.md`, `vendor/MAPLIBRE-LICENSE.txt`). Order/ride/parcel tracking use MapLibre + OpenStreetMap tiles, Worker road routes and live rider GPS (polled by the app); the bundled mosaic stays as the offline/WebGL-less fallback.
- `apps/android` — Android shell + build script (`aapt2` + `javac` + `d8` + `zipalign` + `apksigner`, no Gradle) that packages `apps/mobile/web` into the APK. `INTERNET` permission is used for the auth gateway and remote product images; `meerafoodi://oauth` deep link returns from Google Sign-In.
- `services/cloudflare-worker` — auth gateway + map API Worker (KV + HMAC tokens + rate limits): `/v1/otp/*`, `/v1/email/*`, `/v1/auth/google/*`, `/v1/route`, `/v1/track/push`, `/v1/track/get`, `/v1/config`, `/v1/health`. See `services/cloudflare-worker/README.md` for setup (SMSGate, Resend, Google OAuth) and `scripts/deploy-worker.mjs`.
- `apps/mobile` (Expo/React Native) — not used; see `DECISIONS.md` for why the Android app is a native WebView shell around the bundled app.
- `services/api` — NestJS API: not connected in this release (see `DECISIONS.md`).
- `packages/shared` — shared design tokens and types.
- `assets/brand` — final brand assets (never modify).
- `docs/` — product brief and build notes.

## Android APK

Built automatically by `.github/workflows/android.yml` on every push to `main` that touches `apps/android`, `apps/mobile/web` or the workflow. The workflow:

1. Sets up Java 17 and uses the Android SDK preinstalled on the runner.
2. Runs `apps/android/build-apk.sh` (bundles `apps/mobile/web`, compiles resources, builds and signs the APK).
3. Uploads the APK as a workflow artifact and attaches it to the GitHub Release `v1.3.1`.

Signing: CI signs with `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` repository secrets. If `ANDROID_KEYSTORE_B64` is not set, the script generates a one-off keystore and the workflow uploads it as a 1-day artifact so it can be stored as a secret.

Local build (needs JDK 17 + Android SDK build-tools + platform):

```bash
ANDROID_HOME=/path/to/android-sdk apps/android/build-apk.sh
# → apps/android/build/MeeraFoodi-v1.3.1.apk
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
node --test services/cloudflare-worker/test/worker.test.mjs   # local tests, mocked providers
cp services/cloudflare-worker/.env.example services/cloudflare-worker/.env   # fill provider secrets
node scripts/deploy-worker.mjs                                 # deploy to api.meerafoodi.xyz
```

**Honest status:** the Worker is deployed and reachable. **Resend email verification is enabled** (`email:true`, sender `Meera Foodi <no-reply@meerafoodi.xyz>`; test sends accepted, wrong code rejected as `code_invalid`). **SMSGate is configured** (`sms:true`) with the new SMSGate account `P1Q9DO`, device `EBBQRn4CYWWJWIf0vX9Qa` (`motorola/malmo_gn`, state Active) and SIM 1 (`01917406407`, Banglalink), GSM-7 English OTP text. The Worker now detects SMSGate handset failures: `POST /v1/otp/send` polls the queued message briefly and returns `502 sms_permission_missing` (instead of a false `ok:true`) when the phone reports `send: Sending SMS message: uid 10878 does not have android.permission.SEND_SMS.` — every test message failed for that reason, so real handset delivery is **still not working**: the SMSGate app on the gateway phone must be allowed **SMS permission** (Android Settings → Apps → SMSGate → Permissions → SMS; if greyed out: ⋮ → All permissions → SMS → Allow; if restricted: More → Allow restricted settings), battery optimisation off, app online. After granting it, SMS OTP has to be retested. **Google Sign-In** is configured and verified end-to-end in the browser with `mdreanislam6@gmail.com` (OAuth callback → one-time ticket → profile exchange; `google:true`). **Live maps** use MapLibre GL JS 5.24.2 (BSD-3, vendored UMD build) with OpenStreetMap raster tiles; road routes and durations come from Worker `/v1/route`, which uses **OpenRouteService** (`api.heigit.org/openrouteservice/v2`, key configured as the `ORS_API_KEY` secret in the gitignored `services/cloudflare-worker/.env`; verified live `provider:"openrouteservice"`) and falls back to the public **OSRM** router if ORS fails. Note: `api.openrouteservice.org` is deprecated by HeiGIT and is being shut down in November 2026, so the Worker already uses the new `api.heigit.org` host. **Rider GPS tracking** uses Worker `/v1/track/push` and `/v1/track/get` (KV, 1 h TTL, 4 s write throttle); the rider shares phone GPS from the website `/rider` portal with the booking tracking code and the customer map polls it every 4 s. Google Maps was retired after Cloud billing failed (`OR_BACR2_59`) and Static Maps returned 403. In-app password login works offline on-device; registration and the website `/login` page use real one-time codes (SMS or email, chosen by the customer). bKash/Nagad/Card payments remain disabled (“শীঘ্রই আসছে”).

## Status

See `PROGRESS.md`, `PLAN.md`, `DECISIONS.md`, `AGENTS.md` and `docs/MeeraFoodi_Build_Prompt.md`.
