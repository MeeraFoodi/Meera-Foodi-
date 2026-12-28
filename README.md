# Meera Foodi

Super-app for food, grocery, shopping, rides, parcels and custom requests — starting in Bangladesh (BDT, +880, Asia/Dhaka).

- Website (live): **https://meerafoodi.xyz** — customer home, `/merchant`, `/rider`, `/admin`
- Android APK: **GitHub Releases → `v1.0.0`** (`MeeraFoodi-v1.0.0.apk`), built by GitHub Actions

## Monorepo

- `apps/web` — Next.js (TypeScript) website: customer landing, partner portals and admin, exported as a static site to `apps/web/out` and deployed to Cloudflare Pages.
- `apps/mobile/web` — the Meera Foodi customer app (offline-first SPA: home, search, stores, cart, checkout, order tracking, rides, parcels, custom requests, wallet, profile, settings, help, policies, partner applications). Brand fonts and logo assets are bundled.
- `apps/android` — Android shell + build script (`aapt2` + `javac` + `d8` + `zipalign` + `apksigner`, no Gradle) that packages `apps/mobile/web` into the APK. No INTERNET permission.
- `apps/mobile` (Expo/React Native) — not used; see `DECISIONS.md` for why the Android app is a native WebView shell around the bundled app.
- `services/api` — NestJS API: not connected in this release (see `DECISIONS.md`).
- `packages/shared` — shared design tokens and types.
- `assets/brand` — final brand assets (never modify).
- `docs/` — product brief and build notes.

## Android APK

Built automatically by `.github/workflows/android.yml` on every push to `main` that touches `apps/android`, `apps/mobile/web` or the workflow. The workflow:

1. Sets up Java 17 and uses the Android SDK preinstalled on the runner.
2. Runs `apps/android/build-apk.sh` (bundles `apps/mobile/web`, compiles resources, builds and signs the APK).
3. Uploads the APK as a workflow artifact and attaches it to the GitHub Release `v1.0.0`.

Signing: CI signs with `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` repository secrets. If `ANDROID_KEYSTORE_B64` is not set, the script generates a one-off keystore and the workflow uploads it as a 1-day artifact so it can be stored as a secret.

Local build (needs JDK 17 + Android SDK build-tools + platform):

```bash
ANDROID_HOME=/path/to/android-sdk apps/android/build-apk.sh
# → apps/android/build/MeeraFoodi-v1.0.0.apk
```

## Web

```bash
pnpm install
pnpm dev:web          # local dev
pnpm build:web        # static export to apps/web/out
pnpm deploy:pages     # build + deploy to Cloudflare Pages (needs CLOUDFLARE_API_TOKEN)
```

## Status

See `PROGRESS.md`, `PLAN.md`, `DECISIONS.md`, `AGENTS.md` and `docs/MeeraFoodi_Build_Prompt.md`.
