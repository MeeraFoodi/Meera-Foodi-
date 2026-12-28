"use client";

import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { LegalPage } from "@/components/LegalPage";

const APK_VERSION = "1.3.1";
const APK_NAME = "MeeraFoodi-v1.3.1.apk";
const APK_URL = `https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/v${APK_VERSION}/${APK_NAME}`;
const RELEASE_URL = "https://github.com/MeeraFoodi/Meera-Foodi-/releases/latest";
const APK_SHA256 = "53ac6e4f6904a5fd38be45ab4657796232a9fcfb84e62ae7e077efd0c7397944";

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
      introEn="The customer app for Android — food, grocery, shopping, rides, parcels and custom requests in Bangla and English, light and dark."
      introBn="Android-এর জন্য কাস্টমার অ্যাপ — খাবার, গ্রোসারি, কেনাকাটা, রাইড, পার্সেল ও কাস্টম রিকোয়েস্ট, বাংলা ও ইংরেজিতে, লাইট ও ডার্ক থিমে।"
      sections={[
        {
          hEn: "How to install",
          hBn: "কীভাবে ইনস্টল করবেন",
          items: [
            { en: "Tap “Download APK” below on your Android phone. If Android asks, allow your browser or file manager to install unknown apps (Settings → Apps → Special access → Install unknown apps), then open the downloaded file and tap Install.", bn: "নিচের “APK ডাউনলোড করুন” বোতামে চাপ দিন। Android জিজ্ঞেস করলে ব্রাউজার বা ফাইল ম্যানেজারকে অজানা অ্যাপ ইনস্টল করার অনুমতি দিন (Settings → Apps → Special access → Install unknown apps), তারপর ডাউনলোড হওয়া ফাইল খুলে Install চাপুন।" },
            { en: "The app is not on Google Play (by design for now). It is signed with the same Meera Foodi release key for every version, so newer versions install over older ones without losing your data.", bn: "অ্যাপটি Google Play-তে নেই (এখন ইচ্ছাকৃতভাবেই)। প্রতিটি সংস্করণ একই মীরা ফুডি রিলিজ কি দিয়ে সই করা, তাই নতুন সংস্করণ পুরোনো সংস্করণের ওপরেই বসে আর আপনার ডেটা থেকে যায়।" },
            { en: "Minimum Android 6.0 (API 23). Size about 4.8 MB. First launch shows onboarding, then customer login / registration with SMS or email OTP.", bn: "সর্বনিম্ন Android 6.0 (API 23)। আকার প্রায় ৪.৮ MB। প্রথমবার খুললে অনবোর্ডিং, তারপর SMS বা ইমেইল OTP দিয়ে কাস্টমার লগইন / রেজিস্ট্রেশন।" },
          ],
        },
        {
          hEn: "What works online and offline",
          hBn: "অনলাইনে ও অফলাইনে যা কাজ করে",
          items: [
            { en: "Offline: browsing stores and products, cart, orders, rides, parcels, wallet, addresses and settings are stored on your phone and work without internet.", bn: "অফলাইনে: দোকান ও পণ্য দেখা, কার্ট, অর্ডার, রাইড, পার্সেল, ওয়ালেট, ঠিকানা ও সেটিংস ফোনে সেভ থাকে এবং ইন্টারনেট ছাড়াও চলে।" },
            { en: "Online: SMS/email OTP registration and login, Google sign-in, live maps with OpenStreetMap tiles, road routes and rider GPS tracking need internet.", bn: "অনলাইনে: SMS/ইমেইল OTP রেজিস্ট্রেশন ও লগইন, Google সাইন-ইন, OpenStreetMap টাইলসহ লাইভ ম্যাপ, রাস্তার রুট ও রাইডার GPS ট্র্যাকিংয়ের জন্য ইন্টারনেট দরকার।" },
            { en: "Check the APK's SHA-256 after downloading if you want to verify it: " + APK_SHA256 + ". Old versions remain on the GitHub Releases page.", bn: "চাইলে ডাউনলোডের পর APK-র SHA-256 যাচাই করতে পারেন: " + APK_SHA256 + "। পুরোনো সংস্করণ GitHub Releases পেজে আছে।" },
          ],
        },
      ]}
    >
      <section className="card card-pad-lg" style={{ textAlign: "center" }}>
        <div className="eyebrow">{t("Latest release", "সর্বশেষ রিলিজ")}</div>
        <h2 style={{ fontSize: "clamp(22px, 3vw, 28px)" }}>Meera Foodi v{APK_VERSION}</h2>
        <p className="small muted mt-1" style={{ marginBottom: 16 }}>
          {APK_NAME} · {t("Android 6.0+ · about 4.8 MB", "Android 6.0+ · প্রায় ৪.৮ MB")}
        </p>
        <div className="row-wrap" style={{ justifyContent: "center" }}>
          <a href={APK_URL} className="btn btn-primary btn-lg" rel="noreferrer">⬇️ {t("Download APK", "APK ডাউনলোড করুন")}</a>
          <a href={RELEASE_URL} className="btn" target="_blank" rel="noreferrer">{t("All releases on GitHub", "GitHub-এ সব রিলিজ")}</a>
        </div>
        <p className="hint mt-2">
          {t("After installing, open Profile → Settings to verify your phone/email, apply as a merchant or rider, or delete your account.", "ইনস্টলের পর Profile → Settings খুলে ফোন/ইমেইল যাচাই করুন, মার্চেন্ট বা রাইডার হিসেবে আবেদন করুন, অথবা অ্যাকাউন্ট মুছে ফেলুন।")}
        </p>
      </section>
    </LegalPage>
  );
}
