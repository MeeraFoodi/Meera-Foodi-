"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MapPin, Phone, ReceiptText } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick, useQueryParam } from "@/lib/hooks";
import { formatDate, formatTaka, ORDER_FLOW, ORDER_STATUS_LABELS } from "@/lib/format";
import { EmptyState, OrderStatusBadge, PaymentBadge } from "@/components/ui";
import { LiveMap, TrackCodeRow } from "@/components/LiveMap";
import { OrderReviews } from "@/components/OrderReviews";
import { coordsForArea, trackCodeOf } from "@/lib/livemap";
import { ORDER_ID_RE, cancelLiveOrder, getLiveOrder, liveErrorText } from "@/lib/live";

function TrackOrderPageInner() {
  const { state, saveLiveOrder, notify } = useApp();
  const id = useQueryParam("id");
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const order = state.orders.find((o) => o.id === id);
  const isLiveId = Boolean(id && ORDER_ID_RE.test(id));
  const terminal = Boolean(order && ["delivered", "cancelled"].includes(order.status));
  const [resolving, setResolving] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const hasOrder = Boolean(order);

  // Fetch / poll the Worker: real order status, rider details and OTP (customer view only).
  useEffect(() => {
    if (!id || !isLiveId) return;
    if (!hasOrder && notFound) return;
    if (hasOrder && terminal) {
      /* Refresh once when opening a finished order so item review status is current. */
      if (!order || order.status !== "delivered") return;
      let fresh = true;
      void getLiveOrder(id).then((res) => {
        if (fresh && res.ok && res.data) saveLiveOrder(res.data);
      });
      return () => { fresh = false; };
    }
    let alive = true;
    const tick = async () => {
      const res = await getLiveOrder(id);
      if (!alive) return;
      if (res.ok && res.data) {
        saveLiveOrder(res.data);
        setFetchError("");
      } else if (!hasOrder) {
        setFetchError(liveErrorText(res.error, locale));
        if (res.error === "not_found") setNotFound(true);
      }
    };
    if (!hasOrder) setResolving(true);
    tick().finally(() => { if (alive) setResolving(false); });
    const timer = setInterval(tick, 3500);
    return () => { alive = false; clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isLiveId, hasOrder, terminal, notFound, saveLiveOrder, locale]);

  if (!id) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card">
            <EmptyState emoji="🛵" title={t("Choose an order to track", "ট্র্যাক করতে একটি অর্ডার বাছুন")} action={<Link href="/orders/" className="btn btn-primary">{t("My orders", "আমার অর্ডার")}</Link>} />
          </div>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card">
            {resolving ? (
              <p className="muted center">{t("Loading order…", "অর্ডার লোড হচ্ছে…")}</p>
            ) : (
              <EmptyState
                emoji="🔎"
                title={t("Order not found", "অর্ডার পাওয়া যায়নি")}
                text={fetchError || t("This order isn't saved on this device. It may have been placed on another phone or browser.", "এই ডিভাইসে অর্ডারটি সেভ নেই। সম্ভবত অন্য ফোন বা ব্রাউজার থেকে করা হয়েছে।")}
                action={<Link href="/orders/" className="btn btn-primary">{t("See my orders", "আমার অর্ডার দেখুন")}</Link>}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  const cancelled = order.status === "cancelled";
  const done = order.status === "delivered";
  const currentIdx = ORDER_FLOW.indexOf(order.status);
  const label = ORDER_STATUS_LABELS[order.status];
  const canCancel = isLiveId && !["delivered", "cancelled", "picked_up", "on_the_way", "arrived"].includes(order.status);
  const showRider = Boolean(["rider_assigned", "rider_at_store", "picked_up", "on_the_way", "arrived"].includes(order.status) && order.riderName);
  const store = state.stores.find((s) => s.id === order.storeId);
  const steps = ORDER_FLOW.slice(1, cancelled || order.status === "delivered" ? undefined : Math.max(currentIdx + 2, 4));
  const remaining = Math.max(1, ORDER_FLOW.length - 1 - currentIdx);
  const eta = isLiveId && !done && order.etaMin ? order.etaMin : Math.max(4, Math.round((store?.deliveryMinutes[0] ?? 25) * (remaining / (ORDER_FLOW.length - 1))));

  /* Live map inputs: exact Worker coordinates, store area → delivery area fallback. */
  const DHAKA = { lat: 23.7461, lng: 90.3742 };
  const fromLL = order.pickupCoords ?? coordsForArea(store?.area) ?? coordsForArea(order.storeArea) ?? coordsForArea(store?.areaBn) ?? DHAKA;
  const toLL = order.dropCoords ?? coordsForArea(order.address) ?? DHAKA;
  const canCancelLive = ["placed", "rider_assigned", "rider_at_store"].includes(order.status);
  const doCancel = async () => {
    if (cancelBusy || !isLiveId) return;
    if (!canCancelLive) {
      notify(t("An order cannot be cancelled after pickup.", "পিকআপের পর অর্ডার বাতিল করা যায় না।"), "error");
      return;
    }
    setCancelBusy(true);
    try {
      const res = await cancelLiveOrder(order.id);
      if (res.ok && res.data) {
        saveLiveOrder(res.data);
        notify(t("Order cancelled. No cash was charged.", "অর্ডার বাতিল হয়েছে। কোনো টাকা নেওয়া হয়নি।"), "info");
      } else {
        notify(liveErrorText(res.error, locale), "error");
      }
    } finally {
      setCancelBusy(false);
    }
  };
  const liveStatuses = ["rider_assigned", "rider_at_store", "picked_up", "on_the_way", "arrived"];
  const live = liveStatuses.includes(order.status);
  const ORDER_T: Record<string, number> = {
    rider_assigned: -0.15, rider_at_store: 0.05, picked_up: 0.3, on_the_way: 0.6, arrived: 0.92, delivered: 1,
  };
  const mapT: number | null = cancelled ? null : (ORDER_T[order.status] ?? null);
  const trackCode = trackCodeOf(order);

  return (
    <div className="page">
      <div className="container container-narrow">
        <Link href="/orders/" className="back-link"><ArrowLeft size={15} /> {t("Back to orders", "অর্ডারে ফিরুন")}</Link>
        {order.batchId ? (
          <div className="alert alert-info small" style={{ marginBottom: 12 }}>
            {t("This order was placed in a multi-store checkout — each store has its own order, rider and delivery PIN.", "এই অর্ডারটি একাধিক দোকানের চেকআউট থেকে এসেছে — প্রতিটি দোকানের আলাদা অর্ডার, রাইডার ও ডেলিভারি পিন আছে।")}{" "}
            <Link href="/orders/" className="link">{t("See all orders", "সব অর্ডার দেখুন")}</Link>
          </div>
        ) : null}

        <div className="track-hero">
          <div className="big-em" aria-hidden>{cancelled ? "❌" : label.emoji}</div>
          <div className="grow">
            <div className="row-wrap" style={{ marginBottom: 4 }}>
              <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}>{order.id}</span>
              <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}>{pick(locale, order.storeName, order.storeNameBn)}</span>
            </div>
            <h2>{pick(locale, label.en, label.bn)}</h2>
            <p>
              {cancelled
                ? t("This order was cancelled.", "এই অর্ডারটি বাতিল করা হয়েছে।")
                : order.status === "delivered"
                  ? t("Delivered — enjoy your order!", "ডেলিভারি সম্পন্ন — উপভোগ করুন!")
                  : order.status === "placed"
                    ? t("Searching for a nearby rider to accept your order…", "আপনার অর্ডার নিতে কাছাকাছি রাইডার খোঁজা হচ্ছে…")
                    : t("Rider and delivery updates appear here live.", "রাইডার ও ডেলিভারির আপডেট এখানে লাইভ দেখাবে।")}
            </p>
          </div>
          {!cancelled && order.status !== "delivered" ? (
            <div className="eta-pill">
              <b>{eta} {t("min", "মিনিট")}</b>
              <span>{t("Estimated arrival", "সম্ভাব্য পৌঁছানোর সময়")}</span>
            </div>
          ) : null}
        </div>

        <div className="stack mt-3">
          {/* progress timeline */}
          <section className="card">
            <div className="row-between" style={{ marginBottom: 16 }}>
              <h3>{t("Order progress", "অর্ডারের অগ্রগতি")}</h3>
              <OrderStatusBadge status={order.status} locale={locale} />
            </div>
            {cancelled ? (
              <div className="alert alert-danger">
                <span aria-hidden>❌</span>
                <div>{t("Order cancelled. No cash was charged.", "অর্ডার বাতিল হয়েছে। কোনো টাকা নেওয়া হয়নি।")}</div>
              </div>
            ) : (
              <ol className="timeline">
                {[{ status: "placed" as const, at: order.createdAt }, ...steps.map((s) => ({ status: s, at: order.events.find((e) => e.status === s)?.at }))].map((step) => {
                  const idx = ORDER_FLOW.indexOf(step.status);
                  const done = idx < currentIdx;
                  const current = idx === currentIdx;
                  const info = ORDER_STATUS_LABELS[step.status];
                  return (
                    <li key={step.status} className={`tl-step ${done ? "done" : ""} ${current ? "current" : ""} ${!done && !current ? "upcoming" : ""}`}>
                      <span className="tl-dot" aria-hidden>{done ? "✓" : info.emoji}</span>
                      <div>
                        <b>{pick(locale, info.en, info.bn)}</b>
                        <span>{step.at ? formatDate(step.at, locale) : current ? t("In progress…", "চলছে…") : t("Pending", "বাকি")}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {canCancel ? (
              <button type="button" className="btn btn-danger btn-sm mt-2" disabled={cancelBusy} onClick={() => { void doCancel(); }}>
                {cancelBusy ? t("Cancelling…", "বাতিল হচ্ছে…") : t("Cancel this order", "এই অর্ডার বাতিল করুন")}
              </button>
            ) : null}
          </section>

          {/* rider */}
          {showRider ? (
            <section className="card">
              <h3 style={{ marginBottom: 12 }}>{t("Your rider", "আপনার রাইডার")}</h3>
              <div className="driver-card">
                <div className="avatar" aria-hidden>{(order.riderName ?? "R").split(" ").map((w) => w[0]).slice(0, 2).join("")}</div>
                <div className="grow">
                  <b>{order.riderName}</b>
                  <div className="small muted">
                    {t("Meera Foodi rider · Verified partner", "মীরা ফুডি রাইডার · যাচাইকৃত পার্টনার")}
                    {typeof order.riderRating === "number" && order.riderRating > 0 ? ` · ⭐ ${order.riderRating.toFixed(1)}` : ""}
                    {order.riderPhone ? ` · 📞 ${order.riderPhone}` : ""}
                  </div>
                </div>
                <span className="badge badge-green"><Phone size={13} /> {t("Rider assigned", "রাইডার নিয়োগ হয়েছে")}</span>
              </div>
              {order.deliveryOtp && ["rider_assigned", "rider_at_store", "picked_up", "on_the_way"].includes(order.status) ? (
                <div className="row-wrap mt-3" style={{ gap: 18 }}>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>{t("Share this OTP with the rider at delivery", "ডেলিভারির সময় রাইডারকে এই OTP দিন")}</div>
                    <div className="otp-box">{order.deliveryOtp.split("").map((d, i) => <span key={i}>{d}</span>)}</div>
                  </div>
                  <p className="hint grow" style={{ minWidth: 180 }}>{t("Share the OTP only after you receive your order. Pay the rider cash at the door.", "অর্ডার হাতে পাওয়ার পরেই OTP শেয়ার করুন। দরজায় রাইডারকে ক্যাশ দিন।")}</p>
                </div>
              ) : null}
              <p className="hint mt-2">{t("When your rider turns on GPS sharing in the Meera Foodi Rider app, their live position appears on the map below.", "রাইডার Meera Foodi Rider অ্যাপে GPS শেয়ার চালু করলে নিচের ম্যাপে তাঁর লাইভ অবস্থান দেখা যাবে।")}</p>
            </section>
          ) : null}

          {/* map + address */}
          <section className="card stack">
            {!cancelled ? (
              <>
                <LiveMap
                  locale={locale}
                  from={fromLL}
                  to={toLL}
                  fromLabel={pick(locale, order.storeName, order.storeNameBn)}
                  toLabel={t("Your address", "আপনার ঠিকানা")}
                  fromTag={t("Store", "দোকান")}
                  toTag={t("Delivery", "ডেলিভারি")}
                  trackCode={trackCode}
                  active={live}
                  done={done}
                  status={pick(locale, label.en, label.bn)}
                  eta={!done ? `${eta} ${t("min", "মিনিট")}` : undefined}
                  t={mapT}
                  emoji="🛵"
                />
                <TrackCodeRow code={trackCode} active={!done} locale={locale} />
              </>
            ) : null}
            <div className="row" style={{ alignItems: "flex-start" }}>
              <span className="list-icon" aria-hidden><MapPin size={18} /></span>
              <div>
                <b>{t("Delivering to", "ডেলিভারি ঠিকানা")}</b>
                <p className="small muted">{order.address} · {order.phone}</p>
                {order.note ? <p className="small muted mt-1">{t("Note", "নোট")}: {order.note}</p> : null}
              </div>
            </div>
          </section>

          {/* bill */}
          <section className="card">
            <h3 className="row" style={{ gap: 8, marginBottom: 12 }}><ReceiptText size={18} /> {t("Bill details", "বিলের বিবরণ")}</h3>
            {order.items.map((item) => (
              <div key={item.productId} className="summary-row">
                <span>{item.emoji} {pick(locale, item.name, item.nameBn)} × {item.qty}</span>
                <span>{formatTaka(item.price * item.qty)}</span>
              </div>
            ))}
            <div className="divider" style={{ margin: "8px 0" }} />
            <div className="summary-row"><span>{t("Subtotal", "সাবটোটাল")}</span><span>{formatTaka(order.subtotal)}</span></div>
            <div className="summary-row"><span>{t("Delivery fee", "ডেলিভারি ফি")}</span><span>{order.deliveryFee === 0 ? t("Free", "ফ্রি") : formatTaka(order.deliveryFee)}</span></div>
            {order.discount > 0 ? <div className="summary-row discount"><span>{t("Coupon", "কুপন")} {order.couponCode ?? ""}</span><span>−{formatTaka(order.discount)}</span></div> : null}
            <div className="summary-row total"><span>{t("Total", "মোট")}</span><span>{formatTaka(order.total)}</span></div>
            <div className="row-wrap mt-2">
              <PaymentBadge method={order.paymentMethod} locale={locale} />
              <span className="tiny muted">{t("Placed", "অর্ডার করা হয়েছে")}: {formatDate(order.createdAt, locale)}</span>
            </div>
          </section>

          {done ? <OrderReviews order={order} /> : null}

          <div className="row-wrap">
            <Link href="/stores/" className="btn btn-primary">{t("Order again", "আবার অর্ডার করুন")}</Link>
            <Link href="/help/" className="btn">{t("Need help with this order?", "এই অর্ডারে সাহায্য দরকার?")}</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense fallback={<div className="page"><div className="container"><div className="card"><p className="muted">Loading… · লোড হচ্ছে…</p></div></div></div>}>
      <TrackOrderPageInner />
    </Suspense>
  );
}
