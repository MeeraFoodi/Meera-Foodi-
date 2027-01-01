/* Meera Foodi — food / grocery / shop orders + rider delivery dispatch (KV-backed).
 *
 * Customer app (capability = order id, same model as ride / parcel bookings):
 *   POST /v1/orders                         place a cash-on-delivery order (status: searching)
 *   POST /v1/orders/multi                   place a multi-store checkout (one order per store)
 *   GET  /v1/orders/<id>                    live order view + rider location
 *   POST /v1/orders/list                    {ids:[...]} device order history lookup
 *   POST /v1/orders/<id>/cancel             cancel before the rider picks up the items
 *   POST /v1/orders/<id>/rate               rate a delivered order (1..5 stars)
 *
 * Meera Foodi Rider app (approved riders only):
 *   POST /v1/rider/orders/<id>/accept       accept a searching order (first accept wins)
 *   POST /v1/rider/orders/<id>/decline      hide an order offer for this rider
 *   POST /v1/rider/orders/<id>/cancel       give up before pickup -> back to searching
 *   POST /v1/rider/orders/<id>/arrive       rider reached the store (accepted -> arrived)
 *   POST /v1/rider/orders/<id>/pickup       items collected from the store (arrived -> picked_up)
 *   POST /v1/rider/orders/<id>/deliver      {otp} customer delivery PIN (picked_up -> delivered)
 *
 * Design notes (honest limits):
 *  - Prices, delivery fee and variant deltas come from the server-side mirror of the bundled
 *    catalog (`order_catalog.mjs`, generated from apps/flutter/assets/data/catalog.json).
 *  - Payment is cash on delivery: the rider collects `total` from the customer. The rider ledger
 *    credits the delivery fee and deducts platform commission on it; item value settlement with
 *    the store is not automated yet.
 *  - There is no merchant app yet, so preparation status is not simulated: the rider simply goes
 *    to the store, confirms pickup and then delivers against the customer's 4-digit PIN.
 */

import { ORDER_STORES, ORDER_PRODUCTS } from "./order_catalog.mjs";
import { merchantStoreFromApp, merchantCategoryInfo, merchantCommissionPctFor } from "./merchant_catalog.mjs";
import { sanitizeNotifyKey, pushNotification } from "./engagement.mjs";
import { notifyOnlineRiders } from "./push.mjs";
import { submitOrderReview } from "./reviews.mjs";
import { couponDiscount } from "./coupons.mjs";
import { getStoreState } from "./store_state.mjs";
import { getSettings, findCustomerBlock, effectivePartnerPct, getPartnerOverride } from "./platform.mjs";
import { storeDeliveryQuote } from "./delivery.mjs";
import {
  SEARCH_TTL_MS, DISPATCH_RADIUS_M, DISPATCH_FALLBACK_MS,
  jres, kvGetJson, kvPutJson, kvList, randomHex, randomOtp, safeEqual, clientIp, cleanStr,
  digits, normalizeBdPhone, readJsonLimited, bumpDaily, normPoint, estimatePickupEtaS, haversineM,
  riderFees, riderAuth, riderRating, riderTripsCount, addLedger, clearActive, activeRecordFor,
  kvIndexAdd, kvIndexRemove, kvIndexRead, kvListSafe
} from "./bookings.mjs";

// OD- = catalog orders, CO- = custom orders (customer describes items; the rider buys them).
const ORDER_ID_RE = /^(?:OD|CO)-[A-F0-9]{10}$/;
const CUSTOM_ORDER_ID_RE = /^CO-[A-F0-9]{10}$/;
export const ORDER_ACTIVE_STATUSES = ["accepted", "arrived", "picked_up"];
const ORDER_TRACK_TTL_SEC = 3600;

export function isOrderId(id) { return ORDER_ID_RE.test(String(id || "")); }
export function isCustomOrderId(id) { return CUSTOM_ORDER_ID_RE.test(String(id || "")); }
export function orderIsActive(status) { return ORDER_ACTIVE_STATUSES.includes(status); }

export function orderHistory(order, at, action, by, note) {
  order.history = (order.history || []).concat([{ at, action, by, note: note || "" }]).slice(-40);
}
function orderNoun(order) {
  return order && (order.service === "custom" || order.kind === "custom") ? "Custom order" : "Order";
}
function orderNounBn(order) {
  return order && (order.service === "custom" || order.kind === "custom") ? "কাস্টম অর্ডার" : "অর্ডার";
}

function publicPoint(p) {
  return { name: p.name, label: p.label, lat: p.lat, lng: p.lng };
}

function publicStore(store) {
  return {
    id: store.id, service: store.service, en: store.en, bn: store.bn, emoji: store.emoji,
    fee: store.fee, areaEn: store.areaEn, areaBn: store.areaBn, lat: store.lat, lng: store.lng
  };
}

function orderRiderSummary(order) {
  if (!order.rider) return null;
  return {
    id: order.riderId,
    name: order.rider.name,
    phone: order.rider.phone,
    vehicleType: order.rider.vehicleType,
    vehicleModel: order.rider.vehicleModel,
    vehicleReg: order.rider.vehicleReg,
    vehiclePhotoUrl: order.rider.vehiclePhotoUrl || null,
    rating: order.rider.rating || 5,
    trips: order.rider.trips || 0
  };
}

export function customerOrderView(order, riderLocation) {
  return {
    id: order.id,
    kind: "order",
    service: order.store.service,
    status: order.status,
    merchantStatus: order.merchantStatus || "new",
    merchantRejectReason: order.merchantRejectReason || "",
    payment: "cash",
    batchId: order.batchId || "",
    store: publicStore(order.store),
    pickup: publicPoint(order.pickup),
    drop: publicPoint(order.drop),
    items: order.items,
    itemCount: order.itemCount,
    subtotal: order.subtotal,
    serviceCharge: Number(order.serviceCharge) || 0,
    extraCharge: Number(order.extraCharge) || 0,
    deliveryFee: order.deliveryFee,
    discount: order.discount || 0,
    couponCode: order.couponCode || "",
    couponSkipped: order.couponSkipped || "",
    total: order.total,
    distanceM: order.distanceM,
    durationS: order.durationS,
    km: order.km,
    deliveryOtp: order.deliveryOtp,
    customer: { name: order.customer.name, phone: order.customer.phone },
    note: order.note || "",
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    expiresAt: order.expiresAt || 0,
    acceptedAt: order.acceptedAt || 0,
    arrivedAt: order.arrivedAt || 0,
    startedAt: order.pickedUpAt || 0,
    pickedUpAt: order.pickedUpAt || 0,
    completedAt: order.deliveredAt || 0,
    deliveredAt: order.deliveredAt || 0,
    cancelledAt: order.cancelledAt || 0,
    cancelBy: order.cancelBy || "",
    cancelReason: order.cancelReason || "",
    rider: orderRiderSummary(order),
    riderLocation: riderLocation || null,
    rating: order.rating || null,
    reviews: Object.values(order.itemReviews || {}),
    riderEarning: order.status === "delivered" ? order.riderEarning : undefined,
    commission: order.status === "delivered" ? order.commission : undefined
  };
}

export function riderOrderView(order, { forOffer = false } = {}) {
  return {
    id: order.id,
    kind: "order",
    service: order.store.service,
    status: order.status,
    merchantStatus: order.merchantStatus || "new",
    merchantRejectReason: order.merchantRejectReason || "",
    payment: "cash",
    batchId: order.batchId || "",
    store: publicStore(order.store),
    pickup: publicPoint(order.pickup),
    drop: publicPoint(order.drop),
    items: order.items,
    itemCount: order.itemCount,
    subtotal: order.subtotal,
    serviceCharge: Number(order.serviceCharge) || 0,
    extraCharge: Number(order.extraCharge) || 0,
    deliveryFee: order.deliveryFee,
    total: order.total,
    // `fare` is the cash the rider collects at the door (items + delivery fee + extra).
    fare: order.total,
    distanceM: order.distanceM,
    durationS: order.durationS,
    km: order.km,
    commission: order.commission,
    riderEarning: order.riderEarning,
    note: order.note || "",
    customer: {
      name: order.customer && order.customer.name ? order.customer.name : "",
      // The customer phone is only shared after accepting the order.
      phone: forOffer ? "" : (order.customer && order.customer.phone) || ""
    },
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    expiresAt: order.expiresAt || 0,
    acceptedAt: order.acceptedAt || 0,
    arrivedAt: order.arrivedAt || 0,
    startedAt: order.pickedUpAt || 0,
    pickedUpAt: order.pickedUpAt || 0,
    completedAt: order.deliveredAt || 0,
    deliveredAt: order.deliveredAt || 0,
    cancelledAt: order.cancelledAt || 0,
    cancelBy: order.cancelBy || "",
    rating: forOffer ? undefined : (order.rating || null)
  };
}

async function expireOrderIfStale(env, order) {
  if (order.status === "searching" && order.expiresAt && Date.now() > order.expiresAt) {
    order.status = "expired";
    order.cancelReason = "no_rider";
    order.expiredAt = Date.now();
    order.updatedAt = order.expiredAt;
    orderHistory(order, order.expiredAt, "expired", "system", "no rider accepted in time");
    await kvPutJson(env, "order:" + order.id, order);
    await kvIndexRemove(env, "open:orders", order.id);
    return true;
  }
  return false;
}

async function orderRiderLocationFor(env, order) {
  if (!order.riderId || !ORDER_ACTIVE_STATUSES.includes(order.status)) return null;
  const loc = await kvGetJson(env, "rloc:" + order.riderId);
  if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) return null;
  const ageMs = Math.max(0, Date.now() - (loc.at || 0));
  return {
    lat: loc.lat, lng: loc.lng, heading: loc.heading ?? null, speed: loc.speed ?? null,
    accuracy: loc.accuracy ?? null, at: loc.at || 0, ageMs, stale: ageMs > 45000
  };
}

/* --------------------------- order creation ------------------------------ */
/* Coupons are managed by admins (KV `coupons:v1`, see coupons.mjs) and always
 * validated + priced on the server; the client value is never trusted. */

async function resolveStore(env, storeId) {
  if (ORDER_STORES[storeId]) return ORDER_STORES[storeId];
  if (!/^M-[A-F0-9]{6}$/.test(storeId)) return null;
  const app = await kvGetJson(env, "papp:" + storeId);
  return merchantStoreFromApp(app);
}

function partnerProductForOrder(raw, storeId, origin) {
  if (!raw || raw.status !== "approved" || raw.merchantId !== storeId) return null;
  const price = Number(raw.price);
  if (!Number.isInteger(price) || price < 1) return null;
  const image = String(raw.image || "");
  let imageUrl = "";
  const media = /^media:([a-f0-9]{24})$/.exec(image) || /^([a-f0-9]{24})$/.exec(image);
  if (media) imageUrl = origin + "/v1/media/" + media[1];
  else if (/^https:\/\//.test(image)) imageUrl = image;
  return {
    id: raw.id,
    storeId,
    en: raw.name,
    bn: raw.nameBn || raw.name,
    emoji: merchantCategoryInfo(raw.category).emoji,
    price,
    variants: [],
    stock: raw.stock === null || raw.stock === undefined ? null : Number(raw.stock),
    imageUrl
  };
}

async function buildOrderItems(rawItems, store, resolveProduct) {
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 25) {
    return { error: "invalid_items" };
  }
  const merged = new Map();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") return { error: "invalid_items" };
    const productId = cleanStr(raw.productId, 40);
    const product = await resolveProduct(productId);
    if (!product || product.storeId !== store.id) return { error: "invalid_item" };
    const qty = Number(raw.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) return { error: "invalid_qty" };
    let variantIndex = raw.variant === undefined || raw.variant === null || raw.variant === "" ? 0 : Number(raw.variant);
    if (!Number.isInteger(variantIndex) || variantIndex < 0) return { error: "invalid_variant" };
    if (product.variants.length === 0) {
      if (variantIndex !== 0) return { error: "invalid_variant" };
    } else if (variantIndex >= product.variants.length) {
      return { error: "invalid_variant" };
    }
    const key = productId + ":" + variantIndex;
    const prev = merged.get(key);
    const nextQty = (prev ? prev.qty : 0) + qty;
    if (nextQty > 20) return { error: "invalid_qty" };
    if (product.stock !== null && product.stock !== undefined) {
      if (!Number.isFinite(product.stock) || product.stock < nextQty) return { error: "out_of_stock" };
    }
    merged.set(key, { productId, product, variantIndex, qty: nextQty });
  }
  const items = [];
  let subtotal = 0, itemCount = 0;
  for (const { product, variantIndex, qty } of merged.values()) {
    const variant = product.variants.length ? product.variants[variantIndex] : null;
    const unitPrice = product.price + (variant ? variant[0] : 0);
    const lineTotal = unitPrice * qty;
    subtotal += lineTotal;
    itemCount += qty;
    const line = {
      productId: product.id,
      variantIndex,
      nameEn: product.en,
      nameBn: product.bn,
      variantEn: variant ? variant[1] : "",
      variantBn: variant ? variant[2] : "",
      emoji: product.emoji,
      unitPrice,
      qty,
      lineTotal
    };
    if (product.imageUrl) line.imageUrl = product.imageUrl;
    items.push(line);
  }
  if (subtotal < 1 || subtotal > 200000) return { error: "order_too_large" };
  return { items, subtotal, itemCount };
}

const MAX_MULTI_STORES = 5;

async function chargeOrderRateLimit(env, req) {
  const ip = clientIp(req);
  const day = new Date().toISOString().slice(0, 10);
  if (await bumpDaily(env, "cnt:ip:" + ip + ":" + day + ":order", 30)) {
    return jres({ ok: false, error: "rate_limited" }, 429);
  }
  return null;
}

function parseCheckoutShared(req, body) {
  const drop = normPoint(body.delivery || body.drop, "delivery");
  if (drop.error) return { error: drop.error, field: "delivery" };
  const c = body.customer && typeof body.customer === "object" ? body.customer : {};
  const name = cleanStr(c.name, 60);
  const phone = normalizeBdPhone(c.phone);
  if (name.length < 2) return { error: "invalid_customer_name", field: "name" };
  if (!phone) return { error: "invalid_phone", field: "phone" };
  const note = cleanStr(body.note, 240);
  // Validity / minimum / expiry are checked per store against the live coupon
  // list in prepareStoreOrder (a coupon can expire between deploys).
  const couponCode = cleanStr(body.couponCode, 24).toUpperCase();
  return {
    origin: new URL(req.url).origin,
    drop,
    customer: { name, phone },
    note,
    couponCode,
    notifyKey: sanitizeNotifyKey(body.notifyKey)
  };
}

async function prepareStoreOrder(env, entry, shared) {
  const storeId = cleanStr(entry.storeId, 40);
  const store = await resolveStore(env, storeId);
  if (!store) return { error: "invalid_store", field: "storeId" };
  if (shared.settings && shared.settings.features && !shared.settings.features[store.service]) {
    return { error: "service_disabled", field: "storeId", service: store.service };
  }

  const isPartnerStore = !ORDER_STORES[store.id];
  if (isPartnerStore) {
    const state = await getStoreState(env, store.id);
    if (!state.open) {
      return { error: "store_paused", field: "storeId", storeStatus: state.status };
    }
  }
  const resolveProduct = async (productId) => {
    if (!productId) return null;
    if (!isPartnerStore) return ORDER_PRODUCTS[productId] || null;
    const raw = await kvGetJson(env, "prod:" + productId);
    return partnerProductForOrder(raw, store.id, shared.origin);
  };
  const built = await buildOrderItems(entry.items, store, resolveProduct);
  if (built.error) return { error: built.error, field: "items" };

  const rawCoupon = entry.couponCode !== undefined && entry.couponCode !== null && String(entry.couponCode).trim() !== ""
    ? entry.couponCode
    : shared.couponCode;
  const couponCode = cleanStr(rawCoupon, 24).toUpperCase();
  const pickup = { name: store.en, label: `${store.en}, ${store.areaEn}`, lat: store.lat, lng: store.lng };
  const distanceM = Math.max(1, Math.round(haversineM(pickup, shared.drop)));
  const km = Math.round((distanceM / 1000) * 10) / 10;
  const storeFee = isPartnerStore ? merchantCategoryInfo(store.category).fee : store.fee;
  const deliveryQuote = storeDeliveryQuote(shared.settings ? shared.settings.pricing : null, {
    storeFee, distanceM, itemsSubtotal: built.subtotal, pickup, drop: shared.drop
  });
  const deliveryFee = deliveryQuote.fee;
  const commissionPct = shared.commissionPct;
  const commission = Math.round((deliveryFee * commissionPct) / 100);
  const riderEarning = deliveryFee - commission;
  // Merchant commission on item sales (partner stores only), snapshotted so the
  // payout ledger always matches what the merchant saw at order time.
  let merchantCommissionPct = 0;
  if (isPartnerStore) {
    const feeRaw = await kvGetJson(env, "fees:v1");
    merchantCommissionPct = merchantCommissionPctFor(feeRaw, store.category);
    const ov = await getPartnerOverride(env, store.id);
    if (ov.merchantPct !== null) merchantCommissionPct = ov.merchantPct;
  }
  const merchantCommission = isPartnerStore ? Math.round((built.subtotal * merchantCommissionPct) / 100) : 0;
  const coupon = await couponDiscount(env, couponCode, built.subtotal, deliveryFee);
  let discount = 0;
  let appliedCode = "";
  let couponSkipped = "";
  if (coupon.error) {
    // A multi-store checkout applies the coupon to each eligible store order;
    // stores below the coupon minimum simply keep their normal price.
    if (shared.allowIneligibleCoupon && coupon.error === "coupon_min_order") {
      couponSkipped = coupon.error;
    } else {
      return { error: coupon.error, field: "couponCode" };
    }
  } else {
    discount = coupon.discount;
    appliedCode = coupon.code;
  }
  const total = built.subtotal + deliveryFee - discount;
  if (shared.settings && shared.settings.payments) {
    const pay = shared.settings.payments;
    if (pay.minOrder && built.subtotal < pay.minOrder) return { error: "below_min_order", field: "items" };
    if (pay.maxOrder && total > pay.maxOrder) return { error: "order_too_large" };
  }
  const durationS = estimatePickupEtaS(distanceM, "parcel", "food");
  const now = shared.now;
  const id = "OD-" + randomHex(5).toUpperCase();
  const order = {
    id, kind: "order", status: "searching", merchantStatus: "new", payment: "cash",
    storeId: store.id,
    store: publicStore(store),
    pickup, drop: shared.drop,
    items: built.items, itemCount: built.itemCount,
    subtotal: built.subtotal, deliveryFee, discount, couponCode: appliedCode, total,
    distanceM, durationS, km,
    deliveryMode: deliveryQuote.mode,
    commissionPct, commission, riderEarning,
    merchantCommissionPct, merchantCommission,
    deliveryOtp: randomOtp(),
    customer: shared.customer,
    note: shared.note,
    createdAt: now, updatedAt: now, expiresAt: now + SEARCH_TTL_MS,
    history: [{ at: now, action: "created", by: "customer", note: "order:" + store.id }]
  };
  if (shared.batchId) {
    order.batchId = shared.batchId;
    order.batchSize = shared.batchSize;
  }
  if (couponSkipped) order.couponSkipped = couponSkipped;
  if (shared.notifyKey) order.notifyKey = shared.notifyKey;
  return { order, store, isPartnerStore };
}

async function commitStoreOrder(env, order, store) {
  await kvPutJson(env, "order:" + order.id, order);
  await kvIndexAdd(env, "open:orders", order.id);
  await kvIndexAdd(env, "mord:" + store.id, order.id);
  await kvPutJson(env, "oidx:" + String(order.createdAt).padStart(14, "0") + "-" + order.id, {
    id: order.id, storeId: store.id, service: store.service, status: order.status, total: order.total, createdAt: order.createdAt
  }, { expirationTtl: 60 * 86400 });
  await pushNotification(env, order.notifyKey, {
    kind: "order", ref: order.id,
    title: "Order " + order.id + " placed",
    titleBn: "অর্ডার " + order.id + " নিশ্চিত হয়েছে",
    body: store.en + " — cash on delivery " + order.total + " BDT. Searching for a rider.",
    bodyBn: store.bn + " — ক্যাশ অন ডেলিভারি " + order.total + " টাকা। রাইডার খোঁজা হচ্ছে।"
  });
  await notifyOnlineRiders(env, {
    kind: "order", ref: order.id, service: store.service,
    title: "New delivery order",
    titleBn: "নতুন ডেলিভারি অর্ডার",
    body: store.en + " — collect " + order.total + " BDT (cash). Tap to view and accept.",
    bodyBn: store.bn + " — ক্যাশ " + order.total + " টাকা নিতে হবে। দেখে গ্রহণ করতে ট্যাপ করুন।"
  }).catch(() => null);
}

async function createOrder(env, req) {
  const limited = await chargeOrderRateLimit(env, req);
  if (limited) return limited;
  const parsed = await readJsonLimited(req, 16 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data;
  const shared = parseCheckoutShared(req, body);
  if (shared.error) return jres({ ok: false, error: shared.error, field: shared.field }, 400);
  const settings = await getSettings(env);
  if (settings.maintenance) return jres({ ok: false, error: "maintenance", message: settings.maintenanceMessage }, 503);
  if (!settings.payments.cash) return jres({ ok: false, error: "cod_disabled" }, 403);
  if (body.payment && String(body.payment) !== "cash") return jres({ ok: false, error: "online_payment_unavailable" }, 403);
  const blk = await findCustomerBlock(env, { phone: shared.customer.phone });
  if (blk) return jres({ ok: false, error: "account_suspended", accountStatus: blk.type || "suspended" }, 403);
  const fees = await riderFees(env);
  const draft = await prepareStoreOrder(env, body, {
    ...shared,
    settings,
    commissionPct: fees.deliveryCommissionPct,
    allowIneligibleCoupon: false,
    batchId: "",
    batchSize: 0,
    now: Date.now()
  });
  if (draft.error) return jres({ ok: false, error: draft.error, field: draft.field, ...(draft.storeStatus ? { storeStatus: draft.storeStatus } : {}) }, 400);
  await commitStoreOrder(env, draft.order, draft.store);
  return jres({
    ok: true,
    order: customerOrderView(draft.order, null),
    tracking: { pollMs: 3500, searchTtlSec: Math.round(SEARCH_TTL_MS / 1000) }
  });
}

async function createMultiOrders(env, req) {
  const limited = await chargeOrderRateLimit(env, req);
  if (limited) return limited;
  const parsed = await readJsonLimited(req, 32 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data;
  const entries = body.stores;
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > MAX_MULTI_STORES) {
    return jres({ ok: false, error: "invalid_stores", field: "stores" }, 400);
  }
  const shared = parseCheckoutShared(req, body);
  if (shared.error) return jres({ ok: false, error: shared.error, field: shared.field }, 400);
  const settings = await getSettings(env);
  if (settings.maintenance) return jres({ ok: false, error: "maintenance", message: settings.maintenanceMessage }, 503);
  if (!settings.payments.cash) return jres({ ok: false, error: "cod_disabled" }, 403);
  if (body.payment && String(body.payment) !== "cash") return jres({ ok: false, error: "online_payment_unavailable" }, 403);
  const blk = await findCustomerBlock(env, { phone: shared.customer.phone });
  if (blk) return jres({ ok: false, error: "account_suspended", accountStatus: blk.type || "suspended" }, 403);
  const fees = await riderFees(env);
  const now = Date.now();
  const batchId = "OB-" + randomHex(4).toUpperCase();
  const ctx = {
    ...shared,
    settings,
    commissionPct: fees.deliveryCommissionPct,
    allowIneligibleCoupon: true,
    batchId,
    batchSize: entries.length,
    now
  };
  const seenStores = new Set();
  const prepared = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || typeof entry !== "object") {
      return jres({ ok: false, error: "invalid_stores", field: "stores", index: i }, 400);
    }
    const storeId = cleanStr(entry.storeId, 40);
    if (seenStores.has(storeId)) {
      return jres({ ok: false, error: "duplicate_store", field: "stores", index: i }, 400);
    }
    seenStores.add(storeId);
    const draft = await prepareStoreOrder(env, entry, ctx);
    if (draft.error) return jres({ ok: false, error: draft.error, field: draft.field, index: i, ...(draft.storeStatus ? { storeStatus: draft.storeStatus } : {}) }, 400);
    prepared.push(draft);
  }
  for (const draft of prepared) await commitStoreOrder(env, draft.order, draft.store);
  const orders = prepared.map((d) => customerOrderView(d.order, null));
  const sum = (fn) => orders.reduce((acc, o) => acc + (Number(fn(o)) || 0), 0);
  return jres({
    ok: true,
    batch: {
      id: batchId,
      count: orders.length,
      subtotal: sum((o) => o.subtotal),
      deliveryFee: sum((o) => o.deliveryFee),
      discount: sum((o) => o.discount),
      total: sum((o) => o.total),
      couponApplied: orders.filter((o) => o.discount > 0).length,
      couponSkipped: orders.filter((o) => o.couponSkipped).length
    },
    orders,
    tracking: { pollMs: 3500, searchTtlSec: Math.round(SEARCH_TTL_MS / 1000) }
  });
}

/* ---------------------------- customer API ------------------------------- */
async function getOrder(env, id) {
  if (!ORDER_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  await expireOrderIfStale(env, order);
  return jres({ ok: true, order: customerOrderView(order, await orderRiderLocationFor(env, order)) });
}

async function listOrders(env, req) {
  const ip = clientIp(req);
  const day = new Date().toISOString().slice(0, 10);
  if (await bumpDaily(env, "cnt:ip:" + ip + ":" + day + ":olist", 120)) {
    return jres({ ok: false, error: "rate_limited" }, 429);
  }
  const parsed = await readJsonLimited(req, 4 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const raw = Array.isArray(parsed.data.ids) ? parsed.data.ids.slice(0, 40) : [];
  const seen = new Set();
  const orders = [];
  for (const item of raw) {
    const id = String(item || "").trim().toUpperCase();
    if (!ORDER_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    const order = await kvGetJson(env, "order:" + id);
    if (!order) continue;
    await expireOrderIfStale(env, order);
    orders.push(customerOrderView(order, await orderRiderLocationFor(env, order)));
  }
  orders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return jres({ ok: true, orders });
}

async function customerCancelOrder(env, req, id) {
  if (!ORDER_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  await expireOrderIfStale(env, order);
  if (["delivered", "cancelled", "expired"].includes(order.status)) {
    return jres({ ok: false, error: "already_finished", status: order.status }, 409);
  }
  if (order.status === "picked_up") return jres({ ok: false, error: "order_picked_up" }, 409);
  let reason = "customer_cancelled";
  try {
    const parsed = await readJsonLimited(req, 1024);
    if (!parsed.error && parsed.data.reason) reason = parsed.data.reason === "changed_plan" ? "changed_plan" : "customer_cancelled";
  } catch (e) { /* optional body */ }
  const now = Date.now();
  order.status = "cancelled";
  order.cancelBy = "customer";
  order.cancelReason = reason;
  order.cancelledAt = now;
  order.updatedAt = now;
  orderHistory(order, now, "cancelled", "customer", reason);
  await kvPutJson(env, "order:" + order.id, order);
  await kvIndexRemove(env, "open:orders", order.id);
  await clearActive(env, order.riderId, order.id);
  try { await env.KV.delete("trk:" + order.id); } catch (e) {}
  await pushNotification(env, order.notifyKey, {
    kind: "order", ref: order.id,
    title: orderNoun(order) + " " + order.id + " cancelled",
    titleBn: orderNounBn(order) + " " + order.id + " বাতিল হয়েছে",
    body: "Your order was cancelled. No cash was charged.",
    bodyBn: "আপনার অর্ডারটি বাতিল হয়েছে। কোনো টাকা কাটা হয়নি।"
  });
  return jres({ ok: true, order: customerOrderView(order, null) });
}

async function rateOrder(env, req, id) {
  if (!ORDER_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  if (order.status !== "delivered") return jres({ ok: false, error: "not_completed" }, 409);
  if (order.rating) return jres({ ok: false, error: "already_rated" }, 409);
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const stars = Number(parsed.data.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return jres({ ok: false, error: "invalid_rating" }, 400);
  const now = Date.now();
  order.rating = { stars, at: now };
  order.updatedAt = now;
  await kvPutJson(env, "order:" + id, order);
  if (order.riderId) {
    const agg = (await kvGetJson(env, "rider:rating:" + order.riderId)) || { sum: 0, count: 0 };
    agg.sum = Number(agg.sum) + stars;
    agg.count = Number(agg.count) + 1;
    await kvPutJson(env, "rider:rating:" + order.riderId, agg);
  }
  return jres({ ok: true, order: customerOrderView(order, await orderRiderLocationFor(env, order)) });
}

/* ------------------------- rider dispatch / flow ------------------------- */
/** Delivery offers for online riders; shares the nearby-first dispatch rules. */
export async function orderOffersFor(env, app, { onlineRiders, now, fees }) {
  let orderIds = await kvIndexRead(env, "open:orders");
  if (orderIds === null) {
    const legacy = await kvListSafe(env, "order:", 300);
    if (legacy !== null) {
      orderIds = legacy.map((k) => k.slice(6));
      try { await env.KV.put("open:orders", JSON.stringify(orderIds)); } catch (e) {}
    } else orderIds = [];
  }
  const offers = [];
  const pct = fees && Number.isFinite(Number(fees.deliveryCommissionPct)) ? Number(fees.deliveryCommissionPct) : 15;
  const ownLoc = onlineRiders.find((r) => r.id === app.id) || null;
  for (const oid of orderIds) {
    const o = await kvGetJson(env, "order:" + oid);
    if (!o || o.id !== oid) continue;
    if (o.status !== "searching") continue;
    if (await expireOrderIfStale(env, o)) continue;
    if (await env.KV.get("decline:" + o.id + ":" + app.id)) continue;
    const pickup = { lat: o.pickup.lat, lng: o.pickup.lng };
    const dist = ownLoc ? Math.round(haversineM(ownLoc, pickup)) : null;
    const nearby = [];
    for (const r of onlineRiders) {
      if (await env.KV.get("decline:" + o.id + ":" + r.id)) continue;
      if (haversineM(r, pickup) <= DISPATCH_RADIUS_M) nearby.push({ id: r.id });
    }
    const inFallbackWindow = now - (o.createdAt || 0) >= DISPATCH_FALLBACK_MS;
    if (!inFallbackWindow && nearby.length > 0 && !nearby.some((r) => r.id === app.id)) continue;
    const view = riderOrderView(o, { forOffer: true });
    const commission = Math.round((o.deliveryFee * pct) / 100);
    view.commission = commission;
    view.riderEarning = o.deliveryFee - commission;
    view.pickupDistanceM = dist;
    view.pickupEtaS = dist == null ? null : estimatePickupEtaS(dist, "parcel", "food");
    view.nearby = dist != null && dist <= DISPATCH_RADIUS_M;
    offers.push(view);
  }
  return offers;
}

async function loadOwnedOrder(env, id, app) {
  if (!ORDER_ID_RE.test(id)) return { error: jres({ ok: false, error: "not_found" }, 404) };
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return { error: jres({ ok: false, error: "not_found" }, 404) };
  if (order.riderId !== app.id) return { error: jres({ ok: false, error: "not_your_booking" }, 403) };
  return { order };
}

async function riderAcceptOrder(env, id, app, origin) {
  if (!ORDER_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  await expireOrderIfStale(env, order);
  if (order.status !== "searching") return jres({ ok: false, error: "not_available", status: order.status }, 409);
  if (await env.KV.get("decline:" + order.id + ":" + app.id)) return jres({ ok: false, error: "not_available", status: order.status }, 409);
  const cur = await activeRecordFor(env, app.id);
  if (cur && cur.record.id !== order.id) {
    return jres({ ok: false, error: "already_on_trip", bookingId: cur.record.id }, 409);
  }
  const fees = await riderFees(env);
  const pct = await effectivePartnerPct(env, app.id, fees.deliveryCommissionPct, "rider");
  const commission = Math.round((order.deliveryFee * pct) / 100);
  const now = Date.now();
  const rating = await riderRating(env, app.id);
  const trips = await riderTripsCount(env, app.id);
  order.status = "accepted";
  order.riderId = app.id;
  order.rider = {
    name: (app.data && app.data.fullName) || "Rider",
    phone: (app.data && app.data.phone) || "",
    vehicleType: (app.data && app.data.vehicleType) || "",
    vehicleModel: (app.data && app.data.vehicleModel) || "",
    vehicleReg: (app.data && app.data.vehicleReg) || "",
    vehiclePhotoUrl: app.data && app.data.vehiclePhoto ? origin + "/v1/media/" + app.data.vehiclePhoto : null,
    rating: rating.rating,
    trips
  };
  order.commissionPct = pct;
  order.commission = commission;
  order.riderEarning = order.deliveryFee - commission;
  order.acceptedAt = now;
  order.updatedAt = now;
  orderHistory(order, now, "accepted", "rider", app.id);
  await kvPutJson(env, "order:" + order.id, order);
  await kvIndexRemove(env, "open:orders", order.id);
  await env.KV.put("rider:active:" + app.id, order.id);
  await kvPutJson(env, "rtrip:" + app.id + ":" + String(order.createdAt).padStart(14, "0") + "-" + order.id, order.id);
  await kvIndexAdd(env, "rtrips:" + app.id, order.id);
  const custom = order.service === "custom";
  await pushNotification(env, order.notifyKey, {
    kind: "order", ref: order.id,
    title: "Rider accepted " + order.id,
    titleBn: "রাইডার নিয়েছেন " + order.id,
    body: custom
      ? (order.rider.name || "Your rider") + " is going to buy your items and deliver to you."
      : (order.rider.name || "Your rider") + " is heading to " + order.store.en + ".",
    bodyBn: custom
      ? (order.rider.name || "রাইডার") + " আপনার পণ্যগুলো কিনে আপনার ঠিকানায় পৌঁছে দেবেন।"
      : (order.rider.name || "রাইডার") + " দোকানে যাচ্ছেন — " + order.store.bn + "।"
  });
  return jres({ ok: true, booking: riderOrderView(order) });
}

async function riderDeclineOrder(env, id, app) {
  if (!ORDER_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  if (order.riderId === app.id) return jres({ ok: false, error: "already_assigned" }, 409);
  await env.KV.put("decline:" + id + ":" + app.id, "1", { expirationTtl: 900 });
  return jres({ ok: true, declined: id });
}

async function riderArriveOrder(env, id, app) {
  const loaded = await loadOwnedOrder(env, id, app);
  if (loaded.error) return loaded.error;
  const order = loaded.order;
  if (order.status === "arrived") return jres({ ok: true, booking: riderOrderView(order) });
  if (order.status !== "accepted") return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
  const now = Date.now();
  order.status = "arrived";
  order.arrivedAt = now;
  order.updatedAt = now;
  orderHistory(order, now, "arrived_store", "rider", "");
  await kvPutJson(env, "order:" + order.id, order);
  return jres({ ok: true, booking: riderOrderView(order) });
}

async function riderPickupOrder(env, id, app) {
  const loaded = await loadOwnedOrder(env, id, app);
  if (loaded.error) return loaded.error;
  const order = loaded.order;
  if (order.status === "picked_up") return jres({ ok: true, booking: riderOrderView(order) });
  if (order.status !== "arrived") return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
  const now = Date.now();
  order.status = "picked_up";
  order.pickedUpAt = now;
  order.updatedAt = now;
  orderHistory(order, now, "picked_up", "rider", "");
  await kvPutJson(env, "order:" + order.id, order);
  return jres({ ok: true, booking: riderOrderView(order) });
}

async function riderDeliverOrder(env, req, id, app) {
  const loaded = await loadOwnedOrder(env, id, app);
  if (loaded.error) return loaded.error;
  const order = loaded.order;
  if (order.status !== "picked_up") return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
  const parsed = await readJsonLimited(req, 512);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const otp = digits(parsed.data.otp);
  if (!/^\d{4}$/.test(otp) || !safeEqual(otp, order.deliveryOtp || "")) {
    return jres({ ok: false, error: "invalid_otp" }, 400);
  }
  const now = Date.now();
  order.status = "delivered";
  order.deliveredAt = now;
  order.updatedAt = now;
  const earning = Number(order.deliveryFee) - Number(order.commission || 0);
  order.riderEarning = earning;
  orderHistory(order, now, "delivered", "rider", "otp_verified");
  await kvPutJson(env, "order:" + order.id, order);
  await clearActive(env, app.id, order.id);
  try { await env.KV.delete("trk:" + order.id); } catch (e) {}
  if (order.deliveryFee > 0) {
    const custom = order.service === "custom";
    const note = custom
      ? "Cash collected " + order.total + " (items " + order.subtotal + " + extra " + (Number(order.extraCharge) || 0) + " + service " + (Number(order.serviceCharge) || 0) + " + delivery " + order.deliveryFee + ")"
      : "Cash collected " + order.total + " (items " + order.subtotal + " + delivery " + order.deliveryFee + ")";
    await addLedger(env, app.id, {
      type: "earning", amount: order.deliveryFee, title: "Delivery fee " + order.id,
      note, ref: order.id
    });
    if (order.commission > 0) {
      await addLedger(env, app.id, {
        type: "commission", amount: -order.commission, title: "Commission " + order.id,
        note: order.commissionPct + "% platform commission", ref: order.id
      });
    }
  }
  // Merchant settlement for partner storefronts: credit item sales and deduct
  // the category commission snapshotted at order time. Delivery fee is paid by
  // the customer to the rider in cash and never touches the merchant ledger.
  if (!ORDER_STORES[order.storeId] && order.storeId) {
    const sale = Number(order.subtotal) || 0;
    const merchantCommission = Number(order.merchantCommission) || 0;
    if (sale > 0) {
      await addLedger(env, order.storeId, {
        type: "sale", amount: sale, title: "Order sale " + order.id,
        note: "Items sold (customer paid " + order.total + " BDT cash on delivery)", ref: order.id
      });
      if (merchantCommission > 0) {
        await addLedger(env, order.storeId, {
          type: "commission", amount: -merchantCommission, title: "Commission " + order.id,
          note: order.merchantCommissionPct + "% category commission", ref: order.id
        });
      }
    }
  }
  await pushNotification(env, order.notifyKey, {
    kind: "order", ref: order.id,
    title: orderNoun(order) + " " + order.id + " delivered",
    titleBn: orderNounBn(order) + " " + order.id + " ডেলিভারি হয়েছে",
    body: "Delivered by " + ((order.rider && order.rider.name) || "your rider") + ". Thank you for ordering with Meera Foodi!",
    bodyBn: "ডেলিভারি সম্পন্ন করেছেন " + ((order.rider && order.rider.name) || "রাইডার") + "। মীরা ফুডির সাথে থাকার জন্য ধন্যবাদ!"
  });
  const view = riderOrderView(order);
  view.earning = earning;
  return jres({ ok: true, booking: view });
}

async function riderCancelOrder(env, id, app) {
  const loaded = await loadOwnedOrder(env, id, app);
  if (loaded.error) return loaded.error;
  const order = loaded.order;
  if (!["accepted", "arrived"].includes(order.status)) return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
  const now = Date.now();
  // A custom order's extra charge belongs to the rider who added it: drop it
  // when the order goes back to the pool so the customer's total resets.
  const custom = order.store && order.store.service === "custom";
  const hadExtra = custom && (Number(order.extraCharge) || 0) > 0;
  if (custom) {
    order.extraCharge = 0;
    order.total = Number(order.subtotal) + Number(order.serviceCharge || 0) + Number(order.deliveryFee);
  }
  order.status = "searching";
  order.riderId = "";
  order.rider = null;
  order.acceptedAt = 0;
  order.arrivedAt = 0;
  order.expiresAt = now + SEARCH_TTL_MS;
  order.updatedAt = now;
  orderHistory(order, now, "rider_cancelled", "rider", app.id);
  await kvPutJson(env, "order:" + order.id, order);
  await kvIndexAdd(env, "open:orders", order.id);
  await clearActive(env, app.id, order.id);
  await env.KV.put("decline:" + order.id + ":" + app.id, "1", { expirationTtl: 900 });
  try { await env.KV.delete("trk:" + order.id); } catch (e) {}
  if (hadExtra) {
    await pushNotification(env, order.notifyKey, {
      kind: "order", ref: order.id,
      title: "Custom order " + order.id + " is being reassigned",
      titleBn: "কাস্টম অর্ডার " + order.id + " আবার রাইডার খোঁজা হচ্ছে",
      body: "The rider gave up the order and the extra charge was removed. Cash total is back to " + order.total + " BDT. Searching for a rider again.",
      bodyBn: "রাইডার অর্ডারটি ছেড়ে দিয়েছেন এবং অতিরিক্ত চার্জ বাদ দেওয়া হয়েছে। মোট ফের " + order.total + " টাকা। আবার রাইডার খোঁজা হচ্ছে।"
    }).catch(() => null);
  }
  return jres({ ok: true, booking: null, searchingAgain: true });
}

/* ------------------------------ admin list ------------------------------- */
export async function adminOrders(env, url) {
  const status = cleanStr(url.searchParams.get("status"), 20);
  let keys = await kvListSafe(env, "order:", 400);
  if (keys === null) keys = ((await kvIndexRead(env, "open:orders")) || []).map((id) => "order:" + id);
  const orders = [];
  const stats = {
    total: 0, searching: 0, accepted: 0, arrived: 0, picked_up: 0, delivered: 0,
    cancelled: 0, expired: 0, deliveredTotal: 0, riderEarning: 0
  };
  for (const k of keys) {
    const o = await kvGetJson(env, k);
    if (!o) continue;
    stats.total += 1;
    if (o.status in stats) stats[o.status] += 1;
    if (o.status === "delivered") {
      stats.deliveredTotal += Number(o.total) || 0;
      stats.riderEarning += Number(o.riderEarning) || 0;
    }
    if (status && o.status !== status) continue;
    orders.push(o);
  }
  orders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const out = orders.slice(0, 120).map((o) => {
    const v = customerOrderView(o, null);
    delete v.deliveryOtp;
    return Object.assign(v, { riderId: o.riderId || "", commissionPct: o.commissionPct || 0, history: o.history || [] });
  });
  return jres({ ok: true, orders: out, total: out.length, stats });
}

/* ------------------------------- routing --------------------------------- */
export async function handleOrderRoute(req, env, p, method, url) {
  if (!env || !env.KV) return jres({ ok: false, error: "server_not_configured" }, 503);

  /* ---- customer routes ---- */
  if (method === "POST" && p === "/v1/orders") return createOrder(env, req);
  if (method === "POST" && p === "/v1/orders/multi") return createMultiOrders(env, req);
  if (method === "POST" && p === "/v1/orders/list") return listOrders(env, req);
  let m = /^\/v1\/orders\/([A-Za-z0-9-]{4,40})$/.exec(p);
  if (m && method === "GET") return getOrder(env, m[1].toUpperCase());
  m = /^\/v1\/orders\/([A-Za-z0-9-]{4,40})\/cancel$/.exec(p);
  if (m && method === "POST") return customerCancelOrder(env, req, m[1].toUpperCase());
  m = /^\/v1\/orders\/([A-Za-z0-9-]{4,40})\/rate$/.exec(p);
  if (m && method === "POST") return rateOrder(env, req, m[1].toUpperCase());
  m = /^\/v1\/orders\/([A-Za-z0-9-]{4,40})\/reviews$/.exec(p);
  if (m && method === "POST") {
    const r = await submitOrderReview(env, req, m[1].toUpperCase());
    if (r.error) return jres({ ok: false, error: r.error }, r.status || 400);
    return jres({ ok: true, review: r.review, order: customerOrderView(r.order, await orderRiderLocationFor(env, r.order)) });
  }

  /* ---- rider order routes (approved rider token required) ---- */
  if (p.startsWith("/v1/rider/orders/")) {
    const auth = await riderAuth(env, req);
    if (auth.error) return auth.error;
    const app = auth.app;
    const origin = new URL(req.url).origin;
    let r = /^\/v1\/rider\/orders\/([A-Za-z0-9-]{4,40})\/accept$/.exec(p);
    if (r && method === "POST") return riderAcceptOrder(env, r[1].toUpperCase(), app, origin);
    r = /^\/v1\/rider\/orders\/([A-Za-z0-9-]{4,40})\/decline$/.exec(p);
    if (r && method === "POST") return riderDeclineOrder(env, r[1].toUpperCase(), app);
    r = /^\/v1\/rider\/orders\/([A-Za-z0-9-]{4,40})\/cancel$/.exec(p);
    if (r && method === "POST") return riderCancelOrder(env, r[1].toUpperCase(), app);
    r = /^\/v1\/rider\/orders\/([A-Za-z0-9-]{4,40})\/arrive$/.exec(p);
    if (r && method === "POST") return riderArriveOrder(env, r[1].toUpperCase(), app);
    r = /^\/v1\/rider\/orders\/([A-Za-z0-9-]{4,40})\/pickup$/.exec(p);
    if (r && method === "POST") return riderPickupOrder(env, r[1].toUpperCase(), app);
    r = /^\/v1\/rider\/orders\/([A-Za-z0-9-]{4,40})\/deliver$/.exec(p);
    if (r && method === "POST") return riderDeliverOrder(env, req, r[1].toUpperCase(), app);
    return jres({ ok: false, error: "not_found" }, 404);
  }
  return null;
}
