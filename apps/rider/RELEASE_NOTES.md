## Meera Foodi Rider — Android APK (v1.1.0)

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
