## Meera Foodi Rider — Android APK (v1.8.3)

The separate Android app for **approved Meera Foodi riders**, now with the newly supplied Rider logo and rider-profile editing that applies after admin approval.

### New in v1.8.3
- **Newly supplied Rider logo everywhere** — the Android launcher and adaptive icon, splash screen and login header now use the newly supplied Rider logo at its natural size (resized only, no new artwork drawn). The adaptive launcher background is now white to match the supplied artwork (previously black); app id, package and signing certificate are unchanged.
- **Edit rider profile with admin approval** — Profile → Edit profile lets you request changes to full name, email, vehicle type, vehicle model, registration number and licence number. The request stays pending and your approved details stay active until an admin approves it in the private console; the screen shows pending, approved or rejected with the reason. Phone number, NID, documents and payout account cannot be changed from profile editing.
- **Everything from v1.8.2 stays** — MF Rider name, partner-store preparation stages and rejection handling, Custom Orders with extra charge, background GPS, push notifications, in-app updates and the Rider palette.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.8.3` (12). Minimum Android 7.0 (API 24).
- Signed with the same Meera Foodi release keystore as earlier releases, so it updates in place.

---

## Meera Foodi Rider — Android APK (v1.8.2)

The separate Android app for **approved Meera Foodi riders**, now named **MF Rider** everywhere Android and the app show its name.

### New in v1.8.2
- **Renamed to MF Rider** — the Android launcher label, in-app title/login/home/profile labels, notification channels and background-location notification now show **MF Rider** instead of Meera Foodi Rider. App id, sign-in, approval flow, dispatch, data and updates are unchanged.
- **Everything from v1.8.1 stays** — supplied Rider icon with black launcher background, partner-store preparation stages and rejection handling, Custom Orders with extra charge, background GPS, push notifications, in-app updates and the Rider palette.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.8.2` (11). Minimum Android 7.0 (API 24).
- Signed with the same Meera Foodi release keystore as v1.8.1, so it updates in place.

---

## Meera Foodi Rider — Android APK (v1.8.1)

The separate Android app for **approved Meera Foodi riders**, now with the supplied new Meera Foodi Rider icon everywhere the app shows its brand.

### New in v1.8.1
- **New supplied Rider icon everywhere** — the Android launcher and adaptive icon, splash screen and login header now use the new Meera Foodi Rider icon supplied by the team, resized only (no new artwork drawn). The black corner background matches the supplied Rider icon, and the location foreground-service notification keeps its standard status-bar location glyph.
- **Everything from v1.8.0 stays** — live partner-store preparation stages and rejection handling, Custom Orders with extra charge, background GPS, push notifications, in-app updates and the Rider palette.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.8.1` (10). Minimum Android 7.0 (API 24).
- Signed with the same Meera Foodi release keystore as v1.8.0, so it updates in place.

---

## Meera Foodi Rider — Android APK (v1.8.0)

The separate Android app for **approved Meera Foodi riders**. v1.8.0 connects live order requests to the Merchant portal so riders can see the store's preparation stage while heading to pickup.

### New in v1.8.0
- **Store preparation stage on partner-store orders** — while an accepted order is still waiting at the store, the active trip panel shows the merchant's live stage: the store has not confirmed the order yet, the store accepted it, the store is preparing it, or the order is packed and ready for pickup. The hint comes straight from the order record updated by the Merchant portal and disappears once you pick the items up.
- **Store rejection handling** — if the store rejects an order with a reason, the Worker cancels the order, clears it from your active trip and sends a push notification; it no longer stays stuck on your screen. The order disappears from the active panel on the next refresh.
- **Everything from v1.7.0 stays** — Custom Order requests with the full item list, photos, bill breakdown and extra-charge sheet (giving up resets the extra charge), automatic first-launch notification prompt, complete Permissions sheet, updater resume re-check, sequential location permission flow, background GPS foreground service, background push notifications, blue/violet/cream/navy design, one-tap external navigation, in-app turn-by-turn instructions, live route/ETA, food/grocery/pharmacy delivery orders with the 4-digit delivery PIN, original looping request ringtone + vibration, nearby-first dispatch and cash earning ledger.

### Payment & limits (honest notes)
- **Cash only** in this release. For catalog orders collect the full cash total shown (items + delivery fee) at handoff; for Custom Orders collect the full bill shown (estimated items + service charge + delivery charge + extra charge). Your ledger records the delivery fee (+) and platform commission (−); the extra charge is money you paid at the shop, not rider income. Payout requests can now be submitted from the website rider portal once you are approved and have a payout account and available balance; the admin team reviews each request manually (no automatic bank transfer).
- **Battery & OEM notes** — the foreground notification is low priority (silent, no vibration). Some phone makers' aggressive battery savers may still stop background updates unless you allow the app to run without battery restrictions. Tracking never runs while you are offline with no active trip.
- **Orders cannot be cancelled after pickup** — complete the handoff with the customer's 4-digit delivery PIN; before pickup you can give the order up and it is re-queued to other online riders (a Custom Order's extra charge is reset). A partner store can cancel an order before pickup through the Merchant portal, in which case it is cancelled for you as well.
- **Extra charge limits** — whole taka from 0 to ৳100,000, and the total cannot exceed ৳400,000. The customer sees the updated total live on their tracking screen.
- **External navigation** requires a map app that accepts Google Maps / `geo:` links on your phone; in-app turn instructions fall back to distance/ETA if steps are unavailable.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodirider://oauth`), not a native Google picker.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.8.0` (9). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the Meera Foodi customer app), so future Rider updates install in place.
- Permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS`, `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_LOCATION` / `WAKE_LOCK`, `REQUEST_INSTALL_PACKAGES`.
- Map tiles: © OpenStreetMap contributors. Routing: OpenRouteService / OSRM via the Meera Foodi Worker.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Rider portal: [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 31 automated tests pass.

---

## Meera Foodi Rider — Android APK (v1.7.0)

The separate Android app for **approved Meera Foodi riders**. v1.7.0 adds **Custom Orders** from the customer app: riders receive customer-described shopping requests, buy the items, add an extra charge when the real price is higher, and deliver with the customer's 4-digit PIN.

### New in v1.7.0
- **Custom Order requests (`CO-…`)** — when a customer orders items that are not in the app (from a shop, factory, home or anywhere else), the request goes to online riders, not stores. The offer card shows the customer's full item list — name, details, quantity, per-piece price, line total and optional photo thumbnail — plus the bill breakdown (**Estimated items + service charge ৳20 + delivery charge ৳60 = total to collect**) and your delivery earning. Custom Orders use the violet module accent and a note/edit icon.
- **Shopping flow without a fixed shop** — there is no store point to navigate to: the offer explains to buy the items as described. Accept → **I've reached the shopping area** → **I've bought the items** (no store PIN) → the in-app turn instructions and **Navigate** button point to the customer's delivery address → **Complete delivery** with the customer's **4-digit delivery PIN**. The map shows only the delivery address and your live position, and ETA/km chips that do not apply are hidden.
- **Add extra charge when the shop price is higher** — while the order is accepted, arrived or picked up, the active panel has **Add extra charge** (later **Edit extra charge**). Enter the extra amount in taka; the sheet previews the new cash total, validates the 0–৳100,000 range and saves it to the Worker, which recomputes the order total, shows the new amount on your card and **pushes the customer's app live**. The extra charge is shown on the bill breakdown and included in the **cash to collect** reminder; setting it to 0 removes it.
- **Give-up resets the extra charge** — if you give up a Custom Order before pickup, your extra charge is removed so the order returns to the pool at the customer's original quoted total, and the customer is notified.
- **Everything from v1.6.0 stays** — automatic first-launch notification prompt, complete Permissions sheet, updater resume re-check, sequential location permission flow, background GPS foreground service, background push notifications, blue/violet/cream/navy design with semantic success/danger, one-tap external navigation, in-app turn-by-turn instructions, live route/ETA, food/grocery/pharmacy delivery orders with the 4-digit delivery PIN, original looping request ringtone + vibration, nearby-first dispatch and cash earning ledger.

### Payment & limits (honest notes)
- **Cash only** in this release. For catalog orders collect the full cash total shown (items + delivery fee) at handoff; for Custom Orders collect the full bill shown (estimated items + service charge + delivery charge + extra charge). Your ledger records the delivery fee (+) and platform commission (−); the extra charge is money you paid at the shop, not rider income. In-app payout requests are not built yet.
- **Battery & OEM notes** — the foreground notification is low priority (silent, no vibration). Some phone makers' aggressive battery savers may still stop background updates unless you allow the app to run without battery restrictions. Tracking never runs while you are offline with no active trip.
- **Orders cannot be cancelled after pickup** — complete the handoff with the customer's 4-digit delivery PIN; before pickup you can give the order up and it is re-queued to other online riders (a Custom Order's extra charge is reset).
- **Extra charge limits** — whole taka from 0 to ৳100,000, and the total cannot exceed ৳400,000. The customer sees the updated total live on their tracking screen.
- **External navigation** requires a map app that accepts Google Maps / `geo:` links on your phone; in-app turn instructions fall back to distance/ETA if steps are unavailable.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodirider://oauth`), not a native Google picker.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.7.0` (8). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the Meera Foodi customer app), so future Rider updates install in place.
- Permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS`, `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_LOCATION` / `WAKE_LOCK`, `REQUEST_INSTALL_PACKAGES`.
- Map tiles: © OpenStreetMap contributors. Routing: OpenRouteService / OSRM via the Meera Foodi Worker.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Rider portal: [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 30 automated tests pass.

---

## Meera Foodi Rider — Android APK (v1.6.0)

The separate Android app for **approved Meera Foodi riders**. v1.6.0 makes runtime permissions complete and automatic on first use, and keeps the v1.5.0 background GPS and push flows.

### New in v1.6.0
- **Automatic first-launch notification prompt** — on Android 13+ the app asks for notification permission once when you first open it, even before Firebase starts, and never shows two prompts. The native bridge now waits for your actual answer instead of returning early; declining never blocks login, going online or accepting trips.
- **Complete Permissions sheet** — **Profile → Permissions & location** now also shows app-update install access with an Allow button, plus shortcuts for notification settings, location settings and app settings. Every permission updates live when you return from Android settings.
- **Updater resume re-check** — if Android asks you to allow app installs for an update, the update sheet re-checks when you come back from Settings and reopens the system installer automatically once access is granted.
- **Sequential location flow stays** — going online asks foreground location first, then explains and opens the "Allow all the time" background-location step, with Settings fallback and re-check on resume. Background GPS still runs through an Android foreground location service with a silent persistent notification while online or on an active trip, and stops offline.
- **Everything from v1.5.0 stays** — background push notifications for new ride, parcel and delivery order requests, Rider blue/violet/cream/navy design, one-tap external navigation, in-app turn-by-turn instructions, live route/ETA, food/grocery/shop delivery orders with the customer's 4-digit delivery PIN, original looping request ringtone + vibration, nearby-first dispatch and cash earning ledger.

### Payment & limits (honest notes)
- **Cash only** in this release. For orders, collect the full cash total shown (items + delivery fee) from the customer at handoff; your ledger records the delivery fee (+) and platform commission (−). In-app payout requests are not built yet.
- **Battery & OEM notes** — the foreground notification is low priority (silent, no vibration). Some phone makers' aggressive battery savers may still stop background updates unless you allow the app to run without battery restrictions. Tracking never runs while you are offline with no active trip.
- **Orders cannot be cancelled after pickup**; before pickup you can give the order up and it is re-queued to other online riders.
- **External navigation** requires a map app that accepts Google Maps / `geo:` links on your phone; in-app turn instructions fall back to distance/ETA if steps are unavailable.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodirider://oauth`), not a native Google picker.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.6.0` (7). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the Meera Foodi customer app), so future Rider updates install in place.
- Permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS`, `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_LOCATION` / `WAKE_LOCK`, `REQUEST_INSTALL_PACKAGES`.
- Map tiles: © OpenStreetMap contributors. Routing: OpenRouteService / OSRM via the Meera Foodi Worker.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Rider portal: [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 25 automated tests pass.

---

## Meera Foodi Rider — Android APK (v1.5.0)

The separate Android app for **approved Meera Foodi riders**. v1.5.0 keeps your live location updating for customers in the background while you are online or on a trip, with a clear persistent notification and battery-aware settings.

### New in v1.5.0
- **Background GPS while online or on a trip** — starting when you go online (or accept a trip), the Rider app runs a foreground location service with a quiet, persistent "Meera Foodi Rider — live location" notification and a partial wake lock. Customers keep seeing your live location when the app is in the background or the screen is locked; tracking stops as soon as you go offline with no active trip, finish the trip, log out or close the app.
- **Sequential location permission flow** — the first time you go online the app asks for foreground location and then explains and opens the "Allow all the time" background-location step (Android 10 dialog, Android 11+ app settings). Declining does not block going online; the Home screen strip and **Profile → Permissions & location** show live permission status with one-tap actions and re-check automatically when you return from Android settings. Notification permission and location settings are available in the same sheet.
- **Everything from v1.4.0 stays** — background push notifications for new ride, parcel and delivery order requests, Rider blue/violet/cream/navy design, one-tap external navigation, in-app turn-by-turn instructions, live route/ETA, food/grocery/shop delivery orders with the customer's 4-digit delivery PIN, original looping request ringtone + vibration, nearby-first dispatch and cash earning ledger.

### Payment & limits (honest notes)
- **Cash only** in this release. For orders, collect the full cash total shown (items + delivery fee) from the customer at handoff; your ledger records the delivery fee (+) and platform commission (−). In-app payout requests are not built yet.
- **Battery & OEM notes** — the foreground notification is low priority (silent, no vibration). Some phone makers' aggressive battery savers may still stop background updates unless you allow the app to run without battery restrictions. Tracking never runs while you are offline with no active trip.
- **Orders cannot be cancelled after pickup**; before pickup you can give the order up and it is re-queued to other online riders.
- **External navigation** requires a map app that accepts Google Maps / `geo:` links on your phone; in-app turn instructions fall back to distance/ETA if steps are unavailable.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodirider://oauth`), not a native Google picker.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.5.0` (6). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the Meera Foodi customer app), so future Rider updates install in place.
- Permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS`, `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE` / `FOREGROUND_SERVICE_LOCATION` / `WAKE_LOCK`, `REQUEST_INSTALL_PACKAGES`.
- Map tiles: © OpenStreetMap contributors. Routing: OpenRouteService / OSRM via the Meera Foodi Worker.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Rider portal: [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 24 automated tests pass.

---

## Meera Foodi Rider — Android APK (v1.4.0)

The separate Android app for **approved Meera Foodi riders**. v1.4.0 adds background push notifications for new ride, parcel and delivery order requests.

### New in v1.4.0
- **Background request push (FCM)** — after signing in, the Rider app registers its Firebase Cloud Messaging token with the Worker for that approved rider. When a new ride (matching vehicle type), parcel or food/grocery/shop delivery order request opens, the Worker sends a high-priority FCM notification (`meera_updates` channel, Rider blue accent) to online riders who have a registered token. Tapping the notification opens the Rider app; the normal foreground request card, polling, looping ringtone and vibration are unchanged.
- **Honest permission and fallback** — on Android 13+ the app asks for notification permission; if you decline, or Firebase/Play services are unavailable, the app keeps working with foreground polling and the in-app request ringtone. Push is only sent while your rider online state is fresh; turning off online stops offers.
- **Everything from v1.3.0 stays** — Rider blue/violet/cream/navy design, one-tap external navigation to pickup/store or drop, in-app turn-by-turn road instructions, real labeled pins with live route/ETA, food/grocery/shop delivery orders, original looping ringtone + vibration, nearby-first dispatch and earning ledger.

### Payment & limits (honest notes)
- **Cash only** in this release. For orders, collect the full cash total shown (items + delivery fee) from the customer at handoff; your ledger records the delivery fee (+) and platform commission (−). In-app payout requests are not built yet.
- **GPS works while the app is open** (foreground). There is no background location service; when you return to the app it resumes sharing your location. Keep the app open while online and during a trip or delivery.
- **Orders cannot be cancelled after pickup**; before pickup you can give the order up and it is re-queued to other online riders.
- **External navigation** requires a map app that accepts Google Maps / `geo:` links on your phone (Google Maps or any installed maps app); in-app turn instructions come from the Worker's routing provider and fall back to distance/ETA if steps are unavailable.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodirider://oauth`), not a native Google picker.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.4.0` (5). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the Meera Foodi customer app), so future Rider updates install in place.
- Permissions: `INTERNET`, `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (requested when you go online), `POST_NOTIFICATIONS` (requested for new-request push), `REQUEST_INSTALL_PACKAGES` (for the in-app update prompt), `VIBRATE`.
- Map tiles: © OpenStreetMap contributors. Routing: OpenRouteService / OSRM via the Meera Foodi Worker.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Rider portal: [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 22 automated tests pass.

---

## Meera Foodi Rider — Android APK (v1.3.0)

The separate Android app for **approved Meera Foodi riders**. v1.3.0 focuses on navigation and clarity on the road: a fresh Rider-only blue/violet palette, one-tap external navigation to pickup/store and drop, in-app turn-by-turn road directions, and a map that always shows every place that matters.

### New in v1.3.0
- **New Rider look (Rider app only)** — primary blue `#1D4ED8`, secondary violet `#6D28D9`, warm cream light background `#FEF6E5` and deep navy dark background `#0E1626`, with matching buttons, cards, headers and status chips. The old orange module colours are no longer used in the Rider app. The customer app and website are unchanged; success green / danger red stay semantic.
- **Navigate to pickup / store or drop** — a prominent violet **Navigate** button on the active trip panel opens your phone's map app in driving turn-by-turn mode to the pickup (or store for delivery orders) after you accept, and switches to the drop / customer after pickup/start. It tries the Google Maps navigation intent first, then the universal Google Maps driving link, then `geo:`, and tells you if no map app is available.
- **In-app road instructions** — the Worker `/v1/route` response now includes normalized road **steps** (manoeuvre type, modifier, road name, instruction, distance); the trip panel shows a **next-turn card** with a direction icon, localized Bangla/English instruction and distance, plus an **upcoming steps** list with the active step highlighted.
- **Map & GPS improvements** — pickup and drop pins always carry name labels; after Accept, even before the first GPS fix the map shows the pickup→drop road preview and frames both places, then refits to rider + pickup + drop when your GPS arrives. The live rider→pickup route refreshes on ≥60 m movement or 15 s and keeps the last road route visible when a refresh is loading; if routing is briefly unreachable a straight guide line with distance/ETA is shown.
- **From v1.2.0** — real food, grocery, shop and pharmacy delivery orders (store, item list, cash total to collect, arrival at store, pickup without OTP, delivery with the customer's 4-digit PIN, delivery ledger entries), original looping request ringtone + vibration, nearby-first dispatch and one-tap calling.

### Payment & limits (honest notes)
- **Cash only** in this release. For orders, collect the full cash total shown (items + delivery fee) from the customer at handoff; your ledger records the delivery fee (+) and platform commission (−). In-app payout requests are not built yet.
- **GPS works while the app is open** (foreground). There is no background location service; when you return to the app it resumes sharing your location. Keep the app open while online and during a trip or delivery.
- **Orders cannot be cancelled after pickup**; before pickup you can give the order up and it is re-queued to other online riders.
- **External navigation** requires a map app that accepts Google Maps / `geo:` links on your phone (Google Maps or any installed maps app); in-app turn instructions come from the Worker's routing provider and fall back to distance/ETA if steps are unavailable.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodirider://oauth`), not a native Google picker.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.3.0` (4). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the Meera Foodi customer app), so future Rider updates install in place.
- Permissions: `INTERNET`, `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (requested when you go online), `REQUEST_INSTALL_PACKAGES` (for the in-app update prompt), `VIBRATE`.
- Map tiles: © OpenStreetMap contributors. Routing: OpenRouteService / OSRM via the Meera Foodi Worker.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Rider portal: [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 22 automated tests pass.

---

## Meera Foodi Rider — Android APK (v1.2.0)

The separate Android app for **approved Meera Foodi riders**. v1.2.0 adds **food, grocery and shop delivery orders** from the Meera Foodi customer app alongside rides and parcels — with the store, item list, cash total to collect, store-to-customer route and a 4-digit delivery PIN at handoff.

### New in v1.2.0
- **Delivery order offers** — incoming order requests show the store name and area, the customer's items (name, variant, quantity, line total, up to 3 lines plus a count for more), item count, delivery fee, and the **cash total to collect** from the customer (items + delivery) with your delivery earning (delivery fee minus platform commission). Distance/ETA and the Nearby-first badge work the same as rides.
- **Store → customer flow** — Accept → **I've arrived at store** (rider → store road route with live ETA refreshed as you move) → **I've picked up the items** (no PIN needed at the store; the route switches to store → customer) → call the customer with one tap → **Complete delivery** by entering the customer's **4-digit delivery PIN**. A wrong PIN is rejected by the server and shown inline.
- **Delivery ledger + history** — on delivery the Worker writes `earning` (+) for the delivery fee and `commission` (−) for the platform commission, clears your active order and shows a completion sheet with the net earning added. Delivered orders appear in Trips with the store → customer route and count in Earnings today/total.
- **Give up before pickup** — an accepted or arrived order can be given up with confirmation; it goes back to other online riders and is hidden from you for 15 minutes. Once picked up, the order cannot be cancelled — finish the delivery with the customer's PIN.
- **Service accents** — order cards and map pins use the matching module colour (food burnt-orange, grocery green, shop purple, pharmacy green) and the storefront icon.

### From v1.1.0
- **Original request ringtone + vibration** — a looping originally composed Meera Foodi Rider tone on the ringtone stream plus a repeating vibration pulse for the whole 2-minute countdown; stops on Accept, Decline, expiry or background.
- **Road route + live distance and ETA** — rider → pickup route with live ETA after Accept (refetched as you move), then pickup → drop; map chip and trip panel show remaining km/min with a straight-line fallback.
- **Nearby-first dispatch** — offers go first to online, free riders within 3 km of pickup (nearest first) for 45 seconds, then open to other online riders of a matching vehicle type.
- **One-tap call to the customer** — the customer's phone number (revealed only after you accept) opens the phone dialer directly.
- **Approved riders only, trips, earnings, profile, in-app updates** from v1.0.0.

### Payment & limits (honest notes)
- **Cash only** in this release. For orders, collect the full cash total shown (items + delivery fee) from the customer at handoff; your ledger records the delivery fee (+) and platform commission (−). In-app payout requests are not built yet.
- **GPS works while the app is open** (foreground). There is no background location service; when you return to the app it resumes sharing your location. Keep the app open while online and during a trip or delivery.
- **Orders cannot be cancelled after pickup**; before pickup you can give the order up and it is re-queued to other online riders.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodirider://oauth`), not a native Google picker.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.2.0` (3). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the Meera Foodi customer app), so future Rider updates install in place.
- Permissions: `INTERNET`, `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (requested when you go online), `REQUEST_INSTALL_PACKAGES` (for the in-app update prompt), `VIBRATE`.
- Map tiles: © OpenStreetMap contributors.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Rider portal: [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 18 automated tests pass.

---

## Earlier: Meera Foodi Rider — Android APK (v1.1.0)

The separate Android app for **approved Meera Foodi riders**. v1.1.0 makes incoming requests impossible to miss, puts the live road route and ETA on the map after Accept, adds nearby-first dispatch and a reliable one-tap call to the customer.

### New in v1.1.0
- **Original request ringtone + vibration** — when a trip request arrives, the app loops an originally composed Meera Foodi Rider tone on the ringtone stream and vibrates in a repeating pulse for the whole 2-minute countdown. It stops immediately on Accept, Decline, expiry, or when the app goes to the background. No third-party or copied sounds are used.
- **Road route + live distance and ETA after Accept** — the rider map now shows your live GPS → pickup road route as soon as you accept (it retries until the first GPS fix arrives and refreshes as you move), then switches to the pickup → drop route when you arrive / start. The map chip and the trip panel show the remaining road distance and travel time, and the camera frames the stage you are in (you + pickup first, then pickup + drop). If the routing service is briefly unreachable, a straight guide line with a conservative distance/ETA is shown instead of an empty map.
- **Nearby-first dispatch** — new requests go first to online, free riders whose live GPS is within **3 km** of the pickup (nearest first) for the first 45 seconds. If nobody nearby accepts, the request opens to other online riders of a matching vehicle type. Parcel requests still go to any approved vehicle. Offer cards show pickup distance + ETA and a “Nearby” badge.
- **One-tap call to the customer** — the customer's phone number (revealed only after you accept) is shown on the trip panel and the call button opens the phone dialer directly.

### From v1.0.0
- **Approved riders only** — log in with mobile OTP, email OTP or Google (Chrome Custom Tab). Accounts that are not approved yet see their application status (pending / needs info / rejected / not applied) with the submitted details, issues and review note, a refresh button and a link to the rider portal at [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) — where approved riders can also download this APK.
- **Go online & get requests** — an online switch starts live GPS sharing and polls for nearby bookings every few seconds. Incoming requests show the service, fare, your earning, pickup, drop, note, distance, ETA and a 2-minute acceptance countdown with Accept / Decline.
- **Full trip flow** — Accept → live map with route, pickup/drop pins and your GPS → **I've arrived at pickup** → enter the customer's 4-digit PIN to start → cash fare reminder → **Complete trip** → completion sheet with the net earning added to your ledger. Give up a trip with confirmation (it goes back to other riders and is hidden from you for 15 minutes).
- **Trips & earnings** — trip history with status, fare, earning and customer rating; earnings tab with ledger balance, today's earnings/trips, lifetime trips, earning (+) and commission (−) entries, and the commission / payout rules from the server.
- **Profile & settings** — vehicle and licence details, payout account (masked), Bangla / English toggle, system / light / dark theme, rider portal link, logout (turns you offline first).
- **In-app updates** — checks `api.meerafoodi.xyz/v1/app/latest/rider` on launch and from Profile, downloads the new `MeeraFoodiRider-v…apk` with progress and SHA-256 verification and opens the Android install/update prompt.

### Payment & limits (honest notes)
- **Cash only** in this release. Collect the fare from the customer at the end of the trip; the ledger records fare (+) and platform commission (−). In-app payout requests are not built yet.
- **GPS works while the app is open** (foreground). There is no background location service; when you return to the app it resumes sharing your location. Keep the app open while online and during a trip.
- **Booking searches for up to 2 minutes**; if no rider accepts, the customer's booking expires and they can try again.
- **Google sign-in** uses the Chrome Custom Tab flow (`meerafoodirider://oauth`), not a native Google picker.

### Notes
- App id `xyz.meerafoodi.rider`, version `1.1.0` (2). Minimum Android 7.0 (API 24).
- Signed with the Meera Foodi release keystore (same certificate as the Meera Foodi customer app), so future Rider updates install in place.
- Permissions: `INTERNET`, `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (requested when you go online), `REQUEST_INSTALL_PACKAGES` (for the in-app update prompt), `VIBRATE`.
- Map tiles: © OpenStreetMap contributors.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · Rider portal: [meerafoodi.xyz/rider](https://meerafoodi.xyz/rider) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 12 automated tests pass.
