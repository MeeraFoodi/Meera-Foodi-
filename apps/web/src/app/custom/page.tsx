"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";

/** Custom Order is live in the Meera Foodi Android app; website ordering is not built yet — say so honestly. */
export default function CustomPage() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  return (
    <div className="page">
      <div className="container container-narrow">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {t("Back to home", "হোমে ফিরুন")}</Link>
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Meera Custom Order", "মীরা কাস্টম অর্ডার")}</div>
            <h1>{t("Custom Order is available in the Android app", "কাস্টম অর্ডার Android অ্যাপে চালু আছে")}</h1>
            <p>{t("Need something that is not in the app — from a shop, factory, home or anywhere else? In the Meera Foodi Android app, list each item with quantity, per-piece price and an optional photo. A rider buys the items and delivers them to your address.", "অ্যাপে না থাকা কিছু লাগবে — দোকান, ফ্যাক্টরি, বাসা বা যেকোনো জায়গা থেকে? মীরা ফুডি Android অ্যাপে প্রতিটি পণ্যের নাম, পরিমাণ, প্রতিটির দাম ও চাইলে ছবি দিন। রাইডার পণ্য কিনে আপনার ঠিকানায় পৌঁছে দেবে।")}</p>
          </div>
        </div>
        <div className="card card-pad-lg">
          <h3 style={{ fontSize: 18 }}>{t("How Custom Order works", "কাস্টম অর্ডার যেভাবে কাজ করে")}</h3>
          <ul className="stack" style={{ marginTop: 10, display: "grid", gap: 8 }}>
            <li>{t("Add as many items as you need — name and details, quantity in pieces, per-piece price and an optional photo.", "যত পণ্য লাগবে যোগ করুন — নাম ও বিবরণ, পিসের হিসাবে পরিমাণ, প্রতিটির দাম ও চাইলে ছবি।")}</li>
            <li>{t("Estimated total = sum of your item prices + service charge ৳20 + delivery charge ৳60. Pay the total in cash at delivery.", "আনুমানিক মোট = আপনার দেওয়া পণ্যের দাম + সার্ভিস চার্জ ৳২০ + ডেলিভারি চার্জ ৳৬০। হাতে পেয়ে সম্পূর্ণ টাকা ক্যাশ দিন।")}</li>
            <li>{t("If the real shop price is higher than your quoted price, the rider adds the extra amount in the Rider app and your app updates the total live.", "দোকানের আসল দাম আপনার দেওয়া দামের চেয়ে বেশি হলে রাইডার রাইডার অ্যাপে অতিরিক্ত টাকা যোগ করেন, আপনার অ্যাপে নতুন মোট সঙ্গে সঙ্গে দেখায়।")}</li>
          </ul>
          <div className="row-wrap mt-2">
            <Link href="/download/" className="btn btn-purple">{t("Download the Android app", "Android অ্যাপ ডাউনলোড করুন")}</Link>
            <Link href="/parcel/" className="btn btn-parcel">{t("Send a parcel", "পার্সেল পাঠান")}</Link>
          </div>
          <p className="hint mt-2">
            {t("Online Custom Order on this website is coming soon — it is available only in the Android app (v2.12.1) right now.", "এই ওয়েবসাইটে অনলাইন কাস্টম অর্ডার শীঘ্রই আসছে — এখন এটি শুধু Android অ্যাপে (v2.12.1) চালু আছে।")}
          </p>
        </div>
      </div>
    </div>
  );
}
