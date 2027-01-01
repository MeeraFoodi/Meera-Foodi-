/* Meera Foodi — live ride & parcel bookings + Meera Foodi Rider app API (KV-backed).
 *
 * Customer app:
 *   POST /v1/bookings                         create a ride or parcel booking (status: searching)
 *   GET  /v1/bookings/<id>                    live booking view + rider location (capability = booking id)
 *   POST /v1/bookings/<id>/cancel             cancel while searching / accepted / arrived
 *   POST /v1/bookings/<id>/rate               rate a completed trip (1..5 stars)
 *
 * Meera Foodi Rider app (approved riders only):
 *   POST /v1/rider/login                      exchange a verified Worker login token (SMS / email / Google) for a rider session
 *   GET  /v1/rider/me                         profile, vehicle, fees, online state, active booking, rating
 *   POST /v1/rider/status                     {online: true|false}
 *   POST /v1/rider/location                   live GPS push (also mirrored into the active booking's track)
 *   GET  /v1/rider/requests                   open matching requests + current active booking
 *   POST /v1/rider/bookings/<id>/accept       accept a searching booking (first accept wins)
 *   POST /v1/rider/bookings/<id>/decline      hide a request for this rider
 *   POST /v1/rider/bookings/<id>/cancel       give up an accepted trip before pickup -> back to searching
 *   POST /v1/rider/bookings/<id>/arrive       rider reached pickup (accepted -> arrived)
 *   POST /v1/rider/bookings/<id>/start        {otp} customer pickup PIN (arrived -> in_progress)
 *   POST /v1/rider/bookings/<id>/complete     finish trip (in_progress -> completed) + ledger earning/commission
 *   GET  /v1/rider/trips                      trip history for this rider
 *   GET  /v1/rider/earnings                   ledger entries, balance and today's summary
 *
 * Design notes (honest limits):
 *  - Cloudflare KV is eventually consistent and has no compare-and-swap, so "first accept wins" is a
 *    read-then-write check; at pilot volume this is fine, a Durable Object would make it strictly atomic.
 *  - Live updates are short polling (customer 3.5 s, rider 4 s, GPS 5 s) — Cloudflare KV free tier allows
 *    ~1,000 writes/day, so this is sized for an onboarding pilot rather than city-scale dispatch.
 *  - Payment is cash on completion; the rider ledger records fare earning + commission deduction.
 */

import { orderOffersFor, riderOrderView, isOrderId, orderIsActive } from "./orders.mjs";
import { sanitizeNotifyKey, pushNotification } from "./engagement.mjs";
import { registerRiderPush, notifyOnlineRiders, sendRiderPush } from "./push.mjs";
import { publicPartnerProfileRequest, submitPartnerProfileChange } from "./profiles.mjs";
import { getSettings, findCustomerBlock, partnerSuspended, effectivePartnerPct } from "./platform.mjs";
import { parcelQuote } from "./delivery.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();

export const SEARCH_TTL_MS = 120 * 1000;
/** Nearby dispatch: requests first go to online riders within this radius (metres). */
export const DISPATCH_RADIUS_M = 3000;
/** If nobody within the radius accepts in time, other online matching riders see it too. */
export const DISPATCH_FALLBACK_MS = 45 * 1000;
const LIVE_ONLINE_MS = 120 * 1000;
const LOCATION_TTL_SEC = 2 * 3600;
const TRACK_TTL_SEC = 3600;
const RIDER_TOKEN_TTL_SEC = 90 * 86400;

/** Fare tables mirror apps/flutter/assets/data/catalog.json (VEHICLES / PARCEL_TYPES). */
export const RIDE_SERVICES = {
  bike: { base: 40, perKm: 14 },
  cng: { base: 70, perKm: 22 },
  car: { base: 120, perKm: 32 },
  bicycle: { base: 25, perKm: 8 }
};
export const PARCEL_BASES = { document: 70, food: 90, gift: 100, other: 85 };
export const PARCEL_PER_KM = 14;
const ACTIVE_STATUSES = ["accepted", "arrived", "in_progress"];
const BOOKING_ID_RE = /^(RD|PL)-[A-F0-9]{10}$/;
const RIDER_TOKEN_RE = /^Bearer\s+([A-Za-z0-9_\-.]+)$/;

/* ------------------------------- helpers -------------------------------- */
export function jres(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function b64url(bytes) {
  let s = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(str) {
  str = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function hex(bytes) {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < a.length; i++) s += a[i].toString(16).padStart(2, "0");
  return s;
}
export function randomHex(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return hex(b);
}
export function randomOtp() {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return String(1000 + (b[0] % 9000));
}
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function tokenSecret(env) {
  return (env && env.TOKEN_SECRET && String(env.TOKEN_SECRET).length >= 16) ? String(env.TOKEN_SECRET) : "meera-dev-only-token-secret";
}
async function hmac(env, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(tokenSecret(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))));
}
async function signToken(env, payload) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  return body + "." + (await hmac(env, body));
}
async function verifyToken(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  if (!safeEqual(await hmac(env, parts[0]), parts[1])) return null;
  try {
    const payload = JSON.parse(dec.decode(fromB64url(parts[0])));
    if (!payload || typeof payload !== "object") return null;
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) { return null; }
}
export function clientIp(req) {
  return (req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For") || "local").split(",")[0].trim();
}
export function cleanStr(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}
export function digits(v) { return String(v == null ? "" : v).replace(/\D/g, ""); }
export function normalizeBdPhone(input) {
  let d = String(input || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+880")) d = d.slice(4);
  else if (d.startsWith("880")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  if (!/^1[3-9]\d{8}$/.test(d)) return null;
  return "+880" + d;
}
export async function readJsonLimited(req, maxLen) {
  let text;
  try { text = await req.text(); } catch (e) { return { error: "bad_request" }; }
  if (text.length > maxLen) return { error: "payload_too_large" };
  try {
    const data = JSON.parse(text || "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "bad_request" };
    return { data };
  } catch (e) { return { error: "bad_request" }; }
}
export async function bumpDaily(env, key, limit) {
  const n = parseInt((await env.KV.get(key)) || "0", 10) + 1;
  await env.KV.put(key, String(n), { expirationTtl: 86400 });
  return n > limit;
}
export async function kvList(env, prefix, limit) {
  if (!env.KV || typeof env.KV.list !== "function") return [];
  const out = [];
  let cursor;
  do {
    const res = await env.KV.list({ prefix, limit: Math.min(1000, limit || 1000), cursor });
    out.push(...(res.keys || []).map(k => k.name));
    cursor = res.list_complete === false && res.cursor ? res.cursor : null;
  } while (cursor && out.length < (limit || 1000));
  return out.slice(0, limit || 1000);
}
/** Safe KV.list for cold paths: returns null instead of throwing when the
 * Cloudflare KV free-tier daily list quota (1,000 ops/day) is exhausted. */
export async function kvListSafe(env, prefix, limit) {
  try { return await kvList(env, prefix, limit); } catch (e) { return null; }
}
/** Single-key JSON index helpers. Hot paths (dispatch, login, catalogue) read
 * an index key with KV.get instead of calling KV.list on every poll. */
export async function kvIndexRead(env, key) {
  const raw = await env.KV.get(key);
  if (raw === null || raw === undefined || raw === "") return null;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : null;
  } catch (e) { return null; }
}
export async function kvIndexAdd(env, key, id) {
  if (!id) return;
  const cur = (await kvIndexRead(env, key)) || [];
  if (cur.includes(id)) return;
  cur.push(id);
  await env.KV.put(key, JSON.stringify(cur));
}
export async function kvIndexRemove(env, key, id) {
  const cur = await kvIndexRead(env, key);
  if (!cur || !cur.includes(id)) return;
  const next = cur.filter((x) => x !== id);
  if (next.length) await env.KV.put(key, JSON.stringify(next));
  else await env.KV.delete(key);
}

/** Best-effort repair of a partner application's lookup/list indexes.
 * Legacy applications (submitted before the email index or `papps:all` existed)
 * are otherwise invisible to Google/email login while KV.list is quota-limited.
 * Missing keys are filled in; existing keys are never overwritten. Never throws:
 * index maintenance must not break login or admin actions. */
export async function ensurePartnerIndexes(env, app) {
  if (!app || !app.id || !app.type || !env || !env.KV) return;
  const d = app.data || {};
  try {
    if (d.phone) {
      const key = "pidx:phone:" + app.type + ":" + d.phone;
      if (!(await env.KV.get(key))) await env.KV.put(key, app.id);
    }
  } catch (e) {}
  try {
    const email = String(d.email || "").trim().toLowerCase();
    if (email) {
      const key = "pidx:email:" + app.type + ":" + email;
      if (!(await env.KV.get(key))) await env.KV.put(key, app.id);
    }
  } catch (e) {}
  try { await kvIndexAdd(env, "papps:all", app.id); } catch (e) {}
}
export async function kvGetJson(env, key) {
  const raw = await env.KV.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
export async function kvPutJson(env, key, value, opts) { await env.KV.put(key, JSON.stringify(value), opts); }

export async function riderFees(env) {
  const stored = await kvGetJson(env, "fees:v1");
  const r = stored && stored.rider ? stored.rider : {};
  const pct = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 40 ? Number(v) : d);
  return {
    version: stored && stored.version ? stored.version : 1,
    currency: "BDT",
    rideCommissionPct: pct(r.rideCommissionPct, 15),
    deliveryCommissionPct: pct(r.deliveryCommissionPct, 15),
    parcelCommissionPct: pct(r.parcelCommissionPct, 15),
    payoutFeeBdt: Number.isFinite(Number(r.payoutFeeBdt)) ? Number(r.payoutFeeBdt) : 10,
    minPayoutBdt: Number.isFinite(Number(r.minPayoutBdt)) ? Number(r.minPayoutBdt) : 100,
    payoutScheduleBn: r.payoutScheduleBn || "প্রতি সোমবার ও বৃহস্পতিবার, বিকেল ৫টার মধ্যে",
    payoutScheduleEn: r.payoutScheduleEn || "Every Monday & Thursday, by 5 PM",
    noteBn: r.noteBn || "",
    noteEn: r.noteEn || ""
  };
}

/* ------------------------------ geo / fare ------------------------------- */
export function normPoint(raw, label) {
  raw = raw && typeof raw === "object" ? raw : {};
  const lat = Number(raw.lat), lng = Number(raw.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { error: "invalid_" + label };
  }
  // Pilot service area: Bangladesh bounding box (same as Worker geocoding).
  if (lat < 20.5 || lat > 26.7 || lng < 88.0 || lng > 92.7) return { error: "outside_bd" };
  const name = cleanStr(raw.name || raw.label, 80);
  const full = cleanStr(raw.label || raw.name, 180);
  if (name.length < 1 || full.length < 1) return { error: "invalid_" + label };
  return { name, label: full, lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
}
export function round5(value) { return Math.round(value / 5) * 5; }
/** Great-circle distance between two `{lat, lng}` points in metres. */
export function haversineM(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
/** Rough pickup ETA from straight-line distance; refined by the road route in the app. */
export function estimatePickupEtaS(distanceM, kind, service) {
  const speeds = { bike: 24, cng: 20, car: 24, bicycle: 10, document: 20, food: 20, gift: 20, other: 20 };
  const speed = (kind === "ride" ? speeds[service] : 20) || 20;
  return Math.max(60, Math.round((distanceM / 1000 / speed) * 3600 + 60));
}
export function fareFor(kind, service, distanceM, pricing, points) {
  const km = Math.round((distanceM / 1000) * 10) / 10;
  if (kind === "ride") {
    const custom = pricing && pricing.ride && pricing.ride[service];
    const v = custom && Number.isFinite(Number(custom.base)) && Number.isFinite(Number(custom.perKm))
      ? { base: Number(custom.base), perKm: Number(custom.perKm) } : RIDE_SERVICES[service];
    if (!v) return null;
    return { km, fare: round5(v.base + v.perKm * km) };
  }
  /* Parcel base fares / per-km / minimum / maximum plus optional district
   * add-ons come from the shared delivery pricing engine. */
  const quote = parcelQuote(pricing || {}, service, distanceM, {
    bases: PARCEL_BASES,
    defaultPerKm: PARCEL_PER_KM,
    pickup: points && points.pickup,
    drop: points && points.drop
  });
  if (!quote) return null;
  return { km: quote.km, fare: quote.fare };
}

/* ------------------------------ views ------------------------------------ */
function publicPoint(p) {
  return { name: p.name, label: p.label, lat: p.lat, lng: p.lng };
}
function riderSummary(booking) {
  if (!booking.rider) return null;
  return {
    id: booking.riderId,
    name: booking.rider.name,
    phone: booking.rider.phone,
    vehicleType: booking.rider.vehicleType,
    vehicleModel: booking.rider.vehicleModel,
    vehicleReg: booking.rider.vehicleReg,
    vehiclePhotoUrl: booking.rider.vehiclePhotoUrl || null,
    rating: booking.rider.rating || 5,
    trips: booking.rider.trips || 0
  };
}
export function customerView(booking, riderLocation) {
  const out = {
    id: booking.id,
    kind: booking.kind,
    service: booking.service,
    status: booking.status,
    payment: "cash",
    pickup: publicPoint(booking.pickup),
    drop: publicPoint(booking.drop),
    distanceM: booking.distanceM,
    durationS: booking.durationS,
    km: booking.km,
    fare: booking.fare,
    pickupOtp: booking.pickupOtp,
    customer: booking.customer,
    note: booking.note || "",
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    expiresAt: booking.expiresAt || 0,
    acceptedAt: booking.acceptedAt || 0,
    arrivedAt: booking.arrivedAt || 0,
    startedAt: booking.startedAt || 0,
    completedAt: booking.completedAt || 0,
    cancelledAt: booking.cancelledAt || 0,
    cancelBy: booking.cancelBy || "",
    cancelReason: booking.cancelReason || "",
    rider: riderSummary(booking),
    riderLocation: riderLocation || null,
    rating: booking.rating || null,
    riderEarning: booking.status === "completed" ? booking.riderEarning : undefined,
    commission: booking.status === "completed" ? booking.commission : undefined
  };
  return out;
}
export function riderBookingView(booking, { forOffer = false } = {}) {
  const out = {
    id: booking.id,
    kind: booking.kind,
    service: booking.service,
    status: booking.status,
    payment: "cash",
    pickup: publicPoint(booking.pickup),
    drop: publicPoint(booking.drop),
    distanceM: booking.distanceM,
    durationS: booking.durationS,
    km: booking.km,
    fare: booking.fare,
    commission: booking.commission,
    riderEarning: booking.riderEarning,
    note: booking.note || "",
    customer: {
      name: booking.customer && booking.customer.name ? booking.customer.name : "",
      // The customer phone is only shared after accepting the trip.
      phone: forOffer ? "" : (booking.customer && booking.customer.phone) || ""
    },
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    expiresAt: booking.expiresAt || 0,
    acceptedAt: booking.acceptedAt || 0,
    arrivedAt: booking.arrivedAt || 0,
    startedAt: booking.startedAt || 0,
    completedAt: booking.completedAt || 0,
    cancelledAt: booking.cancelledAt || 0,
    cancelBy: booking.cancelBy || "",
    rating: forOffer ? undefined : (booking.rating || null)
  };
  return out;
}

/* ----------------------------- rider auth -------------------------------- */
export async function riderAuth(env, req) {
  const m = RIDER_TOKEN_RE.exec(req.headers.get("Authorization") || "");
  if (!m) return { error: jres({ ok: false, error: "invalid_token" }, 401) };
  const payload = await verifyToken(env, m[1]);
  if (!payload || payload.kind !== "rider" || !payload.sub) return { error: jres({ ok: false, error: "invalid_token" }, 401) };
  const app = await kvGetJson(env, "papp:" + payload.sub);
  if (!app || app.type !== "rider") return { error: jres({ ok: false, error: "invalid_token" }, 401) };
  if (partnerSuspended(app)) return { error: jres({ ok: false, error: "account_suspended", accountStatus: "suspended" }, 403) };
  if (app.status !== "approved") return { error: jres({ ok: false, error: "not_approved", status: app.status }, 403) };
  return { app };
}
export async function riderRating(env, riderId) {
  const rec = await kvGetJson(env, "rider:rating:" + riderId);
  if (!rec || !rec.count) return { rating: 5, count: 0 };
  return { rating: Math.round((rec.sum / rec.count) * 10) / 10, count: rec.count };
}
async function riderTripIds(env, riderId) {
  const idxKey = "rtrips:" + riderId;
  const idx = await kvIndexRead(env, idxKey);
  if (idx !== null) return idx;
  // Legacy riders (before the index existed): scan once when KV.list works, then cache.
  const keys = await kvListSafe(env, "rtrip:" + riderId + ":", 500);
  if (keys === null) return [];
  const ids = [];
  for (const k of keys.sort()) {
    const v = await kvGetJson(env, k);
    if (typeof v === "string" && v && !ids.includes(v)) ids.push(v);
  }
  try { await env.KV.put(idxKey, JSON.stringify(ids)); } catch (e) {}
  return ids;
}
export async function riderTripsCount(env, riderId) {
  // Hot path (login + /v1/rider/me): never requires KV.list.
  const idx = await kvIndexRead(env, "rtrips:" + riderId);
  if (idx !== null) return idx.length;
  return (await riderTripIds(env, riderId)).length;
}
async function riderProfile(env, app, origin) {
  const d = app.data || {};
  const rating = await riderRating(env, app.id);
  const trips = await riderTripsCount(env, app.id);
  const state = await kvGetJson(env, "rider:state:" + app.id);
  const online = !!(state && state.online && Date.now() - (state.at || 0) < LIVE_ONLINE_MS);
  const cur = await activeRecordFor(env, app.id);
  let activeBooking = null;
  if (cur) activeBooking = cur.isOrder ? riderOrderView(cur.record) : riderBookingView(cur.record);
  const photo = (id) => (id ? origin + "/v1/media/" + id : null);
  return {
    id: app.id,
    status: app.status,
    fullName: d.fullName || "",
    phone: d.phone || "",
    email: d.email || "",
    vehicleType: d.vehicleType || "",
    vehicleModel: d.vehicleModel || "",
    vehicleReg: d.vehicleReg || "",
    vehiclePhotoUrl: photo(d.vehiclePhoto),
    selfieUrl: photo(d.selfiePhoto),
    licenceNumber: d.licenceNumber || "",
    payoutAccount: {
      method: d.account && d.account.method || "",
      name: d.account && d.account.name || "",
      numberLast4: String((d.account && d.account.number) || "").slice(-4)
    },
    approvedAt: app.approvedAt || 0,
    rating: rating.rating,
    ratingCount: rating.count,
    trips,
    online,
    activeBooking,
    profileRequest: publicPartnerProfileRequest(app.profileRequest)
  };
}

/* --------------------------- login (approval) ----------------------------- */
function applicationSummary(app) {
  const d = app.data || {};
  return {
    id: app.id,
    type: "rider",
    status: app.status,
    issues: app.issues || [],
    reviewNote: app.reviewNote || "",
    submittedAt: app.submittedAt || 0,
    updatedAt: app.updatedAt || 0,
    approvedAt: app.approvedAt || 0,
    fullName: d.fullName || "",
    vehicleType: d.vehicleType || "",
    vehicleModel: d.vehicleModel || "",
    vehicleReg: d.vehicleReg || ""
  };
}
async function findRiderForLoginToken(env, payload) {
  const kind = String(payload.kind || "");
  if (kind === "sms") {
    const phone = normalizeBdPhone(payload.target);
    if (!phone) return { error: "invalid_token" };
    const id = await env.KV.get("pidx:phone:rider:" + phone);
    if (!id) return { app: null };
    const app = await kvGetJson(env, "papp:" + id);
    if (!app || app.type !== "rider" || !app.data || app.data.phone !== phone) return { app: null };
    return { app };
  }
  if (kind === "email" || kind === "google") {
    const email = String(payload.email || payload.target || "").trim().toLowerCase();
    if (!email) return { error: "invalid_token" };
    const id = await env.KV.get("pidx:email:rider:" + email);
    if (id) {
      const app = await kvGetJson(env, "papp:" + id);
      if (app && app.type === "rider" && app.data && String(app.data.email || "").toLowerCase() === email) return { app };
    }
    // Fallback for applications whose email index is missing: first the
    // single-key application index, then a best-effort list scan only when the
    // KV.list quota allows it. Never fail login with a 500 because list is blocked.
    const idxIds = (await kvIndexRead(env, "papps:all")) || [];
    for (const id of idxIds) {
      const app = await kvGetJson(env, "papp:" + id);
      if (app && app.type === "rider" && app.data && String(app.data.email || "").toLowerCase() === email) return { app };
    }
    const keys = await kvListSafe(env, "papp:", 500);
    if (keys) {
      for (const k of keys) {
        const app = await kvGetJson(env, k);
        if (app && app.type === "rider" && app.data && String(app.data.email || "").toLowerCase() === email) return { app };
      }
    }
    return { app: null };
  }
  return { error: "invalid_token" };
}
async function riderLogin(env, req) {
  const ip = clientIp(req);
  if (await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10) + ":rlogin", 120)) {
    return jres({ ok: false, error: "rate_limited" }, 429);
  }
  const parsed = await readJsonLimited(req, 8 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const loginToken = String(parsed.data.loginToken || "").trim();
  if (!loginToken) return jres({ ok: false, error: "login_token_required" }, 400);
  const payload = await verifyToken(env, loginToken);
  if (!payload || !["sms", "email", "google"].includes(String(payload.kind || ""))) {
    return jres({ ok: false, error: "invalid_login_token" }, 401);
  }
  const found = await findRiderForLoginToken(env, payload);
  if (found.error) return jres({ ok: false, error: found.error }, 401);
  const app = found.app;
  if (!app) return jres({ ok: false, error: "not_applied", applyUrl: "https://meerafoodi.xyz/rider" }, 404);
  // Heal legacy/missing lookup indexes (email, phone, papps:all) on every
  // successful login, whichever identifier found the application. For example
  // one phone-OTP login makes the same rider visible to Google/email login.
  await ensurePartnerIndexes(env, app);
  if (partnerSuspended(app)) {
    return jres({ ok: false, error: "account_suspended", accountStatus: "suspended", reason: app.suspendReason || "" }, 403);
  }
  if (app.status !== "approved") {
    const code = app.status === "pending_review" ? "application_pending"
      : app.status === "needs_info" ? "application_needs_info"
        : app.status === "rejected" ? "application_rejected" : "not_approved";
    return jres({ ok: false, error: code, application: applicationSummary(app), portalUrl: "https://meerafoodi.xyz/rider" }, 403);
  }
  const now = Math.floor(Date.now() / 1000);
  const token = await signToken(env, { kind: "rider", sub: app.id, typ: "rider", iat: now, exp: now + RIDER_TOKEN_TTL_SEC });
  const origin = new URL(req.url).origin;
  return jres({
    ok: true,
    token,
    rider: await riderProfile(env, app, origin),
    fees: await riderFees(env),
    portalUrl: "https://meerafoodi.xyz/rider"
  });
}

/* --------------------------- booking helpers ----------------------------- */
export function dayStartBst(now) {
  const bst = new Date(now + 6 * 3600 * 1000);
  return Date.UTC(bst.getUTCFullYear(), bst.getUTCMonth(), bst.getUTCDate()) - 6 * 3600 * 1000;
}
function bookingHistory(booking, at, action, by, note) {
  booking.history = (booking.history || []).concat([{ at, action, by, note: note || "" }]).slice(-40);
}
async function expireIfStale(env, booking) {
  if (booking.status === "searching" && booking.expiresAt && Date.now() > booking.expiresAt) {
    booking.status = "expired";
    booking.cancelReason = "no_rider";
    booking.expiredAt = Date.now();
    booking.updatedAt = booking.expiredAt;
    bookingHistory(booking, booking.expiredAt, "expired", "system", "no rider accepted in time");
    await kvPutJson(env, "book:" + booking.id, booking);
    await kvIndexRemove(env, "open:books", booking.id);
    return true;
  }
  return false;
}
/** Loads the rider's current active ride / parcel / order (whichever the pointer holds). */
export async function activeRecordFor(env, riderId) {
  if (!riderId) return null;
  const id = await env.KV.get("rider:active:" + riderId);
  if (!id) return null;
  if (isOrderId(id)) {
    const o = await kvGetJson(env, "order:" + id);
    if (o && o.riderId === riderId && orderIsActive(o.status)) return { record: o, isOrder: true };
  } else {
    const b = await kvGetJson(env, "book:" + id);
    if (b && b.riderId === riderId && ACTIVE_STATUSES.includes(b.status)) return { record: b, isOrder: false };
  }
  await clearActive(env, riderId, id);
  return null;
}

export async function clearActive(env, riderId, bookingId) {
  if (!riderId) return;
  const cur = await env.KV.get("rider:active:" + riderId);
  if (cur === bookingId) await env.KV.delete("rider:active:" + riderId);
}
async function riderLocationFor(env, booking) {
  if (!booking.riderId || !ACTIVE_STATUSES.includes(booking.status)) return null;
  const loc = await kvGetJson(env, "rloc:" + booking.riderId);
  if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) return null;
  const ageMs = Math.max(0, Date.now() - (loc.at || 0));
  return {
    lat: loc.lat, lng: loc.lng, heading: loc.heading ?? null, speed: loc.speed ?? null,
    accuracy: loc.accuracy ?? null, at: loc.at || 0, ageMs, stale: ageMs > 45000
  };
}
export async function ledgerEntries(env, partnerId) {
  const idxKey = "ledgeridx:" + partnerId;
  const fullKey = "ledgeridxfull:" + partnerId;
  const saved = await kvIndexRead(env, idxKey);
  let ids = saved || [];
  if (saved === null || !(await env.KV.get(fullKey))) {
    const retryKey = "ledgeridxretry:" + partnerId;
    if (!(await env.KV.get(retryKey))) {
      const keys = await kvListSafe(env, "ledger:" + partnerId + ":", 1000);
      if (keys !== null) {
        const fromList = keys.map((k) => k.slice(("ledger:" + partnerId + ":").length));
        ids = Array.from(new Set([...ids, ...fromList])).sort();
        try {
          await env.KV.put(idxKey, JSON.stringify(ids));
          await env.KV.put(fullKey, "1");
        } catch (e) {}
      } else {
        try { await env.KV.put(retryKey, "1", { expirationTtl: 600 }); } catch (e) {}
      }
    }
  }
  const entries = [];
  for (const id of ids) {
    const e = await kvGetJson(env, "ledger:" + partnerId + ":" + id);
    if (e) entries.push(e);
  }
  entries.sort((a, b) => b.at - a.at);
  const balance = entries.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  return { entries, balance };
}
export async function addLedger(env, partnerId, { type, amount, title, note, ref }) {
  const at = Date.now();
  const id = String(at).padStart(14, "0") + "-" + randomHex(3);
  const rec = { id, partnerId, type, amount, title, note: note || "", ref: ref || "", at, by: "booking" };
  await kvPutJson(env, "ledger:" + partnerId + ":" + id, rec);
  await kvIndexAdd(env, "ledgeridx:" + partnerId, id);
  return rec;
}
function newBookingId(kind) {
  return (kind === "parcel" ? "PL-" : "RD-") + randomHex(5).toUpperCase();
}

/* ------------------------- customer booking API -------------------------- */
async function createBooking(env, req) {
  const ip = clientIp(req);
  const day = new Date().toISOString().slice(0, 10);
  if (await bumpDaily(env, "cnt:ip:" + ip + ":" + day + ":book", 40)) {
    return jres({ ok: false, error: "rate_limited" }, 429);
  }
  const parsed = await readJsonLimited(req, 8 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data;
  const kind = body.kind === "ride" ? "ride" : body.kind === "parcel" ? "parcel" : "";
  if (!kind) return jres({ ok: false, error: "invalid_kind" }, 400);
  const settings = await getSettings(env);
  if (settings.maintenance) return jres({ ok: false, error: "maintenance", message: settings.maintenanceMessage }, 503);
  if (!settings.features[kind]) return jres({ ok: false, error: "service_disabled", service: kind }, 403);
  if (!settings.payments.cash) return jres({ ok: false, error: "cod_disabled" }, 403);
  if (body.payment && String(body.payment) !== "cash") return jres({ ok: false, error: "online_payment_unavailable" }, 403);
  const service = cleanStr(body.service, 20).toLowerCase();
  if (kind === "ride" && !RIDE_SERVICES[service]) return jres({ ok: false, error: "invalid_service" }, 400);
  if (kind === "parcel" && !(service in PARCEL_BASES)) return jres({ ok: false, error: "invalid_service" }, 400);

  const pickup = normPoint(body.pickup, "pickup");
  if (pickup.error) return jres({ ok: false, error: pickup.error, field: "pickup" }, 400);
  const drop = normPoint(body.drop, "drop");
  if (drop.error) return jres({ ok: false, error: drop.error, field: "drop" }, 400);
  const distanceM = Number(body.distanceM), durationS = Number(body.durationS);
  if (!Number.isFinite(distanceM) || distanceM < 100 || distanceM > 200000) {
    return jres({ ok: false, error: "invalid_distance" }, 400);
  }
  if (!Number.isFinite(durationS) || durationS < 30 || durationS > 30000) {
    return jres({ ok: false, error: "invalid_duration" }, 400);
  }
  const c = body.customer && typeof body.customer === "object" ? body.customer : {};
  const name = cleanStr(c.name, 60);
  const phone = normalizeBdPhone(c.phone);
  if (name.length < 2) return jres({ ok: false, error: "invalid_customer_name", field: "name" }, 400);
  if (!phone) return jres({ ok: false, error: "invalid_phone", field: "phone" }, 400);
  const blk = await findCustomerBlock(env, { phone });
  if (blk) return jres({ ok: false, error: "account_suspended", accountStatus: blk.type || "suspended" }, 403);
  const note = cleanStr(body.note, 240);
  if (kind === "parcel" && note.length < 2) return jres({ ok: false, error: "parcel_note_required", field: "note" }, 400);

  const quote = fareFor(kind, service, distanceM, settings.pricing, { pickup, drop });
  if (!quote) return jres({ ok: false, error: "invalid_service" }, 400);
  const fees = await riderFees(env);
  const commissionPct = kind === "ride" ? fees.rideCommissionPct : fees.parcelCommissionPct;
  const commission = Math.round((quote.fare * commissionPct) / 100);
  const now = Date.now();
  const id = newBookingId(kind);
  const notifyKey = sanitizeNotifyKey(body.notifyKey);
  const booking = {
    id, kind, service, status: "searching", payment: "cash",
    pickup, drop,
    distanceM: Math.round(distanceM), durationS: Math.round(durationS),
    km: quote.km, fare: quote.fare,
    commissionPct, commission, riderEarning: quote.fare - commission,
    pickupOtp: randomOtp(),
    customer: { name, phone },
    note,
    createdAt: now, updatedAt: now, expiresAt: now + SEARCH_TTL_MS,
    history: [{ at: now, action: "created", by: "customer", note: kind + ":" + service }]
  };
  if (notifyKey) booking.notifyKey = notifyKey;
  await kvPutJson(env, "book:" + id, booking);
  await kvIndexAdd(env, "open:books", id);
  await kvPutJson(env, "bkidx:" + String(now).padStart(14, "0") + "-" + id, { id, kind, service, status: booking.status, fare: quote.fare, createdAt: now }, { expirationTtl: 60 * 86400 });
  await pushNotification(env, notifyKey, {
    kind: kind, ref: id,
    title: (kind === "ride" ? "Ride " : "Parcel ") + id + " requested",
    titleBn: (kind === "ride" ? "রাইড " : "পার্সেল ") + id + " রিকোয়েস্ট পাঠানো হয়েছে",
    body: "Fare " + quote.fare + " BDT (cash). Searching for a nearby rider.",
    bodyBn: "ভাড়া " + quote.fare + " টাকা (ক্যাশ)। কাছাকাছি রাইডার খোঁজা হচ্ছে।"
  });
  await notifyOnlineRiders(env, {
    kind, ref: id, service,
    title: kind === "ride" ? "New ride request" : "New parcel request",
    titleBn: kind === "ride" ? "নতুন রাইড অনুরোধ" : "নতুন পার্সেল অনুরোধ",
    body: "Fare " + quote.fare + " BDT (cash). Tap to view and accept.",
    bodyBn: "ভাড়া " + quote.fare + " টাকা (ক্যাশ)। দেখে গ্রহণ করতে ট্যাপ করুন।"
  }).catch(() => null);
  return jres({ ok: true, booking: customerView(booking, null), tracking: { pollMs: 3500, searchTtlSec: Math.round(SEARCH_TTL_MS / 1000) } });
}

async function getBooking(env, id) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  await expireIfStale(env, booking);
  return jres({ ok: true, booking: customerView(booking, await riderLocationFor(env, booking)) });
}

async function customerCancel(env, req, id) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  await expireIfStale(env, booking);
  if (["completed", "cancelled", "expired"].includes(booking.status)) {
    return jres({ ok: false, error: "already_finished", status: booking.status }, 409);
  }
  if (booking.status === "in_progress") return jres({ ok: false, error: "trip_started" }, 409);
  let reason = "customer_cancelled";
  try {
    const parsed = await readJsonLimited(req, 1024);
    if (!parsed.error && parsed.data.reason) reason = parsed.data.reason === "changed_plan" ? "changed_plan" : "customer_cancelled";
  } catch (e) { /* optional body */ }
  const now = Date.now();
  booking.status = "cancelled";
  booking.cancelBy = "customer";
  booking.cancelReason = reason;
  booking.cancelledAt = now;
  booking.updatedAt = now;
  bookingHistory(booking, now, "cancelled", "customer", reason);
  await kvPutJson(env, "book:" + booking.id, booking);
  await kvIndexRemove(env, "open:books", booking.id);
  await clearActive(env, booking.riderId, booking.id);
  await pushNotification(env, booking.notifyKey, {
    kind: booking.kind, ref: booking.id,
    title: (booking.kind === "ride" ? "Ride " : "Parcel ") + booking.id + " cancelled",
    titleBn: (booking.kind === "ride" ? "রাইড " : "পার্সেল ") + booking.id + " বাতিল হয়েছে",
    body: "Your request was cancelled. No cash was charged.",
    bodyBn: "আপনার রিকোয়েস্ট বাতিল হয়েছে। কোনো টাকা কাটা হয়নি।"
  });
  return jres({ ok: true, booking: customerView(booking, null) });
}

async function rateBooking(env, req, id) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  if (booking.status !== "completed") return jres({ ok: false, error: "not_completed" }, 409);
  if (booking.rating) return jres({ ok: false, error: "already_rated" }, 409);
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const stars = Number(parsed.data.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return jres({ ok: false, error: "invalid_rating" }, 400);
  const now = Date.now();
  booking.rating = { stars, at: now };
  booking.updatedAt = now;
  await kvPutJson(env, "book:" + id, booking);
  if (booking.riderId) {
    const agg = (await kvGetJson(env, "rider:rating:" + booking.riderId)) || { sum: 0, count: 0 };
    agg.sum = Number(agg.sum) + stars;
    agg.count = Number(agg.count) + 1;
    await kvPutJson(env, "rider:rating:" + booking.riderId, agg);
  }
  return jres({ ok: true, booking: customerView(booking, await riderLocationFor(env, booking)) });
}

/* ----------------------------- rider API --------------------------------- */
async function riderMe(env, req, app) {
  const origin = new URL(req.url).origin;
  return jres({ ok: true, rider: await riderProfile(env, app, origin), fees: await riderFees(env), serverTime: Date.now() });
}

async function riderSetStatus(env, req, app) {
  const parsed = await readJsonLimited(req, 512);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const online = parsed.data.online === true;
  const now = Date.now();
  await kvPutJson(env, "rider:state:" + app.id, { online, at: now });
  if (online) await kvIndexAdd(env, "online:riders", app.id);
  else await kvIndexRemove(env, "online:riders", app.id);
  return jres({ ok: true, online, at: now });
}

async function riderLocation(env, req, app) {
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const lat = Number(parsed.data.lat), lng = Number(parsed.data.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return jres({ ok: false, error: "invalid_coords" }, 400);
  }
  const now = Date.now();
  const loc = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), at: now };
  const heading = Number(parsed.data.heading), speed = Number(parsed.data.speed), accuracy = Number(parsed.data.accuracy);
  if (Number.isFinite(heading) && heading >= 0 && heading <= 360) loc.heading = Math.round(heading);
  if (Number.isFinite(speed) && speed >= 0 && speed <= 200) loc.speed = +speed.toFixed(2);
  if (Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 50000) loc.accuracy = Math.round(accuracy);
  await kvPutJson(env, "rloc:" + app.id, loc, { expirationTtl: LOCATION_TTL_SEC });

  // Refresh the online heartbeat only when the rider is actually online.
  const state = await kvGetJson(env, "rider:state:" + app.id);
  if (state && state.online && now - (state.at || 0) < LIVE_ONLINE_MS && now - (state.at || 0) >= 60000) {
    // Heartbeat at most once a minute (was every 5 s) to stay far below the KV write quota.
    await kvPutJson(env, "rider:state:" + app.id, { online: true, at: now }, { expirationTtl: 3600 });
  }
  // Mirror into the active booking's lightweight tracking room (customer map).
  const cur = await activeRecordFor(env, app.id);
  if (cur) {
    const rec = cur.record;
    const track = { lat: loc.lat, lng: loc.lng, at: now, kind: rec.kind, status: rec.status, name: "MF Rider" };
    if (loc.heading !== undefined) track.heading = loc.heading;
    if (loc.speed !== undefined) track.speed = loc.speed;
    if (loc.accuracy !== undefined) track.accuracy = loc.accuracy;
    await kvPutJson(env, "trk:" + rec.id, track, { expirationTtl: TRACK_TTL_SEC });
  }
  return jres({ ok: true, saved: true, at: now });
}

async function riderRequests(env, req, app) {
  const now = Date.now();
  // Active trip (ride, parcel or order) always comes first.
  const cur = await activeRecordFor(env, app.id);
  const active = cur ? cur.record : null;
  const activeView = cur ? (cur.isOrder ? riderOrderView(cur.record) : riderBookingView(cur.record)) : null;
  const state = await kvGetJson(env, "rider:state:" + app.id);
  const online = !!(state && state.online && now - (state.at || 0) < LIVE_ONLINE_MS);
  if (online && !active) {
    // Heartbeat: the app polls while online, keeps the rider online for another 2 minutes.
    // Write at most once a minute (poll is every 4 s) to save the 1,000 writes/day free quota.
    if (now - ((state && state.at) || 0) >= 60000) {
      await kvPutJson(env, "rider:state:" + app.id, { online: true, at: now }, { expirationTtl: 3600 });
      await kvIndexAdd(env, "online:riders", app.id);
    }
  }
  const out = {
    ok: true, online, serverTime: now, booking: activeView, requests: [], pollMs: 4000,
    dispatch: { radiusM: DISPATCH_RADIUS_M, fallbackMs: DISPATCH_FALLBACK_MS }
  };
  if (!online || active) return jres(out);
  const vehicle = String((app.data && app.data.vehicleType) || "").toLowerCase();
  const fees = await riderFees(env);
  // Open searching bookings via the single-key index (KV.list is quota-limited to 1,000/day).
  let bookIds = await kvIndexRead(env, "open:books");
  if (bookIds === null) {
    const legacy = await kvListSafe(env, "book:", 300);
    if (legacy !== null) {
      bookIds = legacy.map((k) => k.slice(5));
      try { await env.KV.put("open:books", JSON.stringify(bookIds)); } catch (e) {}
    } else bookIds = [];
  }

  // Nearby dispatch: find online riders with a fresh GPS fix so each request
  // is offered to riders within DISPATCH_RADIUS_M first, ordered by distance.
  const onlineRiders = [];
  let riderIds = await kvIndexRead(env, "online:riders");
  if (riderIds === null) {
    const legacy = await kvListSafe(env, "rider:state:", 300);
    if (legacy !== null) {
      riderIds = legacy.map((k) => k.slice("rider:state:".length));
      try { await env.KV.put("online:riders", JSON.stringify(riderIds)); } catch (e) {}
    } else riderIds = [];
  }
  if (!riderIds.includes(app.id)) riderIds = riderIds.concat(app.id);
  const seenRiders = new Set();
  for (const rid of riderIds) {
    if (seenRiders.has(rid)) continue;
    seenRiders.add(rid);
    const st = await kvGetJson(env, "rider:state:" + rid);
    if (!st || !st.online || now - (st.at || 0) >= LIVE_ONLINE_MS) continue;
    const loc = await kvGetJson(env, "rloc:" + rid);
    if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng) || now - (loc.at || 0) > LIVE_ONLINE_MS) continue;
    const riderApp = rid === app.id ? app : await kvGetJson(env, "papp:" + rid);
    if (!riderApp || riderApp.status !== "approved" || riderApp.type !== "rider") continue;
    // Riders already on a trip cannot take another request.
    if (await env.KV.get("rider:active:" + rid)) continue;
    onlineRiders.push({ id: rid, vehicleType: String((riderApp.data && riderApp.data.vehicleType) || "").toLowerCase(), lat: loc.lat, lng: loc.lng });
  }
  const ownLoc = onlineRiders.find((r) => r.id === app.id) || null;

  const offers = [];
  for (const bid of bookIds) {
    const b = await kvGetJson(env, "book:" + bid);
    if (!b || b.id !== bid) continue;
    if (b.status !== "searching") continue;
    if (await expireIfStale(env, b)) continue;
    if (b.kind === "ride" && b.service !== vehicle) continue;
    const declined = await env.KV.get("decline:" + b.id + ":" + app.id);
    if (declined) continue;
    const pickup = { lat: b.pickup.lat, lng: b.pickup.lng };
    const dist = ownLoc ? Math.round(haversineM(ownLoc, pickup)) : null;
    // Nearby candidates that can still accept (matching vehicle, not declined).
    const nearby = [];
    for (const r of onlineRiders) {
      if (b.kind === "ride" && r.vehicleType !== b.service) continue;
      if (r.id !== app.id && (await env.KV.get("decline:" + b.id + ":" + r.id))) continue;
      if (haversineM(r, pickup) <= DISPATCH_RADIUS_M) nearby.push({ id: r.id });
    }
    const inFallbackWindow = now - (b.createdAt || 0) >= DISPATCH_FALLBACK_MS;
    // First wave: if nearby riders exist, only they receive the request; once
    // the fallback window passes (or nobody is nearby) all matching online
    // riders see it, still sorted nearest first.
    if (!inFallbackWindow && nearby.length > 0 && !nearby.some((r) => r.id === app.id)) continue;
    const view = riderBookingView(b, { forOffer: true });
    // Live commission for this rider's fee schedule (same values are locked on accept).
    const basePct = b.kind === "ride" ? fees.rideCommissionPct : fees.parcelCommissionPct;
    const pct = await effectivePartnerPct(env, app.id, basePct, "rider");
    view.commission = Math.round((b.fare * pct) / 100);
    view.riderEarning = b.fare - view.commission;
    view.pickupDistanceM = dist;
    view.pickupEtaS = dist == null ? null : estimatePickupEtaS(dist, b.kind, b.service);
    view.nearby = dist != null && dist <= DISPATCH_RADIUS_M;
    offers.push(view);
  }
  // Food / grocery / shop delivery offers share the same nearby-first dispatch.
  const orderOffers = await orderOffersFor(env, app, { onlineRiders, now, fees });
  for (const o of orderOffers) offers.push(o);
  offers.sort((a, b) => {
    const da = a.pickupDistanceM == null ? Number.POSITIVE_INFINITY : a.pickupDistanceM;
    const db = b.pickupDistanceM == null ? Number.POSITIVE_INFINITY : b.pickupDistanceM;
    if (da !== db) return da - db;
    return b.createdAt - a.createdAt;
  });
  out.requests = offers.slice(0, 8);
  return jres(out);
}

async function loadOwnedBooking(env, id, app) {
  if (!BOOKING_ID_RE.test(id)) return { error: jres({ ok: false, error: "not_found" }, 404) };
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return { error: jres({ ok: false, error: "not_found" }, 404) };
  if (booking.riderId !== app.id) return { error: jres({ ok: false, error: "not_your_booking" }, 403) };
  return { booking };
}

async function riderAccept(env, id, app, origin) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  await expireIfStale(env, booking);
  if (booking.status !== "searching") return jres({ ok: false, error: "not_available", status: booking.status }, 409);
  if (await env.KV.get("decline:" + booking.id + ":" + app.id)) return jres({ ok: false, error: "not_available", status: booking.status }, 409);
  const vehicle = String((app.data && app.data.vehicleType) || "").toLowerCase();
  if (booking.kind === "ride" && booking.service !== vehicle) return jres({ ok: false, error: "vehicle_mismatch" }, 403);
  const cur = await activeRecordFor(env, app.id);
  if (cur && cur.record.id !== booking.id) {
    return jres({ ok: false, error: "already_on_trip", bookingId: cur.record.id }, 409);
  }
  const fees = await riderFees(env);
  const basePct = booking.kind === "ride" ? fees.rideCommissionPct : fees.parcelCommissionPct;
  const pct = await effectivePartnerPct(env, app.id, basePct, "rider");
  const commission = Math.round((booking.fare * pct) / 100);
  const now = Date.now();
  const rating = await riderRating(env, app.id);
  const trips = await riderTripsCount(env, app.id);
  booking.status = "accepted";
  booking.riderId = app.id;
  booking.rider = {
    name: (app.data && app.data.fullName) || "Rider",
    phone: (app.data && app.data.phone) || "",
    vehicleType: (app.data && app.data.vehicleType) || "",
    vehicleModel: (app.data && app.data.vehicleModel) || "",
    vehicleReg: (app.data && app.data.vehicleReg) || "",
    vehiclePhotoUrl: app.data && app.data.vehiclePhoto ? origin + "/v1/media/" + app.data.vehiclePhoto : null,
    rating: rating.rating,
    trips
  };
  booking.commissionPct = pct;
  booking.commission = commission;
  booking.riderEarning = booking.fare - commission;
  booking.acceptedAt = now;
  booking.updatedAt = now;
  bookingHistory(booking, now, "accepted", "rider", app.id);
  await kvPutJson(env, "book:" + booking.id, booking);
  await kvIndexRemove(env, "open:books", booking.id);
  await env.KV.put("rider:active:" + app.id, booking.id);
  await kvPutJson(env, "rtrip:" + app.id + ":" + String(booking.createdAt).padStart(14, "0") + "-" + booking.id, booking.id);
  await kvIndexAdd(env, "rtrips:" + app.id, booking.id);
  await pushNotification(env, booking.notifyKey, {
    kind: booking.kind, ref: booking.id,
    title: "Rider accepted " + booking.id,
    titleBn: "রাইডার নিয়েছেন " + booking.id,
    body: (booking.rider.name || "Your rider") + " is coming to your pickup point. Share the PIN only after arrival.",
    bodyBn: (booking.rider.name || "রাইডার") + " আপনার পিকআপ পয়েন্টে আসছেন। পৌঁছানোর আগে PIN শেয়ার করবেন না।"
  });
  return jres({ ok: true, booking: riderBookingView(booking) });
}

async function riderDecline(env, id, app) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  if (booking.riderId === app.id) return jres({ ok: false, error: "already_assigned" }, 409);
  await env.KV.put("decline:" + id + ":" + app.id, "1", { expirationTtl: 900 });
  return jres({ ok: true, declined: id });
}

async function riderArrive(env, id, app) {
  const loaded = await loadOwnedBooking(env, id, app);
  if (loaded.error) return loaded.error;
  const booking = loaded.booking;
  if (booking.status === "arrived") return jres({ ok: true, booking: riderBookingView(booking) });
  if (booking.status !== "accepted") return jres({ ok: false, error: "invalid_status", status: booking.status }, 409);
  const now = Date.now();
  booking.status = "arrived";
  booking.arrivedAt = now;
  booking.updatedAt = now;
  bookingHistory(booking, now, "arrived", "rider", "");
  await kvPutJson(env, "book:" + booking.id, booking);
  return jres({ ok: true, booking: riderBookingView(booking) });
}

async function riderStart(env, req, id, app) {
  const loaded = await loadOwnedBooking(env, id, app);
  if (loaded.error) return loaded.error;
  const booking = loaded.booking;
  if (booking.status !== "arrived") return jres({ ok: false, error: "invalid_status", status: booking.status }, 409);
  const parsed = await readJsonLimited(req, 512);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const otp = digits(parsed.data.otp);
  if (!/^\d{4}$/.test(otp) || !safeEqual(otp, booking.pickupOtp || "")) {
    return jres({ ok: false, error: "invalid_otp" }, 400);
  }
  const now = Date.now();
  booking.status = "in_progress";
  booking.startedAt = now;
  booking.updatedAt = now;
  bookingHistory(booking, now, "started", "rider", "otp_verified");
  await kvPutJson(env, "book:" + booking.id, booking);
  return jres({ ok: true, booking: riderBookingView(booking) });
}

async function riderComplete(env, id, app) {
  const loaded = await loadOwnedBooking(env, id, app);
  if (loaded.error) return loaded.error;
  const booking = loaded.booking;
  if (booking.status !== "in_progress") return jres({ ok: false, error: "invalid_status", status: booking.status }, 409);
  const now = Date.now();
  booking.status = "completed";
  booking.completedAt = now;
  booking.updatedAt = now;
  const earning = Number(booking.fare) - Number(booking.commission || 0);
  booking.riderEarning = earning;
  bookingHistory(booking, now, "completed", "rider", "");
  await kvPutJson(env, "book:" + booking.id, booking);
  await clearActive(env, app.id, booking.id);
  try { await env.KV.delete("trk:" + booking.id); } catch (e) {}
  if (booking.fare > 0) {
    await addLedger(env, app.id, {
      type: "earning", amount: booking.fare, title: (booking.kind === "ride" ? "Ride fare " : "Parcel fare ") + booking.id,
      note: "Cash collected", ref: booking.id
    });
    if (booking.commission > 0) {
      await addLedger(env, app.id, {
        type: "commission", amount: -booking.commission, title: "Commission " + booking.id,
        note: booking.commissionPct + "% platform commission", ref: booking.id
      });
    }
  }
  await pushNotification(env, booking.notifyKey, {
    kind: booking.kind, ref: booking.id,
    title: (booking.kind === "ride" ? "Ride " : "Parcel ") + booking.id + " completed",
    titleBn: (booking.kind === "ride" ? "রাইড " : "পার্সেল ") + booking.id + " সম্পন্ন হয়েছে",
    body: "Completed by " + ((booking.rider && booking.rider.name) || "your rider") + ". Please rate your rider in the app.",
    bodyBn: "সম্পন্ন করেছেন " + ((booking.rider && booking.rider.name) || "রাইডার") + "। অ্যাপে রাইডারকে রেটিং দিন।"
  });
  const view = riderBookingView(booking);
  view.earning = earning;
  view.fare = booking.fare;
  view.commission = booking.commission;
  return jres({ ok: true, booking: view });
}

async function riderCancel(env, id, app) {
  const loaded = await loadOwnedBooking(env, id, app);
  if (loaded.error) return loaded.error;
  const booking = loaded.booking;
  if (!["accepted", "arrived"].includes(booking.status)) return jres({ ok: false, error: "invalid_status", status: booking.status }, 409);
  const now = Date.now();
  booking.status = "searching";
  booking.riderId = "";
  booking.rider = null;
  booking.acceptedAt = 0;
  booking.arrivedAt = 0;
  booking.expiresAt = now + SEARCH_TTL_MS;
  booking.updatedAt = now;
  bookingHistory(booking, now, "rider_cancelled", "rider", app.id);
  await kvPutJson(env, "book:" + booking.id, booking);
  await kvIndexAdd(env, "open:books", booking.id);
  await clearActive(env, app.id, booking.id);
  await env.KV.put("decline:" + booking.id + ":" + app.id, "1", { expirationTtl: 900 });
  try { await env.KV.delete("trk:" + booking.id); } catch (e) {}
  return jres({ ok: true, booking: null, searchingAgain: true });
}

async function riderTrips(env, app) {
  const ids = await riderTripIds(env, app.id);
  const trips = [];
  for (const id of ids.slice().reverse().slice(0, 60)) {
    if (isOrderId(id)) {
      const o = await kvGetJson(env, "order:" + id);
      if (o && o.riderId === app.id) trips.push(riderOrderView(o));
      continue;
    }
    const b = await kvGetJson(env, "book:" + id);
    if (b && b.riderId === app.id) trips.push(riderBookingView(b));
  }
  return jres({ ok: true, trips, total: trips.length });
}

async function riderEarnings(env, app) {
  const ledger = await ledgerEntries(env, app.id);
  const start = dayStartBst(Date.now());
  let today = 0, todayTrips = 0, totalTrips = 0;
  for (const e of ledger.entries) {
    if (e.type === "earning" && e.ref && (BOOKING_ID_RE.test(e.ref) || isOrderId(e.ref))) {
      totalTrips += 1;
      if (e.at >= start) { today += Number(e.amount) || 0; todayTrips += 1; }
    }
  }
  return jres({
    ok: true,
    balance: ledger.balance,
    todayEarning: today,
    todayTrips,
    totalTrips,
    entries: ledger.entries.slice(0, 100),
    fees: await riderFees(env),
    serverTime: Date.now()
  });
}

/* ------------------------------ admin list ------------------------------- */
export async function adminBookings(env, url) {
  const status = cleanStr(url.searchParams.get("status"), 20);
  let keys = await kvListSafe(env, "book:", 400);
  if (keys === null) keys = ((await kvIndexRead(env, "open:books")) || []).map((id) => "book:" + id);
  const books = [];
  const stats = { total: 0, searching: 0, accepted: 0, arrived: 0, in_progress: 0, completed: 0, cancelled: 0, expired: 0, completedFare: 0, riderEarning: 0 };
  for (const k of keys) {
    const b = await kvGetJson(env, k);
    if (!b) continue;
    stats.total += 1;
    if (b.status in stats) stats[b.status] += 1;
    if (b.status === "completed") {
      stats.completedFare += Number(b.fare) || 0;
      stats.riderEarning += Number(b.riderEarning) || 0;
    }
    if (status && b.status !== status) continue;
    books.push(b);
  }
  books.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const out = books.slice(0, 120).map((b) => {
    const v = customerView(b, null);
    delete v.pickupOtp;
    return Object.assign(v, { riderId: b.riderId || "", commissionPct: b.commissionPct || 0, history: b.history || [] });
  });
  return jres({ ok: true, bookings: out, total: out.length, stats });
}

/* ------------------------------ admin actions ---------------------------- */
export async function adminEditBooking(env, req, id, ctx) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  const parsed = await readJsonLimited(req, 4096);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const b = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const oldC = booking.customer || {};
  const name = b.customerName !== undefined ? cleanStr(b.customerName, 60) : String(oldC.name || "");
  let phone = String(oldC.phone || "");
  if (b.customerPhone !== undefined) {
    let d = digits(b.customerPhone);
    if (d.length === 11 && d.startsWith("01")) d = "880" + d.slice(1);
    else if (d.length === 10 && d.startsWith("1")) d = "880" + d;
    phone = d ? "+" + d : "";
  }
  const note = b.note !== undefined ? cleanStr(b.note, 240) : String(booking.note || "");
  const dropLabel = b.dropLabel !== undefined ? cleanStr(b.dropLabel, 120) : String((booking.drop && booking.drop.label) || "");
  if (name.length < 2) return jres({ ok: false, error: "invalid_name" }, 400);
  if (b.customerPhone !== undefined && !phone) return jres({ ok: false, error: "invalid_phone" }, 400);
  if (phone && !/^\+\d{8,15}$/.test(phone)) return jres({ ok: false, error: "invalid_phone" }, 400);
  const now = Date.now();
  const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
  const before = { name: oldC.name || "", phone: oldC.phone || "", note: booking.note || "", dropLabel: (booking.drop && booking.drop.label) || "" };
  booking.customer = Object.assign({}, oldC, { name, phone });
  if (booking.drop && dropLabel) booking.drop = Object.assign({}, booking.drop, { label: dropLabel });
  booking.note = note;
  booking.updatedAt = now;
  bookingHistory(booking, now, "edited", "admin", "contact/details updated by admin");
  await kvPutJson(env, "book:" + booking.id, booking);
  await pushNotification(env, booking.notifyKey, {
    kind: booking.kind, ref: booking.id,
    title: "Booking " + booking.id + " details updated",
    titleBn: "বুকিং " + booking.id + " এর তথ্য হালনাগাদ হয়েছে",
    body: "Support updated your booking contact or note. Please check the booking screen.",
    bodyBn: "সাপোর্ট আপনার বুকিংয়ের যোগাযোগ বা নোট হালনাগাদ করেছে। বুকিং স্ক্রিনে দেখুন।"
  }).catch(() => null);
  if (ctx && typeof ctx.log === "function") {
    try { await ctx.log("booking.edited", { id: booking.id, before, name, phone, dropLabel, note, by }); } catch (e) {}
  }
  const v = customerView(booking, null); delete v.pickupOtp;
  return jres({ ok: true, booking: v });
}

export async function adminAssignBooking(env, req, id, ctx) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  await expireIfStale(env, booking);
  if (!["searching", "accepted", "arrived"].includes(booking.status)) {
    return jres({ ok: false, error: "invalid_status", status: booking.status }, 409);
  }
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const riderId = String(parsed.data.riderId || "").trim().toUpperCase();
  if (!/^R-[A-F0-9]{6}$/.test(riderId)) return jres({ ok: false, error: "invalid_rider" }, 400);
  const app = await kvGetJson(env, "papp:" + riderId);
  if (!app || app.type !== "rider") return jres({ ok: false, error: "not_found" }, 404);
  if (app.status !== "approved") return jres({ ok: false, error: "rider_not_approved" }, 409);
  if (booking.riderId === riderId) return jres({ ok: false, error: "already_assigned" }, 409);
  const cur = await activeRecordFor(env, riderId);
  if (cur && cur.record.id !== booking.id) return jres({ ok: false, error: "rider_busy", activeId: cur.record.id }, 409);
  const vehicle = String((app.data && app.data.vehicleType) || "").toLowerCase();
  if (booking.kind === "ride" && booking.service !== vehicle) return jres({ ok: false, error: "vehicle_mismatch" }, 403);
  const fees = await riderFees(env);
  const basePct = booking.kind === "ride" ? fees.rideCommissionPct : fees.parcelCommissionPct;
  const pct = await effectivePartnerPct(env, riderId, basePct, "rider");
  const commission = Math.round((Number(booking.fare) || 0) * pct / 100);
  const oldRider = booking.riderId || "";
  const now = Date.now();
  if (oldRider && oldRider !== riderId) await clearActive(env, oldRider, booking.id);
  const origin = new URL(req.url).origin;
  const rating = await riderRating(env, riderId);
  const trips = await riderTripsCount(env, riderId);
  booking.status = "accepted";
  booking.riderId = riderId;
  booking.rider = {
    name: (app.data && app.data.fullName) || "Rider",
    phone: (app.data && app.data.phone) || "",
    vehicleType: (app.data && app.data.vehicleType) || "",
    vehicleModel: (app.data && app.data.vehicleModel) || "",
    vehicleReg: (app.data && app.data.vehicleReg) || "",
    vehiclePhotoUrl: app.data && app.data.vehiclePhoto ? origin + "/v1/media/" + app.data.vehiclePhoto : null,
    rating: rating.rating,
    trips
  };
  booking.commissionPct = pct;
  booking.commission = commission;
  booking.riderEarning = Number(booking.fare || 0) - commission;
  booking.acceptedAt = now;
  booking.arrivedAt = 0;
  booking.updatedAt = now;
  bookingHistory(booking, now, "assigned", "admin", oldRider ? "reassigned from " + oldRider : "manual assignment");
  await kvPutJson(env, "book:" + booking.id, booking);
  await kvIndexRemove(env, "open:books", booking.id);
  await env.KV.put("rider:active:" + riderId, booking.id);
  await kvPutJson(env, "rtrip:" + riderId + ":" + String(booking.createdAt).padStart(14, "0") + "-" + booking.id, booking.id);
  await kvIndexAdd(env, "rtrips:" + riderId, booking.id);
  await pushNotification(env, booking.notifyKey, {
    kind: booking.kind, ref: booking.id,
    title: "Rider assigned to " + booking.id,
    titleBn: "বুকিং " + booking.id + "-এ রাইডার নিয়োগ হয়েছে",
    body: (booking.rider.name || "A rider") + " is heading to your pickup point.",
    bodyBn: (booking.rider.name || "রাইডার") + " আপনার পিকআপ পয়েন্টে আসছেন।"
  }).catch(() => null);
  await sendRiderPush(env, riderId, {
    kind: booking.kind, ref: booking.id,
    title: (booking.kind === "ride" ? "Ride " : "Parcel ") + booking.id + " assigned to you",
    titleBn: "বুকিং " + booking.id + " আপনাকে দেওয়া হয়েছে",
    body: "Collect " + (Number(booking.fare) || 0) + " BDT (cash). Open the app to start.",
    bodyBn: "ক্যাশ " + (Number(booking.fare) || 0) + " টাকা নিতে হবে। শুরু করতে অ্যাপ খুলুন।"
  }).catch(() => null);
  if (ctx && typeof ctx.log === "function") {
    try { await ctx.log("booking.assigned", { id: booking.id, riderId, from: oldRider }); } catch (e) {}
  }
  const v = customerView(booking, null); delete v.pickupOtp;
  return jres({ ok: true, booking: v });
}

export async function adminCancelBooking(env, req, id, ctx) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  await expireIfStale(env, booking);
  if (["completed", "cancelled", "expired"].includes(booking.status)) {
    return jres({ ok: false, error: "already_finished", status: booking.status }, 409);
  }
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const reason = cleanStr(parsed.data.reason, 200) || "admin_cancelled";
  const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
  const now = Date.now();
  const hadRider = booking.riderId || "";
  booking.status = "cancelled";
  booking.cancelBy = "admin";
  booking.cancelReason = reason;
  booking.cancelledAt = now;
  booking.updatedAt = now;
  bookingHistory(booking, now, "cancelled", "admin", reason);
  await kvPutJson(env, "book:" + booking.id, booking);
  await kvIndexRemove(env, "open:books", booking.id);
  if (hadRider) await clearActive(env, hadRider, booking.id);
  try { await env.KV.delete("trk:" + booking.id); } catch (e) {}
  await pushNotification(env, booking.notifyKey, {
    kind: booking.kind, ref: booking.id,
    title: (booking.kind === "ride" ? "Ride " : "Parcel ") + booking.id + " cancelled by support",
    titleBn: (booking.kind === "ride" ? "রাইড " : "পার্সেল ") + booking.id + " সাপোর্ট থেকে বাতিল হয়েছে",
    body: "Reason: " + reason + ". No cash was charged.",
    bodyBn: "কারণ: " + reason + "। কোনো টাকা কাটা হয়নি।"
  }).catch(() => null);
  return jres({ ok: true, booking: (() => { const v = customerView(booking, null); delete v.pickupOtp; return v; })(), hadRider });
}

export async function adminMessageBookingCustomer(env, req, id) {
  if (!BOOKING_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const booking = await kvGetJson(env, "book:" + id);
  if (!booking) return jres({ ok: false, error: "not_found" }, 404);
  const parsed = await readJsonLimited(req, 2048);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const text = cleanStr(parsed.data.text, 400);
  if (text.length < 2) return jres({ ok: false, error: "message_required" }, 400);
  const ok = await pushNotification(env, booking.notifyKey, {
    kind: "support", ref: booking.id,
    title: "Message about " + booking.id,
    titleBn: booking.id + " সম্পর্কে বার্তা",
    body: text,
    bodyBn: text
  }).catch(() => false);
  return jres({ ok: true, delivered: !!ok });
}

/* ------------------------------- routing --------------------------------- */
export async function handleBookingRoute(req, env, p, method, url) {
  if (!env || !env.KV) return jres({ ok: false, error: "server_not_configured" }, 503);

  /* ---- customer routes ---- */
  if (method === "POST" && p === "/v1/bookings") return createBooking(env, req);
  let m = /^\/v1\/bookings\/([A-Za-z0-9-]{4,40})$/.exec(p);
  if (m && method === "GET") return getBooking(env, m[1].toUpperCase());
  m = /^\/v1\/bookings\/([A-Za-z0-9-]{4,40})\/cancel$/.exec(p);
  if (m && method === "POST") return customerCancel(env, req, m[1].toUpperCase());
  m = /^\/v1\/bookings\/([A-Za-z0-9-]{4,40})\/rate$/.exec(p);
  if (m && method === "POST") return rateBooking(env, req, m[1].toUpperCase());

  /* ---- rider login (no rider token yet) ---- */
  if (method === "POST" && p === "/v1/rider/login") return riderLogin(env, req);

  /* ---- rider routes (approved rider token required) ---- */
  if (p.startsWith("/v1/rider/")) {
    const auth = await riderAuth(env, req);
    if (auth.error) return auth.error;
    const app = auth.app;
    if (method === "GET" && p === "/v1/rider/me") return riderMe(env, req, app);
    if (method === "POST" && p === "/v1/rider/profile") {
      const r = await submitPartnerProfileChange(env, req, app, await riderFees(env));
      if (!r.ok) return jres({ ok: false, error: r.error, issues: r.issues }, r.status || 400);
      const origin = new URL(req.url).origin;
      return jres({ ok: true, rider: await riderProfile(env, app, origin), profileRequest: r.profileRequest });
    }
    if (method === "POST" && p === "/v1/rider/status") return riderSetStatus(env, req, app);
    if (method === "POST" && p === "/v1/rider/location") return riderLocation(env, req, app);
    if (method === "POST" && p === "/v1/rider/push-token") return registerRiderPush(env, req, app);
    if (method === "GET" && p === "/v1/rider/requests") return riderRequests(env, req, app);
    if (method === "GET" && p === "/v1/rider/trips") return riderTrips(env, app);
    if (method === "GET" && p === "/v1/rider/earnings") return riderEarnings(env, app);
    let r = /^\/v1\/rider\/bookings\/([A-Za-z0-9-]{4,40})\/accept$/.exec(p);
    if (r && method === "POST") return riderAccept(env, r[1].toUpperCase(), app, new URL(req.url).origin);
    r = /^\/v1\/rider\/bookings\/([A-Za-z0-9-]{4,40})\/decline$/.exec(p);
    if (r && method === "POST") return riderDecline(env, r[1].toUpperCase(), app);
    r = /^\/v1\/rider\/bookings\/([A-Za-z0-9-]{4,40})\/cancel$/.exec(p);
    if (r && method === "POST") return riderCancel(env, r[1].toUpperCase(), app);
    r = /^\/v1\/rider\/bookings\/([A-Za-z0-9-]{4,40})\/arrive$/.exec(p);
    if (r && method === "POST") return riderArrive(env, r[1].toUpperCase(), app);
    r = /^\/v1\/rider\/bookings\/([A-Za-z0-9-]{4,40})\/start$/.exec(p);
    if (r && method === "POST") return riderStart(env, req, r[1].toUpperCase(), app);
    r = /^\/v1\/rider\/bookings\/([A-Za-z0-9-]{4,40})\/complete$/.exec(p);
    if (r && method === "POST") return riderComplete(env, r[1].toUpperCase(), app);
    return jres({ ok: false, error: "not_found" }, 404);
  }
  return null;
}
