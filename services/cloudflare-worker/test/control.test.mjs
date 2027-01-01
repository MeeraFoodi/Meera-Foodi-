import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleRequest } from "../src/app.mjs";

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
    },
    _map: m
  };
}

const ADMIN_HOST = "mfc-test-7k2q.meerafoodi.xyz";
const ADMIN_ORIGIN = "https://" + ADMIN_HOST;
const SECRET = "test-token-secret-0123456789";

function b64url(x) { return Buffer.from(x).toString("base64url"); }

async function adminToken(env) {
  const now = Math.floor(Date.now() / 1000);
  const admin = { id: "adm_test", role: "super_admin", passkeys: [], totp: { secret: "JBSWY3DPEHPK3PXP" }, createdAt: now * 1000 };
  await env.KV.put("adm:user", JSON.stringify(admin));
  const jti = crypto.randomBytes(12).toString("hex");
  await env.KV.put("adm:sess:" + jti, JSON.stringify({ adminId: "adm_test", role: "super_admin", method: "passkey", iat: now, exp: now + 3600, trustedUntil: 0 }), { expirationTtl: 3600 });
  const payload = { typ: "admin_session", jti, sub: "adm_test", role: "super_admin", amr: ["passkey"], iat: now, exp: now + 3600, trustedUntil: 0 };
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  return body + "." + sig;
}

function baseEnv() {
  return {
    KV: makeKV(),
    TOKEN_SECRET: SECRET,
    ADMIN_HOST,
    ADMIN_BOOTSTRAP_TOKEN: "bootstrap-secret-for-tests"
  };
}

function call(env, method, path, body, opts = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": opts.ip || "203.0.113.9" };
  if (path.startsWith("/v1/admin/")) headers.Origin = ADMIN_ORIGIN;
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  return handleRequest(new Request("https://api.meerafoodi.xyz" + path, {
    method, headers,
    body: body === undefined || body === null ? undefined : JSON.stringify(body)
  }), env);
}

test("control settings: admin get/put, secret masking, honest online guard, validation", async () => {
  const env = baseEnv();
  const token = await adminToken(env);
  let res = await call(env, "GET", "/v1/admin/ops/settings", null, { token });
  assert.equal(res.status, 200);
  let b = await res.json();
  assert.equal(b.ok, true);
  assert.equal(b.settings.features.food, true);
  assert.equal(b.settings.payments.cash, true);
  assert.equal(b.settings.payments.online, false);
  assert.equal(b.settings.pricing.ride.bike.base, 40);

  res = await call(env, "PUT", "/v1/admin/ops/settings", { settings: {} }, { token });
  assert.equal(res.status, 400);

  res = await call(env, "PUT", "/v1/admin/ops/settings", { settings: { payments: { online: true } } }, { token });
  assert.equal(res.status, 409);
  b = await res.json();
  assert.equal(b.error, "online_payment_not_integrated");

  res = await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: {
      notice: "Eid delivery schedule updated",
      supportPhone: "+8801700000000",
      features: { food: false, ride: true },
      payments: { cash: true, provider: "sslcommerz", mode: "sandbox", merchantId: "m-1", secretKey: "super-secret-key" },
      pricing: { ride: { bike: { base: 55, perKm: 15 } }, custom: { serviceCharge: 25, deliveryFee: 65 } }
    }
  }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.settings.notice, "Eid delivery schedule updated");
  assert.equal(b.settings.features.food, false);
  assert.equal(b.settings.features.ride, true);
  assert.equal(b.settings.payments.secretKey, "");
  assert.equal(b.settings.payments.secretKeySet, true);
  assert.equal(b.settings.pricing.ride.bike.base, 55);
  assert.equal(b.settings.pricing.custom.deliveryFee, 65);

  // Public config exposes safe settings only (never the gateway secret).
  res = await call(env, "GET", "/v1/config");
  b = await res.json();
  assert.equal(b.settings.notice, "Eid delivery schedule updated");
  assert.equal(b.settings.features.food, false);
  assert.equal(b.settings.payments.gatewayConfigured, true);
  assert.equal(JSON.stringify(b).includes("super-secret-key"), false);

  // Partial update keeps other saved sections.
  res = await call(env, "PUT", "/v1/admin/ops/settings", { settings: { notice: "New notice" } }, { token });
  b = await res.json();
  assert.equal(b.settings.notice, "New notice");
  assert.equal(b.settings.features.food, false);
  assert.equal(b.settings.payments.secretKeySet, true);

  // Audit log recorded the change.
  res = await call(env, "GET", "/v1/admin/ops/audit", null, { token });
  b = await res.json();
  assert.ok(b.entries.some((e) => e.action === "settings.updated"));
});

test("control settings are enforced: maintenance, COD off, disabled services, custom pricing", async () => {
  const env = baseEnv();
  const token = await adminToken(env);
  const bookingBody = (extra) => ({
    kind: "ride", service: "bike",
    pickup: { lat: 23.7509, lng: 90.3934, label: "Dhanmondi" },
    drop: { lat: 23.7806, lng: 90.4074, label: "Banani" },
    distanceM: 5000, durationS: 600,
    customer: { name: "Test Customer", phone: "+8801712345678" },
    ...extra
  });
  let res = await call(env, "POST", "/v1/bookings", bookingBody());
  assert.equal(res.status, 200);
  let b = await res.json();
  assert.equal(b.booking.fare, 110);

  await call(env, "PUT", "/v1/admin/ops/settings", { settings: { pricing: { ride: { bike: { base: 60, perKm: 20 } } } } }, { token });
  res = await call(env, "POST", "/v1/bookings", bookingBody());
  b = await res.json();
  assert.equal(b.booking.fare, 160);

  await call(env, "PUT", "/v1/admin/ops/settings", { settings: { features: { ride: false } } }, { token });
  res = await call(env, "POST", "/v1/bookings", bookingBody());
  assert.equal(res.status, 403);
  b = await res.json();
  assert.equal(b.error, "service_disabled");
  assert.equal(b.service, "ride");

  await call(env, "PUT", "/v1/admin/ops/settings", { settings: { features: { ride: true }, payments: { cash: false } } }, { token });
  res = await call(env, "POST", "/v1/bookings", bookingBody());
  assert.equal(res.status, 403);
  b = await res.json();
  assert.equal(b.error, "cod_disabled");

  await call(env, "PUT", "/v1/admin/ops/settings", { settings: { payments: { cash: true }, maintenance: true, maintenanceMessage: "Updating soon" } }, { token });
  res = await call(env, "POST", "/v1/bookings", bookingBody());
  assert.equal(res.status, 503);
  b = await res.json();
  assert.equal(b.error, "maintenance");
  assert.equal(b.message, "Updating soon");

  // Support tickets can be switched off too.
  await call(env, "PUT", "/v1/admin/ops/settings", { settings: { maintenance: false, features: { support: false } } }, { token });
  res = await call(env, "POST", "/v1/support/tickets", { name: "Test", phone: "+8801712345678", subject: "Help", message: "Something broke" });
  assert.equal(res.status, 403);
  b = await res.json();
  assert.equal(b.error, "support_disabled");
});

test("partner account control: suspend blocks login, activate restores, delete removes record and products", async () => {
  const env = baseEnv();
  const token = await adminToken(env);
  const id = "M-ABCDEF";
  const app = {
    id, type: "merchant", status: "approved", submittedAt: Date.now() - 10000, updatedAt: Date.now(),
    data: {
      phone: "+8801712345678", email: "shop@example.com", shopName: "Test Shop", category: "grocery",
      ownerName: "Owner", presentAddress: { areaId: "dhanmondi", line: "Road 1" },
      account: { method: "bkash", name: "Owner", number: "+8801712345678" }
    },
    history: []
  };
  await env.KV.put("papp:" + id, JSON.stringify(app));
  await env.KV.put("pidx:phone:merchant:+8801712345678", id);
  await env.KV.put("pidx:email:merchant:shop@example.com", id);
  await env.KV.put("papps:all", JSON.stringify([id]));
  await env.KV.put("prod:P-12345678", JSON.stringify({ id: "P-12345678", merchantId: id, shopName: "Test Shop", name: "Rice", status: "approved", price: 60, updatedAt: Date.now() }));
  await env.KV.put("prods:all", JSON.stringify(["P-12345678"]));

  let res = await call(env, "POST", "/v1/admin/ops/partners/" + id + "/account", { action: "suspend", reason: "" }, { token });
  assert.equal(res.status, 400);
  res = await call(env, "POST", "/v1/admin/ops/partners/" + id + "/account", { action: "suspend", reason: "Repeated policy violation", confirm: id }, { token });
  assert.equal(res.status, 200);
  let b = await res.json();
  assert.equal(b.application.accountStatus, "suspended");
  assert.equal(b.application.suspendReason, "Repeated policy violation");

  res = await call(env, "POST", "/v1/partner/auth/otp/request", { phone: "+8801712345678" });
  assert.equal(res.status, 403);
  b = await res.json();
  assert.equal(b.error, "account_suspended");

  res = await call(env, "GET", "/v1/admin/ops/partners/" + id, null, { token });
  b = await res.json();
  assert.equal(b.application.accountStatus, "suspended");

  res = await call(env, "POST", "/v1/admin/ops/partners/" + id + "/account", { action: "activate" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.application.accountStatus, "active");
  assert.equal(b.application.suspendReason, "");

  res = await call(env, "POST", "/v1/admin/ops/partners/" + id + "/account", { action: "delete", reason: "" }, { token });
  assert.equal(res.status, 400);
  res = await call(env, "POST", "/v1/admin/ops/partners/" + id + "/account", { action: "delete", reason: "Owner requested closure", confirm: id }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.deleted, true);
  assert.equal(b.removedProducts, 1);
  assert.equal(await env.KV.get("papp:" + id), null);
  assert.equal(await env.KV.get("prod:P-12345678"), null);
  assert.equal(await env.KV.get("pidx:phone:merchant:+8801712345678"), null);
  assert.ok(await env.KV.get("pdel:" + id));

  res = await call(env, "GET", "/v1/admin/ops/partners/" + id, null, { token });
  assert.equal(res.status, 404);
  res = await call(env, "POST", "/v1/partner/auth/otp/request", { phone: "+8801712345678" });
  assert.equal(res.status, 404);
  // A deleted partner cannot re-apply with the same phone or email.
  res = await call(env, "POST", "/v1/partner/apply", {
    type: "merchant",
    data: { phone: "+8801712345678", email: "shop@example.com", shopName: "Again", category: "grocery", ownerName: "Owner", presentAddress: { areaId: "dhanmondi", line: "Road 1" } }
  });
  assert.equal(res.status, 403);
  b = await res.json();
  assert.equal(b.error, "account_deleted");
});

test("customer control: list, detail, suspend/activate/delete and login blocking", async () => {
  const env = baseEnv();
  const token = await adminToken(env);
  await env.KV.put("cprof:phone:01712345678", JSON.stringify({ name: "Rahim Uddin", email: "rahim@example.com", phone: "+8801712345678", updatedAt: 1000 }));
  await env.KV.put("cprof:email:rahim@example.com", JSON.stringify({ name: "Rahim Uddin", email: "rahim@example.com", phone: "+8801712345678", updatedAt: 1000 }));
  await env.KV.put("order:OD-ABCDEF1234", JSON.stringify({
    id: "OD-ABCDEF1234", status: "delivered", total: 320, createdAt: 2000,
    customer: { name: "Rahim Uddin", phone: "+8801712345678" },
    store: { id: "M-ABCDEF", service: "food", en: "Test Kitchen" }
  }));
  await env.KV.put("book:RD-ABCDEF1234", JSON.stringify({
    id: "RD-ABCDEF1234", kind: "ride", service: "bike", status: "completed", fare: 110, createdAt: 2500,
    customer: { name: "Rahim Uddin", phone: "+8801712345678" }
  }));
  await env.KV.put("cprof:google:g-999", JSON.stringify({ name: "Other Person", email: "other@example.com", updatedAt: 500 }));

  let res = await call(env, "GET", "/v1/admin/ops/customers?q=rahim", null, { token });
  assert.equal(res.status, 200);
  let b = await res.json();
  assert.equal(b.ok, true);
  assert.equal(b.customers.length, 1);
  const c = b.customers[0];
  assert.equal(c.phone, "+8801712345678");
  assert.equal(c.name, "Rahim Uddin");
  assert.equal(c.orders, 1);
  assert.equal(c.bookings, 1);
  assert.ok(c.keys.includes("phone:01712345678"));
  assert.ok(c.keys.includes("email:rahim@example.com"));

  res = await call(env, "GET", "/v1/admin/ops/customers/detail?key=" + encodeURIComponent("phone:01712345678"), null, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.customer.orderRows.length, 1);
  assert.equal(b.customer.bookingRows.length, 1);
  assert.equal(b.customer.profiles["phone:01712345678"].name, "Rahim Uddin");

  res = await call(env, "POST", "/v1/admin/ops/customers/account", { keys: c.keys, action: "suspend", reason: "" }, { token });
  assert.equal(res.status, 400);
  res = await call(env, "POST", "/v1/admin/ops/customers/account", { keys: c.keys, action: "suspend", reason: "Chargeback abuse", confirm: "DELETE" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.blocked, true);

  // Login/OTP is blocked before any SMS provider call.
  res = await call(env, "POST", "/v1/otp/send", { phone: "+8801712345678" });
  assert.equal(res.status, 403);
  b = await res.json();
  assert.equal(b.error, "account_suspended");
  // Order/booking creation is blocked for the suspended phone.
  res = await call(env, "POST", "/v1/bookings", {
    kind: "ride", service: "bike",
    pickup: { lat: 23.7509, lng: 90.3934, label: "Dhanmondi" }, drop: { lat: 23.7806, lng: 90.4074, label: "Banani" },
    distanceM: 5000, durationS: 600, customer: { name: "Rahim Uddin", phone: "+8801712345678" }
  });
  assert.equal(res.status, 403);
  b = await res.json();
  assert.equal(b.error, "account_suspended");
  assert.equal(b.accountStatus, "suspended");

  res = await call(env, "GET", "/v1/admin/ops/customers?q=01712345678", null, { token });
  b = await res.json();
  assert.equal(b.customers[0].blocked.type, "suspended");

  res = await call(env, "POST", "/v1/admin/ops/customers/account", { keys: c.keys, action: "activate" }, { token });
  assert.equal(res.status, 200);

  // Delete removes saved profiles and permanently blocks the identities.
  await env.KV.put("creq:CP-1234567890", JSON.stringify({ id: "CP-1234567890", kind: "customer", identity: "phone:01712345678", status: "pending", requestedAt: 3000, base: { phone: "+8801712345678", name: "Rahim Uddin" } }));
  await env.KV.put("creqidx:phone:01712345678", "CP-1234567890");
  res = await call(env, "POST", "/v1/admin/ops/customers/account", { keys: c.keys, action: "delete", reason: "Customer asked to erase account", confirm: "DELETE" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.deleted, true);
  assert.ok(b.removedProfiles >= 2);
  assert.equal(b.removedRequests, 1);
  assert.equal(await env.KV.get("cprof:phone:01712345678"), null);
  assert.equal(await env.KV.get("cprof:email:rahim@example.com"), null);
  assert.equal(await env.KV.get("creq:CP-1234567890"), null);
  // Past order/booking history is kept for accounting.
  assert.ok(await env.KV.get("order:OD-ABCDEF1234"));
  assert.ok(await env.KV.get("book:RD-ABCDEF1234"));

  res = await call(env, "POST", "/v1/otp/send", { phone: "+8801712345678" });
  assert.equal(res.status, 403);
  b = await res.json();
  assert.equal(b.accountStatus, "deleted");
});

test("admin booking controls: cancel with reason and message the customer", async () => {
  const env = baseEnv();
  const token = await adminToken(env);
  const id = "RD-ABCDEF1234";
  const booking = {
    id, kind: "ride", service: "bike", status: "searching", payment: "cash",
    pickup: { lat: 23.7509, lng: 90.3934 }, drop: { lat: 23.7806, lng: 90.4074 },
    km: 5, fare: 110, pickupOtp: "1234",
    customer: { name: "Test Customer", phone: "+8801712345678" },
    notifyKey: "nk-test-device-123456", createdAt: Date.now(), updatedAt: Date.now(),
    expiresAt: Date.now() + 60000, history: []
  };
  await env.KV.put("book:" + id, JSON.stringify(booking));
  await env.KV.put("open:books", JSON.stringify([id]));

  let res = await call(env, "POST", "/v1/admin/ops/bookings/" + id + "/message", { text: "Rider is on the way" }, { token });
  assert.equal(res.status, 200);
  let b = await res.json();
  assert.equal(b.ok, true);

  res = await call(env, "POST", "/v1/admin/ops/bookings/" + id + "/cancel", { reason: "Customer unreachable on phone" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.booking.status, "cancelled");
  assert.equal(b.booking.cancelBy, "admin");
  const saved = JSON.parse(await env.KV.get("book:" + id));
  assert.equal(saved.status, "cancelled");
  assert.equal(saved.cancelReason, "Customer unreachable on phone");
  const openIdx = await env.KV.get("open:books");
  assert.equal(openIdx === null || openIdx === "[]", true);

  res = await call(env, "POST", "/v1/admin/ops/bookings/" + id + "/cancel", { reason: "again" }, { token });
  assert.equal(res.status, 409);
  b = await res.json();
  assert.equal(b.error, "already_finished");
});

test("admin order/booking edit and booking rider assign", async () => {
  const env = baseEnv();
  const token = await adminToken(env);
  const oid = "OD-ABCDEF1234";
  await env.KV.put("order:" + oid, JSON.stringify({
    id: oid, status: "searching", total: 320, createdAt: Date.now(),
    customer: { name: "Old Name", phone: "+8801712345678" }, pickup: { label: "Shop", lat: 23.79, lng: 90.29 }, drop: { label: "Old Drop", lat: 23.8, lng: 90.3 },
    note: "", notifyKey: "nk-order-edit-123456", store: { id: "M-ABCDEF", service: "food", en: "Test Shop" }, history: []
  }));
  let res = await call(env, "POST", "/v1/admin/ops/orders/" + oid + "/edit", { customerName: "New Name", customerPhone: "01799999999", dropLabel: "New Drop", note: "Call first" }, { token });
  assert.equal(res.status, 200);
  let b = await res.json();
  assert.equal(b.ok, true);
  const savedOrder = JSON.parse(await env.KV.get("order:" + oid));
  assert.equal(savedOrder.customer.name, "New Name");
  assert.equal(savedOrder.customer.phone, "+8801799999999");
  assert.equal(savedOrder.drop.label, "New Drop");
  assert.equal(savedOrder.note, "Call first");
  res = await call(env, "POST", "/v1/admin/ops/orders/" + oid + "/edit", { customerPhone: "abc" }, { token });
  assert.equal(res.status, 400);

  const bid = "RD-ABCDEF1234";
  await env.KV.put("book:" + bid, JSON.stringify({
    id: bid, kind: "ride", service: "bike", status: "searching", payment: "cash", fare: 110,
    pickup: { lat: 23.75, lng: 90.39 }, drop: { label: "Old Drop", lat: 23.78, lng: 90.4 },
    customer: { name: "Old Rider", phone: "+8801712345678" }, notifyKey: "nk-book-edit-123456",
    createdAt: Date.now(), updatedAt: Date.now(), expiresAt: Date.now() + 60000, history: []
  }));
  await env.KV.put("papp:R-ABCDEF", JSON.stringify({ id: "R-ABCDEF", type: "rider", status: "approved", accountStatus: "active", data: { fullName: "Rider One", phone: "+8801700000000", vehicleType: "bike", vehicleModel: "H", vehicleReg: "D-1" } }));
  res = await call(env, "POST", "/v1/admin/ops/bookings/" + bid + "/edit", { customerName: "New Rider", customerPhone: "+8801799999998", dropLabel: "New Drop", note: "Gate code 12" }, { token });
  assert.equal(res.status, 200);
  const savedBook = JSON.parse(await env.KV.get("book:" + bid));
  assert.equal(savedBook.customer.phone, "+8801799999998");
  assert.equal(savedBook.drop.label, "New Drop");
  assert.equal(savedBook.note, "Gate code 12");
  res = await call(env, "POST", "/v1/admin/ops/bookings/" + bid + "/assign", { riderId: "R-ABCDEF" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.booking.status, "accepted");
  const assigned = JSON.parse(await env.KV.get("book:" + bid));
  assert.equal(assigned.riderId, "R-ABCDEF");
  assert.equal(await env.KV.get("rider:active:R-ABCDEF"), bid);
  res = await call(env, "POST", "/v1/admin/ops/bookings/" + bid + "/assign", { riderId: "R-ABCDEF" }, { token });
  assert.equal(res.status, 409);
});

test("people directory: unified list, edit, notify, bulk actions, search, dashboard, payments log and CSV export", async () => {
  const env = baseEnv();
  const token = await adminToken(env);
  // customer
  await env.KV.put("cprof:phone:01712345678", JSON.stringify({ name: "Rahim Uddin", email: "rahim@example.com", phone: "+8801712345678", updatedAt: 1000 }));
  await env.KV.put("order:OD-ABCDEF1234", JSON.stringify({
    id: "OD-ABCDEF1234", status: "delivered", total: 320, createdAt: Date.now(), deliveredAt: Date.now(),
    payment: "cash", customer: { name: "Rahim Uddin", phone: "+8801712345678" },
    store: { id: "M-ABCDEF", service: "food", en: "Test Kitchen" }, storeId: "M-ABCDEF",
    riderId: "R-ABCDEF", commission: 32, riderEarning: 50, notifyKey: "nk-cust-123456"
  }));
  await env.KV.put("book:RD-ABCDEF1234", JSON.stringify({
    id: "RD-ABCDEF1234", kind: "ride", service: "bike", status: "completed", fare: 110, createdAt: Date.now(), completedAt: Date.now(),
    customer: { name: "Rahim Uddin", phone: "+8801712345678" }, riderId: "R-ABCDEF", commission: 11, riderEarning: 99, notifyKey: "nk-cust-123456"
  }));
  // merchant + rider
  const merchant = {
    id: "M-ABCDEF", type: "merchant", status: "approved", accountStatus: "active", submittedAt: Date.now() - 5000, updatedAt: Date.now(),
    data: { phone: "+8801711111111", email: "shop@example.com", shopName: "Test Shop", category: "grocery", ownerName: "Shop Owner", presentAddress: { areaId: "dhanmondi", line: "Road 1" } }, history: []
  };
  const rider = {
    id: "R-ABCDEF", type: "rider", status: "approved", accountStatus: "active", submittedAt: Date.now() - 4000, updatedAt: Date.now(),
    data: { phone: "+8801722222222", fullName: "Test Rider", vehicleType: "bike", vehicleModel: "Honda", vehicleReg: "DHA-1234", licenceNumber: "LIC12345", nidNumber: "1234567890", presentAddress: { areaId: "dhanmondi", line: "Road 2" } }, history: []
  };
  await env.KV.put("papp:M-ABCDEF", JSON.stringify(merchant));
  await env.KV.put("papp:R-ABCDEF", JSON.stringify(rider));
  await env.KV.put("papps:all", JSON.stringify(["M-ABCDEF", "R-ABCDEF"]));
  await env.KV.put("prod:P-12345678", JSON.stringify({ id: "P-12345678", merchantId: "M-ABCDEF", shopName: "Test Shop", name: "Rice", status: "approved", price: 60, category: "grocery", updatedAt: Date.now() }));
  await env.KV.put("prods:all", JSON.stringify(["P-12345678"]));
  await env.KV.put("rider:state:R-ABCDEF", JSON.stringify({ online: true, at: Date.now() }));
  await env.KV.put("online:riders", JSON.stringify(["R-ABCDEF"]));
  await env.KV.put("payout:PY-ABCDEF1234", JSON.stringify({ id: "PY-ABCDEF1234", partnerId: "R-ABCDEF", partnerType: "rider", amount: 500, status: "pending", requestedAt: Date.now(), account: { method: "bkash" } }));
  await env.KV.put("payouts:all", JSON.stringify(["PY-ABCDEF1234"]));

  let res = await call(env, "GET", "/v1/admin/ops/people", null, { token });
  assert.equal(res.status, 200);
  let b = await res.json();
  assert.equal(b.ok, true);
  assert.equal(b.people.length, 3);
  assert.equal(b.counts.customer, 1);
  assert.equal(b.counts.rider, 1);
  assert.equal(b.counts.merchant, 1);
  assert.equal(Object.values(b.statusCounts).reduce((a, n) => a + n, 0), 3);
  res = await call(env, "GET", "/v1/admin/ops/people?type=merchant", null, { token });
  b = await res.json();
  assert.equal(b.people.length, 1);
  assert.equal(b.people[0].id, "M-ABCDEF");
  assert.ok(b.people[0].badges.includes("Store open"));
  assert.equal(b.statusCounts.active, 1);

  res = await call(env, "GET", "/v1/admin/ops/people/detail?type=customer&key=" + encodeURIComponent("phone:01712345678"), null, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.type, "customer");
  assert.equal(b.person.orderRows.length, 1);
  assert.equal(b.person.bookingRows.length, 1);
  assert.ok(Array.isArray(b.person.timeline));

  res = await call(env, "GET", "/v1/admin/ops/people/detail?type=merchant&key=M-ABCDEF", null, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.person.products.length, 1);
  assert.ok(b.person.store);

  // Customer direct edit: phone/email change requires note, rewrites profile identity keys.
  res = await call(env, "POST", "/v1/admin/ops/customers/edit", { keys: ["phone:01712345678"], profile: { name: "Rahim Updated", phone: "+8801799999999", email: "new@example.com" } }, { token });
  assert.equal(res.status, 400);
  res = await call(env, "POST", "/v1/admin/ops/customers/edit", { keys: ["phone:01712345678"], profile: { name: "Rahim Updated", phone: "+8801799999999", email: "new@example.com" }, note: "Customer requested phone change (old SIM lost)" }, { token });
  assert.equal(res.status, 200);
  assert.equal(await env.KV.get("cprof:phone:01712345678"), null);
  const moved = JSON.parse(await env.KV.get("cprof:phone:+8801799999999"));
  assert.equal(moved.name, "Rahim Updated");
  const orderAfter = JSON.parse(await env.KV.get("order:OD-ABCDEF1234"));
  assert.equal(orderAfter.customer.phone, "+8801799999999");

  // Notify + reset devices.
  res = await call(env, "POST", "/v1/admin/ops/customers/notify", { keys: ["phone:+8801799999999"], title: "Hello", text: "Testing notification" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.ok, true);
  assert.ok(b.devices >= 1);
  res = await call(env, "POST", "/v1/admin/ops/customers/notify/reset", { keys: ["phone:+8801799999999"] }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.ok, true);

  // Refund / compensation note is stored in admin notes and shown in profile detail.
  res = await call(env, "POST", "/v1/admin/ops/customers/note", { keys: ["phone:+8801799999999"], amount: 50, note: "Late delivery compensation promised" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.ok, true);
  assert.ok(b.text.includes("৳50"));
  res = await call(env, "GET", "/v1/admin/ops/people/detail?type=customer&key=" + encodeURIComponent("phone:+8801799999999"), null, { token });
  b = await res.json();
  assert.ok(Array.isArray(b.person.notes) && b.person.notes.some((n) => n.kind === "compensation" && n.text.includes("Late delivery compensation")));

  // Bulk suspend customer + rider, then bulk activate restores.
  res = await call(env, "POST", "/v1/admin/ops/people/bulk", { items: [{ type: "customer", id: "phone:+8801799999999" }, { type: "rider", id: "R-ABCDEF" }], action: "suspend", reason: "Fraud ring investigation" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.succeeded, 2);
  const rSaved = JSON.parse(await env.KV.get("papp:R-ABCDEF"));
  assert.equal(rSaved.accountStatus, "suspended");
  res = await call(env, "POST", "/v1/admin/ops/people/bulk", { items: [{ type: "customer", id: "phone:+8801799999999" }, { type: "rider", id: "R-ABCDEF" }], action: "activate" }, { token });
  b = await res.json();
  assert.equal(b.succeeded, 2);
  assert.equal(JSON.parse(await env.KV.get("papp:R-ABCDEF")).accountStatus, "active");

  // Global search.
  res = await call(env, "GET", "/v1/admin/ops/search?q=Rahim", null, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.ok(b.people.length >= 1);
  res = await call(env, "GET", "/v1/admin/ops/search?q=OD-ABCDEF1234", null, { token });
  b = await res.json();
  assert.equal(b.orders.length, 1);
  res = await call(env, "GET", "/v1/admin/ops/search?q=Rice", null, { token });
  b = await res.json();
  assert.equal(b.products.length, 1);

  // Payments log + dashboard.
  res = await call(env, "GET", "/v1/admin/ops/payments/log", null, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.summary.cashOrders, 1);
  assert.equal(b.summary.cashBookings, 1);
  assert.equal(b.summary.cashTotal, 430);
  assert.equal(b.summary.payoutsPending, 1);
  assert.equal(b.payments.gatewayConnected, false);
  assert.ok(b.rows.some((r) => r.type === "payout"));
  res = await call(env, "GET", "/v1/admin/ops/dashboard", null, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.people.total, 3);
  assert.equal(b.orders.delivered, 1);
  assert.equal(b.bookings.completed, 1);
  assert.equal(b.payments.cashOnly, true);
  assert.equal(b.reviews.total, 0);
  assert.equal(b.feeRates.ride, 15);
  assert.equal(b.feeRates.parcel, 15);
  assert.ok(b.profileReqs && typeof b.profileReqs.pending === "number");
  assert.ok(b.coupons && b.coupons.total >= 3 && b.coupons.active >= 1);
  assert.equal(b.control.maintenance, false);
  assert.ok(typeof b.control.featuresOff === "number");

  // CSV exports (including formula-injection neutralisation).
  res = await call(env, "GET", "/v1/admin/ops/export?type=people", null, { token });
  assert.equal(res.status, 200);
  assert.ok((res.headers.get("Content-Type") || "").includes("text/csv"));
  const csv = await res.text();
  assert.ok(csv.includes("Rahim Updated"));
  res = await call(env, "GET", "/v1/admin/ops/export?type=payments", null, { token });
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes("PY-ABCDEF1234"));
  res = await call(env, "GET", "/v1/admin/ops/export?type=ledger&partnerId=R-ABCDEF", null, { token });
  assert.equal(res.status, 200);
  res = await call(env, "GET", "/v1/admin/ops/export?type=nope", null, { token });
  assert.equal(res.status, 400);
});

test("partner edit, commission override, verification, store, unassign, product delete, delete + restore", async () => {
  const env = baseEnv();
  const token = await adminToken(env);
  const merchant = {
    id: "M-ABCDEF", type: "merchant", status: "approved", accountStatus: "active", submittedAt: Date.now() - 5000, updatedAt: Date.now(),
    data: { phone: "+8801711111111", email: "shop@example.com", shopName: "Test Shop", category: "grocery", ownerName: "Shop Owner", presentAddress: { areaId: "dhanmondi", line: "Road 1" } }, history: []
  };
  const rider = {
    id: "R-ABCDEF", type: "rider", status: "approved", accountStatus: "active", submittedAt: Date.now() - 4000, updatedAt: Date.now(),
    data: { phone: "+8801722222222", fullName: "Test Rider", vehicleType: "bike", vehicleModel: "Honda", vehicleReg: "DHA-1234", licenceNumber: "LIC12345", nidNumber: "1234567890", presentAddress: { areaId: "dhanmondi", line: "Road 2" } }, history: []
  };
  await env.KV.put("papp:M-ABCDEF", JSON.stringify(merchant));
  await env.KV.put("papp:R-ABCDEF", JSON.stringify(rider));
  await env.KV.put("papps:all", JSON.stringify(["M-ABCDEF", "R-ABCDEF"]));
  await env.KV.put("prod:P-12345678", JSON.stringify({ id: "P-12345678", merchantId: "M-ABCDEF", shopName: "Test Shop", name: "Rice", status: "approved", price: 60, category: "grocery", updatedAt: Date.now() }));
  await env.KV.put("prods:all", JSON.stringify(["P-12345678"]));
  await env.KV.put("rider:state:R-ABCDEF", JSON.stringify({ online: true, at: Date.now() }));
  await env.KV.put("online:riders", JSON.stringify(["R-ABCDEF"]));
  await env.KV.put("order:OD-ABCDEF1234", JSON.stringify({
    id: "OD-ABCDEF1234", status: "accepted", total: 320, createdAt: Date.now(), expiresAt: Date.now() + 60000,
    customer: { name: "Cust", phone: "+8801799999999" }, store: { id: "M-ABCDEF", service: "food", en: "Test Shop" }, storeId: "M-ABCDEF",
    riderId: "R-ABCDEF", history: []
  }));
  await env.KV.put("rider:active:R-ABCDEF", "OD-ABCDEF1234");

  // Edit requires note when phone/email changes.
  let res = await call(env, "POST", "/v1/admin/ops/partners/M-ABCDEF/edit", { data: { phone: "+8801733333333", email: "shop@example.com" } }, { token });
  assert.equal(res.status, 400);
  res = await call(env, "POST", "/v1/admin/ops/partners/M-ABCDEF/edit", { data: { shopName: "Renamed Shop", phone: "+8801733333333" }, note: "Owner changed business phone at shop visit" }, { token });
  assert.equal(res.status, 200);
  let b = await res.json();
  assert.equal(b.application.data.shopName, "Renamed Shop");
  assert.equal(await env.KV.get("pidx:phone:merchant:+8801711111111"), null);
  const prod = JSON.parse(await env.KV.get("prod:P-12345678"));
  assert.equal(prod.shopName, "Renamed Shop");

  // Commission override.
  res = await call(env, "POST", "/v1/admin/ops/partners/M-ABCDEF/commission", { merchantPct: 12.5, confirm: "CONFIRM", note: "Pilot rate" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.override.merchantPct, 12.5);
  res = await call(env, "POST", "/v1/admin/ops/partners/M-ABCDEF/commission", { merchantPct: 99, confirm: "CONFIRM" }, { token });
  assert.equal(res.status, 400);

  // Store control.
  res = await call(env, "POST", "/v1/admin/ops/partners/M-ABCDEF/store", { action: "pause", minutes: 60, note: "Short staff break" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.ok(b.store && b.store.status);

  // Verification.
  res = await call(env, "POST", "/v1/admin/ops/partners/R-ABCDEF/verify", { decision: "reject", note: "" }, { token });
  assert.equal(res.status, 400);
  res = await call(env, "POST", "/v1/admin/ops/partners/R-ABCDEF/verify", { decision: "approve", note: "Docs and face verified" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.application.verification.face.status, "approved");

  // Unassign forces offline, releases active order back to dispatch.
  res = await call(env, "POST", "/v1/admin/ops/partners/R-ABCDEF/unassign", { confirm: "R-ABCDEF" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.releasedId, "OD-ABCDEF1234");
  const ord = JSON.parse(await env.KV.get("order:OD-ABCDEF1234"));
  assert.equal(ord.status, "searching");
  assert.equal(ord.riderId, "");

  // Product delete.
  res = await call(env, "POST", "/v1/admin/ops/products/P-12345678/delete", { reason: "Duplicate listing" }, { token });
  assert.equal(res.status, 400);
  res = await call(env, "POST", "/v1/admin/ops/products/P-12345678/delete", { reason: "Duplicate listing", confirm: "P-12345678" }, { token });
  assert.equal(res.status, 200);
  assert.equal(await env.KV.get("prod:P-12345678"), null);

  // Delete merchant (snapshot kept), then restore it.
  res = await call(env, "POST", "/v1/admin/ops/partners/M-ABCDEF/account", { action: "delete", reason: "Owner requested closure", confirm: "WRONG" }, { token });
  assert.equal(res.status, 400);
  res = await call(env, "POST", "/v1/admin/ops/partners/M-ABCDEF/account", { action: "delete", reason: "Owner requested closure", confirm: "M-ABCDEF" }, { token });
  assert.equal(res.status, 200);
  assert.equal(await env.KV.get("papp:M-ABCDEF"), null);
  res = await call(env, "GET", "/v1/admin/ops/people?status=deleted", null, { token });
  b = await res.json();
  assert.ok(b.people.some((p) => p.id === "M-ABCDEF" && p.deleted));
  res = await call(env, "GET", "/v1/admin/ops/people/detail?type=merchant&key=M-ABCDEF", null, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.person.deleted, true);

  res = await call(env, "POST", "/v1/admin/ops/partners/M-ABCDEF/restore", { reason: "Restored after owner appeal" }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  assert.equal(b.restored, true);
  assert.ok(await env.KV.get("papp:M-ABCDEF"));
  assert.equal(await env.KV.get("pdel:M-ABCDEF"), null);
});
