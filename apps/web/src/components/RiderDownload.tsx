"use client";

import { useEffect, useState } from "react";
import { pick } from "@/lib/hooks";
import { apiBase } from "@/lib/livemap";
import type { Locale } from "@/lib/types";

export const RIDER_VERSION = "1.3.0";
export const RIDER_APK_NAME = `MeeraFoodiRider-v${RIDER_VERSION}.apk`;
export const RIDER_APK_URL = `https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/rider-v${RIDER_VERSION}/${RIDER_APK_NAME}`;
export const RIDER_RELEASES_URL = "https://github.com/MeeraFoodi/Meera-Foodi-/releases";

interface RiderRelease {
  version: string;
  apkUrl: string;
  size: number;
  sha256: string;
}

const FALLBACK: RiderRelease = { version: RIDER_VERSION, apkUrl: RIDER_APK_URL, size: 55844177, sha256: "10c167fca202a45a4bb40f360a1ceede2da4c307405a757ddd9119243069d787" };

function sizeLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Download card for the Meera Foodi Rider Android app. Reads the latest
 * published rider APK from the Worker (`/v1/app/latest/rider`) and falls back
 * to the v1.3.0 GitHub release link when the request fails. */
export function RiderDownload({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [rel, setRel] = useState<RiderRelease>(FALLBACK);

  useEffect(() => {
    let alive = true;
    fetch(`${apiBase()}/v1/app/latest/rider`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j || j.ok === false || !j.version || !j.apkUrl) return;
        setRel({
          version: String(j.version),
          apkUrl: String(j.apkUrl),
          size: Number(j.size) || 0,
          sha256: String(j.sha256 || ""),
        });
      })
      .catch(() => {
        // Offline / Worker unreachable: keep the fallback release link.
      });
    return () => {
      alive = false;
    };
  }, []);

  const size = sizeLabel(rel.size);

  return (
    <section className="card card-pad" id="rider-app">
      <div className="row-between" style={{ alignItems: "flex-start", gap: 12 }}>
        <div>
          <div className="eyebrow">{t("Meera Foodi Rider app", "মীরা ফুডি রাইডার অ্যাপ")}</div>
          <h3 style={{ margin: "4px 0 6px" }}>
            {t("Meera Foodi Rider", "মীরা ফুডি রাইডার")}{" "}
            <span className="badge badge-green">{t("Approved riders only", "শুধু অনুমোদিত রাইডার")}</span>
          </h3>
          {!compact ? (
            <p className="hint">
              {t(
                "Separate Android app for approved Meera Foodi riders with a blue/violet Rider look. Go online, receive live ride, parcel and food/grocery/shop delivery order requests, accept, see labelled pickup/drop pins with a live road route, open one-tap navigation to the pickup/store or drop in your phone's map app, follow in-app turn-by-turn road instructions, start rides with the customer's 4-digit pickup PIN (orders need no store PIN), deliver orders with the customer's 4-digit delivery PIN and complete the trip — cash only, with trips and earnings in the app.",
                "অনুমোদিত মীরা ফুডি রাইডারদের জন্য আলাদা Android অ্যাপ, নিজস্ব নীল/ভায়োলেট রাইডার রূপসহ। অনলাইনে থেকে কাস্টমার অ্যাপের লাইভ রাইড, পার্সেল ও খাবার/গ্রোসারি/শপ ডেলিভারি অর্ডারের অনুরোধ পান, গ্রহণ করুন, নামলেখা পিকআপ/গন্তব্য পিন ও লাইভ রোড রুট দেখুন, ফোনের ম্যাপ অ্যাপে এক ট্যাপে পিকআপ/দোকান বা গন্তব্যের নেভিগেশন খুলুন, অ্যাপের ভেতরে রাস্তার দিকনির্দেশনা অনুসরণ করুন, রাইডে গ্রাহকের ৪ সংখ্যার পিকআপ পিন দিয়ে শুরু করুন (অর্ডারে দোকানের পিন লাগে না), অর্ডার গ্রাহকের ৪ সংখ্যার ডেলিভারি পিন দিয়ে শেষ করুন ও ট্রিপ সম্পন্ন করুন — শুধু ক্যাশ, ট্রিপ ও আয়ের হিসাব অ্যাপেই।",
              )}
            </p>
          ) : null}
        </div>
      </div>
      <div className="row-wrap mt-2" style={{ gap: 8 }}>
        <span className="badge">{t(`Version ${rel.version}`, `সংস্করণ ${rel.version}`)}</span>
        <span className="badge">Android 7.0+</span>
        {size ? <span className="badge">{size}</span> : null}
        <span className="badge">{t("Cash trips", "ক্যাশ ট্রিপ")}</span>
      </div>
      <div className="row-wrap mt-2">
        <a href={rel.apkUrl} className="btn btn-primary" rel="noreferrer">
          ⬇️ {t("Download Rider APK", "রাইডার APK ডাউনলোড করুন")}
        </a>
        <a href={RIDER_RELEASES_URL} className="btn" target="_blank" rel="noreferrer">
          {t("Rider releases on GitHub", "GitHub-এ রাইডার রিলিজ")}
        </a>
      </div>
      <p className="hint mt-2">
        {t(
          "Log in with the mobile number or email (or Google account) used in your approved rider application. Not approved yet? Use the form on this page — once approved, sign in here and download the app.",
          "আপনার অনুমোদিত রাইডার আবেদনে ব্যবহৃত মোবাইল নম্বর বা ইমেইল (অথবা Google অ্যাকাউন্ট) দিয়ে লগইন করুন। এখনো অনুমোদিত হননি? এই পেজের ফর্মটি ব্যবহার করুন — অনুমোদনের পর এখান থেকে লগইন করে অ্যাপটি ডাউনলোড করুন।",
        )}
      </p>
      <p className="hint mt-1">
        {t(
          "v1.3.0 brings a new Rider-only blue/violet palette with cream (light) and navy (dark) backgrounds, a prominent Navigate button that opens your phone's map app for driving directions to pickup/store or drop, and in-app turn-by-turn road instructions (next-turn card + upcoming steps list in Bangla/English). Pickup and drop pins always show name labels; after Accept the map shows the route even before the first GPS fix and refits when your location arrives. It keeps food/grocery/shop delivery orders (store, items, cash total, delivery PIN), the original looping request ringtone with vibration, nearby-first dispatch and one-tap calling. Limits: cash payment only (no in-app payout yet); GPS is shared while the Rider app is open in the foreground; orders cannot be cancelled after pickup; external navigation needs a map app that accepts Google Maps/geo links; in-app updates download new Rider APKs inside the app.",
          "v1.3.0-এ আছে রাইডারের জন্য নতুন নীল/ভায়োলেট রূপ (লাইটে ক্রিম, ডার্কে নেভি ব্যাকগ্রাউন্ড), পিকআপ/দোকান বা গন্তব্যের দিকে ফোনের ম্যাপ অ্যাপে সরাসরি ড্রাইভিং নেভিগেশনের বড় Navigate বোতাম, আর অ্যাপের ভেতরে বাংলা/ইংরেজিতে রাস্তার দিকনির্দেশনা (পরের মোড়ের কার্ড ও সামনের ধাপের তালিকা)। পিকআপ ও গন্তব্য পিনে সবসময় নাম দেখা যায়; গ্রহণের পর প্রথম GPS ফিক্স আসার আগেও ম্যাপে রুট থাকে এবং লোকেশন এলে ক্যামেরা সবকিছু ফ্রেম করে। আগের মতোই আছে খাবার/গ্রোসারি/শপ ডেলিভারি অর্ডার (দোকান, পণ্য, মোট নগদ, ডেলিভারি পিন), নিজস্ব লুপিং রিকোয়েস্ট রিংটোন ও ভাইব্রেশন, কাছের রাইডারকে আগে ডিসপ্যাচ আর এক ট্যাপে কল। সীমাবদ্ধতা: শুধু ক্যাশ পেমেন্ট (অ্যাপ থেকে পেআউট এখনো নেই); রাইডার অ্যাপ ফোরগ্রাউন্ডে খোলা থাকলে GPS শেয়ার হয়; পণ্য তোলার পর অর্ডার বাতিল করা যায় না; বাইরের নেভিগেশনের জন্য Google Maps/geo লিংক নেয় এমন ম্যাপ অ্যাপ লাগে; অ্যাপের ভেতর থেকেই নতুন রাইডার APK আপডেট ডাউনলোড হয়।",
        )}
      </p>
      {rel.sha256 ? (
        <p className="hint mt-1" style={{ wordBreak: "break-all" }}>
          SHA-256: {rel.sha256}
        </p>
      ) : null}
    </section>
  );
}
