# AGENTS.md — working in this repo

## Ground rules
- Brand assets in `assets/brand/` and every copy (`apps/web/public/brand/`, `apps/mobile/web/brand/`, `apps/android/res/`) must stay **byte-identical** to the supplied originals. Never edit logo files.
- Never commit secrets, keystores, `.env` files or Cloudflare/GitHub tokens. `.gitignore` covers `*.keystore`, `*.jks`, `.env*`, `apps/android/build/`.
- No demo/stub wording in user-facing UI. If something is not wired up (payments, server sync), say so honestly (“শীঘ্রই আসছে” / Coming soon).
- Mobile login = customer only. No extra login options on the login screen.

## Layout
- `apps/web` — Next.js website (static export) → Cloudflare Pages `meerafoodi.xyz`. No admin pages here (public `/admin` was removed). Partner portals: `src/components/PartnerPortal.tsx` + `src/lib/partner.ts` on `/merchant` and `/rider`; public shop catalogue at `/catalogue` (`src/app/catalogue/page.tsx`) reading `/v1/catalog/products`. Live maps: `src/components/LiveMap.tsx` (+ `TrackCodeRow`), rider GPS panel `src/components/RiderGps.tsx` on `/rider`, helpers in `src/lib/livemap.ts`, MapLibre UMD vendored at `public/vendor/` (no npm dependency).
- `apps/mobile/web` — mobile app source (HTML/CSS/JS). `index.html` loads `data.js`, `icons.js`, `core.js`, `media.js`, `auth.js`, `views-home.js`, `views-services.js`, `views-account.js`, `views-auth.js`, `views-settings.js`, `views-info.js`, `app.js`.
- `apps/mobile/web/auth.js` — `MFAuth` client for the auth Worker (base `https://api.meerafoodi.xyz`, override `localStorage["meerafoodi.apiBase"]`), capability cache, Bengali/English error messages.
- `apps/mobile/web/media.js` — `MEDIA` photo maps (`img/products`, `img/stores`, `img/banners`, `img/onboarding`) and `MEDIA.mapHTML()` live tracker: the `.live-map` card contains a MapLibre + OpenStreetMap layer (`.map-gl[data-keep]`, rendered by `apps/mobile/web/map.js` `MFMap` using the vendored `vendor/maplibre-gl.js` 5.24.2) over the bundled OpenStreetMap mosaic + SVG fallback (used offline or without WebGL2). Route, pins, rider and chips are DOM/SVG overlays; `map.js` fetches Worker `/v1/route` and polls `/v1/track/get` for rider GPS. `[data-keep]` nodes are preserved across 1-second live re-renders and `MFMap.sync(view)` reconciles them. Tracking codes come from `MF.trackCodeOf(rec)` (`core.js`). Images and credits live in `apps/mobile/web/img/` (do not remove credits). No Google Maps code remains.
- `services/cloudflare-worker` — auth gateway + map + partner API Worker (`src/app.mjs`, admin 2FA + ops module `src/admin.mjs`, partner platform module `src/partners.mjs`; tests in `test/worker.test.mjs`, `test/admin.test.mjs`, `test/partners.test.mjs`): OTP/email/Google auth, `/v1/route` (OpenRouteService when `ORS_API_KEY` is set, public OSRM fallback), `/v1/track/push|get` (KV `trk:<CODE>`, 1 h TTL, 4 s write throttle), `/v1/config`, `/v1/admin/*` (passkey/TOTP 2FA, trusted device 72 h, sessions, role checks, audit); deployed by `scripts/deploy-worker.mjs` to `api.meerafoodi.xyz`; see its `README.md`.
- `apps/console` — private admin console static app (`public/`) deployed to its own Cloudflare Pages project on an unguessable subdomain. **Never put its real hostname, `ADMIN_BOOTSTRAP_TOKEN` or `ADMIN_HOST`/`ADMIN_ORIGIN` values in tracked files, docs or commits** — they live only in gitignored `services/cloudflare-worker/.env`, `~/.config/opencode/secrets/meera-admin.env` and Cloudflare. No external scripts/styles (strict CSP; use classes, not inline styles/scripts).
- `apps/android` — Android shell (`src/xyz/meerafoodi/app/MainActivity.java`, `res/`, `AndroidManifest.xml`, `build-apk.sh`). The build copies `apps/mobile/web` into `assets/web`; never edit files under `apps/android/build/`.
- `.github/workflows/android.yml` — builds the APK, uploads the artifact and publishes the GitHub Release.
- `scripts/deploy-pages.mjs` — Cloudflare Pages deploy (`node scripts/deploy-pages.mjs --skip-build`; `--dir=<path>`, `--project=<name>`, `--domains=a,b` for other static apps such as the console; loads `services/cloudflare-worker/.env` as non-overriding env fallback).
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
4. `node --test services/cloudflare-worker/test/*.test.mjs` when the Worker or admin security changed.
   - Never commit or print admin hostname/bootstrap token; check `git diff --cached | grep -i` before pushing.
5. Push to `main`; watch `gh run list --workflow android.yml` and confirm the Release asset exists.
