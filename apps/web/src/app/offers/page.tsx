"use client";

import Link from "next/link";
import { Copy } from "lucide-react";
import { COUPONS, useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { offerBanners } from "@/lib/seed";
import { SectionHead } from "@/components/ui";

export default function OffersPage() {
  const { state, notify } = useApp();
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
          subtitle={t("One coupon per order. Discounts apply to food, grocery and shopping orders.", "প্রতি অর্ডারে একটি কুপন। ছাড় খাবার, গ্রোসারি ও কেনাকাটার অর্ডারে প্রযোজ্য।")}
        />
        <div className="grid grid-3">
          {COUPONS.map((c) => (
            <div key={c.code} className="card" style={{ borderStyle: "dashed", borderWidth: 1.5 }}>
              <div className="row-between">
                <span className="badge badge-amber" style={{ fontSize: 15, padding: "6px 14px", letterSpacing: "0.06em" }}>{c.code}</span>
                <button type="button" className="btn btn-sm" onClick={() => copy(c.code)}><Copy size={14} /> {t("Copy", "কপি")}</button>
              </div>
              <p className="mt-2 small">{pick(locale, c.descEn, c.descBn)}</p>
              <p className="hint mt-1">{t("Apply in cart", "কার্টে প্রয়োগ করুন")}: {c.code}</p>
            </div>
          ))}
        </div>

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
