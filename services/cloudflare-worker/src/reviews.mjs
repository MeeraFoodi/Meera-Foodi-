/* Meera Foodi — product reviews for delivered order items (KV-backed, admin moderated).
 *
 * Customer:
 *   POST /v1/orders/<id>/reviews      {productId, variant, stars, text}  one review per delivered item
 * Public:
 *   GET  /v1/reviews?productId=...    approved reviews + rating summary
 *   GET  /v1/reviews?storeId=...      approved reviews for a store (all its products)
 * Admin (super_admin session, wired in partners.mjs):
 *   GET  /v1/admin/ops/reviews?status=pending|approved|rejected
 *   POST /v1/admin/ops/reviews/<id>/decision  {decision, note}
 *
 * Design notes:
 *  - Only items from delivered orders can be reviewed, one review per order line
 *    (orderId + productId + variantIndex). The order id is the customer capability,
 *    the same model used by cancel/rate.
 *  - Reviews are stored as `pending` and only appear publicly after admin approval.
 *    Ratings shown in the catalogue are computed from approved reviews only.
 *  - Text is sanitised (control characters stripped) and must be 2–600 characters.
 */

import {
  jres, kvGetJson, kvPutJson, kvIndexAdd, kvIndexRead, kvListSafe,
  randomHex, clientIp, cleanStr, readJsonLimited, bumpDaily
} from "./bookings.mjs";

const ORDER_ID_RE = /^OD-[A-F0-9]{10}$/;
export const REVIEW_ID_RE = /^RV-[A-F0-9]{10}$/;
const MAX_TEXT = 600;
const MIN_TEXT = 2;

export function reviewItemKey(productId, variantIndex) {
  return String(productId || "") + ":" + Number(variantIndex || 0);
}

function maskName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Customer";
  if (parts.length === 1) return parts[0].slice(0, 20);
  return parts[0].slice(0, 20) + " " + parts[parts.length - 1].slice(0, 1).toUpperCase() + ".";
}

function publicReviewView(r) {
  return {
    id: r.id,
    productId: r.productId,
    variantIndex: r.variantIndex || 0,
    storeId: r.storeId,
    storeNameEn: r.storeNameEn || "",
    storeNameBn: r.storeNameBn || "",
    productNameEn: r.productNameEn || "",
    productNameBn: r.productNameBn || "",
    variantEn: r.variantEn || "",
    variantBn: r.variantBn || "",
    emoji: r.emoji || "🍽️",
    customerName: maskName(r.customerName),
    stars: r.stars,
    text: r.text,
    createdAt: r.createdAt
  };
}

function adminReviewView(r) {
  return Object.assign(publicReviewView(r), {
    customerName: r.customerName || "",
    orderId: r.orderId,
    service: r.service || "",
    status: r.status,
    rejectReason: r.rejectReason || "",
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    moderatedAt: r.moderatedAt || 0,
    moderatedBy: r.moderatedBy || ""
  });
}

function itemReviewSnapshot(r) {
  return {
    id: r.id,
    productId: r.productId,
    variantIndex: r.variantIndex || 0,
    stars: r.stars,
    text: r.text,
    createdAt: r.createdAt
  };
}

async function bumpAgg(env, key, stars, delta) {
  let agg = null;
  try { agg = await kvGetJson(env, key); } catch (e) { agg = null; }
  let sum = Math.max(0, Number(agg && agg.sum) || 0) + delta * stars;
  let count = Math.max(0, Number(agg && agg.count) || 0) + delta;
  if (count <= 0 || sum <= 0) {
    try { await env.KV.delete(key); } catch (e) {}
    return;
  }
  try { await kvPutJson(env, key, { sum, count, updatedAt: Date.now() }); } catch (e) {}
}

export async function ratingAgg(env, key) {
  const agg = await kvGetJson(env, key);
  const count = Math.max(0, Number(agg && agg.count) || 0);
  const sum = Math.max(0, Number(agg && agg.sum) || 0);
  return { count, average: count ? Math.round((sum / count) * 10) / 10 : 0 };
}

/** Submit one review for a delivered order line. Returns {error,status} or {review,order}. */
export async function submitOrderReview(env, req, orderId) {
  if (!ORDER_ID_RE.test(orderId)) return { error: "not_found", status: 404 };
  const order = await kvGetJson(env, "order:" + orderId);
  if (!order) return { error: "not_found", status: 404 };
  if (order.status !== "delivered") return { error: "not_completed", status: 409 };

  const ip = clientIp(req);
  const day = new Date().toISOString().slice(0, 10);
  if (await bumpDaily(env, "cnt:ip:" + ip + ":" + day + ":review", 60)) {
    return { error: "rate_limited", status: 429 };
  }
  const parsed = await readJsonLimited(req, 4 * 1024);
  if (parsed.error) return { error: parsed.error, status: parsed.error === "payload_too_large" ? 413 : 400 };
  const body = parsed.data || {};

  const productId = cleanStr(body.productId, 40);
  const rawVariant = body.variant === undefined || body.variant === null || body.variant === "" ? 0 : Number(body.variant);
  if (!productId || !Number.isInteger(rawVariant) || rawVariant < 0) return { error: "invalid_item", status: 400 };
  const stars = Number(body.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { error: "invalid_rating", status: 400 };
  const text = cleanStr(body.text, MAX_TEXT);
  if (text.length < MIN_TEXT) return { error: "invalid_review_text", status: 400 };

  const item = (order.items || []).find((it) => it.productId === productId && (Number(it.variantIndex) || 0) === rawVariant);
  if (!item) return { error: "invalid_item", status: 400 };
  const key = reviewItemKey(productId, rawVariant);
  if (order.itemReviews && order.itemReviews[key]) return { error: "already_reviewed", status: 409 };

  const now = Date.now();
  const id = "RV-" + randomHex(5).toUpperCase();
  const rec = {
    id,
    orderId,
    productId,
    variantIndex: rawVariant,
    storeId: order.storeId || (order.store && order.store.id) || "",
    service: (order.store && order.store.service) || order.service || "food",
    storeNameEn: (order.store && order.store.en) || "",
    storeNameBn: (order.store && order.store.bn) || "",
    productNameEn: item.nameEn || "",
    productNameBn: item.nameBn || "",
    variantEn: item.variantEn || "",
    variantBn: item.variantBn || "",
    emoji: item.emoji || "🍽️",
    customerName: (order.customer && order.customer.name) || "",
    stars,
    text,
    status: "pending",
    rejectReason: "",
    createdAt: now,
    updatedAt: now
  };
  await kvPutJson(env, "review:" + id, rec);
  await kvIndexAdd(env, "rev:all", id);
  await kvIndexAdd(env, "rprod:" + productId, id);
  if (rec.storeId) await kvIndexAdd(env, "rstore:" + rec.storeId, id);

  order.itemReviews = Object.assign({}, order.itemReviews || {}, { [key]: itemReviewSnapshot(rec) });
  order.updatedAt = now;
  await kvPutJson(env, "order:" + orderId, order);
  return { review: Object.assign(itemReviewSnapshot(rec), { status: "pending", productId }), order };
}

/** Public approved reviews for one product or one store, plus rating summary. */
async function publicReviews(env, url) {
  const productId = cleanStr(url.searchParams.get("productId"), 40);
  const storeId = cleanStr(url.searchParams.get("storeId"), 40);
  if (!productId && !storeId) return jres({ ok: false, error: "invalid_request" }, 400);
  const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10) || 20));
  const indexKey = productId ? "rprod:" + productId : "rstore:" + storeId;
  const ids = (await kvIndexRead(env, indexKey)) || [];
  const approved = [];
  const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const id of ids.slice(-300)) {
    const r = await kvGetJson(env, "review:" + id);
    if (!r || r.status !== "approved") continue;
    if (productId && r.productId !== productId) continue;
    if (storeId && r.storeId !== storeId) continue;
    approved.push(r);
    const s = Number(r.stars) || 0;
    if (s >= 1 && s <= 5) { breakdown[s] += 1; sum += s; }
  }
  approved.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const count = approved.length;
  return jres({
    ok: true,
    reviews: approved.slice(0, limit).map(publicReviewView),
    total: count,
    rating: { average: count ? Math.round((sum / count) * 10) / 10 : 0, count },
    breakdown
  });
}

/** Admin list of all reviews with status filter + counts. */
export async function adminReviews(env, url) {
  const status = cleanStr(url.searchParams.get("status"), 20);
  let ids = await kvIndexRead(env, "rev:all");
  if (ids === null) {
    const keys = await kvListSafe(env, "review:", 500);
    ids = keys ? keys.map((k) => k.slice(7)) : [];
  }
  const stats = { total: 0, pending: 0, approved: 0, rejected: 0 };
  const out = [];
  for (const id of ids.slice(-500)) {
    const r = await kvGetJson(env, "review:" + id);
    if (!r) continue;
    stats.total += 1;
    if (r.status in stats) stats[r.status] += 1;
    if (status && r.status !== status) continue;
    out.push(r);
  }
  out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return jres({ ok: true, reviews: out.slice(0, 200).map(adminReviewView), total: out.length, stats });
}

/** Approve or reject a review; keeps product/store rating aggregates in sync. */
export async function decideReview(env, req, id, by) {
  if (!REVIEW_ID_RE.test(id)) return { error: "not_found", status: 404 };
  const rec = await kvGetJson(env, "review:" + id);
  if (!rec) return { error: "not_found", status: 404 };
  const parsed = await readJsonLimited(req, 4 * 1024);
  if (parsed.error) return { error: parsed.error, status: 400 };
  const decision = String(parsed.data.decision || "");
  if (!["approve", "reject"].includes(decision)) return { error: "invalid_decision", status: 400 };
  const note = cleanStr(parsed.data.note, 200);
  if (decision === "reject" && note.length < 2) return { error: "note_required", status: 400 };
  const prev = rec.status;
  const next = decision === "approve" ? "approved" : "rejected";
  const now = Date.now();
  if (prev !== "approved" && next === "approved") {
    await bumpAgg(env, "rating:" + rec.productId, rec.stars, 1);
    if (rec.storeId) await bumpAgg(env, "srating:" + rec.storeId, rec.stars, 1);
  } else if (prev === "approved" && next !== "approved") {
    await bumpAgg(env, "rating:" + rec.productId, rec.stars, -1);
    if (rec.storeId) await bumpAgg(env, "srating:" + rec.storeId, rec.stars, -1);
  }
  rec.status = next;
  rec.rejectReason = next === "rejected" ? note : "";
  rec.moderatedAt = now;
  rec.moderatedBy = by || "admin";
  rec.updatedAt = now;
  await kvPutJson(env, "review:" + rec.id, rec);
  return { review: adminReviewView(rec) };
}

export async function handleReviewRoute(req, env, p, method, url) {
  if (!env || !env.KV) return jres({ ok: false, error: "server_not_configured" }, 503);
  if (method === "GET" && p === "/v1/reviews") return publicReviews(env, url);
  return null;
}
