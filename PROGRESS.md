# Meera Foodi — Progress

## Done and verified
- **Brand assets:** copied byte-identical from the supplied originals to `assets/brand/`, `apps/web/public/brand/`, `apps/mobile/web/brand/` and `apps/android/res/` (launcher, adaptive foreground, splash logo).
- **Website:** built and deployed to Cloudflare Pages; `meerafoodi.xyz` + `www.meerafoodi.xyz` attached; demo strings removed from source; fonts self-hosted.
- **Mobile app logic (`apps/mobile/web/core.js`):** Node-tested — signup with ৳100 wallet bonus + recovery code, login, 5-failure → 60 s lockout, recovery-code reset, password change, guest mode, logout, delete account, cart store-conflict + replace, coupons (`MEERA20`, `FREEDEL`, `FLAT50`), wallet payment + 2% cashback, order timeline 0–120 s with rider assignment at 55 s, ride timeline 0–78 s (bike Dhanmondi→Gulshan ৳160), parcel timeline 0–75 s, custom requests, partner applications, notifications, bn/en formatting, persistence (~5.5 KB per user).
- **Mobile app UI (`apps/mobile/web`):** all views + router + event delegation written; browser-tested at 392 px with zero console errors and zero horizontal overflow on all 28 routes and unknown routes; flows exercised: signup → recovery sheet → done, product sheet + quick add, store conflict dialog, cart qty, invalid/valid coupon + remove, add address sheet, COD checkout, order auto-delivery + ৳12 cashback + 5★ rating + reorder, ride booking (swap, car, book), ride completion + rating, parcel booking + tracking, custom request + list, merchant partner application, change password (wrong + correct), logout, 5× wrong login lockout, recovery-code forgot password → login, theme toggle, language switch to English.
- **Android shell (`apps/android`):** manifest, resources, adaptive icon, splash window, `MainActivity.java`, `build-apk.sh`.
- **CI (`.github/workflows/android.yml`):** two successful runs verified (push run `52271490264` and secret-signing run `52271753928`). Both produce `MeeraFoodi-v1.0.0.apk` — 987,597 bytes (≈0.96 MB), signed with certificate SHA-256 `0ca42af1…56a9d` (stable across both runs). Release: https://github.com/MeeraFoodi/Meera-Foodi-/releases/tag/v1.0.0
- **Keystore handling:** generated in the first CI run, stored as repository secrets `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`; the temporary keystore artifact was deleted. No key material is in git.
- **Downloaded release APK checked:** 52 entries, 41 files under `assets/web/` (HTML, CSS, 10 JS files, fonts, brand PNGs), `classes.dex` (14,908 bytes with `MeeraNative`, `appassets.androidplatform.net`, `__meeraBack`), manifest contains `xyz.meerafoodi.app`, `MainActivity`, `android.permission.VIBRATE` and no `android.permission.INTERNET`.
- **Website re-checked live:** `https://meerafoodi.xyz/`, `/admin`, `/merchant`, `/rider` all return HTTP 200; no “demo” strings in the home HTML.

## Pending verification
- Installing and running the APK on a physical Android device / emulator (no Android runtime or emulator in this environment) — the shell code, signature and APK contents are verified, but real-device rendering, hardware back button, share sheet, vibration and status-bar theming have not been observed on a device.

## Pending / blocked on external inputs
- Server sync and real accounts (NestJS API + PostgreSQL/PostGIS + Redis not deployed).
- SMS/email sending (SMSGate / Resend credentials + DNS).
- bKash / Nagad / SSLCommerz payments and Google login.
- Merchant / rider dashboards inside the mobile app (applications are submitted from the app; portals are on the website).

## v1.1.0 — design, media, live map, mandatory login, auth gateway

### Done and verified
- **Onboarding + mandatory customer login:** 4-slide onboarding on first launch, then login/registration is required before any route; guest mode removed from the app; logged-out users are redirected to `#/login?next=…`. Tested in the browser at 392 px: onboarding → login gate → signup with email → recovery code → email step → skip, login by phone/password, profile email/mobile verification screens, honest “service not enabled yet” alerts from the live Worker (`/v1/config` = `false/false/false`), Google button message, no guest button, no console errors, no horizontal overflow (bn + en, light + dark).
- **Auth gateway Worker:** `services/cloudflare-worker` live at `https://api.meerafoodi.xyz` (Worker route + DNS, KV namespace, `TOKEN_SECRET` outside git); 9/9 unit tests pass; `/v1/health` and `/v1/config` verified live.
- **Media:** 58 free-licensed photos (Wikimedia Commons, attribution in `img/CREDITS.md`; 3.3 MB) for banners, service tiles, store covers, products, order items, onboarding and auth heroes; app uses them on home, stores, store detail, product sheet, cart, checkout, order lists, tracking and login. Verified natural sizes and zero broken images across routes.
- **Live tracking map:** bundled OpenStreetMap Dhaka mosaic (900×900, 205 KB, © OpenStreetMap contributors) with SVG route, pins, moving rider marker, “LIVE” chip, status, ETA and remaining-km text on order, ride and parcel tracking; dark-mode variant; place labels kept inside the frame. Verified in browser on active order/ride/parcel (live rider position, ETA, distance, 900 px map image loaded) and after completion.
- **Website redesign:** `apps/web` home uses a photo hero, photo service tiles, a 6-slide photo banner rail, photo vertical cards, photo store covers and product thumbnails (mirrored `/img/` from the app bundle, credits included); store page has a photo hero. `pnpm lint` + `pnpm build:web` pass; deployed to Cloudflare Pages; `https://meerafoodi.xyz/`, `/stores/`, `/admin/`, `/merchant/`, `/rider/` and `/img/...` assets return HTTP 200.
- **Android shell (v1.1.0, manifest versionCode 2; CI passes run number as versionCode):** `INTERNET` permission, `meerafoodi://oauth` intent filter, OAuth intent capture/delivery via `window.__meeraOAuth` (also on warm start via `onNewIntent`), non-asset requests handled by the network; build script + workflow defaults updated to `1.1.0`.

### Pending verification / not configured
- Real SMSGate, Resend and Google OAuth traffic is **not** configured in production yet (no provider secrets), so real SMS delivery, real verification emails and real Google sign-in have not been end-to-end tested. Setup steps: `services/cloudflare-worker/README.md`.
- **v1.1.0 APK built and downloaded from GitHub Release** (Actions run `52278720927`, success): `MeeraFoodi-v1.1.0.apk`, 4,707,281 bytes (≈4.7 MB), 110 entries (56 bundled image files, `auth.js`, `media.js`, `img/map/dhaka.jpg`, `img/CREDITS.md`), same signing certificate SHA-256 `0ca42af1…a6456a9d` as v1.0.0; binary manifest contains `meerafoodi`, `oauth`, `android.permission.INTERNET`, `1.1.0`, `MainActivity`, `VIEW`/`BROWSABLE`; `classes.dex` contains `appassets.androidplatform.net`, `__meeraOAuth`, `openExternal`, `getVersion`.
- Installing and running the v1.1.0 APK on a physical Android device / emulator is still not possible in this environment (no Android runtime here).
- Rider/parcel positions on the map come from the on-device timeline (no live GPS dispatch backend yet).

### Email verification enabled (Resend)
- Resend domain `meerafoodi.xyz` set up by the owner (public DNS shows SPF on `send.meerafoodi.xyz`, DKIM on `resend._domainkey.meerafoodi.xyz`, DMARC) and API key placed only in gitignored `services/cloudflare-worker/.env`.
- Worker redeployed with `node scripts/deploy-worker.mjs`: `/v1/config` on `api.meerafoodi.xyz` (both edge IPs tested with `--resolve`) and on `workers.dev` returns `email:true`, sender `Meera Foodi <no-reply@meerafoodi.xyz>`; `sms:false`, `google:false` remain honest.
- Verified with real requests from origin `https://appassets.androidplatform.net`: CORS preflight `204` with matching allow-origin; `POST /v1/email/send` for Resend's test recipient `delivered@resend.dev` → `{"ok":true,"channel":"email","expiresIn":600,"resendIn":60}`; invalid address → `invalid_email`; wrong code → `code_invalid` (`attemptsLeft:4`).
- Not yet observed: the actual inbox arrival of the code email in a real Gmail account (needs the owner to tap "Verify email" in the app / signup flow with their own address).

### Branded verification email template
- `services/cloudflare-worker/src/app.mjs` (`emailHtml` / `emailText`): replaced the plain green-text header with a table-based, inline-CSS branded email — white plate with the website wordmark (`https://meerafoodi.xyz/brand/wordmark.png`), brand tri-colour accent bar (`#D62839` / `#F4A300` / `#0E5A44`), green header, red dashed code box with 38 px code, Bengali + English copy, photo strip of four service banners hosted on `meerafoodi.xyz`, red CTA button, "didn't request this" note and footer links; plus a matching plain-text version. `PUBLIC_SITE_URL` binding (default `https://meerafoodi.xyz`) controls the absolute asset links.
- Worker tests extended (9/9 pass) to assert logo URL, photo strip, brand colours, CTA link and bilingual copy; HTML validated as balanced (9.4 KB, 5 images).
- Worker redeployed; a fresh test email with the new design was accepted by Resend for `mdreanislam01@gmail.com` (`ok:true`). Inbox rendering was not seen by us (Gmail may ask the recipient to tap "Display images" for a new sender).
