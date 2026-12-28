"use client";

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useApp } from "@/lib/store";
import { useQueryParam, pick } from "@/lib/hooks";
import { serviceCatalog } from "@/lib/seed";
import { StoreCard } from "@/components/cards";
import { EmptyState } from "@/components/ui";
import type { ServiceKey } from "@/lib/types";

function StoresPageInner() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const serviceParam = (useQueryParam("service") || "all") as ServiceKey | "all";
  const [sort, setSort] = useState("recommended");

  const enabled = (key: ServiceKey) => state.settings.enabledServices[key] !== false;
  const activeService = serviceParam !== "all" && enabled(serviceParam) ? serviceParam : "all";
  const meta = serviceCatalog.find((s) => s.key === activeService);

  const stores = useMemo(() => {
    let list = state.stores.filter((s) => enabled(s.service) && s.id !== "pharma-life");
    if (activeService !== "all") list = list.filter((s) => s.service === activeService);
    if (sort === "rating") list = [...list].sort((a, b) => b.rating - a.rating);
    if (sort === "fast") list = [...list].sort((a, b) => a.deliveryMinutes[0] - b.deliveryMinutes[0]);
    if (sort === "fee") list = [...list].sort((a, b) => a.deliveryFee - b.deliveryFee);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stores, state.settings.enabledServices, activeService, sort]);

  return (
    <div className="page">
      <div className="container">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {t("Back to home", "হোমে ফিরুন")}</Link>
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Browse", "ব্রাউজ করুন")}</div>
            <h1>{activeService === "all" ? t("All shops & services", "সব দোকান ও সেবা") : pick(locale, meta?.en ?? "Shops", meta?.bn ?? "দোকান")}</h1>
            <p>
              {activeService === "all"
                ? t("Everything available on Meera Foodi right now.", "মীরা ফুডিতে এখন যা যা পাওয়া যাচ্ছে।")
                : pick(locale, meta?.descEn ?? "", meta?.descBn ?? "")}
            </p>
          </div>
          <div className="field" style={{ minWidth: 190 }}>
            <label htmlFor="sort" className="sr-only">{t("Sort by", "সাজান")}</label>
            <select id="sort" className="select" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recommended">{t("Recommended", "প্রস্তাবিত")}</option>
              <option value="rating">{t("Top rated", "সেরা রেটিং")}</option>
              <option value="fast">{t("Fastest delivery", "দ্রুততম ডেলিভারি")}</option>
              <option value="fee">{t("Lowest delivery fee", "কম ডেলিভারি ফি")}</option>
            </select>
          </div>
        </div>

        <div className="chips" style={{ marginBottom: 22 }}>
          <Link href="/stores/" className={`chip ${activeService === "all" ? "active" : ""}`}>{t("All", "সব")}</Link>
          {serviceCatalog
            .filter((s) => enabled(s.key) && ["food", "grocery", "shop", "pharmacy"].includes(s.key))
            .map((s) => (
              <Link key={s.key} href={`/stores/?service=${s.key}`} className={`chip ${activeService === s.key ? "active" : ""}`}>
                <span aria-hidden>{s.emoji}</span> {pick(locale, s.en, s.bn)}
              </Link>
            ))}
        </div>

        {stores.length ? (
          <div className="store-grid">
            {stores.map((store) => <StoreCard key={store.id} store={store} />)}
          </div>
        ) : (
          <div className="card">
            <EmptyState
              emoji="🏪"
              title={t("No shops in this category yet", "এই ক্যাটাগরিতে এখনো কোনো দোকান নেই")}
              text={t("Try another service or ask admin to enable it.", "অন্য সেবা দেখুন অথবা অ্যাডমিন এই সেবা চালু করলে এখানে দেখা যাবে।")}
              action={<Link href="/stores/" className="btn btn-primary">{t("See all shops", "সব দোকান দেখুন")}</Link>}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default function StoresPage() {
  return (
    <Suspense fallback={<div className="page"><div className="container"><div className="card"><p className="muted">Loading… · লোড হচ্ছে…</p></div></div></div>}>
      <StoresPageInner />
    </Suspense>
  );
}
