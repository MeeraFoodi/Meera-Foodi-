# Meera Foodi

Super-app for food, grocery, shopping, rides, parcels and custom requests — starting in Bangladesh (BDT, +880, Asia/Dhaka).

- Website (live): **https://meerafoodi.xyz** — customer home, `/stores`, `/offers`, `/merchant`, `/rider`, `/admin` (v1.1 design refresh with photos from Wikimedia Commons)
- Android APK: **GitHub Releases → `v1.1.0`** (`MeeraFoodi-v1.1.0.apk`), built by GitHub Actions
- Auth gateway (live): **https://api.meerafoodi.xyz** — Cloudflare Worker for SMS OTP (SMSGate), email verification (Resend) and Google Sign-In; provider status is honest via `GET /v1/config`

## Monorepo

- `apps/web` — Next.js (TypeScript) website: customer landing, partner portals and admin, exported as a static site to `apps/web/out` and deployed to Cloudflare Pages.
- `apps/mobile/web` — the Meera Foodi customer app (offline-first SPA: mandatory onboarding + customer login/registration on first launch, Google sign-in button, SMS OTP login, email verification, home with photo banners, stores with photos, cart, checkout, live OpenStreetMap order/ride/parcel tracking, wallet, profile with email/mobile verification, settings, help, policies, partner applications). Brand fonts, logos, photos and the Dhaka map mosaic are bundled (`img/CREDITS.md`).
- `apps/android` — Android shell + build script (`aapt2` + `javac` + `d8` + `zipalign` + `apksigner`, no Gradle) that packages `apps/mobile/web` into the APK. `INTERNET` permission is used for the auth gateway and remote product images; `meerafoodi://oauth` deep link returns from Google Sign-In.
- `services/cloudflare-worker` — auth gateway Worker (KV + HMAC tokens + rate limits): `/v1/otp/*`, `/v1/email/*`, `/v1/auth/google/*`, `/v1/config`, `/v1/health`. See `services/cloudflare-worker/README.md` for setup (SMSGate, Resend, Google OAuth) and `scripts/deploy-worker.mjs`.
- `apps/mobile` (Expo/React Native) — not used; see `DECISIONS.md` for why the Android app is a native WebView shell around the bundled app.
- `services/api` — NestJS API: not connected in this release (see `DECISIONS.md`).
- `packages/shared` — shared design tokens and types.
- `assets/brand` — final brand assets (never modify).
- `docs/` — product brief and build notes.

## Android APK

Built automatically by `.github/workflows/android.yml` on every push to `main` that touches `apps/android`, `apps/mobile/web` or the workflow. The workflow:

1. Sets up Java 17 and uses the Android SDK preinstalled on the runner.
2. Runs `apps/android/build-apk.sh` (bundles `apps/mobile/web`, compiles resources, builds and signs the APK).
3. Uploads the APK as a workflow artifact and attaches it to the GitHub Release `v1.1.0`.

Signing: CI signs with `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` repository secrets. If `ANDROID_KEYSTORE_B64` is not set, the script generates a one-off keystore and the workflow uploads it as a 1-day artifact so it can be stored as a secret.

Local build (needs JDK 17 + Android SDK build-tools + platform):

```bash
ANDROID_HOME=/path/to/android-sdk apps/android/build-apk.sh
# → apps/android/build/MeeraFoodi-v1.1.0.apk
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

**Honest status:** the Worker is deployed and reachable. **Resend email verification is enabled** (`email:true`, sender `Meera Foodi <no-reply@meerafoodi.xyz>`; test sends accepted, wrong code rejected as `code_invalid`). **SMSGate is configured** (`sms:true`, Cloud device active, SIM 2 chosen, GSM-7 English OTP text); one test SMS was Delivered, but OTP sends fail on the phone modem with `RESULT_RIL_MODEM_ERR`, so real OTP delivery is not verified yet. **Google Sign-In** is configured and verified end-to-end in the browser with `mdreanislam6@gmail.com` (OAuth callback → one-time ticket → profile exchange; `google:true`). **Google Maps** is configured on the Worker (`maps.enabled=true`) and supported by the app, but Google returns HTTP 403 until billing is enabled on the Google Cloud project, so maps still fall back to the bundled OpenStreetMap mosaic. The in-app login/registration (phone + password, optional email) works fully offline on-device; bKash/Nagad/Card payments remain disabled (“শীঘ্রই আসছে”).

## Status

See `PROGRESS.md`, `PLAN.md`, `DECISIONS.md`, `AGENTS.md` and `docs/MeeraFoodi_Build_Prompt.md`.
