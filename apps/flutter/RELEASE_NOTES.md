## Meera Foodi — Android APK (v2.1.0)

Native Flutter customer app, RapidMart-style design — food, grocery, ride, shops and parcel in one place, in Bangla or English, light or dark. v2.1.0 is the first feedback release after the v2.0.0 rewrite, fixing everything reported from the first on-device test.

### What's new in v2.1.0
- **Real-photo onboarding** — the three onboarding slides now play a slow zoom / pan photo sequence (Ken Burns with cross-fade and floating chips) using real food, grocery, rider and parcel photos instead of flat cartoon art. No video files shipped; the motion is rendered in-app.
- **Location from GPS or map** — the "Where are you?" screen has two new buttons: **Use my current location** (one-shot GPS fix, snapped to the nearest Dhaka area, with honest messages when GPS is off / permission denied / outside the service area) and **Pick on map** (drag an OpenStreetMap map under a pin, confirm, and the nearest area + exact pin are saved). The same screen is reachable from Profile → Area & address.
- **Map on Ride and Parcel** — pickup / drop pins and the real road polyline from the Meera route API are drawn on an OpenStreetMap map above the pickers, fitted automatically.
- **Google sign-in with the phone's accounts** — the app now uses the native Android Google account picker (Credential Manager). If that is not available it opens a Chrome sign-in tab that already knows the phone's Google accounts and returns through the `meerafoodi://oauth` callback; the old in-app WebView form is only a last resort.
- **Vehicle cards fixed on Ride** — the bike / CNG / car cards were not rendered in v2.0.0 (an unbounded-height layout bug). They are back, with fares per vehicle.
- **Cut-off text fixed** — every screen is now rendered in automated layout tests at 360 px and 320 px widths in Bangla and English; all 22 overflow spots found (profile header button, book button, pills, store rows, category tiles, promo CTA, headers) were fixed and shorter labels used where needed.

### Coming soon (shown honestly in-app)
- Online checkout and order placement — no order endpoint on the Worker yet; the cart is saved on your device.
- Ride and parcel booking/tracking — route, distance and fare estimates are real, but booking, driver assignment and live history are not live yet.
- Meera Wallet, in-app notifications/messages and support tickets.

### Notes
- App id `xyz.meerafoodi.app`, version `2.1.0` (210). Minimum Android 7.0 (API 24, required by Google Sign-In).
- Signed in CI with the same release keystore / certificate (SHA-256 `0ca42af1…a6456a9d`) as v2.0.0 and v1.4.0, so it installs over them in place. v2.0.0 settings, cart and favourites are kept; v1.x local accounts are not migrated.
- New permissions: `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (only requested when you tap "Use my current location").
- Map tiles: © OpenStreetMap contributors (same tiles the website uses). Photos: free-licensed, credited in `assets/img/CREDITS.md`.
- Website: [meerafoodi.xyz](https://meerafoodi.xyz) · API: [api.meerafoodi.xyz](https://api.meerafoodi.xyz)
- Built on Flutter 3.50.4. `flutter analyze` clean; 109 tests pass (pure logic + per-screen layout tests).
