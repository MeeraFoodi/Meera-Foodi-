## Meera Foodi — Android APK (v2.0.0)

A brand-new native Flutter app with a fresh, fast RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark.

### What's new in v2.0.0
- **Native Flutter rewrite** — smooth 60fps UI, custom design system (`meera_ui`) and a JSON-driven screen renderer (`meera_screens`) so home and module pages are data-driven.
- **New look** — warm cream backgrounds, brand `#C8440B` header, grocery green `#15803D`, Ride blue `#1D4ED8`, shops violet `#6D28D9`; Hind Siliguri + Poppins fonts; animated Meera Foodi logo splash, 3-slide onboarding with original illustrations, and slide/fade transitions throughout.
- **New flow** — animated Splash → 3-slide Onboarding → Area setup (20 Dhaka areas + optional house/road) → Login or Guest browse → Home. Old v1.4 on-device accounts are not migrated; create a fresh session with phone/email OTP, Google or continue as guest.
- **Login** — phone OTP, email OTP and Google Sign-In through the real Meera Foodi API (`api.meerafoodi.xyz`); if a channel is not configured on the server the app says so instead of faking success.
- **Food, Grocery & Shops** — category filters, product rails, store lists, store pages, product detail with size/variant chips, search, favourites and a local cart with bill summary.
- **Ride (replaces Pharmacy)** — bike, CNG and car cards with estimated fares; pickup & drop across Dhaka areas; real road distance and travel time from the Worker `/v1/route` endpoint; fare breakdown (base + per-km, rounded to ৳5).
- **Parcel** — document, food, gift and other parcel types; pickup/drop, optional receiver phone, real distance estimate and ৳14/km fare breakdown.
- **Profile & Settings** — language (বাংলা / English), theme (system / light / dark), area & address, **Merchant Portal** and **Rider Portal** (opened from meerafoodi.xyz in-app, with browser fallback), help & support, about, privacy and terms.
- **Offers** — `MEERA20`, `FREEDEL`, `FLAT50` voucher tickets with copy-code.

### Coming soon (shown honestly in-app)
- Online checkout and order placement — no order endpoint on the Worker yet; the cart is saved on your device.
- Ride and parcel booking/tracking — fare estimates are real, but booking, driver assignment and live history are not live yet.
- Meera Wallet, in-app notifications/messages and support tickets.

### Notes
- App id `xyz.meerafoodi.app`, version `2.0.0` (200).
- APK is signed in CI with the same release keystore and certificate (SHA-256 `0ca42af1…a6456a9d`) and app id `xyz.meerafoodi.app` as v1.4.0, so it should install over v1.4.0 in place; old local accounts/cart/orders are not transferred. If Android says “App not installed”, uninstall v1.4.0 first.
- `MeeraFoodi-v2.0.0.apk` — 58,186,216 bytes (about 55.5 MB), SHA-256 `36b4210931e3a785791ae23dc724af319fc91bb3276a9b621d69f56cf437f775`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` and 12 unit tests pass in CI and locally.
