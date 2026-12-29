"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ShieldCheck, Star } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick, useQueryParam } from "@/lib/hooks";
import { estimateEtaMin, estimateRideFare, roadDistanceKm, dhakaPlaces, placeLabel } from "@/lib/pricing";
import { formatDate, formatTaka, RIDE_FLOW, VEHICLE_INFO } from "@/lib/format";
import { EmptyState, PaymentBadge, RideStatusBadge } from "@/components/ui";
import { LiveMap, TrackCodeRow } from "@/components/LiveMap";
import { coordsForPlace, trackCodeOf } from "@/lib/livemap";
import {
  BOOKING_ID_RE,
  cancelLiveBooking,
  createLiveBooking,
  deviceNotifyKey,
  getLiveBooking,
  liveBookingToRide,
  liveErrorText,
  rateLiveBooking,
} from "@/lib/live";
import type { PaymentMethod, Ride, RideStatus, VehicleType } from "@/lib/types";

function RidePageInner() {
  const { state, saveLiveRide, notify } = useApp();
  const router = useRouter();
  const rideId = useQueryParam("id");
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const [pickupId, setPickupId] = useState("dhanmondi");
  const [dropoffId, setDropoffId] = useState("gulshan");
  const [vehicle, setVehicle] = useState<VehicleType>("bike");
  const [method, setMethod] = useState<PaymentMethod>("cod");
  const [error, setError] = useState("");
  const [booking, setBooking] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [fetchError, setFetchError] = useState("");

  const pickup = dhakaPlaces.find((p) => p.id === pickupId) ?? dhakaPlaces[0];
  const dropoff = dhakaPlaces.find((p) => p.id === dropoffId) ?? dhakaPlaces[1];
  const km = useMemo(() => roadDistanceKm(pickup, dropoff), [pickup, dropoff]);
  const eta = estimateEtaMin(km);
  const fare = (v: VehicleType) => estimateRideFare(v, km);

  // A live ride opened on a new browser/device is fetched from the Worker by its ID.
  const hasLocal = Boolean(state.rides.some((r) => r.id === rideId));
  useEffect(() => {
    if (!rideId || hasLocal || !BOOKING_ID_RE.test(rideId)) return;
    let alive = true;
    setResolving(true);
    setFetchError("");
    getLiveBooking(rideId)
      .then((res) => {
        if (!alive) return;
        if (res.ok && res.data) saveLiveRide(liveBookingToRide(res.data));
        else setFetchError(liveErrorText(res.error, locale));
      })
      .finally(() => { if (alive) setResolving(false); });
    return () => { alive = false; };
  }, [rideId, hasLocal, saveLiveRide, locale]);

  // ------- Active ride view -------
  const ride = state.rides.find((r) => r.id === rideId);
  if (rideId) {
    if (!ride) {
      return (
        <div className="page"><div className="container container-narrow"><div className="card">
          {resolving ? (
            <p className="muted center">{t("Loading ride…", "রাইড লোড হচ্ছে…")}</p>
          ) : (
            <EmptyState emoji="🏍️" title={t("Ride not found", "রাইড পাওয়া যায়নি")} text={fetchError || t("Book a new ride to get started.", "নতুন রাইড বুক করুন।")} action={<Link href="/ride/" className="btn btn-blue">{t("Book a ride", "রাইড বুক করুন")}</Link>} />
          )}
        </div></div></div>
      );
    }
    return <ActiveRide ride={ride} onNew={() => router.push("/ride/")} />;
  }

  const enabled = state.settings.enabledServices.ride !== false;
  if (!enabled) {
    return (
      <div className="page"><div className="container container-narrow"><div className="card">
        <EmptyState emoji="🏍️" title={t("Rides are paused right now", "রাইড সেবা এখন বন্ধ আছে")} text={t("The admin has temporarily disabled ride booking. Please check back soon.", "অ্যাডমিন রাইড বুকিং সাময়িকভাবে বন্ধ রেখেছেন। একটু পরে আবার দেখুন।")} action={<Link href="/" className="btn btn-blue">{t("Back to home", "হোমে ফিরুন")}</Link>} />
      </div></div></div>
    );
  }

  const book = async (e: React.FormEvent) => {
    e.preventDefault();
    if (booking) return;
    setError("");
    if (pickup.id === dropoff.id) {
      setError(t("Pickup and drop-off must be different places.", "পিকআপ ও গন্তব্য আলাদা হতে হবে।"));
      return;
    }
    if (state.settings.maintenanceMode) {
      setError(t("Booking is paused for maintenance.", "রক্ষণাবেক্ষণের কারণে বুকিং বন্ধ আছে।"));
      return;
    }
    if (method !== "cod") {
      setError(t("Only cash payment is available right now.", "এখন শুধু ক্যাশ পেমেন্ট চালু আছে।"));
      return;
    }
    const digits = (state.profile.phone || "").replace(/\D/g, "");
    if (!/^(?:880)?1[3-9]\d{8}$/.test(digits)) {
      setError(t("Add your mobile number first — log in from the account page.", "আগে আপনার মোবাইল নম্বর যোগ করুন — অ্যাকাউন্ট পেজ থেকে লগইন করুন।"));
      return;
    }
    setBooking(true);
    try {
      const res = await createLiveBooking({
        kind: "ride",
        service: vehicle,
        pickup: { name: placeLabel(pickup, locale), label: `${placeLabel(pickup, locale)}, Dhaka`, lat: pickup.lat, lng: pickup.lng },
        drop: { name: placeLabel(dropoff, locale), label: `${placeLabel(dropoff, locale)}, Dhaka`, lat: dropoff.lat, lng: dropoff.lng },
        distanceM: Math.round(km * 1000),
        durationS: Math.round(eta * 60),
        customer: { name: (state.profile.name.trim() || "Meera Customer").slice(0, 60), phone: state.profile.phone },
        notifyKey: deviceNotifyKey(),
      });
      if (!res.ok || !res.data) {
        setError(liveErrorText(res.error, locale));
        return;
      }
      const local = liveBookingToRide(res.data);
      saveLiveRide(local);
      notify(t("Searching for a nearby rider…", "কাছাকাছি রাইডার খোঁজা হচ্ছে…"), "info");
      router.push(`/ride/?id=${local.id}`);
    } finally {
      setBooking(false);
    }
  };

  return (
    <div className="page">
      <div className="container">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {t("Back to home", "হোমে ফিরুন")}</Link>
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Meera Ride", "মীরা রাইড")}</div>
            <h1>{t("Book a ride across Dhaka", "ঢাকায় রাইড বুক করুন")}</h1>
            <p>{t("Fixed, transparent fares — see the price before you confirm.", "স্বচ্ছ ভাড়া — কনফার্ম করার আগেই দাম দেখে নিন।")}</p>
          </div>
        </div>

        <form className="ride-layout" onSubmit={book}>
          <div className="stack">
            <section className="card">
              <h3 style={{ marginBottom: 14 }}>{t("Where to?", "কোথায় যাবেন?")}</h3>
              <div className="route-inputs">
                <div className="route-row">
                  <span className="route-dot pickup" aria-hidden>P</span>
                  <label htmlFor="pickup" className="sr-only">{t("Pickup", "পিকআপ")}</label>
                  <select id="pickup" className="select" value={pickupId} onChange={(e) => setPickupId(e.target.value)}>
                    {dhakaPlaces.map((p) => <option key={p.id} value={p.id}>{pick(locale, "Pickup", "পিকআপ")}: {placeLabel(p, locale)}</option>)}
                  </select>
                </div>
                <div className="route-row">
                  <span className="route-dot drop" aria-hidden>D</span>
                  <label htmlFor="dropoff" className="sr-only">{t("Drop-off", "গন্তব্য")}</label>
                  <select id="dropoff" className="select" value={dropoffId} onChange={(e) => setDropoffId(e.target.value)}>
                    {dhakaPlaces.map((p) => <option key={p.id} value={p.id}>{pick(locale, "Drop-off", "গন্তব্য")}: {placeLabel(p, locale)}</option>)}
                  </select>
                </div>
              </div>
              <div className="row-wrap small muted" style={{ marginTop: 12 }}>
                <span className="badge badge-gray">📏 {km} km</span>
                <span className="badge badge-gray">⏱️ ~{eta} {t("min", "মিনিট")}</span>
                <span className="badge badge-amber">{t("Road distance estimate", "আনুমানিক সড়ক দূরত্ব")}</span>
              </div>
            </section>

            <section className="card">
              <h3 style={{ marginBottom: 14 }}>{t("Choose your ride", "রাইড বেছে নিন")}</h3>
              <div className="stack-sm">
                {(Object.keys(VEHICLE_INFO) as VehicleType[]).map((v) => {
                  const info = VEHICLE_INFO[v];
                  return (
                    <button key={v} type="button" className={`fare-option ${vehicle === v ? "active" : ""}`} onClick={() => setVehicle(v)} aria-pressed={vehicle === v}>
                      <span className="em" aria-hidden>{info.emoji}</span>
                      <span>
                        <b>{pick(locale, info.en, info.bn)}</b>
                        <span>{t("Up to", "সর্বোচ্চ")} {info.seats} {t("seats", "জন")} · {t("base", "বেস")} {formatTaka(info.base)} + {formatTaka(info.perKm)}/km</span>
                      </span>
                      <span className="fare">{formatTaka(fare(v))}</span>
                    </button>
                  );
                })}
              </div>
              <p className="hint mt-2">{t("Fares are calculated from road-distance estimates. The map shows the live road route from OpenStreetMap; the rider's GPS appears here once they start sharing from the rider portal.", "ভাড়া আনুমানিক সড়ক দূরত্ব থেকে হিসাব করা হয়। ম্যাপে OpenStreetMap থেকে আসল সড়ক রুট দেখা যায়; রাইডার পোর্টাল থেকে GPS শেয়ার শুরু করলে এখানে তাঁর অবস্থান দেখা যাবে।")}</p>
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
              <div className="summary-row mt-3"><span>{t("Route", "রুট")}</span><span className="bold">{placeLabel(pickup, locale)} → {placeLabel(dropoff, locale)}</span></div>
              <div className="summary-row"><span>{t("Distance", "দূরত্ব")}</span><span>{km} km</span></div>
              <div className="summary-row"><span>{t("Estimated time", "আনুমানিক সময়")}</span><span>{eta} {t("min", "মিনিট")}</span></div>
              <div className="summary-row total"><span>{t("Fare", "ভাড়া")}</span><span>{formatTaka(fare(vehicle))}</span></div>

              <div className="label mt-2" style={{ marginBottom: 8 }}>{t("Payment", "পেমেন্ট")}</div>
              <div className="row-wrap" style={{ marginBottom: 12 }}>
                <button type="button" className="chip active" onClick={() => setMethod("cod")} aria-pressed>
                  💵 {t("Cash", "ক্যাশ")}
                </button>
                <button type="button" className="chip" disabled aria-pressed={false}>
                  👛 {t("Online payment — soon", "অনলাইন পেমেন্ট — শীঘ্রই")}
                </button>
              </div>
              <p className="hint" style={{ marginBottom: 8 }}>{t("Fare is calculated and confirmed by the server. Pay cash to your rider.", "ভাড়া সার্ভার হিসাব করে নিশ্চিত করে। রাইডারকে ক্যাশে টাকা দিন।")}</p>
              {error ? <p className="error-text" role="alert">{error}</p> : null}
              <button type="submit" className="btn btn-blue btn-block btn-lg mt-2" disabled={booking}>
                {booking ? t("Searching…", "খোঁজা হচ্ছে…") : <>{t("Book", "বুক করুন")} {pick(locale, VEHICLE_INFO[vehicle].en, VEHICLE_INFO[vehicle].bn)} · {formatTaka(fare(vehicle))} <ArrowRight size={18} /></>}
              </button>
              <p className="tiny muted row mt-2" style={{ gap: 5, justifyContent: "center" }}><ShieldCheck size={13} /> {t("OTP verified at trip start", "ট্রিপ শুরুর আগে OTP যাচাই")}</p>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}

function ActiveRide({
  ride,
  onNew,
}: {
  ride: Ride;
  onNew: () => void;
}) {
  const { state, saveLiveRide, advanceRide, rateRide, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const steps: RideStatus[] = RIDE_FLOW.filter((st) => st !== "arriving");
  const liveId = BOOKING_ID_RE.test(ride.id);
  const terminal = ["paid", "rated", "cancelled"].includes(ride.status);
  const [cancelBusy, setCancelBusy] = useState(false);

  // Live updates come from the Worker (customer poll 3.5 s); nothing advances on its own.
  useEffect(() => {
    if (!liveId || terminal) return;
    let alive = true;
    const tick = async () => {
      const res = await getLiveBooking(ride.id);
      if (alive && res.ok && res.data) saveLiveRide(liveBookingToRide(res.data));
    };
    tick();
    const timer = setInterval(tick, 3500);
    return () => { alive = false; clearInterval(timer); };
  }, [liveId, terminal, ride.id, saveLiveRide]);

  const rate = async (n: number) => {
    if (liveId) {
      const res = await rateLiveBooking(ride.id, n);
      if (res.ok && res.data) {
        saveLiveRide(liveBookingToRide(res.data));
        notify(t("Thanks for rating your rider!", "রাইডারকে রেটিং দেওয়ার জন্য ধন্যবাদ!"));
      } else {
        notify(liveErrorText(res.error, locale), "error");
      }
    } else {
      rateRide(ride.id, n);
      notify(t("Thanks for rating your rider!", "রাইডারকে রেটিং দেওয়ার জন্য ধন্যবাদ!"));
    }
  };

  const cancel = async () => {
    if (cancelBusy) return;
    setCancelBusy(true);
    try {
      if (liveId) {
        const res = await cancelLiveBooking(ride.id);
        if (res.ok && res.data) {
          saveLiveRide(liveBookingToRide(res.data));
          notify(t("Ride cancelled", "রাইড বাতিল হয়েছে"), "info");
        } else {
          notify(liveErrorText(res.error, locale), "error");
        }
      } else {
        const res = advanceRide(ride.id, "cancelled");
        notify(res.message, "info");
      }
    } finally {
      setCancelBusy(false);
    }
  };

  const currentIdx = steps.indexOf(ride.status);

  /* Live map inputs: exact Worker pickup/drop coordinates, falling back to area centroids. */
  const DHAKA = { lat: 23.7461, lng: 90.3742 };
  const fromLL = ride.pickupCoords ?? coordsForPlace(ride.pickup) ?? DHAKA;
  const toLL = ride.dropCoords ?? coordsForPlace(ride.dropoff) ?? DHAKA;
  const live = ["accepted", "arriving", "arrived", "started"].includes(ride.status);
  const done = ["completed", "paid", "rated"].includes(ride.status);
  const mapT: number | null = ["searching", "requested", "cancelled"].includes(ride.status)
    ? null
    : ride.status === "started"
      ? 0.45
      : done
        ? 1
        : -0.15;
  const rideLabel = RIDE_LABELS[ride.status];

  return (
    <div className="page">
      <div className="container container-narrow">
        <Link href="/orders/" className="back-link"><ArrowLeft size={15} /> {t("All trips", "সব ট্রিপ")}</Link>

        <div className="track-hero">
          <div className="big-em" aria-hidden>{ride.status === "searching" ? "🔎" : ride.status === "paid" || ride.status === "rated" ? "✅" : ride.status === "cancelled" ? "❌" : "🏍️"}</div>
          <div className="grow">
            <div className="row-wrap" style={{ marginBottom: 4 }}>
              <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}>{ride.id}</span>
              <span className="badge" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}>{pick(locale, VEHICLE_INFO[ride.vehicle].en, VEHICLE_INFO[ride.vehicle].bn)}</span>
            </div>
            <h2>{ride.status === "searching" ? t("Finding a rider near you", "কাছাকাছি রাইডার খোঁজা হচ্ছে") : pick(locale, RIDE_LABELS[ride.status].en, RIDE_LABELS[ride.status].bn)}</h2>
            <p>{ride.pickup} → {ride.dropoff} · {ride.distanceKm} km · {ride.durationMin} {t("min", "মিনিট")}</p>
          </div>
          <div className="eta-pill">
            <b>{formatTaka(ride.fare)}</b>
            <span>{t("Total fare", "মোট ভাড়া")}</span>
          </div>
        </div>

        <div className="stack mt-3">
          {ride.status === "searching" ? (
            <section className="card">
              <div className="row" style={{ gap: 18, flexWrap: "wrap" }}>
                <div className="radar" aria-hidden><span className="inner">🛵</span></div>
                <div className="grow" style={{ minWidth: 200 }}>
                  <h3>{t("Matching you with a nearby rider…", "কাছাকাছি রাইডারের সাথে মেলানো হচ্ছে…")}</h3>
                  <p className="small muted mt-1">{t("This usually takes under a minute. Keep this page open — the status updates automatically when a rider accepts.", "সাধারণত এক মিনিটের কম সময় লাগে। পেজটি খোলা রাখুন — রাইডার নিলেই স্ট্যাটাস আপডেট হবে।")}</p>
                </div>
              </div>
            </section>
          ) : null}

          {!["searching", "paid", "rated", "cancelled"].includes(ride.status) ? (
            <section className="card">
              <h3 style={{ marginBottom: 12 }}>{t("Your rider", "আপনার রাইডার")}</h3>
              <div className="driver-card">
                <div className="avatar" aria-hidden>{(ride.riderName ?? "R").slice(0, 1)}</div>
                <div className="grow">
                  <b>{ride.riderName ?? t("Rider", "রাইডার")}</b>
                  <div className="small muted">
                    {VEHICLE_INFO[ride.vehicle].emoji} {pick(locale, VEHICLE_INFO[ride.vehicle].en, VEHICLE_INFO[ride.vehicle].bn)}
                    {ride.riderVehicle ? ` · ${ride.riderVehicle}` : ""}
                    {typeof ride.riderRating === "number" && ride.riderRating > 0 ? ` · ⭐ ${ride.riderRating.toFixed(1)}` : ""}
                    {ride.riderPhone ? ` · 📞 ${ride.riderPhone}` : ""}
                  </div>
                </div>
                <span className="badge badge-amber">{t("Verified", "যাচাইকৃত")}</span>
              </div>
              {["accepted", "arriving", "arrived"].includes(ride.status) ? (
                <div className="row-wrap mt-3" style={{ gap: 18 }}>
                  <div>
                    <div className="label" style={{ marginBottom: 6 }}>{t("Share this OTP at trip start", "ট্রিপ শুরুর সময় এই OTP দিন")}</div>
                    <div className="otp-box">
                      {ride.otp.split("").map((d, i) => <span key={i}>{d}</span>)}
                    </div>
                  </div>
                  <p className="hint grow" style={{ minWidth: 180 }}>{t("Never share the OTP before your rider arrives at the pickup point.", "রাইডার পিকআপ পয়েন্টে না পৌঁছানো পর্যন্ত OTP শেয়ার করবেন না।")}</p>
                </div>
              ) : null}
            </section>
          ) : null}

          {ride.status === "paid" || ride.status === "rated" ? (
            <section className="card center stack" style={{ alignItems: "center" }}>
              <div style={{ fontSize: 44 }} aria-hidden>{ride.status === "paid" ? "🎉" : "⭐"}</div>
              <div>
                <h3>{t("Trip completed", "যাত্রা সম্পন্ন")}</h3>
                <p className="small muted">{t("Total fare", "মোট ভাড়া")}: <b>{formatTaka(ride.fare)}</b> · {t("paid via", "পেমেন্ট")} {pick(locale, ride.paymentMethod === "wallet" ? "Meera Wallet" : "Cash", ride.paymentMethod === "wallet" ? "মীরা ওয়ালেট" : "ক্যাশ")}</p>
              </div>
              {ride.status === "paid" ? (
                <>
                  <div className="label">{t("Rate your rider", "রাইডারকে রেটিং দিন")}</div>
                  <div className="rating-stars" role="group" aria-label="Rate your rider">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => { void rate(n); }}><Star size={28} fill="currentColor" stroke="none" /></button>
                    ))}
                  </div>
                  <p className="hint">{t("Tap a star to submit your rating.", "রেটিং দিতে একটি তারায় ট্যাপ করুন।")}</p>
                </>
              ) : (
                <div className="badge badge-amber">{t("You rated", "আপনার রেটিং")} {"⭐".repeat(ride.rating ?? 0)}</div>
              )}
              <button type="button" className="btn btn-blue" onClick={onNew}>{t("Book another ride", "আরেকটি রাইড বুক করুন")}</button>
            </section>
          ) : null}

          {ride.status === "cancelled" ? (
            <div className="alert alert-danger"><span aria-hidden>❌</span><div>{t("This ride was cancelled.", "এই রাইডটি বাতিল হয়েছে।")}</div></div>
          ) : null}

          {/* timeline */}
          <section className="card">
            <div className="row-between" style={{ marginBottom: 14 }}>
              <h3>{t("Trip progress", "ট্রিপের অগ্রগতি")}</h3>
              <RideStatusBadge status={ride.status} locale={locale} />
            </div>
            <ol className="timeline">
              {steps.filter((s) => s !== "requested").slice(0, Math.max(4, steps.indexOf(ride.status) + 2)).map((s) => {
                const idx = steps.indexOf(s);
                const ev = ride.events.find((e) => e.status === s);
                const done = idx < currentIdx || ride.status === "rated" || ride.status === "paid";
                const current = idx === currentIdx && ride.status !== "rated";
                return (
                  <li key={s} className={`tl-step ${done ? "done" : ""} ${current ? "current" : ""} ${!done && !current ? "upcoming" : ""}`}>
                    <span className="tl-dot" aria-hidden>{done ? "✓" : RIDE_LABELS[s].emoji}</span>
                    <div>
                      <b>{pick(locale, RIDE_LABELS[s].en, RIDE_LABELS[s].bn)}</b>
                      <span>{ev ? formatDate(ev.at, locale) : current ? t("In progress…", "চলছে…") : t("Pending", "বাকি")}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className="card stack">
            {ride.status !== "cancelled" ? (
              <>
                <LiveMap
                  locale={locale}
                  from={fromLL}
                  to={toLL}
                  fromLabel={ride.pickup}
                  toLabel={ride.dropoff}
                  trackCode={trackCodeOf(ride)}
                  active={live}
                  done={done}
                  status={pick(locale, rideLabel.en, rideLabel.bn)}
                  eta={live ? `${ride.durationMin} ${t("min", "মিনিট")}` : undefined}
                  t={mapT}
                  emoji={VEHICLE_INFO[ride.vehicle].emoji}
                  tripKm={ride.distanceKm}
                />
                <TrackCodeRow code={trackCodeOf(ride)} active={!done} locale={locale} />
              </>
            ) : null}
            <div className="row-wrap">
              <PaymentBadge method={ride.paymentMethod} locale={locale} />
              {ride.riderName && !["searching", "paid", "rated", "cancelled"].includes(ride.status) ? <span className="badge badge-green"><ShieldCheck size={13} /> {t("OTP protected", "OTP সুরক্ষিত")}</span> : null}
            </div>
          </section>

          {["searching", "accepted", "arriving", "arrived"].includes(ride.status) ? (
            <div className="center">
              <button type="button" className="text-btn small" style={{ color: "var(--muted)" }} disabled={cancelBusy} onClick={() => { void cancel(); }}>
                {cancelBusy ? t("Cancelling…", "বাতিল হচ্ছে…") : t("Cancel this ride", "এই রাইড বাতিল করুন")}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const RIDE_LABELS: Record<string, { en: string; bn: string; emoji: string }> = {
  requested: { en: "Requested", bn: "রিকোয়েস্ট পাঠানো", emoji: "📝" },
  searching: { en: "Finding a rider", bn: "রাইডার খোঁজা হচ্ছে", emoji: "🔎" },
  accepted: { en: "Rider accepted", bn: "রাইডার গ্রহণ করেছে", emoji: "✅" },
  arriving: { en: "Rider is arriving", bn: "রাইডার আসছেন", emoji: "🏍️" },
  arrived: { en: "Rider has arrived", bn: "রাইডার পৌঁছেছেন", emoji: "📍" },
  started: { en: "Trip started", bn: "যাত্রা শুরু", emoji: "🚀" },
  completed: { en: "Trip completed", bn: "যাত্রা শেষ", emoji: "🏁" },
  paid: { en: "Fare paid", bn: "ভাড়া পরিশোধিত", emoji: "💳" },
  rated: { en: "Rated", bn: "রেটিং দেওয়া হয়েছে", emoji: "⭐" },
  cancelled: { en: "Cancelled", bn: "বাতিল হয়েছে", emoji: "❌" },
};

export default function RidePage() {
  return (
    <Suspense fallback={<div className="page"><div className="container"><div className="card"><p className="muted">Loading… · লোড হচ্ছে…</p></div></div></div>}>
      <RidePageInner />
    </Suspense>
  );
}
