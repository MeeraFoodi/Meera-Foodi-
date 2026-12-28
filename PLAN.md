# Meera Foodi — Plan

## Product
Meera Foodi is a super app for Dhaka: food delivery, grocery, shopping, rides (bike/CNG/car), parcels and custom requests, with a wallet, in Bangla and English, light and dark themes.

## Surfaces
| Surface | Where | Status |
| --- | --- | --- |
| Customer website | `apps/web` → https://meerafoodi.xyz | Live (Cloudflare Pages) |
| Merchant portal | https://meerafoodi.xyz/merchant | Live (web) |
| Rider portal | https://meerafoodi.xyz/rider | Live (web) |
| Admin | https://meerafoodi.xyz/admin | Live (web) |
| Customer Android app | `apps/mobile/web` + `apps/android` → GitHub Release `v1.3.1` APK | Built in CI |
| Auth gateway + map API | `services/cloudflare-worker` → https://api.meerafoodi.xyz | Live (new SMSGate account configured, handset delivery pending phone online; OpenRouteService routing live, OSRM fallback) |

## Mobile app (v1.3.1)
- **Shell:** single-activity Android app (`xyz.meerafoodi.app`), minSdk 23, targetSdk 34, portrait, `VIBRATE` + `INTERNET`, `meerafoodi://oauth` deep-link intent filter for the Google callback, `MeeraNative` JS bridge (`vibrate`, `setTheme`, `share`, `copy`, `openExternal`, `finishApp`, `getVersion`) + `window.__meeraOAuth({ticket,state,error})`, hardware back handled by `window.__meeraBack()` with double-back-to-exit.
- **First launch:** 4-slide onboarding → mandatory customer login/registration (no guest mode). Signup = name, mobile, email (required if email OTP is chosen), password → the customer picks **SMS or email OTP** → the account (with recovery code) is created only after `/v1/otp/verify` or `/v1/email/verify` succeeds. Login = mobile/email + password, mobile OTP login (SMSGate via Worker), or Continue with Google (Worker OAuth → `meerafoodi://oauth`).
- **Media:** 58 bundled photos (Wikimedia Commons, CC/PD; `img/CREDITS.md`) for banners, service tiles, store covers, product tiles, order items, onboarding/auth heroes.
- **Branding:** adaptive launcher icon (white background + `ic_fg`), legacy `ic_launcher.png`, OS starting window with `logo-full.png` on white, in-app splash with `logo-full.png`.
- **App:** 28 routes — home, search, stores, store, cart, checkout, order tracking, orders, favourites, offers, notifications, ride booking/tracking/history, parcel booking/tracking/history, custom request + list, profile, wallet, addresses, settings, help, about, policies, partner application, login (customer login/register/forgot password only).
- **Domain rules** live in `apps/mobile/web/core.js` and were unit-tested in Node (auth, salted SHA-256, lockout, recovery reset, cart conflict, coupons, wallet, cashback, order/ride/parcel timelines, custom requests, partner applications, notifications, persistence).
- **Live tracking map (v1.2.0):** MapLibre GL JS 5.24.2 (vendored UMD) + OpenStreetMap raster tiles on order, ride and parcel tracking (`apps/mobile/web/map.js`, `MFMap`), with the bundled OSM mosaic (`img/map/dhaka.jpg`) kept as the offline / no-WebGL2 fallback. Road line, distance and duration come from Worker `/v1/route` (OpenRouteService when `ORS_API_KEY` is set, public OSRM fallback; browser cache 6 h, Worker KV cache 7 days; straight line until it loads). Each booking carries a tracking code (`MF1004-XXXX` style, booking id as fallback); the rider shares phone GPS from the website `/rider` portal and the map polls `/v1/track/get` every 4 s while the trip is active. A fresh GPS fix wins; otherwise the rider marker follows the trip timeline along the road.

## Website (already live)
- Next.js static export with the brand fonts self-hosted, `/login` uses real Worker OTP (customer chooses SMS or email), demo wording removed, on-device generated recovery code instead of a fixed OTP, automatic ride/parcel progression.
- Deployed by `scripts/deploy-pages.mjs` through the Cloudflare Pages REST API.
- **Live map + rider GPS (v1.2.0):** `LiveMap` (vendored MapLibre GL JS `/vendor/maplibre-gl.js`, OSM tiles, Worker road route, rider GPS poll) on `/orders/track`, `/ride` and `/parcel`, with a copyable tracking-code row; rider portal `/rider` has a “Share live GPS” panel (active-task chips or manual code, `navigator.geolocation.watchPosition`, push every 5 s, permission/error status).

## Not done / needs external inputs
- Auth gateway Worker is live. **Email verification (Resend)** (`email:true`) and **Google Sign-In** (`google:true`, verified end-to-end with `mdreanislam6@gmail.com`) are configured | **SMSGate** is configured (`sms:true`) with the new account `P1Q9DO` / device `EBBQRn4CYWWJWIf0vX9Qa` / SIM 1 (`01917406407`); the Worker now reports an immediate handset failure honestly (`502 sms_permission_missing`; polls the SMSGate message for up to 6 s) because the SMSGate app on the phone lacks the Android **SMS permission** (`uid 10878 does not have android.permission.SEND_SMS`) — the owner must allow SMS for SMSGate in Android settings (Settings → Apps → SMSGate → Permissions → SMS; if greyed out use ⋮ → All permissions or More → Allow restricted settings) and then retest. **Live map stack (v1.2.0):** MapLibre + OpenStreetMap tiles, Worker `/v1/route` and `/v1/track/*` are live. **OpenRouteService is configured** (`ORS_API_KEY` from the owner's HeiGIT account, stored only in the gitignored `services/cloudflare-worker/.env` and as a Worker secret; Worker calls `https://api.heigit.org/openrouteservice/v2/directions/{profile}` with the key in the `Authorization` header). `/v1/config` → `routing.provider:"openrouteservice"`; verified live (e.g. 23.7509,90.3935 → 23.7806,90.4074: `provider:"openrouteservice"`, 5,382 m, 367 s, 101 points; 23.7419,90.3803 → 23.7806,90.4074: 6,383 m, 502 s, 105 points). Public OSRM stays as automatic fallback if ORS fails. Google Maps was retired (Cloud billing error `OR_BACR2_59`).
- Real server sync (NestJS + PostgreSQL/PostGIS + Redis), payment gateways (bKash, Nagad, SSLCommerz), and a native rider app with background GPS — require credentials/hosting not available here. Rider GPS today is browser geolocation on the website `/rider` portal (screen on, HTTPS). The APK is offline-first with on-device login data and marks bKash/Nagad/Card as “শীঘ্রই আসছে”.
