## Meera Foodi — Android APK (v2.12.2)

Native Flutter customer app — the newly supplied Meera Foodi logo replaces the earlier logo everywhere, and customers can now request profile changes that apply after admin approval.

### New in v2.12.2
- **Newly supplied Meera Foodi logo everywhere** — the Android launcher and adaptive icon, splash screen, in-app logos and the website favicon, PWA icons and legacy web logo now use the newly supplied Meera Foodi artwork, kept at its natural size (no new artwork drawn, no extra zoom).
- **Edit profile with admin approval** — Profile now has an Edit profile screen for your name and optional email (your verified login mobile number stays the same). Saving sends a change request to the Meera Foodi team; your current details stay active and visible until an admin approves the request in the private console. The screen shows the pending request, its approved/rejected state and any rejection reason, and the approved name updates across the app after approval.
- **Everything from v2.12.1 stays** — live Admin coupons, live Merchant store availability and preparation stages, Custom Order, Pharmacy, multi-store cart/checkout, cash-on-delivery ordering, live ride/parcel booking, background push, in-app updates and all earlier features. Online payment and wallet top-up remain “শীঘ্রই আসছে” (cash only).

### Notes
- App id `xyz.meerafoodi.app`, version `2.12.2` (313). Minimum Android 7.0 (API 24).
- Built with the same Meera Foodi release keystore as earlier releases, so it updates in place; settings, cart, favourites, saved place, bookings and orders are kept.
- Logo files are only resized/cropped/padded from the supplied artwork; no generated or redrawn logo is included.
- Profile edits need a login session created on v2.12.2 or later; sessions from older versions can browse and refresh, and editing asks you to sign in again.

---

## Meera Foodi — Android APK (v2.12.1)

Native Flutter customer app — the supplied new Meera Foodi icon now replaces the old branding everywhere the app shows it.

### New in v2.12.1
- **New supplied Meera Foodi icon everywhere** — the Android launcher and adaptive icon, splash screen, onboarding/login headers, empty-state cards, profile and about screens now use the new Meera Foodi icon supplied by the team, resized only (no new artwork drawn). The website favicon/app icons and PWA icons use the same supplied customer icon.
- **Everything from v2.12.0 stays** — live Admin coupons, live Merchant store availability and preparation stages, Custom Order, Pharmacy, multi-store cart/checkout, cash-on-delivery ordering, live ride/parcel booking, background push, in-app updates and all earlier features. Online payment and wallet top-up remain “শীঘ্রই আসছে” (cash only).

### Notes
- App id `xyz.meerafoodi.app`, version `2.12.1` (312). Minimum Android 7.0 (API 24).
- Built with the same Meera Foodi release keystore as v2.12.0, so it updates in place; settings, cart, favourites, saved place, bookings and orders are kept.
- Icon files are only resized/copied from the supplied PNGs; no generated or redrawn logo is included.

---

## Meera Foodi — Android APK (v2.12.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, custom order, parcel and pharmacy in one place, in Bangla or English, light or dark. v2.12.0 connects the app live to the Admin and Merchant portals.

### New in v2.12.0
- **Live coupons from the Admin portal** — the Offers tab and the checkout coupon chips now load the active coupons managed in the private Admin console (`GET /v1/coupons`) instead of showing only the bundled list. A new coupon added by the team, a paused coupon, an expired coupon or a completely empty list is reflected immediately; the discount is still calculated and validated on the server. Bundled defaults remain only as the offline fallback.
- **Store availability from the Merchant portal** — approved storefronts now carry their live open / paused / busy / closed state, preparation time, opening hours and a store notice. A paused, busy or closed store shows a clear banner with the store's own notice (for example when it reopens), the prep time appears on the store info card, and adding items from a closed store is blocked in the shop, product page and checkout so an order is never sent to a store that is not taking orders.
- **Merchant order stages on tracking** — partner-store orders now show what the store is doing: reviewing the order, accepted, preparing your order, or packed and ready for the rider. If the store cannot accept the order, the tracking screen explains that the store could not take it and shows the store's reason, and the order is cancelled cleanly.
- **Everything from v2.11.0 stays** — Custom Order module with rider extra charge, Pharmacy module, multi-store cart and checkout, complete runtime permission flows, moderated per-item reviews, background push through Firebase Cloud Messaging, live approved merchant products, cash-on-delivery ordering, in-app support tickets, the complete Bangladesh location list, live map tracking with route/ETA, and live ride/parcel booking. Online payment and wallet top-up remain “শীঘ্রই আসছে” (coming soon); payments are cash only.

### Notes
- App id `xyz.meerafoodi.app`, version `2.12.0` (311). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore, so it updates over v2.11.0 in place.
- Permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS` (asked once at first launch and in Profile → Permissions), `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` (asked when using GPS/place picker), `REQUEST_INSTALL_PACKAGES` (in-app updates). Camera/files for Custom Order item photos and the image picker use Android's system pickers; calls open the dialer externally. No `CALL_PHONE`, camera or background-location permission is used.
- Map tiles and place data: © OpenStreetMap contributors; bundled Bangladesh locations derived from HedaetShahriar/bangladesh-locations-dataset v1.5.0 (MIT, licence in `assets/data/bd_locations_LICENSE.txt`). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Built on Flutter 3.50.4. `flutter analyze` clean; 170 automated tests pass.

---

## Meera Foodi — Android APK (v2.11.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, custom order, parcel and pharmacy in one place, in Bangla or English, light or dark. v2.11.0 replaces the Shops module on home with a full Custom Order flow.

### New in v2.11.0
- **Custom Order module on home** — the home module grid still has six tiles: Food, Grocery, Ride, **Custom Order**, Parcel and Pharmacy. Shops is completely removed from the customer app and its tile now opens **Custom Order / কাস্টম অর্ডার**, keeping the violet `#6D28D9` colour with its own original illustration, app-bar banner and module screen. (Existing shop data/products are simply filtered out of the customer catalogue; the old shop backend endpoints remain for compatibility.)
- **Describe anything you need** — order items that are not in the app, whether from a shop, factory, home or anywhere else. Each item has a name and details, quantity in pieces, per-piece price and an optional photo (camera or gallery, resized and uploaded). Tap **Add more item** to add as many lines as you need (up to 12; quantity up to 99, per-piece price up to ৳1,00,000). You can enter any item price yourself.
- **Fast checkout form** — Name auto-fills from your profile when signed in, mobile number auto-fills from your account or can be typed manually (validated Bangladeshi number), delivery address is chosen from the map pin picker and an optional delivery note can be added (up to 240 characters).
- **Live estimate** — the bottom summary adds **Estimated items** (sum of your item prices) + **Service charge ৳20** + **Delivery charge ৳60** = **Estimated total**, and updates as you edit. Placing the order goes to online riders, not stores.
- **Rider buys for you, live tracking** — riders receive the item list with photos and details, buy the items and deliver them. If the real shop price is higher than your quoted price, the rider adds an extra amount in the Rider app; your tracking screen shows the bill breakdown (Estimated items, service charge, delivery charge, **extra charge**) and the new total live within seconds. Pay the full total in cash at delivery and share the 4-digit PIN with the rider. Track the rider on the map, call them with one tap, rate the delivery or cancel before pickup.
- **Everything from v2.10.0 stays** — Pharmacy module and checkout offer chips, multi-store cart and checkout (one order per store, own delivery fee, rider and 4-digit delivery PIN), complete runtime permission flows, moderated per-item reviews, background push through Firebase Cloud Messaging, live approved merchant products, cash-on-delivery ordering, in-app support tickets, the complete Bangladesh location list, live map tracking with route/ETA, and live ride/parcel booking. Online payment and wallet top-up remain “শীঘ্রই আসছে” (coming soon); payments are cash only.

### Notes
- App id `xyz.meerafoodi.app`, version `2.11.0` (310). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore, so it updates over v2.10.0 in place.
- Permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS` (asked once at first launch and in Profile → Permissions), `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` (asked when using GPS/place picker), `REQUEST_INSTALL_PACKAGES` (in-app updates). Camera/files for Custom Order item photos and the image picker use Android's system pickers; calls open the dialer externally. No `CALL_PHONE`, camera or background-location permission is used.
- Map tiles and place data: © OpenStreetMap contributors; bundled Bangladesh locations derived from HedaetShahriar/bangladesh-locations-dataset v1.5.0 (MIT, licence in `assets/data/bd_locations_LICENSE.txt`). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Built on Flutter 3.50.4. `flutter analyze` clean; 162 automated tests pass.

---

## Meera Foodi — Android APK (v2.10.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops, parcel and pharmacy in one place, in Bangla or English, light or dark. v2.10.0 replaces the home Offers tile with a Pharmacy module and makes offers easy to apply at checkout.

### New in v2.10.0
- **Pharmacy module on home** — the home module grid now shows six tiles: Food, Grocery, Ride, Shops, Parcel and Pharmacy. The old Offers tile was replaced by Pharmacy, which keeps the same tile design and opens a full pharmacy page with its own category filter, product rail, store list and product pages (medicine, health, baby care and devices), working through the same cart and checkout as the other modules.
- **Offers visible while ordering** — the coupon field in checkout now lists every active offer as a tappable chip (for example MEERA20, FREEDEL, FLAT50). Tap a chip to fill the coupon code; the discount is still calculated and validated on the server. The Offers tab keeps the full coupon tickets and copy-code buttons.
- **Everything from v2.9.0 stays** — multi-store cart and checkout (one order per store, own delivery fee, rider and 4-digit delivery PIN), complete runtime permission flows, moderated per-item reviews, background push through Firebase Cloud Messaging, live approved merchant products, cash-on-delivery ordering, in-app support tickets, the complete Bangladesh location list, live map tracking with route/ETA, and live ride/parcel booking. Online payment and wallet top-up remain “শীঘ্রই আসছে” (coming soon); payments are cash only.

### Notes
- App id `xyz.meerafoodi.app`, version `2.10.0` (300). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore, so it updates over v2.9.0 in place.
- Permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS` (asked once at first launch and in Profile → Permissions), `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` (asked when using GPS/place picker), `REQUEST_INSTALL_PACKAGES` (in-app updates). Camera/files use Android's system pickers; calls open the dialer externally. No `CALL_PHONE`, camera or background-location permission is used.
- Map tiles and place data: © OpenStreetMap contributors; bundled Bangladesh locations derived from HedaetShahriar/bangladesh-locations-dataset v1.5.0 (MIT, licence in `assets/data/bd_locations_LICENSE.txt`). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Built on Flutter 3.50.4. `flutter analyze` clean; 148 automated tests pass.

---

## Meera Foodi — Android APK (v2.9.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.9.0 adds multi-store cart and checkout plus complete runtime permission handling.

### New in v2.9.0
- **Multi-store cart and checkout** — the cart groups items by store and can hold items from several stores at once. One checkout sends all stores together (`POST /v1/orders/multi`): each store becomes its own order with its own delivery fee, rider and 4-digit delivery PIN, and a coupon applies to every eligible store order (stores below a coupon's minimum skip that coupon instead of failing the checkout). Cart, Orders and tracking show every active order from the same checkout together, and all active orders stay resumable.
- **Permissions at the right moment** — on first launch the app asks for Android 13+ notifications automatically (and keeps working if you say no). Location is requested the first time you open the place picker or use GPS, with a Settings shortcut and automatic re-check when you return. A new **Profile → Permissions** sheet shows live status for notifications, location and app-update installs, with one-tap Allow and Settings buttons.
- **Updater resume re-check** — if Android asks you to allow app installs, the update sheet re-checks when you return from Settings and opens the installer automatically once access is granted. Denying a permission never blocks browsing, cart, ordering, ride/parcel booking or tracking.
- **Everything from v2.8.0 stays** — moderated per-item reviews on delivered orders, background push notifications through Firebase Cloud Messaging, live approved merchant shops and products with cash-on-delivery ordering, server-validated coupons, in-app support tickets, the complete Bangladesh location list, variant-aware checkout with live map tracking, road route, ETA and 4-digit delivery PIN, and live ride/parcel booking with nearby-first dispatch. Online payment and wallet top-up remain “শীঘ্রই আসছে” (coming soon); payments are cash only.

### Notes
- App id `xyz.meerafoodi.app`, version `2.9.0` (290). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore, so it updates over v2.8.0 in place.
- Permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS` (asked once at first launch and in Profile → Permissions), `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` (asked when using GPS/place picker), `REQUEST_INSTALL_PACKAGES` (in-app updates). Camera/files use Android's system pickers; calls open the dialer externally. No `CALL_PHONE`, camera or background-location permission is used.
- Map tiles and place data: © OpenStreetMap contributors; bundled Bangladesh locations derived from HedaetShahriar/bangladesh-locations-dataset v1.5.0 (MIT, licence in `assets/data/bd_locations_LICENSE.txt`). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Built on Flutter 3.50.4. `flutter analyze` clean; 148 automated tests pass.

---

## Meera Foodi — Android APK (v2.8.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.8.0 adds moderated product reviews for delivered order items.

### New in v2.8.0
- **Rate delivered items** — after a food, grocery or shop order is delivered, the order tracking page shows each delivered item with a 1–5 star picker and a short written review (2–600 characters, one review per item). Reviews are sent to the Meera Foodi server as pending and show as "awaiting approval" on that order.
- **Moderated product reviews** — the Meera Foodi team reviews each submission in the private admin console (approve, or reject with a reason). Only approved reviews appear publicly; each approved review shows the customer's masked name (for example "Rahim U.") and contributes to the product's and store's rating.
- **Product page reviews** — product pages show the average rating, review count, star breakdown and approved written reviews (loaded on demand), in Bangla and English.
- **Everything from v2.7.0 stays** — background push notifications through Firebase Cloud Messaging, live approved merchant shops and products with cash-on-delivery ordering, server-validated coupons, in-app support tickets, live map tracking with road route/ETA and 4-digit delivery PIN, and nearby-first ride/parcel booking.

### Payment & limits (honest notes)
- **Cash only** in this release. Online payment (bKash/Nagad/card) and wallet top-up are still marked “শীঘ্রই আসছে” (coming soon).
- Reviews are only accepted for items on a completed/delivered order, once per item, and appear publicly only after moderation. Rejected reviews stay private; moderation notes are not shown to customers.
- Background push needs the phone to have allowed notifications and an internet connection; delivery is best-effort and the authoritative updates remain in Messages and live tracking.

### Notes
- App id `xyz.meerafoodi.app`, version `2.8.0` (280). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as earlier releases, so it installs over them in place without losing settings, cart, favourites, bookings, orders or saved place.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (requested contextually), `POST_NOTIFICATIONS` (requested for push updates), `REQUEST_INSTALL_PACKAGES` (for the Android update prompt). Camera photos use the system camera app without extra camera permission.
- Map tiles and place data: © OpenStreetMap contributors; bundled Bangladesh locations derived from HedaetShahriar/bangladesh-locations-dataset v1.5.0 (MIT, licence in `assets/data/bd_locations_LICENSE.txt`). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 146 tests pass.

---

## Meera Foodi — Android APK (v2.7.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.7.0 adds real background push notifications through Firebase Cloud Messaging.

### New in v2.7.0
- **Background push notifications (FCM)** — order, ride, parcel and support updates now arrive as Android notifications even when the app is not open. The Worker sends Firebase Cloud Messaging HTTP v1 messages using the server-side Firebase service account, and the phone registers its FCM token under the same random per-device key already used for the in-app inbox — no phone number is attached.
- **Honest permissions and fallback** — on Android 13+ the app asks for notification permission; if you decline, or Firebase/Play services are unavailable, the app keeps working normally with the in-app Messages inbox and live tracking while open. The notification channel is `meera_updates`.
- **Everything from v2.6.0 stays** — approved merchant storefronts and products orderable cash on delivery, server-validated coupons (MEERA20, FREEDEL, FLAT50), the real in-app notification inbox and support tickets with admin replies.

### Payment & limits (honest notes)
- **Cash only** in this release. Online payment (bKash/Nagad/card), wallet top-up and product reviews are still marked “শীঘ্রই আসছে” (coming soon).
- Background push needs the phone to have allowed notifications and an internet connection; delivery is best-effort and the authoritative updates remain in Messages and live tracking.
- The Firebase configuration is injected during CI from a GitHub Actions secret; no Firebase keys or service-account files are stored in the repository.

### Notes
- App id `xyz.meerafoodi.app`, version `2.7.0` (270). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as earlier releases, so it installs over them in place without losing settings, cart, favourites, bookings, orders or saved place.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap location), `POST_NOTIFICATIONS` (requested for push updates), `REQUEST_INSTALL_PACKAGES` (for the Android update prompt). Camera photos use the system camera app without extra camera permission.
- Map tiles and place data: © OpenStreetMap contributors; bundled Bangladesh locations derived from HedaetShahriar/bangladesh-locations-dataset v1.5.0 (MIT, licence in `assets/data/bd_locations_LICENSE.txt`). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 145 tests pass.

---

## Meera Foodi — Android APK (v2.6.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.6.0 connects approved merchant shops to the live catalogue and makes the inbox and support desk real.

### New in v2.6.0
- **Approved merchant shops are orderable online** — approved merchant storefronts and their approved products load from the Meera Foodi server when the app starts and merge into the bundled catalogue (bundled items stay available offline). They appear in search, module, store and product pages with uploaded photos and out-of-stock badges, can be added to the cart and checked out cash on delivery.
- **Server-validated coupons** — checkout has an optional coupon field. `MEERA20` (20% off, max ৳120, min order ৳300), `FREEDEL` (delivery fee free, min order ৳499) and `FLAT50` (৳50 off, min order ৳400) are validated and calculated on the Worker; tracking shows the discount and code.
- **Real in-app notification inbox** — Messages lists order, ride, parcel and support updates for this device from the server (pull to refresh, unread markers, tap to open the order/booking/ticket). Orders and bookings attach a random per-device key; no phone number is used.
- **Real support tickets** — Help & Support sends a ticket (name, phone, subject, message, optional order ID), lists this device's tickets and opens a reply thread. Admin replies appear in the thread and in Messages.
- **Cash only** — online payment / wallet top-up and product reviews stay honestly marked “শীঘ্রই আসছে” (coming soon); payments remain cash on delivery only. Background push needs Firebase credentials, so tracking still polls while open.

### Notes
- App id `xyz.meerafoodi.app`, version `2.6.0` (260). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as earlier releases, so it installs over them in place without losing settings, cart, favourites, bookings, orders or saved place.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap location), `REQUEST_INSTALL_PACKAGES` (for the Android update prompt). Camera photos use the system camera app without extra camera permission.
- Map tiles and place data: © OpenStreetMap contributors; bundled Bangladesh locations derived from HedaetShahriar/bangladesh-locations-dataset v1.5.0 (MIT, licence in `assets/data/bd_locations_LICENSE.txt`). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 144 tests pass.

---

## Meera Foodi — Android APK (v2.5.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.5.0 adds **complete Bangladesh location search**: browse or search every division, district and upazila/thana in the country, even offline.

### New in v2.5.0
- **Complete Bangladesh location list** — the app now bundles all **8 divisions, 64 districts and 576 upazilas / city thanas** with Bangla and English names, common English spellings (Cumilla/Comilla, Chattogram/Chattagram, Cox's Bazar, etc.) and coordinates, so place picking works across the whole country without waiting for a network search.
- **Browse Division → District → Upazila / Thana** — the Location setup screen, the Ride & Parcel pickup/drop sheets and the place search sheet show a breadcrumb drill-down list: tap a row to select that place, or tap the chevron to open its districts then upazilas/thanas. Every row shows whether it is a division, district, upazila or thana.
- **Direct search, offline first** — typing in the place search box searches the bundled Bangladesh list instantly (exact/prefix matches first), then merges online `/v1/geocode` results for shops, houses, roads and landmarks. Map-pin picking still works anywhere, and when reverse geocoding is unavailable the pin is named from the nearest bundled upazila/thana.
- **Location hints & icons** — search fields and helper text now mention বিভাগ / জেলা / উপজেলা; divisions, districts and upazilas have their own icons and labels.
- **Design-system groundwork** — `meera_ui` theme now supports injectable primary/secondary colours (`MfThemeColors`); the customer app keeps its existing burnt-orange/amber look unchanged.
- **From v2.4.0** — real cash-on-delivery food / grocery / shop ordering from the catalogue stores with variant-aware cart, single-store checkout, live order tracking with road route, ETA, 4-digit delivery PIN, rider card + call, cancel before pickup, 5-star rating and order history; live Ride & Parcel booking and tracking with nearby-first dispatch.

### Coming soon (shown honestly in-app)
- Online payment / Meera Wallet top-up, in-app notifications/messages and support tickets.
- Product reviews, search filters beyond the catalogue snapshot, and push notifications (the app polls the active order while the tracking screen is open and refreshes the Orders tab when opened).

### Notes
- App id `xyz.meerafoodi.app`, version `2.5.0` (250). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as earlier releases, so it installs over them in place without losing settings, cart, favourites, bookings, orders or saved place.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap location), `REQUEST_INSTALL_PACKAGES` (for the Android update prompt). Camera photos use the system camera app without extra camera permission.
- Map tiles and place data: © OpenStreetMap contributors; bundled Bangladesh locations derived from HedaetShahriar/bangladesh-locations-dataset v1.5.0 (MIT, licence in `assets/data/bd_locations_LICENSE.txt`). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 138 tests pass.

---

## Meera Foodi — Android APK (v2.4.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.4.0 makes **food / grocery / shop ordering real**: pick items from the catalogue stores, check out with cash on delivery, and track the order live until a rider hands it over with your 4-digit delivery PIN.

### New in v2.4.0
- **Real cart with product variants** — products with size/portion options keep separate cart lines (`productId` + variant) and the product page stepper and add button use the selected variant. Prices, quantity steps (1–20) and subtotal are calculated from the catalogue.
- **Single-store cash checkout** — the cart checks out with one store at a time; if you have items from several stores it explains this and offers “Keep only {store}”. Checkout collects/confirms your delivery address (search, GPS or map pin), name and mobile number (pre-filled from your session), and an optional note, shows the bill (subtotal + store delivery fee = cash total), then creates a real order on the Worker (`POST /v1/orders`). Prices and delivery fee are recalculated on the server; payment is cash on delivery only.
- **Live order tracking** — a new tracking screen shows the store, your drop point and the rider's live GPS on the map, the road route with live ETA (rider → store after accept, then store → you), a status stepper (searching → accepted → arrived → picked up → delivered), the **4-digit delivery PIN** to give the rider at handoff (shown once the rider picks the order up), the rider card with vehicle, rating and one-tap call, the full bill and item lines, cancel with confirmation before pickup, and a 5-star rating after delivery.
- **Orders tab** — an active-order resume card at the top plus order history on this device (last 30 orders). History refreshes from the server (`POST /v1/orders/list`), opens the same tracking screen, and finished orders can be rated from there.

### From v2.3.0
- **Rider → pickup route with live ETA** — after a rider accepts, the tracking map switches to the road route from the rider's live GPS to your pickup (refetched as the rider moves; camera frames rider + pickup), then switches to the pickup → drop route when the rider arrives / the trip starts. The map chip and rider card show remaining distance and travel time, with a straight-line fallback if routing is briefly unavailable.
- **Nearby-first dispatch** — new ride/parcel requests go first to online, free riders within 3 km of pickup (nearest first) for 45 seconds, then open to other online riders of a matching vehicle type.
- **Phone number + better dialer** — your rider's phone number is shown on the rider card (only after a rider accepts) and tapping it or the call button opens the phone dialer directly.
- **Real Ride & Parcel booking** — server-calculated fare, cash payment, live booking/tracking, 4-digit pickup PIN, cancel, rating and history.

### Coming soon (shown honestly in-app)
- Online payment / Meera Wallet top-up, in-app notifications/messages and support tickets.
- Product reviews, search filters beyond the catalogue snapshot, and push notifications (the app polls the active order while the tracking screen is open and refreshes the Orders tab when opened).

### Notes
- App id `xyz.meerafoodi.app`, version `2.4.0` (240). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as earlier releases, so it installs over them in place without losing settings, cart, favourites, bookings or saved place.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap location), `REQUEST_INSTALL_PACKAGES` (for the Android update prompt). Camera photos use the system camera app without extra camera permission.
- Map tiles and place data: © OpenStreetMap contributors. Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 135 tests pass.

---

## Earlier: Meera Foodi — Android APK (v2.3.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.3.0 upgrades live Ride & Parcel tracking with a stage-aware road route, live ETA and nearby-first dispatch.

### New in v2.3.0
- **Rider → pickup route with live ETA** — after a rider accepts, the tracking map switches to the road route from the rider's live GPS to your pickup (refetched as the rider moves; camera frames rider + pickup), then switches to the pickup → drop route when the rider arrives / the trip starts. The map chip and rider card show remaining distance and travel time (“Rider arrives in 7 min · 2.1 km”), with a straight-line fallback if routing is briefly unavailable.
- **Nearby-first dispatch** — new ride/parcel requests go first to online, free riders within 3 km of pickup (nearest first) for 45 seconds, then open to other online riders of a matching vehicle type. This runs on the Worker — no customer action needed.
- **Phone number + better dialer** — your rider's phone number is shown on the rider card (only after a rider accepts) and tapping it or the call button opens the phone dialer directly. The rider app similarly shows your number only after accepting.

### From v2.2.0
- **Book a ride or parcel for real** — confirm name + mobile, server-calculated fare from road distance, cash payment, live booking on the Worker.
- **Live tracking** — full map with rider GPS + road route, status stepper, 4-digit pickup PIN, rider card with vehicle/rating/call, cancel with confirmation, 5-star rating, resume card and history.
- **Rider app downloads inside the app** — APK links open in the phone's browser / download manager.

### Coming soon (shown honestly in-app)
- Online checkout and order placement — no order endpoint on the Worker yet; the cart is saved on your device.
- Meera Wallet, in-app notifications/messages and support tickets.

### Notes
- App id `xyz.meerafoodi.app`, version `2.3.0` (230). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as earlier releases, so it installs over them in place without losing settings, cart, favourites or saved place.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap location), `REQUEST_INSTALL_PACKAGES` (for the Android update prompt). Camera photos use the system camera app without extra camera permission.
- Map tiles and place data: © OpenStreetMap contributors. Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 128 tests pass.

---

## Earlier: Meera Foodi — Android APK (v2.2.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.2.0 brings **live Ride & Parcel booking and tracking** together with the new **Meera Foodi Rider** app for approved riders.

### New in v2.2.0
- **Book a ride or parcel for real** — after choosing bike / CNG / car / bicycle (or parcel type), pickup and destination, the confirm sheet collects your name and mobile number (pre-filled when signed in) and creates a live booking on the Worker (`POST /v1/bookings`). The fare is calculated on the server from the road distance and the current fare table (cash payment).
- **Live tracking screen** — a full map with pickup, drop and the rider's live GPS (pushed by the rider app every few seconds), the road route polyline, a status stepper (requested → accepted → started → done), the 4-digit **pickup PIN** to give the rider at pickup, the rider card with vehicle, rating and a one-tap **call** button, cancel with confirmation, and a 5-star rating after the trip.
- **Resume & history** — an unfinished booking shows as a card at the top of the Ride / Parcel screen so you can jump back to tracking. Ride and Parcel history is saved on the device (last 30 bookings) and opens the same tracking view; finished trips can be rated from history too.
- **Rider app downloads inside the app** — APK links (for example the Meera Foodi Rider download in the Rider portal) now open in the phone's browser / download manager instead of a blank WebView page.

### How booking works now
- A booking searches for a nearby online rider for up to 2 minutes; if nobody accepts it expires and you can try again.
- Riders see requests in the **Meera Foodi Rider** app (separate app, approved riders only — apply at [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider)) and accept, navigate, arrive, start with your pickup PIN and complete the trip.
- Payments are **cash only** in this release; online payment and wallet are still coming soon.

### Coming soon (shown honestly in-app)
- Online checkout and order placement — no order endpoint on the Worker yet; the cart is saved on your device.
- Meera Wallet, in-app notifications/messages and support tickets.

### Notes
- App id `xyz.meerafoodi.app`, version `2.2.0` (220). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as earlier releases, so it installs over them in place without losing settings, cart, favourites or saved place.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap location), `REQUEST_INSTALL_PACKAGES` (for the Android update prompt). Camera photos use the system camera app without extra camera permission.
- Map tiles and place data: © OpenStreetMap contributors. Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 127 tests pass (booking flow and tracking, release updates, place search, Google flow and per-screen layout tests).

---

## Earlier: Meera Foodi — Android APK (v2.1.3)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.1.3 is the next feedback release: document uploads in the merchant/rider portals, in-app updates, faster maps and pin-point pickup/drop on Ride & Parcel.

### Fixed / new in v2.1.3
- **Document upload works in the in-app portals** — the embedded Merchant and Rider portals now open the Android file chooser for every upload field (NID, trade licence, photo and so on). Pick **Camera** to shoot the document or **Files / Gallery** to choose an existing photo; the selected image is sent straight back to the page.
- **In-app updates** — the app checks `api.meerafoodi.xyz/v1/app/latest` on launch and compares it with the installed version (new Worker endpoint proxies the latest GitHub release, KV-cached with stale fallback). When a newer version exists, an update sheet appears (and a banner stays above the bottom bar), or check anytime from Profile → App update. The APK downloads inside the app with a progress bar and SHA-256 verification, then opens the Android system install/update prompt (once you allow “Install unknown apps” for Meera Foodi). Settings, cart, favourites and saved place stay intact.
- **Faster, more reliable maps** — the map view appears immediately without a blocking loading spinner, tiles are cached on disk for 7 days (up to 300 MB) and pre-fetched around the viewport, map tiles are shown instantly instead of fading, and the picker only updates the page when the map settles instead of on every drag frame. Location now returns a fresh cached fix instantly, falls back from medium to high accuracy with timeouts and shows the GPS point immediately while the readable address loads.
- **Pick pickup / drop by pin on Ride & Parcel** — the pickup and drop (Ride) and from/to (Parcel) place sheets have a prominent “Pick by pin on the map” button that opens the full-screen map inside the app (search + GPS + draggable pin). Route, distance and fare estimates are unchanged.

### Also in this release (from v2.1.2)
- Google sign-in completes through the Chrome Custom Tab and the Worker's Web OAuth client; place search covers anywhere in Bangladesh (Worker `/v1/geocode` + reverse lookup); search button and better error messages on the map picker; real-photo onboarding; GPS/map location setup; map with real road polyline on Ride & Parcel; vehicle cards restored; full 320/360 px Bangla & English layout fixes.

### Coming soon (shown honestly in-app)
- Online checkout and order placement — no order endpoint on the Worker yet; the cart is saved on your device.
- Ride and parcel booking/tracking — route, distance and fare estimates are real, but booking, driver assignment and live history are not live yet.
- Meera Wallet, in-app notifications/messages and support tickets.

### Notes
- App id `xyz.meerafoodi.app`, version `2.1.3` (213). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as v2.1.2, v2.1.1, v2.1.0, v2.0.0 and v1.4.0, so it installs over them in place. Settings, cart, favourites and the saved place are kept; v1.x local accounts are not migrated.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap location), `REQUEST_INSTALL_PACKAGES` (for the Android update prompt). Camera photos use the system camera app without extra camera permission.
- Map tiles and place data: © OpenStreetMap contributors. Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 122 tests pass (pure logic, release parsing/version compare, place search, Google flow and per-screen layout tests).

---

## Earlier: Meera Foodi — Android APK (v2.1.2)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.1.2 is the follow-up feedback release: it fixes Google sign-in after the account picker and opens place search to the whole of Bangladesh.

### Fixed / new in v2.1.2
- **Google sign-in now completes** — the app opens the Chrome sign-in tab (Custom Tab with the Worker's Web OAuth client), which lists the Google accounts on the phone; picking an account returns through `meerafoodi://oauth` and the app signs in. The native Android account picker is only a fallback when no Custom Tab browser is available. Previously, after choosing an account in the native picker on a phone where no Android OAuth client (package + signing SHA-1) was registered, Google reported a "canceled" result and the screen appeared to do nothing.
- **Search anywhere in Bangladesh** — the location screen, the map pin picker and the Ride / Parcel pickup & drop pickers now search every shop, house, road, neighbourhood and town in the country from OpenStreetMap data (Worker `/v1/geocode`, Photon with Nominatim fallback). Bundled Dhaka areas still appear first for quick picks; GPS, the map pin and reverse-geocoded addresses (Worker `/v1/geocode/reverse`) work across the whole country and the saved place is used as the Ride / Parcel pickup point.
- **Search on the map picker too** — the map pin screen now has a search button; pick any place in Bangladesh from the list and the pin jumps there, then confirm. The location screen shows a back button when opened from Profile, and the home header shows the picked place name instead of the nearest Dhaka area.
- **Better error visibility** — Google and place-search failures show a clear message instead of silently returning to the same screen; the native Google fallback no longer reports a config error as a silent cancel.

### Also in this release (from v2.1.0)
- **Real-photo onboarding** — the three onboarding slides play a slow zoom / pan photo sequence (Ken Burns with cross-fade and floating chips) using real food, grocery, rider and parcel photos instead of flat cartoon art. No video files shipped; the motion is rendered in-app.
- **Location from GPS or map** — the "Where are you?" screen has **Use my current location** (one-shot GPS fix with honest messages when GPS is off / permission denied / outside Bangladesh) and **Pick on map** (drag an OpenStreetMap map under a pin, confirm, and the exact point + nearest area + address are saved). The same screen is reachable from Profile → Area & address.
- **Map on Ride and Parcel** — pickup / drop pins and the real road polyline from the Meera route API are drawn on an OpenStreetMap map above the pickers, fitted automatically.
- **Vehicle cards fixed on Ride** — the bike / CNG / car cards with fares per vehicle render again.
- **Cut-off text fixed** — every screen is rendered in automated layout tests at 360 px and 320 px widths in Bangla and English; the overflow spots found were fixed and shorter labels used where needed.

### Coming soon (shown honestly in-app)
- Online checkout and order placement — no order endpoint on the Worker yet; the cart is saved on your device.
- Ride and parcel booking/tracking — route, distance and fare estimates are real, but booking, driver assignment and live history are not live yet.
- Meera Wallet, in-app notifications/messages and support tickets.

### Notes
- App id `xyz.meerafoodi.app`, version `2.1.2` (212). Minimum Android 7.0 (API 24).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as v2.1.1, v2.1.0, v2.0.0 and v1.4.0, so it installs over them in place. Settings, cart, favourites and the saved place are kept; v1.x local accounts are not migrated.
- Permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap "Use my current location").
- Map tiles and place data: © OpenStreetMap contributors. Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 116 tests pass (pure logic, place search, Google flow and per-screen layout tests).
