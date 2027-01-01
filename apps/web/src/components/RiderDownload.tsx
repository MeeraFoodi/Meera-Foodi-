"use client";

import { useEffect, useState } from "react";
import { pick } from "@/lib/hooks";
import { apiBase } from "@/lib/livemap";
import type { Locale } from "@/lib/types";

export const RIDER_VERSION = "1.8.3";
export const RIDER_APK_NAME = `MeeraFoodiRider-v${RIDER_VERSION}.apk`;
export const RIDER_APK_URL = `https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/rider-v${RIDER_VERSION}/${RIDER_APK_NAME}`;
export const RIDER_RELEASES_URL = "https://github.com/MeeraFoodi/Meera-Foodi-/releases";

interface RiderRelease {
  version: string;
  apkUrl: string;
  size: number;
  sha256: string;
}

const FALLBACK: RiderRelease = { version: RIDER_VERSION, apkUrl: RIDER_APK_URL, size: 58689430, sha256: "208a3ecfc40ac4a9a7e0c60504c89b9bc671685c801acfdac24f0922d79914c2" };

function sizeLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Download card for the MF Rider Android app. Reads the latest
 * published rider APK from the Worker (`/v1/app/latest/rider`) and falls back
 * to the v1.8.3 GitHub release link when the request fails. */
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
          <div className="eyebrow">{t("MF Rider app", "MF Rider অ্যাপ")}</div>
          <h3 style={{ margin: "4px 0 6px" }}>
            {t("MF Rider", "MF Rider")}{" "}
            <span className="badge badge-green">{t("Approved riders only", "শুধু অনুমোদিত রাইডার")}</span>
          </h3>
          {!compact ? (
            <p className="hint">
              {t(
                "Separate Android app for approved Meera Foodi riders with a blue/violet Rider look. Go online, receive live ride, parcel, food/grocery/pharmacy delivery order and Custom Order requests, accept, see labelled pickup/drop pins with a live road route, open one-tap navigation to the pickup/store or drop in your phone's map app, follow in-app turn-by-turn road instructions, start rides with the customer's 4-digit pickup PIN (orders need no store PIN), deliver orders with the customer's 4-digit delivery PIN and complete the trip. For Custom Orders you see the customer's full item list with photos and bill breakdown, buy the items, add an extra charge if the real shop price is higher (the customer's app updates live), then deliver with the PIN — cash only, with trips and earnings in the app.",
                "অনুমোদিত মীরা ফুডি রাইডারদের জন্য আলাদা Android অ্যাপ, নিজস্ব নীল/ভায়োলেট রাইডার রূপসহ। অনলাইনে থেকে কাস্টমার অ্যাপের লাইভ রাইড, পার্সেল, খাবার/গ্রোসারি/ফার্মেসি ডেলিভারি অর্ডার ও কাস্টম অর্ডারের অনুরোধ পান, গ্রহণ করুন, নামলেখা পিকআপ/গন্তব্য পিন ও লাইভ রোড রুট দেখুন, ফোনের ম্যাপ অ্যাপে এক ট্যাপে পিকআপ/দোকান বা গন্তব্যের নেভিগেশন খুলুন, অ্যাপের ভেতরে রাস্তার দিকনির্দেশনা অনুসরণ করুন, রাইডে গ্রাহকের ৪ সংখ্যার পিকআপ পিন দিয়ে শুরু করুন (অর্ডারে দোকানের পিন লাগে না), অর্ডার গ্রাহকের ৪ সংখ্যার ডেলিভারি পিন দিয়ে শেষ করুন ও ট্রিপ সম্পন্ন করুন। কাস্টম অর্ডারে গ্রাহকের পূর্ণ পণ্য তালিকা ছবি ও বিলের হিসাবসহ দেখুন, পণ্য কিনুন, দোকানের আসল দাম বেশি হলে অতিরিক্ত চার্জ যোগ করুন (গ্রাহকের অ্যাপে সঙ্গে সঙ্গে আপডেট হয়), তারপর পিন দিয়ে ডেলিভারি দিন — শুধু ক্যাশ, ট্রিপ ও আয়ের হিসাব অ্যাপেই।",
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
          ⬇️ {t("Download MF Rider APK", "MF Rider APK ডাউনলোড করুন")}
        </a>
        <a href={RIDER_RELEASES_URL} className="btn" target="_blank" rel="noreferrer">
          {t("MF Rider releases on GitHub", "GitHub-এ MF Rider রিলিজ")}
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
          "v1.8.3 renames the app to MF Rider on the Android launcher, in-app title/login/home/profile and notification channels, and keeps v1.8.1's team-supplied new Meera Foodi Rider icon on the launcher, adaptive icon, splash screen and login header (resized only, no new artwork), and v1.8.0's store preparation stage on partner-store orders — not confirmed yet, accepted, preparing, or packed and ready for pickup — in the active trip panel until you pick the items up. If the store rejects an order with a reason, the order is cancelled, cleared from your active trip and you get a notification. Everything from v1.7.0 stays: Custom Orders with the customer's full item list, photo thumbnails, details, quantity × unit price and the bill breakdown (estimated items + service charge ৳20 + delivery charge ৳60 + extra charge = total to collect), no fixed shop point (reach the shopping area, mark the items bought, navigate to the customer's address and finish with the 4-digit delivery PIN), and adding or editing an extra charge when the shop price is higher (the Worker updates the total and pushes the customer's app live; giving up resets it). Everything from v1.6.0 stays: automatic first-launch notification prompt, complete Permissions sheet, updater resume re-check, sequential foreground→background location flow, live background GPS through an Android foreground service with a silent low-priority notification while online or on a trip, background push notifications for new offers, the Rider blue/violet/cream/navy palette, one-tap Navigate to pickup/store or drop, in-app turn-by-turn instructions, labelled pins with live route/ETA, food/grocery/pharmacy delivery orders, nearby-first dispatch and one-tap calling. Limits: cash payment only (payout requests from the rider portal are reviewed manually by the team); push only reaches riders whose online state is fresh; orders cannot be cancelled after pickup; external navigation needs a map app that accepts Google Maps/geo links; in-app updates download new Rider APKs inside the app.",
          "v1.8.3-এ অ্যাপের নাম MF Rider হয়েছে — Android লঞ্চার, অ্যাপের ভেতরের টাইটেল/লগইন/হোম/প্রোফাইল ও নোটিফিকেশন চ্যানেলে; সঙ্গে v1.8.1-এর টিমের দেওয়া নতুন মীরা ফুডি রাইডার আইকন লঞ্চার, অ্যাডাপ্টিভ আইকন, স্প্ল্যাশ স্ক্রিন ও লগইন হেডারে বসেছে (শুধু রিসাইজ, নতুন আর্ট তৈরি হয়নি), আর v1.8.0-এর পার্টনার দোকানের অর্ডারে দোকানের লাইভ প্রস্তুতির ধাপ আগের মতোই আছে — দোকান এখনো নিশ্চিত করেনি, গ্রহণ করেছে, তৈরি করছে, অথবা প্যাক করে পিকআপের জন্য প্রস্তুত — পণ্য তোলার আগ পর্যন্ত চলমান ট্রিপ প্যানেলে থাকে। দোকান কারণসহ অর্ডার প্রত্যাখ্যান করলে অর্ডারটি বাতিল হয়ে আপনার চলমান ট্রিপ থেকে সরে যায় ও নোটিফিকেশন আসে। v1.7.0-এর সবই আছে: কাস্টম অর্ডারে গ্রাহকের পূর্ণ পণ্য তালিকা, ছবির থাম্বনেইল, বিবরণ, পরিমাণ × প্রতিটির দাম ও বিলের হিসাব (পণ্যের আনুমানিক দাম + সার্ভিস চার্জ ৳২০ + ডেলিভারি চার্জ ৳৬০ + অতিরিক্ত চার্জ = মোট নগদ), নির্দিষ্ট দোকানের পয়েন্ট নেই (কেনাকাটার জায়গায় পৌঁছান, পণ্য কেনা হয়েছে জানান, গ্রাহকের ঠিকানার পথে যান আর ৪ সংখ্যার ডেলিভারি পিন দিয়ে শেষ করুন), এবং দোকানের দাম বেশি হলে অতিরিক্ত চার্জ যোগ বা পরিবর্তন (Worker মোট আপডেট করে গ্রাহকের অ্যাপে সঙ্গে সঙ্গে পাঠায়, অর্ডার ছেড়ে দিলে বাদ যায়)। v1.6.0-এর সবই আছে: প্রথমবার খুললেই একবার নোটিফিকেশন প্রম্পট, পূর্ণ Permissions শিট, আপডেটারে ফিরে এলে আবার যাচাই, ধাপে ধাপে ফোরগ্রাউন্ড→ব্যাকগ্রাউন্ড লোকেশন প্রবাহ, অনলাইনে বা ট্রিপে থাকাকালীন Android ফোরগ্রাউন্ড সার্ভিস ও নীরব লো-প্রায়োরিটি নোটিফিকেশনসহ ব্যাকগ্রাউন্ডে লাইভ GPS, নতুন অনুরোধের ব্যাকগ্রাউন্ড পুশ, রাইডারের নীল/ভায়োলেট/ক্রিম/নেভি রূপ, পিকআপ/দোকান বা গন্তব্যে এক ট্যাপে Navigate, অ্যাপের ভেতরে রাস্তার দিকনির্দেশনা, নামলেখা পিন ও লাইভ রুট/ইটিএ, খাবার/গ্রোসারি/ফার্মেসি ডেলিভারি অর্ডার, কাছের রাইডারকে আগে ডিসপ্যাচ আর এক ট্যাপে কল। সীমাবদ্ধতা: শুধু ক্যাশ পেমেন্ট (রাইডার পোর্টাল থেকে পেআউটের অনুরোধ টিম নিজে যাচাই করে); পুশ শুধু অনলাইন অবস্থা তাজা থাকা রাইডারদের কাছে যায়; পণ্য তোলার পর অর্ডার বাতিল করা যায় না; বাইরের নেভিগেশনের জন্য Google Maps/geo লিংক নেয় এমন ম্যাপ অ্যাপ লাগে; অ্যাপের ভেতর থেকেই নতুন রাইডার APK আপডেট ডাউনলোড হয়।",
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
