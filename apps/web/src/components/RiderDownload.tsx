"use client";

import { useEffect, useState } from "react";
import { pick } from "@/lib/hooks";
import { apiBase } from "@/lib/livemap";
import type { Locale } from "@/lib/types";

export const RIDER_VERSION = "1.2.0";
export const RIDER_APK_NAME = `MeeraFoodiRider-v${RIDER_VERSION}.apk`;
export const RIDER_APK_URL = `https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/rider-v${RIDER_VERSION}/${RIDER_APK_NAME}`;
export const RIDER_RELEASES_URL = "https://github.com/MeeraFoodi/Meera-Foodi-/releases";

interface RiderRelease {
  version: string;
  apkUrl: string;
  size: number;
  sha256: string;
}

const FALLBACK: RiderRelease = { version: RIDER_VERSION, apkUrl: RIDER_APK_URL, size: 55810573, sha256: "ef56aa0e25c00530fd6e651c511c34ff6c06953cc172a509b8c55a3c69751853" };

function sizeLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Download card for the Meera Foodi Rider Android app. Reads the latest
 * published rider APK from the Worker (`/v1/app/latest/rider`) and falls back
 * to the v1.2.0 GitHub release link when the request fails. */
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
                "Separate Android app for approved Meera Foodi riders. Go online, receive live ride, parcel and food/grocery/shop delivery order requests from the customer app, accept, navigate, start rides with the customer's 4-digit pickup PIN (orders need no store PIN), deliver orders with the customer's 4-digit delivery PIN and complete the trip — cash only, with trips and earnings in the app.",
                "অনুমোদিত মীরা ফুডি রাইডারদের জন্য আলাদা Android অ্যাপ। অনলাইনে থেকে কাস্টমার অ্যাপের লাইভ রাইড, পার্সেল ও খাবার/গ্রোসারি/শপ ডেলিভারি অর্ডারের অনুরোধ পান, গ্রহণ করুন, নেভিগেট করুন, রাইডে গ্রাহকের ৪ সংখ্যার পিকআপ পিন দিয়ে শুরু করুন (অর্ডারে দোকানের পিন লাগে না), অর্ডার গ্রাহকের ৪ সংখ্যার ডেলিভারি পিন দিয়ে শেষ করুন ও ট্রিপ সম্পন্ন করুন — শুধু ক্যাশ, ট্রিপ ও আয়ের হিসাব অ্যাপেই।",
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
          "v1.2.0 adds food/grocery/shop delivery orders: offers show the store, item list, cash total to collect and your delivery earning; accept → arrive at store → pick up items (no OTP) → deliver with the customer's 4-digit delivery PIN. It keeps the original looping request ringtone with vibration, live road route with distance/ETA, nearby-first dispatch and one-tap calling. Limits: cash payment only (no in-app payout yet); GPS is shared while the Rider app is open in the foreground; orders cannot be cancelled after pickup; in-app updates download new Rider APKs inside the app.",
          "v1.2.0-এ যোগ হয়েছে খাবার/গ্রোসারি/শপ ডেলিভারি অর্ডার: অনুরোধে দোকান, পণ্যের তালিকা, গ্রাহকের কাছ থেকে নেওয়ার মোট নগদ ও আপনার ডেলিভারি আয় দেখা যায়; গ্রহণ → দোকানে পৌঁছেছেন → পণ্য সংগ্রহ (পিন লাগে না) → গ্রাহকের ৪ সংখ্যার ডেলিভারি পিন দিয়ে ডেলিভারি সম্পন্ন। আগের মতোই আছে নিজস্ব লুপিং রিকোয়েস্ট রিংটোন ও ভাইব্রেশন, লাইভ রোড রুট ও দূরত্ব/ইটিএ, কাছের রাইডারকে আগে ডিসপ্যাচ আর এক ট্যাপে কল। সীমাবদ্ধতা: শুধু ক্যাশ পেমেন্ট (অ্যাপ থেকে পেআউট এখনো নেই); রাইডার অ্যাপ ফোরগ্রাউন্ডে খোলা থাকলে GPS শেয়ার হয়; পণ্য তোলার পর অর্ডার বাতিল করা যায় না; অ্যাপের ভেতর থেকেই নতুন রাইডার APK আপডেট ডাউনলোড হয়।",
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
