"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, PackageCheck, ShieldCheck, Star } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick, useQueryParam } from "@/lib/hooks";
import { dhakaPlaces, estimateEtaMin, estimateParcelFee, placeLabel, roadDistanceKm } from "@/lib/pricing";
import { formatDate, formatTaka } from "@/lib/format";
import { EmptyState, PaymentBadge } from "@/components/ui";
import { LiveMap, TrackCodeRow } from "@/components/LiveMap";
import { coordsForPlace, trackCodeOf } from "@/lib/livemap";
import {
  BOOKING_ID_RE,
  cancelLiveBooking,
  createLiveBooking,
  deviceNotifyKey,
  getLiveBooking,
  liveBookingToParcel,
  liveErrorText,
  rateLiveBooking,
} from "@/lib/live";

const parcelTypes = [
  { key: "document", emoji: "📄", en: "Documents", bn: "ডকুমেন্ট" },
  { key: "food", emoji: "🍱", en: "Food", bn: "খাবার" },
  { key: "gift", emoji: "🎁", en: "Gift", bn: "গিফট" },
  { key: "other", emoji: "📦", en: "Other", bn: "অন্যান্য" },
];

const PARCEL_STEPS = ["placed", "rider_assigned", "on_the_way", "delivered"] as const;
const PARCEL_LABELS: Record<string, { en: string; bn: string; emoji: string }> = {
  placed: { en: "Requested — finding a rider", bn: "রিকোয়েস্ট পাঠানো — রাইডার খোঁজা হচ্ছে", emoji: "🔎" },
  rider_assigned: { en: "Rider assigned", bn: "রাইডার নিয়োগ হয়েছে", emoji: "🏍️" },
  on_the_way: { en: "Parcel on the way", bn: "পার্সেল পথে আছে", emoji: "🚚" },
  delivered: { en: "Delivered", bn: "পৌঁছে দেওয়া হয়েছে", emoji: "✅" },
  cancelled: { en: "Cancelled", bn: "বাতিল হয়েছে", emoji: "❌" },
};

function parcelTypeLabel(raw: string, locale: "bn" | "en"): string {
  const hit = parcelTypes.find((p) => p.key === raw || p.en === raw || p.bn === raw);
  if (hit) return pick(locale, hit.en, hit.bn);
  return raw;
}

function ParcelPageInner() {
  const { state, saveLiveParcel, notify } = useApp();
  const router = useRouter();
  const parcelId = useQueryParam("id");
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const [pickupId, setPickupId] = useState("dhanmondi");
  const [dropoffId, setDropoffId] = useState("motijheel");
  const [type, setType] = useState("document");
  const [weight, setWeight] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [fetchError, setFetchError] = useState("");

  const pickup = dhakaPlaces.find((p) => p.id === pickupId) ?? dhakaPlaces[0];
  const dropoff = dhakaPlaces.find((p) => p.id === dropoffId) ?? dhakaPlaces[1];
  const km = useMemo(() => roadDistanceKm(pickup, dropoff), [pickup, dropoff]);
  const weightKg = Math.max(0.5, Math.min(20, Number(weight) || 0));
  const fee = estimateParcelFee(km, type);

  const parcel = state.parcels.find((p) => p.id === parcelId);
  const hasLocal = Boolean(parcel);

  // Open a live parcel by ID on any browser/device.
  useEffect(() => {
    if (!parcelId || hasLocal || !BOOKING_ID_RE.test(parcelId)) return;
    let alive = true;
    setResolving(true);
    setFetchError("");
    getLiveBooking(parcelId)
      .then((res) => {
        if (!alive) return;
        if (res.ok && res.data) saveLiveParcel(liveBookingToParcel(res.data));
        else setFetchError(liveErrorText(res.error, locale));
      })
      .finally(() => { if (alive) setResolving(false); });
    return () => { alive = false; };
  }, [parcelId, hasLocal, saveLiveParcel, locale]);

  const liveId = Boolean(parcel && BOOKING_ID_RE.test(parcel.id));
  const terminal = Boolean(parcel && ["delivered", "cancelled"].includes(parcel.status));
  const parcelPrevRef = useRef({ weightKg: parcel?.weightKg ?? 1, parcelType: parcel?.parcelType ?? "other", note: parcel?.note });
  parcelPrevRef.current = { weightKg: parcel?.weightKg ?? 1, parcelType: parcel?.parcelType ?? "other", note: parcel?.note };
  const parcelLive = parcel?.id;
  const parcelStatus = parcel?.status;

  // Poll the Worker for real status / rider updates; nothing is simulated locally.
  useEffect(() => {
    if (!parcelLive || !liveId || terminal) return;
    let alive = true;
    const tick = async () => {
      const res = await getLiveBooking(parcelLive);
      if (alive && res.ok && res.data) saveLiveParcel(liveBookingToParcel(res.data, parcelPrevRef.current));
    };
    tick();
    const timer = setInterval(tick, 3500);
    return () => { alive = false; clearInterval(timer); };
  }, [parcelLive, liveId, terminal, parcelStatus, saveLiveParcel]);

  if (parcelId) {
    if (!parcel) {
      return (
        <div className="page"><div className="container container-narrow"><div className="card">
          {resolving ? (
            <p className="muted center">{t("Loading parcel…", "পার্সেল লোড হচ্ছে…")}</p>
          ) : (
            <EmptyState emoji="📦" title={t("Parcel not found", "পার্সেল পাওয়া যায়নি")} text={fetchError || t("Send a new parcel to get started.", "নতুন পার্সেল পাঠান।")} action={<Link href="/parcel/" className="btn btn-parcel">{t("Send a parcel", "পার্সেল পাঠান")}</Link>} />
          )}
        </div></div></div>
      );
    }
    const steps = parcel.status === "cancelled" ? PARCEL_STEPS : PARCEL_STEPS;
    const idx = steps.indexOf(parcel.status as (typeof PARCEL_STEPS)[number]);
    const label = PARCEL_LABELS[parcel.status] ?? PARCEL_LABELS.placed;
    /* Live map inputs: exact Worker coordinates, falling back to area centres. */
    const DHAKA = { lat: 23.7461, lng: 90.3742 };
    const fromLL = parcel.pickupCoords ?? coordsForPlace(parcel.pickup) ?? DHAKA;
    const toLL = parcel.dropCoords ?? coordsForPlace(parcel.dropoff) ?? DHAKA;
    const live = ["rider_assigned", "on_the_way"].includes(parcel.status);
    const done = parcel.status === "delivered";
    const cancelled = parcel.status === "cancelled";
    const mapT: number | null = cancelled ? null : parcel.status === "delivered" ? 1 : parcel.status === "on_the_way" ? 0.55 : parcel.status === "rider_assigned" ? -0.15 : null;
    return (
      <div className="page">
        <div className="container container-narrow">
          <Link href="/orders/" className="back-link"><ArrowLeft size={15} /> {t("All parcels", "সব পার্সেল")}</Link>
          <div className="track-hero">
            <div className="big-em" aria-hidden>{cancelled ? "❌" : label.emoji}</div>
            <div className="grow">
              <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.24)", marginBottom: 4 }}>{parcel.id}</span>
              <h2>{pick(locale, label.en, label.bn)}</h2>
              <p>{parcel.pickup} → {parcel.dropoff}</p>
            </div>
            <div className="eta-pill"><b>{formatTaka(parcel.fee)}</b><span>{t("Delivery fee", "ডেলিভারি ফি")}</span></div>
          </div>
          <div className="stack mt-3">
            {parcel.status === "placed" ? (
              <section className="card">
                <div className="row" style={{ gap: 18, flexWrap: "wrap" }}>
                  <div className="radar" aria-hidden><span className="inner">📦</span></div>
                  <div className="grow" style={{ minWidth: 200 }}>
                    <h3>{t("Matching your parcel with a nearby rider…", "কাছাকাছি রাইডারের সাথে পার্সেল মেলানো হচ্ছে…")}</h3>
                    <p className="small muted mt-1">{t("Keep this page open — the status updates automatically when a rider accepts.", "পেজটি খোলা রাখুন — রাইডার নিলেই স্ট্যাটাস আপডেট হবে।")}</p>
                  </div>
                </div>
              </section>
            ) : null}

            {parcel.riderName && !cancelled ? (
              <section className="card">
                <h3 style={{ marginBottom: 12 }}>{t("Your rider", "আপনার রাইডার")}</h3>
                <div className="driver-card">
                  <div className="avatar" aria-hidden>{parcel.riderName.slice(0, 1)}</div>
                  <div className="grow">
                    <b>{parcel.riderName}</b>
                    <div className="small muted">
                      {t("Meera Foodi rider", "মীরা ফুডি রাইডার")}
                      {typeof parcel.riderRating === "number" && parcel.riderRating > 0 ? ` · ⭐ ${parcel.riderRating.toFixed(1)}` : ""}
                      {parcel.riderPhone ? ` · 📞 ${parcel.riderPhone}` : ""}
                    </div>
                  </div>
                  <span className="badge badge-green"><ShieldCheck size={13} /> {t("OTP protected", "OTP সুরক্ষিত")}</span>
                </div>
                {parcel.status === "rider_assigned" && parcel.otp ? (
                  <div className="row-wrap mt-3" style={{ gap: 18 }}>
                    <div>
                      <div className="label" style={{ marginBottom: 6 }}>{t("Share this OTP at pickup", "পিকআপের সময় এই OTP দিন")}</div>
                      <div className="otp-box">{parcel.otp.split("").map((d, i) => <span key={i}>{d}</span>)}</div>
                    </div>
                    <p className="hint grow" style={{ minWidth: 180 }}>{t("Share the OTP only after the rider arrives at the pickup point.", "রাইডার পিকআপ পয়েন্টে পৌঁছানোর পরেই OTP শেয়ার করুন।")}</p>
                  </div>
                ) : null}
              </section>
            ) : null}

            {done ? (
              <section className="card center stack" style={{ alignItems: "center" }}>
                <div style={{ fontSize: 44 }} aria-hidden>{parcel.rating ? "⭐" : "🎉"}</div>
                <div>
                  <h3>{t("Parcel delivered", "পার্সেল পৌঁছে দেওয়া হয়েছে")}</h3>
                  <p className="small muted">{t("Total fee", "মোট ফি")}: <b>{formatTaka(parcel.fee)}</b> · {t("paid by cash", "ক্যাশে পরিশোধিত")}</p>
                </div>
                {liveId && !parcel.rating ? (
                  <>
                    <div className="label">{t("Rate your rider", "রাইডারকে রেটিং দিন")}</div>
                    <div className="rating-stars" role="group" aria-label="Rate your rider">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button key={n} type="button" aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={async () => {
                          const res = await rateLiveBooking(parcel.id, n);
                          if (res.ok && res.data) {
                            saveLiveParcel(liveBookingToParcel(res.data, { weightKg: parcel.weightKg, parcelType: parcel.parcelType, note: parcel.note }));
                            notify(t("Thanks for rating your rider!", "রাইডারকে রেটিং দেওয়ার জন্য ধন্যবাদ!"));
                          } else {
                            notify(liveErrorText(res.error, locale), "error");
                          }
                        }}><Star size={28} fill="currentColor" stroke="none" /></button>
                      ))}
                    </div>
                    <p className="hint">{t("Tap a star to submit your rating.", "রেটিং দিতে একটি তারায় ট্যাপ করুন।")}</p>
                  </>
                ) : parcel.rating ? (
                  <div className="badge badge-amber">{t("You rated", "আপনার রেটিং")} {"⭐".repeat(parcel.rating)}</div>
                ) : null}
                <Link href="/parcel/" className="btn btn-parcel">{t("Send another parcel", "আরেকটি পার্সেল পাঠান")}</Link>
              </section>
            ) : null}

            {cancelled ? (
              <div className="alert alert-danger"><span aria-hidden>❌</span><div>{t("This parcel request was cancelled. No cash was charged.", "এই পার্সেল রিকোয়েস্টটি বাতিল হয়েছে। কোনো টাকা নেওয়া হয়নি।")}</div></div>
            ) : null}

            {!cancelled ? (
              <section className="card">
                <h3 style={{ marginBottom: 14 }}>{t("Parcel progress", "পার্সেলের অগ্রগতি")}</h3>
                <ol className="timeline">
                  {steps.map((s) => {
                    const i = steps.indexOf(s);
                    const ev = parcel.events.find((e) => e.status === s);
                    const isDone = i < idx || done;
                    const current = i === idx && !done;
                    const info = PARCEL_LABELS[s];
                    return (
                      <li key={s} className={`tl-step ${isDone ? "done" : ""} ${current ? "current" : ""} ${!isDone && !current ? "upcoming" : ""}`}>
                        <span className="tl-dot" aria-hidden>{isDone ? "✓" : info.emoji}</span>
                        <div>
                          <b>{pick(locale, info.en, info.bn)}</b>
                          <span>{ev ? formatDate(ev.at, locale) : current ? t("In progress…", "চলছে…") : t("Pending", "বাকি")}</span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ) : null}

            <section className="card stack">
              {!cancelled ? (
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
                    status={pick(locale, label.en, label.bn)}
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
                <span className="badge badge-gray">📦 {parcelTypeLabel(parcel.parcelType, locale)}</span>
                {parcel.riderName ? <span className="badge badge-green">🏍️ {parcel.riderName}</span> : null}
              </div>
              {parcel.note ? <p className="small muted">{t("Note", "নোট")}: {parcel.note}</p> : null}
              {liveId && ["placed", "rider_assigned"].includes(parcel.status) ? (
                <div className="center">
                  <button type="button" className="text-btn small" style={{ color: "var(--muted)" }} onClick={async () => {
                    const res = await cancelLiveBooking(parcel.id);
                    if (res.ok && res.data) {
                      saveLiveParcel(liveBookingToParcel(res.data, { weightKg: parcel.weightKg, parcelType: parcel.parcelType, note: parcel.note }));
                      notify(t("Parcel request cancelled", "পার্সেল রিকোয়েস্ট বাতিল হয়েছে"), "info");
                    } else {
                      notify(liveErrorText(res.error, locale), "error");
                    }
                  }}>
                    {t("Cancel this parcel request", "এই পার্সেল রিকোয়েস্ট বাতিল করুন")}
                  </button>
                </div>
              ) : null}
            </section>
          </div>
        </div>
      </div>
    );
  }

  if (state.settings.enabledServices.parcel === false) {
    return (
      <div className="page"><div className="container container-narrow"><div className="card">
        <EmptyState emoji="📦" title={t("Parcel service is paused", "পার্সেল সেবা এখন বন্ধ")} text={t("The admin has temporarily disabled parcel booking.", "অ্যাডমিন পার্সেল বুকিং সাময়িকভাবে বন্ধ রেখেছেন।")} action={<Link href="/" className="btn btn-parcel">{t("Back to home", "হোমে ফিরুন")}</Link>} />
      </div></div></div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError("");
    if (pickup.id === dropoff.id) {
      setError(t("Pickup and drop-off must be different places.", "পিকআপ ও গন্তব্য আলাদা হতে হবে।"));
      return;
    }
    if (state.settings.maintenanceMode) {
      setError(t("Booking is paused for maintenance.", "রক্ষণাবেক্ষণের কারণে বুকিং বন্ধ আছে।"));
      return;
    }
    const digits = (state.profile.phone || "").replace(/\D/g, "");
    if (!/^(?:880|0)?1[3-9]\d{8}$/.test(digits)) {
      setError(t("Add your mobile number first — log in from the account page.", "আগে আপনার মোবাইল নম্বর যোগ করুন — অ্যাকাউন্ট পেজ থেকে লগইন করুন।"));
      return;
    }
    setSending(true);
    try {
      const typeInfo = parcelTypes.find((p) => p.key === type);
      const typeLabel = typeInfo ? pick(locale, typeInfo.en, typeInfo.bn) : type;
      const etaMin = estimateEtaMin(km);
      const res = await createLiveBooking({
        kind: "parcel",
        service: type,
        pickup: { name: placeLabel(pickup, locale), label: `${placeLabel(pickup, locale)}, Dhaka`, lat: pickup.lat, lng: pickup.lng },
        drop: { name: placeLabel(dropoff, locale), label: `${placeLabel(dropoff, locale)}, Dhaka`, lat: dropoff.lat, lng: dropoff.lng },
        distanceM: Math.round(km * 1000),
        durationS: Math.round(etaMin * 60),
        customer: { name: (state.profile.name.trim() || "Meera Customer").slice(0, 60), phone: state.profile.phone },
        note: note.trim() || `${typeLabel} (${weightKg} kg)`,
        notifyKey: deviceNotifyKey(),
      });
      if (!res.ok || !res.data) {
        setError(liveErrorText(res.error, locale));
        return;
      }
      const local = liveBookingToParcel(res.data, { weightKg, parcelType: typeLabel, note: note.trim() || undefined });
      saveLiveParcel(local);
      notify(t("Parcel request created", "পার্সেল রিকোয়েস্ট তৈরি হয়েছে"));
      router.push(`/parcel/?id=${local.id}`);
    } finally {
      setSending(false);
    }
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
                  <span className="hint">{t("Up to 20 kg per parcel. The rider sees the weight at pickup.", "প্রতি পার্সেলে সর্বোচ্চ ২০ কেজি। পিকআপের সময় রাইডার ওজন দেখবেন।")}</span>
                </div>
                <div className="field">
                  <label htmlFor="p-note">{t("What is inside? (optional)", "ভেতরে কী আছে? (ঐচ্ছিক)")}</label>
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
              <div className="summary-row"><span>{t("Parcel type", "পার্সেলের ধরন")}</span><span>{parcelTypeLabel(type, locale)}</span></div>
              <div className="summary-row"><span>{t("Base + distance", "বেস + দূরত্ব")}</span><span>{formatTaka(fee)}</span></div>
              <div className="summary-row total"><span>{t("Total fee", "মোট ফি")}</span><span>{formatTaka(fee)}</span></div>
              <p className="hint mt-1">{t("Final fare is calculated and confirmed by the server.", "চূড়ান্ত ভাড়া সার্ভার হিসাব করে নিশ্চিত করে।")}</p>

              <div className="label mt-2" style={{ marginBottom: 8 }}>{t("Payment", "পেমেন্ট")}</div>
              <div className="row-wrap" style={{ marginBottom: 12 }}>
                <span className="chip active">💵 {t("Cash", "ক্যাশ")}</span>
                <span className="chip" aria-disabled="true">👛 {t("Online payment — soon", "অনলাইন পেমেন্ট — শীঘ্রই")}</span>
              </div>
              {error ? <p className="error-text" role="alert">{error}</p> : null}
              <button type="submit" className="btn btn-parcel btn-block btn-lg mt-2" disabled={sending}>
                <PackageCheck size={18} /> {sending ? t("Sending…", "পাঠানো হচ্ছে…") : <>{t("Send parcel", "পার্সেল পাঠান")} · {formatTaka(fee)}</>}
              </button>
              <p className="tiny muted row mt-2" style={{ gap: 5, justifyContent: "center" }}><ShieldCheck size={13} /> {t("Pay cash to the rider on delivery", "ডেলিভারির সময় রাইডারকে ক্যাশ দিন")}</p>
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
