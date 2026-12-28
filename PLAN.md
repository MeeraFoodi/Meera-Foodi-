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
| Customer Android app | `apps/mobile/web` + `apps/android` → GitHub Release `v1.0.0` APK | Built in CI |

## Mobile app (v1.0.0)
- **Shell:** single-activity Android app (`xyz.meerafoodi.app`), minSdk 23, targetSdk 34, portrait, no INTERNET permission (VIBRATE only), `MeeraNative` JS bridge (`vibrate`, `setTheme`, `share`, `copy`, `openExternal`, `finishApp`, `getVersion`), hardware back handled by `window.__meeraBack()` with double-back-to-exit.
- **Branding:** adaptive launcher icon (white background + `ic_fg`), legacy `ic_launcher.png`, OS starting window with `logo-full.png` on white, in-app splash with `logo-full.png`.
- **App:** 28 routes — home, search, stores, store, cart, checkout, order tracking, orders, favourites, offers, notifications, ride booking/tracking/history, parcel booking/tracking/history, custom request + list, profile, wallet, addresses, settings, help, about, policies, partner application, login (customer login/register/forgot password only).
- **Domain rules** live in `apps/mobile/web/core.js` and were unit-tested in Node (auth, salted SHA-256, lockout, recovery reset, cart conflict, coupons, wallet, cashback, order/ride/parcel timelines, custom requests, partner applications, notifications, persistence).

## Website (already live)
- Next.js static export with the brand fonts self-hosted, demo wording removed, on-device generated recovery code instead of a fixed OTP, automatic ride/parcel progression.
- Deployed by `scripts/deploy-pages.mjs` through the Cloudflare Pages REST API.

## Not done / needs external inputs
- Real server sync (NestJS + PostgreSQL/PostGIS + Redis), SMS/email delivery (SMSGate, Resend DNS), payment gateways (bKash, Nagad, SSLCommerz), Google login — require credentials/hosting not available here. The APK is offline-first with on-device data and marks bKash/Nagad/Card as “শীঘ্রই আসছে”.
