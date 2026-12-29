import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleRequest, signToken } from "../src/app.mjs";

function makeKV() {
  const m = new Map();
  return {
    async get(k) { const v = m.get(k); if (!v) return null; if (v.exp && v.exp < Date.now()) { m.delete(k); return null; } return v.val; },
    async put(k, v, opts) { m.set(k, { val: String(v), exp: opts && opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : 0 }); },
    async delete(k) { m.delete(k); },
    async list(opts) {
      const prefix = (opts && opts.prefix) || "";
      const keys = [];
      for (const [k, v] of m) {
        if (v.exp && v.exp < Date.now()) continue;
        if (k.startsWith(prefix)) keys.push({ name: k });
      }
      keys.sort((a, b) => a.name.localeCompare(b.name));
      return { keys, list_complete: true };
    }
  };
}

const SECRET = "test-token-secret-0123456789";
const ADMIN_HOST = "mfc-test-7k2q.meerafoodi.xyz";
const ADMIN_ORIGIN = "https://" + ADMIN_HOST;
const WEB_ORIGIN = "https://meerafoodi.xyz";

async function makeEnv() {
  const env = { KV: makeKV(), TOKEN_SECRET: SECRET, ADMIN_HOST, ADMIN_BOOTSTRAP_TOKEN: "bootstrap-secret-for-tests" };
  const admin = { id: "adm_test01", role: "super_admin", createdAt: Date.now(), passkeys: [], totp: { secret: "AAAA", confirmedAt: Date.now() } };
  await env.KV.put("adm:user", JSON.stringify(admin));
  const now = Math.floor(Date.now() / 1000);
  const jti = "testjti";
  const payload = { typ: "admin_session", jti, sub: admin.id, role: "super_admin", amr: ["totp"], iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  await env.KV.put("adm:sess:" + jti, JSON.stringify({ adminId: admin.id, role: "super_admin", method: "totp", iat: now, exp: now + 3600 }));
  env._adminToken = body + "." + sig;
  return env;
}

async function call(env, method, path, body, opts = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": opts.ip || "203.0.113.9" };
  if (opts.origin !== null) headers.Origin = opts.origin || WEB_ORIGIN;
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  const res = await handleRequest(new Request("https://api.meerafoodi.xyz" + path, {
    method, headers, body: body === undefined || body === null ? undefined : JSON.stringify(body)
  }), env);
  return res;
}
async function j(env, method, path, body, opts) { return (await call(env, method, path, body, opts)).json(); }
function adminCall(env, method, path, body) {
  return j(env, method, path, body, { origin: ADMIN_ORIGIN, token: env._adminToken });
}

const TINY_JPG = "data:image/jpeg;base64," + Buffer.alloc(300, 7).toString("base64");
async function upload(env) {
  const r = await j(env, "POST", "/v1/partner/media", { dataUrl: TINY_JPG });
  assert.equal(r.ok, true);
  return r.id;
}
async function applyRider(env, over = {}) {
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(await upload(env));
  const data = Object.assign({
    fullName: "Karim Mia", phone: "01712345678", nidNumber: "1990123456789",
    nidFront: ids[0], nidBack: ids[1], licenceNumber: "DK-123456", licencePhoto: ids[2],
    vehicleType: "bike", vehicleModel: "Bajaj Pulsar 150", vehicleReg: "Dhaka Metro-HA-12-3456", vehiclePhoto: ids[3],
    selfiePhoto: ids[4], faceReadyAt: "2026-12-29T10:30",
    presentAddress: { areaId: "dhanmondi", line: "House 12, Road 5, Dhanmondi" },
    permanentAddress: { areaId: "mirpur", line: "House 4, Block C, Mirpur" },
    account: { method: "bkash", name: "Karim Mia", number: "01712345678" },
    agreeTerms: true, email: "karim.rider@gmail.com"
  }, over);
  return j(env, "POST", "/v1/partner/apply", { type: "rider", data });
}

async function approvedRider(env, over = {}) {
  const data = Object.assign({
    fullName: "Karim Mia", phone: "01712345678", nidNumber: "1990123456789",
    email: "karim.rider@gmail.com", vehicleType: "bike"
  }, over);
  const applied = await applyRider(env, data);
  assert.equal(applied.ok, true, "apply failed: " + JSON.stringify(applied));
  const dec = await adminCall(env, "POST", "/v1/admin/ops/partners/" + applied.application.id + "/decision", { decision: "approve", note: "ok" });
  assert.equal(dec.ok, true, "decision failed: " + JSON.stringify(dec));
  const token = await signToken(env, { kind: "sms", target: "+880" + data.phone.slice(1), iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 });
  const login = await j(env, "POST", "/v1/rider/login", { loginToken: token });
  assert.equal(login.ok, true, "rider login failed: " + JSON.stringify(login));
  return login;
}

function orderBody(over = {}) {
  return Object.assign({
    storeId: "meera-kitchen",
    items: [{ productId: "mk-1", variant: 1, qty: 2 }],
    delivery: { name: "Home", label: "House 12, Road 5, Dhanmondi", lat: 23.7461, lng: 90.3742 },
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    note: "No onion"
  }, over);
}

test("order creation validates input and computes the bill from the server catalog", async () => {
  const env = await makeEnv();
  let r = await j(env, "POST", "/v1/orders", orderBody({ storeId: "nope" }));
  assert.equal(r.error, "invalid_store");
  r = await j(env, "POST", "/v1/orders", orderBody({ items: [] }));
  assert.equal(r.error, "invalid_items");
  r = await j(env, "POST", "/v1/orders", orderBody({ items: [{ productId: "fb-2", qty: 1 }] }));
  assert.equal(r.error, "invalid_item");
  r = await j(env, "POST", "/v1/orders", orderBody({ items: [{ productId: "mk-1", variant: 5, qty: 1 }] }));
  assert.equal(r.error, "invalid_variant");
  r = await j(env, "POST", "/v1/orders", orderBody({ items: [{ productId: "mk-1", variant: 0, qty: 0 }] }));
  assert.equal(r.error, "invalid_qty");
  r = await j(env, "POST", "/v1/orders", orderBody({ customer: { name: "R", phone: "01812345678" } }));
  assert.equal(r.error, "invalid_customer_name");
  r = await j(env, "POST", "/v1/orders", orderBody({ customer: { name: "Rahim", phone: "123" } }));
  assert.equal(r.error, "invalid_phone");
  r = await j(env, "POST", "/v1/orders", orderBody({ delivery: { name: "X", lat: 51.5, lng: -0.12 } }));
  assert.equal(r.error, "outside_bd");

  // Client-sent prices are ignored: 2 x (320 + 160) + 40 delivery = 1000.
  r = await j(env, "POST", "/v1/orders", orderBody({ subtotal: 1, deliveryFee: 1, total: 2 }));
  assert.equal(r.ok, true);
  const o = r.order;
  assert.match(o.id, /^OD-[A-F0-9]{10}$/);
  assert.equal(o.kind, "order");
  assert.equal(o.service, "food");
  assert.equal(o.status, "searching");
  assert.equal(o.payment, "cash");
  assert.equal(o.items.length, 1);
  assert.equal(o.items[0].unitPrice, 480);
  assert.equal(o.items[0].variantEn, "Large");
  assert.equal(o.items[0].lineTotal, 960);
  assert.equal(o.itemCount, 2);
  assert.equal(o.subtotal, 960);
  assert.equal(o.deliveryFee, 40);
  assert.equal(o.total, 1000);
  assert.equal(o.store.id, "meera-kitchen");
  assert.equal(o.pickup.lat, 23.7461);
  assert.match(o.deliveryOtp, /^\d{4}$/);
  assert.equal(o.rider, null);

  // Duplicate lines for the same product + variant merge.
  r = await j(env, "POST", "/v1/orders", orderBody({
    items: [{ productId: "mk-1", variant: 0, qty: 1 }, { productId: "mk-1", variant: 0, qty: 2 }]
  }));
  assert.equal(r.ok, true);
  assert.equal(r.order.items.length, 1);
  assert.equal(r.order.items[0].qty, 3);
  assert.equal(r.order.subtotal, 960);

  // Negative variant delta is honoured (ms-1 500 g = 420 - 210 = 210).
  r = await j(env, "POST", "/v1/orders", orderBody({
    storeId: "meera-sweets", items: [{ productId: "ms-1", variant: 1, qty: 1 }]
  }));
  assert.equal(r.ok, true);
  assert.equal(r.order.items[0].unitPrice, 210);
  assert.equal(r.order.deliveryFee, 35);
  assert.equal(r.order.total, 245);

  // Public GET returns the order; list lookup returns only known ids.
  const got = await j(env, "GET", "/v1/orders/" + o.id);
  assert.equal(got.ok, true);
  assert.equal(got.order.id, o.id);
  const list = await j(env, "POST", "/v1/orders/list", { ids: [o.id, "OD-0000000000", "bad"] });
  assert.equal(list.ok, true);
  assert.equal(list.orders.length, 1);
  assert.equal(list.orders[0].id, o.id);
});

test("full order flow: offer -> accept -> arrive -> pickup -> OTP deliver -> ledger, rating, admin", async () => {
  const env = await makeEnv();
  const created = await j(env, "POST", "/v1/orders", orderBody());
  const id = created.order.id;
  const otp = created.order.deliveryOtp;
  const r = await approvedRider(env);
  const rt = r.token;

  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });
  await j(env, "POST", "/v1/rider/location", { lat: 23.747, lng: 90.375 }, { token: rt });

  // Offer hides the customer phone, delivery OTP and item settlement internals.
  let reqs = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(reqs.requests.length, 1);
  const offer = reqs.requests[0];
  assert.equal(offer.id, id);
  assert.equal(offer.kind, "order");
  assert.equal(offer.store.id, "meera-kitchen");
  assert.equal(offer.fare, 1000);
  assert.equal(offer.deliveryFee, 40);
  assert.equal(offer.commission, 6);
  assert.equal(offer.riderEarning, 34);
  assert.equal(offer.customer.phone, "");
  assert.equal(offer.deliveryOtp, undefined);
  assert.equal(offer.items[0].nameEn, "Kacchi Biryani");
  assert.equal(offer.items[0].qty, 2);

  // Accept -> active booking, customer sees rider + phone.
  let x = await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: rt });
  assert.equal(x.ok, true);
  assert.equal(x.booking.status, "accepted");
  assert.equal(x.booking.customer.phone, "+8801812345678");
  reqs = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(reqs.booking.id, id);
  assert.equal(reqs.requests.length, 0);
  let c = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(c.order.status, "accepted");
  assert.equal(c.order.rider.name, "Karim Mia");
  assert.equal(c.order.rider.phone, "+8801712345678");

  // Rider GPS is mirrored for the customer map.
  await j(env, "POST", "/v1/rider/location", { lat: 23.75, lng: 90.38, heading: 90 }, { token: rt });
  c = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(c.order.riderLocation.lat, 23.75);
  assert.equal(c.order.riderLocation.lng, 90.38);

  // A second rider cannot steal the accepted order.
  const r2 = await approvedRider(env, { phone: "01799999999", email: "other.rider@gmail.com", nidNumber: "1990123456782" });
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: r2.token });
  await j(env, "POST", "/v1/rider/location", { lat: 23.747, lng: 90.375 }, { token: r2.token });
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: r2.token });
  assert.equal(x.error, "not_available");

  // arrive -> pickup -> customer can no longer cancel.
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/arrive", {}, { token: rt });
  assert.equal(x.booking.status, "arrived");
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/pickup", {}, { token: rt });
  assert.equal(x.booking.status, "picked_up");
  let cc = await j(env, "POST", "/v1/orders/" + id + "/cancel", {});
  assert.equal(cc.error, "order_picked_up");

  // Wrong OTP fails, right OTP delivers and books the delivery-fee ledger.
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/deliver", { otp: "0000" === otp ? "1111" : "0000" }, { token: rt });
  assert.equal(x.error, "invalid_otp");
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/deliver", { otp }, { token: rt });
  assert.equal(x.ok, true);
  assert.equal(x.booking.status, "delivered");
  assert.equal(x.booking.earning, 34);

  c = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(c.order.status, "delivered");
  assert.equal(c.order.riderEarning, 34);
  assert.equal(c.order.commission, 6);

  // Ledger: +40 delivery fee, -6 commission => 34 balance; earnings + trips include the order.
  const earned = await j(env, "GET", "/v1/rider/earnings", null, { token: rt });
  assert.equal(earned.ok, true);
  assert.equal(earned.balance, 34);
  assert.equal(earned.todayEarning, 40);
  assert.equal(earned.todayTrips, 1);
  assert.equal(earned.totalTrips, 1);
  const ledgerRefs = earned.entries.map((e) => e.ref);
  assert.ok(ledgerRefs.every((ref) => ref === id));
  const trips = await j(env, "GET", "/v1/rider/trips", null, { token: rt });
  assert.equal(trips.trips.length, 1);
  assert.equal(trips.trips[0].id, id);
  assert.equal(trips.trips[0].kind, "order");
  // Active pointer cleared: rider gets new offers again.
  reqs = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(reqs.booking, null);

  // Rating once only, updates the rider aggregate.
  let rate = await j(env, "POST", "/v1/orders/" + id + "/rate", { stars: 5 });
  assert.equal(rate.ok, true);
  assert.equal(rate.order.rating.stars, 5);
  rate = await j(env, "POST", "/v1/orders/" + id + "/rate", { stars: 4 });
  assert.equal(rate.error, "already_rated");
  const agg = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(agg.order.rating.stars, 5);
});

test("orders are open to any approved vehicle; decline hides the offer; rider cancel re-queues; customer cancel before pickup", async () => {
  const env = await makeEnv();
  const created = await j(env, "POST", "/v1/orders", orderBody({
    storeId: "fresh-bazar", items: [{ productId: "fb-2", variant: 0, qty: 1 }]
  }));
  const id = created.order.id;
  assert.equal(created.order.deliveryFee, 30);
  assert.equal(created.order.total, 215);

  // CNG rider cannot see a bike ride, but grocery delivery orders are open to all vehicles.
  const cng = await approvedRider(env, { phone: "01788888888", email: "cng.rider@gmail.com", vehicleType: "cng", nidNumber: "1990123456781" });
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: cng.token });
  await j(env, "POST", "/v1/rider/location", { lat: 23.7463, lng: 90.3748 }, { token: cng.token });
  let reqs = await j(env, "GET", "/v1/rider/requests", null, { token: cng.token });
  assert.equal(reqs.requests.length, 1);
  assert.equal(reqs.requests[0].id, id);

  // Decline hides it from that rider.
  let x = await j(env, "POST", "/v1/rider/orders/" + id + "/decline", {}, { token: cng.token });
  assert.equal(x.ok, true);
  reqs = await j(env, "GET", "/v1/rider/requests", null, { token: cng.token });
  assert.equal(reqs.requests.length, 0);
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: cng.token });
  assert.equal(x.error, "not_available");

  // Another rider accepts then cancels before pickup: order goes back to searching and re-offers.
  const bike = await approvedRider(env, { phone: "01777777777", email: "bike.rider@gmail.com", nidNumber: "1990123456783" });
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: bike.token });
  await j(env, "POST", "/v1/rider/location", { lat: 23.7464, lng: 90.3749 }, { token: bike.token });
  reqs = await j(env, "GET", "/v1/rider/requests", null, { token: bike.token });
  assert.equal(reqs.requests.length, 1);
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: bike.token });
  assert.equal(x.ok, true);
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/cancel", {}, { token: bike.token });
  assert.equal(x.ok, true);
  assert.equal(x.searchingAgain, true);
  let c = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(c.order.status, "searching");
  assert.equal(c.order.rider, null);

  // Customer cancel is allowed while searching / accepted / arrived, clears rider active, refuses delivered.
  x = await j(env, "POST", "/v1/orders/" + id + "/cancel", { reason: "changed_plan" });
  assert.equal(x.ok, true);
  assert.equal(x.order.status, "cancelled");
  assert.equal(x.order.cancelBy, "customer");
  assert.equal(x.order.cancelReason, "changed_plan");
  reqs = await j(env, "GET", "/v1/rider/requests", null, { token: bike.token });
  assert.equal(reqs.requests.length, 0);
  x = await j(env, "POST", "/v1/orders/" + id + "/cancel", {});
  assert.equal(x.error, "already_finished");
});

test("nearby-first dispatch applies to delivery orders too, with 45 s fallback", async () => {
  const env = await makeEnv();
  const near = await approvedRider(env, { phone: "01766666666", email: "near.rider@gmail.com", nidNumber: "1990123456784" });
  const far = await approvedRider(env, { phone: "01755555555", email: "far.rider@gmail.com", nidNumber: "1990123456785" });
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: near.token });
  await j(env, "POST", "/v1/rider/location", { lat: 23.7461, lng: 90.3742 }, { token: near.token });
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: far.token });
  // Gulshan (~6 km from the Meera Kitchen store point) is outside the 3 km first wave.
  await j(env, "POST", "/v1/rider/location", { lat: 23.7925, lng: 90.4078 }, { token: far.token });
  const created = await j(env, "POST", "/v1/orders", orderBody());
  const id = created.order.id;

  let fr = await j(env, "GET", "/v1/rider/requests", null, { token: far.token });
  assert.equal(fr.requests.length, 0);
  let nr = await j(env, "GET", "/v1/rider/requests", null, { token: near.token });
  assert.equal(nr.requests.length, 1);
  assert.equal(nr.requests[0].nearby, true);
  assert.ok(nr.requests[0].pickupDistanceM <= 50);

  // Simulate the 45 s fallback passing on the stored order.
  const raw = JSON.parse(await env.KV.get("order:" + id));
  raw.createdAt = Date.now() - 46000;
  await env.KV.put("order:" + id, JSON.stringify(raw));
  fr = await j(env, "GET", "/v1/rider/requests", null, { token: far.token });
  assert.equal(fr.requests.length, 1);
  assert.equal(fr.requests[0].id, id);
  assert.equal(fr.requests[0].nearby, false);
  assert.ok(fr.requests[0].pickupDistanceM > 3000);
});

test("multi-store checkout creates one order per store with own fee, PIN, rider and coupon per eligible store", async () => {
  const env = await makeEnv();
  const res = await j(env, "POST", "/v1/orders/multi", {
    stores: [
      { storeId: "meera-kitchen", items: [{ productId: "mk-1", variant: 0, qty: 2 }] },
      { storeId: "fresh-bazar", items: [{ productId: "fb-2", variant: 0, qty: 1 }] },
      { storeId: "meera-sweets", items: [{ productId: "ms-1", variant: 0, qty: 1 }], couponCode: "FLAT50" }
    ],
    delivery: { name: "Home", label: "House 12, Road 5, Dhanmondi", lat: 23.7461, lng: 90.3742 },
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    note: "Call before arrival",
    couponCode: "MEERA20",
    notifyKey: "device_notify_key_123456"
  });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.orders.length, 3);
  assert.equal(res.batch.count, 3);
  assert.match(res.batch.id, /^OB-[A-F0-9]{8}$/);
  assert.equal(res.batch.subtotal, 640 + 185 + 420);
  assert.equal(res.batch.deliveryFee, 40 + 30 + 35);
  assert.equal(res.batch.discount, 120 + 0 + 50);
  assert.equal(res.batch.total, 560 + 215 + 405);
  assert.equal(res.batch.couponApplied, 2);
  assert.equal(res.batch.couponSkipped, 1);

  const [kitchen, bazar, sweets] = res.orders;
  assert.equal(kitchen.store.id, "meera-kitchen");
  assert.equal(kitchen.subtotal, 640);
  assert.equal(kitchen.deliveryFee, 40);
  assert.equal(kitchen.discount, 120);
  assert.equal(kitchen.couponCode, "MEERA20");
  assert.equal(kitchen.total, 560);
  assert.equal(bazar.store.id, "fresh-bazar");
  assert.equal(bazar.subtotal, 185);
  assert.equal(bazar.deliveryFee, 30);
  assert.equal(bazar.discount, 0);
  assert.equal(bazar.couponCode, "");
  assert.equal(bazar.couponSkipped, "coupon_min_order");
  assert.equal(bazar.total, 215);
  assert.equal(sweets.store.id, "meera-sweets");
  assert.equal(sweets.subtotal, 420);
  assert.equal(sweets.deliveryFee, 35);
  assert.equal(sweets.discount, 50);
  assert.equal(sweets.couponCode, "FLAT50");
  assert.equal(sweets.total, 405);

  const ids = res.orders.map((o) => o.id);
  const otps = res.orders.map((o) => o.deliveryOtp);
  assert.equal(new Set(ids).size, 3);
  assert.equal(new Set(otps).size, 3);
  for (const o of res.orders) {
    assert.equal(o.batchId, res.batch.id);
    assert.equal(o.status, "searching");
    assert.equal(o.payment, "cash");
    assert.match(o.deliveryOtp, /^\d{4}$/);
    assert.equal(o.customer.phone, "+8801812345678");
    assert.equal(o.drop.label, "House 12, Road 5, Dhanmondi");
    assert.equal(o.note, "Call before arrival");
    assert.equal(o.rider, null);
  }
  assert.equal(kitchen.pickup.name, "Meera Kitchen");
  assert.equal(bazar.pickup.name, "Fresh Bazar");

  const list = await j(env, "POST", "/v1/orders/list", { ids: [ids[0], ids[1], ids[2]] });
  assert.equal(list.orders.length, 3);

  // Each store order is dispatched separately to online riders; accepting one
  // keeps the other store orders open for the next rider (or after delivery).
  const rider = await approvedRider(env);
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rider.token });
  await j(env, "POST", "/v1/rider/location", { lat: 23.7461, lng: 90.3742 }, { token: rider.token });
  const reqs = await j(env, "GET", "/v1/rider/requests", null, { token: rider.token });
  assert.equal(reqs.requests.length, 3);
  assert.deepEqual(new Set(reqs.requests.map((o) => o.batchId)), new Set([res.batch.id]));
  const accepted = await j(env, "POST", "/v1/rider/orders/" + ids[0] + "/accept", {}, { token: rider.token });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.booking.batchId, res.batch.id);
  const other = await j(env, "GET", "/v1/orders/" + ids[1]);
  assert.equal(other.order.status, "searching");
  assert.equal(other.order.rider, null);
});

test("multi-store checkout validates every store before creating any order", async () => {
  const env = await makeEnv();
  let r = await j(env, "POST", "/v1/orders/multi", { stores: [] });
  assert.equal(r.error, "invalid_stores");
  r = await j(env, "POST", "/v1/orders/multi", {
    stores: Array.from({ length: 6 }, () => ({ storeId: "meera-kitchen", items: [{ productId: "mk-1", qty: 1 }] }))
  });
  assert.equal(r.error, "invalid_stores");
  r = await j(env, "POST", "/v1/orders/multi", {
    stores: [
      { storeId: "meera-kitchen", items: [{ productId: "mk-1", qty: 1 }] },
      { storeId: "meera-kitchen", items: [{ productId: "mk-1", qty: 1 }] }
    ],
    delivery: orderBody().delivery, customer: orderBody().customer
  });
  assert.equal(r.error, "duplicate_store");

  // An invalid item in the second store rejects the whole checkout.
  r = await j(env, "POST", "/v1/orders/multi", {
    stores: [
      { storeId: "meera-kitchen", items: [{ productId: "mk-1", qty: 1 }] },
      { storeId: "fresh-bazar", items: [{ productId: "mk-1", qty: 1 }] }
    ],
    delivery: orderBody().delivery, customer: orderBody().customer
  });
  assert.equal(r.error, "invalid_item");
  assert.equal(r.index, 1);
  const persisted = await env.KV.list({ prefix: "order:" });
  assert.equal(persisted.keys.length, 0);

  r = await j(env, "POST", "/v1/orders/multi", {
    stores: [
      { storeId: "meera-kitchen", items: [{ productId: "mk-1", qty: 1 }] },
      { storeId: "fresh-bazar", items: [{ productId: "fb-2", qty: 1 }] }
    ],
    delivery: orderBody().delivery, customer: orderBody().customer, couponCode: "NOPE"
  });
  assert.equal(r.error, "invalid_coupon");
  r = await j(env, "POST", "/v1/orders/multi", {
    stores: [{ storeId: "meera-kitchen", items: [{ productId: "mk-1", qty: 1 }] }],
    delivery: { name: "X", lat: 51.5, lng: -0.12 }, customer: orderBody().customer
  });
  assert.equal(r.error, "outside_bd");
  r = await j(env, "POST", "/v1/orders/multi", {
    stores: [{ storeId: "meera-kitchen", items: [{ productId: "mk-1", qty: 1 }] }],
    delivery: orderBody().delivery, customer: { name: "R", phone: "01812345678" }
  });
  assert.equal(r.error, "invalid_customer_name");
  assert.equal((await env.KV.list({ prefix: "order:" })).keys.length, 0);
});
