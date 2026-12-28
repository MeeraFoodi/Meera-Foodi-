# Meera Foodi — Decisions

## ADR-01 — Android app: bundled offline web app inside a native WebView shell (not Expo/React Native)
- **Context:** The build prompt names Expo React Native, but the user's final instruction requires a small, normal-sized APK built on GitHub, the reference APK is itself a WebView app, and this environment has no Android SDK/Gradle and a blind React Native + Gradle CI build is slow and fragile (large APK, native module failures).
- **Decision:** Build a small custom Android shell (`apps/android`, single `MainActivity`, no Gradle/androidx) with a `WebView` that loads the dedicated mobile SPA from `assets/web/` over the virtual origin `https://appassets.androidplatform.net/` via `shouldInterceptRequest`. Build with `aapt2`, `javac`, `d8`, `zipalign`, `apksigner`.
- **Consequences:** APK is 987,597 bytes (≈0.96 MB, vs ~60 MB+ for a default RN/Expo build), builds in under a minute on GitHub Actions, uses the exact same brand fonts and design system, works fully offline with no INTERNET permission. **Deviation from the prompt's stated tech stack is intentional and disclosed.** The unused Expo scaffold is not present; `apps/mobile/web` is the real mobile source.
- **Chosen over:** Expo/React Native (size + unverifiable blind Gradle build), Capacitor/Cordova (extra dependencies, still needs Gradle).

## ADR-02 — Offline-first, on-device data in the APK (no demo of any kind)
- **Context:** No server, SMS/email or payment credentials are available; a fake “connected” UI would be a demo.
- **Decision:** All data (stores, 88 products, areas, vehicles, drivers) ships in `data.js`. Accounts, wallet, orders, rides, parcels, requests and applications are real on-device records under `state.users[phone]` in `localStorage` (`meerafoodi.app.v1`), with salted SHA-256 password hashes, recovery codes, lockout and validation. Payment methods without a gateway (bKash, Nagad, Card) are visibly disabled and marked “শীঘ্রই আসছে” (coming soon) rather than faked.
- **Consequences:** Nothing is presented as live that is not live. Data does not sync across devices until the NestJS API is deployed.

## ADR-03 — Customer-only, mandatory login on mobile
- The login screen offers only customer login / register / forgot-password / mobile OTP / Continue with Google. No staff, merchant, rider or admin options. Merchant/rider applications are inside Profile → Settings → Partner application; admin and partner portals stay on the website (`/admin`, `/merchant`, `/rider`).
- **v1.1 update:** guest browsing was removed at the user's request. On first launch the app shows a 4-slide onboarding, then requires login/registration before any other route; logged-out users are redirected to `#/login?next=…` and logged-in users skip onboarding/login.

## ADR-04 — Live order / ride / parcel progress computed from timestamps
- `MF.tick()` runs every second; order steps advance over 0–120 s (rider assigned at 55 s, delivery + cashback settlement at 120 s), rides over 0–78 s, parcels over 0–75 s, persisted by `createdAt`, so closing the app does not lose progress. This is honest: without a dispatch server the timeline is the app's own process, not a tracking feed.

## ADR-05 — Website stays on Cloudflare Pages via REST deploy script
- Wrangler does not run on this Android arm64 shell; `scripts/deploy-pages.mjs` deploys the static export through the Cloudflare Pages REST API (`blake3-wasm@2.1.5` pinned for compatibility).

## ADR-06 — Android signing
- CI signs with repository secrets (`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`). Until those are set, a first-run keystore is generated and uploaded as a 1-day artifact so it can be stored as secrets; no keystore or password is ever committed (`.gitignore` excludes `*.keystore`, `*.jks`, `apps/android/build/`).

## ADR-07 — Duplicate skill pairs
- The environment listed several duplicated skill ids (`banner-design`/`banner-design-2`, `brand`/`brand-2`, `design`/`design-2`, `design-system`/`design-system-2`, `registry-component`/`registry-component-2`, `slides`/`slides-2`, `ui-styling`/`ui-styling-2`). Per the build brief, vendor-specific skills (`gemini-*`, `claude-api`, Saleor/Medusa) were not used; the `-2` duplicates were treated as identical copies and ignored in favour of the base ids.

## ADR-08 — Auth gateway as a Cloudflare Worker (separate from the NestJS API)
- **Context:** SMSGate, Resend and Google OAuth need a server with secrets; the NestJS API is not deployed and this environment cannot host PostgreSQL/Redis. Cloudflare Workers run fine with the existing Cloudflare account.
- **Decision:** Add `services/cloudflare-worker` (`api.meerafoodi.xyz`) with KV-backed OTP/email codes, HMAC-signed single-use tokens, KV rate limits, CORS allowlist and honest capability discovery (`/v1/config`). Every provider is optional and reported as disabled until its secrets exist. `scripts/deploy-worker.mjs` deploys via the Cloudflare API (no Wrangler on arm64). The app-side client is `apps/mobile/web/auth.js` (`MFAuth`).
- **Consequences:** In-app accounts remain offline-first in `localStorage`; the Worker only verifies ownership of a phone/email/Google account. Google sign-in uses the authorization-code flow with a web OAuth client and a `meerafoodi://oauth` deep link back into `MainActivity`, so no Android SHA-1 is needed. No provider secrets are committed; the app says “not enabled yet” until they are set.
- **Chosen over:** wiring Resend/SMSGate keys directly into the APK (leaks secrets), or faking OTP delivery (dishonest).

## ADR-09 — Live tracking map: bundled OpenStreetMap mosaic + timeline projection
- **Context:** The user asked for live maps showing where the rider is, distance and status, using Google Maps or any available source. There is no billing key for Google Maps SDK/Static API, and the APK must work offline and stay small.
- **Decision:** Bundle a 900×900 mosaic of OpenStreetMap standard tiles (zoom 13, Dhaka; 205 KB, © OpenStreetMap contributors, ODbL) cropped so every service area is covered, store its exact Web-Mercator bounds in `img/map/dhaka.json` / `MEDIA.MAP`, and draw the route (quadratic bezier), pickup/destination pins and moving rider marker as an SVG/DOM overlay (`MEDIA.mapHTML`). The rider position is interpolated from the same `createdAt` timeline as the order/ride/parcel progress (`MF.tick()`), with status, ETA, remaining km and a pulsing “LIVE” chip.
- **Consequences:** No API key, no per-view billing, works offline, attribution shown on the map. Positions are simulated along the timeline rather than from a rider GPS feed (no dispatch backend yet); a Google Maps or GPS source can replace `MEDIA.mapHTML` later without changing the screens.

## ADR-10 — Media: Wikimedia Commons photos + Jimp resizing; website mirrors the same set
- **Context:** The user asked for real background images, icons and logos sized properly everywhere. Image generation tools were unavailable (invalid credential) and `sharp` does not run on Android arm64.
- **Decision:** Download free-licensed photos from Wikimedia Commons (CC BY / CC BY-SA / public domain), crop/resize with Jimp 0.22 into fixed sizes (banners 960×540, stores 720×480, products 480×480, onboarding 720×560), keep attribution in `apps/mobile/web/img/CREDITS.md` (also copied to `apps/web/public/img/CREDITS.md`), and reference them through `MEDIA` in the app and `src/lib/media.ts` on the website. Brand logo files are untouched.
