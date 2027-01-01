# MF Rider (v1.8.3)

Separate Android app for **approved Meera Foodi riders**: go online, receive
live ride, parcel, catalog delivery order and **Custom Order** requests from
the customer app, accept, navigate, collect the 4-digit pickup PIN
(rides/parcels) or the customer's 4-digit delivery PIN (orders), complete the
trip/delivery and track earnings. For Custom Orders the rider buys the items
the customer described and can add an extra charge when the real shop price is
higher than the customer's quoted price. Bangla by default, English toggle, light / dark / system theme,
Meera Foodi logo, colours and header — original code and design.

- App id `xyz.meerafoodi.rider`, namespace `xyz.meerafoodi.rider`, version
  `1.8.3+12`, Flutter 3.50.4 / Dart 3.14.4, minimum Android 7.0 (API 24).
- **Rider-only palette** (`lib/core/theme.dart`): primary blue `#1D4ED8`,
  secondary violet `#6D28D9`, light cream background `#FEF6E5`, dark navy
  background `#0E1626` (injected into `meera_ui` via `MfThemeColors`; the
  customer app keeps its own burnt-orange defaults and the website is
  unchanged).
- Shares the `meera_ui` design system with the customer app via a path
  dependency (`../flutter/packages/meera_ui`); fonts are shared byte-identical copies and the brand assets are this app's
  team-supplied Rider icon (resized only).
- Reference workflow (accept → navigate → arrive → PIN start → complete) is
  implemented with original Meera Foodi UI; no third-party app code, logos or
  assets are used.

## Rider flow

1. **Login** (`screens/login_screen.dart`) — mobile OTP, email OTP or Google
   (Chrome Custom Tab, callback `meerafoodirider://oauth`, Worker start URL
   `/v1/auth/google/start?app=rider`). Verified login token is exchanged at
   `POST /v1/rider/login`.
2. **Approved riders only** — `403 application_pending` /
   `application_needs_info` / `application_rejected` / `not_approved` or
   `404 not_applied` open the **application status** screen
   (`screens/status_screen.dart`) with the submitted application summary,
   issues/review note, refresh button, and a link to the rider portal
   (`https://meerafoodi.xyz/rider`) for applying, updating details or
   downloading the APK after approval.
3. **Background request push (v1.4.0)** — `core/push.dart` initialises
   Firebase Messaging, asks notification permission on Android 13+ and, once
   signed in, registers the phone's FCM token at `POST /v1/rider/push-token`
   (refreshed on token rotation). The Worker sends a high-priority FCM
   notification (`meera_updates` channel, Rider blue accent) for new ride
   (matching vehicle type), parcel and delivery order offers to online riders
   with a fresh online state and a registered token. Tapping opens the app;
   foreground polling, the request card and the looping ringtone/vibration are
   unchanged. If Firebase or permission is unavailable the app keeps working
   with foreground polling.
4. **Background GPS (v1.5.0)** — while the rider is online or has an active
   trip, `core/location_tracker.dart` streams location through the Android
   foreground location service (geolocator `foregroundNotificationConfig`) with
   a persistent, low-priority "MF Rider — live location" notification
   (`geolocator_channel_01`, no sound or vibration) and a partial wake lock, so
   the Worker keeps receiving fixes when the app is backgrounded or the screen
   is locked. Tracking stops as soon as the rider goes offline with no active
   trip, finishes the trip, logs out or the app is closed. The first time the
   rider goes online the app asks for foreground location, then explains and
   opens the sequential "Allow all the time" background-location step (Android
   10 dialog / Android 11+ app settings); denying it never blocks going online,
   the Home strip and Profile → **Permissions & location** offer one-tap
   retry/open-settings and re-check on resume. Foreground→background permission
   state, notification status and location settings are handled through the
   native `xyz.meerafoodi.rider/permissions` channel (`MainActivity.kt`,
   `core/permissions.dart`).
5. **Home** (`screens/home_screen.dart`) — live **MapLibre/OpenFreeMap** vector map
   (`liberty` light / `dark` dark, labels kept; flutter_map raster fallback in tests),
   online / offline switch, GPS status strip with permission / settings
   actions (plus a background-location notice when needed), incoming request card (service, fare, your earning, pickup, drop,
   note, distance, ETA, 2-minute acceptance countdown with progress bar,
   Accept / Decline), and the active trip panel:
   - accepted → **I've arrived at pickup** (or give up the trip with
     confirmation; the trip returns to other riders and is hidden from you for
     15 minutes),
   - arrived → enter the customer's **4-digit PIN** to start,
   - in progress → cash fare reminder, **Complete trip** with confirmation,
     completion sheet showing the net earning added to the ledger,
   - customer name, phone number and one-tap call (opens the phone dialer,
     revealed only after Accept), road route polyline via `/v1/route`,
     recenter button, multiple-request count,
   - **delivery orders** (food / grocery / pharmacy, id `OD-…`): offer
     and active cards show the store name + area, item lines (name, variant,
     qty, line total, up to 3 + more-count), item count, delivery fee and the
     **cash total to collect** from the customer, plus your delivery earning
     (delivery fee − commission). Accept → **I've arrived at store** → **I've
     picked up the items** (no PIN at the store) → route to the customer →
     **Complete delivery** with the customer's 4-digit delivery PIN. Giving up
     before pickup re-queues the order with a 15-minute hide; after pickup it
     cannot be cancelled. Accepted/arrived/picked_up use service-coloured
     accents (food/grocery/pharmacy) and the storefront pin,
   - **Custom Orders** (v1.7.0, id `CO-…`, violet accent, `Icons.edit_note`):
     the customer describes items that are not in the app (name, details,
     qty, per-piece price, optional photo) and the order goes to riders, not
     stores. Offer and active cards show the full customer item list with
     photo thumbnails, details, qty × unit price, line totals and the bill
     breakdown — **Estimated items + service charge ৳20 + delivery charge ৳60
     + extra charge = total to collect**. There is no fixed shop point: the
     offer explains to buy the items as described, **I've arrived at the
     shopping area** marks arrival, **I've bought the items** starts the
     delivery route to the customer's address, and the 4-digit PIN completes
     it. While accepted/arrived/picked_up the rider can **Add extra charge**
     (or edit it) when the real shop price is higher than the customer's
     quoted price — the Worker updates the total and pushes the customer's
     app live. Giving up resets any extra charge so the next rider starts
     from the quoted total.
   - **store preparation stage (v1.8.0)**: partner-store orders parsed from the
     Worker include `merchantStatus` (`new` / `accepted` / `preparing` /
     `ready` / `rejected`) and `merchantRejectReason` from the Merchant portal
     (`MfRideBooking` in `core/models.dart`). While heading to the store and
     before pickup, the active trip panel shows the localized hint
     (`merchantStatusHint` in `core/ui.dart`): not confirmed yet, accepted,
     preparing, or packed and ready for pickup. If the store rejects the order
     the Worker cancels it, clears the rider's active booking and pushes a
     notification, so the order disappears from the active panel on the next
     poll. The website rider portal also exposes payout requests
     (`/v1/partner/payouts`) and shows the admin payout schedule.
   - **route + live ETA**: offer = pickup→drop preview; accepted = rider GPS→
     pickup (waits for the first fix, refetches on ≥60 m movement or 15 s,
     straight-line fallback if routing fails); trip started (in_progress/picked_up) = rider→drop refreshed every 5 s as the rider moves; arrived =
     pickup→drop; map chip and panel show remaining km and minutes. For orders
     pickup = the store and drop = the customer. Before the first GPS fix the
     accepted stage still shows the pickup→drop road preview and frames both
     pins, then refits to rider + pickup + drop when the fix arrives. Pickup and
     drop pins always carry name labels,
   - **external navigation + in-app turn-by-turn** (`core/navigation.dart`,
     `screens/home_screen.dart`): a prominent violet **Navigate** button opens
     the phone's map app in driving-navigation mode to pickup/store
     (accepted/arrived) or drop (picked_up/in_progress) — Android
     `google.navigation:` intent first, then the universal Google Maps
     directions link, then `geo:`. `/v1/route` now returns normalized road
     `steps`; the panel shows a **next-turn card** (manoeuvre icon, localized
     Bangla/English instruction and distance) plus an upcoming-steps list with
     the active step highlighted. Falls back to the distance/ETA chip when
     steps are unavailable,
   - **nearby-first dispatch**: offer cards show pickup distance/ETA and a
     Nearby badge; offers are sent to online free riders within 3 km first
     (nearest first) and open to other matching online riders after 45 s,
   - **incoming request ringtone/vibration**: original generated tone
     (`assets/sounds/offer_ring.wav`, `tool/gen_offer_ring.py`) loops on the
     ringtone stream with a repeating vibration while an offer counts down
     (`core/offer_alert.dart` → `MainActivity.kt` channel
     `xyz.meerafoodi.rider/ringtone`); stops on accept/decline/expiry/pause.
6. **Trips** (`screens/trips_screen.dart`) — every trip this rider accepted,
   newest first, with status, route, fare, earning and customer rating.
7. **Earnings** (`screens/earnings_screen.dart`) — ledger balance, today's
   earnings / trips, lifetime trips, earning (+) and commission (−) ledger
   entries, commission percentages and payout rules from `fees:v1`.
8. **Profile** (`screens/profile_screen.dart`) — rider identity, rating / trips,
   vehicle and licence, payout account (masked), language, theme, in-app
   update, **Permissions & location** sheet (live location / background
   location / notification status with actions, location settings, app
   settings), rider portal link and logout (turns the rider offline first).
9. **In-app updates** (`core/updater.dart`, `core/app_release.dart`,
   `widgets/update_sheet.dart`) — checks `GET /v1/app/latest/rider` on launch
   and from Profile, downloads `MeeraFoodiRider-v<version>.apk` with progress,
   verifies SHA-256 and opens the Android installer through the native channel
   `xyz.meerafoodi.rider/installer` (`MainActivity.kt`, FileProvider).

## Worker API used

Base URL `https://api.meerafoodi.xyz` (`services/cloudflare-worker/src/bookings.mjs`):

- `POST /v1/otp/send|verify`, `POST /v1/email/send|verify` — login codes.
- `GET /v1/auth/google/start?app=rider` → `meerafoodirider://oauth?ticket=…` →
  `POST /v1/auth/google/exchange`.
- `POST /v1/rider/login` — `{loginToken}` → `{token, rider, fees, portalUrl}`
  (or a block error with `application`).
- `GET /v1/rider/me` — profile, fees and `activeBooking`.
- `POST /v1/rider/status` — `{online}`; heartbeat lasts 120 s and is refreshed
  by the requests poll.
- `POST /v1/rider/location` — `{lat, lng, heading?, speed?, accuracy?}`.
- `GET /v1/rider/requests` — active booking + pending offers (customer phone
  is empty until accepted) + `pollMs`.
- `POST /v1/rider/bookings/<id>/accept|decline|cancel|arrive|start|complete`
  (`start` requires `{otp}` 4 digits).
- `POST /v1/rider/orders/<id>/accept|decline|cancel|arrive|pickup|deliver`
  (`deliver` requires `{otp}` — the customer's 4-digit delivery PIN; `pickup`
  needs no OTP). Works for both catalog orders (`OD-…`) and Custom Orders
  (`CO-…`). `GET /v1/rider/requests` merges booking and order offers and
  returns the active booking or order; `GET /v1/rider/trips` and
  `GET /v1/rider/earnings` include delivered orders (earning + delivery fee,
  commission −).
- `POST /v1/rider/orders/<id>/extra` — `{extra}` (0–100000) custom orders only
  while accepted/arrived/picked_up; recomputes `total`/`fare`, returns the
  updated `booking`, and pushes the customer's app when the amount changes.
- `POST /v1/rider/push-token` — registers this phone's FCM token for the
  signed-in approved rider.
- `GET /v1/rider/trips`, `GET /v1/rider/earnings`.
- `GET /v1/route`, `GET /v1/config`, `GET /v1/app/latest/rider`.

Custom Order API (`services/cloudflare-worker/src/custom_orders.mjs`):
`POST /v1/custom-orders` (customer app) creates an `CO-…` order with synthetic
`store.service = "custom"`, `pickup` mirroring the delivery address,
`subtotal` = sum of quoted items, fixed `serviceCharge` 20 and `deliveryFee`
60, and `extraCharge` 0; rider extra price endpoint above.

Runtime permissions (v1.6.0): both `requestNotifications` and
`requestBackgroundLocation` complete from `onRequestPermissionsResult`, so Dart
receives the real answer from Android's dialog. Notifications are asked once
automatically at first launch (even without Firebase, never doubled with
Firebase's own request), while foreground then background location stay
sequential when going online. The permissions sheet now also shows app-update
install access with an Allow button and a notification-settings shortcut; the
in-app updater re-checks install access on resume and reopens the installer
once granted. Denying any permission keeps the app usable.

## Honest limits in this release

- **Background push is best-effort and only while online.** FCM offers are sent
  to riders whose online state is fresh and who registered a token; declining
  notifications or lacking Play services falls back to foreground polling.
- **Background GPS is an Android foreground service.** It runs while the rider
  is online or on an active trip and stops when offline with no active trip,
  after logout, or when the app is force-stopped. The persistent low-priority
  notification stays visible while tracking. Aggressive OEM battery savers may
  still need "no battery restrictions" for the app; if "Allow all the time"
  location is denied, tracking runs while the app process is alive and the Home
  strip / Profile sheet show how to enable it.
- **Cash only.** Fares, catalog orders and Custom Orders are collected in cash
  from the customer: for catalog orders the full items + delivery total shown
  on the card; for Custom Orders the full items + service + delivery + extra
  total shown on the card. The earnings ledger records the fare / delivery fee
  (+) and platform commission (−); the extra charge is part of the cash the
  rider collects for the shop items and is not rider income. In-app payout
  requests are not built yet — the Profile / Earnings tabs show the rules
  instead.
- **Orders after pickup cannot be cancelled** — complete the handoff with the
  customer's 4-digit delivery PIN; before pickup you can give the order up.
- **Pilot-scale dispatch.** Matching uses the Worker KV store; a request is
  offered to online riders of the matching vehicle type and first accept wins
  (KV has no compare-and-swap). Polling is every ~4 s while online and GPS is
  pushed at most every ~5 s; KV free-tier daily write limits apply.
- **Google sign-in** uses the Worker OAuth flow in a Custom Tab (no native
  Google SDK / Android OAuth client needed).

## Develop

```bash
cd apps/rider
flutter pub get
flutter analyze     # 0 issues
flutter test        # 30 tests: strings parity, models, API (incl. route steps + push token + custom extra), state flow (ride/parcel + order/custom delivery), navigation URI/step helpers, palette/theme, home-screen nav + turn + custom order UI, layouts
flutter run         # needs an attached Android device
```

CI: `.github/workflows/rider-android.yml` builds, signs, tests and publishes
`MeeraFoodiRider-v1.8.3.apk` on GitHub Release `rider-v1.8.3` (tag prefix
`rider-v` keeps it separate from customer releases). The workflow writes
`android/app/google-services.json` from the `GOOGLE_SERVICES_JSON` GitHub
secret before the build; the file is git-ignored and never committed. Android permissions: `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS` (Android 13+
runtime prompt for push), `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`
(asked when going online), `ACCESS_BACKGROUND_LOCATION` (asked sequentially
with the "Allow all the time" step), `FOREGROUND_SERVICE` /
`FOREGROUND_SERVICE_LOCATION` / `WAKE_LOCK` (background GPS foreground
service), `REQUEST_INSTALL_PACKAGES` (in-app updates).
