"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Tag, Trash2 } from "lucide-react";
import { cartStoreGroups, cartTotalsAll, useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatTaka } from "@/lib/format";
import { ProductCard } from "@/components/cards";
import { EmptyState } from "@/components/ui";

export default function CartPage() {
  const { state, setCartQty, clearCart, applyCoupon, removeCoupon, totalsFor, notify, coupons } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  const groups = cartStoreGroups(state);
  const store = groups[0]?.store;

  if (!groups.length || !store) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card">
            <EmptyState
              emoji="🛍️"
              title={t("Your cart is empty", "আপনার কার্ট খালি")}
              text={t("Browse shops and add something delicious or useful.", "দোকান ঘুরে পছন্দের কিছু যোগ করুন — খাবার হোক বা বাজার।")}
              action={<Link href="/stores/" className="btn btn-primary">{t("Start shopping", "কেনাকাটা শুরু করুন")}</Link>}
            />
          </div>
          <div className="mt-3">
            <h2 style={{ fontSize: 20, marginBottom: 14 }}>{t("Popular picks", "জনপ্রিয় পছন্দ")}</h2>
            <div className="product-grid">
              {state.products.filter((p) => p.popular && p.active).slice(0, 3).map((p) => {
                const st = state.stores.find((s) => s.id === p.storeId);
                return st && st.open ? <ProductCard key={p.id} product={p} store={st} /> : null;
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const totals = cartTotalsAll(state);
  const multi = groups.length > 1;
  const anyClosed = groups.some((g) => !g.store || !g.store.open);
  const suggestions = state.products.filter((p) => p.storeId === store.id && p.active && !state.cart.some((l) => l.productId === p.id)).slice(0, 3);

  const submitCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    const res = applyCoupon(code);
    if (res.ok) {
      setError("");
      setCode("");
      notify(res.message);
    } else {
      setError(res.message);
    }
  };

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Your bag", "আপনার ব্যাগ")}</div>
            <h1>{t("Review your cart", "কার্ট দেখে নিন")}</h1>
            <p>
              {multi
                ? t(`${groups.length} stores — each store is a separate order with its own delivery fee, rider and delivery PIN.`, `${groups.length}টি দোকান — প্রতিটি দোকান আলাদা অর্ডার, নিজস্ব ডেলিভারি ফি, রাইডার ও ডেলিভারি পিনসহ।`)
                : (
                  <>
                    {t("From", "দোকান:")} <Link href={`/store/?id=${store.id}`} className="link">{pick(locale, store.name, store.nameBn)}</Link>
                    {" · "}
                    {t("Arrives in about", "পৌঁছাবে প্রায়")} {store.deliveryMinutes[0]}–{store.deliveryMinutes[1]} {t("min", "মিনিটে")}
                  </>
                )}
            </p>
          </div>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => { clearCart(); notify(t("Cart cleared", "কার্ট খালি হয়েছে"), "info"); }}>
            <Trash2 size={15} /> {t("Clear cart", "কার্ট খালি করুন")}
          </button>
        </div>

        <div className="cart-layout">
          <div className="stack">
            {multi ? (
              <div className="alert alert-warn small">
                {t("One checkout can contain multiple stores. Each store becomes a separate order with its own delivery fee, rider and 4-digit delivery PIN.", "এক চেকআউটে একাধিক দোকান থাকতে পারে। প্রতিটি দোকান আলাদা অর্ডার হবে — নিজস্ব ডেলিভারি ফি, রাইডার ও ৪ সংখ্যার ডেলিভারি পিনসহ।")}
              </div>
            ) : null}
            {groups.map((group) => {
              const gStore = group.store;
              const gTotals = totalsFor(group.storeId);
              return (
                <div key={group.storeId} className="card">
                  <div className="row-between" style={{ marginBottom: multi ? 8 : 0 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <span aria-hidden>{gStore?.emoji ?? "🏪"}</span>
                      <Link href={`/store/?id=${group.storeId}`} className="link bold">{gStore ? pick(locale, gStore.name, gStore.nameBn) : group.storeId}</Link>
                      {gStore && !gStore.open ? <span className="badge badge-gray">{t("Closed", "বন্ধ")}</span> : null}
                    </div>
                    {multi ? (
                      <span className="small muted">{t("Delivery", "ডেলিভারি")}: {gTotals.deliveryFee === 0 ? t("Free", "ফ্রি") : formatTaka(gTotals.deliveryFee)}</span>
                    ) : null}
                  </div>
                  {group.lines.map(({ product, qty }) => (
                    <div key={product.id} className="line-item">
                      <span className="line-thumb" style={{ background: gStore?.gradient }} aria-hidden>{product.emoji}</span>
                      <div className="grow">
                        <div className="bold">{pick(locale, product.name, product.nameBn)}</div>
                        <div className="small muted">
                          {formatTaka(product.price)} {product.unit ? `/ ${pick(locale, product.unit, product.unitBn ?? product.unit)}` : ""}
                        </div>
                      </div>
                      <div className="qty qty-light" role="group" aria-label={`Quantity ${product.name}`}>
                        <button type="button" aria-label="Decrease" onClick={() => setCartQty(product.id, qty - 1)}>−</button>
                        <span>{qty}</span>
                        <button type="button" aria-label="Increase" disabled={qty >= product.stock} onClick={() => setCartQty(product.id, qty + 1)}>+</button>
                      </div>
                      <div className="bold" style={{ minWidth: 64, textAlign: "right" }}>{formatTaka(product.price * qty)}</div>
                    </div>
                  ))}
                </div>
              );
            })}

            {/* coupon */}
            <div className="card">
              <h3 className="row" style={{ gap: 8, marginBottom: 12 }}><Tag size={18} /> {t("Coupons", "কুপন")}</h3>
              {state.coupon ? (
                <div className="row-between card card-pad-sm" style={{ borderStyle: "dashed", borderColor: "#0B7A55", background: "color-mix(in srgb, #0B7A55 6%, var(--surface))" }}>
                  <div className="row">
                    <span className="badge badge-green">{state.coupon}</span>
                    <span className="small">
                      {multi
                        ? t(`Coupon applied to eligible store orders — ${formatTaka(totals.discount)} off total`, `যোগ্য দোকানের অর্ডারে কুপন প্রয়োগ হয়েছে — মোট ${formatTaka(totals.discount)} ছাড়`)
                        : <>{t("Coupon applied", "কুপন প্রয়োগ হয়েছে")} — {formatTaka(totals.discount)} {t("off", "ছাড়")}</>}
                    </span>
                  </div>
                  <button type="button" className="text-btn small" onClick={() => { removeCoupon(); notify(t("Coupon removed", "কুপন সরানো হয়েছে"), "info"); }}>{t("Remove", "সরান")}</button>
                </div>
              ) : (
                <form className="row-wrap" onSubmit={submitCoupon}>
                  <input className="input" style={{ flex: 1, minWidth: 180, textTransform: "uppercase" }} value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("Enter coupon code", "কুপন কোড লিখুন")} aria-label={t("Coupon code", "কুপন কোড")} />
                  <button type="submit" className="btn btn-green">{t("Apply", "প্রয়োগ করুন")}</button>
                </form>
              )}
              {error ? <p className="error-text mt-1" role="alert">{error}</p> : null}
              {multi ? <p className="tiny muted mt-1">{t("The coupon is checked separately for each store order; stores below its minimum keep their normal price.", "কুপন প্রতিটি দোকানের অর্ডারে আলাদাভাবে যাচাই হবে; ন্যূনতম শর্ত পূরণ না করা দোকান সাধারণ দামেই থাকবে।")}</p> : null}
              {!state.coupon ? (
                <div className="stack-sm mt-2">
                  {coupons.map((c) => (
                    <button key={c.code} type="button" className="row-between card card-pad-sm card-flat" style={{ textAlign: "left", borderRadius: 14, cursor: "pointer" }} onClick={() => { const res = applyCoupon(c.code); if (res.ok) { setError(""); notify(res.message); } else setError(res.message); }}>
                      <span className="small">{pick(locale, c.descEn || c.descBn, c.descBn || c.descEn)}</span>
                      <span className="badge badge-amber">{c.code}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {suggestions.length ? (
              <div>
                <h2 style={{ fontSize: 20, marginBottom: 12 }}>{t("Add something extra?", "আরও কিছু যোগ করবেন?")}</h2>
                <div className="product-grid">
                  {suggestions.map((p) => <ProductCard key={p.id} product={p} store={store} disabled={!store.open} />)}
                </div>
              </div>
            ) : null}
          </div>

          <aside className="sticky-card">
            <div className="card">
              <h3 style={{ marginBottom: 12 }}>{t("Order summary", "অর্ডার সারসংক্ষেপ")}</h3>
              <div className="summary-row"><span>{t("Subtotal", "সাবটোটাল")}</span><span>{formatTaka(totals.subtotal)}</span></div>
              <div className="summary-row"><span>{multi ? t(`Delivery fees (${groups.length} stores)`, `ডেলিভারি ফি (${groups.length}টি দোকান)`) : t("Delivery fee", "ডেলিভারি ফি")}</span><span>{totals.deliveryFee === 0 ? t("Free", "ফ্রি") : formatTaka(totals.deliveryFee)}</span></div>
              {totals.discount > 0 ? <div className="summary-row discount"><span>{t("Coupon discount", "কুপন ছাড়")}</span><span>−{formatTaka(totals.discount)}</span></div> : null}
              <div className="summary-row total"><span>{t("Total", "মোট")}</span><span>{formatTaka(totals.total)}</span></div>
              {anyClosed ? (
                <div className="alert alert-warn small mt-2">{t("One of these shops is closed right now. You can still keep items in the cart and order once it reopens.", "দোকানগুলোর একটি এখন বন্ধ। কার্টে পণ্য রেখে দিতে পারেন, খোলা হলে অর্ডার করুন।")}</div>
              ) : (
                <Link href="/checkout/" className="btn btn-primary btn-block btn-lg mt-2">
                  {multi ? t(`Checkout ${groups.length} stores`, `${groups.length}টি দোকান চেকআউট`) : t("Proceed to checkout", "চেকআউটে যান")} <ArrowRight size={18} />
                </Link>
              )}
              {multi ? (
                <p className="tiny muted center mt-2">{t("Each store is placed as its own order with its own rider and delivery PIN.", "প্রতিটি দোকান আলাদা অর্ডার হিসেবে যাবে — নিজস্ব রাইডার ও ডেলিভারি পিনসহ।")}</p>
              ) : (
                <Link href={`/store/?id=${store.id}`} className="btn btn-ghost btn-block mt-2">{t("Add more items", "আরও পণ্য যোগ করুন")}</Link>
              )}
              <p className="tiny muted center mt-2">{t("Cash on delivery only. Online payment is coming soon.", "এখন শুধু ক্যাশ অন ডেলিভারি। অনলাইন পেমেন্ট শীঘ্রই আসছে।")}</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
