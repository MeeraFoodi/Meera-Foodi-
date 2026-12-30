"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo } from "react";
import { ArrowLeft, Bike, Clock, MapPin, Percent, ShieldCheck, ShoppingBag } from "lucide-react";
import { useApp } from "@/lib/store";
import { useQueryParam, pick } from "@/lib/hooks";
import { formatTaka } from "@/lib/format";
import { CartBar, ProductCard } from "@/components/cards";
import { storeImage } from "@/lib/media";
import { EmptyState, Rating } from "@/components/ui";

function StorePageInner() {
  const { state, hydrated, catalogReady, syncCatalog, totalsFor, setCartQty, clearCart, notify } = useApp();
  const id = useQueryParam("id");
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const store = state.stores.find((s) => s.id === id);
  useEffect(() => {
    if (hydrated && id && !store && !catalogReady) void syncCatalog();
  }, [hydrated, id, store, catalogReady, syncCatalog]);
  const products = useMemo(
    () => state.products.filter((p) => p.storeId === id && p.active),
    [state.products, id],
  );
  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const p of products) if (!seen.includes(p.category)) seen.push(p.category);
    return seen;
  }, [products]);

  if (!id) {
    return (
      <div className="page">
        <div className="container">
          <div className="card"><EmptyState emoji="🔎" title={t("Choose a shop first", "আগে একটি দোকান বেছে নিন")} action={<Link href="/stores/" className="btn btn-primary">{t("Browse shops", "দোকান দেখুন")}</Link>} /></div>
        </div>
      </div>
    );
  }

  if (!store && !catalogReady) {
    return (
      <div className="page">
        <div className="container">
          <div className="card"><p className="muted">{t("Loading shop…", "দোকান লোড হচ্ছে…")}</p></div>
        </div>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="page">
        <div className="container">
          <div className="card">
            <EmptyState
              emoji="🏪"
              title={t("Shop not found", "দোকান পাওয়া যায়নি")}
              text={t("It may have been removed, or the link is incomplete.", "দোকানটি সরানো হতে পারে, অথবা লিংকটি অসম্পূর্ণ।")}
              action={<Link href="/stores/" className="btn btn-primary">{t("Browse all shops", "সব দোকান দেখুন")}</Link>}
            />
          </div>
        </div>
      </div>
    );
  }

  const totals = totalsFor(store.id);
  const cartLines = state.cart.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    return product ? [{ ...line, product }] : [];
  });

  return (
    <div className="page-tight">
      <div className="container">
        <Link href={`/stores/?service=${store.service}`} className="back-link"><ArrowLeft size={15} /> {t("Back to shops", "দোকানে ফিরুন")}</Link>

        {/* store hero */}
        <section className="store-hero store-hero-photo" style={{ background: store.gradient }}>
          {!store.id.startsWith("M-") ? <img className="store-hero-img" src={storeImage(store.id)} alt="" /> : null}
          <span className="store-hero-shade" aria-hidden />
          <span className="big-em em-chip" aria-hidden>{store.emoji}</span>
          <div className="grow" style={{ minWidth: 240 }}>
            <div className="row-wrap" style={{ marginBottom: 6 }}>
              {!store.open ? <span className="badge badge-red">{t("Closed now", "এখন বন্ধ")}</span> : <span className="badge badge-green">{t("Open now", "এখন খোলা")}</span>}
              {store.promo ? <span className="badge badge-amber"><Percent size={13} /> {pick(locale, store.promo, store.promoBn ?? store.promo)}</span> : null}
            </div>
            <h1>{pick(locale, store.name, store.nameBn)}</h1>
            <div className="store-meta" style={{ marginTop: 8 }}>
              {store.reviews > 0 ? <><Rating value={store.rating} count={store.reviews} locale={locale} /><span>·</span></> : null}
              <span className="row" style={{ gap: 4 }}><Clock size={14} /> {store.deliveryMinutes[0]}–{store.deliveryMinutes[1]} {t("min", "মিনিট")}</span>
              <span>·</span>
              <span className="row" style={{ gap: 4 }}><MapPin size={14} /> {pick(locale, store.area, store.areaBn)}</span>
            </div>
            <div className="store-info-strip">
              {(locale === "bn" ? store.tagsBn : store.tags).map((tag) => (
                <span key={tag} className="badge">{tag}</span>
              ))}
              <span className="badge"><Bike size={13} /> {formatTaka(store.deliveryFee)} {t("delivery", "ডেলিভারি")}</span>
            </div>
          </div>
        </section>

        {!store.open ? (
          <div className="alert alert-warn mt-2">
            <span aria-hidden>⏰</span>
            <div>
              <b>{t("This shop is currently closed.", "দোকানটি এখন বন্ধ আছে।")}</b>{" "}
              {t("You can browse the menu, but ordering is disabled until the merchant reopens.", "মেনু দেখতে পারবেন, তবে দোকান আবার খুললে অর্ডার করা যাবে।")}
              {pick(locale, store.notice || "", store.noticeBn || "") ? (
                <> — {pick(locale, store.notice || "", store.noticeBn || "")}</>
              ) : null}
            </div>
          </div>
        ) : null}

        {categories.length > 1 ? (
          <nav className="menu-tabs" aria-label="Menu categories">
            {categories.map((cat) => (
              <a key={cat} href={`#cat-${encodeURIComponent(cat)}`} className="chip">{cat}</a>
            ))}
          </nav>
        ) : null}

        <div className="store-layout" style={{ marginTop: 14 }}>
          <div className="stack-lg">
            {categories.length === 0 ? (
              <div className="card">
                <EmptyState
                  emoji="🍽️"
                  title={t("No items on the menu yet", "মেনুতে এখনো কোনো পণ্য নেই")}
                  text={t("The merchant is still setting up this shop. Please check back soon.", "মার্চেন্ট এখনো দোকানের পণ্য সাজাচ্ছেন। একটু পরে আবার দেখুন।")}
                />
              </div>
            ) : (
              categories.map((cat) => (
                <section key={cat} id={`cat-${encodeURIComponent(cat)}`} style={{ scrollMarginTop: 130 }}>
                  <div className="cat-head">
                    <h2>{cat}</h2>
                    <span>{products.filter((p) => p.category === cat).length} {t("items", "টি পণ্য")}</span>
                  </div>
                  <div className="product-grid">
                    {products.filter((p) => p.category === cat).map((product) => (
                      <ProductCard key={product.id} product={product} store={store} disabled={!store.open} />
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>

          {/* desktop cart side */}
          <aside className="store-side-card">
            <div className="card">
              <div className="row-between" style={{ marginBottom: 10 }}>
                <h3 className="row" style={{ gap: 8 }}><ShoppingBag size={18} /> {t("Your cart", "আপনার কার্ট")}</h3>
                {cartLines.length ? <button type="button" className="text-btn small" onClick={() => { clearCart(); notify(t("Cart cleared", "কার্ট খালি হয়েছে"), "info"); }}>{t("Clear", "খালি করুন")}</button> : null}
              </div>
              {cartLines.length === 0 ? (
                <p className="small muted">{t("Add items from the menu and they will appear here.", "মেনু থেকে পণ্য যোগ করলে এখানে দেখা যাবে।")}</p>
              ) : (
                <>
                  <div>
                    {cartLines.map(({ product, qty }) => (
                      <div key={product.id} className="line-item">
                        <span className="line-thumb" style={{ width: 44, height: 44, fontSize: 22, background: store.gradient }} aria-hidden>{product.emoji}</span>
                        <div className="grow">
                          <div className="bold small">{pick(locale, product.name, product.nameBn)}</div>
                          <div className="tiny muted">{formatTaka(product.price)} × {qty}</div>
                        </div>
                        <div className="qty qty-light">
                          <button type="button" aria-label="Decrease" onClick={() => setCartQty(product.id, qty - 1)}>−</button>
                          <span>{qty}</span>
                          <button type="button" aria-label="Increase" disabled={qty >= product.stock} onClick={() => setCartQty(product.id, qty + 1)}>+</button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="divider" style={{ margin: "10px 0" }} />
                  <div className="summary-row"><span>{t("Subtotal", "সাবটোটাল")}</span><span>{formatTaka(totals.subtotal)}</span></div>
                  <div className="summary-row"><span>{t("Delivery fee", "ডেলিভারি ফি")}</span><span>{totals.deliveryFee === 0 ? t("Free", "ফ্রি") : formatTaka(totals.deliveryFee)}</span></div>
                  <div className="summary-row total"><span>{t("Total", "মোট")}</span><span>{formatTaka(totals.total)}</span></div>
                  <Link href="/cart/" className="btn btn-primary btn-block mt-2">{t("Go to cart", "কার্টে যান")}</Link>
                </>
              )}
              <div className="alert mt-2 small" style={{ padding: "10px 12px" }}>
                <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{t("Fees and totals are confirmed by the server at checkout. Cash on delivery only — online payment is coming soon.", "চেকআউটে ফি ও মোট টাকা সার্ভার নিশ্চিত করে। এখন শুধু ক্যাশ অন ডেলিভারি — অনলাইন পেমেন্ট শীঘ্রই আসছে।")}</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
      <CartBar storeId={store.id} />
    </div>
  );
}

export default function StorePage() {
  return (
    <Suspense fallback={<div className="page"><div className="container"><div className="card"><p className="muted">Loading… · লোড হচ্ছে…</p></div></div></div>}>
      <StorePageInner />
    </Suspense>
  );
}
