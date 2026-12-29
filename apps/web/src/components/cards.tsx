"use client";

import Link from "next/link";
import { Clock, Minus, Plus, ShoppingBag } from "lucide-react";
import { useApp } from "@/lib/store";
import { formatTaka, PAYMENT_LABELS } from "@/lib/format";
import { pick } from "@/lib/hooks";
import { Rating } from "./ui";
import type { Product, Store } from "@/lib/types";
import { productImage, storeImage } from "@/lib/media";
import { ProductReviews } from "./ProductReviews";

export function StoreCard({ store }: { store: Store }) {
  const { state } = useApp();
  const locale = state.locale;
  const open = store.open;
  return (
    <Link href={`/store/?id=${store.id}`} className="store-card" aria-label={pick(locale, store.name, store.nameBn)}>
      <div className="store-cover store-cover-photo" style={{ background: store.gradient }}>
        <img className="cover-img" src={storeImage(store.id)} alt="" loading="lazy" />
        <span className="cover-shade" aria-hidden />
        <span className="em em-chip" aria-hidden>{store.emoji}</span>
        {store.promo ? <span className="promo">{pick(locale, store.promo, store.promoBn ?? store.promo)}</span> : null}
        {!open ? <div className="closed-veil">{pick(locale, "Currently closed", "এখন বন্ধ")}</div> : null}
      </div>
      <div className="store-body">
        <h3>{pick(locale, store.name, store.nameBn)}</h3>
        <div className="store-meta">
          {store.reviews > 0 ? <><Rating value={store.rating} locale={locale} /><span>·</span></> : null}
          <span className="row" style={{ gap: 3 }}>
            <Clock size={13} aria-hidden /> {store.deliveryMinutes[0]}–{store.deliveryMinutes[1]} {pick(locale, "min", "মিনিট")}
          </span>
        </div>
        <div className="store-tags">
          {(locale === "bn" ? store.tagsBn : store.tags).slice(0, 3).map((tag) => (
            <span key={tag} className="badge badge-gray" style={{ fontSize: 11.5, padding: "2px 8px" }}>{tag}</span>
          ))}
        </div>
        <div className="store-foot">
          <span>{pick(locale, store.area, store.areaBn)}</span>
          <span className="min-order">{formatTaka(store.deliveryFee)} {pick(locale, "delivery", "ডেলিভারি")}</span>
        </div>
      </div>
    </Link>
  );
}

export function ProductCard({ product, store, disabled }: { product: Product; store: Store; disabled?: boolean }) {
  const { state, addToCart, setCartQty, notify } = useApp();
  const locale = state.locale;
  const line = state.cart.find((l) => l.productId === product.id);
  const qty = line?.qty ?? 0;
  const soldOut = product.stock <= 0 || !product.active || Boolean(disabled);

  const onAdd = () => {
    if (soldOut) return;
    addToCart(product.id, 1);
    const otherStore = state.cart[0] && state.products.find((p) => p.id === state.cart[0].productId)?.storeId !== product.storeId;
    if (otherStore) {
      notify(pick(locale, "Cart replaced with items from this store", "কার্ট এই দোকানের পণ্য দিয়ে বদলে গেছে"), "info");
    } else {
      notify(pick(locale, `${product.name} added to cart`, `${product.nameBn} কার্টে যোগ হয়েছে`));
    }
  };

  return (
    <article className="product-card">
      <div className="product-thumb product-thumb-photo" style={{ background: store.gradient }}>
        {product.imageUrl || !product.id.startsWith("P-") ? (
          <img className="cover-img" src={product.imageUrl || productImage(product.id, product.storeId)} alt="" loading="lazy" />
        ) : null}
        <span className="thumb-chip" aria-hidden>{product.emoji}</span>
        {product.unit ? <span className="unit">{pick(locale, product.unit, product.unitBn ?? product.unit)}</span> : null}
        {product.popular ? <span className="hot">{pick(locale, "Popular", "জনপ্রিয়")}</span> : null}
      </div>
      <div>
        <h3>{pick(locale, product.name, product.nameBn)}</h3>
        {(product.reviewCount ?? 0) > 0 ? (
          <div style={{ marginTop: 2 }}>
            <Rating value={Number(product.rating) || 0} count={product.reviewCount} locale={locale} />
          </div>
        ) : null}
        <p className="desc" style={{ marginTop: 3 }}>{pick(locale, product.description, product.descriptionBn)}</p>
        <ProductReviews productId={product.id} locale={locale} count={product.reviewCount} />
      </div>
      <div className="product-foot">
        <div>
          <span className="price">{formatTaka(product.price)}</span>
          {soldOut ? <div className="tiny" style={{ color: "var(--red)", fontWeight: 600 }}>{pick(locale, "Out of stock", "স্টকে নেই")}</div> : null}
          {!soldOut && product.stock <= 5 ? <div className="tiny muted">{pick(locale, `Only ${product.stock} left`, `মাত্র ${product.stock}টি বাকি`)}</div> : null}
        </div>
        {qty > 0 ? (
          <div className="qty" role="group" aria-label={`Quantity of ${product.name}`}>
            <button type="button" aria-label="Decrease quantity" onClick={() => setCartQty(product.id, qty - 1)}><Minus size={15} /></button>
            <span>{qty}</span>
            <button type="button" aria-label="Increase quantity" disabled={qty >= product.stock} onClick={() => setCartQty(product.id, qty + 1)}><Plus size={15} /></button>
          </div>
        ) : (
          <button type="button" className="add-btn" aria-label={`Add ${product.name} to cart`} disabled={soldOut} onClick={onAdd}>
            <Plus size={20} />
          </button>
        )}
      </div>
    </article>
  );
}

export function CartBar({ storeId }: { storeId?: string }) {
  const { state, totalsFor } = useApp();
  const locale = state.locale;
  const count = state.cart.reduce((n, l) => n + l.qty, 0);
  if (!count) return null;
  const activeStoreId = storeId ?? state.products.find((p) => p.id === state.cart[0]?.productId)?.storeId ?? "";
  const totals = totalsFor(activeStoreId);
  return (
    <div className="cart-bar rise">
      <div>
        <b>
          {count} {pick(locale, count === 1 ? "item" : "items", "টি পণ্য")} · {formatTaka(totals.total)}
        </b>
        <span>
          {totals.discount > 0
            ? pick(locale, `You save ${formatTaka(totals.discount)}`, `সাশ্রয় ${formatTaka(totals.discount)}`)
            : pick(locale, "Delivery fee included · taxes extra if any", "ডেলিভারি ফি অন্তর্ভুক্ত")}
        </span>
      </div>
      <Link href="/cart/" className="btn btn-amber">
        <ShoppingBag size={17} aria-hidden />
        {pick(locale, "View cart", "কার্ট দেখুন")}
      </Link>
    </div>
  );
}

export function AcceptedPayments({ locale }: { locale: "bn" | "en" }) {
  return (
    <div className="row-wrap">
      {(["cod", "wallet"] as const).map((m) => (
        <span key={m} className="badge badge-gray">
          <span aria-hidden>{PAYMENT_LABELS[m].emoji}</span> {pick(locale, PAYMENT_LABELS[m].en, PAYMENT_LABELS[m].bn)}
        </span>
      ))}
    </div>
  );
}
