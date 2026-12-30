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


function customBody(over = {}) {
  return Object.assign({
    items: [
      { name: "Korean face wash", details: "Green tea, 150ml bottle", qty: 2, unitPrice: 650 },
      { name: "Phone charger 33W", details: "USB-C, white", qty: 1, unitPrice: 900 }
    ],
    delivery: { name: "Home", label: "House 12, Road 5, Dhanmondi", lat: 23.7461, lng: 90.3742 },
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    note: "Ground floor, call before coming"
  }, over);
}

test("custom order creation validates items/customer/delivery and computes fixed charges", async () => {
  const env = await makeEnv();
  let r = await j(env, "POST", "/v1/custom-orders", customBody({ items: [] }));
  assert.equal(r.error, "invalid_items");
  r = await j(env, "POST", "/v1/custom-orders", customBody({ items: [{ name: "A", qty: 1, unitPrice: 100 }] }));
  assert.equal(r.error, "invalid_item_name");
  r = await j(env, "POST", "/v1/custom-orders", customBody({ items: [{ name: "Soap", qty: 0, unitPrice: 100 }] }));
  assert.equal(r.error, "invalid_qty");
  r = await j(env, "POST", "/v1/custom-orders", customBody({ items: [{ name: "Soap", qty: 1, unitPrice: 0 }] }));
  assert.equal(r.error, "invalid_price");
  r = await j(env, "POST", "/v1/custom-orders", customBody({ items: [{ name: "Soap", qty: 1, unitPrice: 100, imageId: "aaaaaaaaaaaaaaaaaaaaaaaa" }] }));
  assert.equal(r.error, "invalid_item_image");
  r = await j(env, "POST", "/v1/custom-orders", customBody({ customer: { name: "R", phone: "01812345678" } }));
  assert.equal(r.error, "invalid_customer_name");
  r = await j(env, "POST", "/v1/custom-orders", customBody({ customer: { name: "Rahim", phone: "123" } }));
  assert.equal(r.error, "invalid_phone");
  r = await j(env, "POST", "/v1/custom-orders", customBody({ delivery: { name: "X", lat: 51.5, lng: -0.12 } }));
  assert.equal(r.error, "outside_bd");

  const imageId = await upload(env);
  r = await j(env, "POST", "/v1/custom-orders", customBody({
    items: [
      { name: "Korean face wash", details: "Green tea, 150ml", qty: 2, unitPrice: 650, imageId },
      { name: "Phone charger 33W", details: "", qty: 1, unitPrice: 900 }
    ],
    subtotal: 1, total: 1, serviceCharge: 1, deliveryFee: 1
  }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const o = r.order;
  assert.match(o.id, /^CO-[A-F0-9]{10}$/);
  assert.equal(o.kind, "order");
  assert.equal(o.service, "custom");
  assert.equal(o.status, "searching");
  assert.equal(o.payment, "cash");
  assert.equal(o.store.id, "custom");
  assert.equal(o.store.service, "custom");
  assert.equal(o.store.bn, "কাস্টম অর্ডার");
  assert.equal(o.subtotal, 1300 + 900);
  assert.equal(o.serviceCharge, 20);
  assert.equal(o.deliveryFee, 60);
  assert.equal(o.extraCharge, 0);
  assert.equal(o.total, 2200 + 20 + 60);
  assert.equal(o.itemCount, 3);
  assert.equal(o.items.length, 2);
  assert.equal(o.items[0].nameEn, "Korean face wash");
  assert.equal(o.items[0].variantEn, "Green tea, 150ml");
  assert.equal(o.items[0].unitPrice, 650);
  assert.equal(o.items[0].qty, 2);
  assert.equal(o.items[0].lineTotal, 1300);
  assert.equal(o.items[0].imageId, imageId);
  assert.equal(o.items[0].imageUrl, "https://api.meerafoodi.xyz/v1/media/" + imageId);
  assert.equal(o.items[1].variantEn, "");
  assert.equal(o.pickup.lat, o.drop.lat);
  assert.equal(o.drop.label, "House 12, Road 5, Dhanmondi");
  assert.equal(o.customer.phone, "+8801812345678");
  assert.equal(o.note, "Ground floor, call before coming");
  assert.match(o.deliveryOtp, /^\d{4}$/);
  assert.equal(o.rider, null);

  // Read / list / admin reuse the order endpoints with the CO- id.
  const got = await j(env, "GET", "/v1/orders/" + o.id);
  assert.equal(got.ok, true);
  assert.equal(got.order.service, "custom");
  assert.equal(got.order.serviceCharge, 20);
  const list = await j(env, "POST", "/v1/orders/list", { ids: [o.id, "OD-0000000000", "bad"] });
  assert.equal(list.orders.length, 1);
  assert.equal(list.orders[0].id, o.id);
  const admin = await adminCall(env, "GET", "/v1/admin/ops/orders");
  assert.equal(admin.ok, true);
  assert.ok(admin.orders.some((x) => x.id === o.id));
  assert.equal(admin.orders.find((x) => x.id === o.id).deliveryOtp, undefined);
});

test("custom order goes to online riders only: accept, extra price, OTP deliver, ledger, trips", async () => {
  const env = await makeEnv();
  const created = await j(env, "POST", "/v1/custom-orders", customBody({
    notifyKey: "device_notify_key_123456"
  }));
  const id = created.order.id;
  const otp = created.order.deliveryOtp;
  const r = await approvedRider(env);
  const rt = r.token;

  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });
  await j(env, "POST", "/v1/rider/location", { lat: 23.7463, lng: 90.3748 }, { token: rt });
  let reqs = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(reqs.requests.length, 1);
  const offer = reqs.requests[0];
  assert.equal(offer.id, id);
  assert.equal(offer.kind, "order");
  assert.equal(offer.service, "custom");
  assert.equal(offer.store.service, "custom");
  assert.equal(offer.fare, 2280);
  assert.equal(offer.deliveryFee, 60);
  assert.equal(offer.commission, 9);
  assert.equal(offer.riderEarning, 51);
  assert.equal(offer.subtotal, 2200);
  assert.equal(offer.serviceCharge, 20);
  assert.equal(offer.extraCharge, 0);
  assert.equal(offer.items.length, 2);
  assert.equal(offer.customer.phone, "");

  let x = await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: rt });
  assert.equal(x.ok, true);
  assert.equal(x.booking.status, "accepted");
  assert.equal(x.booking.customer.phone, "+8801812345678");

  // Extra amount validation: negative / non-integer rejected, valid updates total live.
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/extra", { extra: -5 }, { token: rt });
  assert.equal(x.error, "invalid_extra");
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/extra", { extra: 12.5 }, { token: rt });
  assert.equal(x.error, "invalid_extra");
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/extra", { extra: 75 }, { token: rt });
  assert.equal(x.ok, true);
  assert.equal(x.extraCharge, 75);
  assert.equal(x.total, 2355);
  assert.equal(x.booking.extraCharge, 75);
  assert.equal(x.booking.fare, 2355);
  let c = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(c.order.extraCharge, 75);
  assert.equal(c.order.total, 2355);

  const other = await approvedRider(env, { phone: "01799999999", email: "other.rider@gmail.com", nidNumber: "1990123456782" });
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/extra", { extra: 10 }, { token: other.token });
  assert.equal(x.error, "not_your_booking");

  x = await j(env, "POST", "/v1/rider/orders/" + id + "/arrive", {}, { token: rt });
  assert.equal(x.booking.status, "arrived");
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/pickup", {}, { token: rt });
  assert.equal(x.booking.status, "picked_up");
  x = await j(env, "POST", "/v1/orders/" + id + "/cancel", {});
  assert.equal(x.error, "order_picked_up");
  // Extra price is still editable while on the way (but not after delivery).
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/extra", { extra: 80 }, { token: rt });
  assert.equal(x.ok, true);
  assert.equal(x.total, 2360);
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/deliver", { otp: "0000" === otp ? "1111" : "0000" }, { token: rt });
  assert.equal(x.error, "invalid_otp");
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/deliver", { otp }, { token: rt });
  assert.equal(x.ok, true);
  assert.equal(x.booking.status, "delivered");
  assert.equal(x.booking.earning, 51);
  assert.equal(x.booking.total, 2360);
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/extra", { extra: 5 }, { token: rt });
  assert.equal(x.error, "invalid_status");

  // Ledger credits the delivery fee + deducts commission on it (items & service are
  // cash pass-through); trips list includes the custom order.
  const earned = await j(env, "GET", "/v1/rider/earnings", null, { token: rt });
  assert.equal(earned.ok, true);
  assert.equal(earned.balance, 51);
  assert.equal(earned.todayEarning, 60);
  assert.equal(earned.todayTrips, 1);
  const earnEntry = earned.entries.find((e) => e.type === "earning");
  assert.match(earnEntry.note, /extra 80/);
  assert.match(earnEntry.note, /service 20/);
  assert.match(earnEntry.note, /Cash collected 2360/);
  const trips = await j(env, "GET", "/v1/rider/trips", null, { token: rt });
  assert.equal(trips.trips.length, 1);
  assert.equal(trips.trips[0].id, id);
  assert.equal(trips.trips[0].service, "custom");
  assert.equal(trips.trips[0].kind, "order");

  c = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(c.order.status, "delivered");
  assert.equal(c.order.extraCharge, 80);
  assert.equal(c.order.total, 2360);
  assert.equal(c.order.riderEarning, 51);
  assert.equal(c.order.commission, 9);
});

test("custom order customer cancel and rider give-up re-queue", async () => {
  const env = await makeEnv();
  const created = await j(env, "POST", "/v1/custom-orders", customBody());
  const id = created.order.id;
  const r = await approvedRider(env);
  const rt = r.token;
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });
  await j(env, "POST", "/v1/rider/location", { lat: 23.7463, lng: 90.3748 }, { token: rt });
  let x = await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: rt });
  assert.equal(x.ok, true);
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/extra", { extra: 90 }, { token: rt });
  assert.equal(x.ok, true);
  assert.equal(x.total, 2370);
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/cancel", {}, { token: rt });
  assert.equal(x.ok, true);
  assert.equal(x.searchingAgain, true);
  let c = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(c.order.status, "searching");
  assert.equal(c.order.rider, null);
  // The giving-up rider's extra charge is removed so the total resets.
  assert.equal(c.order.extraCharge, 0);
  assert.equal(c.order.total, 2280);
  x = await j(env, "POST", "/v1/orders/" + id + "/cancel", { reason: "changed_plan" });
  assert.equal(x.ok, true);
  assert.equal(x.order.status, "cancelled");
  assert.equal(x.order.cancelReason, "changed_plan");
  x = await j(env, "POST", "/v1/orders/" + id + "/cancel", {});
  assert.equal(x.error, "already_finished");
});
