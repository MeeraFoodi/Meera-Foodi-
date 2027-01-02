/* Meera Foodi auth gateway (Cloudflare Worker).
 *
 * Real, production-shaped integrations used by the mobile app and website:
 *  - SMS OTP via SMSGate (https://docs.sms-gate.app)          POST /v1/otp/send, /v1/otp/verify
 *  - Email verification via Resend (https://resend.com)       POST /v1/email/send, /v1/email/verify
 *  - Google Sign-In (OAuth 2.0 authorization code)            GET  /v1/auth/google/start, /callback
 *                                                             POST /v1/auth/google/exchange
 *
 *  - Live-map routing (OpenRouteService with public OSRM fallback)  GET /v1/route
 *  - Rider live GPS tracking (light booking)                       POST /v1/track/push, GET /v1/track/get
 *
 * Every provider is optional: capabilities are reported honestly by /v1/health and /v1/config.
 * No secrets live in the app; they are Worker bindings set with scripts/deploy-worker.mjs.
 * Data (OTP challenges, OAuth state, Google tickets) lives in the KV namespace bound as `KV`.
 */

import { handleAdminRoute, adminOrigin } from "./admin.mjs";
import { handlePartnerRoute, findPartnerByPhone, findPartnerByEmail, partnerLoginPayload } from "./partners.mjs";
import { handleBookingRoute } from "./bookings.mjs";
import { handleOrderRoute } from "./orders.mjs";
import { handleCustomOrderRoute } from "./custom_orders.mjs";
import { handleReviewRoute } from "./reviews.mjs";
import { handleEngagementRoute } from "./engagement.mjs";
import { handleCouponPublic } from "./coupons.mjs";
import { fcmConfigured } from "./push.mjs";
import { handleCustomerProfileRoute } from "./profiles.mjs";
import { getSettings, publicSettings, findCustomerBlock, partnerSuspended } from "./platform.mjs";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const DEFAULTS = {
  SMSGATE_BASE_URL: "https://api.sms-gate.app/3rdparty/v1",
  EMAIL_FROM: "Meera Foodi <no-reply@meerafoodi.xyz>",
  PUBLIC_SITE_URL: "https://meerafoodi.xyz",
  APP_SCHEME: "meerafoodi",
  APP_RIDER_SCHEME: "meerafoodirider",
  APP_MERCHANT_SCHEME: "meerafoodimerchant",
  ALLOWED_ORIGINS: "https://appassets.androidplatform.net,https://meerafoodi.xyz,https://www.meerafoodi.xyz,http://127.0.0.1:4175,http://localhost:4175",
  OTP_TTL: "300",
  EMAIL_TTL: "600",
  OTP_RESEND_SEC: "60",
  MAX_VERIFY_TRIES: "5",
  SMSGATE_STATUS_WAIT_MS: "6000",
  SMSGATE_STATUS_POLL_MS: "500"
};

function cfg(env, key) { return (env && env[key] !== undefined && env[key] !== "") ? env[key] : DEFAULTS[key]; }
function flag(env, key) { return !!(env && env[key]); }

export function capabilities(env) {
  return {
    sms: !!(env.SMSGATE_USERNAME && env.SMSGATE_PASSWORD),
    email: !!env.RESEND_API_KEY,
    google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    push: fcmConfigured(env)
  };
}

/* ------------------------------- helpers -------------------------------- */
const enc = new TextEncoder();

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
async function sha256hex(text) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(String(text))));
}
function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function randomHex(nBytes) {
  const b = new Uint8Array(nBytes);
  crypto.getRandomValues(b);
  return hex(b);
}
function randomDigits(n) {
  const b = new Uint32Array(1);
  let out = "";
  while (out.length < n) {
    crypto.getRandomValues(b);
    out += String(1000000000 + (b[0] % 900000000));
  }
  return out.slice(0, n);
}
function json(data, status = 200, extra) {
  return new Response(JSON.stringify(data), { status, headers: Object.assign({}, JSON_HEADERS, extra || {}) });
}
function html(body, status = 200) {
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
function escHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
async function readJson(req) {
  try {
    const text = await req.text();
    if (text.length > 8192) return null;
    const data = JSON.parse(text || "{}");
    return data && typeof data === "object" ? data : null;
  } catch (e) { return null; }
}

/* --------------------------- token signing ----------------------------- */
async function hmacKey(env) {
  const secret = (env.TOKEN_SECRET && env.TOKEN_SECRET.length >= 16) ? env.TOKEN_SECRET : "meera-dev-only-token-secret";
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
export async function signToken(env, payload) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(body));
  return body + "." + b64url(new Uint8Array(sig));
}
export async function verifyToken(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const expect = b64url(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(parts[0]))));
  if (!safeEqual(expect, parts[1])) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) { return null; }
}

/* ------------------------------ validation ----------------------------- */
export function normalizeBdPhone(input) {
  let d = String(input || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+880")) d = d.slice(4);
  else if (d.startsWith("880")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  if (!/^1[3-9]\d{8}$/.test(d)) return null;
  return "+880" + d;
}
export function validEmail(email) {
  email = String(email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) return null;
  return email;
}

/* ----------------------------- rate limits ----------------------------- */
async function rateLimited(env, key, ttl) {
  const existing = await env.KV.get(key);
  if (existing) return true;
  await env.KV.put(key, "1", { expirationTtl: ttl });
  return false;
}
async function bumpDaily(env, key, limit) {
  const n = parseInt((await env.KV.get(key)) || "0", 10) + 1;
  await env.KV.put(key, String(n), { expirationTtl: 86400 });
  return n > limit;
}

/* ------------------------- routing + live tracking ---------------------- */
const ROUTE_PROFILES = { "driving-car": "driving", "driving-hgv": "driving", "cycling-regular": "bike", "foot-walking": "foot" };
const ROUTE_CACHE_TTL = 7 * 86400;

export function decodePolyline(str, precision = 5) {
  const factor = Math.pow(10, precision);
  const coords = [];
  let index = 0, lat = 0, lng = 0;
  while (index < str.length) {
    let result = 1, shift = 0, b;
    do { b = str.charCodeAt(index++) - 63 - 1; result += b << shift; shift += 5; } while (b >= 0x1f && index < str.length);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    result = 1; shift = 0;
    do { b = str.charCodeAt(index++) - 63 - 1; result += b << shift; shift += 5; } while (b >= 0x1f && index < str.length);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    coords.push([+(lat / factor).toFixed(6), +(lng / factor).toFixed(6)]);
  }
  return coords;
}
function parseCoordPair(value) {
  const m = String(value || "").match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
function cleanTrackCode(code) {
  const c = String(code || "").trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(c) ? c : null;
}
function cleanRoadName(name) {
  const s = String(name || "").trim();
  return s === "-" ? "" : s.slice(0, 120);
}
function routeStep(type, modifier, name, instruction, distance, duration, point) {
  const step = {
    type: String(type || "continue"),
    modifier: String(modifier || ""),
    name: cleanRoadName(name),
    instruction: String(instruction || "").slice(0, 220),
    distanceM: Math.max(0, Math.round(Number(distance) || 0)),
    durationS: Math.max(0, Math.round(Number(duration) || 0))
  };
  if (Array.isArray(point) && point.length >= 2) step.point = point;
  return step;
}
/* Public OSRM step -> compact, provider-neutral manoeuvre used by the apps. */
function osrmSteps(r) {
  const out = [];
  for (const leg of (r && Array.isArray(r.legs) ? r.legs : [])) {
    for (const s of (leg && Array.isArray(leg.steps) ? leg.steps : [])) {
      const m = (s && s.maneuver) || {};
      let point = null;
      if (Array.isArray(m.location) && m.location.length >= 2) {
        const lat = +(+m.location[1]).toFixed(6), lng = +(+m.location[0]).toFixed(6);
        if (isFinite(lat) && isFinite(lng)) point = [lat, lng];
      }
      out.push(routeStep(m.type || "continue", m.modifier || "", s.name, s.name || "", s.distance, s.duration, point));
    }
  }
  return out;
}
/* ORS direction type codes -> OSRM-style type/modifier. */
const ORS_STEP_TYPES = {
  0: ["turn", "left"], 1: ["turn", "right"], 2: ["turn", "sharp left"], 3: ["turn", "sharp right"],
  4: ["turn", "slight left"], 5: ["turn", "slight right"], 6: ["continue", "straight"],
  7: ["roundabout", "left"], 8: ["roundabout", "right"], 9: ["turn", "uturn"],
  10: ["arrive", ""], 11: ["depart", ""], 12: ["fork", "left"], 13: ["fork", "right"]
};
function orsSteps(segments, geometry) {
  const out = [];
  for (const seg of (Array.isArray(segments) ? segments : [])) {
    for (const s of (seg && Array.isArray(seg.steps) ? seg.steps : [])) {
      const mapped = ORS_STEP_TYPES[Number(s.type)];
      const type = mapped ? mapped[0] : "continue";
      const modifier = mapped ? mapped[1] : "";
      let point = null;
      if (Array.isArray(s.way_points) && geometry && geometry[Number(s.way_points[0])]) {
        point = geometry[Number(s.way_points[0])];
      }
      out.push(routeStep(type, modifier, s.name, s.instruction, s.distance, s.duration, point));
    }
  }
  return out;
}
async function osrmRoute(fetchImpl, profile, from, to) {
  const osrmProfile = ROUTE_PROFILES[profile] === "foot" ? "foot" : ROUTE_PROFILES[profile] === "bike" ? "bike" : "driving";
  const url = "https://router.project-osrm.org/route/v1/" + osrmProfile + "/" + from.lng + "," + from.lat + ";" + to.lng + "," + to.lat +
    "?overview=full&geometries=geojson&alternatives=false&steps=true";
  /* Public OSRM rejects requests without a User-Agent from some networks (Cloudflare egress included). */
  const res = await fetchImpl(url, { headers: { Accept: "application/json", "User-Agent": "MeeraFoodi/2.5 (+https://meerafoodi.xyz)" } });
  if (!res.ok) return null;
  let data = null;
  try { data = await res.json(); } catch (e) { return null; }
  const r = data && data.code === "Ok" && data.routes && data.routes[0];
  if (!r || !r.geometry || !Array.isArray(r.geometry.coordinates)) return null;
  const geometry = r.geometry.coordinates.filter(c => Array.isArray(c) && c.length >= 2).map(c => [+(+c[1]).toFixed(6), +(+c[0]).toFixed(6)]);
  if (geometry.length < 2) return null;
  return {
    provider: "osrm",
    distanceM: Math.round(r.distance),
    durationS: Math.round(r.duration),
    geometry,
    steps: osrmSteps(r)
  };
}
async function orsRoute(fetchImpl, env, profile, from, to) {
  /* api.openrouteservice.org is deprecated in favour of api.heigit.org/openrouteservice/v2 (shutdown Nov 2026).
   * The key goes in the Authorization header only, so it never appears in URLs or logs. */
  const url = "https://api.heigit.org/openrouteservice/v2/directions/" + profile;
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: env.ORS_API_KEY },
    body: JSON.stringify({ coordinates: [[from.lng, from.lat], [to.lng, to.lat]], instructions: true, language: "en", units: "m" })
  });
  if (!res.ok) return null;
  let data = null;
  try { data = await res.json(); } catch (e) { return null; }
  const feature = data && data.features && data.features[0];
  const r = (data && data.routes && data.routes[0]) || (feature && { summary: feature.properties && feature.properties.summary, geometry: feature.geometry, segments: feature.properties && feature.properties.segments });
  if (!r || !r.summary) return null;
  let geometry = null;
  if (typeof r.geometry === "string") geometry = decodePolyline(r.geometry, 5);
  else if (r.geometry && Array.isArray(r.geometry.coordinates)) geometry = r.geometry.coordinates.map(c => [+(+c[1]).toFixed(6), +(+c[0]).toFixed(6)]);
  if (!geometry || geometry.length < 2) return null;
  return {
    provider: "openrouteservice",
    distanceM: Math.round(r.summary.distance),
    durationS: Math.round(r.summary.duration),
    geometry,
    steps: orsSteps(r.segments, geometry)
  };
}

/* ------------------------------- CORS ---------------------------------- */
function corsOrigin(req, env) {
  const origin = req.headers.get("Origin") || "";
  if (!origin) return "";
  const adminO = adminOrigin(env);
  if (adminO && origin === adminO) return origin;
  const allowed = cfg(env, "ALLOWED_ORIGINS").split(",").map(s => s.trim()).filter(Boolean);
  if (allowed.includes(origin)) return origin;
  return "";
}
function withCors(res, req, env) {
  const origin = corsOrigin(req, env);
  const h = new Headers(res.headers);
  if (origin) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Vary", "Origin");
  }
  h.set("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  h.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  h.set("Access-Control-Max-Age", "86400");
  return new Response(res.body, { status: res.status, headers: h });
}

/* ------------------------------ SMSGate -------------------------------- */
async function sendSms(env, fetchImpl, phoneE164, text) {
  const base = cfg(env, "SMSGATE_BASE_URL").replace(/\/$/, "");
  const auth = "Basic " + btoa((env.SMSGATE_USERNAME || "") + ":" + (env.SMSGATE_PASSWORD || ""));
  const body = {
    textMessage: { text },
    phoneNumbers: [phoneE164],
    ttl: parseInt(cfg(env, "OTP_TTL"), 10),
    priority: 100
  };
  if (env.SMSGATE_DEVICE_ID) body.deviceId = env.SMSGATE_DEVICE_ID;
  if (env.SMSGATE_SIM_NUMBER) body.simNumber = parseInt(env.SMSGATE_SIM_NUMBER, 10);
  const res = await fetchImpl(base + "/messages", {
    method: "POST",
    headers: { "Authorization": auth, "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify(body)
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  const id = data && data.id ? String(data.id) : null;
  if (!res.ok || !id) return { ok: res.ok, status: res.status, id };
  // SMSGate queues to the phone asynchronously. Poll briefly so an immediate handset failure
  // (for example a missing SEND_SMS permission on the gateway phone) is reported honestly
  // instead of telling the customer the OTP was sent. Still-Pending after the wait = queued.
  let waitMs = parseInt(cfg(env, "SMSGATE_STATUS_WAIT_MS"), 10);
  if (!(waitMs > 0)) waitMs = 0;
  const pollMs = Math.max(10, parseInt(cfg(env, "SMSGATE_STATUS_POLL_MS"), 10) || 500);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const deadline = Date.now() + waitMs;
  while (waitMs > 0) {
    await sleep(Math.min(pollMs, Math.max(0, deadline - Date.now())) || pollMs);
    let st = null;
    try {
      const gr = await fetchImpl(base + "/messages/" + encodeURIComponent(id), {
        method: "GET",
        headers: { "Authorization": auth, "Accept": "application/json" }
      });
      if (gr.ok) st = await gr.json();
    } catch (e) {}
    const state = st && st.state ? String(st.state) : "";
    if (state === "Failed") {
      const rec = (st.recipients && st.recipients[0]) || {};
      const why = String(rec.error || st.error || "sms_failed");
      return { ok: false, status: 502, id, code: /SEND_SMS/i.test(why) ? "sms_permission_missing" : "sms_send_failed", reason: why.slice(0, 200) };
    }
    if (state === "Sent" || state === "Delivered") return { ok: true, status: res.status, id };
    if (Date.now() >= deadline) break;
  }
  return { ok: true, status: res.status, id };
}

/* ------------------------------- Resend -------------------------------- */
function emailHtml(code, kind, ttlMin, env) {
  const site = String(cfg(env || {}, "PUBLIC_SITE_URL") || "https://meerafoodi.xyz").replace(/\/$/, "");
  const isReset = kind === "reset";
  const title = isReset ? "পাসওয়ার্ড রিসেট কোড" : "ইমেইল যাচাইকরণ কোড";
  const en = isReset ? "Use this code to reset your Meera Foodi password." : "Use this code to verify your email address for Meera Foodi.";
  const eyebrow = isReset ? "পাসওয়ার্ড রিসেট · PASSWORD RESET" : "নিরাপদ যাচাই · SECURE VERIFICATION";
  const pre = isReset ? "আপনার পাসওয়ার্ড রিসেট কোড " + code + " — " + ttlMin + " মিনিটের মধ্যে ব্যবহার করুন।" : "আপনার ইমেইল যাচাইকরণ কোড " + code + " — " + ttlMin + " মিনিটের মধ্যে ব্যবহার করুন।";
  const BN = "'Hind Siliguri','Noto Sans Bengali','Poppins','Segoe UI',Arial,sans-serif";
  const DISP = "'Poppins','Hind Siliguri','Segoe UI',Arial,sans-serif";
  const tiles = [["food.jpg", "খাবার", "Food"], ["grocery.jpg", "গ্রোসারি", "Grocery"], ["ride.jpg", "রাইড", "Ride"], ["parcel.jpg", "পার্সেল", "Parcel"]].map(function (t) {
    return '<td width="25%" align="center" valign="top" style="padding:0 4px">' +
      '<img src="' + site + '/img/banners/' + t[0] + '" width="120" height="82" alt="' + t[1] + '" style="display:block;width:100%;max-width:120px;height:82px;object-fit:cover;border-radius:12px;border:0;outline:none;text-decoration:none">' +
      '<div style="font-family:' + BN + ';font-size:11.5px;line-height:1.7;color:#4E5D56;font-weight:600;padding-top:5px">' + t[1] + '</div></td>';
  }).join("");
  return '<!doctype html>' +
    '<html lang="bn" xmlns="http://www.w3.org/1999/xhtml">' +
    '<head>' +
      '<meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta name="x-apple-disable-message-reformatting">' +
      '<meta name="color-scheme" content="light only">' +
      '<meta name="supported-color-schemes" content="light only">' +
      '<title>' + title + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;600;700&family=Poppins:wght@600;700&display=swap" rel="stylesheet">' +
      '<!--[if mso]><style>table,td,a,div,h1,p{font-family:Arial,Helvetica,sans-serif !important}</style><![endif]-->' +
      '<style>' +
        '@media (max-width:600px){' +
          '.mf-wrap{padding:14px 8px !important}' +
          '.mf-pad{padding-left:20px !important;padding-right:20px !important}' +
          '.mf-h1{font-size:21px !important}' +
          '.mf-code{font-size:30px !important;letter-spacing:7px !important}' +
          '.mf-tile img{height:66px !important}' +
        '}' +
      '</style>' +
    '</head>' +
    '<body style="margin:0;padding:0;width:100%;background-color:#FFF4EC;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%">' +
      '<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">' + pre + '&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFF4EC">' +
        '<tr><td align="center" class="mf-wrap" style="padding:26px 12px">' +
          '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate">' +
            /* ---------- header ---------- */
            '<tr><td style="background-color:#083D2E;border-radius:28px 28px 0 0;padding:0;overflow:hidden">' +
              '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
                '<td width="40%" height="6" style="height:6px;line-height:6px;font-size:0;background-color:#D62839">&nbsp;</td>' +
                '<td width="25%" height="6" style="height:6px;line-height:6px;font-size:0;background-color:#F4A300">&nbsp;</td>' +
                '<td width="35%" height="6" style="height:6px;line-height:6px;font-size:0;background-color:#0E5A44">&nbsp;</td>' +
              '</tr></table>' +
              '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="mf-pad" style="padding:22px 32px 26px">' +
                '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
                  '<td style="background-color:#ffffff;border-radius:14px;padding:9px 15px">' +
                    '<img src="' + site + '/brand/wordmark.png?v=2.12.2" width="176" height="35" alt="Meera Foodi" style="display:block;width:176px;height:35px;border:0;outline:none;text-decoration:none">' +
                  '</td>' +
                '</tr></table>' +
                '<div style="font-family:' + BN + ';font-size:12.5px;line-height:1.7;color:#CFE3DA;padding-top:14px">খাবার · গ্রোসারি · শপিং · রাইড · পার্সেল <span style="color:#F4A300">—</span> সব এক অ্যাপে</div>' +
              '</td></tr></table>' +
            '</td></tr>' +
            /* ---------- body ---------- */
            '<tr><td class="mf-pad" style="background-color:#ffffff;border:1px solid #F1E5DA;border-top:0;border-radius:0 0 28px 28px;padding:30px 32px 28px">' +
              '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background-color:#FFE9E6;border-radius:999px;padding:5px 12px;font-family:' + DISP + ';font-size:10.5px;font-weight:700;letter-spacing:0.08em;color:#B01F2E">' + eyebrow + '</td></tr></table>' +
              '<h1 class="mf-h1" style="margin:14px 0 6px;font-family:' + DISP + ';font-size:25px;line-height:1.3;font-weight:700;color:#15241E;letter-spacing:-0.01em">' + title + '</h1>' +
              '<p style="margin:0 0 22px;font-family:' + BN + ';font-size:14px;line-height:1.6;color:#4E5D56">' + en + '</p>' +
              /* code box */
              '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
                '<td align="center" style="background-color:#FFF4EC;border:2px dashed #D62839;border-radius:18px;padding:20px 10px 16px">' +
                  '<div class="mf-code" style="font-family:' + DISP + ';font-size:38px;line-height:1.15;font-weight:700;letter-spacing:10px;padding-left:10px;color:#083D2E">' + code + '</div>' +
                  '<div style="font-family:' + BN + ';font-size:12px;line-height:1.6;color:#4E5D56;padding-top:8px">কোডের মেয়াদ <b style="color:#15241E">' + ttlMin + ' মিনিট</b> · expires in ' + ttlMin + ' min</div>' +
                '</td>' +
              '</tr></table>' +
              '<p style="margin:16px 0 0;font-family:' + BN + ';font-size:13px;line-height:1.7;color:#4E5D56"><span style="font-size:14px">🔒</span> এই কোডটি কারো সাথে শেয়ার করবেন না। Meera Foodi কখনো ফোন করে বা মেসেজে কোড চাইবে না।</p>' +
              /* divider */
              '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" style="height:1px;line-height:1px;font-size:0;background-color:#F1E5DA;margin:0">&nbsp;</td></tr></table>' +
              '<div style="height:20px;line-height:20px;font-size:0">&nbsp;</div>' +
              /* brand strip */
              '<div style="font-family:' + DISP + ';font-size:12px;font-weight:700;letter-spacing:0.06em;color:#8A9690;padding-bottom:10px">MEERA FOODI-তে যা যা আছে</div>' +
              '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr class="mf-tile">' + tiles + '</tr></table>' +
              '<div style="height:22px;line-height:22px;font-size:0">&nbsp;</div>' +
              /* CTA */
              '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
                '<td align="center" bgcolor="#D62839" style="background-color:#D62839;border-radius:999px">' +
                  '<a href="' + site + '/" target="_blank" style="display:inline-block;padding:13px 28px;font-family:' + DISP + ';font-size:14.5px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px">Meera Foodi খুলুন &nbsp;→</a>' +
                '</td>' +
              '</tr></table>' +
              '<div style="height:22px;line-height:22px;font-size:0">&nbsp;</div>' +
              /* not requested */
              '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background-color:#FFF9F4;border:1px solid #F1E5DA;border-radius:14px;padding:13px 15px;font-family:' + BN + ';font-size:12.5px;line-height:1.7;color:#4E5D56">' +
                'আপনি যদি এই অনুরোধ না করেন, তবে এই ইমেইলটি উপেক্ষা করুন — আপনার অ্যাকাউন্ট নিরাপদ থাকবে।<br>' +
                '<span style="color:#8A9690">If you didn\'t request this, you can safely ignore this email.</span>' +
              '</td></tr></table>' +
            '</td></tr>' +
          '</table>' +
          /* ---------- footer ---------- */
          '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px"><tr><td align="center" style="padding:18px 14px 6px;font-family:' + BN + ';font-size:12px;line-height:1.8;color:#8A9690">' +
            '<b style="color:#083D2E;font-family:' + DISP + '">Meera Foodi</b> · ঢাকা, বাংলাদেশ<br>' +
            '<a href="' + site + '/" target="_blank" style="color:#D62839;text-decoration:none;font-weight:600">meerafoodi.xyz</a> &nbsp;·&nbsp; ' +
            '<a href="' + site + '/help/" target="_blank" style="color:#D62839;text-decoration:none;font-weight:600">সহায়তা / Help</a><br>' +
            'এই ইমেইলটি স্বয়ংক্রিয়ভাবে পাঠানো হয়েছে — এর উত্তরে কিছু পাঠাবেন না।<br>' +
            '<span style="font-size:11px">This is an automated message, please do not reply. © ' + new Date().getFullYear() + ' Meera Foodi</span>' +
          '</td></tr></table>' +
        '</td></tr>' +
      '</table>' +
    '</body>' +
  '</html>';
}
function emailText(code, kind, ttlMin, env) {
  const site = String(cfg(env || {}, "PUBLIC_SITE_URL") || "https://meerafoodi.xyz").replace(/\/$/, "");
  const bn = kind === "reset" ? "পাসওয়ার্ড রিসেট কোড" : "ইমেইল যাচাইকরণ কোড";
  return [
    "Meera Foodi — " + bn,
    "==============================",
    "",
    "    " + code,
    "",
    ttlMin + " মিনিটের মধ্যে কোডটি ব্যবহার করুন। কারো সাথে শেয়ার করবেন না।",
    "This code expires in " + ttlMin + " minutes. Never share it with anyone.",
    "",
    "খাবার · গ্রোসারি · শপিং · রাইড · পার্সেল — সব এক অ্যাপে",
    "ওয়েবসাইট: " + site + "/",
    "সহায়তা: " + site + "/help/",
    "",
    "আপনি এই অনুরোধ না করলে ইমেইলটি উপেক্ষা করুন।",
    "If you didn't request this, you can safely ignore this email."
  ].join("\n");
}
async function sendEmail(env, fetchImpl, to, code, kind) {
  const ttl = parseInt(cfg(env, "EMAIL_TTL"), 10);
  const ttlMin = Math.max(1, Math.round(ttl / 60));
  const subject = (kind === "reset" ? "Meera Foodi — পাসওয়ার্ড রিসেট কোড" : "Meera Foodi — ইমেইল যাচাইকরণ কোড") + " (" + code + ")";
  const payload = {
    from: cfg(env, "EMAIL_FROM"),
    to: [to],
    subject,
    html: emailHtml(code, kind, ttlMin, env),
    text: emailText(code, kind, ttlMin, env)
  };
  if (env.EMAIL_REPLY_TO) payload.reply_to = env.EMAIL_REPLY_TO;
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  return { ok: res.ok, status: res.status, id: data && data.id ? String(data.id) : null };
}

/* --------------------------- challenge helper -------------------------- */
async function sendChallenge(env, fetchImpl, kind, target, purpose) {
  const isSms = kind === "sms";
  const caps = capabilities(env);
  if (isSms && !caps.sms) return json({ ok: false, error: "sms_not_configured" }, 503);
  if (!isSms && !caps.email) return json({ ok: false, error: "email_not_configured" }, 503);
  if (!["verify", "reset", "login"].includes(purpose || "verify")) purpose = "verify";
  const resendSec = parseInt(cfg(env, "OTP_RESEND_SEC"), 10);
  if (await rateLimited(env, "rl:" + kind + ":" + target, resendSec)) {
    return json({ ok: false, error: "too_soon", retryAfter: resendSec }, 429, { "Retry-After": String(resendSec) });
  }
  const day = new Date().toISOString().slice(0, 10);
  if (await bumpDaily(env, "cnt:" + kind + ":" + target + ":" + day, 10)) {
    return json({ ok: false, error: "daily_limit" }, 429);
  }
  const ttl = parseInt(cfg(env, isSms ? "OTP_TTL" : "EMAIL_TTL"), 10);
  const code = randomDigits(6);
  const rec = {
    kind, target, purpose, hash: await sha256hex(code + ":" + (env.TOKEN_SECRET || "dev") + ":" + target),
    tries: 0, exp: Date.now() + ttl * 1000, createdAt: Date.now()
  };
  let sent;
  if (isSms) {
    // GSM-7 (ASCII) only: some Android modems fail Unicode/Bangla SMS with RESULT_RIL_MODEM_ERR.
    const what = purpose === "reset" ? "password reset" : "verification";
    const text = "Meera Foodi: Your " + what + " code is " + code + ". Valid for " + Math.max(1, Math.round(ttl / 60)) + " minutes. Do not share it with anyone.";
    sent = await sendSms(env, fetchImpl, target, text);
  } else {
    sent = await sendEmail(env, fetchImpl, target, code, purpose);
  }
  if (!sent.ok) {
    // Let the customer retry immediately once the gateway problem is fixed.
    try { await env.KV.delete("rl:" + kind + ":" + target); } catch (e) {}
    return json({ ok: false, error: isSms ? (sent.code || "sms_send_failed") : "email_send_failed", providerStatus: sent.status }, 502);
  }
  await env.KV.put("ch:" + rec.kind + ":" + target, JSON.stringify(rec), { expirationTtl: ttl + 30 });
  return json({ ok: true, channel: isSms ? "sms" : "email", expiresIn: ttl, resendIn: resendSec });
}

async function verifyChallenge(env, kind, target, code) {
  const key = "ch:" + kind + ":" + target;
  const raw = await env.KV.get(key);
  if (!raw) return json({ ok: false, error: "code_expired" }, 400);
  let rec;
  try { rec = JSON.parse(raw); } catch (e) { return json({ ok: false, error: "code_expired" }, 400); }
  if (!rec || rec.exp < Date.now()) { await env.KV.delete(key); return json({ ok: false, error: "code_expired" }, 400); }
  const maxTries = parseInt(cfg(env, "MAX_VERIFY_TRIES"), 10);
  if (rec.tries >= maxTries) { await env.KV.delete(key); return json({ ok: false, error: "too_many_attempts" }, 429); }
  const hash = await sha256hex(String(code || "").trim() + ":" + (env.TOKEN_SECRET || "dev") + ":" + target);
  if (!safeEqual(hash, rec.hash)) {
    rec.tries += 1;
    const left = Math.max(0, Math.round((rec.exp - Date.now()) / 1000));
    if (rec.tries >= maxTries) { await env.KV.delete(key); return json({ ok: false, error: "too_many_attempts" }, 429); }
    await env.KV.put(key, JSON.stringify(rec), { expirationTtl: Math.max(30, left + 30) });
    return json({ ok: false, error: "code_invalid", attemptsLeft: maxTries - rec.tries }, 400);
  }
  await env.KV.delete(key);
  const blk = kind === "sms"
    ? await findCustomerBlock(env, { phone: target })
    : await findCustomerBlock(env, { identity: kind === "email" ? "email:" + String(target).toLowerCase() : "" });
  if (blk) return json({ ok: false, error: "account_suspended", accountStatus: blk.type || "suspended" }, 403);
  const token = await signToken(env, { kind, target, purpose: rec.purpose, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 30 * 86400 });
  const out = { ok: true, verified: true, token };
  if (kind === "sms") out.phone = target; else out.email = target;
  return json(out);
}

/* ---------------------------- Google OAuth ----------------------------- */
function googleStartUrl(env, origin, state) {
  const redirectUri = env.GOOGLE_REDIRECT_URI || (origin + "/v1/auth/google/callback");
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", state);
  u.searchParams.set("prompt", "select_account");
  u.searchParams.set("access_type", "online");
  return u.toString();
}

function errorPage(title, message, scheme = "meerafoodi", appLabel = "Meera Foodi", backUrl = "") {
  const href = backUrl || (scheme + "://oauth?error=access_denied");
  return '<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escHtml(title) + '</title><style>body{margin:0;background:#FFF9F4;font-family:system-ui,sans-serif;color:#15241E;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}main{max-width:420px;background:#fff;border:1px solid #F1E5DA;border-radius:20px;padding:28px;text-align:center}h1{font-size:20px;margin:0 0 10px}p{color:#4E5D56;line-height:1.6;margin:0 0 18px}a{display:inline-block;background:#D62839;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700}</style></head>' +
    '<body><main><h1>' + escHtml(title) + '</h1><p>' + escHtml(message) + '</p><a href="' + escHtml(href) + '">' + escHtml(appLabel) + '-তে ফিরুন</a></main></body></html>';
}

async function handleGoogleCallback(ctx) {
  const { env, fetchImpl, url, req } = ctx;
  const origin = new URL(req.url).origin;
  if (!capabilities(env).google) return html(errorPage("Google সাইন-ইন চালু নেই", "GOOGLE_CLIENT_ID ও GOOGLE_CLIENT_SECRET সেট করা হয়নি।"), 503);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const oauthErr = url.searchParams.get("error") || "";
  const stateRecRaw = state ? await env.KV.get("goauth:" + state) : null;
  if (!stateRecRaw) return html(errorPage("লিংকটির মেয়াদ শেষ", "আবার Google দিয়ে সাইন-ইন করার চেষ্টা করুন।"), 400);
  const stateRec = JSON.parse(stateRecRaw);
  await env.KV.delete("goauth:" + state);
  // Each app returns to its own URL scheme so Android does not have to
  // disambiguate between the customer, Rider and Merchant apps. The merchant
  // website flow returns to the /merchant page with a one-time ticket.
  const isRiderApp = stateRec && stateRec.app === "rider";
  const isMerchantApp = stateRec && stateRec.app === "merchant";
  const isMerchantWeb = stateRec && stateRec.app === "merchant_web";
  const site = String(cfg(env, "PUBLIC_SITE_URL") || "https://meerafoodi.xyz").replace(/\/$/, "");
  const replyScheme = isRiderApp ? cfg(env, "APP_RIDER_SCHEME") : isMerchantApp ? cfg(env, "APP_MERCHANT_SCHEME") : cfg(env, "APP_SCHEME");
  const replyLabel = isRiderApp ? "MF Rider" : isMerchantApp ? "MF Merchant" : isMerchantWeb ? "মার্চেন্ট পোর্টাল" : "Meera Foodi";
  const backUrl = isMerchantWeb ? site + "/merchant/?google_error=access_denied" : "";
  const fail = (title, message, status) => html(errorPage(title, message, replyScheme, replyLabel, backUrl), status);
  if (oauthErr || !code) return fail("সাইন-ইন বাতিল হয়েছে", "Google অনুমতি দেওয়া হয়নি। আবার চেষ্টা করুন।", 400);
  const redirectUri = env.GOOGLE_REDIRECT_URI || (origin + "/v1/auth/google/callback");
  const form = new URLSearchParams({
    code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri, grant_type: "authorization_code"
  });
  const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString()
  });
  let tokenData = null;
  try { tokenData = await tokenRes.json(); } catch (e) {}
  if (!tokenRes.ok || !tokenData || !tokenData.id_token) {
    return fail("Google যাচাই ব্যর্থ", "Google-এর সাথে কথা বলে লগইন সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।", 502);
  }
  const infoRes = await fetchImpl("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(tokenData.id_token));
  let info = null;
  try { info = await infoRes.json(); } catch (e) {}
  if (!infoRes.ok || !info || info.aud !== env.GOOGLE_CLIENT_ID || !info.sub) {
    return fail("Google যাচাই ব্যর্থ", "টোকেনটি যাচাই করা যায়নি।", 401);
  }
  const issOk = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
  if (!issOk) return fail("Google যাচাই ব্যর্থ", "ভুল ইস্যুয়ার।", 401);
  if (String(info.email_verified) !== "true") {
    return fail("ইমেইল যাচাই হয়নি", "আপনার Google অ্যাকাউন্টের ইমেইল যাচাই করা নেই।", 403);
  }
  const ticket = randomHex(24);
  const profile = {
    sub: String(info.sub), email: String(info.email || "").toLowerCase(), name: String(info.name || ""),
    picture: String(info.picture || ""), emailVerified: true
  };
  await env.KV.put("gticket:" + ticket, JSON.stringify(profile), { expirationTtl: 300 });
  await env.KV.put("guser:" + profile.sub, JSON.stringify({ profile, updatedAt: Date.now() }), { expirationTtl: 60 * 60 * 24 * 365 * 2 });
  if (isMerchantWeb) {
    return new Response(null, { status: 302, headers: { "Location": site + "/merchant/?google_ticket=" + ticket, "Cache-Control": "no-store" } });
  }
  return new Response(null, { status: 302, headers: { "Location": replyScheme + "://oauth?ticket=" + ticket + "&state=" + encodeURIComponent(state), "Cache-Control": "no-store" } });
}


/* ------------------------------ geocoding ------------------------------ */
/* Place search / reverse geocoding for Bangladesh.
 * Map style: OpenFreeMap (https://openfreemap.org) vector tiles served as MapLibre styles.
 * Search: Photon (komoot) restricted to the Bangladesh bounding box (limit 10); optional
 *   Barikoi autocomplete first when a real BARIKOI_API_KEY is configured.
 * Reverse: Nominatim (OpenStreetMap, accept-language=bn, format=jsonv2) with the label
 *   "road, area, city"; optional Barikoi reverse geocode first when BARIKOI_API_KEY is set.
 * Both services ask clients to identify the app and stay under 1 request/second; the apps
 * debounce camera movement and every answer is cached in the Cloudflare edge cache. */
const BD_BBOX = "88.0,20.5,92.7,26.7";
const GEO_UA = "MeeraFoodi/2.1 (+https://meerafoodi.xyz; support@meerafoodi.xyz)";
const GEO_CACHE_SECONDS = 7 * 86400;
const GEO_DEFAULT_LIMIT = 10;
const GEO_MAX_LIMIT = 12;
const MAP_STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
const MAP_STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const MAP_ATTRIBUTION = "© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors";
const TRACK_MIN_INTERVAL_MS = 5000;

function geoLabel(parts) {
  const seen = new Set();
  const out = [];
  for (const raw of parts) {
    const v = String(raw || "").trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out.join(", ");
}

function firstText(...vals) {
  for (const v of vals) {
    const s = String(v == null ? "" : v).trim();
    if (s) return s;
  }
  return "";
}

function cleanCommaText(value) {
  const seen = new Set();
  const out = [];
  for (const raw of String(value || "").split(",")) {
    const s = raw.replace(/\s+/g, " ").trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out.join(", ");
}

/* A real Barikoi key unlocks exact addresses; placeholders/empty values keep the free OSM path. */
function barikoiKey(env) {
  const k = String((env && env.BARIKOI_API_KEY) || "").trim();
  if (!k || /placeholder|your[_-]?barikoi|replace/i.test(k)) return "";
  return k;
}

function nominatimFields(row) {
  const a = (row && row.address) || {};
  const road = firstText(a.road, a.pedestrian, a.footway, a.path, a.street);
  const area = firstText(a.suburb, a.neighbourhood, a.quarter, a.residential, a.village, a.hamlet);
  const city = firstText(a.city, a.town, a.county, a.state_district, a.state);
  return { road, area, city, house: firstText(a.house_number) };
}

function normalizePhoton(feature, opts) {
  const reverse = !!(opts && opts.reverse);
  const pr = feature && feature.properties ? feature.properties : {};
  const c = feature && feature.geometry && Array.isArray(feature.geometry.coordinates) ? feature.geometry.coordinates : null;
  if (!c || c.length < 2 || String(pr.countrycode || "").toUpperCase() !== "BD") return null;
  const lat = +c[1], lng = +c[0];
  if (!isFinite(lat) || !isFinite(lng)) return null;
  const road = firstText(pr.street, pr.locality);
  const street = pr.housenumber ? (pr.housenumber + " " + (pr.street || "")).trim() : road;
  const area = firstText(pr.locality, pr.district, pr.suburb, pr.neighbourhood);
  const city = firstText(pr.city, pr.county, pr.state);
  const name = firstText(pr.name, street, area, city);
  if (!name) return null;
  const label = reverse
    ? geoLabel([road || name, area, city])
    : geoLabel([name, street !== name ? street : "", area, city !== area ? city : ""]);
  return {
    id: (pr.osm_type || "X") + String(pr.osm_id || ""),
    name,
    label,
    road,
    area,
    city,
    lat: +lat.toFixed(6),
    lng: +lng.toFixed(6),
    kind: pr.osm_value || pr.osm_key || pr.type || "place"
  };
}

function normalizeNominatim(row, opts) {
  const reverse = !!(opts && opts.reverse);
  if (!row) return null;
  const lat = +row.lat, lng = +row.lon;
  if (!isFinite(lat) || !isFinite(lng)) return null;
  const a = row.address || {};
  if (a.country_code && String(a.country_code).toLowerCase() !== "bd") return null;
  const f = nominatimFields(row);
  const street = f.house ? (f.house + " " + f.road).trim() : f.road;
  const fallback = String(row.display_name || "").split(",")[0];
  const name = firstText(row.name, a.amenity, a.shop, a.building, a.tourism, f.road, f.area, a.neighbourhood, a.suburb, fallback);
  if (!name) return null;
  const label = reverse
    ? geoLabel([f.road || name, f.area, f.city])
    : geoLabel([name, street !== name ? street : "", f.area, f.city !== f.area ? f.city : ""]);
  return {
    id: (row.osm_type ? row.osm_type[0].toUpperCase() : "X") + String(row.osm_id || ""),
    name,
    label,
    road: f.road,
    area: f.area,
    city: f.city,
    lat: +lat.toFixed(6),
    lng: +lng.toFixed(6),
    kind: row.type || row.category || "place"
  };
}

function normalizeBarikoi(row, opts) {
  const reverse = !!(opts && opts.reverse);
  if (!row || typeof row !== "object") return null;
  const p = row.place && typeof row.place === "object" ? row.place
    : (row.data && typeof row.data === "object" && !Array.isArray(row.data) ? row.data : row);
  const lat = +(p.latitude ?? p.lat ?? row.latitude ?? row.lat);
  const lng = +(p.longitude ?? p.lon ?? p.lng ?? row.longitude ?? row.lon ?? row.lng);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const name = firstText(p.name, p.place_name);
  const address = cleanCommaText(firstText(p.address, p.full_address));
  const area = firstText(p.area, p.thana, p.locality, p.suburb, p.neighbourhood);
  const city = firstText(p.city, p.district, p.division);
  const addrRoad = address.split(",").map((x) => x.trim()).filter((x) =>
    x && x.toLowerCase() !== area.toLowerCase() && x.toLowerCase() !== city.toLowerCase() && x.toLowerCase() !== name.toLowerCase()
  ).join(", ");
  const road = firstText(p.road, p.street, addrRoad);
  const label = reverse
    ? geoLabel([road || name, area, city])
    : (address || geoLabel([name, road, area, city]));
  if (!label) return null;
  return {
    id: firstText(p.id, p.place_code, p.code) || (String(p.osm_type || "B") + String(p.osm_id || "")),
    name: name || road || area || city,
    label,
    road: road || (reverse ? "" : (address || name)),
    area,
    city,
    lat: +lat.toFixed(6),
    lng: +lng.toFixed(6),
    kind: firstText(p.type, p.kind, p.osm_value) || "place"
  };
}

async function photonSearch(fetchImpl, q, bias, limit) {
  const u = new URL("https://photon.komoot.io/api/");
  u.searchParams.set("q", q);
  u.searchParams.set("limit", String(limit));
  u.searchParams.set("lang", "en");
  u.searchParams.set("bbox", BD_BBOX);
  if (bias) { u.searchParams.set("lat", String(bias.lat)); u.searchParams.set("lon", String(bias.lng)); u.searchParams.set("zoom", "12"); }
  const res = await fetchImpl(u.toString(), { headers: { Accept: "application/json", "User-Agent": GEO_UA } });
  if (!res.ok) return null;
  const data = await res.json();
  const feats = data && Array.isArray(data.features) ? data.features : [];
  return feats.map((f) => normalizePhoton(f)).filter(Boolean).slice(0, limit);
}

async function nominatimSearch(fetchImpl, q, bias, limit) {
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.searchParams.set("q", q);
  u.searchParams.set("format", "jsonv2");
  u.searchParams.set("countrycodes", "bd");
  u.searchParams.set("limit", String(limit));
  u.searchParams.set("addressdetails", "1");
  u.searchParams.set("accept-language", "bn,en");
  if (bias) u.searchParams.set("viewbox", (bias.lng - 0.4) + "," + (bias.lat + 0.4) + "," + (bias.lng + 0.4) + "," + (bias.lat - 0.4));
  const res = await fetchImpl(u.toString(), { headers: { Accept: "application/json", "User-Agent": GEO_UA, Referer: "https://meerafoodi.xyz/" } });
  if (!res.ok) return null;
  const data = await res.json();
  return (Array.isArray(data) ? data : []).map((r) => normalizeNominatim(r)).filter(Boolean).slice(0, limit);
}

async function nominatimReverse(fetchImpl, lat, lng) {
  const u = new URL("https://nominatim.openstreetmap.org/reverse");
  u.searchParams.set("lat", String(lat));
  u.searchParams.set("lon", String(lng));
  u.searchParams.set("format", "jsonv2");
  u.searchParams.set("accept-language", "bn");
  u.searchParams.set("addressdetails", "1");
  u.searchParams.set("zoom", "18");
  const res = await fetchImpl(u.toString(), { headers: { Accept: "application/json", "User-Agent": GEO_UA, Referer: "https://meerafoodi.xyz/" } });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data || data.error) return null;
  return normalizeNominatim(data, { reverse: true });
}

async function photonReverse(fetchImpl, lat, lng) {
  const u = new URL("https://photon.komoot.io/reverse");
  u.searchParams.set("lat", String(lat));
  u.searchParams.set("lon", String(lng));
  u.searchParams.set("lang", "en");
  const res = await fetchImpl(u.toString(), { headers: { Accept: "application/json", "User-Agent": GEO_UA } });
  if (!res.ok) return null;
  const data = await res.json();
  const f = data && Array.isArray(data.features) ? data.features[0] : null;
  return normalizePhoton(f, { reverse: true });
}

async function barikoiAutocomplete(fetchImpl, env, q, limit) {
  const key = barikoiKey(env);
  if (!key) return null;
  const u = new URL("https://barikoi.xyz/v2/api/search/autocomplete/place");
  u.searchParams.set("api_key", key);
  u.searchParams.set("q", q);
  const res = await fetchImpl(u.toString(), { headers: { Accept: "application/json", "User-Agent": GEO_UA } });
  if (!res.ok) return null;
  let data = null;
  try { data = await res.json(); } catch (e) { return null; }
  const rows = Array.isArray(data) ? data
    : (data && Array.isArray(data.places) ? data.places
      : (data && data.data && Array.isArray(data.data.places) ? data.data.places
        : (data && data.data && Array.isArray(data.data) ? data.data : [])));
  return rows.map((r) => normalizeBarikoi(r)).filter(Boolean).slice(0, limit);
}

async function barikoiReverse(fetchImpl, env, lat, lng) {
  const key = barikoiKey(env);
  if (!key) return null;
  const u = new URL("https://barikoi.xyz/v2/api/search/reverse/geocode");
  u.searchParams.set("longitude", String(lng));
  u.searchParams.set("latitude", String(lat));
  u.searchParams.set("api_key", key);
  const res = await fetchImpl(u.toString(), { headers: { Accept: "application/json", "User-Agent": GEO_UA } });
  if (!res.ok) return null;
  let data = null;
  try { data = await res.json(); } catch (e) { return null; }
  if (data && data.place && (!isFinite(+data.place.latitude) || !isFinite(+data.place.longitude))) {
    data.place.latitude = String(lat);
    data.place.longitude = String(lng);
  }
  return normalizeBarikoi(data, { reverse: true });
}

async function edgeCached(req, compute) {
  const cache = typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
  if (cache) {
    try { const hit = await cache.match(req); if (hit) return hit; } catch (e) {}
  }
  const res = await compute();
  if (cache && res.status === 200) {
    try { await cache.put(req, res.clone()); } catch (e) {}
  }
  return res;
}

/* ---------------------- app release lookup ------------------------------ */
const APP_RELEASE_ASSET = {
  customer: /^MeeraFoodi-v(.+)\.apk$/i,
  rider: /^MeeraFoodiRider-v(.+)\.apk$/i,
  merchant: /^MeeraFoodiMerchant-v(.+)\.apk$/i
};
const APP_RELEASE_TAG_PREFIX = { rider: "rider-v", merchant: "merchant-v" };
function appReleaseInfo(release, kind) {
  if (!release || typeof release !== "object" || release.draft || release.prerelease) return null;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const re = APP_RELEASE_ASSET[kind];
  let apk = null, version = "";
  for (const a of assets) {
    const m = re.exec(String((a && a.name) || ""));
    if (m) { apk = a; version = String(m[1] || "").trim(); break; }
  }
  if (!apk) return null;
  const tagRaw = String(release.tag_name || "").trim();
  if (kind === "customer" && !version && /^v?\d/.test(tagRaw)) version = tagRaw.replace(/^v/i, "");
  if (!version || !/^\d+(\.\d+)*$/.test(version)) return null;
  const apkUrl = String(apk.browser_download_url || "");
  if (!/^https:\/\/github\.com\//i.test(apkUrl)) return null;
  const digest = String(apk.digest || "");
  const size = Number(apk.size);
  const info = {
    version,
    tag: APP_RELEASE_TAG_PREFIX[kind] ? APP_RELEASE_TAG_PREFIX[kind] + version : (tagRaw.startsWith("v") ? tagRaw : "v" + version),
    platform: "android",
    apkUrl,
    size: isFinite(size) && size > 0 ? Math.round(size) : 0,
    sha256: /^sha256:[0-9a-f]{64}$/i.test(digest) ? digest.slice(7).toLowerCase() : null,
    notes: typeof release.body === "string" ? release.body.slice(0, 4000) : "",
    publishedAt: release.published_at || release.created_at || null,
    releaseUrl: release.html_url || null
  };
  if (kind === "rider" || kind === "merchant") info.app = kind;
  return info;
}
async function appLatestRelease(env, fetchImpl, kind) {
  const cacheKey = kind === "rider" ? "app:latest:android:rider" : kind === "merchant" ? "app:latest:android:merchant" : "app:latest:android";
  const staleKey = cacheKey + ":stale";
  const cachedRaw = await env.KV.get(cacheKey);
  if (cachedRaw) {
    try {
      const c = JSON.parse(cachedRaw);
      if (c && c.version && c.apkUrl) {
        return json(Object.assign({ ok: true, cached: true }, c), 200, { "Cache-Control": "public, max-age=300" });
      }
    } catch (e) {}
  }
  const repo = String(env.GITHUB_REPO || "MeeraFoodi/Meera-Foodi-").trim();
  let list = null;
  const baseHeaders = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "meera-foodi-worker",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  const releasesUrl = "https://api.github.com/repos/" + repo + "/releases?per_page=30";
  // Optional GITHUB_TOKEN raises the GitHub API rate limit; if it is expired
  // or rejected, retry once anonymously before falling back to the stale copy.
  for (const auth of env.GITHUB_TOKEN ? [true, false] : [false]) {
    try {
      const headers = auth ? Object.assign({}, baseHeaders, { Authorization: "Bearer " + env.GITHUB_TOKEN }) : baseHeaders;
      const r = await fetchImpl(releasesUrl, { headers });
      if (r && r.ok) {
        list = await r.json();
        break;
      }
    } catch (e) {
      // Try the next auth mode, then the stale cache below.
    }
  }
  let info = null;
  if (Array.isArray(list)) {
    const releases = list.slice().sort((a, b) => {
      const ta = Date.parse((a && (a.published_at || a.created_at)) || 0) || 0;
      const tb = Date.parse((b && (b.published_at || b.created_at)) || 0) || 0;
      return tb - ta;
    });
    for (const rel of releases) {
      const found = appReleaseInfo(rel, kind);
      if (found) { info = found; break; }
    }
  }
  if (info) {
    await env.KV.put(cacheKey, JSON.stringify(info), { expirationTtl: 600 });
    await env.KV.put(staleKey, JSON.stringify(info));
    return json(Object.assign({ ok: true, cached: false }, info), 200, { "Cache-Control": "public, max-age=300" });
  }
  const staleRaw = await env.KV.get(staleKey);
  if (staleRaw) {
    try {
      const st = JSON.parse(staleRaw);
      if (st && st.version && st.apkUrl) {
        return json(Object.assign({ ok: true, cached: true, stale: true }, st), 200, { "Cache-Control": "public, max-age=60" });
      }
    } catch (e) {}
  }
  return json({ ok: false, error: "app_release_unavailable" }, 502);
}

/* --------------------------------- app --------------------------------- */
export async function handleRequest(req, env, fetchImpl = fetch) {
  if (!env || !env.KV) return json({ ok: false, error: "server_not_configured" }, 503);
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method.toUpperCase();

  if (method === "OPTIONS") return withCors(new Response(null, { status: 204 }), req, env);
  const res = await route(req, env, fetchImpl, url, p, method);
  return withCors(res, req, env);
}

/* Partner login for the merchant portal / Merchant app: phone OTP and Google.
 * Only merchant applications can sign in here. The issued token is the same
 * partner token the application-number restore flow returns. */
async function handlePartnerAuthRoute(req, env, fetchImpl, p, method) {
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  if (method === "POST" && p === "/v1/partner/auth/otp/request") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const phone = normalizeBdPhone(body.phone || body.phoneNumber);
    if (!phone) return json({ ok: false, error: "invalid_phone" }, 400);
    if (await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10) + ":pauth", 30)) {
      return json({ ok: false, error: "rate_limited" }, 429);
    }
    const app = await findPartnerByPhone(env, "merchant", phone);
    if (!app) return json({ ok: false, error: "not_found" }, 404);
    if (partnerSuspended(app)) return json({ ok: false, error: "account_suspended", accountStatus: "suspended" }, 403);
    return sendChallenge(env, fetchImpl, "sms", phone, "login");
  }
  if (method === "POST" && p === "/v1/partner/auth/otp/verify") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const phone = normalizeBdPhone(body.phone || body.phoneNumber);
    if (!phone) return json({ ok: false, error: "invalid_phone" }, 400);
    if (!/^\d{6}$/.test(String(body.code || "").trim())) return json({ ok: false, error: "code_invalid" }, 400);
    const vr = await verifyChallenge(env, "sms", phone, body.code);
    if (!vr.ok) return vr;
    const app = await findPartnerByPhone(env, "merchant", phone);
    if (!app) return json({ ok: false, error: "not_found" }, 404);
    if (partnerSuspended(app)) return json({ ok: false, error: "account_suspended", accountStatus: "suspended" }, 403);
    const payload = await partnerLoginPayload(env, app);
    return json(payload, payload.ok === false ? 403 : 200);
  }
  if (method === "POST" && p === "/v1/partner/auth/google") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const ticket = String(body.ticket || "");
    if (!/^[a-f0-9]{32,64}$/i.test(ticket)) return json({ ok: false, error: "invalid_ticket" }, 400);
    const raw = await env.KV.get("gticket:" + ticket);
    if (!raw) return json({ ok: false, error: "ticket_expired" }, 400);
    await env.KV.delete("gticket:" + ticket);
    let profile;
    try { profile = JSON.parse(raw); } catch (e) { return json({ ok: false, error: "ticket_expired" }, 400); }
    const email = String((profile && profile.email) || "").toLowerCase();
    const app = await findPartnerByEmail(env, "merchant", email);
    if (!app) return json({ ok: false, error: "no_application" }, 404);
    if (partnerSuspended(app)) return json({ ok: false, error: "account_suspended", accountStatus: "suspended" }, 403);
    const payload = await partnerLoginPayload(env, app);
    return json(payload, payload.ok === false ? 403 : 200);
  }
  return json({ ok: false, error: "not_found" }, 404);
}

async function route(req, env, fetchImpl, url, p, method) {
  if (p.startsWith("/v1/admin/")) {
    try {
      return (await handleAdminRoute(req, env, p, method)) || json({ ok: false, error: "not_found" }, 404);
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* In-app notifications inbox + customer support tickets. */
  if (p.startsWith("/v1/notifications/") || p.startsWith("/v1/support/")) {
    try {
      const res = await handleEngagementRoute(req, env, p, method, url);
      if (res) return res;
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* Custom orders (customer-described items bought by a rider) + rider extra price. */
  if (p === "/v1/custom-orders" || p.startsWith("/v1/custom-orders/") || /^\/v1\/rider\/orders\/[A-Za-z0-9-]{4,40}\/extra$/.test(p)) {
    try {
      const res = await handleCustomOrderRoute(req, env, p, method, url);
      if (res) return res;
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* Food / grocery / shop orders + rider delivery endpoints. */
  if (p === "/v1/orders" || p.startsWith("/v1/orders/") || p.startsWith("/v1/rider/orders/")) {
    try {
      const res = await handleOrderRoute(req, env, p, method, url);
      if (res) return res;
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* Live coupon codes managed from the admin console (public read). */
  if (p === "/v1/coupons") {
    try {
      const res = await handleCouponPublic(env, p, method);
      if (res) return res;
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* Public product reviews (approved only). */
  if (p === "/v1/reviews") {
    try {
      const res = await handleReviewRoute(req, env, p, method, url);
      if (res) return res;
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* Live bookings + Meera Foodi Rider app API (dispatch, live GPS, trips, earnings). */
  if (p === "/v1/bookings" || p.startsWith("/v1/bookings/") || p.startsWith("/v1/rider/")) {
    try {
      const res = await handleBookingRoute(req, env, p, method, url);
      if (res) return res;
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* Partner login: phone OTP + Google for the merchant portal / Merchant app. */
  if (p.startsWith("/v1/partner/auth/")) {
    try {
      return await handlePartnerAuthRoute(req, env, fetchImpl, p, method);
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* Customer profile + admin-approved profile change requests. */
  if (p.startsWith("/v1/customer/profile")) {
    try {
      const res = await handleCustomerProfileRoute(req, env, p, method);
      if (res) return res;
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  /* Partner platform: rider/merchant applications, uploaded media, catalogue, earnings (KV-backed). */
  if (p.startsWith("/v1/partner/") || p.startsWith("/v1/media/") || p === "/v1/catalog/products" || p === "/v1/catalog/stores") {
    try {
      const res = await handlePartnerRoute(req, env, p, method, url);
      if (res) return res;
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500);
    }
  }
  if (method === "GET" && (p === "/" || p === "/v1" || p === "/v1/health")) {
    return json({ ok: true, service: "meera-foodi-api", version: "1.0.0", time: new Date().toISOString(), capabilities: capabilities(env) });
  }
  if (method === "GET" && p === "/v1/config") {
    const caps = capabilities(env);
    return json({
      ok: true, apiVersion: "1", capabilities: caps,
      google: {
        enabled: caps.google,
        startUrl: caps.google ? "/v1/auth/google/start" : null,
        // Public OAuth client id so native apps can run Google Sign-In (serverClientId) and post the ID token to /v1/auth/google/token.
        clientId: caps.google ? env.GOOGLE_CLIENT_ID : null,
        tokenUrl: caps.google ? "/v1/auth/google/token" : null
      },
      sms: { enabled: caps.sms }, email: { enabled: caps.email, from: caps.email ? cfg(env, "EMAIL_FROM") : null },
      routing: { enabled: true, provider: "osrm", fallback: env.ORS_API_KEY ? "openrouteservice" : "none" },
      tracking: { enabled: true, minIntervalMs: TRACK_MIN_INTERVAL_MS },
      map: {
        engine: "maplibre",
        tiles: "openfreemap",
        styleLight: MAP_STYLE_LIGHT,
        styleDark: MAP_STYLE_DARK,
        attribution: MAP_ATTRIBUTION
      },
      geocoding: {
        search: barikoiKey(env) ? "barikoi" : "photon",
        searchFallback: barikoiKey(env) ? "photon" : "nominatim",
        reverse: barikoiKey(env) ? "barikoi" : "nominatim",
        reverseFallback: barikoiKey(env) ? "nominatim" : "photon",
        barikoi: !!barikoiKey(env)
      },
      partners: { enabled: true, reviewSlaHours: 24, maxPhotoKb: 450 },
      notifications: {
        inApp: true,
        push: fcmConfigured(env),
        pushNote: fcmConfigured(env)
          ? "Background push (FCM) is live; devices register after allowing notifications."
          : "FCM push needs Firebase credentials; in-app inbox is live."
      },
      support: { enabled: true },
      settings: publicSettings(await getSettings(env))
    });
  }

  /* ---- Latest Android app releases for the in-app updaters (customer + Rider + Merchant) ---- */
  if (method === "GET" && (p === "/v1/app/latest" || p === "/v1/app/latest/rider" || p === "/v1/app/latest/merchant")) {
    const qApp = url.searchParams.get("app");
    const kind = p === "/v1/app/latest/rider" || qApp === "rider" ? "rider"
      : p === "/v1/app/latest/merchant" || qApp === "merchant" ? "merchant" : "customer";
    return appLatestRelease(env, fetchImpl, kind);
  }

  /* ---- Route directions (OpenRouteService when configured, public OSRM fallback) ---- */
  if (method === "GET" && p === "/v1/route") {
    const from = parseCoordPair(url.searchParams.get("from"));
    const to = parseCoordPair(url.searchParams.get("to"));
    if (!from || !to) return json({ ok: false, error: "invalid_coords" }, 400);
    if (Math.abs(from.lat - to.lat) < 1e-5 && Math.abs(from.lng - to.lng) < 1e-5) return json({ ok: false, error: "same_point" }, 400);
    let profile = url.searchParams.get("profile") || "driving-car";
    if (!ROUTE_PROFILES[profile]) profile = "driving-car";
    const cacheKey = "rt:v3:osrm:" + profile + ":" +
      from.lat.toFixed(5) + "," + from.lng.toFixed(5) + ":" + to.lat.toFixed(5) + "," + to.lng.toFixed(5);
    const cachedRaw = await env.KV.get(cacheKey);
    if (cachedRaw) {
      try {
        const c = JSON.parse(cachedRaw);
        if (c && Array.isArray(c.geometry) && c.geometry.length >= 2) return json(Object.assign({ ok: true, cached: true, profile }, c));
      } catch (e) {}
    }
    let route = null;
    try { route = await osrmRoute(fetchImpl, profile, from, to); } catch (e) { route = null; }
    if (!route && env.ORS_API_KEY) {
      try { route = await orsRoute(fetchImpl, env, profile, from, to); } catch (e) { route = null; }
    }
    if (!route) return json({ ok: false, error: "route_failed" }, 502);
    await env.KV.put(cacheKey, JSON.stringify(route), { expirationTtl: ROUTE_CACHE_TTL });
    return json(Object.assign({ ok: true, cached: false, profile }, route));
  }


  /* ---- Place search / reverse geocoding (OpenStreetMap: Photon + Nominatim) ---- */
  if (method === "GET" && p === "/v1/geocode") {
    const q = String(url.searchParams.get("q") || "").trim().replace(/\s+/g, " ");
    if (q.length < 2 || q.length > 80) return json({ ok: false, error: "invalid_query" }, 400);
    const bias = parseCoordPair(url.searchParams.get("near"));
    let limit = parseInt(url.searchParams.get("limit") || String(GEO_DEFAULT_LIMIT), 10);
    if (!isFinite(limit) || limit < 1) limit = GEO_DEFAULT_LIMIT; if (limit > GEO_MAX_LIMIT) limit = GEO_MAX_LIMIT;
    const bk = !!barikoiKey(env);
    const key = new Request("https://geo.meerafoodi.cache/search?q=" + encodeURIComponent(q.toLowerCase()) + "&near=" +
      (bias ? bias.lat.toFixed(2) + "," + bias.lng.toFixed(2) : "") + "&limit=" + limit + "&barikoi=" + (bk ? "1" : "0") + "&v=5", { method: "GET" });
    return edgeCached(key, async () => {
      let results = null, provider = "photon";
      if (bk) {
        try { results = await barikoiAutocomplete(fetchImpl, env, q, limit); } catch (e) { results = null; }
        if (results && results.length) provider = "barikoi";
      }
      if (!results || results.length === 0) {
        provider = "photon";
        try { results = await photonSearch(fetchImpl, q, bias, limit); } catch (e) { results = null; }
      }
      if (!results || results.length === 0) {
        provider = "nominatim";
        try { results = await nominatimSearch(fetchImpl, q, bias, limit); } catch (e) { results = null; }
      }
      if (!results) return json({ ok: false, error: "geocode_failed" }, 502);
      return json({ ok: true, provider, q, results }, 200, { "Cache-Control": "public, max-age=" + GEO_CACHE_SECONDS });
    });
  }
  if (method === "GET" && p === "/v1/geocode/reverse") {
    const at = parseCoordPair(url.searchParams.get("at"));
    if (!at) return json({ ok: false, error: "invalid_coords" }, 400);
    const bk = !!barikoiKey(env);
    const key = new Request("https://geo.meerafoodi.cache/reverse?at=" + at.lat.toFixed(4) + "," + at.lng.toFixed(4) + "&barikoi=" + (bk ? "1" : "0") + "&v=5", { method: "GET" });
    return edgeCached(key, async () => {
      let place = null, provider = bk ? "barikoi" : "nominatim";
      if (bk) {
        try { place = await barikoiReverse(fetchImpl, env, at.lat, at.lng); } catch (e) { place = null; }
      }
      if (!place) {
        provider = "nominatim";
        try { place = await nominatimReverse(fetchImpl, at.lat, at.lng); } catch (e) { place = null; }
      }
      if (!place) {
        provider = "photon";
        try { place = await photonReverse(fetchImpl, at.lat, at.lng); } catch (e) { place = null; }
      }
      if (!place) return json({ ok: false, error: "reverse_failed" }, 502);
      return json({ ok: true, provider, place }, 200, { "Cache-Control": "public, max-age=" + GEO_CACHE_SECONDS });
    });
  }

  /* ---- Light-booking live tracking (rider GPS -> KV -> customer map) ---- */
  if (method === "POST" && p === "/v1/track/push") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const code = cleanTrackCode(body.code || body.room);
    if (!code) return json({ ok: false, error: "invalid_code" }, 400);
    const lat = Number(body.lat), lng = Number(body.lng);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return json({ ok: false, error: "invalid_coords" }, 400);
    const now = Date.now();
    const key = "trk:" + code;
    const prevRaw = await env.KV.get(key);
    if (prevRaw) {
      try {
        const prev = JSON.parse(prevRaw);
        if (prev && prev.at && now - prev.at < TRACK_MIN_INTERVAL_MS) return json({ ok: true, saved: false, throttled: true, at: prev.at });
      } catch (e) {}
    }
    const track = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), at: now };
    const heading = Number(body.heading), speed = Number(body.speed), accuracy = Number(body.accuracy);
    if (isFinite(heading) && heading >= 0 && heading <= 360) track.heading = Math.round(heading);
    if (isFinite(speed) && speed >= 0 && speed <= 200) track.speed = +speed.toFixed(2);
    if (isFinite(accuracy) && accuracy >= 0 && accuracy <= 50000) track.accuracy = Math.round(accuracy);
    if (body.name) track.name = String(body.name).slice(0, 60);
    if (body.status) track.status = String(body.status).slice(0, 40);
    if (["order", "ride", "parcel", "other"].includes(String(body.kind))) track.kind = String(body.kind);
    await env.KV.put(key, JSON.stringify(track), { expirationTtl: 3600 });
    return json({ ok: true, saved: true, at: now });
  }
  if (method === "GET" && p === "/v1/track/get") {
    const code = cleanTrackCode(url.searchParams.get("code") || url.searchParams.get("room"));
    if (!code) return json({ ok: false, error: "invalid_code" }, 400);
    const raw = await env.KV.get("trk:" + code);
    if (!raw) return json({ ok: true, code, track: null });
    let t = null;
    try { t = JSON.parse(raw); } catch (e) {}
    if (!t || !isFinite(t.lat) || !isFinite(t.lng)) return json({ ok: true, code, track: null });
    const ageMs = Math.max(0, Date.now() - (t.at || 0));
    return json({ ok: true, code, track: Object.assign({}, t, { ageMs, stale: ageMs > 60000 }) });
  }

  /* ---- SMS OTP (SMSGate) ---- */
  if (method === "POST" && p === "/v1/otp/send") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const phone = normalizeBdPhone(body.phone || body.phoneNumber);
    if (!phone) return json({ ok: false, error: "invalid_phone" }, 400);
    const blk = await findCustomerBlock(env, { phone });
    if (blk) return json({ ok: false, error: "account_suspended", accountStatus: blk.type || "suspended" }, 403);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10), 60)) {
      return json({ ok: false, error: "rate_limited" }, 429);
    }
    return sendChallenge(env, fetchImpl, "sms", phone, body.purpose);
  }
  if (method === "POST" && p === "/v1/otp/verify") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const phone = normalizeBdPhone(body.phone || body.phoneNumber);
    if (!phone) return json({ ok: false, error: "invalid_phone" }, 400);
    if (!/^\d{6}$/.test(String(body.code || "").trim())) return json({ ok: false, error: "code_invalid" }, 400);
    return verifyChallenge(env, "sms", phone, body.code);
  }

  /* ---- Email verification (Resend) ---- */
  if (method === "POST" && p === "/v1/email/send") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const email = validEmail(body.email);
    if (!email) return json({ ok: false, error: "invalid_email" }, 400);
    const blk = await findCustomerBlock(env, { identity: "email:" + email });
    if (blk) return json({ ok: false, error: "account_suspended", accountStatus: blk.type || "suspended" }, 403);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10), 60)) {
      return json({ ok: false, error: "rate_limited" }, 429);
    }
    return sendChallenge(env, fetchImpl, "email", email, body.purpose);
  }
  if (method === "POST" && p === "/v1/email/verify") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const email = validEmail(body.email);
    if (!email) return json({ ok: false, error: "invalid_email" }, 400);
    if (!/^\d{6}$/.test(String(body.code || "").trim())) return json({ ok: false, error: "code_invalid" }, 400);
    return verifyChallenge(env, "email", email, body.code);
  }

  /* ---- Google Sign-In ---- */
  if (method === "GET" && p === "/v1/auth/google/start") {
    if (!capabilities(env).google) return json({ ok: false, error: "google_not_configured" }, 503);
    let state = url.searchParams.get("state") || "";
    if (!/^[a-f0-9]{16,64}$/i.test(state)) state = randomHex(16);
    const appParam = url.searchParams.get("app") || "";
    const app = appParam === "rider" ? "rider" : appParam === "merchant" ? "merchant" : appParam === "merchant_web" ? "merchant_web" : "";
    await env.KV.put("goauth:" + state, JSON.stringify({ createdAt: Date.now(), origin: new URL(req.url).origin, app }), { expirationTtl: 600 });
    const target = googleStartUrl(env, new URL(req.url).origin, state);
    // Browser navigation gets a redirect; fetch callers asking for JSON get the URL.
    if (url.searchParams.get("format") === "json") return json({ ok: true, url: target, state });
    return new Response(null, { status: 302, headers: { "Location": target, "Cache-Control": "no-store" } });
  }
  if (method === "GET" && p === "/v1/auth/google/callback") return handleGoogleCallback({ env, fetchImpl, url, req });
  if (method === "POST" && p === "/v1/auth/google/token") {
    // Native Google Sign-In: the app obtains an ID token on-device and we verify it with Google.
    if (!capabilities(env).google) return json({ ok: false, error: "google_not_configured" }, 503);
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const idToken = String(body.idToken || "");
    if (!/^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$/.test(idToken) || idToken.length > 4096) return json({ ok: false, error: "invalid_token" }, 400);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (await bumpDaily(env, "gtok:" + ip + ":" + new Date().toISOString().slice(0, 10), 60)) return json({ ok: false, error: "rate_limited" }, 429);
    const infoRes = await fetchImpl("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(idToken));
    let info = null;
    try { info = await infoRes.json(); } catch (e) {}
    if (!infoRes.ok || !info || info.aud !== env.GOOGLE_CLIENT_ID || !info.sub) return json({ ok: false, error: "token_invalid" }, 401);
    const issOk = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
    if (!issOk) return json({ ok: false, error: "token_invalid" }, 401);
    if (String(info.email_verified) !== "true") return json({ ok: false, error: "email_not_verified" }, 403);
    const profile = {
      sub: String(info.sub), email: String(info.email || "").toLowerCase(), name: String(info.name || ""),
      picture: String(info.picture || ""), emailVerified: true
    };
    const gblk = (await findCustomerBlock(env, { identity: "google:" + profile.sub })) || (await findCustomerBlock(env, { identity: "email:" + profile.email }));
    if (gblk) return json({ ok: false, error: "account_suspended", accountStatus: gblk.type || "suspended" }, 403);
    await env.KV.put("guser:" + profile.sub, JSON.stringify({ profile, updatedAt: Date.now() }), { expirationTtl: 60 * 60 * 24 * 365 * 2 });
    const token = await signToken(env, { kind: "google", sub: profile.sub, email: profile.email, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 30 * 86400 });
    return json({ ok: true, profile, token });
  }
  if (method === "POST" && p === "/v1/auth/google/exchange") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const ticket = String(body.ticket || "");
    if (!/^[a-f0-9]{32,64}$/i.test(ticket)) return json({ ok: false, error: "invalid_ticket" }, 400);
    const raw = await env.KV.get("gticket:" + ticket);
    if (!raw) return json({ ok: false, error: "ticket_expired" }, 400);
    await env.KV.delete("gticket:" + ticket);
    let profile;
    try { profile = JSON.parse(raw); } catch (e) { return json({ ok: false, error: "ticket_expired" }, 400); }
    const gblk = (profile.sub ? await findCustomerBlock(env, { identity: "google:" + profile.sub }) : null) || (profile.email ? await findCustomerBlock(env, { identity: "email:" + String(profile.email).toLowerCase() }) : null);
    if (gblk) return json({ ok: false, error: "account_suspended", accountStatus: gblk.type || "suspended" }, 403);
    const token = await signToken(env, { kind: "google", sub: profile.sub, email: profile.email, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 30 * 86400 });
    return json({ ok: true, profile, token });
  }

  return json({ ok: false, error: "not_found" }, 404);
}

export default { fetch: (req, env) => handleRequest(req, env) };
