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
