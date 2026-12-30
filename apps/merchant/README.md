# Meera Foodi Merchant (v2.0.1)

Native Android app for **approved Meera Foodi merchants**: manage the shop's
open/pause state, accept and progress incoming food / grocery / shop /
pharmacy orders, add or edit products, track earnings and request payouts,
and update the merchant application — all connected live to the same Worker
APIs as the customer app, the website merchant portal and the private admin
console. Bangla by default, English toggle, light / dark / system theme,
Meera Foodi logo, colours and header — original code and design.

- App id `xyz.meerafoodi.merchant`, namespace `xyz.meerafoodi.merchant`,
  version `2.0.1+4`, Flutter 3.50.4 / Dart 3.14.4, minimum Android 7.0
  (API 24).
- Brand palette: the customer app's burnt-orange primary `#C8440B` on cream
  `#FEF6E5` (dark mode `#0E1626`) via the default `MfTheme`; module accents
  stay the shared RapidMart-style colours (grocery green, ride blue, shops
  violet, parcel amber, pharmacy sky).
- Shares the `meera_ui` design system with the customer app via a path
  dependency (`../flutter/packages/meera_ui`); fonts are shared byte-identical copies and the brand assets are this app's
  team-supplied Meera Foodi Merchant icon (resized only).
- Separate app from the customer app, Rider app and the website
  `https://meerafoodi.xyz/merchant` portal; signed with the Meera Foodi
  release keystore so updates install in place.

## Merchant flow

1. **Login** (`lib/screens/login_screen.dart`) — phone OTP and Google only
   (Chrome Custom Tab, callback `meerafoodimerchant://oauth`, Worker start
   URL `/v1/auth/google/start?app=merchant`), laid out like the customer
   app's login screen with no extra explanatory text, no email tab and no
   guest browse. A phone number or Google account with no merchant
   application is routed straight into the merchant registration form.
2. **Registration / resubmit** (`lib/screens/registration_screen.dart`) —
   collects only merchant information: owner name, phone, NID number and
   photos, optional email, shop name/category/photos, trade licence (number
   + photo), selfie + face-check time, present & permanent address (15
   partner areas), payout account (bKash / Nagad / bank) and consent.
   Photos are compressed on-device and uploaded to `POST /v1/partner/media`.
   A `needs_info` / `rejected` application can be edited and resubmitted with
   the stored partner token.
3. **Approval gate** (`lib/screens/status_screen.dart`) — the partner login
   payload is returned for every status, but the dashboard only opens for an
   `approved` application. Pending, `needs_info` and rejected applications
   stay on the status screen with their application id, review note / issues,
   a refresh button, resubmit and switch-account actions.
4. **Dashboard** (`lib/screens/shell.dart`, `home_tab.dart`) — five tabs:
   Home (store status, stats, pending products, quick actions, 7-day chart,
   recent orders), Orders (filters, accept / start preparing / mark ready /
   reject with reason, 30 s polling), Products (status filters, add/edit/
   delete with photo, max 40; every write goes back to admin moderation as
   `pending`), Earnings (ledger balance, reserved/available, payout request
   with live fee preview, payout history, per-order ledger) and Profile
   (shop info, application id, store settings, payout account, language,
   theme, in-app update check, web portal link, logout).
5. **Store & product sync** — store availability, preparation time and notes
   save through `PUT /v1/partner/store`; products save through
   `/v1/partner/products` and stay `pending` until the admin approves them,
   after which they appear in the customer catalogue. Orders come from real
   customer checkouts and every merchant action is visible to the customer,
   rider and admin console.
6. **In-app automatic updates** (`lib/core/updater.dart`,
   `lib/widgets/update_sheet.dart`) — checks
   `GET /v1/app/latest/merchant` on launch and from Profile → App update,
   downloads the signed APK with progress and SHA-256 verification, then
   hands it to Android's package installer (with the "install unknown apps"
   permission flow). A banner stays above the bottom bar until updated.
   The APK is also published at
   `https://meerafoodi.xyz/merchant`.

## Payment & limits (honest notes)

- **Cash only** in this release — no online payment or in-app wallet.
- **Payouts** are requested in-app from the merchant's available ledger
  balance (whole taka, minimum and fee from the live fee schedule) after a
  payout account is saved. The admin team reviews each request manually; no
  automatic bank transfer is implied.
- **Admin approval is required** before login opens the dashboard and before
  any product or store change becomes visible to customers (products are
  moderated). Applying again with an existing active phone shows a login
  hint instead of duplicating the application.
- **Google sign-in** uses the Chrome Custom Tab flow
  (`meerafoodimerchant://oauth`), not a native Google picker.

## Development

```bash
cd apps/merchant
flutter pub get
flutter analyze
flutter test
flutter build apk --release
```

Android release signing reads `android/key.properties` (git-ignored) and is
supplied by `.github/workflows/merchant-android.yml` from the same
`ANDROID_KEYSTORE_*` secrets as the customer and Rider apps. Without it,
local release builds fall back to the debug key.

- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Merchant portal:
  [meerafoodi.xyz/merchant](https://meerafoodi.xyz/merchant) · API:
  [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 23 automated tests pass.
