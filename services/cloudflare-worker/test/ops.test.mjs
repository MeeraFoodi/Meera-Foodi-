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
const MERCHANT_ID = "M-ABC123";
const RIDER1_ID = "R-AAA111";
const RIDER2_ID = "R-BBB222";
const PRODUCT_ID = "P-FOOD0001";
const CUSTOMER_KEY = "device_key_1234567890abcdef";

function b64url(buf) { return Buffer.from(buf).toString("base64url"); }

async function makeEnv() {
  const env = { KV: makeKV(), TOKEN_SECRET: SECRET, ADMIN_HOST, ADMIN_BOOTSTRAP_TOKEN: "bootstrap-secret-for-tests" };
  const admin = { id: "adm_test01", role: "super_admin", createdAt: Date.now(), passkeys: [], totp: { secret: "AAAA", confirmedAt: Date.now() } };
  await env.KV.put("adm:user", JSON.stringify(admin));
  const now = Math.floor(Date.now() / 1000);
  const jti = "testjti";
  const payload = { typ: "admin_session", jti, sub: admin.id, role: "super_admin", amr: ["totp"], iat: now, exp: now + 3600 };
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  await env.KV.put("adm:sess:" + jti, JSON.stringify({ adminId: admin.id, role: "super_admin", method: "totp", iat: now, exp: now + 3600 }));
  env._adminToken = body + "." + sig;
  return env;
}

async function call(env, method, path, body, opts = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": opts.ip || "203.0.113.9" };
  if (opts.origin !== null) headers.Origin = opts.origin || WEB_ORIGIN;
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  Object.assign(headers, opts.headers || {});
  const res = await handleRequest(new Request("https://api.meerafoodi.xyz" + path, {
    method, headers, body: body === undefined || body === null ? undefined : JSON.stringify(body)
  }), env);
  return res;
}
async function j(env, method, path, body, opts) { return (await call(env, method, path, body, opts)).json(); }
function adminCall(env, method, path, body, extra = {}) {
  return j(env, method, path, body, { origin: ADMIN_ORIGIN, token: env._adminToken, ...extra });
}

async function seedPartners(env) {
  await env.KV.put("papp:" + MERCHANT_ID, JSON.stringify({
    id: MERCHANT_ID, type: "merchant", status: "approved", approvedAt: Date.now(),
    data: {
      ownerName: "Rahima Begum", shopName: "Test Kitchen", category: "food", phone: "+8801812345678",
      account: { method: "bkash", name: "Rahima Begum", number: "01812345678" }
    },
    issues: [], history: []
  }));
  await env.KV.put("prod:" + PRODUCT_ID, JSON.stringify({
    id: PRODUCT_ID, merchantId: MERCHANT_ID, shopName: "Test Kitchen", name: "Special Biryani", nameBn: "স্পেশাল বিরিয়ানি",
    category: "food", price: 450, unit: "প্লেট", stock: 20, description: "House special", image: "",
    status: "approved", createdAt: Date.now(), updatedAt: Date.now()
  }));
  await env.KV.put("prods:all", JSON.stringify([PRODUCT_ID]));
  await env.KV.put("prods:allfull", "1");

  for (const [id, name, phone] of [[RIDER1_ID, "Karim Mia", "+8801712345678"], [RIDER2_ID, "Jamal Hossain", "+8801912345678"]]) {
    await env.KV.put("papp:" + id, JSON.stringify({
      id, type: "rider", status: "approved", approvedAt: Date.now(),
      data: {
        fullName: name, phone, email: id.toLowerCase() + "@example.com", vehicleType: "bike",
        vehicleModel: "Bajaj Pulsar", vehicleReg: "Dhaka Metro-HA-11-2233",
        account: { method: "bkash", name, number: phone.slice(3) }
      },
      issues: [], history: []
    }));
    await env.KV.put("pidx:phone:rider:" + phone, id);
  }
  await env.KV.put("papps:all", JSON.stringify([MERCHANT_ID, RIDER1_ID, RIDER2_ID]));
  await env.KV.put("papps:allfull", "1");

  const restored = await j(env, "POST", "/v1/partner/restore", { id: MERCHANT_ID, phone: "01812345678" });
  assert.equal(restored.ok, true, "merchant restore failed: " + JSON.stringify(restored));
  const merchantToken = restored.token;

  async function riderLogin(phone) {
    const loginToken = await signToken(env, {
      kind: "sms", target: phone, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600
    });
    const login = await j(env, "POST", "/v1/rider/login", { loginToken });
    assert.equal(login.ok, true, "rider login failed: " + JSON.stringify(login));
    return login.token;
  }
  const rider1Token = await riderLogin("+8801712345678");
  const rider2Token = await riderLogin("+8801912345678");
  // The website partner portal uses partner tokens (restore) for payout requests too.
  const r1Restore = await j(env, "POST", "/v1/partner/restore", { id: RIDER1_ID, phone: "01712345678" });
  assert.equal(r1Restore.ok, true, JSON.stringify(r1Restore));
  const r2Restore = await j(env, "POST", "/v1/partner/restore", { id: RIDER2_ID, phone: "01912345678" });
  assert.equal(r2Restore.ok, true, JSON.stringify(r2Restore));
  return {
    merchantToken, rider1Token, rider2Token,
    rider1PartnerToken: r1Restore.token, rider2PartnerToken: r2Restore.token
  };
}

function orderBody(over = {}) {
  return Object.assign({
    storeId: MERCHANT_ID,
    items: [{ productId: PRODUCT_ID, qty: 1 }],
    delivery: { name: "Home", label: "House 12, Road 5, Dhanmondi", lat: 23.7461, lng: 90.3742 },
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    note: "Less spicy",
    notifyKey: CUSTOMER_KEY
  }, over);
}

test("admin-managed coupons: defaults, create/update/delete, live checkout + public list + audit", async () => {
  const env = await makeEnv();
  await seedPartners(env);

  // Built-in defaults work before an admin ever saves coupons.
  let pub = await j(env, "GET", "/v1/coupons");
  assert.equal(pub.ok, true);
  assert.deepEqual(pub.coupons.map((c) => c.code).sort(), ["FLAT50", "FREEDEL", "MEERA20"]);

  // Create a new coupon (any authenticated non-admin request is rejected).
  const noAuth = await call(env, "GET", "/v1/admin/ops/coupons");
  assert.ok([401, 403].includes(noAuth.status));
  const badCode = await adminCall(env, "POST", "/v1/admin/ops/coupons", { code: "x", kind: "flat", value: 10, min: 0, titleEn: "Bad", titleBn: "খারাপ" });
  assert.equal(badCode.error, "invalid_code");
  const badPct = await adminCall(env, "POST", "/v1/admin/ops/coupons", { code: "TOOMUCH", kind: "percent", value: 99, min: 0, titleEn: "Too much", titleBn: "খুব বেশি" });
  assert.equal(badPct.error, "invalid_value");
  const badColour = await adminCall(env, "POST", "/v1/admin/ops/coupons", { code: "BADCOL", kind: "flat", value: 10, min: 0, titleEn: "Bad colour", titleBn: "রং", c1: "red", c2: "#F4A300" });
  assert.equal(badColour.error, "invalid_colour");

  const created = await adminCall(env, "POST", "/v1/admin/ops/coupons", {
    code: "eid10", kind: "percent", value: 10, cap: 60, min: 200,
    c1: "#C8440B", c2: "#F4A300", emoji: "🌙",
    titleEn: "Eid 10% off", titleBn: "ঈদে ১০% ছাড়", descEn: "10% off up to ৳60", descBn: "সর্বোচ্চ ৳৬০ পর্যন্ত ১০% ছাড়", active: true
  });
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(created.coupon.code, "EID10");
  assert.equal(created.coupons.length, 4);

  pub = await j(env, "GET", "/v1/coupons");
  assert.equal(pub.total, 4);
  const live = pub.coupons.find((c) => c.code === "EID10");
  assert.equal(live.titleBn, "ঈদে ১০% ছাড়");

  // Checkout uses the live coupon list: EID10 on a ৳450 item -> 10% = ৳45 off.
  let order = await j(env, "POST", "/v1/orders", orderBody({ couponCode: "eid10" }));
  assert.equal(order.ok, true, JSON.stringify(order));
  assert.equal(order.order.subtotal, 450);
  assert.equal(order.order.deliveryFee, 50);
  assert.equal(order.order.discount, 45);
  assert.equal(order.order.couponCode, "EID10");
  assert.equal(order.order.total, 455);

  // Deactivated (paused) coupon disappears from the public list and is rejected at checkout.
  const paused = await adminCall(env, "POST", "/v1/admin/ops/coupons", {
    code: "EID10", kind: "percent", value: 10, cap: 60, min: 200,
    c1: "#C8440B", c2: "#F4A300", emoji: "🌙",
    titleEn: "Eid 10% off", titleBn: "ঈদে ১০% ছাড়", descEn: "10% off up to ৳60", descBn: "সর্বোচ্চ ৳৬০ পর্যন্ত ১০% ছাড়", active: false
  });
  assert.equal(paused.ok, true);
  assert.equal(paused.coupon.active, false);
  assert.equal((await j(env, "GET", "/v1/coupons")).coupons.some((c) => c.code === "EID10"), false);
  const rejected = await j(env, "POST", "/v1/orders", orderBody({ couponCode: "EID10" }));
  assert.equal(rejected.error, "invalid_coupon");

  // Expired coupons are also rejected even if still flagged active.
  const expired = await adminCall(env, "POST", "/v1/admin/ops/coupons", {
    code: "OLD5", kind: "flat", value: 5, min: 0, titleEn: "Old offer", titleBn: "পুরনো অফার",
    c1: "#C8440B", c2: "#F4A300", active: true, expiresAt: Date.now() - 60000
  });
  assert.equal(expired.ok, true);
  assert.equal((await j(env, "GET", "/v1/coupons")).coupons.some((c) => c.code === "OLD5"), false);
  assert.equal((await j(env, "POST", "/v1/orders", orderBody({ couponCode: "OLD5" }))).error, "invalid_coupon");

  // Deleting removes it for good and is audited.
  const del = await adminCall(env, "DELETE", "/v1/admin/ops/coupons/EID10");
  assert.equal(del.ok, true);
  assert.equal(del.coupons.some((c) => c.code === "EID10"), false);
  assert.equal((await adminCall(env, "DELETE", "/v1/admin/ops/coupons/NOPE1")).error, "not_found");

  const audit = await adminCall(env, "GET", "/v1/admin/ops/audit");
  assert.ok(audit.entries.some((e) => e.action === "coupon.saved"));
  assert.ok(audit.entries.some((e) => e.action === "coupon.deleted"));
});

test("merchant workspace: store pause blocks checkout, order workflow, deliver settlement, insights, reject", async () => {
  const env = await makeEnv();
  const { merchantToken, rider1Token } = await seedPartners(env);

  // Store status starts open; merchant can pause / busy / reopen / close.
  let store = await j(env, "GET", "/v1/partner/store", null, { token: merchantToken });
  assert.equal(store.ok, true);
  assert.equal(store.store.open, true);
  assert.equal(store.store.status, "open");
  store = await j(env, "PUT", "/v1/partner/store", { action: "pause", minutes: 30, note: "Short break" }, { token: merchantToken });
  assert.equal(store.ok, true);
  assert.equal(store.store.open, false);
  assert.equal(store.store.status, "paused");
  assert.ok(store.store.pausedUntil > Date.now());
  assert.equal(store.store.note, "Short break");

  // Paused store refuses new orders at checkout (nothing is written).
  const blocked = await j(env, "POST", "/v1/orders", orderBody());
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, "store_paused");
  assert.equal(blocked.storeStatus, "paused");
  assert.equal((await env.KV.list({ prefix: "order:" })).keys.length, 0);

  store = await j(env, "PUT", "/v1/partner/store", { action: "busy", minutes: 15 }, { token: merchantToken });
  assert.equal(store.store.status, "busy");
  store = await j(env, "PUT", "/v1/partner/store", { action: "closed" }, { token: merchantToken });
  assert.equal(store.store.status, "closed");
  assert.equal((await j(env, "POST", "/v1/orders", orderBody())).error, "store_paused");
  store = await j(env, "PUT", "/v1/partner/store", { action: "open", prepMinutes: 25, openHours: "10:00-23:00" }, { token: merchantToken });
  assert.equal(store.store.open, true);
  assert.equal(store.store.status, "open");
  assert.equal(store.store.prepMinutes, 25);
  assert.equal(store.store.openHours, "10:00-23:00");
  assert.equal((await j(env, "PUT", "/v1/partner/store", { action: "nope" }, { token: merchantToken })).error, "invalid_action");

  // A non-partner (rider session) token cannot use merchant workspace routes.
  const wrongType = await j(env, "GET", "/v1/partner/store", null, { token: rider1Token });
  assert.equal(wrongType.error, "invalid_token");

  // Place an order for the partner store.
  const placed = await j(env, "POST", "/v1/orders", orderBody());
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const id = placed.order.id;
  assert.equal(placed.order.merchantStatus, "new");
  assert.equal(placed.order.subtotal, 450);
  assert.equal(placed.order.deliveryFee, 50);
  assert.equal(placed.order.total, 500);

  // Merchant order queue shows it as new.
  let list = await j(env, "GET", "/v1/partner/orders", null, { token: merchantToken });
  assert.equal(list.ok, true);
  assert.equal(list.orders.length, 1);
  assert.equal(list.orders[0].id, id);
  assert.equal(list.orders[0].merchantStatus, "new");
  assert.equal(list.orders[0].customer.phone, "+8801812345678");
  assert.equal(list.stats.new, 1);
  assert.equal(list.stats.active, 1);
  assert.equal(list.store.open, true);

  // Workflow guards: can't jump to preparing/ready before accepting.
  let r = await j(env, "POST", "/v1/partner/orders/" + id + "/action", { action: "preparing" }, { token: merchantToken });
  assert.equal(r.error, "invalid_status");
  r = await j(env, "POST", "/v1/partner/orders/" + id + "/action", { action: "ready" }, { token: merchantToken });
  assert.equal(r.error, "invalid_status");
  r = await j(env, "POST", "/v1/partner/orders/" + id + "/action", { action: "accept" }, { token: merchantToken });
  assert.equal(r.ok, true);
  assert.equal(r.order.merchantStatus, "accepted");
  assert.equal((await j(env, "POST", "/v1/partner/orders/" + id + "/action", { action: "accept" }, { token: merchantToken })).error, "invalid_status");
  r = await j(env, "POST", "/v1/partner/orders/" + id + "/action", { action: "preparing" }, { token: merchantToken });
  assert.equal(r.order.merchantStatus, "preparing");
  r = await j(env, "POST", "/v1/partner/orders/" + id + "/action", { action: "ready" }, { token: merchantToken });
  assert.equal(r.ok, true);
  assert.equal(r.order.merchantStatus, "ready");
  assert.ok(r.order.merchantReadyAt > 0);

  // Customer view exposes the parallel merchant status.
  let cust = await j(env, "GET", "/v1/orders/" + id);
  assert.equal(cust.order.status, "searching");
  assert.equal(cust.order.merchantStatus, "ready");
  const otp = cust.order.deliveryOtp;
  assert.match(otp, /^\d{4}$/);
  const inbox1 = await j(env, "POST", "/v1/notifications/list", { key: CUSTOMER_KEY });
  assert.ok(inbox1.notifications.some((n) => /confirmed by Test Kitchen/.test(n.title)));
  assert.ok(inbox1.notifications.some((n) => /is ready/.test(n.title)));

  // Rider accepts, picks up and delivers with the customer's PIN.
  r = await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: rider1Token });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.booking.merchantStatus, "ready");
  r = await j(env, "POST", "/v1/rider/orders/" + id + "/arrive", {}, { token: rider1Token });
  assert.equal(r.ok, true);
  r = await j(env, "POST", "/v1/rider/orders/" + id + "/pickup", {}, { token: rider1Token });
  assert.equal(r.ok, true);
  r = await j(env, "POST", "/v1/rider/orders/" + id + "/deliver", { otp }, { token: rider1Token });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.booking.status, "delivered");

  // Settlement: merchant ledger = subtotal - 18% food commission = 450 - 81 = 369;
  // rider ledger = delivery fee 50 - 15% commission (8) = 42.
  const merchantEarn = await j(env, "GET", "/v1/partner/earnings", null, { token: merchantToken });
  assert.equal(merchantEarn.balance, 369, JSON.stringify(merchantEarn));
  assert.ok(merchantEarn.entries.some((e) => e.type === "sale" && e.amount === 450 && e.ref === id));
  assert.ok(merchantEarn.entries.some((e) => e.type === "commission" && e.amount === -81 && e.ref === id));
  const riderEarn = await j(env, "GET", "/v1/rider/earnings", null, { token: rider1Token });
  assert.equal(riderEarn.balance, 42);

  // Insights reflect the real delivered order.
  const ins = await j(env, "GET", "/v1/partner/insights?days=7", null, { token: merchantToken });
  assert.equal(ins.ok, true);
  assert.equal(ins.days, 7);
  assert.equal(ins.byDay.length, 7);
  assert.equal(ins.stats.ordersPlaced, 1);
  assert.equal(ins.stats.deliveredOrders, 1);
  assert.equal(ins.stats.grossSales, 450);
  assert.equal(ins.stats.commissionEstimate, 81);
  assert.equal(ins.stats.netEstimate, 369);
  assert.equal(ins.stats.avgOrderValue, 450);
  assert.equal(ins.stats.itemsSold, 1);
  assert.equal(ins.topItems.length, 1);
  assert.equal(ins.topItems[0].nameEn, "Special Biryani");
  assert.equal(ins.topItems[0].qty, 1);
  assert.equal(ins.busyHours.reduce((s, n) => s + n, 0), 1);
  assert.equal(ins.byDay.reduce((s, d) => s + d.sales, 0), 450);

  // Reject flow: reason is required; rejecting cancels the order and notifies.
  const p2 = await j(env, "POST", "/v1/orders", orderBody());
  const id2 = p2.order.id;
  r = await j(env, "POST", "/v1/partner/orders/" + id2 + "/action", { action: "reject", reason: "" }, { token: merchantToken });
  assert.equal(r.error, "reason_required");
  const rAccept = await j(env, "POST", "/v1/rider/orders/" + id2 + "/accept", {}, { token: rider1Token });
  assert.equal(rAccept.ok, true);
  r = await j(env, "POST", "/v1/partner/orders/" + id2 + "/action", { action: "reject", reason: "Out of biryani" }, { token: merchantToken });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.order.merchantStatus, "rejected");
  assert.equal(r.order.status, "cancelled");
  assert.equal(r.order.merchantRejectReason, "Out of biryani");
  assert.equal(await env.KV.get("rider:active:" + RIDER1_ID), null);
  cust = await j(env, "GET", "/v1/orders/" + id2);
  assert.equal(cust.order.status, "cancelled");
  assert.equal(cust.order.cancelBy, "merchant");
  assert.equal(cust.order.merchantRejectReason, "Out of biryani");
  const inbox2 = await j(env, "POST", "/v1/notifications/list", { key: CUSTOMER_KEY });
  assert.ok(inbox2.notifications.some((n) => n.ref === id2 && /cancelled by the store/.test(n.title)));
  // Rejecting an already rejected order (or a picked up one) is refused.
  assert.equal((await j(env, "POST", "/v1/partner/orders/" + id2 + "/action", { action: "reject", reason: "Again" }, { token: merchantToken })).error, "invalid_status");
  assert.equal((await j(env, "POST", "/v1/partner/orders/" + id + "/action", { action: "reject", reason: "Too late" }, { token: merchantToken })).error, "invalid_status");

  // Merchant cannot act on someone else's order id.
  const fake = "OD-AAAAAAAAAA";
  assert.equal((await j(env, "POST", "/v1/partner/orders/" + fake + "/action", { action: "accept" }, { token: merchantToken })).error, "not_found");

  // Queue filter reflects both orders.
  list = await j(env, "GET", "/v1/partner/orders", null, { token: merchantToken });
  assert.equal(list.orders.length, 2);
  assert.equal(list.stats.delivered, 1);
  assert.equal(list.stats.cancelled, 1);
  assert.equal(list.stats.rejected, 1);
  const onlyRejected = await j(env, "GET", "/v1/partner/orders?status=rejected", null, { token: merchantToken });
  assert.equal(onlyRejected.orders.length, 1);
  assert.equal(onlyRejected.orders[0].id, id2);
});

test("admin order actions: riders list, manual assign/reassign, customer message, cancel + audit", async () => {
  const env = await makeEnv();
  const { merchantToken, rider1Token, rider2Token } = await seedPartners(env);

  // Unauthenticated admin ops access is rejected.
  const noAuth = await call(env, "GET", "/v1/admin/ops/riders");
  assert.ok([401, 403].includes(noAuth.status));
  assert.ok([401, 403].includes((await call(env, "GET", "/v1/admin/ops/payouts")).status));

  const riders = await adminCall(env, "GET", "/v1/admin/ops/riders");
  assert.equal(riders.ok, true);
  assert.equal(riders.total, 2);
  assert.ok(riders.riders.every((r) => r.id.startsWith("R-") && r.busy === false));
  assert.equal(riders.riders.find((r) => r.id === RIDER1_ID).name, "Karim Mia");

  const p1 = await j(env, "POST", "/v1/orders", orderBody());
  assert.equal(p1.ok, true, JSON.stringify(p1));
  const id = p1.order.id;

  // Manual assignment validation + success.
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/assign", { riderId: "R-NOPE99" })).error, "invalid_rider");
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/assign", { riderId: "R-CCC333" })).error, "not_found");
  let r = await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/assign", { riderId: RIDER1_ID });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.order.status, "accepted");
  assert.equal(r.order.riderId, RIDER1_ID);
  assert.equal(r.order.rider.name, "Karim Mia");
  assert.equal(r.order.commissionPct, 15);
  assert.equal(r.order.commission, 8);
  assert.equal(await env.KV.get("rider:active:" + RIDER1_ID), id);
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/assign", { riderId: RIDER1_ID })).error, "already_assigned");

  // The assigned rider sees it as their active job.
  let req = await j(env, "GET", "/v1/rider/requests", null, { token: rider1Token });
  assert.equal(req.booking.id, id);
  // Rider 2 is busy-free but rider 1 cannot take another order.
  const busy = await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/assign", { riderId: RIDER2_ID });
  assert.equal(busy.ok, true);
  assert.equal(await env.KV.get("rider:active:" + RIDER1_ID), null);
  assert.equal(await env.KV.get("rider:active:" + RIDER2_ID), id);
  req = await j(env, "GET", "/v1/rider/requests", null, { token: rider2Token });
  assert.equal(req.booking.id, id);

  // Riders list now flags rider 2 busy on this order.
  const riders2 = await adminCall(env, "GET", "/v1/admin/ops/riders");
  const r2 = riders2.riders.find((x) => x.id === RIDER2_ID);
  assert.equal(r2.busy, true);
  assert.equal(r2.activeId, id);

  // Customer message: validation + delivery to the in-app inbox.
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/message", { text: "" })).error, "message_required");
  r = await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/message", { text: "Your rider is on the way with your order." });
  assert.equal(r.ok, true, JSON.stringify(r));
  const inbox = await j(env, "POST", "/v1/notifications/list", { key: CUSTOMER_KEY });
  assert.ok(inbox.notifications.some((n) => n.ref === id && /Message from Meera Foodi/.test(n.title) && /on the way/.test(n.body)));

  // Cancel: reason required; cancels unpaid order, frees the rider, notifies both.
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/cancel", { reason: "" })).error, "reason_required");
  r = await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/cancel", { reason: "Customer asked to cancel" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.order.status, "cancelled");
  assert.equal(r.order.cancelBy, "admin");
  assert.equal(r.order.cancelReason, "Customer asked to cancel");
  assert.equal(await env.KV.get("rider:active:" + RIDER2_ID), null);
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/cancel", { reason: "twice" })).error, "invalid_status");
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/orders/" + id + "/assign", { riderId: RIDER1_ID })).error, "invalid_status");
  const inboxAfter = await j(env, "POST", "/v1/notifications/list", { key: CUSTOMER_KEY });
  assert.ok(inboxAfter.notifications.some((n) => n.ref === id && /cancelled/.test(n.title) && /Customer asked to cancel/.test(n.body)));
  const reqAfter = await j(env, "GET", "/v1/rider/requests", null, { token: rider2Token });
  assert.equal(reqAfter.booking, null);

  // Admin order list exposes the new fields + a second order can be accepted by a rider then reassigned.
  const p2 = await j(env, "POST", "/v1/orders", orderBody());
  const id2 = p2.order.id;
  const acc = await j(env, "POST", "/v1/rider/orders/" + id2 + "/accept", {}, { token: rider1Token });
  assert.equal(acc.ok, true);
  r = await adminCall(env, "POST", "/v1/admin/ops/orders/" + id2 + "/assign", { riderId: RIDER2_ID });
  assert.equal(r.ok, true);
  assert.equal(r.order.riderId, RIDER2_ID);
  assert.equal(await env.KV.get("rider:active:" + RIDER1_ID), null);
  assert.equal(await env.KV.get("rider:active:" + RIDER2_ID), id2);
  // Cannot message a finished (cancelled) order; message works on the active reassigned order.
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/orders/" + id2 + "/message", { text: "Rider changed, stay ready." })).ok, true);

  const orders = await adminCall(env, "GET", "/v1/admin/ops/orders");
  assert.equal(orders.ok, true);
  const view = orders.orders.find((o) => o.id === id2);
  assert.equal(view.merchantStatus, "new");
  assert.equal(view.riderId, RIDER2_ID);
  assert.ok(Array.isArray(view.history));
  assert.ok(view.history.some((h) => h.action === "assigned" && /reassigned from R-AAA111/.test(h.note)));

  // Audit log records every admin order action.
  const audit = await adminCall(env, "GET", "/v1/admin/ops/audit");
  assert.ok(audit.entries.some((e) => e.action === "order.assigned"));
  assert.ok(audit.entries.some((e) => e.action === "order.message"));
  assert.ok(audit.entries.some((e) => e.action === "order.cancelled"));
});

test("payout workflow: partner request reserves balance, admin approve→paid posts ledger, reject frees reserve", async () => {
  const env = await makeEnv();
  const { merchantToken, rider1Token, rider1PartnerToken, rider2PartnerToken } = await seedPartners(env);

  // Give the merchant a real ledger balance through a delivered order (450 - 18% = 369).
  const placed = await j(env, "POST", "/v1/orders", orderBody());
  const id = placed.order.id;
  await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: rider1Token });
  await j(env, "POST", "/v1/rider/orders/" + id + "/arrive", {}, { token: rider1Token });
  await j(env, "POST", "/v1/rider/orders/" + id + "/pickup", {}, { token: rider1Token });
  const cust = await j(env, "GET", "/v1/orders/" + id);
  const del = await j(env, "POST", "/v1/rider/orders/" + id + "/deliver", { otp: cust.order.deliveryOtp }, { token: rider1Token });
  assert.equal(del.ok, true);

  let summary = await j(env, "GET", "/v1/partner/payouts", null, { token: merchantToken });
  assert.equal(summary.ok, true);
  assert.equal(summary.balance, 369);
  assert.equal(summary.reserved, 0);
  assert.equal(summary.available, 369);
  assert.equal(summary.config.minPayoutBdt, 100);
  assert.equal(summary.config.payoutFeeBdt, 10);
  assert.equal(summary.config.payoutFeePct, 0);
  assert.equal(summary.account.method, "bkash");

  // Validation: amount bounds, minimum, balance.
  assert.equal((await j(env, "POST", "/v1/partner/payouts", { amount: 0 }, { token: merchantToken })).error, "invalid_amount");
  assert.equal((await j(env, "POST", "/v1/partner/payouts", { amount: 50 }, { token: merchantToken })).error, "below_minimum");
  assert.equal((await j(env, "POST", "/v1/partner/payouts", { amount: 500 }, { token: merchantToken })).error, "insufficient_balance");
  assert.equal((await j(env, "POST", "/v1/partner/payouts", { amount: 100 }, { token: rider1PartnerToken })).error, "insufficient_balance");

  // Request 200: fee 10, net 190, 169 left available.
  let r = await j(env, "POST", "/v1/partner/payouts", { amount: 200 }, { token: merchantToken });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.payout.id, /^PO-[A-F0-9]{8}$/);
  assert.equal(r.payout.status, "pending");
  assert.equal(r.payout.amount, 200);
  assert.equal(r.payout.fee, 10);
  assert.equal(r.payout.netAmount, 190);
  assert.equal(r.available, 169);
  assert.equal(r.reserved, 200);
  assert.equal(r.balance, 369);
  const po1 = r.payout.id;

  // Reserve prevents double-spending the same balance.
  assert.equal((await j(env, "POST", "/v1/partner/payouts", { amount: 200 }, { token: merchantToken })).error, "insufficient_balance");
  assert.equal((await j(env, "POST", "/v1/partner/payouts", { amount: 150 }, { token: merchantToken })).ok, true);

  // Admin listing shows both pending requests and stats.
  let adminList = await adminCall(env, "GET", "/v1/admin/ops/payouts?status=pending");
  assert.equal(adminList.ok, true);
  assert.equal(adminList.total, 2);
  assert.equal(adminList.stats.pending, 2);
  assert.equal(adminList.stats.pendingAmount, 350);

  // Decisions require the right status transitions.
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/payouts/" + po1 + "/decision", { decision: "paid" })).error, "invalid_status");
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/payouts/" + po1 + "/decision", { decision: "nope" })).error, "invalid_decision");
  r = await adminCall(env, "POST", "/v1/admin/ops/payouts/" + po1 + "/decision", { decision: "approve", note: "Verified" });
  assert.equal(r.ok, true);
  assert.equal(r.payout.status, "approved");
  assert.equal(r.payout.adminNote, "Verified");

  // Paying it debits net (190) + fee (10) = gross 200 from the ledger; balance 369 -> 169.
  r = await adminCall(env, "POST", "/v1/admin/ops/payouts/" + po1 + "/decision", { decision: "paid" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.payout.status, "paid");
  assert.ok(r.payout.paidAt > 0);

  // The second pending payout (150) is still reserved, so available = 169 - 150 = 19.
  summary = await j(env, "GET", "/v1/partner/payouts", null, { token: merchantToken });
  assert.equal(summary.balance, 169);
  assert.equal(summary.reserved, 150);
  assert.equal(summary.available, 19);
  assert.equal(summary.payouts.length, 2);
  assert.equal(summary.payouts.find((p) => p.id === po1).status, "paid");
  const earn = await j(env, "GET", "/v1/partner/earnings", null, { token: merchantToken });
  assert.equal(earn.balance, 169, JSON.stringify(earn));
  assert.ok(earn.entries.some((e) => e.type === "payout" && e.amount === -190 && e.ref === po1));
  assert.ok(earn.entries.some((e) => e.type === "fee" && e.amount === -10 && e.ref === po1));

  // Reject requires a note, frees the reserve, and doesn't touch the ledger.
  const po2 = summary.payouts.find((p) => p.status === "pending").id;
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/payouts/" + po2 + "/decision", { decision: "reject", note: "" })).error, "note_required");
  r = await adminCall(env, "POST", "/v1/admin/ops/payouts/" + po2 + "/decision", { decision: "reject", note: "Account number mismatch" });
  assert.equal(r.ok, true);
  assert.equal(r.payout.status, "rejected");
  assert.equal(r.payout.adminNote, "Account number mismatch");
  summary = await j(env, "GET", "/v1/partner/payouts", null, { token: merchantToken });
  assert.equal(summary.balance, 169);
  assert.equal(summary.reserved, 0);
  assert.equal(summary.available, 169);

  // Fee schedule change applies to the next request: ৳5 + 2% of ৳100 = ৳7.
  const fees0 = await adminCall(env, "GET", "/v1/admin/ops/fees");
  const f = JSON.parse(JSON.stringify(fees0.fees));
  f.merchant.payoutFeeBdt = 5;
  f.merchant.payoutFeePct = 2;
  f.rider.payoutFeeBdt = 20;
  assert.equal((await adminCall(env, "PUT", "/v1/admin/ops/fees", { fees: f })).ok, true);
  r = await j(env, "POST", "/v1/partner/payouts", { amount: 100 }, { token: merchantToken });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.payout.fee, 7);
  assert.equal(r.payout.netAmount, 93);
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/payouts/" + r.payout.id + "/decision", { decision: "reject", note: "Test cleanup" })).ok, true);

  // Riders use the same flow with their own ledger; a rider cannot see/act on a merchant payout.
  const riderLedger = await adminCall(env, "POST", "/v1/admin/ops/partners/" + RIDER1_ID + "/ledger", { type: "earning", amount: 500, title: "Weekly bonus" });
  assert.equal(riderLedger.ok, true);
  summary = await j(env, "GET", "/v1/partner/payouts", null, { token: rider1PartnerToken });
  assert.equal(summary.ok, true);
  assert.equal(summary.balance, 542); // 42 from the delivered order + 500 bonus
  assert.equal(summary.config.payoutFeeBdt, 20);
  r = await j(env, "POST", "/v1/partner/payouts", { amount: 100 }, { token: rider1PartnerToken });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.payout.partnerType, "rider");
  assert.equal(r.payout.fee, 20);
  assert.equal(r.payout.netAmount, 80);
  const riderPo = r.payout.id;
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/payouts/" + riderPo + "/decision", { decision: "approve" })).ok, true);
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/payouts/" + riderPo + "/decision", { decision: "paid" })).ok, true);
  const riderAfter = await j(env, "GET", "/v1/rider/earnings", null, { token: rider1Token });
  assert.equal(riderAfter.balance, 442); // 542 - 100
  // Rider 2 has no balance and no payouts.
  const other = await j(env, "GET", "/v1/partner/payouts", null, { token: rider2PartnerToken });
  assert.equal(other.balance, 0);
  assert.equal(other.payouts.length, 0);

  // Admin stats + audit reflect paid and rejected payouts.
  adminList = await adminCall(env, "GET", "/v1/admin/ops/payouts");
  assert.equal(adminList.stats.paid, 2);
  assert.equal(adminList.stats.rejected, 2);
  assert.equal(adminList.stats.paidAmount, 300);
  assert.equal(adminList.stats.pendingAmount, 0);
  const audit = await adminCall(env, "GET", "/v1/admin/ops/audit");
  assert.ok(audit.entries.some((e) => e.action === "payout.approved"));
  assert.ok(audit.entries.some((e) => e.action === "payout.paid"));
  assert.ok(audit.entries.some((e) => e.action === "payout.rejected"));
});
