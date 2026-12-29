"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MapPin, Navigation, Square } from "lucide-react";
import { pick } from "@/lib/hooks";
import { isValidTrackCode, normalizeTrackCode, pushTrack } from "@/lib/livemap";
import type { Locale } from "@/lib/types";

/** A message every 5s keeps us safely inside the Worker's 4s write throttle (minIntervalMs). */
const SEND_EVERY_MS = 5000;
/** How long a fix is considered fresh for the UI. */
const FIX_FRESH_MS = 20000;
const CODE_KEY = "meera-foodi-rider-code";

export interface RiderGpsTask {
  code: string;
  kind: "order" | "ride" | "parcel";
  label: string;
  status: string;
}

type GpsError = "" | "code" | "unsupported" | "denied" | "unavailable" | "timeout" | "network" | "server";

interface Fix {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  at: number;
}

function errorKeyFromGeo(err: GeolocationPositionError): GpsError {
  if (err.code === 1) return "denied";
  if (err.code === 2) return "unavailable";
  if (err.code === 3) return "timeout";
  return "unavailable";
}

export function RiderGpsPanel({
  locale,
  riderName,
  tasks,
}: {
  locale: Locale;
  riderName: string;
  tasks: RiderGpsTask[];
}) {
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const [code, setCode] = useState("");
  const [sharing, setSharing] = useState(false);
  const [pos, setPos] = useState<Fix | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [lastSaved, setLastSaved] = useState(true);
  const [pushes, setPushes] = useState(0);
  const [error, setError] = useState<GpsError>("");
  /* re-render every second while sharing so "last shared Xs ago" stays current */
  const [, setTick] = useState(0);

  const watchRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const codeRef = useRef("");
  const sharingRef = useRef(false);
  const tasksRef = useRef(tasks);
  const riderRef = useRef(riderName);
  const lastFixRef = useRef<Fix | null>(null);
  const lastSentRef = useRef(0);
  const sendingRef = useRef(false);
  tasksRef.current = tasks;
  riderRef.current = riderName;

  /* restore the last used code on this device */
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CODE_KEY);
      if (saved) {
        setCode(saved);
        codeRef.current = saved;
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (watchRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      try {
        navigator.geolocation.clearWatch(watchRef.current);
      } catch {
        // ignore
      }
    }
    watchRef.current = null;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const send = useCallback(async (fix: Fix, trackCode: string) => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    const task = tasksRef.current.find((x) => x.code === trackCode);
    const payload = {
      code: trackCode,
      lat: fix.lat,
      lng: fix.lng,
      accuracy: Number.isFinite(fix.accuracy) ? Math.round(fix.accuracy) : undefined,
      heading: fix.heading !== null && Number.isFinite(fix.heading) ? Math.round(fix.heading) : undefined,
      speed: fix.speed !== null && Number.isFinite(fix.speed) ? Math.max(0, fix.speed) : undefined,
      name: riderRef.current || undefined,
      kind: task?.kind,
      status: task?.status,
    };
    const res = await pushTrack(payload);
    sendingRef.current = false;
    lastSentRef.current = Date.now();
    if (res.ok) {
      setLastSentAt(lastSentRef.current);
      setLastSaved(res.saved !== false);
      setPushes((n) => n + 1);
      setError((e) => (e === "network" || e === "server" ? "" : e));
    } else {
      setError(res.error === "network" ? "network" : "server");
    }
  }, []);

  const stop = useCallback(() => {
    sharingRef.current = false;
    clearTimers();
    setSharing(false);
  }, [clearTimers]);

  const start = useCallback(() => {
    const clean = normalizeTrackCode(codeRef.current);
    if (!isValidTrackCode(clean)) {
      setError("code");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("unsupported");
      return;
    }
    try {
      window.localStorage.setItem(CODE_KEY, clean);
    } catch {
      // ignore storage errors
    }
    codeRef.current = clean;
    setCode(clean);
    setError("");
    setPos(null);
    setLastSentAt(null);
    setPushes(0);
    lastFixRef.current = null;
    lastSentRef.current = 0;
    sendingRef.current = false;
    sharingRef.current = true;
    setSharing(true);
    try {
      watchRef.current = navigator.geolocation.watchPosition(
        (p) => {
          if (!sharingRef.current) return;
          const c = p.coords;
          const fix: Fix = {
            lat: c.latitude,
            lng: c.longitude,
            accuracy: Number.isFinite(c.accuracy) ? c.accuracy : 0,
            heading: c.heading !== null && Number.isFinite(c.heading) ? c.heading : null,
            speed: c.speed !== null && Number.isFinite(c.speed) ? c.speed : null,
            at: Date.now(),
          };
          lastFixRef.current = fix;
          setPos(fix);
          setError((e) => (e === "denied" || e === "unavailable" || e === "timeout" ? "" : e));
          /* first fix, or the previous send is already older than the interval → push right away */
          if (lastSentRef.current === 0 || Date.now() - lastSentRef.current >= SEND_EVERY_MS) {
            void send(fix, codeRef.current);
          }
        },
        (err) => {
          if (!sharingRef.current) return;
          const key = errorKeyFromGeo(err);
          setError(key);
          if (key === "denied") stop();
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 },
      );
    } catch {
      setError("unavailable");
      sharingRef.current = false;
      setSharing(false);
      return;
    }
    /* periodic sender: pushes the latest fix every SEND_EVERY_MS (the Worker also throttles to one write / 4s) */
    timerRef.current = window.setInterval(() => {
      if (!sharingRef.current) return;
      setTick((n) => n + 1);
      const fix = lastFixRef.current;
      if (!fix) return;
      if (Date.now() - lastSentRef.current >= SEND_EVERY_MS) void send(fix, codeRef.current);
    }, 1000);
  }, [send, stop]);

  /* stop sharing when the rider leaves the portal */
  useEffect(() => {
    return () => {
      sharingRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  const chooseCode = (c: string) => {
    if (sharing && normalizeTrackCode(c) !== codeRef.current) stop();
    setCode(c);
    codeRef.current = c;
    setError("");
  };

  const onCodeChange = (raw: string) => {
    if (sharing) stop();
    const v = normalizeTrackCode(raw).replace(/[^A-Z0-9_-]/g, "").slice(0, 40);
    setCode(v);
    codeRef.current = v;
    if (error === "code") setError("");
  };

  const fresh = pos && Date.now() - pos.at <= FIX_FRESH_MS;
  const selectedTask = tasks.find((x) => x.code === code);

  const errorText =
    error === "code"
      ? t("Enter the tracking code shown under the customer's live map (for example RD-XXXXXXXXXX-ABCD).", "ক্রেতার লাইভ ম্যাপের নিচে দেখানো ট্র্যাক কোডটি লিখুন (যেমন RD-XXXXXXXXXX-ABCD)।")
      : error === "unsupported"
        ? t("This browser does not support location sharing. Use Chrome or Firefox on a phone.", "এই ব্রাউজারে লোকেশন শেয়ার চলে না। ফোনে Chrome বা Firefox ব্যবহার করুন।")
        : error === "denied"
          ? t("Location permission was blocked. Allow location for meerafoodi.xyz in your browser settings, then press Start sharing again.", "লোকেশন অনুমতি বন্ধ আছে। ব্রাউজারের সেটিংসে meerafoodi.xyz-এর জন্য লোকেশন চালু করে আবার শেয়ার শুরু করুন।")
          : error === "unavailable"
            ? t("GPS signal is not available right now. Move near a window or outdoors — trying again automatically.", "এখন GPS সিগন্যাল পাওয়া যাচ্ছে না। জানালার কাছে বা খোলা জায়গায় যান — স্বয়ংক্রিয়ভাবে আবার চেষ্টা হবে।")
            : error === "timeout"
              ? t("GPS is taking too long to respond. Keep the page open — trying again automatically.", "GPS সাড়া দিতে দেরি হচ্ছে। পেজটি খোলা রাখুন — স্বয়ংক্রিয়ভাবে আবার চেষ্টা হবে।")
              : error === "network"
                ? t("Could not reach the tracking server. Check your internet connection — retrying every 5 seconds.", "ট্র্যাকিং সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট সংযোগ দেখুন — প্রতি ৫ সেকেন্ডে আবার চেষ্টা হচ্ছে।")
                : error === "server"
                  ? t("The tracking server rejected the update. Check the code and try again.", "ট্র্যাকিং সার্ভার আপডেটটি নেয়নি। কোডটি দেখে আবার চেষ্টা করুন।")
                  : "";

  return (
    <section className="card stack rider-gps" aria-labelledby="rider-gps-title">
      <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
        <h3 id="rider-gps-title" className="row" style={{ gap: 8 }}>
          <Navigation size={18} /> {t("Share live GPS", "লাইভ GPS শেয়ার")}
        </h3>
        <span className={`badge ${sharing ? "badge-green" : "badge-gray"}`}>
          <span className={sharing ? "gps-dot on" : "gps-dot"} aria-hidden /> {sharing ? t("Sharing", "শেয়ার হচ্ছে") : t("Off", "বন্ধ")}
        </span>
      </div>
      <p className="small muted">
        {t(
          "Pick one of your active tasks below, or type the tracking code the customer sees under their live map. While sharing, this page sends your phone's GPS position to meerafoodi.xyz every 5 seconds so the customer can follow you. Keep this page open; sharing stops when you press Stop or leave the page.",
          "নিচের চলমান কাজগুলো থেকে একটি বাছুন, অথবা ক্রেতার লাইভ ম্যাপের নিচে থাকা ট্র্যাক কোডটি লিখুন। শেয়ার চালু থাকলে এই পেজটি প্রতি ৫ সেকেন্ডে আপনার ফোনের GPS অবস্থান meerafoodi.xyz-এ পাঠায় যাতে ক্রেতা আপনাকে ম্যাপে দেখতে পান। পেজটি খোলা রাখুন; Stop চাপলে বা পেজ ছাড়লে শেয়ার বন্ধ হয়ে যাবে।",
        )}
      </p>

      {tasks.length > 0 ? (
        <div className="row-wrap" role="group" aria-label={t("Active tasks", "চলমান কাজ")}>
          {tasks.map((task) => (
            <button
              key={task.code}
              type="button"
              className={`chip ${code === task.code ? "active" : ""}`}
              onClick={() => chooseCode(task.code)}
              aria-pressed={code === task.code}
            >
              {task.kind === "order" ? "🍽️" : task.kind === "ride" ? "🏍️" : "📦"} {task.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="hint">{t("You have no active tasks yet. Accept a delivery, ride or parcel above, then come back to share GPS.", "এখনো কোনো চলমান কাজ নেই। উপরে থেকে ডেলিভারি, রাইড বা পার্সেল নিন, তারপর GPS শেয়ার করুন।")}</p>
      )}

      <div className="form-grid">
        <div className="field">
          <label htmlFor="rider-gps-code">{t("Tracking code", "ট্র্যাক কোড")}</label>
          <input
            id="rider-gps-code"
            className="input"
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            placeholder="RD-XXXXXXXXXX-ABCD"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={sharing}
            aria-describedby="rider-gps-code-hint"
          />
          <span id="rider-gps-code-hint" className="hint">
            {selectedTask
              ? t(`Selected task: ${selectedTask.label}. The customer's map polls this code every 4 seconds.`, `নির্বাচিত কাজ: ${selectedTask.label}। ক্রেতার ম্যাপ প্রতি ৪ সেকেন্ডে এই কোডটি দেখে।`)
              : t("The code is printed under the customer's live map and can be copied there.", "কোডটি ক্রেতার লাইভ ম্যাপের নিচে লেখা থাকে এবং সেখান থেকে কপি করা যায়।")}
          </span>
        </div>
        <div className="field" style={{ justifyContent: "flex-end" }}>
          <div className="row-wrap">
            {sharing ? (
              <button type="button" className="btn btn-danger" onClick={stop}>
                <Square size={15} /> {t("Stop sharing", "শেয়ার বন্ধ করুন")}
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={start} disabled={!code.trim()}>
                <MapPin size={16} /> {t("Start sharing GPS", "GPS শেয়ার শুরু করুন")}
              </button>
            )}
          </div>
          <span className="hint">
            {t("The browser will ask for location permission the first time. Sharing works over HTTPS only.", "প্রথমবার ব্রাউজার লোকেশনের অনুমতি চাইবে। শেয়ার শুধু HTTPS-এ কাজ করে।")}
          </span>
        </div>
      </div>

      {errorText ? (
        <div className={`alert ${error === "denied" || error === "code" || error === "unsupported" ? "alert-danger" : "alert-warn"}`} role="alert">
          <span aria-hidden>{error === "denied" || error === "code" || error === "unsupported" ? "⚠️" : "📡"}</span>
          <div>{errorText}</div>
        </div>
      ) : null}

      {sharing ? (
        <div className="gps-status small" aria-live="polite">
          {!pos ? (
            <span className="muted">📡 {t("Waiting for a GPS fix… Allow location access if your browser asks.", "GPS সিগন্যালের অপেক্ষা… ব্রাউজার অনুমতি চাইলে অনুমতি দিন।")}</span>
          ) : (
            <>
              <span className={fresh ? "badge badge-green" : "badge badge-amber"}>
                <span className={fresh ? "gps-dot on" : "gps-dot"} aria-hidden /> {fresh ? t("GPS fix", "GPS পাওয়া গেছে") : t("Last known fix", "সর্বশেষ অবস্থান")}
              </span>
              <span className="mono small">
                {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}
                {pos.accuracy ? ` · ±${Math.round(pos.accuracy)} m` : ""}
              </span>
              <span className="muted">
                {lastSentAt
                  ? `${t("Shared", "পাঠানো হয়েছে")} ${pushes}× · ${Math.max(0, Math.round((Date.now() - lastSentAt) / 1000))}s ${t("ago", "আগে")}${lastSaved ? "" : ` · ${t("throttled, latest kept", "থ্রটল, সর্বশেষটি রাখা আছে")}`}`
                  : t("Sending your first update…", "প্রথম অবস্থান পাঠানো হচ্ছে…")}
              </span>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
