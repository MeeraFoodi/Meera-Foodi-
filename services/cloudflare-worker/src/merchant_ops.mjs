/* Meera Foodi — merchant workspace, payouts and admin order actions (KV-backed).
 *
 * Partner (approved merchant token, enforced in partners.mjs / here):
 *   GET  /v1/partner/store                    effective store availability (open/paused/busy/closed)
 *   PUT  /v1/partner/store                    actions: open | pause | busy | tomorrow | closed | update (+ prepMinutes, note, openHours)
 *   GET  /v1/partner/orders?status=           this merchant's orders + merchantStatus
 *   POST /v1/partner/orders/<id>/action       {action: accept|preparing|ready|reject, reason}
 *   GET  /v1/partner/insights?days=7          real order stats (today/7/30/custom) for this store
 *   GET  /v1/partner/payouts                  ledger balance, reserved, available, payout history + config
 *   POST /v1/partner/payouts                  {amount} request a payout (merchant or approved rider)
 *
 * Admin (super_admin session enforced by admin.mjs):
 *   GET  /v1/admin/ops/riders                 approved riders with online / busy state
 *   POST /v1/admin/ops/orders/<id>/assign     {riderId} manually assign / reassign a rider
 *   POST /v1/admin/ops/orders/<id>/cancel     {reason} cancel before pickup
 *   POST /v1/admin/ops/orders/<id>/message    {text} send an in-app message to the customer
 *   POST /v1/admin/ops/orders/<id>/edit       {customerName?, customerPhone?, dropLabel?, note?} edit contact/note
 *   GET  /v1/admin/ops/payouts?status=        payout requests
 *   POST /v1/admin/ops/payouts/<id>/decision  {decision: approve|paid|reject, note}
 *
 * Money model: payouts reserve the requested amount while pending/approved and
 * only touch the ledger when marked paid (`payout` −amount, optional `fee`
 * −fee). Delivery of a partner-store order credits the merchant ledger with
 * item sales (+subtotal) and category commission (−pct), handled in orders.mjs.
 */

import {
  jres, kvGetJson, kvPutJson, kvListSafe, kvIndexAdd, kvIndexRead, readJsonLimited,
  cleanStr, digits, addLedger, clearActive, activeRecordFor, riderFees, riderRating, riderTripsCount,
  randomHex, ledgerEntries, dayStartBst
} from "./bookings.mjs";
import { isOrderId, orderHistory, customerOrderView } from "./orders.mjs";
import { pushNotification } from "./engagement.mjs";
import { sendRiderPush } from "./push.mjs";
import { getStoreState, applyStoreAction } from "./store_state.mjs";
import { merchantCommissionPctFor } from "./merchant_catalog.mjs";
import { getSettings, effectivePartnerPct } from "./platform.mjs";

const PAYOUT_ID_RE = /^PO-[A-F0-9]{8}$/;
const PAID_DONE = ["delivered", "cancelled", "expired"];
const ASSIGNABLE = ["searching", "accepted", "arrived"];
const ORDER_VIEW_TERMINAL = ["delivered", "cancelled", "expired"];

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/* ----------------------------- merchant orders ---------------------------- */
async function storeOrderIds(env, storeId) {
  const idxKey = "mord:" + storeId;
  const fullKey = "mordfull:" + storeId;
  const saved = await kvIndexRead(env, idxKey);
  if (saved !== null && (await env.KV.get(fullKey))) return { ids: saved, limited: false };
  const keys = await kvListSafe(env, "order:", 500);
  if (keys === null) {
    if (saved !== null) return { ids: saved, limited: false };
    return { ids: [], limited: true };
  }
  const found = [];
  for (const k of keys) {
    const o = await kvGetJson(env, k);
    if (o && (o.storeId === storeId || (o.store && o.store.id === storeId))) found.push(o.id);
  }
  const ids = Array.from(new Set([...(saved || []), ...found]));
  try {
    await kvPutJson(env, idxKey, ids);
    await env.KV.put(fullKey, "1");
  } catch (e) {}
  return { ids, limited: false };
}

function orderBelongsTo(order, merchantId) {
  return !!order && (order.storeId === merchantId || (order.store && order.store.id === merchantId));
}

function merchantOrderView(o) {
  return {
    id: o.id,
    kind: "order",
    service: o.store ? o.store.service : "",
    status: o.status,
    merchantStatus: o.merchantStatus || "new",
    merchantRejectReason: o.merchantRejectReason || "",
    payment: "cash",
    store: o.store || null,
    items: o.items || [],
    itemCount: o.itemCount || 0,
    subtotal: num(o.subtotal),
    deliveryFee: num(o.deliveryFee),
    discount: num(o.discount),
    couponCode: o.couponCode || "",
    total: num(o.total),
    note: o.note || "",
    customer: { name: (o.customer && o.customer.name) || "", phone: (o.customer && o.customer.phone) || "" },
    drop: o.drop || null,
    km: o.km || 0,
    riderId: o.riderId || "",
    rider: o.rider ? {
      name: o.rider.name || "", phone: o.rider.phone || "", vehicleType: o.rider.vehicleType || "",
      vehicleModel: o.rider.vehicleModel || "", vehicleReg: o.rider.vehicleReg || ""
    } : null,
    createdAt: o.createdAt || 0,
    updatedAt: o.updatedAt || 0,
    acceptedAt: o.acceptedAt || 0,
    pickedUpAt: o.pickedUpAt || 0,
    deliveredAt: o.deliveredAt || 0,
    cancelledAt: o.cancelledAt || 0,
    cancelBy: o.cancelBy || "",
    cancelReason: o.cancelReason || "",
    merchantAcceptedAt: o.merchantAcceptedAt || 0,
    merchantReadyAt: o.merchantReadyAt || 0
  };
}

export async function merchantOrdersList(env, url, app) {
  const status = cleanStr(url.searchParams.get("status"), 20);
  const { ids, limited } = await storeOrderIds(env, app.id);
  const orders = [];
  const stats = {
    total: 0, new: 0, accepted: 0, preparing: 0, ready: 0, rejected: 0,
    delivered: 0, cancelled: 0, active: 0
  };
  for (const id of ids) {
    const o = await kvGetJson(env, "order:" + id);
    if (!o || !orderBelongsTo(o, app.id)) continue;
    stats.total += 1;
    const ms = o.merchantStatus || "new";
    if (ms in stats) stats[ms] += 1;
    if (o.status === "delivered") stats.delivered += 1;
    else if (o.status === "cancelled" || o.status === "expired") stats.cancelled += 1;
    else stats.active += 1;
    if (status) {
      if (status === "active" && ORDER_VIEW_TERMINAL.includes(o.status)) continue;
      else if (status === "delivered" && o.status !== "delivered") continue;
      else if (status === "cancelled" && !(o.status === "cancelled" || o.status === "expired")) continue;
      else if (!["active", "delivered", "cancelled"].includes(status) && ms !== status) continue;
    }
    orders.push(o);
  }
  orders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const out = orders.slice(0, 120).map(merchantOrderView);
  const store = await getStoreState(env, app.id);
  return jres({ ok: true, orders: out, total: out.length, stats, store, limited });
}

export async function merchantOrderAction(env, req, id, app) {
  if (!isOrderId(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order || !orderBelongsTo(order, app.id)) return jres({ ok: false, error: "not_found" }, 404);
  const parsed = await readJsonLimited(req, 4 * 1024);
  if (parsed.error) return jres({ ok: false, error: "bad_request" }, 400);
  const action = String(parsed.data.action || "");
  const reason = cleanStr(parsed.data.reason, 200);
  const now = Date.now();
  const ms = order.merchantStatus || "new";
  const shopEn = (order.store && order.store.en) || "The store";
  const shopBn = (order.store && order.store.bn) || shopEn;

  if (action === "accept") {
    if (ORDER_VIEW_TERMINAL.includes(order.status) || order.status === "picked_up") {
      return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
    }
    if (ms !== "new") return jres({ ok: false, error: "invalid_status", merchantStatus: ms }, 409);
    order.merchantStatus = "accepted";
    order.merchantAcceptedAt = now;
    order.updatedAt = now;
    orderHistory(order, now, "merchant_accepted", app.id, "");
    await kvPutJson(env, "order:" + order.id, order);
    await pushNotification(env, order.notifyKey, {
      kind: "order", ref: order.id,
      title: "Order " + order.id + " confirmed by " + shopEn,
      titleBn: "অর্ডার " + order.id + " নিশ্চিত করেছে " + shopBn,
      body: "The store accepted your order and will start preparing it.",
      bodyBn: "দোকান আপনার অর্ডার গ্রহণ করেছে এবং প্রস্তুতি শুরু করবে।"
    });
  } else if (action === "preparing" || action === "ready") {
    if (ms !== "accepted" && ms !== "preparing") {
      return jres({ ok: false, error: "invalid_status", merchantStatus: ms }, 409);
    }
    if (action === "preparing" && ms === "preparing") {
      return jres({ ok: true, order: merchantOrderView(order) });
    }
    order.merchantStatus = action === "preparing" ? "preparing" : "ready";
    order.updatedAt = now;
    if (action === "ready") order.merchantReadyAt = now;
    orderHistory(order, now, action === "preparing" ? "merchant_preparing" : "merchant_ready", app.id, "");
    await kvPutJson(env, "order:" + order.id, order);
    if (action === "ready") {
      await pushNotification(env, order.notifyKey, {
        kind: "order", ref: order.id,
        title: "Order " + order.id + " is ready",
        titleBn: "অর্ডার " + order.id + " প্রস্তুত",
        body: "Your order is packed and waiting for the rider at " + shopEn + ".",
        bodyBn: "আপনার অর্ডার প্যাক করা হয়েছে এবং " + shopBn + "-এ রাইডারের জন্য অপেক্ষা করছে।"
      });
      if (order.riderId) {
        await sendRiderPush(env, order.riderId, {
          kind: "order", ref: order.id,
          title: "Order " + order.id + " is ready at the store",
          titleBn: "অর্ডার " + order.id + " দোকানে প্রস্তুত",
          body: shopEn + " has packed the order. Head to the pickup point.",
          bodyBn: shopBn + " অর্ডারটি প্যাক করে রেখেছে। পিকআপ পয়েন্টে যান।"
        }).catch(() => null);
      }
    }
  } else if (action === "reject") {
    if (order.status === "picked_up" || ORDER_VIEW_TERMINAL.includes(order.status)) {
      return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
    }
    if (ms === "rejected") return jres({ ok: false, error: "invalid_status", merchantStatus: ms }, 409);
    if (reason.length < 2) return jres({ ok: false, error: "reason_required" }, 400);
    const oldRider = order.riderId || "";
    order.merchantStatus = "rejected";
    order.merchantRejectReason = reason;
    order.status = "cancelled";
    order.cancelBy = "merchant";
    order.cancelReason = "merchant_rejected";
    order.cancelledAt = now;
    order.updatedAt = now;
    orderHistory(order, now, "merchant_rejected", app.id, reason);
    await kvPutJson(env, "order:" + order.id, order);
    await kvIndexRemoveSafe(env, "open:orders", order.id);
    if (oldRider) await clearActive(env, oldRider, order.id);
    try { await env.KV.delete("trk:" + order.id); } catch (e) {}
    await pushNotification(env, order.notifyKey, {
      kind: "order", ref: order.id,
      title: "Order " + order.id + " cancelled by the store",
      titleBn: "দোকান অর্ডার " + order.id + " বাতিল করেছে",
      body: shopEn + " could not accept your order: " + reason + ". No cash was charged.",
      bodyBn: shopBn + " আপনার অর্ডারটি নিতে পারেনি: " + reason + "। কোনো টাকা কাটা হয়নি।"
    });
    if (oldRider) {
      await sendRiderPush(env, oldRider, {
        kind: "order", ref: order.id,
        title: "Order " + order.id + " was cancelled",
        titleBn: "অর্ডার " + order.id + " বাতিল হয়েছে",
        body: shopEn + " cancelled this order: " + reason,
        bodyBn: shopBn + " এই অর্ডারটি বাতিল করেছে: " + reason
      }).catch(() => null);
    }
  } else {
    return jres({ ok: false, error: "invalid_action" }, 400);
  }
  return jres({ ok: true, order: merchantOrderView(order) });
}

/* Kept local so this module does not depend on orders.mjs internals. */
async function kvIndexRemoveSafe(env, key, id) {
  try {
    const cur = await kvIndexRead(env, key);
    if (!cur || !cur.includes(id)) return;
    const next = cur.filter((x) => x !== id);
    if (next.length) await kvPutJson(env, key, next);
    else await env.KV.delete(key);
  } catch (e) {}
}

/* ----------------------------- store availability ------------------------- */
export async function merchantStoreGet(env, app) {
  return jres({ ok: true, store: await getStoreState(env, app.id) });
}

export async function merchantStoreUpdate(env, req, app) {
  if (app.status !== "approved") return jres({ ok: false, error: "not_approved" }, 403);
  const parsed = await readJsonLimited(req, 4 * 1024);
  if (parsed.error) return jres({ ok: false, error: "bad_request" }, 400);
  const r = await applyStoreAction(env, app.id, parsed.data);
  if (r.error) return jres({ ok: false, error: r.error }, 400);
  return jres({ ok: true, store: r.state });
}

/* --------------------------------- insights ------------------------------- */
function dayKeyBst(ts) {
  return new Date(ts + 6 * 3600000).toISOString().slice(0, 10);
}

async function merchantCommissionPct(env, app) {
  const category = String((app.data && app.data.category) || "other").toLowerCase();
  const fees = await kvGetJson(env, "fees:v1");
  return merchantCommissionPctFor(fees, category);
}

export async function merchantInsights(env, url, app) {
  const days = Math.max(1, Math.min(90, parseInt(url.searchParams.get("days") || "7", 10) || 7));
  const now = Date.now();
  const from = dayStartBst(now - (days - 1) * 86400000);
  const { ids, limited } = await storeOrderIds(env, app.id);
  const pct = await merchantCommissionPct(env, app);
  const stats = {
    ordersPlaced: 0, deliveredOrders: 0, cancelledOrders: 0, grossSales: 0,
    commissionEstimate: 0, netEstimate: 0, avgOrderValue: 0, itemsSold: 0,
    deliveryFees: 0, discounts: 0
  };
  const byDayMap = new Map();
  for (let i = 0; i < days; i++) {
    byDayMap.set(dayKeyBst(from + i * 86400000 + 12 * 3600000), { date: dayKeyBst(from + i * 86400000 + 12 * 3600000), orders: 0, sales: 0 });
  }
  const busyHours = new Array(24).fill(0);
  const items = new Map();
  for (const id of ids) {
    const o = await kvGetJson(env, "order:" + id);
    if (!o || !orderBelongsTo(o, app.id)) continue;
    if ((o.createdAt || 0) >= from) stats.ordersPlaced += 1;
    if (o.status === "cancelled" && (o.cancelledAt || o.updatedAt || o.createdAt || 0) >= from) stats.cancelledOrders += 1;
    if (o.status !== "delivered") continue;
    const at = o.deliveredAt || o.updatedAt || o.createdAt || 0;
    if (at < from) continue;
    const subtotal = num(o.subtotal);
    stats.deliveredOrders += 1;
    stats.grossSales += subtotal;
    stats.deliveryFees += num(o.deliveryFee);
    stats.discounts += num(o.discount);
    stats.itemsSold += num(o.itemCount);
    const commission = Number.isFinite(Number(o.merchantCommission)) && o.merchantCommission !== undefined
      ? Number(o.merchantCommission) : Math.round((subtotal * pct) / 100);
    stats.commissionEstimate += commission;
    const key = dayKeyBst(at);
    const day = byDayMap.get(key);
    if (day) { day.orders += 1; day.sales += subtotal; }
    const hour = new Date(at + 6 * 3600000).getUTCHours();
    busyHours[hour] += 1;
    for (const it of o.items || []) {
      const nameEn = it.nameEn || "";
      const nameBn = it.nameBn || nameEn;
      const ik = it.productId || nameEn;
      const cur = items.get(ik) || { productId: it.productId || "", nameEn, nameBn, qty: 0, sales: 0 };
      cur.qty += num(it.qty);
      cur.sales += num(it.lineTotal);
      items.set(ik, cur);
    }
  }
  stats.netEstimate = stats.grossSales - stats.commissionEstimate;
  stats.avgOrderValue = stats.deliveredOrders ? Math.round(stats.grossSales / stats.deliveredOrders) : 0;
  const topItems = Array.from(items.values()).sort((a, b) => b.qty - a.qty || b.sales - a.sales).slice(0, 8);
  return jres({
    ok: true, days, from, to: now, limited, commissionPct: pct,
    stats, byDay: Array.from(byDayMap.values()), busyHours, topItems
  });
}

/* --------------------------------- payouts -------------------------------- */
/* Mirrors DEFAULT_FEES payout fields in partners.mjs so payouts work before
 * an admin saves the fee schedule for the first time. */
const PAYOUT_DEFAULTS = { payoutFeeBdt: 10, payoutFeePct: 0, minPayoutBdt: 100 };
function payoutConfig(feesRaw, type) {
  const src = (feesRaw && feesRaw[type]) || {};
  const clampPct = Math.max(0, Math.min(20, num(src.payoutFeePct, PAYOUT_DEFAULTS.payoutFeePct)));
  return {
    payoutFeeBdt: Math.max(0, Math.round(num(src.payoutFeeBdt, PAYOUT_DEFAULTS.payoutFeeBdt))),
    payoutFeePct: clampPct,
    minPayoutBdt: Math.max(0, Math.round(num(src.minPayoutBdt, PAYOUT_DEFAULTS.minPayoutBdt))),
    scheduleEn: String(src.payoutScheduleEn || ""),
    scheduleBn: String(src.payoutScheduleBn || "")
  };
}

function payoutFeeFor(config, amount) {
  return Math.max(0, Math.round(config.payoutFeeBdt + (amount * config.payoutFeePct) / 100));
}

async function partnerPayouts(env, partnerId) {
  const ids = (await kvIndexRead(env, "ppayouts:" + partnerId)) || [];
  const out = [];
  for (const id of ids) {
    const p = await kvGetJson(env, "payout:" + id);
    if (p && p.partnerId === partnerId) out.push(p);
  }
  out.sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0));
  return out;
}

function reservedOf(payouts) {
  return payouts.reduce((s, p) => s + ((p.status === "pending" || p.status === "approved") ? num(p.amount) : 0), 0);
}

async function payoutSummary(env, app) {
  const feesRaw = await kvGetJson(env, "fees:v1");
  const ledger = await ledgerEntries(env, app.id);
  const payouts = await partnerPayouts(env, app.id);
  const reserved = reservedOf(payouts);
  const config = payoutConfig(feesRaw, app.type);
  return {
    ok: true,
    balance: ledger.balance,
    reserved,
    available: Math.max(0, ledger.balance - reserved),
    payouts,
    config,
    account: (app.data && app.data.account) || null,
    feesUpdatedAt: (feesRaw && feesRaw.updatedAt) || 0
  };
}

export async function partnerPayoutsList(env, app) {
  return jres(await payoutSummary(env, app));
}

export async function partnerPayoutRequest(env, req, app) {
  if (app.status !== "approved") return jres({ ok: false, error: "not_approved" }, 403);
  const settings = await getSettings(env);
  if (!settings.features.payouts) return jres({ ok: false, error: "payouts_disabled" }, 403);
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: "bad_request" }, 400);
  const amount = Number(parsed.data.amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) {
    return jres({ ok: false, error: "invalid_amount" }, 400);
  }
  const acc = app.data && app.data.account;
  if (!acc || !acc.method || !acc.name || !acc.number || (acc.method === "bank" && !acc.bankName)) {
    return jres({ ok: false, error: "account_missing" }, 400);
  }
  const feesRaw = await kvGetJson(env, "fees:v1");
  const config = payoutConfig(feesRaw, app.type);
  if (amount < config.minPayoutBdt) return jres({ ok: false, error: "below_minimum", minPayoutBdt: config.minPayoutBdt }, 400);
  const fee = payoutFeeFor(config, amount);
  const netAmount = amount - fee;
  if (netAmount < 1) return jres({ ok: false, error: "invalid_amount" }, 400);
  const ledger = await ledgerEntries(env, app.id);
  const existing = await partnerPayouts(env, app.id);
  const reserved = reservedOf(existing);
  const available = ledger.balance - reserved;
  if (amount > available) {
    return jres({ ok: false, error: "insufficient_balance", available: Math.max(0, available) }, 409);
  }
  const now = Date.now();
  const id = "PO-" + randomHex(4).toUpperCase();
  const d = app.data || {};
  const rec = {
    id, partnerId: app.id, partnerType: app.type,
    partnerName: app.type === "merchant" ? (d.shopName || "") : (d.fullName || ""),
    partnerPhone: d.phone || "",
    amount, fee, netAmount,
    method: acc.method, accountName: acc.name, accountNumber: acc.number, bankName: acc.bankName || "",
    status: "pending", requestedAt: now, decidedAt: 0, decidedBy: "", adminNote: "", paidAt: 0
  };
  await kvPutJson(env, "payout:" + id, rec);
  await kvIndexAdd(env, "payouts:all", id);
  await kvIndexAdd(env, "ppayouts:" + app.id, id);
  const summary = await payoutSummary(env, app);
  return jres({ ok: true, payout: rec, ...summary });
}

function payoutPublic(p) {
  return {
    id: p.id, partnerId: p.partnerId, partnerType: p.partnerType, partnerName: p.partnerName || "",
    partnerPhone: p.partnerPhone || "", amount: num(p.amount), fee: num(p.fee), netAmount: num(p.netAmount),
    method: p.method || "", accountName: p.accountName || "", accountNumber: p.accountNumber || "",
    bankName: p.bankName || "", status: p.status || "pending", requestedAt: p.requestedAt || 0,
    decidedAt: p.decidedAt || 0, decidedBy: p.decidedBy || "", adminNote: p.adminNote || "", paidAt: p.paidAt || 0
  };
}

async function allPayouts(env) {
  let ids = await kvIndexRead(env, "payouts:all");
  let limited = false;
  if (ids === null) {
    const keys = await kvListSafe(env, "payout:", 500);
    if (keys === null) {
      ids = [];
      limited = true;
    } else {
      ids = keys.map((k) => k.slice("payout:".length)).filter((id) => PAYOUT_ID_RE.test(id));
      try { await kvPutJson(env, "payouts:all", ids); } catch (e) {}
    }
  }
  const out = [];
  for (const id of ids) {
    const p = await kvGetJson(env, "payout:" + id);
    if (p) out.push(p);
  }
  out.sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0));
  return { payouts: out, limited };
}

async function appendLedgerEntry(env, partnerId, { type, amount, title, note, ref, by }) {
  const at = Date.now();
  const id = String(at).padStart(14, "0") + "-" + randomHex(3);
  const rec = { id, partnerId, type, amount, title, note: note || "", ref: ref || "", at, by: by || "admin" };
  await kvPutJson(env, "ledger:" + partnerId + ":" + id, rec);
  await kvIndexAdd(env, "ledgeridx:" + partnerId, id);
  return rec;
}

/* ------------------------------- admin side ------------------------------- */
async function approvedRiders(env) {
  let ids = await kvIndexRead(env, "papps:all");
  if (ids === null) {
    const keys = await kvListSafe(env, "papp:", 500);
    if (keys !== null) {
      ids = keys.map((k) => k.slice("papp:".length));
      try { await kvPutJson(env, "papps:all", ids); } catch (e) {}
    } else ids = [];
  }
  const now = Date.now();
  const out = [];
  for (const id of ids) {
    if (!/^R-[A-F0-9]{6}$/.test(id)) continue;
    const app = await kvGetJson(env, "papp:" + id);
    if (!app || app.type !== "rider" || app.status !== "approved") continue;
    const st = await kvGetJson(env, "rider:state:" + id);
    const online = !!(st && st.online && now - (st.at || 0) < 120000);
    const cur = await activeRecordFor(env, id);
    const d = app.data || {};
    out.push({
      id, name: d.fullName || "", phone: d.phone || "", vehicleType: d.vehicleType || "",
      vehicleModel: d.vehicleModel || "", vehicleReg: d.vehicleReg || "",
      online, busy: !!cur, activeId: cur ? cur.record.id : ""
    });
  }
  out.sort((a, b) => Number(b.online) - Number(a.online) || Number(a.busy) - Number(b.busy) || a.name.localeCompare(b.name));
  return out;
}

function adminOrderView(o) {
  const v = customerOrderView(o, null);
  delete v.deliveryOtp;
  return Object.assign(v, {
    riderId: o.riderId || "", commissionPct: o.commissionPct || 0,
    commission: Number(o.commission) || 0, riderEarning: Number(o.riderEarning) || 0,
    history: o.history || [], merchantStatus: o.merchantStatus || "new",
    merchantRejectReason: o.merchantRejectReason || ""
  });
}

function adminBy(ctx) {
  return (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || (ctx && ctx.by) || "admin";
}

async function adminAssignOrder(env, req, id, ctx) {
  if (!isOrderId(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  if (!ASSIGNABLE.includes(order.status)) {
    return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
  }
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: "bad_request" }, 400);
  const riderId = String(parsed.data.riderId || "").trim().toUpperCase();
  if (!/^R-[A-F0-9]{6}$/.test(riderId)) return jres({ ok: false, error: "invalid_rider" }, 400);
  const riderApp = await kvGetJson(env, "papp:" + riderId);
  if (!riderApp || riderApp.type !== "rider") return jres({ ok: false, error: "not_found" }, 404);
  if (riderApp.status !== "approved") return jres({ ok: false, error: "rider_not_approved" }, 409);
  if (order.riderId === riderId) return jres({ ok: false, error: "already_assigned" }, 409);
  const cur = await activeRecordFor(env, riderId);
  if (cur && cur.record.id !== order.id) {
    return jres({ ok: false, error: "rider_busy", activeId: cur.record.id }, 409);
  }
  const oldRider = order.riderId || "";
  const origin = new URL(req.url).origin;
  const fees = await riderFees(env);
  const pct = await effectivePartnerPct(env, riderId, Number(fees.deliveryCommissionPct) || 0, "rider");
  const commission = Math.round((num(order.deliveryFee) * pct) / 100);
  const d = riderApp.data || {};
  const now = Date.now();
  if (oldRider && oldRider !== riderId) await clearActive(env, oldRider, order.id);
  order.status = "accepted";
  order.riderId = riderId;
  order.rider = {
    name: d.fullName || "Rider",
    phone: d.phone || "",
    vehicleType: d.vehicleType || "",
    vehicleModel: d.vehicleModel || "",
    vehicleReg: d.vehicleReg || "",
    vehiclePhotoUrl: d.vehiclePhoto ? origin + "/v1/media/" + d.vehiclePhoto : null,
    rating: await riderRating(env, riderId),
    trips: await riderTripsCount(env, riderId)
  };
  // riderRating returns { rating, count } — keep the numeric rating in the snapshot.
  if (order.rider.rating && typeof order.rider.rating === "object") order.rider.rating = order.rider.rating.rating;
  order.commissionPct = pct;
  order.commission = commission;
  order.riderEarning = num(order.deliveryFee) - commission;
  order.acceptedAt = now;
  order.arrivedAt = 0;
  order.updatedAt = now;
  orderHistory(order, now, "assigned", "admin:" + adminBy(ctx), oldRider ? "reassigned from " + oldRider : "manual assignment");
  await kvPutJson(env, "order:" + order.id, order);
  await kvIndexRemoveSafe(env, "open:orders", order.id);
  await env.KV.put("rider:active:" + riderId, order.id);
  await kvPutJson(env, "rtrip:" + riderId + ":" + String(order.createdAt).padStart(14, "0") + "-" + order.id, order.id);
  await kvIndexAdd(env, "rtrips:" + riderId, order.id);
  const custom = order.service === "custom" || (order.store && order.store.service === "custom");
  const storeEn = (order.store && order.store.en) || "the store";
  const storeBn = (order.store && order.store.bn) || storeEn;
  await pushNotification(env, order.notifyKey, {
    kind: "order", ref: order.id,
    title: "Rider assigned to " + order.id,
    titleBn: "অর্ডার " + order.id + "-এ রাইডার নিয়োগ হয়েছে",
    body: (order.rider.name || "A rider") + " is heading to " + storeEn + " to collect your order.",
    bodyBn: (order.rider.name || "রাইডার") + " আপনার অর্ডার নিতে " + storeBn + "-এ যাচ্ছেন।"
  });
  await sendRiderPush(env, riderId, {
    kind: "order", ref: order.id,
    title: "Order " + order.id + " assigned to you",
    titleBn: "অর্ডার " + order.id + " আপনাকে দেওয়া হয়েছে",
    body: (custom ? "Custom order" : storeEn) + " — collect " + num(order.total) + " BDT (cash). Open the app to start.",
    bodyBn: (custom ? "কাস্টম অর্ডার" : storeBn) + " — ক্যাশ " + num(order.total) + " টাকা নিতে হবে। শুরু করতে অ্যাপ খুলুন।"
  }).catch(() => null);
  if (ctx.log) {
    try { await ctx.log("order.assigned", { id: order.id, riderId, from: oldRider, total: order.total }); } catch (e) {}
  }
  return jres({ ok: true, order: adminOrderView(order) });
}

async function adminEditOrder(env, req, id, ctx) {
  if (!isOrderId(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  const parsed = await readJsonLimited(req, 4096);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const b = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const oldC = order.customer || {};
  const name = b.customerName !== undefined ? cleanStr(b.customerName, 60) : String(oldC.name || "");
  let phone = String(oldC.phone || "");
  if (b.customerPhone !== undefined) {
    let d = digits(b.customerPhone);
    if (d.length === 11 && d.startsWith("01")) d = "880" + d.slice(1);
    else if (d.length === 10 && d.startsWith("1")) d = "880" + d;
    phone = d ? "+" + d : "";
  }
  const note = b.note !== undefined ? cleanStr(b.note, 240) : String(order.note || "");
  const dropLabel = b.dropLabel !== undefined ? cleanStr(b.dropLabel, 120) : String((order.drop && order.drop.label) || "");
  if (name.length < 2) return jres({ ok: false, error: "invalid_name" }, 400);
  if (b.customerPhone !== undefined && !phone) return jres({ ok: false, error: "invalid_phone" }, 400);
  if (phone && !/^\+\d{8,15}$/.test(phone)) return jres({ ok: false, error: "invalid_phone" }, 400);
  const now = Date.now();
  const before = { name: oldC.name || "", phone: oldC.phone || "", note: order.note || "", dropLabel: (order.drop && order.drop.label) || "" };
  order.customer = Object.assign({}, oldC, { name, phone });
  if (order.drop && dropLabel) order.drop = Object.assign({}, order.drop, { label: dropLabel });
  order.note = note;
  order.updatedAt = now;
  orderHistory(order, now, "edited", "admin:" + adminBy(ctx), "contact/details updated by admin");
  await kvPutJson(env, "order:" + order.id, order);
  if (order.notifyKey) {
    await pushNotification(env, order.notifyKey, {
      kind: "order", ref: order.id,
      title: "Order " + order.id + " details updated",
      titleBn: "অর্ডার " + order.id + " এর তথ্য হালনাগাদ হয়েছে",
      body: "Support updated your order contact or delivery note. Please check the order screen.",
      bodyBn: "সাপোর্ট আপনার অর্ডারের যোগাযোগ বা ডেলিভারি নোট হালনাগাদ করেছে। অর্ডার স্ক্রিনে দেখুন।"
    }).catch(() => null);
  }
  if (ctx.log) {
    try { await ctx.log("order.edited", { id: order.id, before, name, phone, dropLabel, note }); } catch (e) {}
  }
  return jres({ ok: true, order: adminOrderView(order) });
}

async function adminCancelOrder(env, req, id, ctx) {
  if (!isOrderId(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  if (!ASSIGNABLE.includes(order.status)) {
    return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
  }
  const parsed = await readJsonLimited(req, 1024);
  if (parsed.error) return jres({ ok: false, error: "bad_request" }, 400);
  const reason = cleanStr(parsed.data.reason, 200);
  if (reason.length < 2) return jres({ ok: false, error: "reason_required" }, 400);
  const oldRider = order.riderId || "";
  const now = Date.now();
  order.status = "cancelled";
  order.cancelBy = "admin";
  order.cancelReason = reason;
  order.cancelledAt = now;
  order.updatedAt = now;
  orderHistory(order, now, "cancelled", "admin:" + adminBy(ctx), reason);
  await kvPutJson(env, "order:" + order.id, order);
  await kvIndexRemoveSafe(env, "open:orders", order.id);
  if (oldRider) {
    await clearActive(env, oldRider, order.id);
    await sendRiderPush(env, oldRider, {
      kind: "order", ref: order.id,
      title: "Order " + order.id + " was cancelled by support",
      titleBn: "সাপোর্ট অর্ডার " + order.id + " বাতিল করেছে",
      body: reason, bodyBn: reason
    }).catch(() => null);
  }
  try { await env.KV.delete("trk:" + order.id); } catch (e) {}
  await pushNotification(env, order.notifyKey, {
    kind: "order", ref: order.id,
    title: "Order " + order.id + " cancelled",
    titleBn: "অর্ডার " + order.id + " বাতিল হয়েছে",
    body: "Meera Foodi support cancelled your order: " + reason + ". No cash was charged.",
    bodyBn: "মীরা ফুডি সাপোর্ট আপনার অর্ডারটি বাতিল করেছে: " + reason + "। কোনো টাকা কাটা হয়নি।"
  });
  if (ctx.log) {
    try { await ctx.log("order.cancelled", { id: order.id, riderId: oldRider, reason }); } catch (e) {}
  }
  return jres({ ok: true, order: adminOrderView(order) });
}

async function adminMessageCustomer(env, req, id, ctx) {
  if (!isOrderId(id)) return jres({ ok: false, error: "not_found" }, 404);
  const order = await kvGetJson(env, "order:" + id);
  if (!order) return jres({ ok: false, error: "not_found" }, 404);
  if (PAID_DONE.includes(order.status)) {
    return jres({ ok: false, error: "invalid_status", status: order.status }, 409);
  }
  const parsed = await readJsonLimited(req, 2 * 1024);
  if (parsed.error) return jres({ ok: false, error: "bad_request" }, 400);
  const text = cleanStr(parsed.data.text, 400);
  if (text.length < 2) return jres({ ok: false, error: "message_required" }, 400);
  if (!order.notifyKey) return jres({ ok: false, error: "customer_unreachable" }, 409);
  const rec = await pushNotification(env, order.notifyKey, {
    kind: "order", ref: order.id,
    title: "Message from Meera Foodi about " + order.id,
    titleBn: "মীরা ফুডি থেকে " + order.id + " সম্পর্কে বার্তা",
    body: text, bodyBn: text
  });
  if (!rec) return jres({ ok: false, error: "customer_unreachable" }, 409);
  if (ctx.log) {
    try { await ctx.log("order.message", { id: order.id, length: text.length }); } catch (e) {}
  }
  return jres({ ok: true, id: order.id, at: rec.at });
}

async function adminPayoutDecision(env, req, id, ctx) {
  if (!PAYOUT_ID_RE.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  const p = await kvGetJson(env, "payout:" + id);
  if (!p) return jres({ ok: false, error: "not_found" }, 404);
  const parsed = await readJsonLimited(req, 2 * 1024);
  if (parsed.error) return jres({ ok: false, error: "bad_request" }, 400);
  const decision = String(parsed.data.decision || "");
  const note = cleanStr(parsed.data.note, 240);
  const now = Date.now();
  const by = adminBy(ctx);
  if (decision === "approve") {
    if (p.status !== "pending") return jres({ ok: false, error: "invalid_status", status: p.status }, 409);
    p.status = "approved";
    p.decidedAt = now;
    p.decidedBy = by;
    if (note) p.adminNote = note;
    await kvPutJson(env, "payout:" + id, p);
    if (ctx.log) { try { await ctx.log("payout.approved", { id, partnerId: p.partnerId, amount: p.amount }); } catch (e) {} }
    return jres({ ok: true, payout: payoutPublic(p) });
  }
  if (decision === "paid") {
    if (p.status !== "approved") return jres({ ok: false, error: "invalid_status", status: p.status }, 409);
    const last4 = String(p.accountNumber || "").replace(/\s/g, "").slice(-4);
    // The partner received netAmount (amount - fee); both parts together remove
    // the gross `amount` from the ledger balance.
    const net = Math.max(0, num(p.amount) - num(p.fee));
    await appendLedgerEntry(env, p.partnerId, {
      type: "payout", amount: -net, title: "Payout " + p.id,
      note: "Sent " + net + " BDT to " + p.method + " " + last4 + " · " + (p.accountName || ""), ref: p.id, by
    });
    if (num(p.fee) > 0) {
      await appendLedgerEntry(env, p.partnerId, {
        type: "fee", amount: -num(p.fee), title: "Payout fee " + p.id,
        note: "Fee for " + p.id + " (" + p.method + " " + last4 + ")", ref: p.id, by
      });
    }
    p.status = "paid";
    p.paidAt = now;
    p.decidedAt = now;
    p.decidedBy = by;
    if (note) p.adminNote = note;
    await kvPutJson(env, "payout:" + id, p);
    if (ctx.log) { try { await ctx.log("payout.paid", { id, partnerId: p.partnerId, amount: p.amount, fee: p.fee }); } catch (e) {} }
    return jres({ ok: true, payout: payoutPublic(p) });
  }
  if (decision === "reject") {
    if (p.status !== "pending" && p.status !== "approved") return jres({ ok: false, error: "invalid_status", status: p.status }, 409);
    if (note.length < 2) return jres({ ok: false, error: "note_required" }, 400);
    p.status = "rejected";
    p.decidedAt = now;
    p.decidedBy = by;
    p.adminNote = note;
    await kvPutJson(env, "payout:" + id, p);
    if (ctx.log) { try { await ctx.log("payout.rejected", { id, partnerId: p.partnerId, amount: p.amount, note }); } catch (e) {} }
    return jres({ ok: true, payout: payoutPublic(p) });
  }
  return jres({ ok: false, error: "invalid_decision" }, 400);
}

export async function handleMerchantAdmin(env, req, p, method, url, ctx) {
  ctx = ctx || {};
  if (method === "GET" && p === "/v1/admin/ops/riders") {
    const riders = await approvedRiders(env);
    return jres({ ok: true, riders, total: riders.length });
  }
  let m = /^\/v1\/admin\/ops\/orders\/([A-Za-z0-9-]{4,40})\/(assign|cancel|message|edit)$/.exec(p);
  if (m && method === "POST") {
    const id = m[1].toUpperCase();
    if (m[2] === "assign") return adminAssignOrder(env, req, id, ctx);
    if (m[2] === "cancel") return adminCancelOrder(env, req, id, ctx);
    if (m[2] === "edit") return adminEditOrder(env, req, id, ctx);
    return adminMessageCustomer(env, req, id, ctx);
  }
  if (method === "GET" && p === "/v1/admin/ops/payouts") {
    const status = cleanStr(url.searchParams.get("status"), 20);
    const { payouts, limited } = await allPayouts(env);
    const stats = { total: 0, pending: 0, approved: 0, paid: 0, rejected: 0, pendingAmount: 0, paidAmount: 0 };
    for (const x of payouts) {
      stats.total += 1;
      if (x.status in stats) stats[x.status] += 1;
      if (x.status === "pending" || x.status === "approved") stats.pendingAmount += num(x.amount);
      if (x.status === "paid") stats.paidAmount += num(x.amount);
    }
    const list = payouts.filter((x) => !status || x.status === status).slice(0, 200).map(payoutPublic);
    return jres({ ok: true, payouts: list, total: list.length, stats, limited });
  }
  m = /^\/v1\/admin\/ops\/payouts\/(PO-[A-F0-9]{8})\/decision$/.exec(p);
  if (m && method === "POST") return adminPayoutDecision(env, req, m[1], ctx);
  return null;
}
