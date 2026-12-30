"use client";

import { useEffect, useState } from "react";
import { pick } from "@/lib/hooks";
import { apiBase } from "@/lib/livemap";
import type { Locale } from "@/lib/types";

export const MERCHANT_VERSION = "2.0.1";
export const MERCHANT_APK_NAME = `MeeraFoodiMerchant-v${MERCHANT_VERSION}.apk`;
export const MERCHANT_APK_URL = `https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/merchant-v${MERCHANT_VERSION}/${MERCHANT_APK_NAME}`;
export const MERCHANT_RELEASES_URL = "https://github.com/MeeraFoodi/Meera-Foodi-/releases";

interface MerchantRelease {
  version: string;
  apkUrl: string;
  size: number;
  sha256: string;
}

const FALLBACK: MerchantRelease = { version: MERCHANT_VERSION, apkUrl: MERCHANT_APK_URL, size: 58876457, sha256: "68c17453c16a82bd482ba0693520fddced3f381499a5e8daf60c4f9117e0ed92" };

function sizeLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Light download card for the Meera Foodi Merchant Android app. Reads the
 * latest published merchant APK from the Worker (`/v1/app/latest/merchant`)
 * and falls back to the v2.0.1 GitHub release link when the request fails. */
export function MerchantDownload({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [rel, setRel] = useState<MerchantRelease>(FALLBACK);

  useEffect(() => {
    let alive = true;
    fetch(`${apiBase()}/v1/app/latest/merchant`, { headers: { Accept: "application/json" } })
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
    <section className={`card card-pad pp-mdl${compact ? " pp-mdl-compact" : ""}`} id="merchant-app">
      <div className="pp-mdl-head">
        <div className="pp-mdl-ic" aria-hidden>
          <span>M</span>
        </div>
        <div className="grow">
          <div className="eyebrow">{t("Meera Foodi Merchant app", "মীরা ফুডি মার্চেন্ট অ্যাপ")}</div>
          <h3>
            {t("Meera Foodi Merchant", "মীরা ফুডি মার্চেন্ট")}{" "}
            <span className="badge badge-amber">{t("Android app", "Android অ্যাপ")}</span>
          </h3>
          <p className="hint">
            {t(
              "Manage your shop, orders, products and earnings from the Merchant Android app — the same phone OTP or Google sign-in as the Meera Foodi app, and it updates itself when a new version is released.",
              "মার্চেন্ট Android অ্যাপ থেকে দোকান, অর্ডার, পণ্য ও আয় সামলান — Meera Foodi অ্যাপের মতোই ফোন OTP বা Google দিয়ে সাইন-ইন, আর নতুন সংস্করণ এলে অ্যাপ নিজেই আপডেট চেক করে।",
            )}
          </p>
        </div>
      </div>
      <div className="row-wrap mt-2" style={{ gap: 8 }}>
        <span className="badge">{t(`Version ${rel.version}`, `সংস্করণ ${rel.version}`)}</span>
        <span className="badge">Android 7.0+</span>
        {size ? <span className="badge">{size}</span> : null}
        <span className="badge">{t("Auto update check", "স্বয়ংক্রিয় আপডেট চেক")}</span>
      </div>
      <div className="row-wrap mt-2">
        <a href={rel.apkUrl} className="btn btn-primary" rel="noreferrer">
          ⬇️ {t("Download Merchant APK", "মার্চেন্ট APK ডাউনলোড করুন")}
        </a>
        {!compact ? (
          <a href={MERCHANT_RELEASES_URL} className="btn" target="_blank" rel="noreferrer">
            {t("Releases on GitHub", "GitHub-এ রিলিজ")}
          </a>
        ) : null}
      </div>
      {!compact ? (
        <>
          <p className="hint mt-2">
            {t(
              "Sign in with the phone number or Google account (Gmail) used in your merchant application. After installation, allow your browser or file manager to install unknown apps if Android asks; later versions download inside the app and install through Android's update prompt.",
              "আপনার মার্চেন্ট আবেদনে ব্যবহৃত ফোন নম্বর অথবা Google অ্যাকাউন্ট (Gmail) দিয়ে সাইন-ইন করুন। ইনস্টলের সময় Android জিজ্ঞেস করলে ব্রাউজার বা ফাইল ম্যানেজারকে অজানা অ্যাপ ইনস্টল করার অনুমতি দিন; পরের সংস্করণগুলো অ্যাপের ভেতরেই ডাউনলোড হয়ে Android-এর আপডেট প্রম্পটে ইনস্টল হয়।",
            )}
          </p>
          {rel.sha256 ? (
            <p className="hint mt-1" style={{ wordBreak: "break-all" }}>
              SHA-256: {rel.sha256}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
