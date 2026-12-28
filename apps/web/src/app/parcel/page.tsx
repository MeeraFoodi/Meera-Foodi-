"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ArrowLeft, PackageCheck, ShieldCheck } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick, useQueryParam } from "@/lib/hooks";
import { dhakaPlaces, estimateParcelFee, placeLabel, roadDistanceKm } from "@/lib/pricing";
import { formatDate, formatTaka, ORDER_STATUS_LABELS } from "@/lib/format";
import { EmptyState, OrderStatusBadge, PaymentBadge } from "@/components/ui";
import { LiveMap, TrackCodeRow } from "@/components/LiveMap";
import { coordsForPlace, trackCodeOf } from "@/lib/livemap";
import type { PaymentMethod } from "@/lib/types";

const parcelTypes = [
  { key: "document", emoji: "📄", en: "Documents", bn: "ডকুমেন্ট" },
  { key: "food", emoji: "🍱", en: "Food", bn: "খাবার" },
  { key: "gift", emoji: "🎁", en: "Gift", bn: "গিফট" },
  { key: "other", emoji: "📦", en: "Other", bn: "অন্যান্য" },
];

const PARCEL_FLOW = ["placed", "store_confirmed", "rider_assigned", "picked_up", "on_the_way", "delivered"] as const;

/** Automatic parcel progression timings (ms) used while the tracking screen is open. */
const AUTO_PARCEL: Partial<Record<(typeof PARCEL_FLOW)[number], { next: (typeof PARCEL_FLOW)[number]; delay: number }>> = {
  placed: { next: "store_confirmed", delay: 3000 },
  store_confirmed: { next: "rider_assigned", delay: 4500 },
  rider_assigned: { next: "picked_up", delay: 5000 },
  picked_up: { next: "on_the_way", delay: 5000 },
  on_the_way: { next: "delivered", delay: 9000 },
};

function ParcelPageInner() {
  const { state, createParcel, advanceParcel, notify } = useApp();
  const router = useRouter();
  const parcelId = useQueryParam("id");
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const [pickupId, setPickupId] = useState("dhanmondi");
  const [dropoffId, setDropoffId] = useState("motijheel");
  const [type, setType] = useState("document");
  const [weight, setWeight] = useState("1");
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cod");
  const [error, setError] = useState("");

  const pickup = dhakaPlaces.find((p) => p.id === pickupId) ?? dhakaPlaces[0];
  const dropoff = dhakaPlaces.find((p) => p.id === dropoffId) ?? dhakaPlaces[1];
  const km = useMemo(() => roadDistanceKm(pickup, dropoff), [pickup, dropoff]);
  const weightKg = Math.max(0.5, Math.min(20, Number(weight) || 0));
  const fee = estimateParcelFee(km, weightKg);

  const parcel = state.parcels.find((p) => p.id === parcelId);

  // Advance the parcel automatically while its tracking screen is open.
  useEffect(() => {
    if (!parcel) return;
    const step = AUTO_PARCEL[parcel.status as (typeof PARCEL_FLOW)[number]];
    if (!step) return;
    const timer = setTimeout(() => {
      advanceParcel(parcel.id, step.next);
    }, step.delay);
    return () => clearTimeout(timer);
  }, [parcel, advanceParcel]);

  if (parcelId) {
    if (!parcel) {
      return (
        <div className="page"><div className="container container-narrow"><div className="card">
          <EmptyState emoji="📦" title={t("Parcel not found", "পার্সেল পাওয়া যায়নি")} text={t("Send a new parcel to get started.", "নতুন পার্সেল পাঠান।")} action={<Link href="/parcel/" className="btn btn-primary">{t("Send a parcel", "পার্সেল পাঠান")}</Link>} />
        </div></div></div>
      );
    }
    const idx = PARCEL_FLOW.indexOf(parcel.status as (typeof PARCEL_FLOW)[number]);
    /* Live map inputs: pickup/drop-off area centroids and rider progress along the parcel flow. */
    const DHAKA = { lat: 23.7461, lng: 90.3742 };
    const fromLL = coordsForPlace(parcel.pickup) ?? DHAKA;
    const toLL = coordsForPlace(parcel.dropoff) ?? DHAKA;
    const live = ["rider_assigned", "picked_up", "on_the_way"].includes(parcel.status);
    const done = parcel.status === "delivered";
    const parcelT: Partial<Record<string, number>> = {
      rider_assigned: -0.15, picked_up: 0.2, on_the_way: 0.6, delivered: 1,
    };
    const mapT: number | null = parcel.status === "cancelled" ? null : (parcelT[parcel.status] ?? null);
    const parcelLabel = ORDER_STATUS_LABELS[parcel.status];
    return (
      <div className="page">
        <div className="container container-narrow">
          <Link href="/orders/" className="back-link"><ArrowLeft size={15} /> {t("All parcels", "সব পার্সেল")}</Link>
          <div className="track-hero">
            <div className="big-em" aria-hidden>{ORDER_STATUS_LABELS[parcel.status].emoji}</div>
            <div className="grow">
              <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.24)", marginBottom: 4 }}>{parcel.id}</span>
              <h2>{pick(locale, ORDER_STATUS_LABELS[parcel.status].en, ORDER_STATUS_LABELS[parcel.status].bn)}</h2>
              <p>{parcel.pickup} → {parcel.dropoff}</p>
            </div>
            <div className="eta-pill"><b>{formatTaka(parcel.fee)}</b><span>{t("Delivery fee", "ডেলিভারি ফি")}</span></div>
          </div>
          <div className="stack mt-3">
            <section className="card">
              <h3 style={{ marginBottom: 14 }}>{t("Parcel progress", "পার্সেলের অগ্রগতি")}</h3>
              <ol className="timeline">
                {PARCEL_FLOW.map((s) => {
                  const i = PARCEL_FLOW.indexOf(s);
                  const ev = parcel.events.find((e) => e.status === s);
                  const done = i < idx;
                  const current = i === idx;
                  const info = ORDER_STATUS_LABELS[s];
                  return (
                    <li key={s} className={`tl-step ${done ? "done" : ""} ${current ? "current" : ""} ${!done && !current ? "upcoming" : ""}`}>
                      <span className="tl-dot" aria-hidden>{done ? "✓" : info.emoji}</span>
                      <div>
                        <b>{s === "store_confirmed" ? t("Parcel confirmed", "পার্সেল নিশ্চিত") : pick(locale, info.en, info.bn)}</b>
                        <span>{ev ? formatDate(ev.at, locale) : current ? t("In progress…", "চলছে…") : t("Pending", "বাকি")}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
            <section className="card stack">
              {parcel.status !== "cancelled" ? (
                <>
                  <LiveMap
                    locale={locale}
                    from={fromLL}
                    to={toLL}
                    fromLabel={parcel.pickup}
                    toLabel={parcel.dropoff}
                    trackCode={trackCodeOf(parcel)}
                    active={live}
                    done={done}
                    status={pick(locale, parcelLabel.en, parcelLabel.bn)}
                    eta={live ? t("On the way", "পথে আছে") : undefined}
                    t={mapT}
                    emoji="🛵"
                  />
                  <TrackCodeRow code={trackCodeOf(parcel)} active={!done} locale={locale} />
                </>
              ) : null}
              <div className="row-wrap">
                <PaymentBadge method={parcel.paymentMethod} locale={locale} />
                <span className="badge badge-gray">⚖️ {parcel.weightKg} kg</span>
                <span className="badge badge-gray">📦 {parcel.parcelType}</span>
                {parcel.riderName ? <span className="badge badge-green">🏍️ {parcel.riderName}</span> : null}
              </div>
              {parcel.note ? <p className="small muted">{t("Note", "নোট")}: {parcel.note}</p> : null}
            </section>
          </div>
        </div>
      </div>
    );
  }

  if (state.settings.enabledServices.parcel === false) {
    return (
      <div className="page"><div className="container container-narrow"><div className="card">
        <EmptyState emoji="📦" title={t("Parcel service is paused", "পার্সেল সেবা এখন বন্ধ")} text={t("The admin has temporarily disabled parcel booking.", "অ্যাডমিন পার্সেল বুকিং সাময়িকভাবে বন্ধ রেখেছেন।")} action={<Link href="/" className="btn btn-primary">{t("Back to home", "হোমে ফিরুন")}</Link>} />
      </div></div></div>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (pickup.id === dropoff.id) {
      setError(t("Pickup and drop-off must be different places.", "পিকআপ ও গন্তব্য আলাদা হতে হবে।"));
      return;
    }
    const res = createParcel({
      pickup: placeLabel(pickup, locale),
      dropoff: placeLabel(dropoff, locale),
      weightKg,
      parcelType: pick(locale, parcelTypes.find((p) => p.key === type)?.en ?? type, parcelTypes.find((p) => p.key === type)?.bn ?? type),
      note: note.trim() || undefined,
      fee,
      paymentMethod: method,
    });
    if (!res.ok) {
      setError(res.message);
      return;
    }
    notify(t("Parcel request created", "পার্সেল রিকোয়েস্ট তৈরি হয়েছে"));
    router.push(`/parcel/?id=${res.id}`);
  };

  return (
    <div className="page">
      <div className="container">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {t("Back to home", "হোমে ফিরুন")}</Link>
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Meera Parcel", "মীরা পার্সেল")}</div>
            <h1>{t("Send a parcel across Dhaka", "ঢাকার ভেতর পার্সেল পাঠান")}</h1>
            <p>{t("Documents, food or a gift — we pick it up and deliver it with status updates.", "ডকুমেন্ট, খাবার বা গিফট — আমরা পিকআপ করে আপডেটসহ পৌঁছে দিই।")}</p>
          </div>
        </div>

        <form className="ride-layout" onSubmit={submit}>
          <div className="stack">
            <section className="card">
              <h3 style={{ marginBottom: 14 }}>{t("Pickup & drop-off", "পিকআপ ও গন্তব্য")}</h3>
              <div className="route-inputs">
                <div className="route-row">
                  <span className="route-dot pickup" aria-hidden>P</span>
                  <label htmlFor="p-pickup" className="sr-only">{t("Pickup area", "পিকআপ এলাকা")}</label>
                  <select id="p-pickup" className="select" value={pickupId} onChange={(e) => setPickupId(e.target.value)}>
                    {dhakaPlaces.map((p) => <option key={p.id} value={p.id}>{t("From", "থেকে")}: {placeLabel(p, locale)}</option>)}
                  </select>
                </div>
                <div className="route-row">
                  <span className="route-dot drop" aria-hidden>D</span>
                  <label htmlFor="p-drop" className="sr-only">{t("Drop-off area", "গন্তব্য এলাকা")}</label>
                  <select id="p-drop" className="select" value={dropoffId} onChange={(e) => setDropoffId(e.target.value)}>
                    {dhakaPlaces.map((p) => <option key={p.id} value={p.id}>{t("To", "গন্তব্য")}: {placeLabel(p, locale)}</option>)}
                  </select>
                </div>
              </div>
              <p className="hint mt-2">{t("Choose an area for pickup and drop-off. The map pins the area centres; the rider shares live GPS for the parcel once assigned.", "পিকআপ ও ডেলিভারির এলাকা বেছে নিন। ম্যাপে এলাকার কেন্দ্রগুলো পিন করা হয়; রাইডার নিয়োগ পেলে পার্সেলের জন্য লাইভ GPS শেয়ার করবেন।")}</p>
            </section>

            <section className="card">
              <h3 style={{ marginBottom: 14 }}>{t("Parcel details", "পার্সেলের বিবরণ")}</h3>
              <div className="choice-grid" style={{ marginBottom: 14 }}>
                {parcelTypes.map((pt) => (
                  <button key={pt.key} type="button" className={`choice ${type === pt.key ? "active" : ""}`} onClick={() => setType(pt.key)} aria-pressed={type === pt.key}>
                    <span className="em" aria-hidden>{pt.emoji}</span>
                    <span><b>{pick(locale, pt.en, pt.bn)}</b></span>
                  </button>
                ))}
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="p-weight">{t("Weight (kg)", "ওজন (কেজি)")}</label>
                  <input id="p-weight" className="input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ""))} placeholder="1" />
                  <span className="hint">{t("Up to 20 kg per parcel. Extra ৳20 per kg above 1 kg.", "প্রতি পার্সেলে সর্বোচ্চ ২০ কেজি। ১ কেজির বেশি হলে প্রতি কেজিতে অতিরিক্ত ৳২০।")}</span>
                </div>
                <div className="field">
                  <label htmlFor="p-note">{t("Note (optional)", "নোট (ঐচ্ছিক)")}</label>
                  <input id="p-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Fragile, call before pickup…", "ভঙ্গুর, পিকআপের আগে ফোন দিন…")} maxLength={120} />
                </div>
              </div>
            </section>
          </div>

          <aside className="sticky-card stack">
            <div className="card">
              <LiveMap
                locale={locale}
                from={{ lat: pickup.lat, lng: pickup.lng }}
                to={{ lat: dropoff.lat, lng: dropoff.lng }}
                fromLabel={placeLabel(pickup, locale)}
                toLabel={placeLabel(dropoff, locale)}
                hideInfo
                t={null}
              />
              <div className="summary-row mt-3"><span>{t("Distance", "দূরত্ব")}</span><span>{km} km</span></div>
              <div className="summary-row"><span>{t("Weight", "ওজন")}</span><span>{weightKg} kg</span></div>
              <div className="summary-row"><span>{t("Base + distance", "বেস + দূরত্ব")}</span><span>{formatTaka(estimateParcelFee(km, 1))}</span></div>
              {weightKg > 1 ? <div className="summary-row"><span>{t("Extra weight", "অতিরিক্ত ওজন")}</span><span>{formatTaka(fee - estimateParcelFee(km, 1))}</span></div> : null}
              <div className="summary-row total"><span>{t("Total fee", "মোট ফি")}</span><span>{formatTaka(fee)}</span></div>

              <div className="label mt-2" style={{ marginBottom: 8 }}>{t("Payment", "পেমেন্ট")}</div>
              <div className="row-wrap" style={{ marginBottom: 12 }}>
                {(["cod", "wallet"] as PaymentMethod[]).map((m) => (
                  <button key={m} type="button" className={`chip ${method === m ? "active" : ""}`} onClick={() => setMethod(m)} aria-pressed={method === m}>
                    {m === "cod" ? `💵 ${t("Cash", "ক্যাশ")}` : `👛 ${t("Wallet", "ওয়ালেট")} · ${formatTaka(state.walletBalance)}`}
                  </button>
                ))}
              </div>
              {error ? <p className="error-text" role="alert">{error}</p> : null}
              <button type="submit" className="btn btn-primary btn-block btn-lg mt-2">
                <PackageCheck size={18} /> {t("Send parcel", "পার্সেল পাঠান")} · {formatTaka(fee)}
              </button>
              <p className="tiny muted row mt-2" style={{ gap: 5, justifyContent: "center" }}><ShieldCheck size={13} /> {t("Estimated fee based on distance and weight", "দূরত্ব ও ওজন অনুযায়ী আনুমানিক ফি")}</p>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}

export default function ParcelPage() {
  return (
    <Suspense fallback={<div className="page"><div className="container"><div className="card"><p className="muted">Loading… · লোড হচ্ছে…</p></div></div></div>}>
      <ParcelPageInner />
    </Suspense>
  );
}
