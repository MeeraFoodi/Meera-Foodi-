"use client";

import Link from "next/link";
import { Copy } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { offerBanners } from "@/lib/seed";
import { SectionHead } from "@/components/ui";

export default function OffersPage() {
  const { state, notify, coupons } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      notify(t(`Coupon ${code} copied`, `কুপন ${code} কপি হয়েছে`));
    } catch {
      notify(t(`Coupon code: ${code}`, `কুপন কোড: ${code}`), "info");
    }
  };

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Save more", "আরও সাশ্রয়")}</div>
            <h1>{t("Offers & coupons", "অফার ও কুপন")}</h1>
            <p>{t("Copy a coupon code and apply it in your cart before checkout.", "কুপন কোড কপি করে চেকআউটের আগে কার্টে বসান।")}</p>
          </div>
        </div>

        <div className="offer-rail" style={{ marginBottom: 28 }}>
          {offerBanners.map((o) => (
            <div key={o.id} className="offer-card" style={{ background: o.gradient }}>
              <span className="em" aria-hidden>{o.emoji}</span>
              <b>{t(o.titleEn, o.titleBn)}</b>
              <span>{t(o.subtitleEn, o.subtitleBn)}</span>
            </div>
          ))}
        </div>

        <SectionHead
          title={t("Active coupon codes", "চালু কুপন কোড")}
          subtitle={t("One coupon per order. Discounts apply to shop orders (food, grocery, pharmacy, toys and more).", "প্রতি অর্ডারে একটি কুপন। ছাড় দোকানের অর্ডারে প্রযোজ্য (খাবার, গ্রোসারি, ফার্মেসি, খেলনা ও আরও অনেক কিছু)।")}
        />
        {coupons.length ? (
          <div className="grid grid-3">
            {coupons.map((c) => (
              <div key={c.code} className="card" style={{ borderStyle: "dashed", borderWidth: 1.5, borderColor: c.c1 }}>
                <div className="row-between">
                  <span className="badge badge-amber" style={{ fontSize: 15, padding: "6px 14px", letterSpacing: "0.06em", background: `linear-gradient(135deg, ${c.c1}, ${c.c2})`, color: "#fff" }}>{c.emoji} {c.code}</span>
                  <button type="button" className="btn btn-sm" onClick={() => copy(c.code)}><Copy size={14} /> {t("Copy", "কপি")}</button>
                </div>
                <p className="mt-2 small"><b>{pick(locale, c.titleEn, c.titleBn)}</b></p>
                <p className="mt-1 small">{pick(locale, c.descEn, c.descBn)}</p>
                <p className="hint mt-1">{t("Apply in cart", "কার্টে প্রয়োগ করুন")}: {c.code}{c.min ? t(` · min order ৳${c.min}`, ` · ন্যূনতম অর্ডার ৳${c.min}`) : ""}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="card">
            <p className="hint" style={{ marginTop: 0 }}>{t("No coupon codes are active right now — check back soon for new offers.", "এখন কোনো কুপন চালু নেই — নতুন অফারের জন্য একটু পরে আবার দেখুন।")}</p>
          </div>
        )}

        <div className="card mt-4 row-between" style={{ flexWrap: "wrap" }}>
          <div>
            <b>{t("Ready to use your coupon?", "কুপন ব্যবহার করতে প্রস্তুত?")}</b>
            <p className="small muted">{t("Add items to the cart, then tap Apply on the coupon you want.", "কার্টে পণ্য যোগ করে পছন্দের কুপনে Apply চাপুন।")}</p>
          </div>
          <Link href="/stores/" className="btn btn-primary">{t("Browse shops", "দোকান দেখুন")}</Link>
        </div>
      </div>
    </div>
  );
}
