"use client";

import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { LegalPage } from "@/components/LegalPage";

const APK_VERSION = "2.1.3";
const APK_NAME = "MeeraFoodi-v2.1.3.apk";
const APK_URL = `https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/v${APK_VERSION}/${APK_NAME}`;
const RELEASE_URL = "https://github.com/MeeraFoodi/Meera-Foodi-/releases/latest";
// Filled from the GitHub Actions release artifact (see workflow flutter-android.yml).
const APK_SHA256 = "f48c3a01b621efd5bfcbbb7487fd69486daf44fea6ed52aaaa68fb6b9aaf881a";
const APK_SIZE_MB = "58.5";

export default function DownloadPage() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  return (
    <LegalPage
      eyebrowEn="Android app"
      eyebrowBn="Android অ্যাপ"
      titleEn="Download the Meera Foodi app"
      titleBn="মীরা ফুডি অ্যাপ ডাউনলোড করুন"
      introEn="Version 2.1.3 is the native Flutter customer app — Food, Grocery, Ride, Shops and Parcel in one place — with document upload in the in-app Merchant/Rider portals, in-app updates (download and install a new version without leaving the app), faster cached maps, pin-on-map pickup/drop for Ride and Parcel, Google sign-in through your phone's browser accounts, and place search anywhere in Bangladesh."
      introBn="সংস্করণ ২.১.৩ নেটিভ Flutter কাস্টমার অ্যাপ — খাবার, গ্রোসারি, রাইড, শপ ও পার্সেল একসাথে; অ্যাপের ভেতরের মার্চেন্ট/রাইডার পোর্টালে ডকুমেন্ট আপলোড, অ্যাপের ভেতর থেকেই আপডেট ডাউনলোড ও ইনস্টল, দ্রুত ক্যাশ-সহ ম্যাপ, রাইড ও পার্সেলে ম্যাপে পিন দিয়ে পিকআপ/গন্তব্য বাছাই, ফোনের ব্রাউজার অ্যাকাউন্ট দিয়ে Google সাইন-ইন, আর বাংলাদেশের যেকোনো জায়গা খোঁজার সুবিধা।"
      sections={[
        {
          hEn: "How to install",
          hBn: "কীভাবে ইনস্টল করবেন",
          items: [
            { en: "Tap “Download APK” below on your Android phone. If Android asks, allow your browser or file manager to install unknown apps (Settings → Apps → Special access → Install unknown apps), then open the downloaded file and tap Install. After 2.1.3 is installed, later updates can be downloaded and installed from inside the app (Profile → App update).", bn: "নিচের “APK ডাউনলোড করুন” বোতামে চাপ দিন। Android জিজ্ঞেস করলে ব্রাউজার বা ফাইল ম্যানেজারকে অজানা অ্যাপ ইনস্টল করার অনুমতি দিন (Settings → Apps → Special access → Install unknown apps), তারপর ডাউনলোড হওয়া ফাইল খুলে Install চাপুন। ২.১.৩ ইনস্টলের পর থেকে নতুন আপডেট অ্যাপের ভেতর থেকেই (Profile → App update) ডাউনলোড ও ইনস্টল করা যাবে।" },
            { en: "Meera Foodi 2.1.3 keeps the same app id and signing certificate as 2.1.2, 2.1.1, 2.1.0, 2.0.0 and 1.4.0, so it installs over an older version in place; your settings, cart, favourites and saved place are kept. Old local accounts from 1.x are not transferred — sign in again. If Android still says “App not installed”, uninstall the old Meera Foodi first, then install 2.1.3.", bn: "মীরা ফুডি ২.১.৩-এর অ্যাপ আইডি ও সাইনিং সার্টিফিকেট ২.১.২, ২.১.১, ২.১.০, ২.০.০ ও ১.৪.০-এর মতোই, তাই পুরোনো সংস্করণের উপর সরাসরি ইনস্টল হয়; আপনার সেটিংস, কার্ট, ফেভারিট ও সেভ করা জায়গা থাকে। ১.x-এর পুরোনো লোকাল অ্যাকাউন্ট আসে না — আবার লগইন করুন। তবুও Android “App not installed” দেখালে আগে পুরোনো মীরা ফুডি আনইনস্টল করুন, তারপর ২.১.৩ ইনস্টল করুন।" },
            { en: `Minimum Android 7.0 (API 24). Size about ${APK_SIZE_MB} MB. First launch shows the animated logo splash, three photo onboarding slides and area setup (pick from the list, use your current GPS location, or drop a pin on the map), then you can log in with phone or email OTP, use Google sign-in, or continue as a guest.`, bn: `সর্বনিম্ন Android 7.0 (API 24)। আকার প্রায় ${APK_SIZE_MB} MB। প্রথমবার খুললে অ্যানিমেটেড লোগো স্প্ল্যাশ, তিনটি ছবির অনবোর্ডিং স্লাইড ও এলাকা সেটআপ (তালিকা থেকে, বর্তমান GPS লোকেশন, অথবা ম্যাপে পিন) দেখাবে; এরপর ফোন বা ইমেইল OTP দিয়ে লগইন, Google সাইন-ইন, অথবা গেস্ট হিসেবে ব্রাউজ করতে পারবেন।` },
          ],
        },
        {
          hEn: "What works today",
          hBn: "এখন যা কাজ করে",
          items: [
            { en: "Browse the redesigned home (Food, Grocery, Ride, Shops, Parcel), module pages, offers, search, store and product pages. Add items to the cart and see the bill; save favourites; switch Bangla/English and light/dark theme.", bn: "নতুন ডিজাইনের হোম (খাবার, গ্রোসারি, রাইড, শপ, পার্সেল), মডিউল পেজ, অফার, সার্চ, দোকান ও পণ্যের পেজ দেখুন। কার্টে পণ্য যোগ করে বিল দেখুন; ফ্যাভারিট সেভ করুন; বাংলা/ইংরেজি ও লাইট/ডার্ক থিম বদলান।" },
            { en: "Log in with phone OTP, email OTP or Google, or browse as a guest. Customer accounts only on mobile — merchant and rider applications open from Profile → Settings.", bn: "ফোন OTP, ইমেইল OTP বা Google দিয়ে লগইন করুন, অথবা গেস্ট হিসেবে ব্রাউজ করুন। মোবাইলে শুধু কাস্টমার অ্যাকাউন্ট — মার্চেন্ট ও রাইডার আবেদন Profile → Settings থেকে খোলে।" },
            { en: "Ride and Parcel show the route on an OpenStreetMap map with the real road distance from the Meera route API and a fare estimate before booking.", bn: "রাইড ও পার্সেলে OpenStreetMap ম্যাপে রাস্তা, Meera রুট API থেকে আসল রাস্তার দূরত্ব এবং বুকিংয়ের আগেই ভাড়ার আনুমানিক হিসাব দেখা যায়।" },
            { en: "In-app updates: when a new version is published (checked on launch via api.meerafoodi.xyz/v1/app/latest), an update sheet and banner appear — or check manually from Profile → App update. The APK downloads inside the app with progress and SHA-256 verification, then Android's install/update prompt completes it in place.", bn: "অ্যাপের ভেতরেই আপডেট: নতুন সংস্করণ এলে (চালুর সময় api.meerafoodi.xyz/v1/app/latest থেকে দেখা হয়) আপডেট শিট ও ব্যানার দেখা যায় — অথবা Profile → App update থেকে নিজে চেক করুন। APK অ্যাপের ভেতরেই প্রগ্রেস ও SHA-256 যাচাইসহ ডাউনলোড হয়, তারপর Android-এর ইনস্টল/আপডেট প্রম্পটে আগের জায়গায় আপডেট হয়ে যায়।" },
            { en: "Merchant and Rider portals inside the app now support document uploads (NID, trade licence, photo and similar fields) — choose Camera or Files/Gallery and the image is sent to the form. Maps open immediately with a 7-day on-disk tile cache, and the Ride / Parcel pickup & drop sheets have “Pick by pin on the map” for full-screen pin-point selection alongside search and GPS.", bn: "অ্যাপের ভেতরের মার্চেন্ট ও রাইডার পোর্টালে এখন ডকুমেন্ট আপলোড কাজ করে (NID, ট্রেড লাইসেন্স, ছবি ইত্যাদি) — Camera বা Files/Gallery বেছে নিলে ছবি সরাসরি ফর্মে যায়। ম্যাপ সঙ্গে সঙ্গে খোলে ও ৭ দিনের ডিস্ক টাইল ক্যাশ ব্যবহার করে; রাইড / পার্সেলের পিকআপ ও গন্তব্য শিটে সার্চ ও GPS-এর পাশাপাশি “ম্যাপে পিন দিয়ে বাছুন” বোতামে ফুল-স্ক্রিন ম্যাপে পিন ঠিক করা যায়।" },
            { en: "Google sign-in opens the Chrome sign-in tab, which lists the Google accounts on your phone; pick an account and you return to the app signed in. It uses the Worker's existing Web OAuth client, so no extra Google Cloud setup is needed.", bn: "Google সাইন-ইন Chrome সাইন-ইন ট্যাব খোলে, যেখানে ফোনে থাকা Google অ্যাকাউন্টগুলো দেখা যায়; একটি বাছাই করলেই অ্যাপে ফিরে লগইন সম্পন্ন হয়। এটি Worker-এর আগের Web OAuth ক্লায়েন্টই ব্যবহার করে, আলাদা Google Cloud সেটআপ লাগে না।" },
            { en: "Place search covers anywhere in Bangladesh — malls, shops, houses, roads, neighbourhoods and towns — from OpenStreetMap data. The location screen, map pin picker and the Ride / Parcel pickup & drop pickers all use it; GPS and the map pin still work too.", bn: "জায়গার সার্চ এখন বাংলাদেশের যেকোনো প্রান্তে — মল, দোকান, বাসা, রাস্তা, এলাকা ও শহর — OpenStreetMap ডেটা থেকে খুঁজে পাওয়া যায়। লোকেশন স্ক্রিন, ম্যাপ পিন পিকার এবং রাইড / পার্সেলের পিকআপ ও গন্তব্য বাছাই সবখানেই এটি কাজ করে; GPS ও ম্যাপ পিনও আগের মতোই আছে।" },
            { en: "Honest coming-soon items: online checkout and order placement/tracking, ride and parcel booking, tracking and history, wallet top-up, messages/notifications and support tickets are shown inside the app as “শীঘ্রই আসছে” (coming soon) until the backend for them is live.", bn: "সৎভাবে “শীঘ্রই আসছে” দেখানো হচ্ছে: অনলাইন চেকআউট ও অর্ডার প্লেসমেন্ট/ট্র্যাকিং, রাইড ও পার্সেল বুকিং, ট্র্যাকিং ও হিস্ট্রি, ওয়ালেট টপ-আপ, মেসেজ/নোটিফিকেশন ও সাপোর্ট টিকিট — এগুলোর ব্যাকএন্ড চালু না হওয়া পর্যন্ত অ্যাপে “শীঘ্রই আসছে” লেখা থাকে।" },
          ],
        },
        {
          hEn: "Online, offline and verification",
          hBn: "অনলাইন, অফলাইন ও যাচাই",
          items: [
            { en: "Offline: the bundled catalogue screens, cart, favourites and settings work without internet. Online: login/OTP, Google sign-in, place search, route and fare estimates, and the merchant/rider portals need internet.", bn: "অফলাইনে: অ্যাপে বিল্ট-ইন ক্যাটালগ স্ক্রিন, কার্ট, ফ্যাভারিট ও সেটিংস ইন্টারনেট ছাড়াই চলে। অনলাইনে: লগইন/OTP, Google সাইন-ইন, জায়গার সার্চ, রুট ও ভাড়ার হিসাব এবং মার্চেন্ট/রাইডার পোর্টালের জন্য ইন্টারনেট দরকার।" },
            { en: "Check the APK's SHA-256 after downloading if you want to verify it: " + APK_SHA256 + ". Older releases stay on the GitHub Releases page.", bn: "চাইলে ডাউনলোডের পর APK-র SHA-256 যাচাই করতে পারেন: " + APK_SHA256 + "। পুরোনো রিলিজ GitHub Releases পেজে থাকে।" },
          ],
        },
      ]}
    >
      <section className="card card-pad-lg" style={{ textAlign: "center" }}>
        <div className="eyebrow">{t("Latest release", "সর্বশেষ রিলিজ")}</div>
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
    </LegalPage>
  );
}
