"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Bike, CheckCircle2, MapPin, Power, Star, Wallet } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate, formatTaka, ORDER_STATUS_LABELS, VEHICLE_INFO } from "@/lib/format";
import { trackCodeOf } from "@/lib/livemap";
import { RiderGpsPanel } from "@/components/RiderGps";
import { ApplicationBadge, ApplicationSteps, EmptyState, OrderStatusBadge, PaymentBadge, RideStatusBadge } from "@/components/ui";
import type { Order, OrderStatus, Parcel, Ride, RideStatus, VehicleType } from "@/lib/types";

const ORDER_NEXT: Partial<Record<OrderStatus, { next: OrderStatus; en: string; bn: string }>> = {
  rider_assigned: { next: "rider_at_store", en: "Reached the shop", bn: "দোকানে পৌঁছেছি" },
  rider_at_store: { next: "picked_up", en: "Picked up the order", bn: "অর্ডার তুলে নিয়েছি" },
  picked_up: { next: "on_the_way", en: "Start riding to customer", bn: "ক্রেতার দিকে রওনা" },
  on_the_way: { next: "arrived", en: "Reached the customer", bn: "ক্রেতার কাছে পৌঁছেছি" },
  arrived: { next: "delivered", en: "Complete delivery", bn: "ডেলিভারি সম্পন্ন করুন" },
};

const RIDE_NEXT: Partial<Record<RideStatus, { next: RideStatus; en: string; bn: string }>> = {
  accepted: { next: "arriving", en: "Start heading to pickup", bn: "পিকআপের দিকে রওনা" },
  arriving: { next: "arrived", en: "Arrived at pickup", bn: "পিকআপে পৌঁছেছি" },
  arrived: { next: "started", en: "Start trip (OTP verified)", bn: "ট্রিপ শুরু (OTP যাচাই)" },
  started: { next: "completed", en: "Complete trip", bn: "ট্রিপ শেষ করুন" },
  completed: { next: "paid", en: "Payment received", bn: "পেমেন্ট পেয়েছি" },
};

const PARCEL_NEXT: Partial<Record<OrderStatus, { next: OrderStatus; en: string; bn: string }>> = {
  rider_assigned: { next: "picked_up", en: "Picked up parcel", bn: "পার্সেল তুলে নিয়েছি" },
  picked_up: { next: "on_the_way", en: "Start riding to drop-off", bn: "গন্তব্যের দিকে রওনা" },
  on_the_way: { next: "delivered", en: "Deliver parcel", bn: "পার্সেল পৌঁছে দিন" },
};

export default function RiderPage() {
  const { state, hydrated, authed } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const app = state.riderApplication;

  if (!hydrated) {
    return <div className="page"><div className="container"><div className="card"><p className="muted">{t("Loading rider portal…", "রাইডার পোর্টাল লোড হচ্ছে…")}</p></div></div></div>;
  }

  if (!authed) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card lock-screen" style={{ margin: 0 }}>
            <div className="lock-icon" aria-hidden>🏍️</div>
            <div className="eyebrow">{t("Rider portal", "রাইডার পোর্টাল")}</div>
            <h1>{t("Log in to open your rider portal", "রাইডার পোর্টাল খুলতে লগইন করুন")}</h1>
            <p>{t("The portal unlocks after you log in and an admin approves your rider application.", "লগইন করে আবেদন করলে এবং অ্যাডমিন অনুমোদন করলে পোর্টাল চালু হবে।")}</p>
            <div className="row-wrap" style={{ justifyContent: "center" }}>
              <Link href="/login/?next=/rider/" className="btn btn-primary btn-lg">{t("Log in to apply", "লগইন করে আবেদন করুন")}</Link>
              <Link href="/" className="btn btn-ghost">{t("Back to home", "হোমে ফিরুন")}</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!app || app.status === "rejected") return <RiderApply rejectedReason={app?.status === "rejected" ? app.reason : undefined} />;
  if (app.status === "pending") {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card">
            <div className="row-between" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div className="eyebrow">{t("Rider portal", "রাইডার পোর্টাল")}</div>
                <h1 style={{ fontSize: "clamp(24px,3.2vw,32px)" }}>{t("Application under review", "আবেদন পর্যালোচনার অপেক্ষায়")}</h1>
                <p className="muted mt-1">{t("We are verifying your NID and driving licence details.", "আমরা আপনার এনআইডি ও ড্রাইভিং লাইসেন্স যাচাই করছি।")}</p>
              </div>
              <ApplicationBadge status={app.status} locale={locale} />
            </div>
            <ApplicationSteps status={app.status} locale={locale} />
            <div className="card card-pad-sm card-flat mt-2" style={{ background: "var(--surface-2)" }}>
              <b>{app.fullName}</b>
              <div className="small muted">{app.phone} · {pick(locale, VEHICLE_INFO[app.vehicleType].en, VEHICLE_INFO[app.vehicleType].bn)} · {app.vehicleNumber}</div>
              <div className="small muted mt-1">{t("Submitted", "জমা হয়েছে")}: {formatDate(app.submittedAt, locale)}</div>
            </div>
            <div className="alert alert-info mt-3">
              <span aria-hidden>ℹ️</span>
              <div>{t("Our team reviews your application from the admin panel. The portal unlocks automatically after approval.", "আমাদের টিম অ্যাডমিন প্যানেল থেকে আবেদন যাচাই করে। অনুমোদনের সাথেই পোর্টাল চালু হবে।")}</div>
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

  return <RiderWorkspace />;
}

function RiderApply({ rejectedReason }: { rejectedReason?: string }) {
  const { state, submitRiderApplication, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [form, setForm] = useState({
    fullName: state.profile.name, phone: state.profile.phone, vehicleType: "bike" as VehicleType,
    vehicleNumber: "", nid: "", license: "",
  });
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (form.fullName.trim().length < 3) return setError(t("Enter your full name.", "পুরো নাম লিখুন।"));
    if (form.phone.replace(/\D/g, "").length < 11) return setError(t("Enter a valid 11-digit phone number.", "সঠিক ১১ ডিজিটের ফোন নম্বর দিন।"));
    if (form.vehicleNumber.trim().length < 4) return setError(t("Enter your vehicle registration / plate number.", "গাড়ির রেজিস্ট্রেশন / প্লেট নম্বর লিখুন।"));
    if (form.nid.trim().length < 10) return setError(t("Enter your NID number.", "এনআইডি নম্বর লিখুন।"));
    if (form.license.trim().length < 4) return setError(t("Enter your driving licence number.", "ড্রাইভিং লাইসেন্স নম্বর লিখুন।"));
    const res = submitRiderApplication({
      fullName: form.fullName.trim(), phone: form.phone.trim(), vehicleType: form.vehicleType,
      vehicleNumber: form.vehicleNumber.trim(), nid: form.nid.trim(), license: form.license.trim(),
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
            <h1>{t("Rider application submitted!", "রাইডার আবেদন জমা হয়েছে!")}</h1>
            <p>{t("Our team will verify your documents. You will be notified once approved.", "আমাদের টিম ডকুমেন্ট যাচাই করবে। অনুমোদন হলে জানানো হবে।")}</p>
            <Link href="/rider/" className="btn btn-primary">{t("View application status", "আবেদনের অবস্থা দেখুন")}</Link>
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
              <div className="eyebrow">{t("Rider portal", "রাইডার পোর্টাল")}</div>
              <h1 style={{ fontSize: "clamp(24px,3.2vw,32px)" }}>{t("Become a Meera Foodi rider", "মীরা ফুডি রাইডার হোন")}</h1>
              <p className="muted mt-1">{t("Deliver food, parcels and rides on your own schedule. The portal unlocks after approval.", "নিজের সময়মতো খাবার, পার্সেল ও রাইড ডেলিভারি করুন। অনুমোদনের পর পোর্টাল চালু হবে।")}</p>
            </div>
            {rejectedReason ? (
              <div className="alert alert-danger">
                <span aria-hidden>❌</span>
                <div><b>{t("Previous application was rejected.", "আগের আবেদন প্রত্যাখ্যাত হয়েছে।")}</b> {t("Reason", "কারণ")}: {rejectedReason}. {t("You can correct the details and apply again.", "তথ্য ঠিক করে আবার আবেদন করতে পারেন।")}</div>
              </div>
            ) : null}
            <ApplicationSteps status="none" locale={locale} />
            <div className="choice-grid">
              {(Object.keys(VEHICLE_INFO) as VehicleType[]).map((v) => (
                <button key={v} type="button" className={`choice ${form.vehicleType === v ? "active" : ""}`} onClick={() => setForm({ ...form, vehicleType: v })} aria-pressed={form.vehicleType === v}>
                  <span className="em" aria-hidden>{VEHICLE_INFO[v].emoji}</span>
                  <span><b>{pick(locale, VEHICLE_INFO[v].en, VEHICLE_INFO[v].bn)}</b><span>{t("Up to", "সর্বোচ্চ")} {VEHICLE_INFO[v].seats} {t("passengers / parcels", "জন / পার্সেল")}</span></span>
                </button>
              ))}
            </div>
            <div className="form-grid">
              <div className="field"><label htmlFor="r-name">{t("Full name", "পুরো নাম")}</label><input id="r-name" className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
              <div className="field"><label htmlFor="r-phone">{t("Mobile number", "মোবাইল নম্বর")}</label><input id="r-phone" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" /></div>
              <div className="field"><label htmlFor="r-vehicle">{t("Vehicle number", "গাড়ির নম্বর")}</label><input id="r-vehicle" className="input" value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })} placeholder="Dhaka Metro-HA-12-3456" /></div>
              <div className="field"><label htmlFor="r-nid">{t("NID number", "এনআইডি নম্বর")}</label><input id="r-nid" className="input" value={form.nid} onChange={(e) => setForm({ ...form, nid: e.target.value })} inputMode="numeric" /></div>
              <div className="field span-2"><label htmlFor="r-license">{t("Driving licence number", "ড্রাইভিং লাইসেন্স নম্বর")}</label><input id="r-license" className="input" value={form.license} onChange={(e) => setForm({ ...form, license: e.target.value })} /></div>
            </div>
            {error ? <p className="error-text" role="alert">{error}</p> : null}
            <button type="submit" className="btn btn-primary btn-lg">{t("Submit application", "আবেদন জমা দিন")}</button>
            <p className="hint">{t("Document uploads are coming soon. For now, enter the document numbers.", "ডকুমেন্ট আপলোড শীঘ্রই আসছে। এখন নম্বরগুলো লিখুন।")}</p>
          </form>

          <aside className="stack">
            <div className="card card-dark">
              <h3 style={{ marginBottom: 10 }}>{t("Why ride with Meera Foodi?", "কেন মীরা ফুডির সাথে রাইড করবেন?")}</h3>
              <ul className="stack-sm small" style={{ color: "rgba(255,255,255,0.84)" }}>
                <li>✓ {t("Delivery orders, parcels and passenger rides in one app", "এক অ্যাপে ডেলিভারি, পার্সেল ও যাত্রীবাহী রাইড")}</li>
                <li>✓ {t("Go online/offline whenever you want", "যখন খুশি অনলাইন/অফলাইন হোন")}</li>
                <li>✓ {t("See pickup, drop-off and fare before accepting", "নেওয়ার আগেই পিকআপ, গন্তব্য ও ভাড়া দেখুন")}</li>
                <li>✓ {t("Ratings and completed trips on your profile", "প্রোফাইলে রেটিং ও সম্পন্ন ট্রিপের হিসাব")}</li>
              </ul>
            </div>
            <div className="alert alert-info small">
              <span aria-hidden>🧪</span>
              <div>{t("After submitting, our team verifies your documents from the admin panel.", "জমা দেওয়ার পর আমাদের টিম অ্যাডমিন প্যানেল থেকে ডকুমেন্ট যাচাই করে।")}</div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function RiderWorkspace() {
  const { state, advanceOrder, advanceRide, advanceParcel, setRiderOnline, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const app = state.riderApplication!;
  const online = state.riderOnline;

  const availableOrders = state.orders.filter((o) => o.status === "ready");
  const myOrders = state.orders.filter((o) => ["rider_assigned", "rider_at_store", "picked_up", "on_the_way", "arrived"].includes(o.status));
  const availableRides = state.rides.filter((r) => r.status === "searching");
  const myRides = state.rides.filter((r) => ["accepted", "arriving", "arrived", "started", "completed"].includes(r.status));
  const availableParcels = state.parcels.filter((p) => ["placed", "store_confirmed"].includes(p.status));
  const myParcels = state.parcels.filter((p) => ["rider_assigned", "picked_up", "on_the_way"].includes(p.status));

  const completedCount = state.riderCompleted + state.orders.filter((o) => o.status === "delivered" && o.riderName === app.fullName).length;
  const rideEarnings = state.rides.filter((r) => r.riderName === app.fullName && ["completed", "paid", "rated"].includes(r.status)).reduce((s, r) => s + Math.round(r.fare * 0.8), 0);
  const orderEarnings = state.orders.filter((o) => o.status === "delivered" && o.riderName === app.fullName).length * 45 + state.parcels.filter((p) => p.status === "delivered" && p.riderName === app.fullName).length * 50;
  const earnings = rideEarnings + orderEarnings;

  const requireOnline = () => {
    if (!online) {
      notify(t("Go online first to accept tasks", "টাস্ক নিতে আগে অনলাইন হোন"), "error");
      return false;
    }
    return true;
  };

  const acceptOrder = (order: Order) => {
    if (!requireOnline()) return;
    const res = advanceOrder(order.id, "rider_assigned", { riderName: app.fullName });
    notify(res.message, res.ok ? "success" : "error");
  };
  const acceptRide = (ride: Ride) => {
    if (!requireOnline()) return;
    const res = advanceRide(ride.id, "accepted", { riderName: app.fullName });
    notify(res.ok ? t("Ride accepted — head to the pickup point", "রাইড নেওয়া হয়েছে — পিকআপের দিকে যান") : res.message, res.ok ? "success" : "error");
  };
  const acceptParcel = (parcel: Parcel) => {
    if (!requireOnline()) return;
    const res = advanceParcel(parcel.id, "rider_assigned", { riderName: app.fullName });
    notify(res.message, res.ok ? "success" : "error");
  };

  const totalActive = myOrders.length + myRides.length + myParcels.length;

  /* Active tasks whose live tracking code can be shared from the GPS panel (falls back to the booking id). */
  const gpsTasks = [
    ...myOrders.map((o) => ({ code: trackCodeOf(o), kind: "order" as const, label: `${o.id} · ${pick(locale, ORDER_STATUS_LABELS[o.status].en, ORDER_STATUS_LABELS[o.status].bn)}`, status: o.status })),
    ...myRides.map((r) => ({ code: trackCodeOf(r), kind: "ride" as const, label: `${r.id} · ${pick(locale, VEHICLE_INFO[r.vehicle].en, VEHICLE_INFO[r.vehicle].bn)}`, status: r.status })),
    ...myParcels.map((p) => ({ code: trackCodeOf(p), kind: "parcel" as const, label: `${p.id} · ${pick(locale, ORDER_STATUS_LABELS[p.status].en, ORDER_STATUS_LABELS[p.status].bn)}`, status: p.status })),
  ];

  return (
    <div className="page">
      <div className="container">
        <div className="portal-head">
          <div className="row" style={{ gap: 16 }}>
            <span style={{ width: 58, height: 58, borderRadius: 18, background: "linear-gradient(135deg,#F4A300,#D62839)", display: "grid", placeItems: "center", fontSize: 28, color: "#fff" }} aria-hidden><Bike size={30} /></span>
            <div>
              <div className="eyebrow" style={{ color: "var(--amber)" }}>{t("Rider portal", "রাইডার পোর্টাল")}</div>
              <h1>{app.fullName}</h1>
              <p>{pick(locale, VEHICLE_INFO[app.vehicleType].en, VEHICLE_INFO[app.vehicleType].bn)} · {app.vehicleNumber} · ⭐ {state.riderRating}</p>
            </div>
          </div>
          <div className="row">
            <span className="badge" style={{ background: online ? "rgba(126,227,188,0.22)" : "rgba(255,255,255,0.14)", color: online ? "#B6F5DF" : "#fff", borderColor: "rgba(255,255,255,0.24)" }}>
              <Power size={13} /> {online ? t("Online — receiving tasks", "অনলাইন — টাস্ক পাচ্ছেন") : t("Offline", "অফলাইন")}
            </span>
            <button type="button" className={`switch ${online ? "on" : ""}`} aria-label={t("Go online or offline", "অনলাইন/অফলাইন হোন")} aria-pressed={online} onClick={() => { setRiderOnline(!online); notify(!online ? t("You are online now", "আপনি এখন অনলাইন") : t("You are offline", "আপনি অফলাইন"), "info"); }} />
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi"><span><Wallet size={15} /> {t("Today's earnings (est.)", "আজকের আয় (আনুমানিক)")}</span><b>{formatTaka(earnings)}</b><small>{t("Completed trips & deliveries", "সম্পন্ন ট্রিপ ও ডেলিভারি")}</small></div>
          <div className="kpi"><span><CheckCircle2 size={15} /> {t("Active tasks", "চলমান কাজ")}</span><b>{totalActive}</b><small>{myOrders.length} {t("orders", "অর্ডার")} · {myRides.length} {t("rides", "রাইড")} · {myParcels.length} {t("parcels", "পার্সেল")}</small></div>
          <div className="kpi"><span><Bike size={15} /> {t("Completed trips", "সম্পন্ন ট্রিপ")}</span><b>{completedCount}</b><small>{t("Total delivered", "সর্বমোট ডেলিভারি")}</small></div>
          <div className="kpi"><span><Star size={15} /> {t("Rating", "রেটিং")}</span><b>{state.riderRating}</b><small>{t("Rider rating", "রাইডার রেটিং")}</small></div>
        </div>

        {!online ? (
          <div className="alert alert-warn mt-3">
            <span aria-hidden>⏸️</span>
            <div>{t("You are offline. Turn on the switch above to accept new orders, rides and parcels.", "আপনি অফলাইনে আছেন। নতুন অর্ডার, রাইড ও পার্সেল নিতে উপরের সুইচটি অন করুন।")}</div>
          </div>
        ) : null}

        <div className="mt-3">
          <RiderGpsPanel locale={locale} riderName={app.fullName} tasks={gpsTasks} />
        </div>

        <div className="stack-lg" style={{ marginTop: 22 }}>
          {/* My tasks */}
          <section>
            <h2 style={{ marginBottom: 12 }}>{t("My active tasks", "আমার চলমান কাজ")} ({totalActive})</h2>
            {totalActive === 0 ? (
              <div className="card">
                <EmptyState emoji="🛵" title={t("No active tasks", "কোনো চলমান কাজ নেই")} text={online ? t("Accept a nearby delivery, ride or parcel from the lists below.", "নিচের তালিকা থেকে কাছাকাছি ডেলিভারি, রাইড বা পার্সেল নিন।") : t("Go online to start receiving tasks.", "টাস্ক পেতে অনলাইনে যান।")} />
              </div>
            ) : (
              <div className="stack-sm">
                {myOrders.map((order) => {
                  const step = ORDER_NEXT[order.status];
                  return (
                    <article key={order.id} className="card order-card">
                      <div className="order-head">
                        <div>
                          <div className="row-wrap"><h3>{order.id}</h3><OrderStatusBadge status={order.status} locale={locale} /><PaymentBadge method={order.paymentMethod} locale={locale} /></div>
                          <p className="small muted mt-1">🏪 {pick(locale, order.storeName, order.storeNameBn)} → 📍 {order.address}</p>
                        </div>
                        <div className="price">{formatTaka(order.total)}</div>
                      </div>
                      <div className="small muted">{order.items.map((it) => `${pick(locale, it.name, it.nameBn)} × ${it.qty}`).join(", ")}{order.note ? ` · 📝 ${order.note}` : ""}</div>
                      <div className="small">📞 {order.phone} · {t("Collect", "নিন")}: {order.paymentMethod === "cod" ? t("cash", "ক্যাশ") : t("already paid online", "অনলাইনে পরিশোধিত")}</div>
                      {step ? (
                        <div className="row-wrap">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => { const res = advanceOrder(order.id, step.next); notify(res.message, res.ok ? "success" : "error"); }}>
                            {pick(locale, step.en, step.bn)} <ArrowRight size={15} />
                          </button>
                          <span className="badge badge-gray">🚴 {t("Earning", "আয়")} {formatTaka(45)}</span>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
                {myRides.map((ride) => {
                  const step = RIDE_NEXT[ride.status];
                  return (
                    <article key={ride.id} className="card order-card">
                      <div className="order-head">
                        <div>
                          <div className="row-wrap"><h3>{ride.id}</h3><RideStatusBadge status={ride.status} locale={locale} /><PaymentBadge method={ride.paymentMethod} locale={locale} /></div>
                          <p className="small muted mt-1">📍 {ride.pickup} → 🏁 {ride.dropoff} · {ride.distanceKm} km</p>
                        </div>
                        <div className="price">{formatTaka(ride.fare)}</div>
                      </div>
                      {["accepted", "arriving"].includes(ride.status) ? (
                        <div className="small">{t("Customer OTP (ask before starting)", "ক্রেতার OTP (শুরুর আগে নিন)")}: <b className="badge badge-amber">{ride.otp}</b></div>
                      ) : null}
                      {step ? (
                        <div className="row-wrap">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => { const res = advanceRide(ride.id, step.next); notify(res.message, res.ok ? "success" : "error"); }}>
                            {pick(locale, step.en, step.bn)} <ArrowRight size={15} />
                          </button>
                          <span className="badge badge-gray">{t("Rider share (est.)", "রাইডারের অংশ (আনুমানিক)")} {formatTaka(Math.round(ride.fare * 0.8))}</span>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
                {myParcels.map((parcel) => {
                  const step = PARCEL_NEXT[parcel.status];
                  return (
                    <article key={parcel.id} className="card order-card">
                      <div className="order-head">
                        <div>
                          <div className="row-wrap"><h3>{parcel.id}</h3><OrderStatusBadge status={parcel.status} locale={locale} /><PaymentBadge method={parcel.paymentMethod} locale={locale} /></div>
                          <p className="small muted mt-1">📍 {parcel.pickup} → 🏁 {parcel.dropoff} · {parcel.weightKg} kg · {parcel.parcelType}</p>
                        </div>
                        <div className="price">{formatTaka(parcel.fee)}</div>
                      </div>
                      {step ? (
                        <div className="row-wrap">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => { const res = advanceParcel(parcel.id, step.next); notify(res.message, res.ok ? "success" : "error"); }}>
                            {pick(locale, step.en, step.bn)} <ArrowRight size={15} />
                          </button>
                          <span className="badge badge-gray">{t("Earning", "আয়")} {formatTaka(50)}</span>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Available */}
          <section>
            <h2 style={{ marginBottom: 12 }}>{t("Available near you", "কাছাকাছি পাওয়া কাজ")}</h2>
            {availableOrders.length + availableRides.length + availableParcels.length === 0 ? (
              <div className="card">
                <EmptyState emoji="📡" title={t("No open tasks right now", "এখন কোনো খোলা কাজ নেই")} text={t("New delivery orders, parcel requests and rides will appear here as customers place them.", "ক্রেতারা অর্ডার, পার্সেল বা রাইড দিলে এখানে দেখাবে।")} />
              </div>
            ) : (
              <div className="grid grid-3">
                {availableOrders.map((order) => (
                  <article key={order.id} className="card order-card">
                    <div className="row-wrap"><span className="badge badge-red">🍽️ {t("Delivery", "ডেলিভারি")}</span><b>{order.id}</b></div>
                    <div className="small">🏪 <b>{pick(locale, order.storeName, order.storeNameBn)}</b><br />📍 {order.address}</div>
                    <div className="small muted">{order.items.reduce((n, it) => n + it.qty, 0)} {t("items", "পণ্য")} · {formatTaka(order.subtotal)} · {order.paymentMethod === "cod" ? t("Cash to collect", "ক্যাশ নিতে হবে") : t("Paid via wallet", "ওয়ালেটে পরিশোধিত")}</div>
                    <div className="row-between">
                      <span className="badge badge-gray">{t("Earning", "আয়")} {formatTaka(45)}</span>
                      <button type="button" className="btn btn-primary btn-sm" disabled={!online} onClick={() => acceptOrder(order)}>{t("Accept", "নিন")} <ArrowRight size={15} /></button>
                    </div>
                  </article>
                ))}
                {availableRides.map((ride) => (
                  <article key={ride.id} className="card order-card">
                    <div className="row-wrap"><span className="badge badge-amber">🏍️ {t("Ride", "রাইড")}</span><b>{ride.id}</b></div>
                    <div className="small">📍 <b>{ride.pickup}</b><br />🏁 <b>{ride.dropoff}</b></div>
                    <div className="small muted">{pick(locale, VEHICLE_INFO[ride.vehicle].en, VEHICLE_INFO[ride.vehicle].bn)} · {ride.distanceKm} km · {ride.durationMin} {t("min", "মিনিট")}</div>
                    <div className="row-between">
                      <span className="badge badge-gray">{t("Fare", "ভাড়া")} {formatTaka(ride.fare)}</span>
                      <button type="button" className="btn btn-primary btn-sm" disabled={!online} onClick={() => acceptRide(ride)}>{t("Accept", "নিন")} <ArrowRight size={15} /></button>
                    </div>
                  </article>
                ))}
                {availableParcels.map((parcel) => (
                  <article key={parcel.id} className="card order-card">
                    <div className="row-wrap"><span className="badge badge-blue">📦 {t("Parcel", "পার্সেল")}</span><b>{parcel.id}</b></div>
                    <div className="small">📍 <b>{parcel.pickup}</b><br />🏁 <b>{parcel.dropoff}</b></div>
                    <div className="small muted">{parcel.weightKg} kg · {parcel.parcelType}{parcel.note ? ` · 📝 ${parcel.note}` : ""}</div>
                    <div className="row-between">
                      <span className="badge badge-gray">{t("Delivery fee", "ডেলিভারি ফি")} {formatTaka(parcel.fee)}</span>
                      <button type="button" className="btn btn-primary btn-sm" disabled={!online} onClick={() => acceptParcel(parcel)}>{t("Accept", "নিন")} <ArrowRight size={15} /></button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <p className="hint mt-2"><MapPin size={12} style={{ verticalAlign: -1 }} /> {t("Tasks are listed as new requests arrive. After accepting a task, share live GPS from the panel above so the customer can follow you on the map.", "নতুন রিকয়েস্ট এলে কাজগুলো তালিকায় দেখায়। কাজ নেওয়ার পর উপরের প্যানেল থেকে লাইভ GPS শেয়ার করুন যাতে ক্রেতা ম্যাপে আপনাকে দেখতে পান।")}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
