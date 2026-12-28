# AGENTS.md — working in this repo

## Ground rules
- Brand assets in `assets/brand/` and every copy (`apps/web/public/brand/`, `apps/mobile/web/brand/`, `apps/android/res/`) must stay **byte-identical** to the supplied originals. Never edit logo files.
- Never commit secrets, keystores, `.env` files or Cloudflare/GitHub tokens. `.gitignore` covers `*.keystore`, `*.jks`, `.env*`, `apps/android/build/`.
- No demo/stub wording in user-facing UI. If something is not wired up (payments, server sync), say so honestly (“শীঘ্রই আসছে” / Coming soon).
- Mobile login = customer only. No extra login options on the login screen.

## Layout
- `apps/web` — Next.js website (static export) → Cloudflare Pages `meerafoodi.xyz`.
- `apps/mobile/web` — mobile app source (HTML/CSS/JS). `index.html` loads `data.js`, `icons.js`, `core.js`, `media.js`, `auth.js`, `views-home.js`, `views-services.js`, `views-account.js`, `views-auth.js`, `views-settings.js`, `views-info.js`, `app.js`.
- `apps/mobile/web/auth.js` — `MFAuth` client for the auth Worker (base `https://api.meerafoodi.xyz`, override `localStorage["meerafoodi.apiBase"]`), capability cache, Bengali/English error messages.
- `apps/mobile/web/media.js` — `MEDIA` photo maps (`img/products`, `img/stores`, `img/banners`, `img/onboarding`) and `MEDIA.mapHTML()` live tracker: bundled OpenStreetMap mosaic by default, or a Google Maps Static API base layer when the Worker `/v1/config` supplies `maps.key` (`MEDIA.setGoogleMaps(key)`; route, pins, rider and chips stay as DOM/SVG overlays). `img` nodes carry `data-keep` so `app.js` preserves them across 1-second live re-renders instead of refetching. Images and credits live in `apps/mobile/web/img/` (do not remove credits).
- `services/cloudflare-worker` — auth gateway Worker (`src/app.mjs`, tests in `test/worker.test.mjs`); deployed by `scripts/deploy-worker.mjs` to `api.meerafoodi.xyz`; see its `README.md`.
- `apps/android` — Android shell (`src/xyz/meerafoodi/app/MainActivity.java`, `res/`, `AndroidManifest.xml`, `build-apk.sh`). The build copies `apps/mobile/web` into `assets/web`; never edit files under `apps/android/build/`.
- `.github/workflows/android.yml` — builds the APK, uploads the artifact and publishes the GitHub Release.
- `scripts/deploy-pages.mjs` — Cloudflare Pages deploy (`node scripts/deploy-pages.mjs --skip-build`).
- `scripts/deploy-worker.mjs` — auth Worker deploy (KV namespace, `TOKEN_SECRET` kept outside git, provider bindings from `services/cloudflare-worker/.env`).

## Conventions
- Mobile views: plain ES5 in IIFEs; register handlers on `ACTS`, `FORMS`, `INPUTS`, `CHANGES` (declared in `views-home.js`); always escape text with `MF.esc`, use `MF.L(bn, en)` for copy, `MF.money()` / `MF.num()` for numbers, `ic()` for icons, and the CSS variables in `app.css`.
- Every interactive element needs `data-act` (or `data-form` / `data-input`) and min 48dp touch height; test at 392 px width in light and dark, bn and en.
- Check with `node --check apps/mobile/web/*.js` after edits.
- Domain logic changes go in `core.js` and must keep working with the pure-JS SHA-256 and `localStorage` persistence.

## Verification checklist before pushing
1. `for f in apps/mobile/web/*.js; do node --check "$f"; done`
2. Open `apps/mobile/web` on a local server and sweep all routes for console errors and horizontal overflow.
3. `pnpm build:web` when the website changed.
4. `node --test services/cloudflare-worker/test/worker.test.mjs` when the Worker changed.
5. Push to `main`; watch `gh run list --workflow android.yml` and confirm the Release asset exists.
