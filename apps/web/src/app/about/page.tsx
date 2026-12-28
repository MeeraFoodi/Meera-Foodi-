"use client";

import Link from "next/link";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { LegalPage } from "@/components/LegalPage";

export default function AboutPage() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  return (
    <LegalPage
      eyebrowEn="About"
      eyebrowBn="পরিচিতি"
      titleEn="About Meera Foodi"
      titleBn="মীরা ফুডি সম্পর্কে"
      introEn="One super app for everyday needs in Bangladesh — food, grocery, shopping, rides, parcels and custom requests."
      introBn="বাংলাদেশের দৈনন্দিন প্রয়োজনের জন্য এক সুপার অ্যাপ — খাবার, গ্রোসারি, কেনাকাটা, রাইড, পার্সেল আর কাস্টম রিকোয়েস্ট।"
      sections={[
        {
          hEn: "What we offer",
          hBn: "আমরা যা দিই",
          items: [
            { en: "Food delivery from local restaurants, grocery and everyday shopping, pharmacy (enabled by the admin when available), bike/CNG/car rides, parcel delivery and custom requests — “just write what you need”.", bn: "স্থানীয় রেস্টুরেন্ট থেকে খাবার, গ্রোসারি ও দৈনন্দিন কেনাকাটা, ফার্মেসি (অ্যাডমিন চালু করলে), বাইক/সিএনজি/কার রাইড, পার্সেল ডেলিভারি আর কাস্টম রিকোয়েস্ট — “যা লাগবে লিখে দিন”।" },
            { en: "Prices are in Bangladeshi Taka (৳) including VAT, with a Bangla-first interface and English option, light and dark themes.", bn: "দাম বাংলাদেশি টাকায় (৳) ভ্যাটসহ, ইন্টারফেস বাংলা-প্রথম ও ইংরেজি বিকল্পসহ, লাইট ও ডার্ক থিম আছে।" },
            { en: "Cash on delivery and Meera Wallet work today. bKash, Nagad and card/bank payments are shown as “coming soon” until live gateway credentials are configured on the server.", bn: "ক্যাশ অন ডেলিভারি ও মীরা ওয়ালেট এখন চালু। বিকাশ, নগদ ও কার্ড/ব্যাংক পেমেন্ট “শীঘ্রই আসছে” হিসেবে দেখানো হয়, যতক্ষণ সার্ভারে লাইভ গেটওয়ে ক্রেডেনশিয়াল না বসছে।" },
          ],
        },
        {
          hEn: "How Meera Foodi works today",
          hBn: "মীরা ফুডি এখন যেভাবে কাজ করে",
          items: [
            { en: "The customer Android app works offline-first: your account, cart, addresses, orders, rides and wallet are kept on your device. Partner portals are on the website (meerafoodi.xyz/merchant, /rider); the mobile app is customer-only. Internal administration runs on a separate private, access-controlled console that is not linked publicly.", bn: "কাস্টমার Android অ্যাপ অফলাইন-প্রথম: আপনার অ্যাকাউন্ট, কার্ট, ঠিকানা, অর্ডার, রাইড ও ওয়ালেট আপনার ডিভাইসেই থাকে। পার্টনার পোর্টাল আছে ওয়েবসাইটে (meerafoodi.xyz/merchant, /rider); মোবাইল অ্যাপ শুধু কাস্টমারের জন্য। অভ্যন্তরীণ অ্যাডমিন কাজ আলাদা একটি ব্যক্তিগত, সুরক্ষিত কনসোল থেকে হয় যা প্রকাশ্যে লিংক করা নেই।" },
            { en: "Phone and email ownership is verified with real one-time codes (SMSGate for SMS, Resend for email). Google sign-in is available in the Android app when configured. Live maps use MapLibre with OpenStreetMap tiles, OpenRouteService/OSRM road routes and rider GPS sharing from the website rider portal.", bn: "মোবাইল নম্বর ও ইমেইল যাচাই হয় সত্যিকারের ওয়ান-টাইম কোড দিয়ে (SMS-এ SMSGate, ইমেইলে Resend)। কনফিগার থাকলে Android অ্যাপে Google সাইন-ইন পাওয়া যায়। লাইভ ম্যাপে MapLibre ও OpenStreetMap টাইলস, OpenRouteService/OSRM রুট আর ওয়েবসাইটের রাইডার পোর্টাল থেকে শেয়ার করা রাইডার GPS ব্যবহার হয়।" },
            { en: "What is still being built: a shared server database for orders and accounts across devices, native rider/merchant apps and live payment gateways. We do not show anything as working before it really works.", bn: "যা এখনো তৈরি হচ্ছে: সব ডিভাইসে অর্ডার ও অ্যাকাউন্টের শেয়ার্ড সার্ভার ডাটাবেস, নেটিভ রাইডার/মার্চেন্ট অ্যাপ আর লাইভ পেমেন্ট গেটওয়ে। যা সত্যিই কাজ করে না, তা কাজ করছে বলে দেখাই না।" },
          ],
        },
        {
          hEn: "Reach us",
          hBn: "যোগাযোগ",
          items: [
            { en: "Support: support@meerafoodi.xyz · +880 1700-000000 (Saturday–Thursday, 9am–9pm). Website: meerafoodi.xyz.", bn: "সাপোর্ট: support@meerafoodi.xyz · +880 1700-000000 (শনিবার–বৃহস্পতিবার, সকাল ৯টা–রাত ৯টা)। ওয়েবসাইট: meerafoodi.xyz।" },
          ],
        },
      ]}
    >
      <section className="card card-pad-lg center" style={{ background: "#FFFFFF", color: "#10231D" }}>
        <img src="/brand/logo-full.png" alt="Meera Foodi" style={{ width: "min(260px, 72vw)", height: "auto", display: "inline-block" }} />
        <div className="row-wrap mt-3" style={{ justifyContent: "center" }}>
          <Link href="/download/" className="btn btn-primary">{t("Download the Android app", "Android অ্যাপ ডাউনলোড করুন")}</Link>
          <Link href="/contact/" className="btn">{t("Contact support", "সাপোর্টে যোগাযোগ")}</Link>
        </div>
      </section>
    </LegalPage>
  );
}
