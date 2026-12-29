## Meera Foodi — Android APK (v2.1.2)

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
