/* Meera Foodi — platform control settings, account blocks and feature flags.
 *
 * Standalone module (no imports from other Worker modules) so every route
 * module can depend on it without creating an import cycle.
 *
 * KV keys:
 *   settings:v1        platform settings (features, payments, pricing, support)
 *   cblock:<key>       customer suspension / deletion record (key = identity or phone:<phone>)
 *   pdel:<partnerId>   tombstone for a permanently deleted partner account
 *   poverride:<id>     per-partner commission override set by an admin
 */

import { BD_DISTRICTS, defaultDeliveryPricing } from "./delivery.mjs";

export const SETTINGS_KEY = "settings:v1";

export const DEFAULT_PRICING = {
  ride: {
    bike: { base: 40, perKm: 14 },
    cng: { base: 70, perKm: 22 },
    car: { base: 120, perKm: 32 },
    bicycle: { base: 25, perKm: 8 }
  },
  parcel: { document: 70, food: 90, gift: 100, other: 85 },
  parcelPerKm: 14,
  custom: { serviceCharge: 20, deliveryFee: 60 },
  delivery: defaultDeliveryPricing()
};

export const DEFAULT_SETTINGS = {
  version: 1,
  maintenance: false,
  maintenanceMessage: "Meera Foodi is under maintenance. Please try again shortly.",
  notice: "",
  supportPhone: "",
  supportEmail: "",
  features: {
    food: true,
    grocery: true,
    shop: true,
    pharmacy: true,
    ride: true,
    parcel: true,
    customOrders: true,
    merchantApply: true,
    riderApply: true,
    customerSignup: true,
    support: true,
    payouts: true
  },
  payments: {
    cash: true,
    online: false,
    methods: { bkash: false, nagad: false, sslcommerz: false, card: false },
    provider: "sslcommerz",
    mode: "sandbox",
    merchantId: "",
    storeId: "",
    publicKey: "",
    apiUrl: "",
    secretKey: "",
    minOrder: 0,
    maxOrder: 200000,
    instructions: "Cash on delivery is available. Online payment is not connected yet.",
    refundPolicy: ""
  },
  pricing: JSON.parse(JSON.stringify(DEFAULT_PRICING)),
  updatedAt: 0,
  updatedBy: ""
};

const FEATURE_KEYS = Object.keys(DEFAULT_SETTINGS.features);
const PAY_METHODS = ["bkash", "nagad", "sslcommerz", "card"];
const PROVIDERS = ["bkash", "nagad", "sslcommerz", "manual"];

function str(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function bool(v, fallback) { return typeof v === "boolean" ? v : fallback; }
function num(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return Math.round(n * 100) / 100;
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

/* Food, parcel and district-wise delivery pricing (`pricing.delivery`).
 * Missing fields fall back to previously saved values, then to defaults; every
 * one of the 64 districts keeps a bounded pickup / drop / per-km row. */
function normalizeDeliveryPricing(src, prev) {
  const def = defaultDeliveryPricing();
  const a = src && typeof src === "object" ? src : {};
  const b = prev && typeof prev === "object" ? prev : {};
  const af = a.food && typeof a.food === "object" ? a.food : {};
  const bf = b.food && typeof b.food === "object" ? b.food : {};
  const df = def.food;
  const pickFood = (k, min, max) => af[k] !== undefined
    ? num(af[k], min, max, df[k])
    : (bf[k] !== undefined ? num(bf[k], min, max, df[k]) : df[k]);
  const food = {
    mode: af.mode === "distance" || af.mode === "flat"
      ? af.mode
      : (bf.mode === "distance" ? "distance" : "flat"),
    base: pickFood("base", 0, 5000),
    perKm: pickFood("perKm", 0, 500),
    minFee: pickFood("minFee", 0, 5000),
    maxFee: pickFood("maxFee", 0, 5000),
    freeOver: pickFood("freeOver", 0, 1000000)
  };
  const ap = a.parcel && typeof a.parcel === "object" ? a.parcel : {};
  const bp = b.parcel && typeof b.parcel === "object" ? b.parcel : {};
  const pickParcel = (k) => ap[k] !== undefined
    ? num(ap[k], 0, 5000, 0)
    : (bp[k] !== undefined ? num(bp[k], 0, 5000, 0) : 0);
  const parcel = { minFee: pickParcel("minFee"), maxFee: pickParcel("maxFee") };
  const districtPricing = a.districtPricing !== undefined ? a.districtPricing === true : b.districtPricing === true;
  const interDistrictFee = a.interDistrictFee !== undefined
    ? num(a.interDistrictFee, 0, 5000, 20)
    : (b.interDistrictFee !== undefined ? num(b.interDistrictFee, 0, 5000, 20) : 20);
  const ad = a.districts && typeof a.districts === "object" ? a.districts : {};
  const bd = b.districts && typeof b.districts === "object" ? b.districts : {};
  const districts = {};
  for (const d of BD_DISTRICTS) {
    const ar = ad[d.id] && typeof ad[d.id] === "object" ? ad[d.id] : null;
    const br = bd[d.id] && typeof bd[d.id] === "object" ? bd[d.id] : null;
    const dr = (def.districts && def.districts[d.id]) || { pickup: 0, drop: 0, perKm: 0 };
    const pickRow = (k, max) => (ar && ar[k] !== undefined)
      ? num(ar[k], 0, max, dr[k])
      : ((br && br[k] !== undefined) ? num(br[k], 0, max, dr[k]) : dr[k]);
    districts[d.id] = { pickup: pickRow("pickup", 5000), drop: pickRow("drop", 5000), perKm: pickRow("perKm", 500) };
  }
  return { food, parcel, districtPricing, interDistrictFee, districts };
}

export function normalizeSettings(input, existing) {
  const base = clone(DEFAULT_SETTINGS);
  const prev = existing && typeof existing === "object" ? existing : {};
  const src = input && typeof input === "object" ? input : {};

  base.maintenance = bool(src.maintenance, bool(prev.maintenance, base.maintenance));
  base.maintenanceMessage = src.maintenanceMessage !== undefined ? str(src.maintenanceMessage, 200) || base.maintenanceMessage : (prev.maintenanceMessage || base.maintenanceMessage);
  base.notice = src.notice !== undefined ? str(src.notice, 240) : (prev.notice || "");
  base.supportPhone = src.supportPhone !== undefined ? str(src.supportPhone, 30) : (prev.supportPhone || "");
  base.supportEmail = src.supportEmail !== undefined ? str(src.supportEmail, 120) : (prev.supportEmail || "");

  const f = src.features && typeof src.features === "object" ? src.features : {};
  const prevF = prev.features && typeof prev.features === "object" ? prev.features : {};
  for (const k of FEATURE_KEYS) base.features[k] = bool(f[k], bool(prevF[k], true));

  const p = src.payments && typeof src.payments === "object" ? src.payments : {};
  const prevP = prev.payments && typeof prev.payments === "object" ? prev.payments : {};
  base.payments.cash = bool(p.cash, bool(prevP.cash, true));
  base.payments.online = bool(p.online, bool(prevP.online, false));
  const m = p.methods && typeof p.methods === "object" ? p.methods : {};
  const prevM = prevP.methods && typeof prevP.methods === "object" ? prevP.methods : {};
  for (const k of PAY_METHODS) base.payments.methods[k] = bool(m[k], bool(prevM[k], false));
  base.payments.provider = PROVIDERS.includes(String(p.provider)) ? String(p.provider) : (PROVIDERS.includes(String(prevP.provider)) ? String(prevP.provider) : "sslcommerz");
  base.payments.mode = p.mode === "live" ? "live" : (p.mode === "sandbox" ? "sandbox" : (prevP.mode === "live" ? "live" : "sandbox"));
  base.payments.merchantId = p.merchantId !== undefined ? str(p.merchantId, 120) : str(prevP.merchantId, 120);
  base.payments.storeId = p.storeId !== undefined ? str(p.storeId, 120) : str(prevP.storeId, 120);
  base.payments.publicKey = p.publicKey !== undefined ? str(p.publicKey, 200) : str(prevP.publicKey, 200);
  base.payments.apiUrl = p.apiUrl !== undefined ? str(p.apiUrl, 200) : str(prevP.apiUrl, 200);
  // A blank secret means "keep the saved one"; clearSecretKey explicitly removes it.
  const incomingSecret = p.secretKey !== undefined ? str(p.secretKey, 400) : "";
  if (p.clearSecretKey === true) base.payments.secretKey = "";
  else if (incomingSecret) base.payments.secretKey = incomingSecret;
  else base.payments.secretKey = str(prevP.secretKey, 400);
  if (p.minOrder !== undefined) base.payments.minOrder = num(p.minOrder, 0, 1000000, base.payments.minOrder);
  else base.payments.minOrder = num(prevP.minOrder, 0, 1000000, 0);
  if (p.maxOrder !== undefined) base.payments.maxOrder = num(p.maxOrder, 0, 10000000, base.payments.maxOrder);
  else base.payments.maxOrder = num(prevP.maxOrder, 0, 10000000, 200000);
  if (base.payments.maxOrder && base.payments.maxOrder < base.payments.minOrder) base.payments.maxOrder = base.payments.minOrder;
  base.payments.instructions = p.instructions !== undefined ? str(p.instructions, 400) : str(prevP.instructions, 400) || base.payments.instructions;
  base.payments.refundPolicy = p.refundPolicy !== undefined ? str(p.refundPolicy, 400) : str(prevP.refundPolicy, 400);

  const pr = src.pricing && typeof src.pricing === "object" ? src.pricing : {};
  const prevPr = prev.pricing && typeof prev.pricing === "object" ? prev.pricing : {};
  const rideIn = pr.ride && typeof pr.ride === "object" ? pr.ride : {};
  const prevRide = prevPr.ride && typeof prevPr.ride === "object" ? prevPr.ride : {};
  for (const svc of Object.keys(DEFAULT_PRICING.ride)) {
    const a = rideIn[svc] && typeof rideIn[svc] === "object" ? rideIn[svc] : {};
    const b = prevRide[svc] && typeof prevRide[svc] === "object" ? prevRide[svc] : {};
    base.pricing.ride[svc] = {
      base: a.base !== undefined ? num(a.base, 0, 5000, DEFAULT_PRICING.ride[svc].base) : num(b.base, 0, 5000, DEFAULT_PRICING.ride[svc].base),
      perKm: a.perKm !== undefined ? num(a.perKm, 0, 500, DEFAULT_PRICING.ride[svc].perKm) : num(b.perKm, 0, 500, DEFAULT_PRICING.ride[svc].perKm)
    };
  }
  const parcelIn = pr.parcel && typeof pr.parcel === "object" ? pr.parcel : {};
  const prevParcel = prevPr.parcel && typeof prevPr.parcel === "object" ? prevPr.parcel : {};
  for (const svc of Object.keys(DEFAULT_PRICING.parcel)) {
    base.pricing.parcel[svc] = parcelIn[svc] !== undefined
      ? num(parcelIn[svc], 0, 5000, DEFAULT_PRICING.parcel[svc])
      : num(prevParcel[svc], 0, 5000, DEFAULT_PRICING.parcel[svc]);
  }
  base.pricing.parcelPerKm = pr.parcelPerKm !== undefined
    ? num(pr.parcelPerKm, 0, 500, DEFAULT_PRICING.parcelPerKm)
    : num(prevPr.parcelPerKm, 0, 500, DEFAULT_PRICING.parcelPerKm);
  const customIn = pr.custom && typeof pr.custom === "object" ? pr.custom : {};
  const prevCustom = prevPr.custom && typeof prevPr.custom === "object" ? prevPr.custom : {};
  base.pricing.custom = {
    serviceCharge: customIn.serviceCharge !== undefined
      ? num(customIn.serviceCharge, 0, 5000, DEFAULT_PRICING.custom.serviceCharge)
      : num(prevCustom.serviceCharge, 0, 5000, DEFAULT_PRICING.custom.serviceCharge),
    deliveryFee: customIn.deliveryFee !== undefined
      ? num(customIn.deliveryFee, 0, 5000, DEFAULT_PRICING.custom.deliveryFee)
      : num(prevCustom.deliveryFee, 0, 5000, DEFAULT_PRICING.custom.deliveryFee)
  };
  base.pricing.delivery = normalizeDeliveryPricing(pr.delivery, prevPr.delivery);

  base.updatedAt = Number(prev.updatedAt) || 0;
  base.updatedBy = str(prev.updatedBy, 80);
  return base;
}

export async function getSettings(env) {
  let stored = null;
  try { const raw = await env.KV.get(SETTINGS_KEY); if (raw) stored = JSON.parse(raw); } catch (e) { stored = null; }
  const s = normalizeSettings(stored || {}, stored || {});
  if (stored) { s.updatedAt = Number(stored.updatedAt) || 0; s.updatedBy = str(stored.updatedBy, 80); }
  return s;
}

export async function saveSettings(env, input, by) {
  const existing = await getSettings(env);
  const next = normalizeSettings(input, existing);
  next.updatedAt = Date.now();
  next.updatedBy = str(by || "admin", 80);
  await env.KV.put(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

/** Public (app/web) view: never exposes gateway secrets. */
export function publicSettings(s) {
  const p = s.payments || {};
  return {
    maintenance: !!s.maintenance,
    maintenanceMessage: s.maintenanceMessage || "",
    notice: s.notice || "",
    support: { phone: s.supportPhone || "", email: s.supportEmail || "" },
    features: Object.assign({}, s.features),
    payments: {
      cash: !!p.cash,
      online: !!p.online,
      methods: Object.assign({}, p.methods),
      provider: p.provider,
      mode: p.mode,
      minOrder: p.minOrder,
      maxOrder: p.maxOrder,
      instructions: p.instructions || "",
      refundPolicy: p.refundPolicy || "",
      gatewayConfigured: !!p.secretKey
    },
    pricing: clone(s.pricing)
  };
}

/** Admin view: gateway secrets are masked; booleans report whether one is saved. */
export function adminSettingsView(s) {
  const out = clone(s);
  const p = out.payments || (out.payments = {});
  p.secretKey = "";
  p.secretKeySet = !!(s.payments && s.payments.secretKey);
  return out;
}

/* ----------------------------- account blocks ----------------------------- */
function blockKey(key) {
  const k = str(key, 140);
  if (!k || k.indexOf(":") < 0) return "";
  return "cblock:" + k;
}
export async function getCustomerBlock(env, key) {
  const k = blockKey(key);
  if (!k) return null;
  try {
    const raw = await env.KV.get(k);
    if (!raw) return null;
    const rec = JSON.parse(raw);
    return rec && typeof rec === "object" ? rec : null;
  } catch (e) { return null; }
}
/** Check whether a customer is suspended/deleted by identity, phone or both. */
export async function findCustomerBlock(env, opts) {
  const o = opts || {};
  const phone = str(o.phone, 30);
  const identity = str(o.identity, 140);
  const keys = [];
  if (identity) keys.push(identity);
  if (phone && identity !== "phone:" + phone) keys.push("phone:" + phone);
  for (const k of keys) {
    const rec = await getCustomerBlock(env, k);
    if (rec) return Object.assign({ key: k }, rec);
  }
  return null;
}
export async function putCustomerBlock(env, key, rec) {
  const k = blockKey(key);
  if (!k) return null;
  const out = Object.assign({ key: str(key, 140) }, rec || {});
  await env.KV.put(k, JSON.stringify(out));
  return out;
}
export async function removeCustomerBlock(env, key) {
  const k = blockKey(key);
  if (!k) return false;
  await env.KV.delete(k);
  return true;
}

/** Partner account state helpers (riders + merchants share the papp records). */
export function partnerAccountStatus(app) {
  return app && app.accountStatus === "suspended" ? "suspended" : "active";
}
export function partnerSuspended(app) {
  return partnerAccountStatus(app) === "suspended";
}
export function partnerBlockError() {
  return new Response(JSON.stringify({ ok: false, error: "account_suspended" }), {
    status: 403, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

/* --------------------------- partner overrides --------------------------- */
/** Per-partner commission override (KV `poverride:<partnerId>`). Empty/null pct means use the global fee schedule. */
export async function getPartnerOverride(env, partnerId) {
  const id = partnerId && /^[RM]-[A-F0-9]{6}$/.test(String(partnerId)) ? String(partnerId) : "";
  if (!id) return { partnerId: "", riderPct: null, merchantPct: null, note: "", updatedAt: 0, updatedBy: "" };
  let raw = null;
  try { raw = await env.KV.get("poverride:" + id); } catch (e) {}
  let o = null;
  try { o = raw ? JSON.parse(raw) : null; } catch (e) { o = null; }
  o = o && typeof o === "object" ? o : {};
  const pct = (v) => { const n = Number(v); return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 && n <= 40 ? Math.round(n * 100) / 100 : null; };
  return {
    partnerId: id,
    riderPct: pct(o.riderPct),
    merchantPct: pct(o.merchantPct),
    note: str(o.note, 200),
    updatedAt: Number(o.updatedAt) || 0,
    updatedBy: str(o.updatedBy, 80)
  };
}
/** Effective commission percentage for a specific partner (override wins when set). */
export async function effectivePartnerPct(env, partnerId, basePct, kind) {
  const base = Number.isFinite(Number(basePct)) ? Number(basePct) : 0;
  const o = await getPartnerOverride(env, partnerId);
  const ov = kind === "merchant" ? o.merchantPct : o.riderPct;
  return ov === null ? base : ov;
}
