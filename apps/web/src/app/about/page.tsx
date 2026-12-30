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
      introEn="One super app for everyday needs in Bangladesh — food, grocery, shopping, rides and parcels."
      introBn="বাংলাদেশের দৈনন্দিন প্রয়োজনের জন্য এক সুপার অ্যাপ — খাবার, গ্রোসারি, কেনাকাটা, রাইড আর পার্সেল।"
      sections={[
        {
          hEn: "What we offer",
          hBn: "আমরা যা দিই",
          items: [
            { en: "Food delivery from local restaurants, grocery and everyday shopping, pharmacy (enabled by the admin when available), bike/CNG/car rides and parcel delivery.", bn: "স্থানীয় রেস্টুরেন্ট থেকে খাবার, গ্রোসারি ও দৈনন্দিন কেনাকাটা, ফার্মেসি (অ্যাডমিন চালু করলে), বাইক/সিএনজি/কার রাইড আর পার্সেল ডেলিভারি।" },
            { en: "Prices are in Bangladeshi Taka (৳) including VAT, with a Bangla-first interface and English option, light and dark themes.", bn: "দাম বাংলাদেশি টাকায় (৳) ভ্যাটসহ, ইন্টারফেস বাংলা-প্রথম ও ইংরেজি বিকল্পসহ, লাইট ও ডার্ক থিম আছে।" },
            { en: "Cash on delivery is the only active payment method right now, on food, grocery, shopping, rides and parcels. Meera Wallet, bKash, Nagad and card/bank payments are shown as “coming soon” and are not active yet.", bn: "এখন শুধু ক্যাশ অন ডেলিভারি চালু — খাবার, গ্রোসারি, কেনাকাটা, রাইড ও পার্সেলে। মীরা ওয়ালেট, বিকাশ, নগদ ও কার্ড/ব্যাংক পেমেন্ট “শীঘ্রই আসছে” হিসেবে দেখানো হয়, এখনো চালু হয়নি।" },
          ],
        },
        {
          hEn: "How Meera Foodi works today",
          hBn: "মীরা ফুডি এখন যেভাবে কাজ করে",
          items: [
            { en: "Orders, rides and parcels are placed and tracked on the Meera Foodi server; the Android customer app and the website both sync with it. Riders use the Meera Foodi Rider Android app to accept, pick up and deliver. Partner portals are on the website (meerafoodi.xyz/merchant, /rider). Internal administration runs on a separate private, access-controlled console that is not linked publicly.", bn: "অর্ডার, রাইড ও পার্সেল Meera Foodi সার্ভারে তৈরি ও ট্র্যাক হয়; Android কাস্টমার অ্যাপ ও ওয়েবসাইট দুটোই সার্ভারের সাথে সিঙ্ক থাকে। রাইডাররা Meera Foodi Rider Android অ্যাপ দিয়ে অর্ডার নেন, পিকআপ ও ডেলিভারি করেন। পার্টনার পোর্টাল আছে ওয়েবসাইটে (meerafoodi.xyz/merchant, /rider)। অভ্যন্তরীণ অ্যাডমিন কাজ আলাদা একটি ব্যক্তিগত, সুরক্ষিত কনসোল থেকে হয় যা প্রকাশ্যে লিংক করা নেই।" },
            { en: "Phone and email ownership is verified with real one-time codes (SMSGate for SMS, Resend for email). Google sign-in is available in the Android app when configured. Live maps use MapLibre with OpenStreetMap tiles, OpenRouteService/OSRM road routes and live rider GPS from the Meera Foodi Rider app.", bn: "মোবাইল নম্বর ও ইমেইল যাচাই হয় সত্যিকারের ওয়ান-টাইম কোড দিয়ে (SMS-এ SMSGate, ইমেইলে Resend)। কনফিগার থাকলে Android অ্যাপে Google সাইন-ইন পাওয়া যায়। লাইভ ম্যাপে MapLibre ও OpenStreetMap টাইলস, OpenRouteService/OSRM রুট আর Meera Foodi Rider অ্যাপের লাইভ রাইডার GPS ব্যবহার হয়।" },
            { en: "What is still being built: online payment gateways, Meera Wallet top-up, custom ordering on the website (Custom Order is live in the Android customer app and Rider app), product reviews, a native merchant app and background rider location (rider location currently works while the Rider app is open). We do not show anything as working before it really works.", bn: "যা এখনো তৈরি হচ্ছে: অনলাইন পেমেন্ট গেটওয়ে, মীরা ওয়ালেট টপ-আপ, ওয়েবসাইটে কাস্টম অর্ডার (কাস্টম অর্ডার Android কাস্টমার অ্যাপ ও রাইডার অ্যাপে চালু আছে), পণ্যের রিভিউ, নেটিভ মার্চেন্ট অ্যাপ আর ব্যাকগ্রাউন্ড রাইডার লোকেশন (রাইডার লোকেশন এখন রাইডার অ্যাপ খোলা থাকলে কাজ করে)। যা সত্যিই কাজ করে না, তা কাজ করছে বলে দেখাই না।" },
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
        <img src="/brand/logo-full.png?v=2.12.1" alt="Meera Foodi" style={{ width: "min(260px, 72vw)", height: "auto", display: "inline-block" }} />
        <div className="row-wrap mt-3" style={{ justifyContent: "center" }}>
          <Link href="/download/" className="btn btn-primary">{t("Download the Android app", "Android অ্যাপ ডাউনলোড করুন")}</Link>
          <Link href="/contact/" className="btn">{t("Contact support", "সাপোর্টে যোগাযোগ")}</Link>
        </div>
      </section>
    </LegalPage>
  );
}
