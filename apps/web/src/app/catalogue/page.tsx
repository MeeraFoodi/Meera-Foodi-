"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw, Search, Store, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import * as PA from "@/lib/partner";

type Locale = "bn" | "en";

const CAT_EMOJI: Record<string, string> = {
  food: "🍽️",
  grocery: "🛒",
  toy: "🧸",
  gadget: "📱",
  fashion: "👗",
  pharmacy: "💊",
  home: "🏠",
  other: "🛍️",
};

export default function CataloguePage() {
  const { state, addToCart, syncCatalog, notify } = useApp();
  const locale: Locale = state.locale === "bn" ? "bn" : "en";
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("");
  const [products, setProducts] = useState<PA.PartnerProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [cats, setCats] = useState<PA.FeeCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const reqSeq = useRef(0);

  /* debounce the search box */
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(query.trim()), 350);
    return () => window.clearTimeout(id);
  }, [query]);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    setLoading(true);
    setErr("");
    const r = await PA.fetchCatalog({ q: debounced || undefined, category: category || undefined, limit: 120 });
    if (seq !== reqSeq.current) return;
    setLoading(false);
    if (r.ok && r.data) {
      setProducts(Array.isArray(r.data.products) ? r.data.products : []);
      setTotal(Number(r.data.total) || 0);
      if (Array.isArray(r.data.categories) && r.data.categories.length) setCats(r.data.categories);
    } else {
      setErr(r.error || "network");
    }
  }, [debounced, category]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  useEffect(() => {
    void syncCatalog();
  }, [syncCatalog]);

  const addProduct = async (p: PA.PartnerProduct) => {
    if (p.stock === 0) return;
    if (!state.products.some((x) => x.id === p.id)) await syncCatalog();
    addToCart(p.id, 1);
    notify(t(`${p.name} added to cart`, `${p.nameBn || p.name} কার্টে যোগ হয়েছে`));
  };

  /* categories fall back to the default fee schedule if the first response failed */
  const catList = useMemo(() => (cats.length ? cats : PA.FALLBACK_FEES.merchant.categories), [cats]);
  const catLabel = (id: string) => {
    const c = catList.find((x) => x.id === id);
    return c ? pick(locale, c.nameEn, c.nameBn) : id;
  };
  const filtered = !!(debounced || category);

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Shop catalogue", "শপ ক্যাটালগ")}</div>
            <h1>{t("Products from approved Meera Foodi shops", "Meera Foodi অনুমোদিত দোকানের পণ্য")}</h1>
            <p>
              {t(
                "Browse products added by approved merchant partners — food, grocery, toys, gadgets, fashion, pharmacy and more. Each product is checked by our team before it appears here.",
                "অনুমোদিত দোকানদার পার্টনারদের যোগ করা পণ্য দেখুন — খাবার, মুদি, খেলনা, গ্যাজেট, ফ্যাশন, ফার্মেসি ও আরও অনেক কিছু। প্রতিটি পণ্য আমাদের টিম যাচাই করার পরেই এখানে দেখা যায়।",
              )}
            </p>
          </div>
          <div className="row-wrap">
            <Link href="/merchant/" className="btn btn-sm btn-primary">
              <Store size={15} aria-hidden /> {t("Sell on Meera Foodi", "Meera Foodi-তে বিক্রি করুন")}
            </Link>
          </div>
        </div>

        <div className="card cat-toolbar">
          <div className="cat-search">
            <Search size={18} aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search products, shops or categories…", "পণ্য, দোকান বা ক্যাটাগরি খুঁজুন…")}
              aria-label={t("Search products", "পণ্য খুঁজুন")}
            />
            {query ? (
              <button type="button" className="cat-clear" onClick={() => setQuery("")} aria-label={t("Clear search", "সার্চ মুছুন")}>
                <X size={16} aria-hidden />
              </button>
            ) : null}
          </div>
          <div className="chips mt-2">
            <button type="button" className={`chip${category === "" ? " active" : ""}`} aria-pressed={category === ""} onClick={() => setCategory("")}>
              {t("All", "সব")}
            </button>
            {catList.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip${category === c.id ? " active" : ""}`}
                aria-pressed={category === c.id}
                onClick={() => setCategory(category === c.id ? "" : c.id)}
              >
                {CAT_EMOJI[c.id] || "🛍️"} {pick(locale, c.nameEn, c.nameBn)}
              </button>
            ))}
          </div>
        </div>

        <div className="row-between mt-2" style={{ flexWrap: "wrap" }}>
          <span className="muted small">
            {loading
              ? t("Loading products…", "পণ্য আনা হচ্ছে…")
              : t(`Showing ${products.length} of ${total} approved products`, `অনুমোদিত ${total}টি পণ্যের মধ্যে ${products.length}টি দেখানো হচ্ছে`)}
            {category ? ` · ${catLabel(category)}` : ""}
            {debounced ? ` · “${debounced}”` : ""}
          </span>
          {filtered ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setQuery("");
                setDebounced("");
                setCategory("");
              }}
            >
              {t("Clear filters", "ফিল্টার মুছুন")}
            </button>
          ) : null}
        </div>

        {err ? (
          <div className="card mt-2">
            <div className="alert alert-danger">
              <AlertTriangle size={16} aria-hidden />
              <span>{PA.partnerErrText(err, locale)}</span>
            </div>
            <button type="button" className="btn btn-sm mt-2" onClick={() => setReloadKey((k) => k + 1)}>
              <RefreshCw size={15} aria-hidden /> {t("Try again", "আবার চেষ্টা করুন")}
            </button>
          </div>
        ) : null}

        {!err && !loading && products.length === 0 ? (
          <div className="card mt-2">
            <div className="empty" style={{ padding: "28px 12px" }}>
              <div className="em" aria-hidden>
                {filtered ? "🔍" : "🛍️"}
              </div>
              <h3>
                {filtered
                  ? t("No products match your search", "আপনার খোঁজার সঙ্গে মেলে এমন পণ্য নেই")
                  : t("No approved products yet", "এখনো কোনো অনুমোদিত পণ্য নেই")}
              </h3>
              <p className="muted small mt-1">
                {filtered
                  ? t("Try a different word or category.", "অন্য শব্দ বা ক্যাটাগরি দিয়ে খুঁজুন।")
                  : t("Merchant partners can add products from the merchant portal; they appear here after admin approval.", "দোকানদার পার্টনাররা মার্চেন্ট পোর্টাল থেকে পণ্য যোগ করতে পারেন; অ্যাডমিন অনুমোদনের পর সেগুলো এখানে দেখা যায়।")}
              </p>
              {!filtered ? (
                <div className="mt-2">
                  <Link href="/merchant/" className="btn btn-primary">
                    <Store size={16} aria-hidden /> {t("Open merchant portal", "মার্চেন্ট পোর্টাল খুলুন")}
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {products.length ? (
          <div className="cat-grid mt-2" aria-busy={loading}>
            {products.map((p) => {
              const storeId = p.storeId || p.merchantId;
              return (
                <article className="card cat-card" key={p.id}>
                  <Link href={`/store/?id=${encodeURIComponent(storeId)}`} className="cat-img" aria-label={p.shopName}>
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.imageUrl} alt={p.name} loading="lazy" />
                    ) : (
                      <span aria-hidden>{p.emoji || CAT_EMOJI[p.category] || "🛍️"}</span>
                    )}
                  </Link>
                  <div className="cat-body">
                    <div className="cat-cat">
                      {CAT_EMOJI[p.category] || "🛍️"} {catLabel(p.category)}
                    </div>
                    <Link href={`/store/?id=${encodeURIComponent(storeId)}`} className="cat-name-link">
                      <h3 className="cat-name">{p.name}</h3>
                    </Link>
                    {p.nameBn && p.nameBn !== p.name ? <div className="small muted">{p.nameBn}</div> : null}
                    <div className="cat-shop">
                      <Store size={13} aria-hidden /> {p.shopName}
                    </div>
                    {p.description ? <p className="cat-desc">{p.description}</p> : null}
                    <div className="cat-foot">
                      <span className="cat-price">{PA.partnerMoney(p.price, locale)}</span>
                      {p.unit ? <span className="hint">/ {p.unit}</span> : null}
                      {p.stock === 0 ? <span className="badge badge-red">{t("Out of stock", "স্টক নেই")}</span> : null}
                    </div>
                    <div className="row-wrap" style={{ marginTop: 10, gap: 8 }}>
                      <button type="button" className="btn btn-sm btn-primary" disabled={p.stock === 0} onClick={() => void addProduct(p)}>
                        {t("Add to cart", "কার্টে যোগ করুন")}
                      </button>
                      <Link href={`/store/?id=${encodeURIComponent(storeId)}`} className="btn btn-sm">
                        {t("View shop", "দোকান দেখুন")}
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        <p className="hint mt-3" style={{ lineHeight: 1.65 }}>
          {t(
            "Catalogue listings and orders go live through the Meera Foodi partner API. Add approved products to your cart and pay cash on delivery — online payment is coming soon.",
            "ক্যাটালগের পণ্য ও অর্ডার Meera Foodi পার্টনার API দিয়ে সরাসরি চলে। অনুমোদিত পণ্য কার্টে যোগ করুন এবং ক্যাশ অন ডেলিভারিতে মূল্য দিন — অনলাইন পেমেন্ট শীঘ্রই আসছে।",
          )}
        </p>
      </div>
    </div>
  );
}
