"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Check, LockKeyhole, RefreshCcw, ShieldCheck, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate, formatTaka, ORDER_FLOW, ORDER_STATUS_LABELS } from "@/lib/format";
import { ApplicationBadge, ApplicationSteps, EmptyState, OrderStatusBadge } from "@/components/ui";
import type { OrderStatus, ServiceKey } from "@/lib/types";

const ADMIN_PASSCODE = "meera2026";
const SESSION_KEY = "meera-foodi-admin";

type AdminTab = "overview" | "orders" | "merchants" | "riders" | "custom" | "settings";

const serviceKeys: { key: ServiceKey; en: string; bn: string; emoji: string }[] = [
  { key: "food", en: "Food", bn: "খাবার", emoji: "🍽️" },
  { key: "grocery", en: "Grocery", bn: "গ্রোসারি", emoji: "🛒" },
  { key: "shop", en: "Shopping", bn: "কেনাকাটা", emoji: "🛍️" },
  { key: "pharmacy", en: "Pharmacy", bn: "ফার্মেসি", emoji: "💊" },
  { key: "ride", en: "Ride", bn: "রাইড", emoji: "🏍️" },
  { key: "parcel", en: "Parcel", bn: "পার্সেল", emoji: "📦" },
  { key: "custom", en: "Custom orders", bn: "কাস্টম অর্ডার", emoji: "✍️" },
];

export default function AdminPage() {
  const { state, advanceOrder, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const [unlocked, setUnlocked] = useState(false);
  const [checked, setChecked] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<AdminTab>("overview");

  useEffect(() => {
    try {
      setUnlocked(window.sessionStorage.getItem(SESSION_KEY) === "1");
    } catch {
      setUnlocked(false);
    }
    setChecked(true);
  }, []);

  const unlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (code === ADMIN_PASSCODE) {
      setUnlocked(true);
      setError("");
      try {
        window.sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        // ignore
      }
      notify(t("Admin panel unlocked", "অ্যাডমিন প্যানেল খুলেছে"));
    } else {
      setError(t("Incorrect passcode.", "পাসকোড ভুল হয়েছে।"));
    }
  };

  const lock = () => {
    setUnlocked(false);
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  };

  if (!checked) return <div className="page"><div className="container"><div className="card"><p className="muted">…</p></div></div></div>;

  if (!unlocked) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <form className="card lock-screen" style={{ margin: 0 }} onSubmit={unlock}>
            <div className="lock-icon" aria-hidden><LockKeyhole size={32} /></div>
            <div className="eyebrow">{t("Restricted area", "সীমাবদ্ধ এলাকা")}</div>
            <h1>{t("Admin panel", "অ্যাডমিন প্যানেল")}</h1>
            <p>{t("This area is for Meera Foodi operations staff only.", "এই অংশটি শুধু মীরা ফুডির অপারেশন্স টিমের জন্য।")}</p>
            <div className="field" style={{ width: "100%", maxWidth: 320, textAlign: "left" }}>
              <label htmlFor="admin-code">{t("Admin passcode", "অ্যাডমিন পাসকোড")}</label>
              <input id="admin-code" className="input" type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("Enter passcode", "পাসকোড লিখুন")} autoComplete="off" />
            </div>
            {error ? <p className="error-text" role="alert">{error}</p> : null}
            <button type="submit" className="btn btn-primary btn-lg">{t("Unlock admin panel", "অ্যাডমিন প্যানেল খুলুন")}</button>
            <p className="hint">
              {t("Admin access is protected. Never share the passcode with anyone.", "অ্যাডমিন অ্যাক্সেস সুরক্ষিত। পাসকোড কারও সঙ্গে শেয়ার করবেন না।")}
            </p>
            <Link href="/" className="link small">{t("Back to home", "হোমে ফিরুন")}</Link>
          </form>
        </div>
      </div>
    );
  }

  const orders = state.orders;
  const gmv = orders.filter((o) => o.status !== "cancelled").reduce((s, o) => s + o.total, 0);
  const activeOrders = orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length;
  const pendingMerchant = state.merchantApplication?.status === "pending";
  const pendingRider = state.riderApplication?.status === "pending";
  const pendingCustom = state.customRequests.filter((r) => r.status === "submitted").length;

  return (
    <div className="page">
      <div className="container">
        <div className="portal-head" style={{ background: "radial-gradient(80% 140% at 100% 0%, rgba(214,40,57,0.5) 0%, transparent 50%), linear-gradient(135deg, #1B1F2A, #0F131B)" }}>
          <div>
            <div className="eyebrow" style={{ color: "var(--amber)" }}>{t("Hidden route · /admin", "হিডেন রুট · /admin")}</div>
            <h1>{t("Meera Foodi Admin", "মীরা ফুডি অ্যাডমিন")}</h1>
            <p>{t("Operations overview, approvals, orders and platform settings.", "অপারেশন্স, অনুমোদন, অর্ডার ও প্ল্যাটফর্ম সেটিংস।")}</p>
          </div>
          <div className="row-wrap">
            <span className="badge" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}><ShieldCheck size={13} /> {t("Admin session", "অ্যাডমিন সেশন")}</span>
            <button type="button" className="btn btn-sm btn-amber" onClick={lock}>{t("Lock panel", "প্যানেল লক করুন")}</button>
          </div>
        </div>

        <div className="chips" style={{ marginBottom: 20 }}>
          {([
            ["overview", t("Overview", "ওভারভিউ")],
            ["orders", t("Orders", "অর্ডার")],
            ["merchants", `${t("Merchants", "মার্চেন্ট")}${pendingMerchant ? " ●" : ""}`],
            ["riders", `${t("Riders", "রাইডার")}${pendingRider ? " ●" : ""}`],
            ["custom", `${t("Custom requests", "কাস্টম রিকোয়েস্ট")}${pendingCustom ? ` (${pendingCustom})` : ""}`],
            ["settings", t("Services & settings", "সেবা ও সেটিংস")],
          ] as [AdminTab, string][]).map(([key, label]) => (
            <button key={key} type="button" className={`chip ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>

        {tab === "overview" ? (
          <div className="stack-lg">
            <div className="kpi-grid">
              <div className="kpi"><span>🧾 {t("Total orders", "মোট অর্ডার")}</span><b>{orders.length}</b><small>{activeOrders} {t("ongoing", "চলমান")}</small></div>
              <div className="kpi"><span>💰 {t("Order value (GMV)", "অর্ডার মূল্য (GMV)")}</span><b>{formatTaka(gmv)}</b><small>{t("Excludes cancelled", "বাতিল বাদে")}</small></div>
              <div className="kpi"><span>🏪 {t("Live shops", "চালু দোকান")}</span><b>{state.stores.filter((s) => s.id !== "pharma-life").length}</b><small>{state.stores.filter((s) => s.open).length} {t("open now", "এখন খোলা")}</small></div>
              <div className="kpi"><span>📱 {t("Wallet float", "ওয়ালেট ফ্লোট")}</span><b>{formatTaka(state.walletBalance)}</b><small>{t("User wallet", "ইউজার ওয়ালেট")}</small></div>
            </div>

            <div className="grid grid-2">
              <section className="card">
                <h3 style={{ marginBottom: 12 }}>{t("Needs attention", "আপনার নজর দরকার")}</h3>
                <div className="list-card" style={{ border: 0 }}>
                  <button type="button" className="list-row" onClick={() => setTab("merchants")}>
                    <span className="list-icon" aria-hidden>🏪</span>
                    <span className="grow"><b>{t("Merchant applications", "মার্চেন্ট আবেদন")}</b><small>{pendingMerchant ? t("1 pending review", "১টি পর্যালোচনার অপেক্ষায়") : t("Nothing pending", "কিছু বাকি নেই")}</small></span>
                    {pendingMerchant ? <span className="badge badge-amber">{t("Review", "দেখুন")}</span> : <Check size={17} color="#0B7A55" />}
                  </button>
                  <button type="button" className="list-row" onClick={() => setTab("riders")}>
                    <span className="list-icon" aria-hidden>🏍️</span>
                    <span className="grow"><b>{t("Rider applications", "রাইডার আবেদন")}</b><small>{pendingRider ? t("1 pending review", "১টি পর্যালোচনার অপেক্ষায়") : t("Nothing pending", "কিছু বাকি নেই")}</small></span>
                    {pendingRider ? <span className="badge badge-amber">{t("Review", "দেখুন")}</span> : <Check size={17} color="#0B7A55" />}
                  </button>
                  <button type="button" className="list-row" onClick={() => setTab("custom")}>
                    <span className="list-icon" aria-hidden>✍️</span>
                    <span className="grow"><b>{t("Custom requests awaiting quote", "কোটেশনের অপেক্ষায় কাস্টম রিকোয়েস্ট")}</b><small>{pendingCustom ? `${pendingCustom} ${t("waiting", "টি অপেক্ষমাণ")}` : t("Nothing pending", "কিছু বাকি নেই")}</small></span>
                    {pendingCustom ? <span className="badge badge-amber">{pendingCustom}</span> : <Check size={17} color="#0B7A55" />}
                  </button>
                  <button type="button" className="list-row" onClick={() => setTab("orders")}>
                    <span className="list-icon" aria-hidden>🧾</span>
                    <span className="grow"><b>{t("Ongoing orders", "চলমান অর্ডার")}</b><small>{activeOrders} {t("orders in progress", "টি অর্ডার চলছে")}</small></span>
                    <ArrowRight size={17} className="muted" />
                  </button>
                </div>
              </section>

              <section className="card">
                <h3 style={{ marginBottom: 12 }}>{t("Orders by shop", "দোকান অনুযায়ী অর্ডার")}</h3>
                {state.stores.filter((s) => orders.some((o) => o.storeId === s.id)).map((s) => {
                  const list = orders.filter((o) => o.storeId === s.id);
                  const value = list.filter((o) => o.status !== "cancelled").reduce((n, o) => n + o.total, 0);
                  return (
                    <div key={s.id} className="summary-row">
                      <span>{s.emoji} {pick(locale, s.name, s.nameBn)} <span className="muted">({list.length})</span></span>
                      <span className="bold">{formatTaka(value)}</span>
                    </div>
                  );
                })}
                {orders.length === 0 ? <p className="small muted">{t("No orders yet.", "এখনো কোনো অর্ডার নেই।")}</p> : null}
              </section>
            </div>

            <div className="alert alert-info small">
              <span aria-hidden>ℹ️</span>
              <div>{t("This admin panel works on the data stored on this device. Server-side roles, audit logs, payouts and reporting arrive with the online backend.", "এই অ্যাডমিন প্যানেল এই ডিভাইসে থাকা ডেটার উপর চলে। অনলাইন ব্যাকএন্ডের সাথে সার্ভার-সাইড রোল, অডিট লগ, পেআউট ও রিপোর্টিং আসবে।")}</div>
            </div>
          </div>
        ) : null}

        {tab === "orders" ? (
          <section>
            <h2 style={{ marginBottom: 12 }}>{t("All orders", "সব অর্ডার")} ({orders.length})</h2>
            {orders.length === 0 ? (
              <div className="card"><EmptyState emoji="🧾" title={t("No orders yet", "এখনো কোনো অর্ডার নেই")} /></div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>{t("Order", "অর্ডার")}</th><th>{t("Shop", "দোকান")}</th><th>{t("Customer", "ক্রেতা")}</th><th>{t("Total", "মোট")}</th><th>{t("Status", "স্ট্যাটাস")}</th><th>{t("Advance", "পরের ধাপ")}</th></tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => {
                      const idx = ORDER_FLOW.indexOf(order.status);
                      const next = idx >= 0 && idx < ORDER_FLOW.length - 1 && order.status === "delivered" ? null : idx >= 0 && idx < ORDER_FLOW.length - 1 ? ORDER_FLOW[idx + 1] : null;
                      const info = ORDER_STATUS_LABELS[order.status];
                      return (
                        <tr key={order.id}>
                          <td><b>{order.id}</b><div className="tiny muted">{formatDate(order.createdAt, locale)}</div></td>
                          <td>{pick(locale, order.storeName, order.storeNameBn)}</td>
                          <td>{order.phone}<div className="tiny muted">{order.address}</div></td>
                          <td><b>{formatTaka(order.total)}</b></td>
                          <td><OrderStatusBadge status={order.status} locale={locale} /></td>
                          <td>
                            {next && order.status !== "delivered" && order.status !== "cancelled" ? (
                              <button type="button" className="btn btn-sm" onClick={() => { const res = advanceOrder(order.id, next as OrderStatus); notify(res.message, res.ok ? "success" : "error"); }}>
                                {pick(locale, ORDER_STATUS_LABELS[next].en, ORDER_STATUS_LABELS[next].bn)} <ArrowRight size={14} />
                              </button>
                            ) : (
                              <span className="tiny muted">{pick(locale, info.en, info.bn)}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : null}

        {tab === "merchants" ? <MerchantReview /> : null}
        {tab === "riders" ? <RiderReview /> : null}
        {tab === "custom" ? <CustomReview /> : null}
        {tab === "settings" ? <PlatformSettings /> : null}
      </div>
    </div>
  );
}

function MerchantReview() {
  const { state, reviewMerchantApplication, resetDemoData, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const app = state.merchantApplication;

  if (!app) {
    return (
      <div className="card">
        <EmptyState emoji="🏪" title={t("No merchant applications yet", "এখনো কোনো মার্চেন্ট আবেদন নেই")} text={t("Ask a shop owner to sign up and apply from /merchant. Their application will appear here for review.", "দোকান মালিককে /merchant থেকে আবেদন করতে বলুন। আবেদন এখানে পর্যালোচনার জন্য দেখাবে।")} action={<Link href="/merchant/" className="btn btn-primary btn-sm">{t("Open merchant portal", "মার্চেন্ট পোর্টাল খুলুন")}</Link>} />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="row-between" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div className="eyebrow">{t("Merchant application", "মার্চেন্ট আবেদন")}</div>
          <h2>{app.storeName}</h2>
          <div className="small muted">{t("Submitted", "জমা")}: {formatDate(app.submittedAt, locale)} · {app.id}</div>
        </div>
        <ApplicationBadge status={app.status} locale={locale} />
      </div>
      <ApplicationSteps status={app.status} locale={locale} />
      <div className="form-grid mt-2">
        <div><div className="label">{t("Owner", "মালিক")}</div><div className="small">{app.ownerName}</div></div>
        <div><div className="label">{t("Phone", "ফোন")}</div><div className="small">{app.phone}</div></div>
        <div><div className="label">{t("Shop type", "দোকানের ধরন")}</div><div className="small">{app.type}</div></div>
        <div><div className="label">{t("Address", "ঠিকানা")}</div><div className="small">{app.address}</div></div>
        <div><div className="label">NID</div><div className="small">{app.nid}</div></div>
        <div><div className="label">{t("Trade licence", "ট্রেড লাইসেন্স")}</div><div className="small">{app.tradeLicense}</div></div>
        <div><div className="label">{t("Payout number", "পেআউট নম্বর")}</div><div className="small">{app.payoutNumber}</div></div>
        {app.reason ? <div><div className="label">{t("Rejection reason", "প্রত্যাখ্যানের কারণ")}</div><div className="small">{app.reason}</div></div> : null}
      </div>
      {app.status === "pending" ? (
        <div className="row-wrap mt-3">
          <button type="button" className="btn btn-primary" onClick={() => { const res = reviewMerchantApplication(app.id, "approved"); notify(res.message, res.ok ? "success" : "error"); }}>
            <Check size={17} /> {t("Approve shop — create store & unlock portal", "অনুমোদন করুন — দোকান তৈরি ও পোর্টাল চালু")}
          </button>
          <button type="button" className="btn btn-danger" onClick={() => { const reason = window.prompt(t("Reason for rejection (shown to the applicant):", "প্রত্যাখ্যানের কারণ (আবেদনকারী দেখবেন):"), t("Documents could not be verified", "ডকুমেন্ট যাচাই করা যায়নি")); if (reason !== null) { const res = reviewMerchantApplication(app.id, "rejected", reason || undefined); notify(res.message, res.ok ? "info" : "error"); } }}>
            <X size={17} /> {t("Reject", "প্রত্যাখ্যান")}
          </button>
        </div>
      ) : app.status === "approved" ? (
        <p className="small muted mt-3">✓ {t("Approved — the merchant portal is unlocked and the shop is live in the store list.", "অনুমোদিত — মার্চেন্ট পোর্টাল চালু এবং দোকানটি তালিকায় দেখা যাচ্ছে।")} {app.storeId ? <Link href={`/store/?id=${app.storeId}`} className="link">{t("View shop", "দোকান দেখুন")}</Link> : null}</p>
      ) : (
        <div className="row-wrap mt-3">
          <button type="button" className="btn btn-sm" onClick={() => { if (window.confirm(t("Reset all app data so the applicant can apply again?", "আবেদনকারী আবার আবেদন করতে সব অ্যাপ ডেটা রিসেট করবেন?"))) { resetDemoData(); notify(t("App data reset", "অ্যাপ ডেটা রিসেট হয়েছে"), "info"); } }}>
            <RefreshCcw size={15} /> {t("Reset app data for a fresh application", "নতুন আবেদনের জন্য অ্যাপ ডেটা রিসেট")}
          </button>
        </div>
      )}
    </div>
  );
}

function RiderReview() {
  const { state, reviewRiderApplication, resetDemoData, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const app = state.riderApplication;

  if (!app) {
    return (
      <div className="card">
        <EmptyState emoji="🏍️" title={t("No rider applications yet", "এখনো কোনো রাইডার আবেদন নেই")} text={t("Riders apply from /rider. Applications appear here for verification.", "রাইডাররা /rider থেকে আবেদন করেন। আবেদন এখানে যাচাইয়ের জন্য দেখাবে।")} action={<Link href="/rider/" className="btn btn-primary btn-sm">{t("Open rider portal", "রাইডার পোর্টাল খুলুন")}</Link>} />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="row-between" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div className="eyebrow">{t("Rider application", "রাইডার আবেদন")}</div>
          <h2>{app.fullName}</h2>
          <div className="small muted">{t("Submitted", "জমা")}: {formatDate(app.submittedAt, locale)} · {app.id}</div>
        </div>
        <ApplicationBadge status={app.status} locale={locale} />
      </div>
      <ApplicationSteps status={app.status} locale={locale} />
      <div className="form-grid mt-2">
        <div><div className="label">{t("Phone", "ফোন")}</div><div className="small">{app.phone}</div></div>
        <div><div className="label">{t("Vehicle", "গাড়ি")}</div><div className="small">{app.vehicleType} · {app.vehicleNumber}</div></div>
        <div><div className="label">NID</div><div className="small">{app.nid}</div></div>
        <div><div className="label">{t("Driving licence", "ড্রাইভিং লাইসেন্স")}</div><div className="small">{app.license}</div></div>
        {app.reason ? <div><div className="label">{t("Rejection reason", "প্রত্যাখ্যানের কারণ")}</div><div className="small">{app.reason}</div></div> : null}
      </div>
      {app.status === "pending" ? (
        <div className="row-wrap mt-3">
          <button type="button" className="btn btn-primary" onClick={() => { const res = reviewRiderApplication(app.id, "approved"); notify(res.message, res.ok ? "success" : "error"); }}>
            <Check size={17} /> {t("Approve rider — unlock portal", "রাইডার অনুমোদন — পোর্টাল চালু")}
          </button>
          <button type="button" className="btn btn-danger" onClick={() => { const reason = window.prompt(t("Reason for rejection (shown to the applicant):", "প্রত্যাখ্যানের কারণ (আবেদনকারী দেখবেন):"), t("Documents could not be verified", "ডকুমেন্ট যাচাই করা যায়নি")); if (reason !== null) { const res = reviewRiderApplication(app.id, "rejected", reason || undefined); notify(res.message, res.ok ? "info" : "error"); } }}>
            <X size={17} /> {t("Reject", "প্রত্যাখ্যান")}
          </button>
        </div>
      ) : app.status === "approved" ? (
        <p className="small muted mt-3">✓ {t("Approved — the rider portal is unlocked for this rider.", "অনুমোদিত — এই রাইডারের পোর্টাল চালু হয়েছে।")}</p>
      ) : (
        <div className="row-wrap mt-3">
          <button type="button" className="btn btn-sm" onClick={() => { if (window.confirm(t("Reset all app data so the applicant can apply again?", "আবেদনকারী আবার আবেদন করতে সব অ্যাপ ডেটা রিসেট করবেন?"))) { resetDemoData(); notify(t("App data reset", "অ্যাপ ডেটা রিসেট হয়েছে"), "info"); } }}>
            <RefreshCcw size={15} /> {t("Reset app data for a fresh application", "নতুন আবেদনের জন্য অ্যাপ ডেটা রিসেট")}
          </button>
        </div>
      )}
    </div>
  );
}

function CustomReview() {
  const { state, updateCustomRequest, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [quotes, setQuotes] = useState<Record<string, string>>({});

  if (state.customRequests.length === 0) {
    return (
      <div className="card">
        <EmptyState emoji="✍️" title={t("No custom requests yet", "এখনো কোনো কাস্টম রিকোয়েস্ট নেই")} text={t("Requests submitted from /custom will appear here so you can send quotes.", "/custom থেকে জমা দেওয়া রিকোয়েস্ট এখানে দেখাবে, আপনি কোটেশন পাঠাতে পারবেন।")} action={<Link href="/custom/" className="btn btn-primary btn-sm">{t("Open custom request form", "কাস্টম রিকোয়েস্ট ফর্ম খুলুন")}</Link>} />
      </div>
    );
  }

  return (
    <div className="stack-sm">
      {state.customRequests.map((r) => (
        <article key={r.id} className="card order-card">
          <div className="order-head">
            <div>
              <div className="row-wrap"><h3>{r.id} · {r.title}</h3><span className={`badge ${r.status === "submitted" ? "badge-amber" : r.status === "quoted" ? "badge-blue" : r.status === "cancelled" ? "badge-red" : "badge-green"}`}>{r.status}</span></div>
              <p className="small muted mt-1">{formatDate(r.createdAt, locale)} · {r.phone} · 📍 {r.address}</p>
            </div>
            <div className="price">{t("Budget", "বাজেট")} {formatTaka(r.budget)}</div>
          </div>
          <p className="small">{r.details}</p>
          {r.status === "submitted" ? (
            <div className="row-wrap">
              <input className="input" style={{ maxWidth: 180 }} inputMode="numeric" placeholder={t("Quote in ৳", "কোটেশন ৳")} value={quotes[r.id] ?? ""} onChange={(e) => setQuotes({ ...quotes, [r.id]: e.target.value.replace(/[^\d]/g, "") })} aria-label={t("Quote amount", "কোটেশনের পরিমাণ")} />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => {
                const q = Number(quotes[r.id]);
                if (!Number.isFinite(q) || q < 1) { notify(t("Enter a quote amount first", "আগে কোটেশনের পরিমাণ লিখুন"), "error"); return; }
                updateCustomRequest(r.id, { quote: Math.round(q), status: "quoted" });
                notify(t("Quote sent to the customer", "ক্রেতাকে কোটেশন পাঠানো হয়েছে"));
              }}>{t("Send quote", "কোটেশন পাঠান")}</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => { updateCustomRequest(r.id, { status: "cancelled" }); notify(t("Request cancelled", "রিকোয়েস্ট বাতিল"), "info"); }}>{t("Cancel request", "বাতিল করুন")}</button>
            </div>
          ) : null}
          {r.status === "quoted" ? <div className="small">{t("Quote sent", "কোটেশন পাঠানো হয়েছে")}: <b>{formatTaka(r.quote ?? 0)}</b> — {t("waiting for customer to accept", "ক্রেতার গ্রহণের অপেক্ষায়")}</div> : null}
          {r.status === "accepted" ? (
            <div className="row-wrap">
              <span className="badge badge-green">{t("Customer accepted", "ক্রেতা গ্রহণ করেছেন")} · {formatTaka(r.quote ?? 0)}</span>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => { updateCustomRequest(r.id, { status: "completed" }); notify(t("Marked as completed", "সম্পন্ন হিসেবে চিহ্নিত")); }}>{t("Mark completed", "সম্পন্ন করুন")}</button>
            </div>
          ) : null}
          {r.status === "completed" ? <div className="small muted">✓ {t("Completed", "সম্পন্ন")} · {t("Quote", "কোটেশন")} {formatTaka(r.quote ?? 0)}</div> : null}
        </article>
      ))}
    </div>
  );
}

function PlatformSettings() {
  const { state, updateSettings, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const s = state.settings;
  const [form, setForm] = useState({
    commissionPct: String(s.commissionPct), deliveryBaseFee: String(s.deliveryBaseFee),
    perKmFee: String(s.perKmFee), riderPerKmFee: String(s.riderPerKmFee),
    appVersion: s.appVersion, forceUpdate: s.forceUpdate, maintenanceMode: s.maintenanceMode,
  });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const commission = Math.max(0, Math.min(40, Number(form.commissionPct) || 0));
    updateSettings({
      commissionPct: commission,
      deliveryBaseFee: Math.max(0, Number(form.deliveryBaseFee) || 0),
      perKmFee: Math.max(0, Number(form.perKmFee) || 0),
      riderPerKmFee: Math.max(0, Number(form.riderPerKmFee) || 0),
      appVersion: form.appVersion.trim() || "1.0.0",
      forceUpdate: form.forceUpdate,
      maintenanceMode: form.maintenanceMode,
    });
    notify(t("Settings saved", "সেটিংস সেভ হয়েছে"));
  };

  return (
    <div className="grid grid-2" style={{ alignItems: "start" }}>
      <form className="card stack" onSubmit={save}>
        <h3>{t("Platform settings", "প্ল্যাটফর্ম সেটিংস")}</h3>
        <div className="form-grid">
          <div className="field"><label htmlFor="s-comm">{t("Commission (%)", "কমিশন (%)")}</label><input id="s-comm" className="input" inputMode="numeric" value={form.commissionPct} onChange={(e) => setForm({ ...form, commissionPct: e.target.value.replace(/[^\d.]/g, "") })} /></div>
          <div className="field"><label htmlFor="s-base">{t("Delivery base fee (৳)", "ডেলিভারি বেস ফি (৳)")}</label><input id="s-base" className="input" inputMode="numeric" value={form.deliveryBaseFee} onChange={(e) => setForm({ ...form, deliveryBaseFee: e.target.value.replace(/[^\d]/g, "") })} /></div>
          <div className="field"><label htmlFor="s-km">{t("Per km fee (৳)", "প্রতি কিমি ফি (৳)")}</label><input id="s-km" className="input" inputMode="numeric" value={form.perKmFee} onChange={(e) => setForm({ ...form, perKmFee: e.target.value.replace(/[^\d]/g, "") })} /></div>
          <div className="field"><label htmlFor="s-rkm">{t("Rider per km payout (৳)", "রাইডার প্রতি কিমি পেআউট (৳)")}</label><input id="s-rkm" className="input" inputMode="numeric" value={form.riderPerKmFee} onChange={(e) => setForm({ ...form, riderPerKmFee: e.target.value.replace(/[^\d]/g, "") })} /></div>
          <div className="field"><label htmlFor="s-ver">{t("App version", "অ্যাপ ভার্সন")}</label><input id="s-ver" className="input" value={form.appVersion} onChange={(e) => setForm({ ...form, appVersion: e.target.value })} /></div>
        </div>
        <label className="row small" style={{ gap: 8, cursor: "pointer" }}><input type="checkbox" checked={form.maintenanceMode} onChange={(e) => setForm({ ...form, maintenanceMode: e.target.checked })} style={{ width: 18, height: 18, accentColor: "var(--red)" }} /> {t("Maintenance mode (pauses new orders and ride bookings)", "রক্ষণাবেক্ষণ মোড (নতুন অর্ডার ও রাইড বুকিং বন্ধ)")}</label>
        <label className="row small" style={{ gap: 8, cursor: "pointer" }}><input type="checkbox" checked={form.forceUpdate} onChange={(e) => setForm({ ...form, forceUpdate: e.target.checked })} style={{ width: 18, height: 18, accentColor: "var(--red)" }} /> {t("Force mobile app update (flag for mobile clients)", "মোবাইল অ্যাপ আপডেট বাধ্যতামূলক (মোবাইল ক্লায়েন্টের জন্য ফ্ল্যাগ)")}</label>
        <div><button type="submit" className="btn btn-primary">{t("Save settings", "সেটিংস সেভ করুন")}</button></div>
        <p className="hint">{t("Saved settings are stored in this browser. Commission and payout values are used in merchant/rider dashboards; live delivery pricing will be recalculated by the API server in production.", "সেভ করা সেটিংস এই ব্রাউজারে থাকে। কমিশন ও পেআউটের মান মার্চেন্ট/রাইডার ড্যাশবোর্ডে ব্যবহৃত হয়; প্রোডাকশনে লাইভ ডেলিভারি প্রাইসিং API সার্ভার হিসাব করবে।")}</p>
      </form>

      <div className="card stack">
        <h3>{t("Service switches", "সেবা চালু/বন্ধ")}</h3>
        <p className="small muted">{t("Turn a service off to hide it from the home page, search and booking forms. Existing orders are not affected.", "কোনো সেবা বন্ধ করলে হোম পেজ, সার্চ ও বুকিং ফর্ম থেকে লুকিয়ে যাবে। আগের অর্ডারে প্রভাব পড়বে না।")}</p>
        <div className="list-card">
          {serviceKeys.map((sk) => {
            const on = s.enabledServices[sk.key] !== false;
            return (
              <div key={sk.key} className="list-row">
                <span className="list-icon" aria-hidden>{sk.emoji}</span>
                <span className="grow"><b>{pick(locale, sk.en, sk.bn)}</b><small>{on ? t("Visible to customers", "ক্রেতাদের কাছে দৃশ্যমান") : t("Hidden", "লুকানো")}</small></span>
                <button type="button" className={`switch ${on ? "on" : ""}`} aria-label={`${t("Toggle", "চালু/বন্ধ")} ${sk.en}`} aria-pressed={on} onClick={() => { updateSettings({ enabledServices: { ...s.enabledServices, [sk.key]: !on } }); notify(t(`${sk.en} ${on ? "disabled" : "enabled"}`, `${pick(locale, sk.en, sk.bn)} ${on ? "বন্ধ" : "চালু"} হয়েছে`), "info"); }} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
