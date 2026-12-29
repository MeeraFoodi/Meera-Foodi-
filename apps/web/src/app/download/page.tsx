"use client";

import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { LegalPage } from "@/components/LegalPage";
import { RiderDownload } from "@/components/RiderDownload";

const APK_VERSION = "2.7.0";
const APK_NAME = "MeeraFoodi-v2.7.0.apk";
const APK_URL = `https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/v${APK_VERSION}/${APK_NAME}`;
const RELEASE_URL = "https://github.com/MeeraFoodi/Meera-Foodi-/releases/latest";
// Filled from the GitHub Actions release artifact (see workflow flutter-android.yml).
const APK_SHA256 = "0ce81206c72dba0f91fac80dabd5392d07df4190e2fb99a774a1e382b6610e3d";
const APK_SIZE_MB = "60.0";

export default function DownloadPage() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  return (
    <LegalPage
      eyebrowEn="Android apps"
      eyebrowBn="Android অ্যাপ"
      titleEn="Download the Meera Foodi apps"
      titleBn="মীরা ফুডি অ্যাপ ডাউনলোড করুন"
      introEn="Version 2.7.0 is the native Flutter customer app — Food, Grocery, Ride, Shops and Parcel in one place. It adds real background push notifications through Firebase Cloud Messaging for order, ride, parcel and support updates, alongside the in-app inbox. Approved merchant shops and their products load live from the Meera Foodi server and can be ordered online (cash on delivery), with server-validated coupons in checkout and in-app support tickets with replies. It keeps the complete Bangladesh location list, variant-aware single-store checkout with live map tracking, road route, ETA and 4-digit delivery PIN, and live ride/parcel booking with nearby-first dispatch. Online payment and wallet top-up stay off for now (cash only). Approved riders use the separate Meera Foodi Rider app (v1.4.0)."
      introBn="সংস্করণ ২.৭.০ হলো নেটিভ Flutter কাস্টমার অ্যাপ — খাবার, গ্রোসারি, রাইড, শপস ও পার্সেল একসাথে। এতে Firebase Cloud Messaging দিয়ে অর্ডার, রাইড, পার্সেল ও সাপোর্ট আপডেটের সত্যিকারের ব্যাকগ্রাউন্ড পুশ নোটিফিকেশন যোগ হয়েছে, ইন-অ্যাপ ইনবক্সের পাশাপাশি। অনুমোদিত মার্চেন্ট দোকান ও তাদের পণ্য মীরা ফুডি সার্ভার থেকে সরাসরি লোড হয় ও ক্যাশ অন ডেলিভারিতে অনলাইনে অর্ডার করা যায়; চেকআউটে সার্ভার-যাচাইকৃত কুপন আর উত্তরের সাথে ইন-অ্যাপ সাপোর্ট টিকেট আছে। বাংলাদেশের সম্পূর্ণ জায়গার তালিকা, ভ্যারিয়েন্ট কার্টসহ এক-দোকান চেকআউট, রুট-ইটিএ-ডেলিভারি পিনসহ লাইভ ম্যাপ ট্র্যাকিং আর কাছের রাইডারকে আগে পাঠানোসহ লাইভ রাইড/পার্সেল বুকিং আগের মতোই আছে। অনলাইন পেমেন্ট ও ওয়ালেট টপ-আপ এখনো বন্ধ (শুধু ক্যাশ)। অনুমোদিত রাইডাররা আলাদা মীরা ফুডি রাইডার অ্যাপ (v1.4.0) ব্যবহার করেন।"
      sections={[
        {
          hEn: "How to install",
          hBn: "কীভাবে ইনস্টল করবেন",
          items: [
            { en: "Tap “Download APK” below on your Android phone. If Android asks, allow your browser or file manager to install unknown apps (Settings → Apps → Special access → Install unknown apps), then open the downloaded file and tap Install. After 2.7.0 is installed, later customer-app updates can be downloaded and installed from inside the app (Profile → App update); the Rider app updates itself the same way.", bn: "নিচের “APK ডাউনলোড করুন” বোতামে চাপ দিন। Android জিজ্ঞেস করলে ব্রাউজার বা ফাইল ম্যানেজারকে অজানা অ্যাপ ইনস্টল করার অনুমতি দিন (Settings → Apps → Special access → Install unknown apps), তারপর ডাউনলোড হওয়া ফাইল খুলে Install চাপুন। ২.৭.০ ইনস্টলের পর থেকে কাস্টমার অ্যাপের নতুন আপডেট অ্যাপের ভেতর থেকেই (Profile → App update) ডাউনলোড ও ইনস্টল করা যাবে; রাইডার অ্যাপও একইভাবে নিজে আপডেট হয়।" },
            { en: "Meera Foodi 2.7.0 keeps the same app id and signing certificate as earlier releases, so it installs over an older version in place; your settings, cart, favourites, saved place, bookings and orders are kept. Old local accounts from 1.x are not transferred — sign in again. If Android still says “App not installed”, uninstall the old Meera Foodi first, then install 2.7.0.", bn: "মীরা ফুডি ২.৭.০-এর অ্যাপ আইডি ও সাইনিং সার্টিফিকেট আগের সংস্করণগুলোর মতোই, তাই পুরোনো সংস্করণের উপর সরাসরি ইনস্টল হয়; আপনার সেটিংস, কার্ট, ফেভারিট, সেভ করা জায়গা, বুকিং ও অর্ডার হিস্ট্রি থাকে। ১.x-এর পুরোনো লোকাল অ্যাকাউন্ট আসে না — আবার লগইন করুন। তবুও Android “App not installed” দেখালে আগে পুরোনো মীরা ফুডি আনইনস্টল করুন, তারপর ২.৭.০ ইনস্টল করুন।" },
            { en: `Minimum Android 7.0 (API 24). Size about ${APK_SIZE_MB} MB. First launch shows the animated logo splash, three photo onboarding slides and area setup (browse Division → District → Upazila/Thana, search any place, use your current GPS location, or drop a pin on the map), then you can log in with phone or email OTP, use Google sign-in, or continue as a guest.`, bn: `সর্বনিম্ন Android 7.0 (API 24)। আকার প্রায় ${APK_SIZE_MB} MB। প্রথমবার খুললে অ্যানিমেটেড লোগো স্প্ল্যাশ, তিনটি ছবির অনবোর্ডিং স্লাইড ও এলাকা সেটআপ (বিভাগ → জেলা → উপজেলা/থানা ব্রাউজ, যেকোনো জায়গা সার্চ, বর্তমান GPS লোকেশন, অথবা ম্যাপে পিন) দেখাবে; এরপর ফোন বা ইমেইল OTP দিয়ে লগইন, Google সাইন-ইন, অথবা গেস্ট হিসেবে ব্রাউজ করতে পারবেন।` },
          ],
        },
        {
          hEn: "What works today",
          hBn: "এখন যা কাজ করে",
          items: [
            { en: "Browse the redesigned home (Food, Grocery, Ride, Shops, Parcel), module pages, offers, search, store and product pages. Add items with their size/portion variants to the cart, see the bill and save favourites; switch Bangla/English and light/dark theme.", bn: "নতুন ডিজাইনের হোম (খাবার, গ্রোসারি, রাইড, শপ, পার্সেল), মডিউল পেজ, অফার, সার্চ, দোকান ও পণ্যের পেজ দেখুন। সাইজ/পোরশনের ভ্যারিয়েন্টসহ কার্টে পণ্য যোগ করে বিল দেখুন ও ফ্যাভারিট সেভ করুন; বাংলা/ইংরেজি ও লাইট/ডার্ক থিম বদলান।" },
            { en: "Book a ride (bike, CNG, car, bicycle) or send a parcel (document, food, gift, other) for real: choose pickup and destination by search, GPS or pin, confirm your name and mobile number, and the Worker creates a live booking. The fare is calculated on the server from the road distance; payment is cash only. A booking searches for an online rider for up to 2 minutes, offering it first to nearby free riders within 3 km (nearest first) before opening it to other online riders.", bn: "সত্যিকারের রাইড (বাইক, সিএনজি, কার, সাইকেল) বুক করুন বা পার্সেল (ডকুমেন্ট, খাবার, গিফট, অন্যান্য) পাঠান: সার্চ, GPS বা পিন দিয়ে পিকআপ ও গন্তব্য বাছুন, নাম ও মোবাইল নম্বর নিশ্চিত করুন, Worker লাইভ বুকিং তৈরি করে। ভাড়া সার্ভারে রাস্তার দূরত্ব থেকে হিসাব হয়; পেমেন্ট শুধু ক্যাশ। বুকিং ২ মিনিট পর্যন্ত অনলাইন রাইডার খোঁজে — প্রথমে পিকআপের ৩ কিমি-র মধ্যে থাকা ফাঁকা রাইডারদের (নিকটতম আগে), পরে অন্য অনলাইন রাইডারদের কাছে অনুরোধ যায়।" },
            { en: "Order food, grocery and shop items for real: the cart checks out one store at a time (if you mix stores the app explains and offers to keep one), the checkout sheet confirms your delivery address (search, GPS or map pin), name, mobile number and an optional note, and shows the bill — items + store delivery fee = cash total. The Worker recalculates prices and fee, creates the order, and you track it live: map with store, drop, the rider's live GPS and the road route with ETA (rider-to-store after accept, then store-to-you); status steps (searching → accepted → arrived → picked up → delivered); the 4-digit delivery PIN to give the rider at handoff; rider card with vehicle, rating and one-tap call; bill and item lines; cancel before pickup; and a 5-star rating after delivery. Unfinished orders show as a resume card in Orders and history opens the same tracking screen.", bn: "খাবার, গ্রোসারি ও শপের পণ্য সত্যিকারের অর্ডার করুন: কার্ট একবারে একটি দোকানের পণ্যই চেকআউট করে (একাধিক দোকান মিশলে অ্যাপ বুঝিয়ে দেয় ও একটি রাখার অপশন দেয়), চেকআউট শিটে ডেলিভারি ঠিকানা (সার্চ, GPS বা ম্যাপ পিন), নাম, মোবাইল নম্বর ও চাইলে নোট নিশ্চিত করুন এবং বিল দেখুন — পণ্য + দোকানের ডেলিভারি ফি = মোট নগদ। Worker দাম ও ফি আবার হিসাব করে অর্ডার তৈরি করে, তারপর লাইভ ট্র্যাক করুন: দোকান, গন্তব্য, রাইডারের লাইভ GPS ও রাস্তার রুটসহ ম্যাপ (গ্রহণের পর রাইডার থেকে দোকান পর্যন্ত, তারপর দোকান থেকে আপনার কাছে); অবস্থার ধাপ (অনুরোধ → গ্রহণ → পৌঁছেছে → পণ্য সংগ্রহ → ডেলিভারি সম্পন্ন); হাতবদলের সময় রাইডারকে দেওয়ার ৪ সংখ্যার ডেলিভারি পিন; যানবাহন, রেটিং ও এক ট্যাপে কলসহ রাইডার কার্ড; বিল ও পণ্যের তালিকা; তোলার আগে বাতিল; আর ডেলিভারির পর ৫-স্টার রেটিং। অসমাপ্ত অর্ডার Orders-এ রিজিউম কার্ড হিসেবে থাকে এবং হিস্ট্রি থেকে একই ট্র্যাকিং স্ক্রিন খোলে।" },
            { en: "Log in with phone OTP, email OTP or Google, or browse as a guest. Customer accounts only on mobile — merchant and rider applications open from Profile → Settings, and approved riders use the separate Meera Foodi Rider app below.", bn: "ফোন OTP, ইমেইল OTP বা Google দিয়ে লগইন করুন, অথবা গেস্ট হিসেবে ব্রাউজ করুন। মোবাইলে শুধু কাস্টমার অ্যাকাউন্ট — মার্চেন্ট ও রাইডার আবেদন Profile → Settings থেকে খোলে, আর অনুমোদিত রাইডাররা নিচের আলাদা মীরা ফুডি রাইডার অ্যাপ ব্যবহার করেন।" },
            { en: "In-app updates: when a new version is published (checked on launch via api.meerafoodi.xyz/v1/app/latest), an update sheet and banner appear — or check manually from Profile → App update. The APK downloads inside the app with progress and SHA-256 verification, then Android's install/update prompt completes it in place.", bn: "অ্যাপের ভেতরেই আপডেট: নতুন সংস্করণ এলে (চালুর সময় api.meerafoodi.xyz/v1/app/latest থেকে দেখা হয়) আপডেট শিট ও ব্যানার দেখা যায় — অথবা Profile → App update থেকে নিজে চেক করুন। APK অ্যাপের ভেতরেই প্রগ্রেস ও SHA-256 যাচাইসহ ডাউনলোড হয়, তারপর Android-এর ইনস্টল/আপডেট প্রম্পটে আগের জায়গায় আপডেট হয়ে যায়।" },
            { en: "Merchant and Rider portals inside the app support document uploads (NID, trade licence, photo and similar fields) — choose Camera or Files/Gallery and the image is sent to the form. Maps open immediately with a 7-day on-disk tile cache, and the Ride / Parcel pickup & drop sheets have “Pick by pin on the map” for full-screen pin-point selection alongside search and GPS.", bn: "অ্যাপের ভেতরের মার্চেন্ট ও রাইডার পোর্টালে ডকুমেন্ট আপলোড কাজ করে (NID, ট্রেড লাইসেন্স, ছবি ইত্যাদি) — Camera বা Files/Gallery বেছে নিলে ছবি সরাসরি ফর্মে যায়। ম্যাপ সঙ্গে সঙ্গে খোলে ও ৭ দিনের ডিস্ক টাইল ক্যাশ ব্যবহার করে; রাইড / পার্সেলের পিকআপ ও গন্তব্য শিটে সার্চ ও GPS-এর পাশাপাশি “ম্যাপে পিন দিয়ে বাছুন” বোতামে ফুল-স্ক্রিন ম্যাপে পিন ঠিক করা যায়।" },
            { en: "Google sign-in opens the Chrome sign-in tab, which lists the Google accounts on your phone; pick an account and you return to the app signed in. It uses the Worker's existing Web OAuth client, so no extra Google Cloud setup is needed.", bn: "Google সাইন-ইন Chrome সাইন-ইন ট্যাব খোলে, যেখানে ফোনে থাকা Google অ্যাকাউন্টগুলো দেখা যায়; একটি বাছাই করলেই অ্যাপে ফিরে লগইন সম্পন্ন হয়। এটি Worker-এর আগের Web OAuth ক্লায়েন্টই ব্যবহার করে, আলাদা Google Cloud সেটআপ লাগে না।" },
            { en: "Complete Bangladesh location list: the app bundles all 8 divisions, 64 districts and 576 upazilas / city thanas with Bangla and English names, common spellings and coordinates. In the location screen and Ride / Parcel pickup & drop pickers you can browse Division → District → Upazila/Thana, or type to search instantly offline (exact and prefix matches first); online OpenStreetMap results for shops, houses, roads and landmarks are merged after them. GPS and the full-screen map pin still work anywhere, and when reverse geocoding is unavailable the pin is named from the nearest bundled upazila/thana.", bn: "বাংলাদেশের সম্পূর্ণ জায়গার তালিকা: অ্যাপে ৮ বিভাগ, ৬৪ জেলা ও ৫৭৬ উপজেলা/থানার নাম বাংলা ও ইংরেজিতে, প্রচলিত বানান ও কোঅর্ডিনেটসহ বিল্ট-ইন আছে। লোকেশন স্ক্রিন এবং রাইড / পার্সেলের পিকআপ ও গন্তব্য বাছাইয়ে বিভাগ → জেলা → উপজেলা/থানা ব্রাউজ করুন, অথবা টাইপ করে সঙ্গে সঙ্গে অফলাইনে খুঁজুন (হুবহু ও শুরু মিলে যাওয়া আগে); দোকান, বাসা, রাস্তা ও ল্যান্ডমার্কের অনলাইন OpenStreetMap ফলাফল তার পরে যোগ হয়। GPS ও ফুল-স্ক্রিন ম্যাপ পিন আগের মতোই যেকোনো জায়গায় কাজ করে, আর রিভার্স জিওকোডিং না থাকলে কাছের বিল্ট-ইন উপজেলা/থানা থেকে পিনের নাম দেখানো হয়।" },
            { en: "Approved merchant storefronts and products from the Meera Foodi server appear in search, store and product pages (with photos when uploaded and out-of-stock badges), can be added to the cart and ordered cash on delivery; checkout accepts server-validated coupons (MEERA20, FREEDEL, FLAT50). Messages shows this phone's live notification inbox for order, ride, parcel and support updates, and Help & Support sends real support tickets with replies. Order and booking payments are cash only; online payment / wallet top-up and product reviews are still marked “শীঘ্রই আসছে” (coming soon). Background push notifications are live for order, ride, parcel and support updates once you allow notifications on Android 13+; tracking still refreshes every few seconds while open, and Orders/Messages refresh from the server when opened.", bn: "মীরা ফুডি সার্ভারের অনুমোদিত মার্চেন্ট দোকান ও পণ্য search, দোকান ও পণ্যের পেজে দেখা যায় (আপলোড করা ছবি ও স্টক শেষের ব্যাজসহ), কার্টে যোগ করে ক্যাশ অন ডেলিভারিতে অর্ডার করা যায়; চেকআউটে সার্ভার-যাচাইকৃত কুপন (MEERA20, FREEDEL, FLAT50) নেওয়া যায়। Messages-এ এই ফোনের অর্ডার, রাইড, পার্সেল ও সাপোর্ট আপডেটের লাইভ ইনবক্স দেখা যায়, আর Help & Support থেকে সত্যিকারের সাপোর্ট টিকেট পাঠিয়ে উত্তর নেওয়া যায়। অর্ডার ও বুকিংয়ের পেমেন্ট শুধু ক্যাশ; অনলাইন পেমেন্ট / ওয়ালেট টপ-আপ ও পণ্যের রিভিউ এখনো “শীঘ্রই আসছে” লেখা থাকে। Android 13+ এ নোটিফিকেশনের অনুমতি দিলে অর্ডার, রাইড, পার্সেল ও সাপোর্ট আপডেটের ব্যাকগ্রাউন্ড পুশ নোটিফিকেশন আসে; ট্র্যাকিং খোলা থাকলে আগের মতোই কয়েক সেকেন্ড পরপর রিফ্রেশ হয় আর Orders/Messages খুললে সার্ভার থেকে রিফ্রেশ হয়।" },
          ],
        },
        {
          hEn: "Online, offline and verification",
          hBn: "অনলাইন, অফলাইন ও যাচাই",
          items: [
            { en: "Offline: the bundled catalogue screens, cart, favourites and settings work without internet. Online: login/OTP, Google sign-in, place search, route and fare estimates, live booking/tracking, order checkout/tracking, and the merchant/rider portals need internet.", bn: "অফলাইনে: অ্যাপে বিল্ট-ইন ক্যাটালগ স্ক্রিন, কার্ট, ফ্যাভারিট ও সেটিংস ইন্টারনেট ছাড়াই চলে। অনলাইনে: লগইন/OTP, Google সাইন-ইন, জায়গার সার্চ, রুট ও ভাড়ার হিসাব, লাইভ বুকিং/ট্র্যাকিং, অর্ডার চেকআউট/ট্র্যাকিং এবং মার্চেন্ট/রাইডার পোর্টালের জন্য ইন্টারনেট দরকার।" },
            { en: "Check the APK's SHA-256 after downloading if you want to verify it: " + APK_SHA256 + ". Older releases stay on the GitHub Releases page.", bn: "চাইলে ডাউনলোডের পর APK-র SHA-256 যাচাই করতে পারেন: " + APK_SHA256 + "। পুরোনো রিলিজ GitHub Releases পেজে থাকে।" },
          ],
        },
      ]}
    >
      <section className="card card-pad-lg" style={{ textAlign: "center" }}>
        <div className="eyebrow">{t("Latest customer release", "সর্বশেষ কাস্টমার রিলিজ")}</div>
        <h2 style={{ fontSize: "clamp(22px, 3vw, 28px)" }}>Meera Foodi v{APK_VERSION}</h2>
        <p className="small muted mt-1" style={{ marginBottom: 16 }}>
          {APK_NAME} · {t(`Android 7.0+ · about ${APK_SIZE_MB} MB`, `Android 7.0+ · প্রায় ${APK_SIZE_MB} MB`)}
        </p>
        <div className="row-wrap" style={{ justifyContent: "center" }}>
          <a href={APK_URL} className="btn btn-primary btn-lg" rel="noreferrer">⬇️ {t("Download APK", "APK ডাউনলোড করুন")}</a>
          <a href={RELEASE_URL} className="btn" target="_blank" rel="noreferrer">{t("All releases on GitHub", "GitHub-এ সব রিলিজ")}</a>
        </div>
        <p className="hint mt-2">
          {t("After installing, open Profile → Settings to manage your area, language, theme, merchant or rider portal, or delete your account. Profile → App update checks for a newer version and installs it inside the app.", "ইনস্টলের পর Profile → Settings খুলে এলাকা, ভাষা, থিম, মার্চেন্ট বা রাইডার পোর্টাল ম্যানেজ করুন, অথবা অ্যাকাউন্ট মুছে ফেলুন। Profile → App update থেকে নতুন সংস্করণ চেক ও অ্যাপের ভেতরেই ইনস্টল করা যায়।")}
        </p>
      </section>
      <RiderDownload locale={locale} />
    </LegalPage>
  );
}
