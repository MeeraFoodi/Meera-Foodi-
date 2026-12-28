"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CheckCircle2, Clock, Package, Pencil, Plus, Store, Trash2, TrendingUp } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate, formatTaka } from "@/lib/format";
import { ApplicationBadge, ApplicationSteps, EmptyState, Modal, OrderStatusBadge } from "@/components/ui";
import type { Order, OrderStatus, Product, ServiceKey } from "@/lib/types";

const MERCHANT_TYPES: { key: ServiceKey; en: string; bn: string; emoji: string }[] = [
  { key: "food", en: "Restaurant / food", bn: "রেস্টুরেন্ট / খাবার", emoji: "🍽️" },
  { key: "grocery", en: "Grocery / bazar", bn: "গ্রোসারি / বাজার", emoji: "🛒" },
  { key: "shop", en: "Shop / retail", bn: "দোকান / রিটেইল", emoji: "🛍️" },
  { key: "pharmacy", en: "Pharmacy", bn: "ফার্মেসি", emoji: "💊" },
];

const NEXT_MERCHANT: Partial<Record<OrderStatus, OrderStatus>> = {
  placed: "store_confirmed",
  store_confirmed: "preparing",
  preparing: "ready",
};

const emptyProduct = {
  name: "", nameBn: "", description: "", descriptionBn: "", price: "", stock: "10",
  category: "Popular", unit: "", unitBn: "", emoji: "🍽️", popular: false, active: true,
};

export default function MerchantPage() {
  const { state, hydrated, authed } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const app = state.merchantApplication;

  if (!hydrated) {
    return <div className="page"><div className="container"><div className="card"><p className="muted">{t("Loading merchant portal…", "মার্চেন্ট পোর্টাল লোড হচ্ছে…")}</p></div></div></div>;
  }

  if (!authed) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card lock-screen" style={{ margin: 0 }}>
            <div className="lock-icon" aria-hidden>🏪</div>
            <div className="eyebrow">{t("Merchant portal", "মার্চেন্ট পোর্টাল")}</div>
            <h1>{t("Log in to open your merchant portal", "মার্চেন্ট পোর্টাল খুলতে লগইন করুন")}</h1>
            <p>{t("The portal unlocks after you log in and your shop application is approved by an admin.", "লগইন করে দোকানের আবেদন জমা দিলে এবং অ্যাডমিন অনুমোদন করলে পোর্টাল চালু হবে।")}</p>
            <div className="row-wrap" style={{ justifyContent: "center" }}>
              <Link href="/login/?next=/merchant/" className="btn btn-primary btn-lg">{t("Log in to apply", "লগইন করে আবেদন করুন")}</Link>
              <Link href="/" className="btn btn-ghost">{t("Back to home", "হোমে ফিরুন")}</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!app || app.status === "rejected") {
    return <MerchantApply rejectedReason={app?.status === "rejected" ? app.reason : undefined} />;
  }

  if (app.status === "pending") {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card">
            <div className="row-between" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div className="eyebrow">{t("Merchant portal", "মার্চেন্ট পোর্টাল")}</div>
                <h1 style={{ fontSize: "clamp(24px,3.2vw,32px)" }}>{t("Application under review", "আবেদন পর্যালোচনার অপেক্ষায়")}</h1>
                <p className="muted mt-1">{t("We are checking your documents. This usually takes less than 24 hours.", "আমরা আপনার ডকুমেন্ট যাচাই করছি। সাধারণত ২৪ ঘণ্টার কম সময় লাগে।")}</p>
              </div>
              <ApplicationBadge status={app.status} locale={locale} />
            </div>
            <ApplicationSteps status={app.status} locale={locale} />
            <div className="card card-pad-sm card-flat mt-2" style={{ background: "var(--surface-2)" }}>
              <b>{app.storeName}</b>
              <div className="small muted">{app.ownerName} · {app.phone} · {app.address}</div>
              <div className="small muted mt-1">{t("Submitted", "জমা হয়েছে")}: {formatDate(app.submittedAt, locale)}</div>
            </div>
            <div className="alert alert-info mt-3">
              <span aria-hidden>ℹ️</span>
              <div>
                {t("Our team reviews your application from the admin panel. The portal unlocks automatically once approved.", "আমাদের টিম অ্যাডমিন প্যানেল থেকে আবেদন যাচাই করে। অনুমোদনের সাথে সাথেই পোর্টাল চালু হবে।")}
              </div>
            </div>
            <div className="row-wrap mt-3">
              <Link href="/account/" className="btn">{t("Back to account", "অ্যাকাউন্টে ফিরুন")}</Link>
              <Link href="/" className="btn btn-ghost">{t("Home", "হোম")}</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <MerchantWorkspace />;
}

function MerchantApply({ rejectedReason }: { rejectedReason?: string }) {
  const { state, submitMerchantApplication, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [form, setForm] = useState({
    storeName: "", ownerName: state.profile.name, phone: state.profile.phone, type: "food" as ServiceKey,
    address: "", nid: "", tradeLicense: "", payoutNumber: "",
  });
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (form.storeName.trim().length < 3) return setError(t("Enter your shop name.", "দোকানের নাম লিখুন।"));
    if (form.ownerName.trim().length < 2) return setError(t("Enter the owner's full name.", "মালিকের পুরো নাম লিখুন।"));
    if (form.phone.replace(/\D/g, "").length < 11) return setError(t("Enter a valid 11-digit phone number.", "সঠিক ১১ ডিজিটের ফোন নম্বর দিন।"));
    if (form.address.trim().length < 8) return setError(t("Enter the full shop address.", "দোকানের সম্পূর্ণ ঠিকানা লিখুন।"));
    if (form.nid.trim().length < 10) return setError(t("Enter your NID number.", "এনআইডি নম্বর লিখুন।"));
    if (form.tradeLicense.trim().length < 4) return setError(t("Enter your trade licence number.", "ট্রেড লাইসেন্স নম্বর লিখুন।"));
    if (form.payoutNumber.replace(/\D/g, "").length < 11) return setError(t("Enter the mobile number for payouts (bKash/Nagad).", "পেআউটের মোবাইল নম্বর দিন (বিকাশ/নগদ)।"));
    const res = submitMerchantApplication({
      storeName: form.storeName.trim(), ownerName: form.ownerName.trim(), phone: form.phone.trim(), type: form.type,
      address: form.address.trim(), nid: form.nid.trim(), tradeLicense: form.tradeLicense.trim(), payoutNumber: form.payoutNumber.trim(),
    });
    if (!res.ok) return setError(res.message);
    notify(res.message);
    setDone(true);
  };

  if (done) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card lock-screen" style={{ margin: 0 }}>
            <div className="lock-icon" aria-hidden>📨</div>
            <h1>{t("Application submitted!", "আবেদন জমা হয়েছে!")}</h1>
            <p>{t("Our team will review your shop details. You will get a notification once it is approved.", "আমাদের টিম আপনার দোকানের তথ্য যাচাই করবে। অনুমোদন হলে নোটিফিকেশন পাবেন।")}</p>
            <Link href="/merchant/" className="btn btn-primary">{t("View application status", "আবেদনের অবস্থা দেখুন")}</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="container">
        <div className="cart-layout">
          <form className="card stack" onSubmit={submit} noValidate>
            <div>
              <div className="eyebrow">{t("Merchant portal", "মার্চেন্ট পোর্টাল")}</div>
              <h1 style={{ fontSize: "clamp(24px,3.2vw,32px)" }}>{t("Apply to sell on Meera Foodi", "মীরা ফুডিতে বিক্রি করতে আবেদন করুন")}</h1>
              <p className="muted mt-1">{t("The merchant portal stays locked until your application is approved.", "আবেদন অনুমোদিত না হওয়া পর্যন্ত মার্চেন্ট পোর্টাল লক থাকবে।")}</p>
            </div>
            {rejectedReason ? (
              <div className="alert alert-danger">
                <span aria-hidden>❌</span>
                <div><b>{t("Previous application was rejected.", "আগের আবেদন প্রত্যাখ্যাত হয়েছে।")}</b> {t("Reason", "কারণ")}: {rejectedReason}. {t("You can correct the details and apply again.", "তথ্য ঠিক করে আবার আবেদন করতে পারেন।")}</div>
              </div>
            ) : null}
            <ApplicationSteps status="none" locale={locale} />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="m-store">{t("Shop name", "দোকানের নাম")}</label>
                <input id="m-store" className="input" value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} placeholder={t("e.g. Meera Biryani House", "যেমন: মীরা বিরিয়ানি হাউস")} />
              </div>
              <div className="field">
                <label htmlFor="m-owner">{t("Owner's full name", "মালিকের পুরো নাম")}</label>
                <input id="m-owner" className="input" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="m-phone">{t("Mobile number", "মোবাইল নম্বর")}</label>
                <input id="m-phone" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" />
              </div>
              <div className="field">
                <label htmlFor="m-type">{t("Shop type", "দোকানের ধরন")}</label>
                <select id="m-type" className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ServiceKey })}>
                  {MERCHANT_TYPES.filter((mt) => state.settings.enabledServices[mt.key] !== false).map((mt) => (
                    <option key={mt.key} value={mt.key}>{mt.emoji} {pick(locale, mt.en, mt.bn)}</option>
                  ))}
                </select>
              </div>
              <div className="field span-2">
                <label htmlFor="m-address">{t("Shop address", "দোকানের ঠিকানা")}</label>
                <input id="m-address" className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder={t("Shop no, road, area, Dhaka", "দোকান নং, রোড, এলাকা, ঢাকা")} />
              </div>
              <div className="field">
                <label htmlFor="m-nid">{t("NID number", "এনআইডি নম্বর")}</label>
                <input id="m-nid" className="input" value={form.nid} onChange={(e) => setForm({ ...form, nid: e.target.value })} inputMode="numeric" placeholder="10-digit NID" />
              </div>
              <div className="field">
                <label htmlFor="m-trade">{t("Trade licence number", "ট্রেড লাইসেন্স নম্বর")}</label>
                <input id="m-trade" className="input" value={form.tradeLicense} onChange={(e) => setForm({ ...form, tradeLicense: e.target.value })} placeholder="TRAD-XXXXXX" />
              </div>
              <div className="field span-2">
                <label htmlFor="m-payout">{t("Payout mobile number (bKash / Nagad)", "পেআউট মোবাইল নম্বর (বিকাশ / নগদ)")}</label>
                <input id="m-payout" className="input" value={form.payoutNumber} onChange={(e) => setForm({ ...form, payoutNumber: e.target.value })} inputMode="tel" placeholder="01712345678" />
              </div>
            </div>
            {error ? <p className="error-text" role="alert">{error}</p> : null}
            <button type="submit" className="btn btn-primary btn-lg">{t("Submit application", "আবেদন জমা দিন")}</button>
            <p className="hint">{t("Document uploads (NID photo, trade licence scan) are coming soon. For now, enter the document numbers.", "ডকুমেন্ট আপলোড (এনআইডির ছবি, ট্রেড লাইসেন্স স্ক্যান) শীঘ্রই আসছে। এখন নম্বরগুলো লিখুন।")}</p>
          </form>

          <aside className="stack">
            <div className="card card-dark">
              <h3 style={{ marginBottom: 10 }}>{t("Why sell on Meera Foodi?", "কেন মীরা ফুডিতে বিক্রি করবেন?")}</h3>
              <ul className="stack-sm small" style={{ color: "rgba(255,255,255,0.84)" }}>
                <li>✓ {t("Reach customers across Dhaka", "ঢাকাজুড়ে ক্রেতার কাছে পৌঁছান")}</li>
                <li>✓ {t("Your own merchant dashboard for orders & menu", "অর্ডার ও মেনুর জন্য নিজের ড্যাশবোর্ড")}</li>
                <li>✓ {t("Commission and fees are shown clearly on every order", "প্রতিটি অর্ডারে কমিশন ও ফি স্পষ্ট দেখা যায়")}</li>
                <li>✓ {t("Cash on delivery collected by riders; payouts to bKash/Nagad", "রাইডার ক্যাশ সংগ্রহ করে; পেআউট বিকাশ/নগদে")}</li>
              </ul>
            </div>
            <div className="alert alert-info small">
              <span aria-hidden>🧪</span>
              <div>{t("After submitting, our team reviews the shop from the admin panel.", "জমা দেওয়ার পর আমাদের টিম অ্যাডমিন প্যানেল থেকে দোকান যাচাই করে।")}</div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function MerchantWorkspace() {
  const { state, advanceOrder, merchantUpsertProduct, merchantDeleteProduct, merchantToggleStore, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const app = state.merchantApplication!;
  const store = state.stores.find((s) => s.id === app.storeId);

  const [editing, setEditing] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ ...emptyProduct });
  const [error, setError] = useState("");
  const [orderTab, setOrderTab] = useState<"active" | "past">("active");

  if (!store) {
    return <div className="page"><div className="container"><div className="card"><EmptyState emoji="🏪" title={t("Store not found", "দোকান পাওয়া যায়নি")} text={t("Please contact support.", "সাপোর্টে যোগাযোগ করুন।")} /></div></div></div>;
  }

  const products = state.products.filter((p) => p.storeId === store.id);
  const orders = state.orders.filter((o) => o.storeId === store.id);
  const activeOrders = orders.filter((o) => !["delivered", "cancelled"].includes(o.status));
  const pastOrders = orders.filter((o) => ["delivered", "cancelled"].includes(o.status));
  const revenue = orders.filter((o) => o.status === "delivered").reduce((sum, o) => sum + o.subtotal, 0);
  const commission = Math.round((revenue * state.settings.commissionPct) / 100);
  const shownOrders = orderTab === "active" ? activeOrders : pastOrders;

  const openForm = (product?: Product) => {
    setError("");
    if (product) {
      setEditing(product);
      setForm({
        name: product.name, nameBn: product.nameBn, description: product.description, descriptionBn: product.descriptionBn,
        price: String(product.price), stock: String(product.stock), category: product.category, unit: product.unit ?? "",
        unitBn: product.unitBn ?? "", emoji: product.emoji, popular: Boolean(product.popular), active: product.active,
      });
    } else {
      setEditing(null);
      setForm({ ...emptyProduct });
    }
    setFormOpen(true);
  };

  const saveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const price = Number(form.price);
    const stock = Number(form.stock);
    if (!Number.isFinite(price) || price <= 0) return setError(t("Enter a valid price in taka.", "টাকায় সঠিক দাম লিখুন।"));
    if (!Number.isFinite(stock) || stock < 0) return setError(t("Enter a valid stock quantity.", "সঠিক স্টক সংখ্যা লিখুন।"));
    const res = merchantUpsertProduct({
      id: editing?.id,
      name: form.name.trim(), nameBn: form.nameBn.trim(), description: form.description.trim() || form.name.trim(),
      descriptionBn: form.descriptionBn.trim() || form.nameBn.trim(), price: Math.round(price), stock: Math.floor(stock),
      category: form.category.trim() || "Popular", unit: form.unit.trim() || undefined, unitBn: form.unitBn.trim() || undefined,
      emoji: form.emoji.trim() || "🍽️", active: form.active, popular: form.popular,
    });
    if (!res.ok) return setError(res.message);
    notify(res.message);
    setFormOpen(false);
  };

  const act = (order: Order) => {
    const next = NEXT_MERCHANT[order.status];
    if (next) {
      const res = advanceOrder(order.id, next);
      notify(res.ok ? t(`Order ${order.id} moved to “${next.replace(/_/g, " ")}”`, `অর্ডার ${order.id} পরের ধাপে গেছে`) : res.message, res.ok ? "success" : "error");
    } else if (order.status === "ready") {
      const res = advanceOrder(order.id, "rider_assigned", { riderName: "Rafiq Hasan", note: "Assigned by merchant" });
      notify(res.ok ? t("Rider assigned — the rider portal can now pick it up", "রাইডার অ্যাসাইন হয়েছে — এখন রাইডার পোর্টাল থেকে পিকআপ হবে") : res.message, res.ok ? "success" : "error");
    }
  };

  return (
    <div className="page">
      <div className="container">
        <div className="portal-head">
          <div className="row" style={{ gap: 16 }}>
            <span style={{ width: 58, height: 58, borderRadius: 18, background: store.gradient, display: "grid", placeItems: "center", fontSize: 30 }} aria-hidden>{store.emoji}</span>
            <div>
              <div className="eyebrow" style={{ color: "var(--amber)" }}>{t("Merchant portal", "মার্চেন্ট পোর্টাল")}</div>
              <h1>{store.name}</h1>
              <p>{store.area} · {t("Commission", "কমিশন")} {state.settings.commissionPct}% · {t("Delivery fee", "ডেলিভারি ফি")} {formatTaka(store.deliveryFee)}</p>
            </div>
          </div>
          <div className="row">
            <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}>{store.open ? t("Store open", "দোকান খোলা") : t("Store closed", "দোকান বন্ধ")}</span>
            <button type="button" className={`switch ${store.open ? "on" : ""}`} aria-label={t("Toggle store open state", "দোকান খোলা/বন্ধ করুন")} aria-pressed={store.open} onClick={() => { merchantToggleStore(store.id); notify(store.open ? t("Store closed for customers", "দোকান ক্রেতাদের জন্য বন্ধ") : t("Store is now open", "দোকান এখন খোলা"), "info"); }} />
            <Link href={`/store/?id=${store.id}`} className="btn btn-sm btn-amber">{t("View shop", "দোকান দেখুন")}</Link>
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi"><span><Package size={15} /> {t("Active orders", "চলমান অর্ডার")}</span><b>{activeOrders.length}</b><small>{t("Need your action first", "আগে আপনার কাজ দরকার")}</small></div>
          <div className="kpi"><span><CheckCircle2 size={15} /> {t("Delivered orders", "ডেলিভারি হওয়া অর্ডার")}</span><b>{orders.filter((o) => o.status === "delivered").length}</b><small>{t("All time", "সর্বমোট")}</small></div>
          <div className="kpi"><span><TrendingUp size={15} /> {t("Gross sales", "মোট বিক্রি")}</span><b>{formatTaka(revenue)}</b><small>{t("Commission", "কমিশন")} {formatTaka(commission)}</small></div>
          <div className="kpi"><span><Store size={15} /> {t("Menu items", "মেনুর পণ্য")}</span><b>{products.length}</b><small>{products.filter((p) => p.active).length} {t("active", "সক্রিয়")}</small></div>
        </div>

        <div className="portal-grid" style={{ marginTop: 22 }}>
          {/* orders */}
          <section className="stack">
            <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
              <h2>{t("Orders", "অর্ডার")}</h2>
              <div className="tabs">
                <button type="button" className={`tab ${orderTab === "active" ? "active" : ""}`} onClick={() => setOrderTab("active")}>{t("Active", "চলমান")} ({activeOrders.length})</button>
                <button type="button" className={`tab ${orderTab === "past" ? "active" : ""}`} onClick={() => setOrderTab("past")}>{t("Past", "আগের")} ({pastOrders.length})</button>
              </div>
            </div>
            {shownOrders.length === 0 ? (
              <div className="card">
                <EmptyState
                  emoji={orderTab === "active" ? "🧾" : "📚"}
                  title={orderTab === "active" ? t("No active orders right now", "এখন কোনো চলমান অর্ডার নেই") : t("No past orders yet", "এখনো আগের কোনো অর্ডার নেই")}
                  text={orderTab === "active" ? t("When a customer orders from your shop it will appear here instantly.", "কেউ আপনার দোকান থেকে অর্ডার করলে এখানে সঙ্গে সঙ্গে দেখাবে।") : t("Completed and cancelled orders will be listed here.", "সম্পন্ন ও বাতিল অর্ডার এখানে দেখা যাবে।")}
                />
              </div>
            ) : (
              <div className="stack-sm">
                {shownOrders.map((order) => {
                  const actionable = Boolean(NEXT_MERCHANT[order.status]) || order.status === "ready" || order.status === "rider_assigned";
                  return (
                    <article key={order.id} className="card card-pad-sm order-card">
                      <div className="order-head">
                        <div>
                          <div className="row-wrap">
                            <b>{order.id}</b>
                            <OrderStatusBadge status={order.status} locale={locale} />
                          </div>
                          <div className="tiny muted mt-1">{formatDate(order.createdAt, locale)} · {order.phone}</div>
                        </div>
                        <b>{formatTaka(order.subtotal)}</b>
                      </div>
                      <div className="small">
                        {order.items.map((it) => `${pick(locale, it.name, it.nameBn)} × ${it.qty}`).join(", ")}
                      </div>
                      <div className="tiny muted">📍 {order.address}{order.note ? ` · 📝 ${order.note}` : ""}</div>
                      <div className="row-wrap">
                        {NEXT_MERCHANT[order.status] ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => act(order)}>
                            {order.status === "placed" ? t("Confirm order", "অর্ডার নিশ্চিত করুন") : order.status === "store_confirmed" ? t("Start preparing", "প্রস্তুত শুরু করুন") : t("Mark as ready", "রেডি হিসেবে চিহ্নিত করুন")} <ArrowRight size={15} />
                          </button>
                        ) : null}
                        {order.status === "ready" ? (
                          <button type="button" className="btn btn-green btn-sm" onClick={() => act(order)}>🏍️ {t("Assign a rider", "রাইডার অ্যাসাইন করুন")}</button>
                        ) : null}
                        {["rider_assigned", "rider_at_store", "picked_up", "on_the_way", "arrived"].includes(order.status) ? (
                          <span className="badge badge-blue"><Clock size={13} /> {t("Rider handles the rest", "বাকিটা রাইডার দেখবে")}{order.riderName ? ` · ${order.riderName}` : ""}</span>
                        ) : null}
                        {order.status === "delivered" ? <span className="badge badge-green">{t("Delivered", "ডেলিভারি সম্পন্ন")}</span> : null}
                        {order.status === "cancelled" ? <span className="badge badge-red">{t("Cancelled", "বাতিল")}</span> : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* menu manager */}
          <section className="stack">
            <div className="row-between">
              <h2>{t("Menu", "মেনু")}</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openForm()}><Plus size={15} /> {t("Add item", "পণ্য যোগ করুন")}</button>
            </div>
            {products.length === 0 ? (
              <div className="card">
                <EmptyState emoji="🍽️" title={t("Your menu is empty", "আপনার মেনু খালি")} text={t("Add your first item so customers can order from your shop.", "প্রথম পণ্য যোগ করুন যাতে ক্রেতারা অর্ডার করতে পারেন।")} action={<button type="button" className="btn btn-primary btn-sm" onClick={() => openForm()}><Plus size={15} /> {t("Add first item", "প্রথম পণ্য যোগ করুন")}</button>} />
              </div>
            ) : (
              <div className="list-card">
                {products.map((p) => (
                  <div key={p.id} className="list-row" style={{ alignItems: "flex-start" }}>
                    <span className="line-thumb" style={{ width: 44, height: 44, fontSize: 22, background: store.gradient }} aria-hidden>{p.emoji}</span>
                    <div className="grow">
                      <b className="small">{pick(locale, p.name, p.nameBn)}</b>
                      <div className="tiny muted">{formatTaka(p.price)} · {t("Stock", "স্টক")} {p.stock} · {p.active ? t("Visible", "দেখা যায়") : t("Hidden", "লুকানো")}{!p.active ? "" : ""}</div>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      <button type="button" className="icon-btn" style={{ width: 34, height: 34, borderRadius: 10 }} aria-label={t("Edit item", "পণ্য এডিট")} onClick={() => openForm(p)}><Pencil size={14} /></button>
                      <button type="button" className="icon-btn" style={{ width: 34, height: 34, borderRadius: 10, color: "var(--red)" }} aria-label={t("Delete item", "পণ্য মুছুন")} onClick={() => { if (window.confirm(t(`Delete “${p.name}” from your menu?`, `“${p.name}” মেনু থেকে মুছে ফেলবেন?`))) { merchantDeleteProduct(p.id); notify(t("Item deleted", "পণ্য মুছে ফেলা হয়েছে"), "info"); } }}><Trash2 size={14} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="hint">{t("Items you add become visible in the shop instantly. Customers can order them right away.", "যোগ করা পণ্য সঙ্গে সঙ্গে দোকানে দেখা যাবে এবং ক্রেতারা অর্ডার করতে পারবেন।")}</p>
          </section>
        </div>
      </div>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? t("Edit item", "পণ্য এডিট করুন") : t("Add a new item", "নতুন পণ্য যোগ করুন")} wide>
        <form className="stack" onSubmit={saveProduct} noValidate>
          <div className="form-grid">
            <div className="field"><label htmlFor="pr-name">{t("Name (English)", "নাম (ইংরেজি)")}</label><input id="pr-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Chicken Biryani" /></div>
            <div className="field"><label htmlFor="pr-namebn">{t("Name (Bangla)", "নাম (বাংলা)")}</label><input id="pr-namebn" className="input" value={form.nameBn} onChange={(e) => setForm({ ...form, nameBn: e.target.value })} placeholder="চিকেন বিরিয়ানি" /></div>
            <div className="field span-2"><label htmlFor="pr-desc">{t("Description (English)", "বিবরণ (ইংরেজি)")}</label><input id="pr-desc" className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="field span-2"><label htmlFor="pr-descbn">{t("Description (Bangla)", "বিবরণ (বাংলা)")}</label><input id="pr-descbn" className="input" value={form.descriptionBn} onChange={(e) => setForm({ ...form, descriptionBn: e.target.value })} /></div>
            <div className="field"><label htmlFor="pr-price">{t("Price (৳)", "দাম (৳)")}</label><input id="pr-price" className="input" inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d]/g, "") })} /></div>
            <div className="field"><label htmlFor="pr-stock">{t("Stock quantity", "স্টক সংখ্যা")}</label><input id="pr-stock" className="input" inputMode="numeric" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value.replace(/[^\d]/g, "") })} /></div>
            <div className="field"><label htmlFor="pr-cat">{t("Category", "ক্যাটাগরি")}</label><input id="pr-cat" className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Biryani / Sides / Drinks" /></div>
            <div className="field"><label htmlFor="pr-emoji">{t("Icon emoji", "আইকন ইমোজি")}</label><input id="pr-emoji" className="input" value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })} placeholder="🍛" /></div>
            <div className="field"><label htmlFor="pr-unit">{t("Unit (optional, English)", "একক (ঐচ্ছিক, ইংরেজি)")}</label><input id="pr-unit" className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="500g / 1 pc" /></div>
            <div className="field"><label htmlFor="pr-unitbn">{t("Unit (optional, Bangla)", "একক (ঐচ্ছিক, বাংলা)")}</label><input id="pr-unitbn" className="input" value={form.unitBn} onChange={(e) => setForm({ ...form, unitBn: e.target.value })} placeholder="৫০০ গ্রাম" /></div>
          </div>
          <div className="row-wrap">
            <label className="row small" style={{ gap: 8, cursor: "pointer" }}><input type="checkbox" checked={form.popular} onChange={(e) => setForm({ ...form, popular: e.target.checked })} style={{ width: 18, height: 18, accentColor: "var(--red)" }} /> {t("Show “Popular” badge", "“জনপ্রিয়” ব্যাজ দেখান")}</label>
            <label className="row small" style={{ gap: 8, cursor: "pointer" }}><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} style={{ width: 18, height: 18, accentColor: "var(--red)" }} /> {t("Visible to customers", "ক্রেতাদের কাছে দৃশ্যমান")}</label>
          </div>
          {error ? <p className="error-text" role="alert">{error}</p> : null}
          <div className="row-wrap">
            <button type="submit" className="btn btn-primary">{editing ? t("Save changes", "পরিবর্তন সেভ করুন") : t("Add item", "পণ্য যোগ করুন")}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)}>{t("Cancel", "বাতিল")}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
