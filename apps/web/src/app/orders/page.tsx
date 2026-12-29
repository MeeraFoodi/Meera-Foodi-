"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate, formatTaka, ORDER_STATUS_LABELS } from "@/lib/format";
import { EmptyState, OrderStatusBadge, PaymentBadge, RideStatusBadge } from "@/components/ui";
import {
  BOOKING_ID_RE,
  ORDER_ID_RE,
  cancelLiveOrder,
  getLiveBooking,
  getLiveOrder,
  liveBookingToParcel,
  liveBookingToRide,
  liveErrorText,
} from "@/lib/live";

type TabKey = "orders" | "rides" | "parcels";

export default function OrdersPage() {
  const { state, addToCart, notify, saveLiveOrder, saveLiveRide, saveLiveParcel } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [tab, setTab] = useState<TabKey>("orders");
  const [filter, setFilter] = useState<"all" | "active" | "done">("all");
  const [cancelling, setCancelling] = useState("");
  const parcelsRef = useRef(state.parcels);
  parcelsRef.current = state.parcels;

  // Refresh active server-backed records so the list reflects the real Worker status.
  const activeOrderIds = state.orders.filter((o) => ORDER_ID_RE.test(o.id) && !["delivered", "cancelled"].includes(o.status)).map((o) => o.id).join(",");
  const activeRideIds = state.rides.filter((r) => BOOKING_ID_RE.test(r.id) && !["paid", "rated", "cancelled"].includes(r.status)).map((r) => r.id).join(",");
  const activeParcelIds = state.parcels.filter((p) => BOOKING_ID_RE.test(p.id) && !["delivered", "cancelled"].includes(p.status)).map((p) => p.id).join(",");

  useEffect(() => {
    if (!activeOrderIds) return;
    let alive = true;
    const tick = async () => {
      for (const id of activeOrderIds.split(",")) {
        const res = await getLiveOrder(id);
        if (alive && res.ok && res.data) saveLiveOrder(res.data);
      }
    };
    void tick();
    const timer = setInterval(tick, 10000);
    return () => { alive = false; clearInterval(timer); };
  }, [activeOrderIds, saveLiveOrder]);

  useEffect(() => {
    if (!activeRideIds) return;
    let alive = true;
    const tick = async () => {
      for (const id of activeRideIds.split(",")) {
        const res = await getLiveBooking(id);
        if (alive && res.ok && res.data) saveLiveRide(liveBookingToRide(res.data));
      }
    };
    void tick();
    const timer = setInterval(tick, 10000);
    return () => { alive = false; clearInterval(timer); };
  }, [activeRideIds, saveLiveRide]);

  useEffect(() => {
    if (!activeParcelIds) return;
    let alive = true;
    const tick = async () => {
      for (const id of activeParcelIds.split(",")) {
        const res = await getLiveBooking(id);
        const prev = parcelsRef.current.find((p) => p.id === id);
        if (alive && res.ok && res.data) {
          saveLiveParcel(liveBookingToParcel(res.data, prev ? { weightKg: prev.weightKg, parcelType: prev.parcelType, note: prev.note } : undefined));
        }
      }
    };
    void tick();
    const timer = setInterval(tick, 10000);
    return () => { alive = false; clearInterval(timer); };
  }, [activeParcelIds, saveLiveParcel]);

  const cancelAnyOrder = async (orderId: string) => {
    if (cancelling || !ORDER_ID_RE.test(orderId)) return;
    setCancelling(orderId);
    try {
      const res = await cancelLiveOrder(orderId);
      if (res.ok && res.data) {
        saveLiveOrder(res.data);
        notify(t("Order cancelled. No cash was charged.", "অর্ডার বাতিল হয়েছে। কোনো টাকা নেওয়া হয়নি।"), "info");
      } else {
        notify(liveErrorText(res.error, locale), "error");
      }
    } finally {
      setCancelling("");
    }
  };

  const orders = state.orders.filter((o) => {
    if (filter === "active") return !["delivered", "cancelled"].includes(o.status);
    if (filter === "done") return ["delivered", "cancelled"].includes(o.status);
    return true;
  });

  const reorder = (orderId: string) => {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return;
    let added = 0;
    for (const item of order.items) {
      const product = state.products.find((p) => p.id === item.productId);
      if (product && product.active && product.stock > 0) {
        addToCart(product.id, item.qty);
        added += 1;
      }
    }
    if (added) {
      notify(t("Items added to your cart", "পণ্যগুলো কার্টে যোগ হয়েছে"));
      window.location.href = "/cart/";
    } else {
      notify(t("These items are no longer available", "পণ্যগুলো এখন আর পাওয়া যাচ্ছে না"), "error");
    }
  };

  const activeCount = state.orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length + state.rides.filter((r) => !["paid", "rated", "cancelled"].includes(r.status)).length + state.parcels.filter((p) => !["delivered", "cancelled"].includes(p.status)).length;

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Activity", "কার্যকলাপ")}</div>
            <h1>{t("My orders & trips", "আমার অর্ডার ও ট্রিপ")}</h1>
            <p>
              {activeCount > 0
                ? t(`${activeCount} ongoing — tap any card to track it live.`, `${activeCount}টি চলমান — লাইভ দেখতে কার্ডে ট্যাপ করুন।`)
                : t("Everything you have ordered and booked, in one place.", "আপনার সব অর্ডার ও বুকিং এক জায়গায়।")}
            </p>
          </div>
          <div className="tabs" role="tablist" aria-label="Activity type">
            {(["orders", "rides", "parcels"] as TabKey[]).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>
                {k === "orders" ? t("Orders", "অর্ডার") : k === "rides" ? t("Rides", "রাইড") : t("Parcels", "পার্সেল")}
              </button>
            ))}
          </div>
        </div>

        {tab === "orders" ? (
          <>
            <div className="chips" style={{ marginBottom: 18 }}>
              {(["all", "active", "done"] as const).map((f) => (
                <button key={f} type="button" className={`chip ${filter === f ? "active" : ""}`} onClick={() => setFilter(f)}>
                  {f === "all" ? t("All", "সব") : f === "active" ? t("Ongoing", "চলমান") : t("Completed", "সম্পন্ন")}
                </button>
              ))}
            </div>
            {orders.length === 0 ? (
              <div className="card">
                <EmptyState
                  emoji="🧾"
                  title={filter === "all" ? t("No orders yet", "এখনো কোনো অর্ডার নেই") : t("Nothing here", "এখানে কিছু নেই")}
                  text={t("Hungry? Your next meal is a few taps away.", "খিদে পেয়েছে? কয়েক ট্যাপেই খাবার অর্ডার করুন।")}
                  action={<Link href="/stores/" className="btn btn-primary">{t("Order something", "কিছু অর্ডার করুন")}</Link>}
                />
              </div>
            ) : (
              <div className="stack">
                {orders.map((order) => {
                  const canCancel = ORDER_ID_RE.test(order.id) && !["delivered", "cancelled", "picked_up", "on_the_way", "arrived"].includes(order.status);
                  const status = ORDER_STATUS_LABELS[order.status];
                  return (
                    <article key={order.id} className="card order-card">
                      <div className="order-head">
                        <div>
                          <div className="row-wrap">
                            <h3>{order.id}</h3>
                            <OrderStatusBadge status={order.status} locale={locale} />
                            <PaymentBadge method={order.paymentMethod} locale={locale} />
                            {order.batchId ? <span className="badge badge-blue">{t("Same checkout", "একই চেকআউট")}</span> : null}
                          </div>
                          <p className="small muted mt-1">
                            {pick(locale, order.storeName, order.storeNameBn)} · {formatDate(order.createdAt, locale)}
                          </p>
                        </div>
                        <div className="price">{formatTaka(order.total)}</div>
                      </div>
                      <div className="order-items">
                        {order.items.map((item) => (
                          <span key={item.productId} className="badge badge-gray">
                            <span aria-hidden>{item.emoji}</span> {pick(locale, item.name, item.nameBn)} × {item.qty}
                          </span>
                        ))}
                      </div>
                      <div className="small muted">📍 {order.address}</div>
                      {order.status !== "delivered" && order.status !== "cancelled" ? (
                        <div className="small">
                          {t("Latest update:", "সর্বশেষ আপডেট:")}{" "}
                          <b>{pick(locale, status.en, status.bn)}</b>
                        </div>
                      ) : null}
                      <div className="row-wrap" style={{ marginTop: 2 }}>
                        <Link href={`/orders/track/?id=${order.id}`} className="btn btn-primary btn-sm">
                          {["delivered", "cancelled"].includes(order.status) ? t("View details", "বিস্তারিত দেখুন") : t("Track order", "অর্ডার ট্র্যাক করুন")} <ArrowRight size={15} />
                        </Link>
                        {order.status === "delivered" ? (
                          <button type="button" className="btn btn-sm" onClick={() => reorder(order.id)}>
                            <RotateCcw size={15} /> {t("Reorder", "আবার অর্ডার")}
                          </button>
                        ) : null}
                        {canCancel ? (
                          <button type="button" className="btn btn-sm btn-danger" disabled={cancelling === order.id} onClick={() => { void cancelAnyOrder(order.id); }}>
                            {cancelling === order.id ? t("Cancelling…", "বাতিল হচ্ছে…") : t("Cancel order", "অর্ডার বাতিল")}
                          </button>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        ) : null}

        {tab === "rides" ? (
          state.rides.length === 0 ? (
            <div className="card">
              <EmptyState emoji="🏍️" title={t("No rides yet", "এখনো কোনো রাইড নেই")} text={t("See the fare before you book — bike, CNG or car.", "বুক করার আগেই ভাড়া দেখুন — বাইক, সিএনজি বা কার।")} action={<Link href="/ride/" className="btn btn-primary">{t("Book a ride", "রাইড বুক করুন")}</Link>} />
            </div>
          ) : (
            <div className="stack">
              {state.rides.map((ride) => (
                <article key={ride.id} className="card order-card">
                  <div className="order-head">
                    <div>
                      <div className="row-wrap">
                        <h3>{ride.id}</h3>
                        <RideStatusBadge status={ride.status} locale={locale} />
                        <PaymentBadge method={ride.paymentMethod} locale={locale} />
                      </div>
                      <p className="small muted mt-1">{formatDate(ride.createdAt, locale)} · {ride.distanceKm} km · {ride.durationMin} min</p>
                    </div>
                    <div className="price">{formatTaka(ride.fare)}</div>
                  </div>
                  <div className="small"><b>📍 {ride.pickup}</b> → <b>🏁 {ride.dropoff}</b></div>
                  {ride.riderName ? <div className="small muted">{t("Rider", "রাইডার")}: {ride.riderName}{ride.rating ? ` · ${"⭐".repeat(ride.rating)}` : ""}</div> : null}
                  {!["paid", "rated", "cancelled"].includes(ride.status) ? (
                    <div><Link href={`/ride/?id=${ride.id}`} className="btn btn-primary btn-sm">{t("Open trip", "ট্রিপ খুলুন")} <ArrowRight size={15} /></Link></div>
                  ) : null}
                </article>
              ))}
            </div>
          )
        ) : null}

        {tab === "parcels" ? (
          state.parcels.length === 0 ? (
            <div className="card">
              <EmptyState emoji="📦" title={t("No parcels yet", "এখনো কোনো পার্সেল নেই")} text={t("Send documents or a gift across Dhaka in a few taps.", "কয়েক ট্যাপে ঢাকার ভেতর ডকুমেন্ট বা গিফট পাঠান।")} action={<Link href="/parcel/" className="btn btn-primary">{t("Send a parcel", "পার্সেল পাঠান")}</Link>} />
            </div>
          ) : (
            <div className="stack">
              {state.parcels.map((parcel) => (
                <article key={parcel.id} className="card order-card">
                  <div className="order-head">
                    <div>
                      <div className="row-wrap">
                        <h3>{parcel.id}</h3>
                        <OrderStatusBadge status={parcel.status} locale={locale} />
                        <PaymentBadge method={parcel.paymentMethod} locale={locale} />
                      </div>
                      <p className="small muted mt-1">{formatDate(parcel.createdAt, locale)} · {parcel.weightKg} kg · {parcel.parcelType}</p>
                    </div>
                    <div className="price">{formatTaka(parcel.fee)}</div>
                  </div>
                  <div className="small">📍 {parcel.pickup} → 🏁 {parcel.dropoff}</div>
                  {parcel.riderName ? <div className="small muted">{t("Rider", "রাইডার")}: {parcel.riderName}</div> : null}
                  <div style={{ marginTop: 6 }}>
                    <Link href={`/parcel/?id=${parcel.id}`} className="btn btn-primary btn-sm">
                      {["delivered", "cancelled"].includes(parcel.status) ? t("View details", "বিস্তারিত দেখুন") : t("Track parcel", "পার্সেল ট্র্যাক করুন")} <ArrowRight size={15} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
