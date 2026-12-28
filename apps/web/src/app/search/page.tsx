"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick, useQueryParam } from "@/lib/hooks";
import { ProductCard, StoreCard } from "@/components/cards";
import { EmptyState, SectionHead } from "@/components/ui";

const suggestions = [
  { bn: "কাচ্চি", en: "Kacchi" },
  { bn: "বিরিয়ানি", en: "Biryani" },
  { bn: "বার্গার", en: "Burger" },
  { bn: "চাল", en: "Rice" },
  { bn: "ইয়ারবাডস", en: "Earbuds" },
  { bn: "আম", en: "Mango" },
  { bn: "পাঞ্জাবি", en: "Panjabi" },
  { bn: "ঔষধ", en: "Medicine" },
];

function SearchPageInner() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const qParam = useQueryParam("q");
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");

  useEffect(() => {
    if (qParam) {
      setQuery(qParam);
      setSubmitted(qParam);
    }
  }, [qParam]);

  const term = submitted.trim().toLowerCase();

  const results = useMemo(() => {
    if (!term) return { stores: [], products: [] };
    const enabled = state.settings.enabledServices;
    const match = (...fields: string[]) => fields.some((f) => f.toLowerCase().includes(term));
    const stores = state.stores.filter(
      (s) => enabled[s.service] !== false && s.id !== "pharma-life" && match(s.name, s.nameBn, s.area, s.areaBn, ...s.tags, ...s.tagsBn),
    );
    const storeIds = new Set(state.stores.filter((s) => enabled[s.service] !== false && s.id !== "pharma-life").map((s) => s.id));
    const products = state.products.filter(
      (p) =>
        p.active &&
        storeIds.has(p.storeId) &&
        (match(p.name, p.nameBn, p.category, p.description, p.descriptionBn) ||
          stores.some((s) => s.id === p.storeId)),
    );
    return { stores, products: products.slice(0, 24) };
  }, [term, state.stores, state.products, state.settings.enabledServices]);

  const runSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(query);
    const url = query.trim() ? `/search/?q=${encodeURIComponent(query.trim())}` : "/search/";
    window.history.replaceState(null, "", url);
  };

  const hasResults = results.stores.length > 0 || results.products.length > 0;

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Search", "খুঁজুন")}</div>
            <h1>{t("What are you craving?", "আজ কী খাবেন?")}</h1>
            <p>{t("Search across shops, dishes, groceries and more.", "দোকান, খাবার, গ্রোসারি — সবকিছু এক জায়গায় খুঁজুন।")}</p>
          </div>
        </div>

        <form className="hero-search" onSubmit={runSearch} role="search" style={{ maxWidth: 720, marginBottom: 16 }}>
          <Search size={20} className="muted" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Try “kacchi”, “rice”, “earbuds”…", "লিখুন “কাচ্চি”, “চাল”, “ইয়ারবাডস”…")}
            aria-label={t("Search", "খুঁজুন")}
            autoFocus
          />
          {query ? (
            <button type="button" className="icon-btn" style={{ border: 0, background: "transparent", width: 36, height: 36 }} aria-label={t("Clear search", "মুছুন")} onClick={() => { setQuery(""); setSubmitted(""); window.history.replaceState(null, "", "/search/"); }}>
              <X size={17} />
            </button>
          ) : null}
          <button type="submit" className="btn btn-primary">{t("Search", "খুঁজুন")}</button>
        </form>

        <div className="chips" style={{ marginBottom: 26 }}>
          {suggestions.map((s) => (
            <button key={s.en} type="button" className="chip" onClick={() => { const v = pick(locale, s.en, s.bn); setQuery(v); setSubmitted(v); window.history.replaceState(null, "", `/search/?q=${encodeURIComponent(v)}`); }}>
              {pick(locale, s.en, s.bn)}
            </button>
          ))}
        </div>

        {!submitted.trim() ? (
          <div className="card">
            <EmptyState
              emoji="🔍"
              title={t("Start typing to explore", "খুঁজতে শুরু করুন")}
              text={t("Popular searches: kacchi, biryani, burger, rice, earbuds, mango.", "জনপ্রিয় খোঁজ: কাচ্চি, বিরিয়ানি, বার্গার, চাল, ইয়ারবাডস, আম।")}
            />
          </div>
        ) : !hasResults ? (
          <div className="card">
            <EmptyState
              emoji="🍽️"
              title={t(`No results for “${submitted}”`, `“${submitted}” খুঁজে কিছু পাওয়া যায়নি`)}
              text={t("Check the spelling or try a shorter word.", "বানান দেখুন বা ছোট শব্দ দিয়ে আবার চেষ্টা করুন।")}
              action={<Link href="/stores/" className="btn btn-primary">{t("Browse all shops", "সব দোকান দেখুন")}</Link>}
            />
          </div>
        ) : (
          <div className="stack-lg">
            {results.stores.length > 0 ? (
              <section>
                <SectionHead title={t(`Shops (${results.stores.length})`, `দোকান (${results.stores.length})`)} />
                <div className="store-grid">
                  {results.stores.map((store) => <StoreCard key={store.id} store={store} />)}
                </div>
              </section>
            ) : null}
            {results.products.length > 0 ? (
              <section>
                <SectionHead title={t(`Items (${results.products.length})`, `পণ্য (${results.products.length})`)} />
                <div className="product-grid">
                  {results.products.map((product) => {
                    const store = state.stores.find((s) => s.id === product.storeId);
                    return store ? <ProductCard key={product.id} product={product} store={store} disabled={!store.open} /> : null;
                  })}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="page"><div className="container"><div className="card"><p className="muted">Loading… · লোড হচ্ছে…</p></div></div></div>}>
      <SearchPageInner />
    </Suspense>
  );
}
