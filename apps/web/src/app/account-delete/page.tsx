"use client";

import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { LegalPage } from "@/components/LegalPage";

const KEYS = ["meera-foodi-state-v1", "meera-foodi-authed", "meera-foodi-version", "meera-foodi-admin"];

export default function AccountDeletePage() {
  const { state, authed, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [busy, setBusy] = useState(false);

  const eraseThisBrowser = () => {
    const ok = window.confirm(
      t(
        "Delete your Meera Foodi account and the data saved in this browser? Addresses, saved orders and this browser's notification key will be removed from this browser and cannot be recovered.",
        "এই ব্রাউজারে সেভ থাকা আপনার মীরা ফুডি অ্যাকাউন্ট ও ডেটা মুছে ফেলবেন? ঠিকানা, সেভ করা অর্ডার ও এই ব্রাউজারের নোটিফিকেশন কী মুছে যাবে এবং আর ফেরানো যাবে না।",
      ),
    );
    if (!ok) return;
    setBusy(true);
    try {
      KEYS.forEach((k) => {
        window.localStorage.removeItem(k);
        window.sessionStorage.removeItem(k);
      });
    } catch {
      // ignore storage errors (private mode etc.)
    }
    notify(t("Account and browser data deleted", "অ্যাকাউন্ট ও ব্রাউজারের ডেটা মুছে ফেলা হয়েছে"), "info");
    window.location.href = "/";
  };

  return (
    <LegalPage
      eyebrowEn="Account"
      eyebrowBn="অ্যাকাউন্ট"
      titleEn="Delete your account"
      titleBn="অ্যাকাউন্ট মুছে ফেলুন"
      introEn="You can permanently delete your Meera Foodi account and the data saved on your device or browser at any time."
      introBn="যেকোনো সময় আপনার মীরা ফুডি অ্যাকাউন্ট আর ডিভাইস/ব্রাউজারে সেভ থাকা তথ্য স্থায়ীভাবে মুছে ফেলতে পারেন।"
      sections={[
        {
          hEn: "In the Android app",
          hBn: "Android অ্যাপে",
          items: [
            { en: "Open Profile → Settings → Data & privacy → Delete account and confirm the warning dialog. This removes your account, orders, rides, parcels, addresses, wallet balance, recovery code and partner applications from the app on this phone.", bn: "Profile → Settings → ডেটা ও গোপনীয়তা → Delete account খুলুন এবং সতর্কবার্তায় নিশ্চিত করুন। এতে এই ফোনের অ্যাপ থেকে আপনার অ্যাকাউন্ট, অর্ডার, রাইড, পার্সেল, ঠিকানা, ওয়ালেট ব্যালেন্স, রিকভারি কোড ও পার্টনার আবেদন মুছে যাবে।" },
            { en: "Uninstalling the app or clearing its storage (Android Settings → Apps → Meera Foodi → Storage → Clear data) also erases all local data.", bn: "অ্যাপ আনইনস্টল করলে বা স্টোরেজ মুছলে (Android Settings → Apps → Meera Foodi → Storage → Clear data) সব লোকাল ডেটা মুছে যায়।" },
          ],
        },
        {
          hEn: "On this website",
          hBn: "এই ওয়েবসাইটে",
          items: [
            { en: "Your website account, saved addresses and local order copies are kept in this browser's local storage. Press the button below to delete them and this browser's notification key from this browser, or clear site data from your browser settings.", bn: "ওয়েবসাইটের অ্যাকাউন্ট, সেভ করা ঠিকানা ও অর্ডারের লোকাল কপি এই ব্রাউজারের লোকাল স্টোরেজে থাকে। নিচের বোতাম চেপে সেগুলো ও এই ব্রাউজারের নোটিফিকেশন কী মুছে ফেলুন, অথবা ব্রাউজারের সেটিংস থেকে সাইট ডেটা মুছুন।" },
            { en: "Deleting the website account does not delete the app account on your phone, and the other way round — each device keeps its own copy.", bn: "ওয়েবসাইটের অ্যাকাউন্ট মুছলে ফোনের অ্যাপের অ্যাকাউন্ট মুছে যায় না, আর উল্টোটাও নয় — প্রতিটি ডিভাইস আলাদা কপি রাখে।" },
          ],
        },
        {
          hEn: "What happens after deletion",
          hBn: "মুছে ফেলার পর কী হয়",
          items: [
            { en: "Local deletion is immediate and cannot be undone. Orders, rides, parcels and support tickets already sent to our server stay there so shops, riders and support can honour and track them; their pickup/drop labels include the address you entered. To request removal of server records or support messages, email support@meerafoodi.xyz with the order or ticket IDs.", bn: "লোকাল ডেটা মুছে ফেলা সঙ্গে সঙ্গে কার্যকর হয় এবং ফেরানো যায় না। সার্ভারে পাঠানো অর্ডার, রাইড, পার্সেল ও সাপোর্ট টিকেট সেখানে থেকে যায় যাতে দোকান, রাইডার ও সাপোর্ট সেগুলো সম্পন্ন ও ট্র্যাক করতে পারে; সেগুলোর পিকআপ/ড্রপ লেবেলে আপনার দেওয়া ঠিকানা থাকে। সার্ভারের রেকর্ড বা সাপোর্ট মেসেজ মুছতে চাইলে অর্ডার বা টিকেট আইডিসহ support@meerafoodi.xyz-এ লিখুন।" },
            { en: "Verification codes stored by our auth Worker expire automatically within 5–10 minutes, live-location tracking entries within 1 hour and route cache within 7 days. SMS/email delivery logs held by SMSGate, Resend or Google follow their own policies. Emails you sent to support stay in our support mailbox for as long as needed to handle your request; you can ask us to delete them.", bn: "আমাদের auth Worker-এ থাকা যাচাইকরণ কোড ৫–১০ মিনিটে, লাইভ-লোকেশন ট্র্যাকিং ১ ঘণ্টায় আর রুট ক্যাশ ৭ দিনে নিজে নিজেই মুছে যায়। SMSGate, Resend বা Google-এর ডেলিভারি লগ তাদের নিজস্ব নীতি অনুযায়ী থাকে। সাপোর্টে পাঠানো ইমেইল অনুরোধ নিষ্পত্তির জন্য যতদিন দরকার ততদিন আমাদের মেইলবক্সে থাকে; চাইলে মুছে ফেলার অনুরোধ করতে পারেন।" },
            { en: "To request deletion of support emails or ask a privacy question, write to support@meerafoodi.xyz with the subject “Privacy”.", bn: "সাপোর্ট ইমেইল মুছে ফেলার অনুরোধ বা গোপনীয়তা সংক্রান্ত প্রশ্নে support@meerafoodi.xyz-এ “Privacy” বিষয়সহ লিখুন।" },
          ],
        },
      ]}
    >
      <section className="card">
        <h2 style={{ fontSize: 19, marginBottom: 8 }}>{t("Delete data saved in this browser", "এই ব্রাউজারে সেভ থাকা ডেটা মুছুন")}</h2>
        <p className="small muted" style={{ marginBottom: 14 }}>
          {authed
            ? t("You are logged in on this browser. Deleting removes the account, cart, orders, wallet and addresses saved here.", "আপনি এই ব্রাউজারে লগইন করা আছেন। মুছলে এখানে সেভ থাকা অ্যাকাউন্ট, কার্ট, অর্ডার, ওয়ালেট ও ঠিকানা মুছে যাবে।")
            : t("No account is logged in on this browser; this only clears the local data saved here.", "এই ব্রাউজারে কোনো অ্যাকাউন্ট লগইন নেই; এটি শুধু এখানে সেভ থাকা লোকাল ডেটা মুছে দেবে।")}
        </p>
        <div className="row-wrap">
          <button type="button" className="btn btn-danger" onClick={eraseThisBrowser} disabled={busy}>
            {t("Delete my website data", "ওয়েবসাইটের আমার ডেটা মুছুন")}
          </button>
          <Link href="/privacy/" className="btn">{t("Read Privacy Policy", "প্রাইভেসি পলিসি পড়ুন")}</Link>
        </div>
      </section>
    </LegalPage>
  );
}
