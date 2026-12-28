"use client";

import Link from "next/link";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";

const faqs = [
  {
    qEn: "What is Meera Foodi?",
    qBn: "মীরা ফুডি কী?",
    aEn: "Meera Foodi is a super app for Bangladesh: order food, grocery and shopping, send parcels, book rides, or submit a custom request — all with BDT pricing and Bangla-first design.",
    aBn: "মীরা ফুডি বাংলাদেশের একটি সুপার অ্যাপ: খাবার, গ্রোসারি ও কেনাকাটার অর্ডার, পার্সেল, রাইড — আর কাস্টম রিকোয়েস্ট, সব একসাথে। দাম টাকায়, ডিজাইন বাংলা-প্রথম।",
  },
  {
    qEn: "Which payment methods work right now?",
    qBn: "এখন কোন পেমেন্ট পদ্ধতি কাজ করে?",
    aEn: "Cash on delivery and Meera Wallet are active. bKash, Nagad and card/bank (SSLCommerz) are shown as “coming soon” because they need live gateway credentials configured on the server.",
    aBn: "ক্যাশ অন ডেলিভারি ও মীরা ওয়ালেট চালু আছে। বিকাশ, নগদ ও কার্ড/ব্যাংক (SSLCommerz) “শীঘ্রই” হিসেবে দেখানো হচ্ছে, কারণ এগুলোর জন্য সার্ভারে লাইভ গেটওয়ে ক্রেডেনশিয়াল দরকার।",
  },
  {
    qEn: "How do I become a merchant or rider?",
    qBn: "মার্চেন্ট বা রাইডার হবো কীভাবে?",
    aEn: "Log in, open the merchant or rider application form from the account or help page, and submit your details. The portal stays locked until our team approves it from the admin panel.",
    aBn: "লগইন করে অ্যাকাউন্ট বা সহায়তা পেজ থেকে মার্চেন্ট বা রাইডার আবেদন ফর্ম জমা দিন। অ্যাডমিন প্যানেল থেকে অনুমোদন না দেওয়া পর্যন্ত পোর্টাল লক থাকবে।",
  },
  {
    qEn: "Are coupons real?",
    qBn: "কুপন কি আসল?",
    aEn: "Yes — MEERA20, FREEDEL and FLAT50 work on food, grocery and shopping carts and apply the discount shown in the cart summary.",
    aBn: "হ্যাঁ — MEERA20, FREEDEL ও FLAT50 খাবার, গ্রোসারি ও কেনাকাটার কার্টে কাজ করে এবং কার্ট সামারিতে ছাড় দেখায়।",
  },
  {
    qEn: "When will live maps, SMS and email work?",
    qBn: "লাইভ ম্যাপ, SMS ও ইমেইল কবে চালু হবে?",
    aEn: "Once the NestJS API, PostgreSQL/PostGIS database, Redis and the SMSGate and Resend keys are deployed, the app will switch from browser data to server data. The mobile apps (customer, merchant, rider) will connect to the same API.",
    aBn: "NestJS API, PostgreSQL/PostGIS ডেটাবেজ, Redis এবং SMSGate ও Resend কী ডেপ্লয় করা হলে অ্যাপ ব্রাউজারের ডেটা থেকে সার্ভারের ডেটায় চলে যাবে। মোবাইল অ্যাপগুলোও (কাস্টমার, মার্চেন্ট, রাইডার) একই API-তে যুক্ত হবে।",
  },
];

export default function HelpPage() {
  const { state, resetDemoData, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  return (
    <div className="page">
      <div className="container container-narrow">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Support", "সহায়তা")}</div>
            <h1>{t("Help & frequently asked questions", "সহায়তা ও সাধারণ জিজ্ঞাসা")}</h1>
            <p>{t("Quick answers about ordering, payments and partner portals.", "অর্ডার, পেমেন্ট ও পার্টনার পোর্টাল নিয়ে দ্রুত উত্তর।")}</p>
          </div>
        </div>

        <div className="stack">
          <div className="stack-sm">
            {faqs.map((f) => (
              <details key={f.qEn} className="card card-pad-sm" style={{ borderRadius: 18 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 15.5, listStyle: "none", display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <span>{pick(locale, f.qEn, f.qBn)}</span>
                  <span className="muted" aria-hidden>＋</span>
                </summary>
                <p className="small muted" style={{ marginTop: 10 }}>{pick(locale, f.aEn, f.aBn)}</p>
              </details>
            ))}
          </div>

          <section className="card">
            <h3 style={{ marginBottom: 12 }}>{t("Still need help?", "তবুও সাহায্য দরকার?")}</h3>
            <p className="small muted" style={{ marginBottom: 14 }}>
              {t("Email or call our support team — we usually reply within one working day.", "সাপোর্ট টিমকে ইমেইল বা কল করুন — সাধারণত এক কর্মদিবসের মধ্যে উত্তর দিই।")}
            </p>
            <div className="row-wrap">
              <a href="mailto:support@meerafoodi.xyz" className="btn btn-primary">✉️ support@meerafoodi.xyz</a>
              <a href="tel:+8801700000000" className="btn">📞 +880 1700-000000</a>
            </div>
                      </section>

          <section className="card">
            <h3 style={{ marginBottom: 10 }}>{t("Partner portals", "পার্টনার পোর্টাল")}</h3>
            <div className="row-wrap">
              <Link href="/merchant/" className="btn btn-green">🏪 {t("Merchant portal", "মার্চেন্ট পোর্টাল")}</Link>
              <Link href="/rider/" className="btn">🏍️ {t("Rider portal", "রাইডার পোর্টাল")}</Link>
            </div>
            <p className="hint mt-2">{t("Both portals unlock only after login and admin approval.", "দুটো পোর্টালই লগইন ও অ্যাডমিন অনুমোদনের পরেই চালু হয়।")}</p>
          </section>

          <section className="card">
            <h3 style={{ marginBottom: 10 }}>{t("App data", "অ্যাপ ডেটা")}</h3>
            <p className="small muted" style={{ marginBottom: 12 }}>{t("Want a clean slate? Reset everything saved on this device.", "নতুন করে শুরু করতে চান? এই ডিভাইসে সেভ থাকা সব রিসেট করুন।")}</p>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => { if (window.confirm(t("Reset all app data?", "সব অ্যাপ ডেটা রিসেট করবেন?"))) { resetDemoData(); notify(t("App data reset", "অ্যাপ ডেটা রিসেট হয়েছে"), "info"); } }}>
              {t("Reset app data", "অ্যাপ ডেটা রিসেট")}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
