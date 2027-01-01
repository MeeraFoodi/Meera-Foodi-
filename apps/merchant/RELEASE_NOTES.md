## Meera Foodi Merchant — Android APK (v2.0.3)

The separate Android app for **approved Meera Foodi merchants**, now with the newly supplied Merchant logo and shop-profile editing that applies after admin approval.

### New in v2.0.3
- **Newly supplied Merchant logo everywhere** — the Android launcher and adaptive icon, splash screen, login header and dashboard header now use the newly supplied Merchant logo at its natural size (resized only, no new artwork drawn).
- **Edit shop profile with admin approval** — Profile → Edit profile lets you request changes to owner name, shop name, email, business category and shop address. The request stays pending and your approved details stay active until an admin approves it in the private console; the screen shows pending, approved or rejected with the reason, and approved changes (including the shop name on your products) apply after approval. Phone number, NID, documents and payout account cannot be changed from profile editing.
- **Everything from v2.0.2 stays** — MF Merchant name, native Flutter dashboard, phone OTP + Google login, merchant registration and approval gate, live orders/store controls/products/earnings/payouts, automatic SHA-256-verified in-app updates, Bangla/English and light/dark themes.

### Notes
- App id `xyz.meerafoodi.merchant`, version `2.0.3` (6). Minimum Android 7.0 (API 24).
- Signed with the same Meera Foodi release keystore as earlier releases, so it updates in place.

---

## Meera Foodi Merchant — Android APK (v2.0.2)

The separate Android app for **approved Meera Foodi merchants**, now named **MF Merchant** everywhere Android and the app show its name.

### New in v2.0.2
- **Renamed to MF Merchant** — the Android launcher label, in-app title, dashboard/login/profile labels and notifications now show **MF Merchant** instead of Meera Foodi Merchant. App id, sign-in, approval flow, data and updates are unchanged.
- **Everything from v2.0.1 stays** — supplied Merchant icon, native Flutter dashboard, phone OTP + Google login, merchant registration and approval gate, live orders/store controls/products/earnings/payouts, automatic SHA-256-verified in-app updates, Bangla/English and light/dark themes.

### Notes
- App id `xyz.meerafoodi.merchant`, version `2.0.2` (5). Minimum Android 7.0 (API 24).
- Signed with the same Meera Foodi release keystore as v2.0.1, so it updates in place.

---

## Meera Foodi Merchant — Android APK (v2.0.1)

The separate Android app for **approved Meera Foodi merchants**, now with the supplied new Meera Foodi Merchant icon everywhere the app shows its brand.

### New in v2.0.1
- **New supplied Merchant icon everywhere** — the Android launcher and adaptive icon, splash screen, login header and dashboard header now use the new Meera Foodi Merchant icon supplied by the team, resized only (no new artwork drawn).
- **Everything from v2.0.0 stays** — native Flutter dashboard, phone OTP + Google login, merchant registration and approval gate, live orders/store controls/products/earnings/payouts, automatic SHA-256-verified in-app updates, Bangla/English and light/dark themes.

### Notes
- App id `xyz.meerafoodi.merchant`, version `2.0.1` (4). Minimum Android 7.0 (API 24).
- Signed with the same Meera Foodi release keystore as v2.0.0, so it updates in place.

---

## Meera Foodi Merchant — Android APK (v2.0.0)

The separate Android app for **approved Meera Foodi merchants**, rebuilt as a native Flutter app with the same `meera_ui` design system, logo, colours, layout and Bangla/English + light/dark support as the Meera Foodi customer app.

### New in v2.0.0
- **Native Flutter app replaces the WebView shell** — same app id (`xyz.meerafoodi.merchant`) and release keystore, so it updates in place over v1.0.x. Smooth native scrolling, bottom navigation and no browser chrome.
- **Login like the customer app** — phone OTP and Google (Chrome Custom Tab, `meerafoodimerchant://oauth`), with no email tab, no guest browse and no extra explanatory text. A number or Google account without a merchant application goes straight to the registration form with the phone prefilled.
- **Merchant-only registration in the app** — owner, phone, NID + photos, optional email, shop name/category/photos, trade licence, selfie + face-check time, present & permanent address, payout account and consent, with on-device photo compression. Pending, `needs_info` and rejected applications stay behind an approval status screen with review notes/issues, refresh, resubmit and switch account.
- **Native dashboard** — Home with store status, live order stats, pending-product notice, quick actions, 7-day sales chart and recent orders; Orders tab with filters and accept / preparing / ready / reject-with-reason actions (live to the customer and rider app); Products tab with add/edit/delete, photo upload and status filters (new or edited products go to admin moderation as `pending` and only appear in the customer catalogue once approved); Earnings tab with balance/reserved/available, payout request with live fee preview, payout history and per-order ledger; Profile with shop info, store settings, payout account, language, theme, update check, web portal and logout.
- **Store controls wired live** — open, pause (15/30/60 min), busy, closed until tomorrow, preparation time 5–180 min and Bangla/English store notes, all saved to the Worker for the customer app.
- **Automatic in-app updates** — checks the published Merchant release on launch and from Profile → App update, downloads the APK with progress, verifies SHA-256 and opens Android's installer; a banner stays visible until updated. The same APK is downloadable from `meerafoodi.xyz/merchant`.
- **Bangla by default**, instant English toggle, system/light/dark theme, customer-app brand orange `#C8440B`.

### Payment & limits (honest notes)
- **Cash only** in this release — no online payment and no in-app wallet.
- **Payouts** are requested in-app from the available ledger balance (whole taka, minimum and fee from the live fee schedule) after a payout account is saved; the admin team reviews each request manually. No automatic bank transfer.
- **Admin approval required** before login opens the dashboard; product changes are moderated before customers see them.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodimerchant://oauth`), not a native Google picker.
- **Photos** are compressed on the phone to fit the Worker's 450 KB upload limit; very large or unsupported files show an inline error instead of failing silently.

### Notes
- App id `xyz.meerafoodi.merchant`, version `2.0.0` (3). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the customer and Rider apps), so future Merchant updates install in place.
- Permissions: `INTERNET`, `REQUEST_INSTALL_PACKAGES`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Merchant portal: [meerafoodi.xyz/merchant](https://meerafoodi.xyz/merchant) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 23 automated tests pass.
