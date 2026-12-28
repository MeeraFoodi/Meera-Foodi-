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
| Customer Android app | `apps/mobile/web` + `apps/android` → GitHub Release `v1.1.0` APK | Built in CI |
| Auth gateway | `services/cloudflare-worker` → https://api.meerafoodi.xyz | Live (providers not configured yet) |

## Mobile app (v1.1.0)
- **Shell:** single-activity Android app (`xyz.meerafoodi.app`), minSdk 23, targetSdk 34, portrait, `VIBRATE` + `INTERNET`, `meerafoodi://oauth` deep-link intent filter for the Google callback, `MeeraNative` JS bridge (`vibrate`, `setTheme`, `share`, `copy`, `openExternal`, `finishApp`, `getVersion`) + `window.__meeraOAuth({ticket,state,error})`, hardware back handled by `window.__meeraBack()` with double-back-to-exit.
- **First launch:** 4-slide onboarding → mandatory customer login/registration (no guest mode). Signup = name, mobile, optional email, password + recovery code; then optional email verification. Login = mobile/email + password, mobile OTP login (SMSGate via Worker), or Continue with Google (Worker OAuth → `meerafoodi://oauth`).
- **Media:** 58 bundled photos (Wikimedia Commons, CC/PD; `img/CREDITS.md`) for banners, service tiles, store covers, product tiles, order items, onboarding/auth heroes.
- **Branding:** adaptive launcher icon (white background + `ic_fg`), legacy `ic_launcher.png`, OS starting window with `logo-full.png` on white, in-app splash with `logo-full.png`.
- **App:** 28 routes — home, search, stores, store, cart, checkout, order tracking, orders, favourites, offers, notifications, ride booking/tracking/history, parcel booking/tracking/history, custom request + list, profile, wallet, addresses, settings, help, about, policies, partner application, login (customer login/register/forgot password only).
- **Domain rules** live in `apps/mobile/web/core.js` and were unit-tested in Node (auth, salted SHA-256, lockout, recovery reset, cart conflict, coupons, wallet, cashback, order/ride/parcel timelines, custom requests, partner applications, notifications, persistence).
- **Live tracking map:** bundled OpenStreetMap Dhaka mosaic (`img/map/dhaka.jpg`, zoom 13, 900×900, © OpenStreetMap contributors) with Web-Mercator projection, route line, moving rider marker, live/status/ETA chips and remaining-km text for active orders, rides and parcels; rider position is computed from the on-device timeline (no live GPS backend yet).

## Website (already live)
- Next.js static export with the brand fonts self-hosted, demo wording removed, on-device generated recovery code instead of a fixed OTP, automatic ride/parcel progression.
- Deployed by `scripts/deploy-pages.mjs` through the Cloudflare Pages REST API.

## Not done / needs external inputs
- Auth gateway Worker is live. **Email verification (Resend)** (`email:true`) and **Google Sign-In** (`google:true`, verified end-to-end with `mdreanislam6@gmail.com`) are configured | **SMSGate** is configured (`sms:true`) but OTP delivery fails on the phone modem (`RESULT_RIL_MODEM_ERR`) pending owner SIM/modem checks. **Google Maps** key is on the Worker (`maps.enabled:true`), pending Google Cloud billing enablement before the app switches from the OSM fallback.
- Real server sync (NestJS + PostgreSQL/PostGIS + Redis), payment gateways (bKash, Nagad, SSLCommerz), and a live GPS dispatch feed for riders — require credentials/hosting not available here. The APK is offline-first with on-device login data and marks bKash/Nagad/Card as “শীঘ্রই আসছে”.
