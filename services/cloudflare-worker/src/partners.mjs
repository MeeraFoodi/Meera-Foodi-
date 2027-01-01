/* Meera Foodi — rider & merchant partner platform (Cloudflare Worker, KV-backed).
 *
 * Public / partner-token routes (called from the mobile app and website):
 *   GET  /v1/partner/fees                     current commission / fee schedule (public, transparent)
 *   POST /v1/partner/media                    upload a compressed photo (data URL) -> media id
 *   GET  /v1/media/<id>                       serve an uploaded photo
 *   POST /v1/partner/apply                    submit (or resubmit with partner token) rider/merchant application
 *   GET  /v1/partner/me                       own application + status + fees + products count
 *   PUT  /v1/partner/account                  update own payout account details
 *   GET  /v1/partner/earnings                 own ledger entries + balance + fee snapshot
 *   GET/POST /v1/partner/products             own shop products (approved merchants only for writes)
 *   PUT/DELETE /v1/partner/products/<id>      edit / remove own product (edits go back to moderation)
 *   GET  /v1/catalog/products                 public approved product catalogue (search + category)
 *
 * Admin routes (super_admin session enforced by admin.mjs, passed in as ctx):
 *   GET  /v1/admin/ops/overview
 *   GET  /v1/admin/ops/partners?type=&status=
 *   GET  /v1/admin/ops/partners/<id>
 *   POST /v1/admin/ops/partners/<id>/decision        {decision: approve|reject|needs_info, note}
 *   GET/POST /v1/admin/ops/partners/<id>/ledger      list ledger / add payout, earning, commission, fee, adjustment
 *   GET/PUT /v1/admin/ops/fees                       read / update the fee schedule
 *   GET  /v1/admin/ops/products?status=&q=
 *   POST /v1/admin/ops/products/<id>/decision        {decision: approve|reject, note}
 *
 * Honest limits (see README / PROGRESS):
 *  - Automatic "face verification" here means a selfie photo is captured and validated for presence; there is no
 *    face-matching / liveness provider configured, so face comparison is marked for manual admin review.
 *  - Automatic checks cover required fields, formats, uploaded documents and duplicate phone/NID applications.
 *  - Cloudflare KV free tier allows ~1,000 writes/day; fine for onboarding + catalogue pilot, not high-volume orders.
 */

import { adminBookings, ledgerEntries, kvIndexAdd, kvIndexRemove, kvIndexRead, kvListSafe, ensurePartnerIndexes, activeRecordFor, clearActive } from "./bookings.mjs";
import { adminReviews, decideReview, ratingAgg } from "./reviews.mjs";
import { adminOrders } from "./orders.mjs";
import { merchantCategoryInfo, merchantStoreFromApp } from "./merchant_catalog.mjs";
import { listSupportTickets, replySupportTicket } from "./engagement.mjs";
import {
  merchantOrdersList, merchantOrderAction, merchantStoreGet, merchantStoreUpdate,
  merchantInsights, partnerPayoutsList, partnerPayoutRequest, handleMerchantAdmin
} from "./merchant_ops.mjs";
import { handleCouponAdmin } from "./coupons.mjs";
import { getStoreState, applyStoreAction, readStoreStateRaw } from "./store_state.mjs";
import { getSettings, partnerAccountStatus, partnerSuspended, getPartnerOverride } from "./platform.mjs";
import { pushNotification } from "./engagement.mjs";
import { sendRiderPush } from "./push.mjs";
import {
  adminCustomerProfileRequests, adminPartnerProfileRequests, decideCustomerProfile,
  publicPartnerProfileRequest, submitPartnerProfileChange
} from "./profiles.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();

const REVIEW_SLA_MS = 24 * 60 * 60 * 1000;
const PARTNER_TOKEN_TTL_SEC = 90 * 86400;
const MAX_MEDIA_BYTES = 450 * 1024;
const MAX_MEDIA_JSON = 900 * 1024;
const MAX_PRODUCTS_PER_SHOP = 200;
const MAX_PRODUCT_IMAGE_URL = "https://meerafoodi.xyz/img/";

export const DEFAULT_FEES = {
  version: 1,
  currency: "BDT",
  rider: {
    rideCommissionPct: 15,
    deliveryCommissionPct: 15,
    parcelCommissionPct: 15,
    payoutFeeBdt: 10,
    minPayoutBdt: 100,
    payoutScheduleBn: "প্রতি সোমবার ও বৃহস্পতিবার, বিকেল ৫টার মধ্যে",
    payoutScheduleEn: "Every Monday & Thursday, by 5 PM",
    noteBn: "রাইড, ডেলিভারি ও পার্সেলের ভাড়ার উপর কমিশন প্রযোজ্য। ক্যাশে সংগৃহীত ভাড়া থেকে কমিশন কাটা হয়; বকেয়া অ্যাডমিন পোর্টালে লেজারে দেখা যায়।",
    noteEn: "Commission applies to ride, delivery and parcel fares. On cash-collected fares the commission is deducted; dues are tracked in the ledger in the admin console."
  },
  merchant: {
    categories: [
      { id: "food", nameBn: "খাবার / রেস্টুরেন্ট", nameEn: "Food / Restaurant", pct: 18 },
      { id: "grocery", nameBn: "গ্রোসারি / বাজার", nameEn: "Grocery / Bazaar", pct: 12 },
      { id: "toy", nameBn: "খেলনা", nameEn: "Toy", pct: 10 },
      { id: "gadget", nameBn: "গ্যাজেট / ইলেকট্রনিক্স", nameEn: "Gadget / Electronics", pct: 10 },
      { id: "fashion", nameBn: "ফ্যাশন / পোশাক", nameEn: "Fashion / Clothing", pct: 12 },
      { id: "pharmacy", nameBn: "ঔষধ / ফার্মেসি", nameEn: "Medicine / Pharmacy", pct: 10 },
      { id: "home", nameBn: "হোম ও লাইফস্টাইল", nameEn: "Home & Lifestyle", pct: 12 },
      { id: "other", nameBn: "অন্যান্য", nameEn: "Other", pct: 12 }
    ],
    payoutFeeBdt: 10,
    payoutFeePct: 0,
    minPayoutBdt: 100,
    payoutScheduleBn: "প্রতি সোমবার ও বৃহস্পতিবার, বিকেল ৫টার মধ্যে",
    payoutScheduleEn: "Every Monday & Thursday, by 5 PM",
    noteBn: "প্রতিটি পণ্য বিক্রির মূল্যের উপর ক্যাটাগরি অনুযায়ী কমিশন প্রযোজ্য; ডেলিভারি চার্জ গ্রাহক বহন করে।",
    noteEn: "Commission applies to each product's selling price by category; the customer pays the delivery charge."
  }
};

const VEHICLE_TYPES = ["bike", "cng", "car", "bicycle"];
const PAYOUT_METHODS = ["bkash", "nagad", "bank"];
const PRODUCT_STATUSES = ["pending", "approved", "rejected"];
const APP_STATUSES = ["pending_review", "needs_info", "approved", "rejected"];

/* ------------------------------- helpers -------------------------------- */
function jres(data, status = 200, extra) {
  return new Response(JSON.stringify(data), { status, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, extra || {}) });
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
function randomHex(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return hex(b);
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
function tokenSecret(env) {
  return (env && env.TOKEN_SECRET && String(env.TOKEN_SECRET).length >= 16) ? String(env.TOKEN_SECRET) : "meera-dev-only-token-secret";
}
async function hmac(env, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(tokenSecret(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))));
}
async function signPartnerToken(env, payload) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  return body + "." + (await hmac(env, body));
}
async function verifyPartnerToken(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  if (!safeEqual(await hmac(env, parts[0]), parts[1])) return null;
  try {
    const payload = JSON.parse(dec.decode(fromB64url(parts[0])));
    if (!payload || payload.kind !== "partner" || !payload.sub) return null;
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) { return null; }
}
function clientIp(req) {
  return (req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For") || "local").split(",")[0].trim();
}
function cleanStr(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function digits(v) { return String(v == null ? "" : v).replace(/\D/g, ""); }
export function normalizeBdPhoneForPartner(input) {
  let d = String(input || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+880")) d = d.slice(4);
  else if (d.startsWith("880")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  if (!/^1[3-9]\d{8}$/.test(d)) return null;
  return "+880" + d;
}
function validMediaId(id) { return /^[a-f0-9]{24}$/.test(String(id || "")); }
function validEmailLoose(v) {
  const e = String(v || "").trim().toLowerCase();
  return e.length <= 254 && /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(e) ? e : null;
}
async function readJsonLimited(req, maxLen) {
  let text;
  try { text = await req.text(); } catch (e) { return { error: "bad_request" }; }
  if (text.length > maxLen) return { error: "payload_too_large" };
  try {
    const data = JSON.parse(text || "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "bad_request" };
    return { data };
  } catch (e) { return { error: "bad_request" }; }
}
async function bumpDaily(env, key, limit) {
  const n = parseInt((await env.KV.get(key)) || "0", 10) + 1;
  await env.KV.put(key, String(n), { expirationTtl: 86400 });
  return n > limit;
}
async function kvList(env, prefix, limit) {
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
async function kvGetJson(env, key) {
  const raw = await env.KV.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
async function kvPutJson(env, key, value, opts) { await env.KV.put(key, JSON.stringify(value), opts); }
async function writeAudit(env, action, detail, ip) {
  try {
    const at = Date.now();
    const key = "adm:aud:" + String(at).padStart(14, "0") + "-" + randomHex(4);
    await env.KV.put(key, JSON.stringify({ at, action: String(action).slice(0, 80), detail: detail || null, adminId: "system", role: "partner-platform", ip: ip || "" }), { expirationTtl: 2592000 });
  } catch (e) { /* audit must never break a request */ }
}

/* --------------------------------- fees --------------------------------- */
export function normalizeFees(input) {
  const base = JSON.parse(JSON.stringify(DEFAULT_FEES));
  if (!input || typeof input !== "object") return { error: "bad_request" };
  const r = input.rider || {}, m = input.merchant || {};
  function pct(v) { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 40 ? Math.round(n * 100) / 100 : null; }
  function int(v, min, max) { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; }
  for (const k of ["rideCommissionPct", "deliveryCommissionPct", "parcelCommissionPct"]) {
    const v = pct(r[k]); if (v === null) return { error: "invalid_" + k }; base.rider[k] = v;
  }
  const pf = int(r.payoutFeeBdt, 0, 500); if (pf === null) return { error: "invalid_rider_payoutFeeBdt" }; base.rider.payoutFeeBdt = pf;
  const mp = int(r.minPayoutBdt, 0, 100000); if (mp === null) return { error: "invalid_rider_minPayoutBdt" }; base.rider.minPayoutBdt = mp;
  if (r.payoutScheduleBn !== undefined) base.rider.payoutScheduleBn = cleanStr(r.payoutScheduleBn, 160);
  if (r.payoutScheduleEn !== undefined) base.rider.payoutScheduleEn = cleanStr(r.payoutScheduleEn, 160);
  if (r.noteBn !== undefined) base.rider.noteBn = cleanStr(r.noteBn, 400);
  if (r.noteEn !== undefined) base.rider.noteEn = cleanStr(r.noteEn, 400);

  const mf = int(m.payoutFeeBdt, 0, 500); if (mf === null) return { error: "invalid_merchant_payoutFeeBdt" }; base.merchant.payoutFeeBdt = mf;
  const mpct = Number(m.payoutFeePct === undefined ? base.merchant.payoutFeePct : m.payoutFeePct);
  if (!Number.isFinite(mpct) || mpct < 0 || mpct > 10) return { error: "invalid_merchant_payoutFeePct" }; base.merchant.payoutFeePct = Math.round(mpct * 100) / 100;
  const mm = int(m.minPayoutBdt, 0, 100000); if (mm === null) return { error: "invalid_merchant_minPayoutBdt" }; base.merchant.minPayoutBdt = mm;
  if (m.payoutScheduleBn !== undefined) base.merchant.payoutScheduleBn = cleanStr(m.payoutScheduleBn, 160);
  if (m.payoutScheduleEn !== undefined) base.merchant.payoutScheduleEn = cleanStr(m.payoutScheduleEn, 160);
  if (m.noteBn !== undefined) base.merchant.noteBn = cleanStr(m.noteBn, 400);
  if (m.noteEn !== undefined) base.merchant.noteEn = cleanStr(m.noteEn, 400);

  if (!Array.isArray(m.categories) || m.categories.length < 1 || m.categories.length > 20) return { error: "invalid_categories" };
  const seen = new Set();
  const cats = [];
  for (const c of m.categories) {
    if (!c || typeof c !== "object") return { error: "invalid_categories" };
    const id = cleanStr(c.id, 24).toLowerCase();
    if (!/^[a-z0-9_-]{2,24}$/.test(id) || seen.has(id)) return { error: "invalid_categories" };
    const p = pct(c.pct); if (p === null) return { error: "invalid_categories" };
    const nameBn = cleanStr(c.nameBn, 60), nameEn = cleanStr(c.nameEn, 60);
    if (!nameBn || !nameEn) return { error: "invalid_categories" };
    seen.add(id);
    cats.push({ id, nameBn, nameEn, pct: p });
  }
  base.merchant.categories = cats;
  return { fees: base };
}
export async function getFees(env) {
  const stored = await kvGetJson(env, "fees:v1");
  if (stored) {
    const n = normalizeFees(stored);
    if (n.fees) { n.fees.updatedAt = stored.updatedAt || 0; n.fees.updatedBy = stored.updatedBy || ""; return n.fees; }
  }
  const d = JSON.parse(JSON.stringify(DEFAULT_FEES));
  d.updatedAt = 0; d.updatedBy = "";
  return d;
}

/* ------------------------------ media store ------------------------------ */
async function saveMedia(env, req) {
  const ip = clientIp(req);
  if (await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10) + ":pmedia", 80)) return jres({ ok: false, error: "rate_limited" }, 429);
  const parsed = await readJsonLimited(req, MAX_MEDIA_JSON);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, parsed.error === "payload_too_large" ? 413 : 400);
  const dataUrl = String(parsed.data.dataUrl || "");
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!m) return jres({ ok: false, error: "invalid_image" }, 400);
  const mime = m[1];
  const b64 = m[2].replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return jres({ ok: false, error: "invalid_image" }, 400);
  const bytes = Math.floor(b64.length * 3 / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
  if (bytes < 64) return jres({ ok: false, error: "invalid_image" }, 400);
  if (bytes > MAX_MEDIA_BYTES) return jres({ ok: false, error: "image_too_large" }, 413);
  const id = randomHex(12);
  await kvPutJson(env, "media:" + id, { mime, b64, at: Date.now() });
  const origin = new URL(req.url).origin;
  return jres({ ok: true, id, url: origin + "/v1/media/" + id, bytes });
}
async function serveMedia(env, p) {
  const id = p.slice("/v1/media/".length);
  if (!validMediaId(id)) return jres({ ok: false, error: "not_found" }, 404);
  const rec = await kvGetJson(env, "media:" + id);
  if (!rec || !rec.b64) return jres({ ok: false, error: "not_found" }, 404);
  let bin;
  try { bin = atob(rec.b64); } catch (e) { return jres({ ok: false, error: "not_found" }, 404); }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Response(out, { status: 200, headers: { "Content-Type": rec.mime, "Content-Length": String(out.length), "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}

/* --------------------------- application validation --------------------- */
function emptyAddr(a) {
  a = a && typeof a === "object" ? a : {};
  return { areaId: cleanStr(a.areaId, 40), line: cleanStr(a.line, 180) };
}
function normalizeAccount(a) {
  a = a && typeof a === "object" ? a : {};
  return {
    method: PAYOUT_METHODS.includes(a.method) ? a.method : "",
    name: cleanStr(a.name, 60),
    number: String(a.number == null ? "" : a.number).replace(/[\s\-]/g, "").slice(0, 34),
    bankName: cleanStr(a.bankName, 60)
  };
}
function validateAccount(acc, issues) {
  if (!acc.method) issues.push({ field: "account.method", code: "required" });
  if (acc.name.length < 2) issues.push({ field: "account.name", code: "required" });
  if (acc.method === "bkash" || acc.method === "nagad") {
    if (!normalizeBdPhoneForPartner(acc.number)) issues.push({ field: "account.number", code: "invalid_mobile" });
  } else if (acc.method === "bank") {
    if (!/^\d{8,20}$/.test(acc.number)) issues.push({ field: "account.number", code: "invalid_account" });
    if (acc.bankName.length < 2) issues.push({ field: "account.bankName", code: "required" });
  } else if (acc.number.length < 4) issues.push({ field: "account.number", code: "required" });
}
function normalizeApplicationData(type, raw) {
  raw = raw && typeof raw === "object" ? raw : {};
  const d = {};
  if (type === "rider") {
    d.fullName = cleanStr(raw.fullName, 60);
    d.nidNumber = digits(raw.nidNumber).slice(0, 17);
    d.nidFront = cleanStr(raw.nidFront, 24);
    d.nidBack = cleanStr(raw.nidBack, 24);
    d.licenceNumber = cleanStr(raw.licenceNumber, 30).toUpperCase();
    d.licencePhoto = cleanStr(raw.licencePhoto, 24);
    d.vehicleType = cleanStr(raw.vehicleType, 12).toLowerCase();
    d.vehicleModel = cleanStr(raw.vehicleModel, 40);
    d.vehicleReg = cleanStr(raw.vehicleReg, 24).toUpperCase();
    d.vehiclePhoto = cleanStr(raw.vehiclePhoto, 24);
    d.selfiePhoto = cleanStr(raw.selfiePhoto, 24);
    d.email = validEmailLoose(raw.email) || "";
    d.faceReadyAt = cleanStr(raw.faceReadyAt, 32);
  } else {
    d.ownerName = cleanStr(raw.ownerName, 60);
    d.shopName = cleanStr(raw.shopName, 60);
    d.category = cleanStr(raw.category, 24).toLowerCase();
    d.nidNumber = digits(raw.nidNumber).slice(0, 17);
    d.nidFront = cleanStr(raw.nidFront, 24);
    d.nidBack = cleanStr(raw.nidBack, 24);
    d.shopPhotos = Array.isArray(raw.shopPhotos) ? raw.shopPhotos.map(x => cleanStr(x, 24)).filter(Boolean).slice(0, 4) : [];
    d.tradeLicenceNo = cleanStr(raw.tradeLicenceNo, 40);
    d.tradeLicencePhoto = cleanStr(raw.tradeLicencePhoto, 24);
    d.selfiePhoto = cleanStr(raw.selfiePhoto, 24);
    d.email = validEmailLoose(raw.email) || "";
    d.faceReadyAt = cleanStr(raw.faceReadyAt, 32);
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.faceReadyAt)) d.faceReadyAt = "";
  d.notes = cleanStr(raw.notes, 300);
  d.phone = normalizeBdPhoneForPartner(raw.phone) || "";
  d.presentAddress = emptyAddr(raw.presentAddress);
  d.permanentAddress = emptyAddr(raw.permanentAddress);
  d.account = normalizeAccount(raw.account);
  d.agreeTerms = raw.agreeTerms === true;
  return d;
}
async function validateApplication(env, type, d, fees) {
  const issues = [];
  const phone = d.phone;
  if (!phone) issues.push({ field: "phone", code: "invalid_phone" });
  if (type === "rider") {
    if (d.fullName.length < 2) issues.push({ field: "fullName", code: "required" });
    if (!/^\d{10,17}$/.test(d.nidNumber)) issues.push({ field: "nidNumber", code: "invalid_nid" });
    if (!validMediaId(d.nidFront)) issues.push({ field: "nidFront", code: "required" });
    if (!validMediaId(d.nidBack)) issues.push({ field: "nidBack", code: "required" });
    if (d.licenceNumber.length < 5) issues.push({ field: "licenceNumber", code: "required" });
    if (!validMediaId(d.licencePhoto)) issues.push({ field: "licencePhoto", code: "required" });
    if (!VEHICLE_TYPES.includes(d.vehicleType)) issues.push({ field: "vehicleType", code: "required" });
    if (d.vehicleModel.length < 2) issues.push({ field: "vehicleModel", code: "required" });
    if (d.vehicleReg.length < 4) issues.push({ field: "vehicleReg", code: "required" });
    if (!validMediaId(d.vehiclePhoto)) issues.push({ field: "vehiclePhoto", code: "required" });
  } else {
    if (d.ownerName.length < 2) issues.push({ field: "ownerName", code: "required" });
    if (d.shopName.length < 2) issues.push({ field: "shopName", code: "required" });
    if (!fees.merchant.categories.some(c => c.id === d.category)) issues.push({ field: "category", code: "required" });
    if (!/^\d{10,17}$/.test(d.nidNumber)) issues.push({ field: "nidNumber", code: "invalid_nid" });
    if (!validMediaId(d.nidFront)) issues.push({ field: "nidFront", code: "required" });
    if (!validMediaId(d.nidBack)) issues.push({ field: "nidBack", code: "required" });
    if (!d.shopPhotos.length) issues.push({ field: "shopPhotos", code: "required" });
    if (d.tradeLicenceNo && !validMediaId(d.tradeLicencePhoto)) issues.push({ field: "tradeLicencePhoto", code: "required" });
  }
  for (const key of ["presentAddress", "permanentAddress"]) {
    const a = d[key];
    if (!a.areaId) issues.push({ field: key + ".areaId", code: "required" });
    if (a.line.length < 6) issues.push({ field: key + ".line", code: "required" });
  }
  if (!validMediaId(d.selfiePhoto)) issues.push({ field: "selfiePhoto", code: "required" });
  if (!d.faceReadyAt) issues.push({ field: "faceReadyAt", code: "required" });
  validateAccount(d.account, issues);
  if (!d.agreeTerms) issues.push({ field: "agreeTerms", code: "required" });
  /* media referenced must actually exist in KV (uploaded through /v1/partner/media) */
  const mediaFields = [];
  for (const k of ["nidFront", "nidBack", "selfiePhoto", "licencePhoto", "vehiclePhoto", "tradeLicencePhoto"]) if (validMediaId(d[k])) mediaFields.push([k, d[k]]);
  if (Array.isArray(d.shopPhotos)) d.shopPhotos.forEach((id, i) => { if (validMediaId(id)) mediaFields.push(["shopPhotos." + i, id]); });
  for (const [field, id] of mediaFields) {
    const exists = await env.KV.get("media:" + id);
    if (!exists) issues.push({ field, code: "media_missing" });
  }
  return issues;
}
function publicApplication(app) {
  return {
    id: app.id, type: app.type, status: app.status, autoVerified: !!app.autoVerified, issues: app.issues || [],
    accountStatus: partnerAccountStatus(app), suspendedAt: app.suspendedAt || 0, suspendReason: app.suspendReason || "",
    faceCheck: app.faceCheck || "manual_review",
    verification: app.verification || {},
    submittedAt: app.submittedAt, updatedAt: app.updatedAt, autoVerifiedAt: app.autoVerifiedAt || 0,
    reviewDueAt: app.reviewDueAt || 0, approvedAt: app.approvedAt || 0, rejectedAt: app.rejectedAt || 0,
    reviewNote: app.reviewNote || "", reviewCount: (app.history || []).length,
    feesSnapshot: app.feesSnapshot || null, data: app.data,
    profileRequest: publicPartnerProfileRequest(app.profileRequest)
  };
}

/* ------------------------------ applications ----------------------------- */
function newAppId(type) {
  return (type === "rider" ? "R" : "M") + "-" + randomHex(3).toUpperCase();
}
async function indexKey(env, kind, type, value) {
  const v = kind === "nid" ? await sha256hex("nid:" + value) : value;
  return "pidx:" + kind + ":" + type + ":" + v;
}
function pdelIndexKey(kind, type, value) {
  const v = kind === "email" ? String(value || "").trim().toLowerCase() : String(value || "").trim();
  return "pdelidx:" + kind + ":" + type + ":" + v;
}
/** True when this phone/email belongs to a permanently deleted partner account. */
export async function partnerDeleted(env, type, kind, value) {
  const v = String(value || "").trim();
  if (!type || !v) return false;
  try { return !!(await env.KV.get(pdelIndexKey(kind, type, v))); } catch (e) { return false; }
}
async function submitApplication(env, req, existing) {
  const ip = clientIp(req);
  if (!existing && await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10) + ":papply", 12)) return jres({ ok: false, error: "rate_limited" }, 429);
  const parsed = await readJsonLimited(req, 64 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data;
  const type = existing ? existing.type : (body.type === "rider" ? "rider" : body.type === "merchant" ? "merchant" : "");
  if (!type) return jres({ ok: false, error: "invalid_type" }, 400);
  if (!existing) {
    const settings = await getSettings(env);
    if (settings.maintenance) return jres({ ok: false, error: "maintenance", message: settings.maintenanceMessage }, 503);
    if (type === "rider" && !settings.features.riderApply) return jres({ ok: false, error: "applications_closed" }, 403);
    if (type === "merchant" && !settings.features.merchantApply) return jres({ ok: false, error: "applications_closed" }, 403);
  }
  if (existing && existing.status === "approved") return jres({ ok: false, error: "already_approved" }, 409);
  const fees = await getFees(env);
  const data = normalizeApplicationData(type, body.data || {});
  if (!existing) {
    if (data.phone && await partnerDeleted(env, type, "phone", data.phone)) {
      return jres({ ok: false, error: "account_deleted" }, 403);
    }
    if (data.email && await partnerDeleted(env, type, "email", data.email)) {
      return jres({ ok: false, error: "account_deleted" }, 403);
    }
  }
  const issues = await validateApplication(env, type, data, fees);
  const now = Date.now();
  const id = existing ? existing.id : newAppId(type);
  /* uniqueness: one active application per phone and per NID for each partner type */
  if (data.phone) {
    const phoneKey = await indexKey(env, "phone", type, data.phone);
    const prevId = await env.KV.get(phoneKey);
    if (prevId && prevId !== id) {
      const prev = await kvGetJson(env, "papp:" + prevId);
      if (prev && prev.status !== "rejected") return jres({ ok: false, error: "already_applied", existingStatus: prev.status }, 409);
    }
  }
  if (/^\d{10,17}$/.test(data.nidNumber)) {
    const nidKey = await indexKey(env, "nid", type, data.nidNumber);
    const prevId = await env.KV.get(nidKey);
    if (prevId && prevId !== id) {
      const prev = await kvGetJson(env, "papp:" + prevId);
      if (prev && prev.status !== "rejected") return jres({ ok: false, error: "nid_already_used" }, 409);
    }
  }
  const oldData = existing ? existing.data : null;
  const app = existing || { id, type, createdAt: now, history: [] };
  app.data = data;
  app.issues = issues;
  app.autoVerified = issues.length === 0;
  app.autoVerifiedAt = issues.length === 0 ? now : 0;
  app.faceCheck = "manual_review";
  app.status = issues.length === 0 ? "pending_review" : "needs_info";
  app.reviewDueAt = issues.length === 0 ? now + REVIEW_SLA_MS : 0;
  app.submittedAt = existing ? (existing.submittedAt || now) : now;
  app.updatedAt = now;
  app.resubmits = existing ? (existing.resubmits || 0) + 1 : 0;
  app.feesSnapshot = fees;
  if (existing && existing.status === "rejected") { app.rejectedAt = 0; app.reviewNote = ""; }
  app.history = (app.history || []).concat([{ at: now, action: issues.length ? "auto_check_failed" : (existing ? "resubmitted" : "submitted"), by: "system", note: issues.map(i => i.field + ":" + i.code).join(", ") }]).slice(-30);
  await kvPutJson(env, "papp:" + id, app);
  await kvIndexAdd(env, "papps:all", id);
  /* update indexes (and clean old ones if phone/NID changed on resubmit) */
  if (data.phone) await env.KV.put(await indexKey(env, "phone", type, data.phone), id);
  if (/^\d{10,17}$/.test(data.nidNumber)) await env.KV.put(await indexKey(env, "nid", type, data.nidNumber), id);
  if (data.email) await env.KV.put("pidx:email:" + type + ":" + data.email.toLowerCase(), id);
  if (oldData) {
    if (oldData.phone && oldData.phone !== data.phone) await env.KV.delete(await indexKey(env, "phone", type, oldData.phone));
    if (oldData.nidNumber && /^\d{10,17}$/.test(oldData.nidNumber) && oldData.nidNumber !== data.nidNumber) await env.KV.delete(await indexKey(env, "nid", type, oldData.nidNumber));
    if (oldData.email && oldData.email.toLowerCase() !== data.email.toLowerCase()) await env.KV.delete("pidx:email:" + type + ":" + oldData.email.toLowerCase());
  }
  const token = await signPartnerToken(env, { kind: "partner", sub: id, typ: type, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + PARTNER_TOKEN_TTL_SEC });
  return jres({ ok: true, application: publicApplication(app), token, reviewSlaHours: 24 });
}

/* ------------------------ partner login lookup ------------------------- */
/* Login by phone (OTP) or Google email needs to find the partner's
 * application without the application number. The indexes written on submit
 * are checked first; a bounded scan repairs legacy applications. */
async function partnerLoginScan(env, type) {
  const ids = new Set();
  const indexed = await kvIndexRead(env, "papps:all");
  for (const id of indexed || []) ids.add(String(id));
  const listed = await kvListSafe(env, "papp:", 500);
  for (const k of listed || []) ids.add(String(k).slice(5));
  const out = [];
  for (const id of ids) {
    const a = await kvGetJson(env, "papp:" + id);
    if (a && a.type === type) out.push(a);
  }
  return out;
}
export async function findPartnerByPhone(env, type, phone) {
  if (!phone) return null;
  try {
    const id = await env.KV.get("pidx:phone:" + type + ":" + phone);
    if (id) {
      const app = await kvGetJson(env, "papp:" + id);
      if (app && app.type === type && app.data && app.data.phone === phone) return app;
    }
  } catch (e) {}
  const hit = (await partnerLoginScan(env, type)).find((a) => a.data && a.data.phone === phone);
  if (hit) { try { await ensurePartnerIndexes(env, hit); } catch (e) {} }
  return hit || null;
}
export async function findPartnerByEmail(env, type, email) {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return null;
  try {
    const id = await env.KV.get("pidx:email:" + type + ":" + e);
    if (id) {
      const app = await kvGetJson(env, "papp:" + id);
      if (app && app.type === type && String((app.data && app.data.email) || "").trim().toLowerCase() === e) return app;
    }
  } catch (e) {}
  const hit = (await partnerLoginScan(env, type)).find((a) => String((a.data && a.data.email) || "").trim().toLowerCase() === e);
  if (hit) { try { await ensurePartnerIndexes(env, hit); } catch (e) {} }
  return hit || null;
}
export async function partnerLoginPayload(env, app) {
  if (partnerSuspended(app)) return { ok: false, error: "account_suspended", accountStatus: "suspended", reason: app.suspendReason || "" };
  const now = Math.floor(Date.now() / 1000);
  const token = await signPartnerToken(env, { kind: "partner", sub: app.id, typ: app.type, iat: now, exp: now + PARTNER_TOKEN_TTL_SEC });
  return { ok: true, application: publicApplication(app), token, reviewSlaHours: 24 };
}

async function partnerAuth(env, req) {
  const h = req.headers.get("Authorization") || "";
  const m = /^Bearer\s+([A-Za-z0-9_\-.]+)$/.exec(h);
  if (!m) return null;
  const payload = await verifyPartnerToken(env, m[1]);
  if (!payload) return null;
  const app = await kvGetJson(env, "papp:" + payload.sub);
  if (!app || app.type !== payload.typ) return null;
  if (partnerSuspended(app)) return null;
  return app;
}
async function updateAccount(env, req, app) {
  const parsed = await readJsonLimited(req, 16 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const acc = normalizeAccount(parsed.data.account || parsed.data);
  const issues = [];
  validateAccount(acc, issues);
  if (issues.length) return jres({ ok: false, error: "invalid_account", issues }, 400);
  app.data.account = acc;
  app.updatedAt = Date.now();
  app.history = (app.history || []).concat([{ at: app.updatedAt, action: "account_updated", by: "partner", note: acc.method + " " + acc.number.slice(-4) }]).slice(-30);
  await kvPutJson(env, "papp:" + app.id, app);
  return jres({ ok: true, application: publicApplication(app) });
}

/* -------------------------------- ledger --------------------------------- */
const LEDGER_TYPES = { payout: -1, earning: 1, adjustment: 0, commission: -1, fee: -1 };
async function addLedgerEntry(env, partnerId, body, by) {
  const type = String(body.type || "");
  if (!(type in LEDGER_TYPES)) return { error: "invalid_type" };
  let raw = Number(body.amount);
  if (!Number.isInteger(raw) || raw === 0 || Math.abs(raw) > 1000000) return { error: "invalid_amount" };
  let amount;
  if (type === "adjustment") amount = raw;
  else { if (raw < 0) return { error: "invalid_amount" }; amount = LEDGER_TYPES[type] * Math.abs(raw); }
  const title = cleanStr(body.title, 80) || ({ payout: "Payout", earning: "Earning", adjustment: "Adjustment", commission: "Commission", fee: "Fee" }[type]);
  const note = cleanStr(body.note, 240);
  const at = Date.now();
  const id = String(at).padStart(14, "0") + "-" + randomHex(3);
  const rec = { id, partnerId, type, amount, title, note, ref: cleanStr(body.ref, 60), at, by: by || "admin" };
  await kvPutJson(env, "ledger:" + partnerId + ":" + id, rec);
  await kvIndexAdd(env, "ledgeridx:" + partnerId, id);
  return { entry: rec };
}

/* ------------------------------- products -------------------------------- */
function normalizeProduct(raw, fees) {
  raw = raw && typeof raw === "object" ? raw : {};
  const cats = fees.merchant.categories.map(c => c.id);
  const p = {
    name: cleanStr(raw.name, 80),
    nameBn: cleanStr(raw.nameBn, 80),
    category: cleanStr(raw.category, 24).toLowerCase(),
    price: Number(raw.price),
    unit: cleanStr(raw.unit, 20),
    stock: raw.stock === undefined || raw.stock === "" ? null : Number(raw.stock),
    description: cleanStr(raw.description, 500),
    image: cleanStr(raw.image, 300)
  };
  const issues = [];
  if (p.name.length < 2) issues.push({ field: "name", code: "required" });
  if (!cats.includes(p.category)) issues.push({ field: "category", code: "required" });
  if (!Number.isInteger(p.price) || p.price < 1 || p.price > 1000000) issues.push({ field: "price", code: "invalid_price" });
  if (p.stock !== null && (!Number.isInteger(p.stock) || p.stock < 0 || p.stock > 1000000)) issues.push({ field: "stock", code: "invalid_stock" });
  if (!validProductImage(p.image)) issues.push({ field: "image", code: "required" });
  return { product: p, issues };
}
function validProductImage(image) {
  if (!image) return false;
  if (validMediaId(image)) return true;
  if (/^media:[a-f0-9]{24}$/.test(image)) return true;
  if (image.startsWith(MAX_PRODUCT_IMAGE_URL)) {
    const rest = image.slice(MAX_PRODUCT_IMAGE_URL.length);
    return rest.length > 0 && rest.length < 160 && !rest.includes("..") && /^[A-Za-z0-9_\-./]+$/.test(rest);
  }
  return false;
}
function productMediaId(image) {
  if (validMediaId(image)) return image;
  if (/^media:[a-f0-9]{24}$/.test(image)) return image.slice(6);
  return "";
}
function normalizeStoredImage(image) {
  return /^media:[a-f0-9]{24}$/.test(image) ? image.slice(6) : image;
}
function productView(prod, origin) {
  const mid = productMediaId(prod.image);
  const cat = merchantCategoryInfo(prod.category);
  return {
    id: prod.id, merchantId: prod.merchantId, storeId: prod.merchantId, shopName: prod.shopName, name: prod.name, nameBn: prod.nameBn || "",
    category: prod.category, price: prod.price, unit: prod.unit || "", stock: prod.stock, description: prod.description || "",
    image: prod.image, imageUrl: mid ? origin + "/v1/media/" + mid : prod.image,
    deliveryFee: cat.fee, service: cat.service, emoji: cat.emoji,
    status: prod.status, rejectReason: prod.rejectReason || "", createdAt: prod.createdAt, updatedAt: prod.updatedAt
  };
}
/** Single-key product index so catalogue/product calls do not need KV.list
 * (free tier allows only ~1,000 list ops/day). Falls back to a throttled list
 * once to backfill products created before the index existed. */
async function productIds(env) {
  const saved = await kvIndexRead(env, "prods:all");
  if (saved !== null && (await env.KV.get("prods:allfull"))) return saved;
  if (await env.KV.get("prods:allretry")) return saved || [];
  const keys = await kvListSafe(env, "prod:", 1000);
  if (keys === null) {
    try { await env.KV.put("prods:allretry", "1", { expirationTtl: 600 }); } catch (e) {}
    return saved || [];
  }
  const merged = Array.from(new Set([...(saved || []), ...keys.map((k) => k.slice(5))]));
  try {
    await env.KV.put("prods:all", JSON.stringify(merged));
    await env.KV.put("prods:allfull", "1");
  } catch (e) {}
  return merged;
}
async function merchantProducts(env, merchantId) {
  const ids = await productIds(env);
  const out = [];
  for (const id of ids) {
    const p = await kvGetJson(env, "prod:" + id);
    if (p && p.merchantId === merchantId) out.push(p);
  }
  out.sort((a, b) => b.updatedAt - a.updatedAt);
  return out;
}
async function saveProduct(env, req, app, existing) {
  if (app.status !== "approved") return jres({ ok: false, error: "not_approved" }, 403);
  const parsed = await readJsonLimited(req, 32 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, parsed.error === "payload_too_large" ? 413 : 400);
  const fees = await getFees(env);
  const { product, issues } = normalizeProduct(parsed.data, fees);
  if (issues.length) return jres({ ok: false, error: "invalid_product", issues }, 400);
  if (product.image && productMediaId(product.image) && !(await env.KV.get("media:" + productMediaId(product.image)))) return jres({ ok: false, error: "media_missing" }, 400);
  if (!existing) {
    const mine = await merchantProducts(env, app.id);
    if (mine.length >= MAX_PRODUCTS_PER_SHOP) return jres({ ok: false, error: "product_limit" }, 409);
  }
  const now = Date.now();
  const id = existing ? existing.id : "P-" + randomHex(4).toUpperCase();
  const rec = Object.assign(existing || {}, product, {
    id, merchantId: app.id, shopName: app.data.shopName, image: normalizeStoredImage(product.image),
    status: "pending", rejectReason: "", createdAt: existing ? existing.createdAt : now, updatedAt: now
  });
  await kvPutJson(env, "prod:" + id, rec);
  await kvIndexAdd(env, "prods:all", id);
  const origin = new URL(req.url).origin;
  return jres({ ok: true, product: productView(rec, origin) });
}
function publicStoreView(st, productCount) {
  return {
    id: st.id, service: st.service, category: st.category, emoji: st.emoji,
    name: st.en, nameBn: st.bn, shopName: st.en,
    area: st.areaEn, areaBn: st.areaBn, lat: st.lat, lng: st.lng,
    deliveryFee: st.fee, address: st.address, productCount
  };
}
/** Approved merchant storefronts, derived from the same application records
 * that /v1/orders validates so the catalogue and checkout never disagree. */
async function publicStores(env, products) {
  let ids = await kvIndexRead(env, "papps:all");
  if (ids === null || !(await env.KV.get("papps:allfull"))) {
    const keys = await kvListSafe(env, "papp:", 500);
    if (keys !== null) ids = Array.from(new Set([...(ids || []), ...keys.map((k) => k.slice(5))]));
  }
  const counts = new Map();
  for (const p of products) counts.set(p.merchantId, (counts.get(p.merchantId) || 0) + 1);
  const out = [];
  for (const id of ids || []) {
    if (!/^M-[A-F0-9]{6}$/.test(id)) continue;
    const app = await kvGetJson(env, "papp:" + id);
    const st = merchantStoreFromApp(app);
    if (!st) continue;
    const v = publicStoreView(st, counts.get(id) || 0);
    const agg = await ratingAgg(env, "srating:" + st.id);
    v.rating = agg.average;
    v.reviewCount = agg.count;
    const ss = await getStoreState(env, st.id);
    v.open = ss.open;
    v.status = ss.status;
    v.acceptingOrders = ss.open;
    v.pausedUntil = ss.pausedUntil;
    v.busyUntil = ss.busyUntil;
    v.prepMinutes = ss.prepMinutes;
    v.notice = ss.note;
    v.noticeBn = ss.noteBn;
    v.openHours = ss.openHours;
    out.push(v);
  }
  out.sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name));
  return out;
}
async function publicCatalog(env, url, req) {
  const q = cleanStr(url.searchParams.get("q"), 60).toLowerCase();
  const category = cleanStr(url.searchParams.get("category"), 24).toLowerCase();
  const limit = Math.min(120, Math.max(1, parseInt(url.searchParams.get("limit") || "60", 10) || 60));
  const ids = await productIds(env);
  const origin = new URL(req.url).origin;
  const approved = [];
  for (const id of ids) {
    const p = await kvGetJson(env, "prod:" + id);
    if (p && p.status === "approved") approved.push(p);
  }
  const stores = await publicStores(env, approved);
  const out = [];
  for (const p of approved) {
    if (category && p.category !== category) continue;
    if (q) {
      const hay = ((p.name || "") + " " + (p.nameBn || "") + " " + (p.shopName || "") + " " + (p.category || "")).toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const v = productView(p, origin);
    const agg = await ratingAgg(env, "rating:" + p.id);
    v.rating = agg.average;
    v.reviewCount = agg.count;
    out.push(v);
  }
  out.sort((a, b) => b.updatedAt - a.updatedAt);
  const fees = await getFees(env);
  return jres({ ok: true, products: out.slice(0, limit), stores, total: out.length, categories: fees.merchant.categories });
}

/* ------------------------------- public API ------------------------------ */
export async function handlePartnerRoute(req, env, p, method, url) {
  if (!env || !env.KV) return jres({ ok: false, error: "server_not_configured" }, 503);

  if (method === "GET" && p === "/v1/partner/fees") return jres({ ok: true, fees: await getFees(env) });
  if (method === "POST" && p === "/v1/partner/media") return saveMedia(env, req);
  if (method === "GET" && p.startsWith("/v1/media/")) return serveMedia(env, p);
  if (method === "GET" && p === "/v1/catalog/products") return publicCatalog(env, url, req);
  if (method === "GET" && p === "/v1/catalog/stores") {
    const docs = [];
    for (const id of await productIds(env)) {
      const prod = await kvGetJson(env, "prod:" + id);
      if (prod && prod.status === "approved") docs.push(prod);
    }
    return jres({ ok: true, stores: await publicStores(env, docs) });
  }

  if (method === "POST" && p === "/v1/partner/apply") {
    const existing = await partnerAuth(env, req);
    if (existing === null && /^Bearer\s+/.test(req.headers.get("Authorization") || "")) return jres({ ok: false, error: "invalid_token" }, 401);
    return submitApplication(env, req, existing || null);
  }
  if (method === "POST" && p === "/v1/partner/restore") {
    /* Re-open a partner portal on a new device: application id + registered phone. Rate-limited per IP. */
    const ip = clientIp(req);
    if (await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10) + ":prestore", 20)) return jres({ ok: false, error: "rate_limited" }, 429);
    const parsed = await readJsonLimited(req, 4 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const id = cleanStr(parsed.data.id, 12).toUpperCase();
    const phone = normalizeBdPhoneForPartner(parsed.data.phone);
    if (!/^[RM]-[A-F0-9]{6}$/.test(id) || !phone) return jres({ ok: false, error: "not_found" }, 404);
    const app = await kvGetJson(env, "papp:" + id);
    if (!app || app.data.phone !== phone) return jres({ ok: false, error: "not_found" }, 404);
    if (partnerSuspended(app)) return jres({ ok: false, error: "account_suspended", accountStatus: "suspended" }, 403);
    const now = Math.floor(Date.now() / 1000);
    const token = await signPartnerToken(env, { kind: "partner", sub: id, typ: app.type, iat: now, exp: now + PARTNER_TOKEN_TTL_SEC });
    return jres({ ok: true, application: publicApplication(app), token, reviewSlaHours: 24, restored: true });
  }
  if (method === "GET" && p === "/v1/partner/me") {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    const fees = await getFees(env);
    const ledger = await ledgerEntries(env, app.id);
    const products = app.type === "merchant" ? await merchantProducts(env, app.id) : [];
    const origin = new URL(req.url).origin;
    return jres({ ok: true, application: publicApplication(app), fees, ledgerBalance: ledger.balance, ledgerCount: ledger.entries.length, products: products.map(x => productView(x, origin)) });
  }
  if (method === "PUT" && p === "/v1/partner/account") {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    return updateAccount(env, req, app);
  }
  if (method === "POST" && p === "/v1/partner/profile") {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    if (app.status !== "approved") return jres({ ok: false, error: "not_approved" }, 403);
    const r = await submitPartnerProfileChange(env, req, app, await getFees(env));
    if (!r.ok) return jres({ ok: false, error: r.error, issues: r.issues }, r.status || 400);
    return jres({ ok: true, application: publicApplication(app), profileRequest: r.profileRequest });
  }
  if (method === "GET" && p === "/v1/partner/earnings") {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    const ledger = await ledgerEntries(env, app.id);
    return jres({ ok: true, balance: ledger.balance, entries: ledger.entries, fees: await getFees(env), feesSnapshot: app.feesSnapshot || null });
  }
  /* Payout requests + history: approved merchants and riders share the same
     endpoint; each partner only ever sees their own ledger balance/requests. */
  if (p === "/v1/partner/payouts" && (method === "GET" || method === "POST")) {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    if (method === "GET") return partnerPayoutsList(env, app);
    return partnerPayoutRequest(env, req, app);
  }
  /* Merchant workspace: store availability, incoming orders workflow, insights. */
  if (p === "/v1/partner/store" && (method === "GET" || method === "PUT")) {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    if (app.type !== "merchant") return jres({ ok: false, error: "not_a_merchant" }, 403);
    if (method === "GET") return merchantStoreGet(env, app);
    return merchantStoreUpdate(env, req, app);
  }
  if (p === "/v1/partner/orders" && method === "GET") {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    if (app.type !== "merchant") return jres({ ok: false, error: "not_a_merchant" }, 403);
    return merchantOrdersList(env, url, app);
  }
  const mord = /^\/v1\/partner\/orders\/([A-Za-z0-9-]{4,40})\/action$/.exec(p);
  if (mord && method === "POST") {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    if (app.type !== "merchant") return jres({ ok: false, error: "not_a_merchant" }, 403);
    return merchantOrderAction(env, req, mord[1].toUpperCase(), app);
  }
  if (p === "/v1/partner/insights" && method === "GET") {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    if (app.type !== "merchant") return jres({ ok: false, error: "not_a_merchant" }, 403);
    return merchantInsights(env, url, app);
  }
  if (p === "/v1/partner/products" && (method === "GET" || method === "POST")) {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    if (app.type !== "merchant") return jres({ ok: false, error: "not_a_merchant" }, 403);
    const origin = new URL(req.url).origin;
    if (method === "GET") {
      const list = await merchantProducts(env, app.id);
      return jres({ ok: true, products: list.map(x => productView(x, origin)), limit: MAX_PRODUCTS_PER_SHOP });
    }
    return saveProduct(env, req, app, null);
  }
  const pm = /^\/v1\/partner\/products\/([A-Z0-9\-]{4,24})$/.exec(p);
  if (pm && (method === "PUT" || method === "DELETE")) {
    const app = await partnerAuth(env, req);
    if (!app) return jres({ ok: false, error: "invalid_token" }, 401);
    if (app.type !== "merchant") return jres({ ok: false, error: "not_a_merchant" }, 403);
    const prod = await kvGetJson(env, "prod:" + pm[1]);
    if (!prod || prod.merchantId !== app.id) return jres({ ok: false, error: "not_found" }, 404);
    if (method === "DELETE") {
      await env.KV.delete("prod:" + prod.id);
      await kvIndexRemove(env, "prods:all", prod.id);
      return jres({ ok: true, deleted: prod.id });
    }
    return saveProduct(env, req, app, prod);
  }
  return null;
}

/* --------------------------------- admin --------------------------------- */
async function listApplicationsState(env) {
  let ids = await kvIndexRead(env, "papps:all");
  let didScan = false;
  if (ids === null || !(await env.KV.get("papps:allfull"))) {
    if (!(await env.KV.get("papps:allretry"))) {
      const keys = await kvListSafe(env, "papp:", 500);
      if (keys !== null) {
        const fromList = keys.map((k) => k.slice(5));
        ids = Array.from(new Set([...(ids || []), ...fromList]));
        didScan = true;
        try {
          await env.KV.put("papps:all", JSON.stringify(ids));
          await env.KV.put("papps:allfull", "1");
          await env.KV.delete("papps:allretry");
        } catch (e) {}
      } else {
        try { await env.KV.put("papps:allretry", "1", { expirationTtl: 600 }); } catch (e) {}
      }
    }
  }
  const apps = [];
  for (const id of ids || []) {
    const a = await kvGetJson(env, "papp:" + id);
    if (a) apps.push(a);
  }
  if (didScan) {
    // One-time repair of legacy email/phone indexes after a successful full list.
    for (const a of apps) await ensurePartnerIndexes(env, a);
  }
  apps.sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0));
  // `limited` = the index is not known to be complete (a list scan has not
  // succeeded yet), so legacy records may still be missing from this response.
  const full = await env.KV.get("papps:allfull");
  return { apps, limited: !full };
}
async function listApplications(env) {
  return (await listApplicationsState(env)).apps;
}
/** One-shot repair of the `papps:all` / `prods:all` indexes from the KV key
 * list. Uses exactly two KV.list calls, so it fails cleanly (`list_quota`)
 * when the free-tier daily list quota is exhausted; retry after it resets. */
async function rebuildCatalogueIndex(env) {
  const pkeys = await kvListSafe(env, "papp:", 1000);
  if (pkeys === null) return { error: "list_quota" };
  const prodKeys = await kvListSafe(env, "prod:", 1000);
  if (prodKeys === null) return { error: "list_quota" };
  const appIds = Array.from(new Set([...(await kvIndexRead(env, "papps:all") || []), ...pkeys.map((k) => k.slice(5))]));
  const prodIds = Array.from(new Set([...(await kvIndexRead(env, "prods:all") || []), ...prodKeys.map((k) => k.slice(5))]));
  try {
    await kvPutJson(env, "papps:all", appIds);
    await env.KV.put("papps:allfull", "1");
    await env.KV.delete("papps:allretry");
    await kvPutJson(env, "prods:all", prodIds);
    await env.KV.put("prods:allfull", "1");
    await env.KV.delete("prods:allretry");
  } catch (e) { return { error: "write_failed" }; }
  let repaired = 0;
  for (const id of appIds) {
    const app = await kvGetJson(env, "papp:" + id);
    if (app) { await ensurePartnerIndexes(env, app); repaired++; }
  }
  return { ok: true, partners: appIds.length, products: prodIds.length, repaired };
}
async function kvGetOverrideRaw(env, partnerId) {
  try { const raw = await env.KV.get("poverride:" + partnerId); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}

/** Unified activity timeline for a partner profile (history + audit + orders/bookings/ledger). */
export async function partnerTimeline(env, app) {
  const out = [];
  for (const h of app.history || []) out.push({ at: h.at || 0, kind: "history", title: h.action || "history", detail: [h.by, h.note].filter(Boolean).join(" · ") });
  try {
    const audKeys = await kvListSafe(env, "adm:aud:", 600);
    for (const k of audKeys || []) {
      const rec = await kvGetJson(env, k);
      if (!rec || !rec.detail || typeof rec.detail !== "object") continue;
      const d = rec.detail;
      if (d.id !== app.id && d.partnerId !== app.id) continue;
      out.push({ at: rec.at || 0, kind: "audit", title: rec.action || "audit", detail: JSON.stringify(d).slice(0, 240), by: rec.adminId || "" });
    }
  } catch (e) {}
  if (app.type === "rider") {
    try {
      for (const k of (await kvListSafe(env, "order:", 250)) || []) {
        const o = await kvGetJson(env, k);
        if (o && o.riderId === app.id) out.push({ at: o.updatedAt || o.createdAt || 0, kind: "order", title: "Order " + o.id + " · " + o.status, detail: "৳" + (Number(o.total) || 0) });
      }
      for (const k of (await kvListSafe(env, "book:", 250)) || []) {
        const b = await kvGetJson(env, k);
        if (b && b.riderId === app.id) out.push({ at: b.updatedAt || b.createdAt || 0, kind: "booking", title: (b.kind === "ride" ? "Ride " : "Parcel ") + b.id + " · " + b.status, detail: "৳" + (Number(b.fare) || 0) });
      }
    } catch (e) {}
  } else if (app.type === "merchant") {
    try {
      for (const k of (await kvListSafe(env, "order:", 250)) || []) {
        const o = await kvGetJson(env, k);
        if (o && (o.storeId === app.id || (o.store && o.store.id === app.id))) out.push({ at: o.updatedAt || o.createdAt || 0, kind: "order", title: "Order " + o.id + " · " + o.status, detail: "৳" + (Number(o.total) || 0) + " · " + (o.merchantStatus || "") });
      }
    } catch (e) {}
  }
  try {
    const led = await ledgerEntries(env, app.id);
    for (const e of led.entries.slice(0, 80)) out.push({ at: e.at || 0, kind: "ledger", title: (e.title || e.type) + " · " + (Number(e.amount) > 0 ? "+" : "") + "৳" + Math.abs(Number(e.amount) || 0), detail: [e.type, e.ref, e.note].filter(Boolean).join(" · ") });
  } catch (e) {}
  out.sort((a, b) => (b.at || 0) - (a.at || 0));
  return out.slice(0, 120);
}

/** Admin direct edit + account actions used by routes and bulk operations. */
export async function partnerAccountAction(env, id, opts) {
  const o = opts || {};
  const action = String(o.action || "");
  const reason = cleanStr(o.reason, 300);
  const confirm = cleanStr(o.confirm, 80).toUpperCase();
  const by = o.by || "admin";
  const log = typeof o.log === "function" ? o.log : async () => {};
  const app = await kvGetJson(env, "papp:" + id);
  if (!app) return { ok: false, error: "not_found", status: 404 };
  if (!["suspend", "activate", "delete"].includes(action)) return { ok: false, error: "invalid_action", status: 400 };
  if ((action === "suspend" || action === "delete") && reason.length < 2) return { ok: false, error: "reason_required", status: 400 };
  if ((action === "delete" || action === "suspend") && confirm !== app.id.toUpperCase()) return { ok: false, error: "confirm_required", expected: app.id, status: 400 };
  const now = Date.now();
  if (action === "delete") {
    let removedProducts = 0;
    const snapshotProducts = [];
    if (app.type === "merchant") {
      try {
        const prods = await merchantProducts(env, app.id);
        for (const pr of prods) {
          snapshotProducts.push(pr);
          await env.KV.delete("prod:" + pr.id);
          await kvIndexRemove(env, "prods:all", pr.id);
          removedProducts += 1;
        }
      } catch (e) {}
    }
    const phone = String((app.data && app.data.phone) || "");
    const email = String((app.data && app.data.email) || "").toLowerCase();
    const snapshot = {
      app, products: snapshotProducts,
      storeState: app.type === "merchant" ? await readStoreStateRaw(env, app.id) : {},
      override: await kvGetOverrideRaw(env, app.id), onlineState: app.type === "rider" ? await kvGetJson(env, "rider:state:" + app.id) : null
    };
    if (phone) { try { await env.KV.delete("pidx:phone:" + app.type + ":" + phone); } catch (e) {} }
    if (email) { try { await env.KV.delete("pidx:email:" + app.type + ":" + email); } catch (e) {} }
    await env.KV.delete("papp:" + app.id);
    await kvIndexRemove(env, "papps:all", app.id);
    await kvIndexRemove(env, "online:riders", app.id);
    await kvPutJson(env, "pdel:" + app.id, { id: app.id, type: app.type, phone, email, name: app.type === "rider" ? (app.data && app.data.fullName) || "" : (app.data && app.data.shopName) || "", at: now, by, reason, removedProducts, snapshot });
    if (phone) { try { await env.KV.put(pdelIndexKey("phone", app.type, phone), app.id); } catch (e) {} }
    if (email) { try { await env.KV.put(pdelIndexKey("email", app.type, email), app.id); } catch (e) {} }
    await log("partner.deleted", { id: app.id, type: app.type, reason, removedProducts });
    return { ok: true, body: { ok: true, deleted: true, id: app.id, type: app.type, removedProducts } };
  }
  if (action === "suspend") {
    app.accountStatus = "suspended";
    app.suspendedAt = now;
    app.suspendReason = reason;
    app.suspendedBy = by;
    app.updatedAt = now;
    app.history = (app.history || []).concat([{ at: now, action: "admin_suspended", by, note: reason }]).slice(-30);
    await kvPutJson(env, "papp:" + app.id, app);
    await kvIndexRemove(env, "online:riders", app.id);
    if (app.type === "rider") {
      await kvPutJson(env, "rider:state:" + app.id, { online: false, at: now });
      try { await sendRiderPush(env, app.id, { title: "Account suspended", body: "Your rider account is suspended: " + reason, kind: "account", ref: app.id }); } catch (e) {}
    }
    await log("partner.suspended", { id: app.id, type: app.type, reason });
    return { ok: true, body: { ok: true, application: publicApplication(app) } };
  }
  app.accountStatus = "active";
  app.suspendedAt = 0;
  app.suspendReason = "";
  app.suspendedBy = "";
  app.updatedAt = now;
  app.history = (app.history || []).concat([{ at: now, action: "admin_activated", by, note: reason || "reactivated" }]).slice(-30);
  await kvPutJson(env, "papp:" + app.id, app);
  if (app.type === "rider") {
    try { await sendRiderPush(env, app.id, { title: "Account reactivated", body: "Your rider account is active again.", kind: "account", ref: app.id }); } catch (e) {}
  }
  await log("partner.activated", { id: app.id, type: app.type });
  return { ok: true, body: { ok: true, application: publicApplication(app) } };
}

/** Restore a permanently deleted partner from the deletion snapshot (if present). */
export async function restorePartner(env, id, opts) {
  const o = opts || {};
  const by = o.by || "admin";
  const log = typeof o.log === "function" ? o.log : async () => {};
  if (await kvGetJson(env, "papp:" + id)) return { ok: false, error: "already_active", status: 409 };
  const del = await kvGetJson(env, "pdel:" + id);
  if (!del) return { ok: false, error: "not_found", status: 404 };
  const snap = del.snapshot || null;
  if (!snap || !snap.app) return { ok: false, error: "no_snapshot", status: 409 };
  const app = Object.assign({}, snap.app);
  const now = Date.now();
  app.accountStatus = "active";
  app.suspendedAt = 0; app.suspendReason = ""; app.suspendedBy = "";
  app.updatedAt = now;
  app.history = (app.history || []).concat([{ at: now, action: "admin_restored", by, note: cleanStr(o.reason, 200) || "restored from deletion snapshot" }]).slice(-40);
  await kvPutJson(env, "papp:" + id, app);
  await ensurePartnerIndexes(env, app);
  const phone = String((app.data && app.data.phone) || "");
  const email = String((app.data && app.data.email) || "").toLowerCase();
  if (phone) { try { await env.KV.delete(pdelIndexKey("phone", app.type, phone)); } catch (e) {} }
  if (email) { try { await env.KV.delete(pdelIndexKey("email", app.type, email)); } catch (e) {} }
  let restoredProducts = 0;
  for (const pr of (Array.isArray(snap.products) ? snap.products : [])) {
    if (!pr || !pr.id) continue;
    await kvPutJson(env, "prod:" + pr.id, pr);
    await kvIndexAdd(env, "prods:all", pr.id);
    restoredProducts += 1;
  }
  if (snap.storeState && typeof snap.storeState === "object") {
    const rawStore = Object.assign({}, snap.storeState, { closed: false, pausedUntil: 0, busyUntil: 0, updatedAt: now });
    await env.KV.put("storestate:" + id, JSON.stringify(rawStore));
  }
  if (snap.override) await kvPutJson(env, "poverride:" + id, snap.override);
  await env.KV.delete("pdel:" + id);
  await log("partner.restored", { id, type: app.type, restoredProducts });
  return { ok: true, body: { ok: true, restored: true, id, type: app.type, restoredProducts, application: publicApplication(app) } };
}

/** Full partner profile bundle for unified People profiles and the application screen. */
export async function buildPartnerDetail(env, app, origin) {
  await ensurePartnerIndexes(env, app);
  const ledger = await ledgerEntries(env, app.id);
  const products = app.type === "merchant" ? (await merchantProducts(env, app.id)).map(x => productView(x, origin)) : [];
  const store = app.type === "merchant" ? await getStoreState(env, app.id) : null;
  const override = await getPartnerOverride(env, app.id);
  const rstate = app.type === "rider" ? await kvGetJson(env, "rider:state:" + app.id) : null;
  const online = !!(rstate && rstate.online && Date.now() - (rstate.at || 0) < 120000);
  const activeId = await env.KV.get("rider:active:" + app.id);
  let active = null;
  if (activeId) {
    const ord = await kvGetJson(env, "order:" + activeId);
    if (ord) active = { id: ord.id, kind: "order", status: ord.status, total: Number(ord.total) || 0, customer: ord.customer ? ord.customer.name : "", phone: ord.customer ? ord.customer.phone : "", storeName: ord.store ? (ord.store.en || ord.store.name || "") : "" };
    else {
      const bk = await kvGetJson(env, "book:" + activeId);
      if (bk) active = { id: bk.id, kind: bk.kind || "booking", status: bk.status, total: Number(bk.fare) || 0, customer: bk.customer ? bk.customer.name : "", phone: bk.customer ? bk.customer.phone : "", pickup: bk.pickup ? bk.pickup.label || bk.pickup.areaId || "" : "", drop: bk.drop ? bk.drop.label || bk.drop.areaId || "" : "" };
    }
  }
  let reviews = [];
  try {
    const prodIds = new Set(products.map((p) => p.id));
    let ids = await kvIndexRead(env, "rev:all");
    if (ids === null) { const k = await kvListSafe(env, "review:", 500); ids = k ? k.map((x) => x.slice(7)) : []; }
    for (const rid of (ids || []).slice(-500)) {
      const r = await kvGetJson(env, "review:" + rid);
      if (!r) continue;
      if (r.storeId !== app.id && !prodIds.has(r.productId)) continue;
      reviews.push({ id: r.id, productId: r.productId, productName: r.productNameEn || r.productNameBn || "", orderId: r.orderId || "", customerName: r.customerName || "", stars: r.stars, text: r.text, status: r.status, rejectReason: r.rejectReason || "", createdAt: r.createdAt || 0 });
    }
    reviews.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (e) {}
  const timeline = await partnerTimeline(env, app);
  let orderRows = [], bookingRows = [];
  try {
    const okeys = await kvListSafe(env, "order:", 400);
    const oreads = await Promise.all((okeys || []).map(async (k) => kvGetJson(env, k)));
    for (const o of oreads) {
      if (!o) continue;
      const mine = app.type === "merchant" ? (o.storeId === app.id || (o.store && o.store.id === app.id)) : o.riderId === app.id;
      if (!mine) continue;
      orderRows.push({
        id: o.id, status: o.status, merchantStatus: o.merchantStatus || "", service: o.store ? o.store.service : "",
        storeName: o.store ? (o.store.en || o.store.name || "") : "", customer: o.customer ? o.customer.name || "" : "",
        phone: o.customer ? o.customer.phone || "" : "", total: Number(o.total) || 0, payment: o.payment || "cash",
        createdAt: Number(o.createdAt) || 0, riderId: o.riderId || ""
      });
    }
    orderRows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (app.type === "rider") {
      const bkeys = await kvListSafe(env, "book:", 400);
      const breads = await Promise.all((bkeys || []).map(async (k) => kvGetJson(env, k)));
      for (const b of breads) {
        if (!b || b.riderId !== app.id) continue;
        bookingRows.push({
          id: b.id, kind: b.kind || "booking", service: b.service || "", status: b.status,
          customer: b.customer ? b.customer.name || "" : "", phone: b.customer ? b.customer.phone || "" : "",
          fare: Number(b.fare) || 0, pickup: b.pickup ? (b.pickup.label || b.pickup.areaId || "") : "",
          drop: b.drop ? (b.drop.label || b.drop.areaId || "") : "", createdAt: Number(b.createdAt) || 0
        });
      }
      bookingRows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
  } catch (e) {}
  return { application: Object.assign(publicApplication(app), { history: app.history || [], verification: app.verification || {}, accountStatus: app.accountStatus || "active", suspendReason: app.suspendReason || "", suspendedAt: app.suspendedAt || 0 }), ledger, products, fees: await getFees(env), store, override, online, activeId: activeId || "", active, timeline, reviews: reviews.slice(0, 80), orderRows: orderRows.slice(0, 100), bookingRows: bookingRows.slice(0, 100) };
}

async function adminOverview(env) {
  const { apps, limited } = await listApplicationsState(env);
  const now = Date.now();
  const partners = { total: apps.length, rider: 0, merchant: 0, pending_review: 0, needs_info: 0, approved: 0, rejected: 0, overdue: 0 };
  for (const a of apps) {
    partners[a.type] = (partners[a.type] || 0) + 1;
    if (a.status in partners) partners[a.status]++;
    if (a.status === "pending_review" && a.reviewDueAt && now > a.reviewDueAt) partners.overdue++;
  }
  const pids = await productIds(env);
  const products = { total: pids.length, pending: 0, approved: 0, rejected: 0 };
  for (const id of pids) {
    const pr = await kvGetJson(env, "prod:" + id);
    if (pr && pr.status in products) products[pr.status]++;
  }
  const fees = await getFees(env);
  return jres({ ok: true, partners, products, feesUpdatedAt: fees.updatedAt || 0, reviewSlaHours: 24, time: now, listLimited: limited });
}

export async function handlePartnerAdmin(env, req, p, method, url, ctx) {
  const log = async (action, detail) => {
    try { if (ctx && typeof ctx.log === "function") await ctx.log(action, detail); else await writeAudit(env, action, detail, clientIp(req)); } catch (e) {}
  };

  if (method === "GET" && p === "/v1/admin/ops/overview") return adminOverview(env);

  /* Live ride & parcel bookings (read-only list + stats for the admin console). */
  if (method === "GET" && p === "/v1/admin/ops/bookings") return adminBookings(env, url);
  if (method === "GET" && p === "/v1/admin/ops/orders") return adminOrders(env, url);

  /* Customer support tickets: list + reply (reply also reaches the in-app inbox). */
  if (method === "GET" && p === "/v1/admin/ops/support") return listSupportTickets(env, url);
  const sup = /^\/v1\/admin\/ops\/support\/(ST-[A-F0-9]{10})\/reply$/.exec(p);
  if (sup && method === "POST") {
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const res = await replySupportTicket(env, req, sup[1], by);
    if (res.ok) await log("support.replied", { id: sup[1] });
    return res;
  }

  /* Rebuild legacy catalogue indexes (papps:all / prods:all) in one shot. */
  if (method === "POST" && p === "/v1/admin/ops/catalog/rebuild") {
    const r = await rebuildCatalogueIndex(env);
    if (r.error) return jres({ ok: false, error: r.error }, r.error === "list_quota" ? 503 : 500);
    await log("catalog.rebuilt", { partners: r.partners, products: r.products });
    return jres(r);
  }

  /* Product review moderation (approve/reject before reviews appear publicly). */
  if (method === "GET" && p === "/v1/admin/ops/reviews") return adminReviews(env, url);
  const rv = /^\/v1\/admin\/ops\/reviews\/(RV-[A-F0-9]{10})\/decision$/.exec(p);
  if (rv && method === "POST") {
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const r = await decideReview(env, req, rv[1], by);
    if (r.error) return jres({ ok: false, error: r.error }, r.status || 400);
    await log("review." + (r.review.status === "approved" ? "approved" : "rejected"), { id: rv[1], productId: r.review.productId, orderId: r.review.orderId, stars: r.review.stars, note: r.review.rejectReason || "" });
    return jres({ ok: true, review: r.review });
  }

  if (method === "GET" && p === "/v1/admin/ops/fees") return jres({ ok: true, fees: await getFees(env) });
  if (method === "PUT" && p === "/v1/admin/ops/fees") {
    const parsed = await readJsonLimited(req, 32 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const n = normalizeFees(parsed.data.fees || parsed.data);
    if (n.error) return jres({ ok: false, error: n.error }, 400);
    const fees = n.fees;
    fees.updatedAt = Date.now();
    fees.updatedBy = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    await kvPutJson(env, "fees:v1", fees);
    await log("fees.updated", { rider: fees.rider, merchant: { payoutFeeBdt: fees.merchant.payoutFeeBdt, minPayoutBdt: fees.merchant.minPayoutBdt, categories: fees.merchant.categories } });
    return jres({ ok: true, fees });
  }

  if (method === "GET" && p === "/v1/admin/ops/profile-requests") {
    const status = url.searchParams.get("status") || "pending";
    const { apps } = await listApplicationsState(env);
    const partners = await adminPartnerProfileRequests(apps, status);
    const customers = await adminCustomerProfileRequests(env, status);
    const requests = customers.concat(partners).sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0));
    return jres({ ok: true, requests, total: requests.length });
  }
  if (method === "POST" && p === "/v1/admin/ops/profile-requests/customer/decision") {
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const res = await decideCustomerProfile(env, req, by);
    let body = null;
    try { body = await res.clone().json(); } catch (e) {}
    if (body && body.ok) await log("customer_profile." + (body.request && body.request.status === "approved" ? "approved" : "rejected"), { id: body.request && body.request.id });
    return res;
  }
  if (method === "GET" && p === "/v1/admin/ops/partners") {
    const type = url.searchParams.get("type") || "";
    const status = url.searchParams.get("status") || "";
    const { apps, limited } = await listApplicationsState(env);
    const origin = new URL(req.url).origin;
    const list = apps.filter(a => (!type || a.type === type) && (!status || a.status === status)).map(a => {
      const v = publicApplication(a);
      return Object.assign(v, { faceCheck: "manual_review", history: a.history || [], ageMs: Date.now() - (a.submittedAt || 0) });
    });
    return jres({ ok: true, applications: list, total: list.length, listLimited: limited });
  }

  const one = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})$/.exec(p);
  if (one && method === "GET") {
    const app = await kvGetJson(env, "papp:" + one[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    const detail = await buildPartnerDetail(env, app, new URL(req.url).origin);
    return jres(Object.assign({ ok: true }, detail));
  }
  /* Restore a permanently deleted partner from the deletion snapshot. */
  const rest = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/restore$/.exec(p);
  if (rest && method === "POST") {
    let body = {};
    try { const parsedR = await readJsonLimited(req, 2048); if (!parsedR.error && parsedR.data) body = parsedR.data; } catch (e) {}
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const r = await restorePartner(env, rest[1], { by, reason: body.reason, log });
    if (!r.ok) return jres({ ok: false, error: r.error }, r.status || 400);
    return jres(r.body);
  }

  /* Admin direct edit of partner profile fields (name, phone, email, shop/rider details). */
  const pedit = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/edit$/.exec(p);
  if (pedit && method === "POST") {
    const app = await kvGetJson(env, "papp:" + pedit[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    const parsed = await readJsonLimited(req, 32 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const patch = parsed.data && parsed.data.data && typeof parsed.data.data === "object" ? parsed.data.data : null;
    if (!patch) return jres({ ok: false, error: "data_required" }, 400);
    const note = cleanStr(parsed.data.note, 200);
    const before = app.data || {};
    const merged = Object.assign({}, before);
    const allowed = app.type === "rider"
      ? ["fullName", "phone", "email", "nidNumber", "licenceNumber", "vehicleType", "vehicleModel", "vehicleReg", "notes", "presentAddress", "permanentAddress", "account"]
      : ["shopName", "ownerName", "phone", "email", "category", "nidNumber", "tradeLicenceNo", "notes", "presentAddress", "permanentAddress", "account"];
    for (const k of allowed) if (patch[k] !== undefined) {
      if (k === "presentAddress" || k === "permanentAddress") merged[k] = Object.assign({}, merged[k] || {}, patch[k] || {});
      else if (k === "account") merged[k] = Object.assign({}, merged[k] || {}, patch[k] || {});
      else merged[k] = patch[k];
    }
    const next = normalizeApplicationData(app.type, merged);
    if (!next.phone) return jres({ ok: false, error: "invalid_phone" }, 400);
    if (patch.email !== undefined && String(patch.email || "").trim() && !next.email) return jres({ ok: false, error: "invalid_email" }, 400);
    if (app.type === "rider") {
      if (next.fullName.length < 2) return jres({ ok: false, error: "invalid_name" }, 400);
      if (!VEHICLE_TYPES.includes(next.vehicleType)) return jres({ ok: false, error: "invalid_vehicle" }, 400);
      if (next.licenceNumber.length < 5) return jres({ ok: false, error: "invalid_licence" }, 400);
    } else {
      if (next.shopName.length < 2 || next.ownerName.length < 2) return jres({ ok: false, error: "invalid_name" }, 400);
      const fees0 = await getFees(env);
      if (!fees0.merchant.categories.some(c => c.id === next.category)) return jres({ ok: false, error: "invalid_category" }, 400);
    }
    const oldPhone = String(before.phone || "");
    const oldEmail = String(before.email || "").toLowerCase();
    if ((next.phone !== oldPhone || (next.email || "") !== oldEmail) && note.length < 2) {
      return jres({ ok: false, error: "note_required" }, 400);
    }
    if (next.phone !== oldPhone) {
      const existingId = await env.KV.get("pidx:phone:" + app.type + ":" + next.phone);
      if (existingId && existingId !== app.id) return jres({ ok: false, error: "phone_in_use" }, 409);
    }
    if (next.email && next.email !== oldEmail) {
      const existingId = await env.KV.get("pidx:email:" + app.type + ":" + next.email);
      if (existingId && existingId !== app.id) return jres({ ok: false, error: "email_in_use" }, 409);
    }
    if (oldPhone && oldPhone !== next.phone) { try { await env.KV.delete("pidx:phone:" + app.type + ":" + oldPhone); } catch (e) {} }
    if (oldEmail && oldEmail !== next.email) { try { await env.KV.delete("pidx:email:" + app.type + ":" + oldEmail); } catch (e) {} }
    const now = Date.now();
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    app.data = next;
    app.updatedAt = now;
    app.history = (app.history || []).concat([{ at: now, action: "admin_edited", by, note: note || "profile details updated" }]).slice(-40);
    await kvPutJson(env, "papp:" + app.id, app);
    await ensurePartnerIndexes(env, app);
    if (app.type === "merchant") {
      try {
        for (const pr of await merchantProducts(env, app.id)) {
          if (pr.shopName !== next.shopName) { pr.shopName = next.shopName; await kvPutJson(env, "prod:" + pr.id, pr); }
        }
      } catch (e) {}
    }
    await log("partner.edited", { id: app.id, type: app.type, fields: Object.keys(patch).filter((k) => allowed.includes(k)), note });
    return jres({ ok: true, application: publicApplication(app) });
  }

  /* Per-partner commission override (rider or merchant). Empty values fall back to the global fee schedule. */
  const pcomm = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/commission$/.exec(p);
  if (pcomm && method === "POST") {
    const app = await kvGetJson(env, "papp:" + pcomm[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    const parsed = await readJsonLimited(req, 4 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const pctVal = (v) => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= 40 ? Math.round(n * 100) / 100 : NaN;
    };
    const riderPct = pctVal(parsed.data.riderPct);
    const merchantPct = pctVal(parsed.data.merchantPct);
    if (Number.isNaN(riderPct) || Number.isNaN(merchantPct)) return jres({ ok: false, error: "invalid_commission" }, 400);
    if (cleanStr(parsed.data.confirm, 40).toUpperCase() !== "CONFIRM" && parsed.data.confirm !== true) return jres({ ok: false, error: "confirm_required" }, 400);
    const now = Date.now();
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const rec = { riderPct, merchantPct, note: cleanStr(parsed.data.note, 200), updatedAt: now, updatedBy: by };
    if (riderPct === null && merchantPct === null) await env.KV.delete("poverride:" + app.id);
    else await kvPutJson(env, "poverride:" + app.id, rec);
    app.history = (app.history || []).concat([{ at: now, action: "commission_override_updated", by, note: "rider " + (riderPct === null ? "default" : riderPct + "%") + ", merchant " + (merchantPct === null ? "default" : merchantPct + "%") + (rec.note ? " — " + rec.note : "") }]).slice(-40);
    app.updatedAt = now;
    await kvPutJson(env, "papp:" + app.id, app);
    await log("partner.commission_updated", { id: app.id, type: app.type, riderPct, merchantPct, note: rec.note });
    return jres({ ok: true, override: Object.assign({ partnerId: app.id }, rec) });
  }

  /* Verification decision (documents / face). Approving all also approves a clean application. */
  const pver = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/verify$/.exec(p);
  if (pver && method === "POST") {
    const app = await kvGetJson(env, "papp:" + pver[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    const parsed = await readJsonLimited(req, 4 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const decision = String(parsed.data.decision || "");
    if (!["approve", "reject"].includes(decision)) return jres({ ok: false, error: "invalid_decision" }, 400);
    const note = cleanStr(parsed.data.note, 240);
    if (decision === "reject" && note.length < 2) return jres({ ok: false, error: "note_required" }, 400);
    const now = Date.now();
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const ver = Object.assign({}, app.verification || {});
    ver.face = { status: decision === "approve" ? "approved" : "rejected", note, at: now, by };
    ver.documents = { status: decision === "approve" ? "approved" : "rejected", note, at: now, by };
    app.verification = ver;
    app.faceCheck = decision === "approve" ? "manual_approved" : "manual_rejected";
    let approvedApp = false;
    if (decision === "approve" && app.status !== "approved" && !(app.issues || []).length) {
      app.status = "approved"; app.approvedAt = now; app.rejectedAt = 0; app.reviewedBy = by; app.reviewNote = note || "verified by admin";
      approvedApp = true;
    }
    app.updatedAt = now;
    app.history = (app.history || []).concat([{ at: now, action: decision === "approve" ? "verification_approved" : "verification_rejected", by, note }]).slice(-40);
    await kvPutJson(env, "papp:" + app.id, app);
    await ensurePartnerIndexes(env, app);
    await log(decision === "approve" ? "partner.verified" : "partner.verification_rejected", { id: app.id, type: app.type, note, approvedApp });
    return jres({ ok: true, application: publicApplication(app), approvedApp });
  }

  /* Admin store availability for a merchant (open / paused / busy / closed + prep time, note, hours). */
  const pstore = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/store$/.exec(p);
  if (pstore && method === "POST") {
    const app = await kvGetJson(env, "papp:" + pstore[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    if (app.type !== "merchant") return jres({ ok: false, error: "not_a_merchant" }, 400);
    const parsed = await readJsonLimited(req, 4 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const body = parsed.data || {};
    const action = body.action === "update" ? "update" : ["open", "pause", "busy", "tomorrow", "closed"].includes(String(body.action)) ? String(body.action) : "update";
    const res = await applyStoreAction(env, app.id, Object.assign({}, body, { action }));
    if (res.error) return jres({ ok: false, error: res.error }, 400);
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    await log("partner.store_updated", { id: app.id, action, status: res.state.status, prepMinutes: res.state.prepMinutes });
    return jres({ ok: true, store: res.state });
  }

  /* Force a rider offline and release their active order/booking back to dispatch. */
  const pun = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/unassign$/.exec(p);
  if (pun && method === "POST") {
    const app = await kvGetJson(env, "papp:" + pun[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    if (app.type !== "rider") return jres({ ok: false, error: "not_a_rider" }, 400);
    const parsed = await readJsonLimited(req, 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    if (cleanStr(parsed.data.confirm, 80).toUpperCase() !== app.id.toUpperCase()) return jres({ ok: false, error: "confirm_required", expected: app.id }, 400);
    const now = Date.now();
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const active = await activeRecordFor(env, app.id);
    if (active) {
      const rec = active.record;
      if (active.isOrder) {
        if (!["accepted", "arrived"].includes(rec.status)) return jres({ ok: false, error: "invalid_status", status: rec.status }, 409);
        rec.status = "searching"; rec.riderId = ""; rec.rider = null; rec.acceptedAt = 0; rec.arrivedAt = 0; rec.updatedAt = now; rec.expiresAt = now + 120000;
        rec.history = (rec.history || []).concat([{ at: now, action: "unassigned_by_admin", by, note: "released back to dispatch" }]).slice(-40);
        await kvPutJson(env, "order:" + rec.id, rec);
        await kvIndexAdd(env, "open:orders", rec.id);
      } else {
        if (!["accepted", "arrived"].includes(rec.status)) return jres({ ok: false, error: "invalid_status", status: rec.status }, 409);
        rec.status = "searching"; rec.riderId = ""; rec.rider = null; rec.acceptedAt = 0; rec.arrivedAt = 0; rec.updatedAt = now; rec.expiresAt = now + 120000;
        rec.history = (rec.history || []).concat([{ at: now, action: "unassigned_by_admin", by, note: "released back to dispatch" }]).slice(-40);
        await kvPutJson(env, "book:" + rec.id, rec);
        await kvIndexAdd(env, "open:books", rec.id);
      }
    }
    await clearActive(env, app.id, active ? active.record.id : "");
    await kvPutJson(env, "rider:state:" + app.id, { online: false, at: now });
    await kvIndexRemove(env, "online:riders", app.id);
    const releasedId = active ? active.record.id : "";
    await log("partner.unassigned", { id: app.id, releasedId });
    return jres({ ok: true, releasedId, online: false });
  }

  const acct = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/account$/.exec(p);
  if (acct && method === "POST") {
    const parsed = await readJsonLimited(req, 16 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const r = await partnerAccountAction(env, acct[1], { action: parsed.data.action, reason: parsed.data.reason, confirm: parsed.data.confirm, by, log });
    if (!r.ok) return jres({ ok: false, error: r.error, expected: r.expected }, r.status || 400);
    return jres(r.body);
  }
  const dec = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/decision$/.exec(p);
  if (dec && method === "POST") {
    const app = await kvGetJson(env, "papp:" + dec[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    const parsed = await readJsonLimited(req, 16 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const decision = String(parsed.data.decision || "");
    const note = cleanStr(parsed.data.note, 300);
    if (!["approve", "reject", "needs_info"].includes(decision)) return jres({ ok: false, error: "invalid_decision" }, 400);
    if ((decision === "reject" || decision === "needs_info") && note.length < 2) return jres({ ok: false, error: "note_required" }, 400);
    const now = Date.now();
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    if (decision === "approve") {
      if (app.status === "approved") return jres({ ok: false, error: "already_approved" }, 409);
      if ((app.issues || []).length) return jres({ ok: false, error: "unresolved_issues" }, 409);
      app.status = "approved"; app.approvedAt = now; app.rejectedAt = 0; app.reviewedBy = by; app.reviewNote = note;
    } else if (decision === "reject") {
      app.status = "rejected"; app.rejectedAt = now; app.approvedAt = 0; app.reviewedBy = by; app.reviewNote = note;
    } else {
      app.status = "needs_info"; app.reviewedBy = by; app.reviewNote = note; app.issues = Array.isArray(app.issues) ? app.issues : [];
    }
    app.updatedAt = now;
    app.history = (app.history || []).concat([{ at: now, action: "admin_" + (decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "needs_info"), by, note }]).slice(-30);
    await kvPutJson(env, "papp:" + app.id, app);
    await ensurePartnerIndexes(env, app);
    await log("partner." + (decision === "needs_info" ? "needs_info" : decision === "reject" ? "rejected" : "approved"), { id: app.id, type: app.type, note });
    return jres({ ok: true, application: publicApplication(app) });
  }
  const pdec = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/profile-decision$/.exec(p);
  if (pdec && method === "POST") {
    const app = await kvGetJson(env, "papp:" + pdec[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    const pr = app.profileRequest;
    if (!pr || pr.status !== "pending") return jres({ ok: false, error: "no_profile_request" }, 409);
    const parsed = await readJsonLimited(req, 16 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const decision = String(parsed.data.decision || "");
    const note = cleanStr(parsed.data.note, 300);
    if (!["approve", "reject"].includes(decision)) return jres({ ok: false, error: "invalid_decision" }, 400);
    if (decision === "reject" && note.length < 2) return jres({ ok: false, error: "note_required" }, 400);
    const now = Date.now();
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    if (decision === "approve") {
      const changes = pr.changes || {};
      const oldEmail = String((app.data && app.data.email) || "").toLowerCase();
      const oldShopName = String((app.data && app.data.shopName) || "");
      const merged = Object.assign({}, app.data || {});
      for (const key of Object.keys(changes)) {
        if (key === "addressLine") merged.presentAddress = Object.assign({}, merged.presentAddress || {}, { line: changes[key] });
        else merged[key] = changes[key];
      }
      const norm = normalizeApplicationData(app.type, merged);
      if (norm.email && norm.email !== oldEmail) {
        if (oldEmail) { try { await env.KV.delete("pidx:email:" + app.type + ":" + oldEmail); } catch (e) {} }
      }
      app.data = norm;
      if (app.type === "merchant" && norm.shopName !== oldShopName) {
        /* keep the merchant's product snapshots in sync with the approved shop name */
        for (const pid of (await merchantProducts(env, app.id))) {
          if (pid.shopName !== norm.shopName) {
            pid.shopName = norm.shopName;
            await kvPutJson(env, "prod:" + pid.id, pid);
          }
        }
      }
      app.profileRequest = Object.assign({}, pr, { status: "approved", decidedAt: now, decidedBy: by, note });
    } else {
      app.profileRequest = Object.assign({}, pr, { status: "rejected", decidedAt: now, decidedBy: by, note });
    }
    app.updatedAt = now;
    app.history = (app.history || []).concat([{ at: now, action: decision === "approve" ? "profile_change_approved" : "profile_change_rejected", by, note }]).slice(-30);
    await kvPutJson(env, "papp:" + app.id, app);
    await ensurePartnerIndexes(env, app);
    await log("partner.profile_" + (decision === "approve" ? "approved" : "rejected"), { id: app.id, type: app.type, requestId: pr.id, note });
    return jres({ ok: true, application: publicApplication(app) });
  }
  const led = /^\/v1\/admin\/ops\/partners\/([RM]-[A-F0-9]{6})\/ledger$/.exec(p);
  if (led && (method === "GET" || method === "POST")) {
    const app = await kvGetJson(env, "papp:" + led[1]);
    if (!app) return jres({ ok: false, error: "not_found" }, 404);
    await ensurePartnerIndexes(env, app);
    if (method === "GET") {
      const ledger = await ledgerEntries(env, app.id);
      return jres({ ok: true, partnerId: app.id, balance: ledger.balance, entries: ledger.entries });
    }
    const parsed = await readJsonLimited(req, 16 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const by = (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
    const r = await addLedgerEntry(env, app.id, parsed.data, by);
    if (r.error) return jres({ ok: false, error: r.error }, 400);
    await log("partner.ledger_entry", { id: app.id, type: r.entry.type, amount: r.entry.amount, title: r.entry.title });
    const ledger = await ledgerEntries(env, app.id);
    return jres({ ok: true, entry: r.entry, balance: ledger.balance, entries: ledger.entries });
  }

  if (method === "GET" && p === "/v1/admin/ops/products") {
    const status = url.searchParams.get("status") || "";
    const q = cleanStr(url.searchParams.get("q"), 60).toLowerCase();
    const ids = await productIds(env);
    const origin = new URL(req.url).origin;
    const out = [];
    for (const id of ids) {
      const pr = await kvGetJson(env, "prod:" + id);
      if (!pr) continue;
      if (status && pr.status !== status) continue;
      if (q && !(((pr.name || "") + " " + (pr.nameBn || "") + " " + (pr.shopName || "") + " " + (pr.merchantId || "")).toLowerCase().includes(q))) continue;
      out.push(productView(pr, origin));
    }
    out.sort((a, b) => b.updatedAt - a.updatedAt);
    return jres({ ok: true, products: out, total: out.length, limit: 300 });
  }
  const pd = /^\/v1\/admin\/ops\/products\/(P-[A-F0-9]{8})\/decision$/.exec(p);
  if (pd && method === "POST") {
    const prod = await kvGetJson(env, "prod:" + pd[1]);
    if (!prod) return jres({ ok: false, error: "not_found" }, 404);
    const parsed = await readJsonLimited(req, 8 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const decision = String(parsed.data.decision || "");
    const note = cleanStr(parsed.data.note, 200);
    if (!["approve", "reject"].includes(decision)) return jres({ ok: false, error: "invalid_decision" }, 400);
    if (decision === "reject" && note.length < 2) return jres({ ok: false, error: "note_required" }, 400);
    prod.status = decision === "approve" ? "approved" : "rejected";
    prod.rejectReason = decision === "reject" ? note : "";
    prod.updatedAt = Date.now();
    await kvPutJson(env, "prod:" + prod.id, prod);
    await log("product." + (decision === "approve" ? "approved" : "rejected"), { id: prod.id, merchantId: prod.merchantId, name: prod.name, note });
    return jres({ ok: true, product: productView(prod, new URL(req.url).origin) });
  }
  const pdel = /^\/v1\/admin\/ops\/products\/(P-[A-F0-9]{8})\/delete$/.exec(p);
  if (pdel && method === "POST") {
    const prod = await kvGetJson(env, "prod:" + pdel[1]);
    if (!prod) return jres({ ok: false, error: "not_found" }, 404);
    const parsed = await readJsonLimited(req, 4 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
    const reason = cleanStr(parsed.data.reason, 200);
    if (reason.length < 2) return jres({ ok: false, error: "reason_required" }, 400);
    if (cleanStr(parsed.data.confirm, 80).toUpperCase() !== prod.id.toUpperCase()) return jres({ ok: false, error: "confirm_required", expected: prod.id }, 400);
    await env.KV.delete("prod:" + prod.id);
    await kvIndexRemove(env, "prods:all", prod.id);
    await log("product.deleted", { id: prod.id, merchantId: prod.merchantId, name: prod.name, reason });
    return jres({ ok: true, deleted: true, id: prod.id });
  }
  /* Coupons + payouts + manual order dispatch / cancellation / customer messages. */
  const merchantRes = await handleMerchantAdmin(env, req, p, method, url, ctx);
  if (merchantRes) return merchantRes;
  const couponRes = await handleCouponAdmin(env, req, p, method, ctx);
  if (couponRes) return couponRes;
  return null;
}
