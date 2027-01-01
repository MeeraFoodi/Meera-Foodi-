/* Meera Foodi — custom orders (KV-backed).
 *
 * A customer asks for anything that is not in the app catalog (a shop item, a
 * factory part, a home-made item, …). Each item carries a name/details, pieces
 * (qty), per-piece price the customer expects to pay and an optional photo.
 * The order is dispatched to online riders (never to a store): the rider buys
 * the items, can add an extra amount if the real shop price is higher, and
 * collects the whole bill in cash at the door.
 *
 * Custom orders live in the same `order:` namespace as catalog orders with an
 * id like `CO-XXXXXXXXXX` so the existing rider dispatch, active-trip, trips,
 * earnings, delivery PIN, notifications and rating flows work unchanged.
 *
 * Customer API:
 *   POST /v1/custom-orders                 create a custom order (status: searching)
 *   (read / list / cancel / rate reuse `/v1/orders*` with the CO- id)
 *
 * Rider API (approved riders only):
 *   POST /v1/rider/orders/<id>/extra       {extra} update the extra amount added
 *                                          because the actual price was higher;
 *                                          recomputes the customer's cash total
 */

import {
  customerOrderView, riderOrderView, isCustomOrderId, orderHistory
} from "./orders.mjs";
import {
  SEARCH_TTL_MS, jres, kvGetJson, kvPutJson, randomHex, randomOtp, clientIp, cleanStr,
  normalizeBdPhone, readJsonLimited, bumpDaily, normPoint, riderFees, riderAuth, kvIndexAdd
} from "./bookings.mjs";
import { districtContext } from "./delivery.mjs";
import { sanitizeNotifyKey, pushNotification } from "./engagement.mjs";
import { notifyOnlineRiders } from "./push.mjs";
import { getSettings, findCustomerBlock } from "./platform.mjs";

/** Fixed customer-facing charges (change these two numbers to edit the fee). */
export const CUSTOM_ORDER_SERVICE_CHARGE = 20;
export const CUSTOM_ORDER_DELIVERY_CHARGE = 60;

const MAX_ITEMS = 12;
const MAX_QTY = 99;
const MAX_UNIT_PRICE = 100000;
const MAX_ITEMS_TOTAL = 250000;
const MAX_EXTRA = 100000;
const MEDIA_ID_RE = /^[a-f0-9]{24}$/;

function customStore(drop, deliveryFee) {
  return {
    id: "custom", service: "custom",
    en: "Custom Order", bn: "কাস্টম অর্ডার", emoji: "🛍️",
    fee: deliveryFee, areaEn: "", areaBn: "",
    lat: drop.lat, lng: drop.lng
  };
}

async function buildCustomItems(env, rawItems, origin) {
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > MAX_ITEMS) {
    return { error: "invalid_items" };
  }
  const items = [];
  let subtotal = 0, itemCount = 0;
  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== "object") return { error: "invalid_items", index: i };
    const name = cleanStr(raw.name, 80);
    if (name.length < 2) return { error: "invalid_item_name", field: "items", index: i };
    const details = cleanStr(raw.details, 200);
    const qty = Number(raw.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { error: "invalid_qty", field: "items", index: i };
    const unitPrice = Number(raw.unitPrice);
    if (!Number.isInteger(unitPrice) || unitPrice < 1 || unitPrice > MAX_UNIT_PRICE) {
      return { error: "invalid_price", field: "items", index: i };
    }
    const lineTotal = unitPrice * qty;
    subtotal += lineTotal;
    itemCount += qty;
    const line = {
      productId: "custom", variantIndex: 0,
      nameEn: name, nameBn: name,
      variantEn: details, variantBn: details,
      emoji: "🛍️", unitPrice, qty, lineTotal
    };
    const imageId = cleanStr(raw.imageId, 24).toLowerCase();
    if (imageId) {
      if (!MEDIA_ID_RE.test(imageId)) return { error: "invalid_item_image", field: "items", index: i };
      const media = await env.KV.get("media:" + imageId);
      if (!media) return { error: "invalid_item_image", field: "items", index: i };
      line.imageId = imageId;
      line.imageUrl = origin + "/v1/media/" + imageId;
    }
    items.push(line);
  }
  if (subtotal < 1 || subtotal > MAX_ITEMS_TOTAL) return { error: "order_too_large" };
  return { items, subtotal, itemCount };
}

async function createCustomOrder(env, req) {
  const ip = clientIp(req);
  const day = new Date().toISOString().slice(0, 10);
  if (await bumpDaily(env, "cnt:ip:" + ip + ":" + day + ":corder", 20)) {
    return jres({ ok: false, error: "rate_limited" }, 429);
  }
  const parsed = await readJsonLimited(req, 24 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data;
  const origin = new URL(req.url).origin;
  const settings = await getSettings(env);
  if (settings.maintenance) return jres({ ok: false, error: "maintenance", message: settings.maintenanceMessage }, 503);
  if (!settings.features.customOrders) return jres({ ok: false, error: "service_disabled", service: "custom" }, 403);
  if (!settings.payments.cash) return jres({ ok: false, error: "cod_disabled" }, 403);
  if (body.payment && String(body.payment) !== "cash") return jres({ ok: false, error: "online_payment_unavailable" }, 403);

  const built = await buildCustomItems(env, body.items, origin);
  if (built.error) {
    return jres({ ok: false, error: built.error, field: built.field, ...(built.index !== undefined ? { index: built.index } : {}) }, 400);
  }
  const drop = normPoint(body.delivery || body.drop, "delivery");
  if (drop.error) return jres({ ok: false, error: drop.error, field: "delivery" }, 400);
  const c = body.customer && typeof body.customer === "object" ? body.customer : {};
  const name = cleanStr(c.name, 60);
  const phone = normalizeBdPhone(c.phone);
  if (name.length < 2) return jres({ ok: false, error: "invalid_customer_name", field: "name" }, 400);
  if (!phone) return jres({ ok: false, error: "invalid_phone", field: "phone" }, 400);
  const blk = await findCustomerBlock(env, { phone });
  if (blk) return jres({ ok: false, error: "account_suspended", accountStatus: blk.type || "suspended" }, 403);
  const note = cleanStr(body.note, 240);
  const notifyKey = sanitizeNotifyKey(body.notifyKey);

  const fees = await riderFees(env);
  const pct = Number(fees.deliveryCommissionPct) || 0;
  const customPricing = settings.pricing && settings.pricing.custom ? settings.pricing.custom : {};
  const serviceCharge = Number.isFinite(Number(customPricing.serviceCharge)) ? Number(customPricing.serviceCharge) : CUSTOM_ORDER_SERVICE_CHARGE;
  const baseDeliveryFee = Number.isFinite(Number(customPricing.deliveryFee)) ? Number(customPricing.deliveryFee) : CUSTOM_ORDER_DELIVERY_CHARGE;
  /* District drop surcharge from Delivery settings (pickup is not fixed for a
   * custom order, so only the drop add-on applies while district pricing is on). */
  const customDistrict = districtContext(settings.pricing, null, drop);
  const deliveryFee = baseDeliveryFee + (customDistrict.enabled ? customDistrict.dropExtra : 0);
  const commission = Math.round((deliveryFee * pct) / 100);
  const riderEarning = deliveryFee - commission;
  const total = built.subtotal + serviceCharge + deliveryFee;
  const now = Date.now();
  const id = "CO-" + randomHex(5).toUpperCase();
  // There is no fixed shop: riders buy the items nearby. Dispatch probes the
  // delivery area (pickup mirrors the drop point) so nearby riders see it first.
  const pickup = { name: "Custom Order", label: drop.label, lat: drop.lat, lng: drop.lng };
  const order = {
    id, kind: "order", service: "custom", status: "searching", payment: "cash",
    storeId: "custom",
    store: customStore(drop, deliveryFee),
    pickup, drop,
    items: built.items, itemCount: built.itemCount,
    subtotal: built.subtotal, serviceCharge, extraCharge: 0, deliveryFee, discount: 0, total,
    distanceM: 0, durationS: 0, km: 0,
    commissionPct: pct, commission, riderEarning,
    deliveryOtp: randomOtp(),
    customer: { name, phone },
    note,
    createdAt: now, updatedAt: now, expiresAt: now + SEARCH_TTL_MS,
    history: [{ at: now, action: "created", by: "customer", note: "custom:" + built.items.length + " items" }]
  };
  if (notifyKey) order.notifyKey = notifyKey;
  await kvPutJson(env, "order:" + order.id, order);
  await kvIndexAdd(env, "open:orders", order.id);
  await kvPutJson(env, "oidx:" + String(order.createdAt).padStart(14, "0") + "-" + order.id, {
    id: order.id, storeId: "custom", service: "custom", status: order.status, total: order.total, createdAt: order.createdAt
  }, { expirationTtl: 60 * 86400 });
  await pushNotification(env, order.notifyKey, {
    kind: "order", ref: order.id,
    title: "Custom order " + order.id + " placed",
    titleBn: "কাস্টম অর্ডার " + order.id + " নিশ্চিত হয়েছে",
    body: "Estimated cash total " + order.total + " BDT (items " + order.subtotal + " + service " + serviceCharge + " + delivery " + deliveryFee + "). Searching for a rider.",
    bodyBn: "আনুমানিক মোট " + order.total + " টাকা (পণ্য " + order.subtotal + " + সার্ভিস " + serviceCharge + " + ডেলিভারি " + deliveryFee + ")। রাইডার খোঁজা হচ্ছে।"
  });
  await notifyOnlineRiders(env, {
    kind: "order", ref: order.id, service: "custom",
    title: "New custom order",
    titleBn: "নতুন কাস্টম অর্ডার",
    body: "Buy the items and collect " + order.total + " BDT cash. Tap to view and accept.",
    bodyBn: "পণ্য কিনে " + order.total + " টাকা ক্যাশ নিন। দেখে গ্রহণ করতে ট্যাপ করুন।"
  }).catch(() => null);
  return jres({
    ok: true,
    order: customerOrderView(order, null),
    tracking: { pollMs: 3500, searchTtlSec: Math.round(SEARCH_TTL_MS / 1000) }
  });
}

async function riderSetExtra(env, req, id, app) {
  if (!isCustomOrderId(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  if (order.riderId !== app.id) return jres({ ok: false, error: "not_your_booking" }, 403);
  if (!["accepted", "arrived", "picked_up"].includes(order.status)) {
    return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
  }
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const extra = Number(parsed.data.extra);
  if (!Number.isInteger(extra) || extra < 0 || extra > MAX_EXTRA) {
    return jres({ ok: false, error: "invalid_extra" }, 400);
  }
  const nextTotal = Number(order.subtotal) + Number(order.serviceCharge || 0) + Number(order.deliveryFee) + extra;
  if (nextTotal > 400000) return jres({ ok: false, error: "order_too_large" }, 400);
  const previous = Number(order.extraCharge) || 0;
  const now = Date.now();
  order.extraCharge = extra;
  order.total = nextTotal;
  order.updatedAt = now;
  orderHistory(order, now, "extra_price", "rider", String(extra));
  await kvPutJson(env, "order:" + order.id, order);
  if (previous !== extra) {
    await pushNotification(env, order.notifyKey, {
      kind: "order", ref: order.id,
      title: "Extra charge added to " + order.id,
      titleBn: order.id + " অর্ডারে অতিরিক্ত চার্জ যোগ হয়েছে",
      body: "Rider added " + extra + " BDT because the shop price was different. New cash total: " + nextTotal + " BDT.",
      bodyBn: "দোকানে দাম বেশি হওয়ায় রাইডার " + extra + " টাকা অতিরিক্ত যোগ করেছেন। নতুন মোট: " + nextTotal + " টাকা।"
    });
  }
  return jres({ ok: true, booking: riderOrderView(order), extraCharge: extra, total: nextTotal });
}

export async function handleCustomOrderRoute(req, env, p, method, url) {
  if (!env || !env.KV) return jres({ ok: false, error: "server_not_configured" }, 503);
  if (method === "POST" && p === "/v1/custom-orders") return createCustomOrder(env, req);
  const m = /^\/v1\/rider\/orders\/([A-Za-z0-9-]{4,40})\/extra$/.exec(p);
  if (m && method === "POST") {
    const auth = await riderAuth(env, req);
    if (auth.error) return auth.error;
    return riderSetExtra(env, req, m[1].toUpperCase(), auth.app);
  }
  return null;
}
