/* Meera Foodi — admin-managed coupon codes (KV-backed, cash-only checkout).
 *
 * Storage: KV `coupons:v1` = JSON array of coupon records. When the key is
 * absent the built-in defaults below apply, so existing checkouts keep working
 * until an admin saves coupons from the console.
 *
 * Public:
 *   GET  /v1/coupons                      active, non-expired coupons for apps/website
 * Admin (super_admin enforced by admin.mjs, passed in as ctx):
 *   GET  /v1/admin/ops/coupons            all coupons (active + inactive)
 *   POST /v1/admin/ops/coupons            create or update one coupon (upsert by code)
 *   DELETE /v1/admin/ops/coupons/<CODE>   remove a coupon
 *
 * Discounts are always computed on the server in `couponDiscount`; client
 * values are never trusted.
 */

import { jres, kvGetJson, kvPutJson, cleanStr, readJsonLimited } from "./bookings.mjs";

const COUPONS_KEY = "coupons:v1";
const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,15}$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const KINDS = ["percent", "flat", "delivery"];

export const DEFAULT_COUPONS = [
  {
    code: "MEERA20", kind: "percent", value: 20, cap: 120, min: 300,
    c1: "#C8440B", c2: "#F4A300", emoji: "🎉",
    titleEn: "20% off your order", titleBn: "২০% ছাড় সব অর্ডারে",
    descEn: "Get 20% off up to ৳120 on food, grocery and shopping orders over ৳300.",
    descBn: "৳৩০০+ খাবার, গ্রোসারি ও শপিং অর্ডারে ২০% ছাড়, সর্বোচ্চ ৳১২০।",
    active: true, expiresAt: 0, createdAt: 0, updatedAt: 0
  },
  {
    code: "FREEDEL", kind: "delivery", value: 0, cap: 0, min: 499,
    c1: "#15803D", c2: "#1E8A68", emoji: "🛵",
    titleEn: "Free delivery", titleBn: "ফ্রি ডেলিভারি",
    descEn: "Delivery fee is on us when your cart crosses ৳499.",
    descBn: "কার্ট ৳৪৯৯ ছাড়ালে ডেলিভারি চার্জ আমাদের পক্ষ থেকে ফ্রি।",
    active: true, expiresAt: 0, createdAt: 0, updatedAt: 0
  },
  {
    code: "FLAT50", kind: "flat", value: 50, cap: 0, min: 400,
    c1: "#6D28D9", c2: "#A78BFA", emoji: "💸",
    titleEn: "Flat ৳50 off", titleBn: "সরাসরি ৳৫০ ছাড়",
    descEn: "Flat ৳50 discount on orders of ৳400 or more.",
    descBn: "৳৪০০ বা তার বেশি অর্ডারে সরাসরি ৳৫০ ছাড়।",
    active: true, expiresAt: 0, createdAt: 0, updatedAt: 0
  }
];

function cloneDefaults() {
  return DEFAULT_COUPONS.map((c) => ({ ...c }));
}

function cleanRecord(raw) {
  const c = raw && typeof raw === "object" ? raw : {};
  const code = String(c.code || "").trim().toUpperCase();
  return {
    code,
    kind: KINDS.includes(c.kind) ? c.kind : "flat",
    value: Number(c.value) || 0,
    cap: Number(c.cap) || 0,
    min: Number(c.min) || 0,
    c1: HEX_RE.test(String(c.c1 || "")) ? String(c.c1) : "#C8440B",
    c2: HEX_RE.test(String(c.c2 || "")) ? String(c.c2) : "#F4A300",
    emoji: cleanStr(c.emoji, 8) || "🎟️",
    titleEn: cleanStr(c.titleEn, 80) || code,
    titleBn: cleanStr(c.titleBn, 80) || cleanStr(c.titleEn, 80) || code,
    descEn: cleanStr(c.descEn, 200),
    descBn: cleanStr(c.descBn, 200),
    active: c.active === true,
    expiresAt: Number.isFinite(Number(c.expiresAt)) && Number(c.expiresAt) > 0 ? Math.floor(Number(c.expiresAt)) : 0,
    createdAt: Number(c.createdAt) || 0,
    updatedAt: Number(c.updatedAt) || 0
  };
}

/** Returns every stored coupon, or the defaults when nothing has been saved yet. */
export async function getCoupons(env) {
  const raw = await env.KV.get(COUPONS_KEY);
  if (raw === null || raw === undefined || raw === "") return cloneDefaults();
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return cloneDefaults();
    return parsed.map(cleanRecord).filter((c) => CODE_RE.test(c.code));
  } catch (e) {
    return cloneDefaults();
  }
}

/** Public view of one coupon (matches the customer app `MfOffer` JSON shape). */
export function publicCoupon(c) {
  return {
    code: c.code, kind: c.kind, value: c.value, cap: c.cap, min: c.min,
    c1: c.c1, c2: c.c2, emoji: c.emoji,
    titleEn: c.titleEn, titleBn: c.titleBn, descEn: c.descEn, descBn: c.descBn
  };
}

export function activeCoupons(list, now = Date.now()) {
  return (list || []).filter((c) => c.active && (!c.expiresAt || c.expiresAt > now));
}

/** Validates and normalises an admin coupon payload. */
export function normalizeCoupon(raw, existing) {
  const c = raw && typeof raw === "object" ? raw : {};
  const code = String(c.code || "").trim().toUpperCase();
  if (!CODE_RE.test(code)) return { error: "invalid_code" };
  const kind = String(c.kind || "");
  if (!KINDS.includes(kind)) return { error: "invalid_kind" };
  const value = Number(c.value);
  const cap = c.cap === undefined || c.cap === null || c.cap === "" ? 0 : Number(c.cap);
  const min = c.min === undefined || c.min === null || c.min === "" ? 0 : Number(c.min);
  if (!Number.isInteger(value) || value < 0 || value > 100000) return { error: "invalid_value" };
  if (kind === "percent" && (value < 1 || value > 90)) return { error: "invalid_value" };
  if (kind === "flat" && (value < 1 || value > 100000)) return { error: "invalid_value" };
  if (kind === "delivery" && value !== 0) return { error: "invalid_value" };
  if (!Number.isInteger(cap) || cap < 0 || cap > 100000) return { error: "invalid_cap" };
  if (!Number.isInteger(min) || min < 0 || min > 100000) return { error: "invalid_min" };
  const expiresAt = c.expiresAt === undefined || c.expiresAt === null || c.expiresAt === "" || c.expiresAt === 0 ? 0 : Number(c.expiresAt);
  if (!Number.isInteger(expiresAt) || expiresAt < 0 || expiresAt > Date.now() + 5 * 365 * 86400000) return { error: "invalid_expiry" };
  const titleEn = cleanStr(c.titleEn, 80);
  const titleBn = cleanStr(c.titleBn, 80);
  if (titleEn.length < 2) return { error: "title_required" };
  if (titleBn.length < 2) return { error: "title_required" };
  const c1 = String(c.c1 || "");
  const c2 = String(c.c2 || "");
  if (!HEX_RE.test(c1) || !HEX_RE.test(c2)) return { error: "invalid_colour" };
  const now = Date.now();
  const coupon = {
    code, kind, value, cap, min,
    c1: c1.toUpperCase(), c2: c2.toUpperCase(),
    emoji: cleanStr(c.emoji, 8) || "🎟️",
    titleEn, titleBn,
    descEn: cleanStr(c.descEn, 200), descBn: cleanStr(c.descBn, 200),
    active: c.active !== false,
    expiresAt,
    createdAt: existing ? (existing.createdAt || now) : now,
    updatedAt: now
  };
  return { coupon };
}

/**
 * Server-side coupon validation + discount computation.
 * `kind`: percent (value %, capped by cap if > 0), flat (value ৳), delivery (deliveryFee).
 */
export async function couponDiscount(env, rawCode, subtotal, deliveryFee) {
  const code = cleanStr(rawCode, 24).toUpperCase();
  if (!code) return { code: "", discount: 0 };
  const list = await getCoupons(env);
  const c = list.find((x) => x.code === code);
  if (!c) return { error: "invalid_coupon" };
  if (!c.active || (c.expiresAt && c.expiresAt <= Date.now())) return { error: "invalid_coupon" };
  if (subtotal < c.min) return { error: "coupon_min_order" };
  let discount = 0;
  if (c.kind === "percent") {
    discount = Math.round((subtotal * c.value) / 100);
    if (c.cap > 0 && discount > c.cap) discount = c.cap;
  } else if (c.kind === "flat") {
    discount = Math.min(c.value, subtotal);
  } else if (c.kind === "delivery") {
    discount = deliveryFee;
  }
  discount = Math.max(0, Math.min(Math.round(discount), subtotal + deliveryFee));
  return { code, discount };
}

/* ------------------------------- routing --------------------------------- */
export async function handleCouponPublic(env, p, method) {
  if (method === "GET" && p === "/v1/coupons") {
    const list = await getCoupons(env);
    const active = activeCoupons(list);
    return jres({ ok: true, coupons: active.map(publicCoupon), total: active.length });
  }
  return null;
}

export async function handleCouponAdmin(env, req, p, method, ctx) {
  const log = async (action, detail) => {
    try { if (ctx && typeof ctx.log === "function") await ctx.log(action, detail); } catch (e) {}
  };
  if (method === "GET" && p === "/v1/admin/ops/coupons") {
    const coupons = await getCoupons(env);
    coupons.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || a.code.localeCompare(b.code));
    return jres({ ok: true, coupons, serverTime: Date.now() });
  }
  if (method === "POST" && p === "/v1/admin/ops/coupons") {
    const parsed = await readJsonLimited(req, 8 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error === "payload_too_large" ? "payload_too_large" : "bad_request" }, 400);
    const list = await getCoupons(env);
    const code = String(parsed.data.code || "").trim().toUpperCase();
    const existing = list.find((c) => c.code === code) || null;
    const n = normalizeCoupon(parsed.data, existing);
    if (n.error) return jres({ ok: false, error: n.error }, 400);
    const nextList = existing ? list.map((c) => (c.code === code ? n.coupon : c)) : list.concat([n.coupon]);
    await kvPutJson(env, COUPONS_KEY, nextList);
    await log("coupon.saved", { code, kind: n.coupon.kind, value: n.coupon.value, active: n.coupon.active });
    return jres({ ok: true, coupon: n.coupon, coupons: nextList });
  }
  const one = /^\/v1\/admin\/ops\/coupons\/([A-Z0-9_-]{3,16})$/.exec(p);
  if (one && method === "DELETE") {
    const code = one[1].toUpperCase();
    const list = await getCoupons(env);
    if (!list.some((c) => c.code === code)) return jres({ ok: false, error: "not_found" }, 404);
    const nextList = list.filter((c) => c.code !== code);
    await kvPutJson(env, COUPONS_KEY, nextList);
    await log("coupon.deleted", { code });
    return jres({ ok: true, coupons: nextList });
  }
  return null;
}
