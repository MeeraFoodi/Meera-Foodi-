## Meera Foodi — Android APK (v1.3.2)

Your day, easier in one app — food, grocery, shopping, rides, parcels and custom requests.

### What's new in v1.3.2
- **Forgot password with OTP** — on the login screen choose *Forgot password?* and reset with a 6-digit code sent by **SMS** to your registered mobile number or by **email** (Gmail), then set a new password. Only accounts already registered on this device can be reset, and the code must verify with the Meera Foodi auth server before the password can be changed.
- **Recovery code still works** — the 8-character recovery code shown when you created your account remains available as a fallback reset method.
- Clearer success / error messages for reset (wrong or expired OTP, rate limit, offline, unknown number or email).

### What's inside
- **Offline-first super app** — the full customer experience is bundled inside the APK (Hind Siliguri + Poppins fonts included). Browsing, cart, orders, wallet and settings work without internet; online features (OTP, Google sign-in, live maps, routing, rider GPS tracking) need internet.
- **Home & discovery** — live search, 10 stores, 88 products, categories, offers, favourites and notifications.
- **Food, grocery & shopping cart** — variants, quantity control, store-conflict protection, coupons (`MEERA20`, `FREEDEL`, `FLAT50`), checkout with saved addresses, COD / Meera Wallet, live order tracking, reorder and ratings.
- **Rides** — bike, CNG and car fares across 20 Dhaka areas, driver assignment, live trip progress, cancel and rate.
- **Parcels** — four parcel types, sender/receiver details, distance-based fare and live tracking.
- **Custom requests** — describe anything (cake, flowers, bazaar, medicine…) and get a request number.
- **Meera Wallet** — ৳100 welcome bonus, 2% cashback on delivered orders, top-up and ledger history.
- **Account & security** — customer login / registration only. Registration verifies your mobile number by SMS OTP or your email by OTP before the account is created; login supports password, SMS OTP or Google. Passwords are stored as salted SHA-256 hashes, with lockout after 5 wrong attempts. Admin access is not in the app — it runs on a separate private web console with passkey / Google Authenticator 2FA.
- **Design** — brand red `#D62839`, green `#083D2E`, amber `#F4A300`, light + dark themes, Bangla + English, 48dp+ touch targets.

### Notes
- bKash, Nagad and card payments are shown as “Coming soon” (no payment gateway is connected yet).
- Customer accounts, orders and wallet are stored on-device; this build does not sync them with a server. The website is at [meerafoodi.xyz](https://meerafoodi.xyz).
