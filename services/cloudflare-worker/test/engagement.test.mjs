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
const adminCall = (env, method, path, body) => j(env, method, path, body, { origin: ADMIN_ORIGIN, token: env._adminToken });

async function seedMerchant(env) {
  await env.KV.put("papp:M-ABC123", JSON.stringify({
    id: "M-ABC123", type: "merchant", status: "approved", submittedAt: 1, updatedAt: 2,
    data: {
      ownerName: "Test Owner", shopName: "Test Bazar", phone: "+8801711111111", category: "grocery",
      presentAddress: { areaId: "gulshan", line: "Road 1, Gulshan" }, permanentAddress: { areaId: "gulshan", line: "Road 1, Gulshan" }
    }
  }));
  await env.KV.put("prod:P-DEADBEEF", JSON.stringify({
    id: "P-DEADBEEF", merchantId: "M-ABC123", shopName: "Test Bazar", name: "Test Rice", nameBn: "টেস্ট চাল",
    category: "grocery", price: 120, unit: "kg", stock: 3, description: "Fresh", image: "", status: "approved", createdAt: 1, updatedAt: 2
  }));
  await env.KV.put("prod:P-BAD00000", JSON.stringify({
    id: "P-BAD00000", merchantId: "M-ABC123", shopName: "Test Bazar", name: "Unapproved", nameBn: "",
    category: "grocery", price: 50, unit: "kg", stock: 3, description: "", image: "", status: "pending", createdAt: 1, updatedAt: 2
  }));
}

test("approved merchant product is orderable via /v1/orders with server pricing, stock check, coupons and device notifications", async () => {
  const env = await makeEnv();
  await seedMerchant(env);
  const key = "device_key_1234567890abcdef";
  const body = (over = {}) => Object.assign({
    storeId: "M-ABC123",
    items: [{ productId: "P-DEADBEEF", qty: 2 }],
    delivery: { name: "Home", label: "House 5, Road 2, Gulshan", lat: 23.7925, lng: 90.4078 },
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    notifyKey: key
  }, over);

  // Pending product rejected; stock limit enforced.
  let r = await j(env, "POST", "/v1/orders", body({ items: [{ productId: "P-BAD00000", qty: 1 }] }));
  assert.equal(r.error, "invalid_item");
  r = await j(env, "POST", "/v1/orders", body({ items: [{ productId: "P-DEADBEEF", qty: 4 }] }));
  assert.equal(r.error, "out_of_stock");

  // 2 x 120 + 40 grocery delivery = 280; client-sent prices ignored.
  r = await j(env, "POST", "/v1/orders", body({ total: 1, deliveryFee: 1, subtotal: 1 }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.order.id, /^OD-[A-F0-9]{10}$/);
  assert.equal(r.order.store.id, "M-ABC123");
  assert.equal(r.order.service, "grocery");
  assert.equal(r.order.subtotal, 240);
  assert.equal(r.order.deliveryFee, 40);
  assert.equal(r.order.total, 280);
  assert.equal(r.order.items[0].productId, "P-DEADBEEF");
  assert.equal(r.order.items[0].nameBn, "টেস্ট চাল");
  assert.equal(r.order.items[0].unitPrice, 120);
  assert.equal(r.order.notifyKey, undefined);
  assert.equal(r.order.store.areaEn, "Gulshan, Dhaka");
  const id = r.order.id;

  // Coupon is server-calculated: 3 x 120 + 40 = 400; 20% of 360 = 72 off -> 328.
  r = await j(env, "POST", "/v1/orders", body({ couponCode: "meera20", items: [{ productId: "P-DEADBEEF", qty: 3 }] }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.order.discount, 72);
  assert.equal(r.order.couponCode, "MEERA20");
  assert.equal(r.order.total, 328);
  r = await j(env, "POST", "/v1/orders", body({ couponCode: "NOPE" }));
  assert.equal(r.error, "invalid_coupon");

  // Created + cancelled notifications appear in the device inbox only for the right key.
  await j(env, "POST", "/v1/orders/" + id + "/cancel", {});
  const inbox = await j(env, "POST", "/v1/notifications/list", { key });
  assert.equal(inbox.ok, true);
  assert.equal(inbox.notifications.length, 3);
  assert.ok(inbox.notifications.every((n) => /^OD-[A-F0-9]{10}$/.test(n.ref)));
  assert.equal(inbox.notifications.filter((n) => n.ref === id).length, 2);
  assert.ok(inbox.notifications.some((n) => /cancelled/i.test(n.title)));
  const other = await j(env, "POST", "/v1/notifications/list", { key: "another_device_key_1234567890" });
  assert.equal(other.notifications.length, 0);
  const bad = await j(env, "POST", "/v1/notifications/list", { key: "short" });
  assert.equal(bad.error, "invalid_key");
});

test("support ticket can be created, followed up, listed and answered by admin; reply reaches device inbox", async () => {
  const env = await makeEnv();
  const key = "support_device_key_1234567890";
  let r = await j(env, "POST", "/v1/support/tickets", {
    name: "Rahim", phone: "01812345678", subject: "Order issue", message: "My order has not arrived yet.", notifyKey: key
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.ticket.id, /^ST-[A-F0-9]{10}$/);
  assert.equal(r.ticket.status, "open");
  assert.equal(r.ticket.notifyKey, undefined);
  const id = r.ticket.id;

  r = await j(env, "POST", "/v1/support/tickets", { name: "R", phone: "123", subject: "x", message: "y" });
  assert.equal(r.error, "invalid_name");
  r = await j(env, "POST", "/v1/support/tickets/" + id + "/reply", { message: "Adding more detail." });
  assert.equal(r.ok, true);
  assert.equal(r.ticket.history.length, 2);
  r = await j(env, "GET", "/v1/support/tickets/" + id);
  assert.equal(r.ticket.status, "open");

  // Admin list + reply resolves the ticket and pushes an in-app notification.
  const list = await adminCall(env, "GET", "/v1/admin/ops/support");
  assert.equal(list.ok, true);
  assert.equal(list.tickets.length, 1);
  assert.equal(list.tickets[0].phone, "+8801812345678");
  const reply = await adminCall(env, "POST", "/v1/admin/ops/support/" + id + "/reply", { message: "We are checking it now.", status: "resolved" });
  assert.equal(reply.ok, true, JSON.stringify(reply));
  assert.equal(reply.ticket.status, "resolved");
  const inbox = await j(env, "POST", "/v1/notifications/list", { key });
  assert.equal(inbox.notifications.length, 2);
  assert.ok(inbox.notifications.some((n) => /resolved/i.test(n.title)));
  const closed = await j(env, "POST", "/v1/support/tickets/" + id + "/reply", { message: "Thanks" });
  assert.equal(closed.error, "ticket_resolved");
});

test("public catalogue exposes approved merchant storefronts with matching fees", async () => {
  const env = await makeEnv();
  await seedMerchant(env);
  const cat = await j(env, "GET", "/v1/catalog/products");
  assert.equal(cat.ok, true);
  assert.equal(cat.products.length, 1);
  assert.equal(cat.products[0].id, "P-DEADBEEF");
  assert.equal(cat.products[0].storeId, "M-ABC123");
  assert.equal(cat.products[0].deliveryFee, 40);
  assert.equal(cat.stores.length, 1);
  assert.equal(cat.stores[0].id, "M-ABC123");
  assert.equal(cat.stores[0].service, "grocery");
  assert.equal(cat.stores[0].name, "Test Bazar");
  assert.equal(cat.stores[0].deliveryFee, 40);
  assert.equal(cat.stores[0].areaBn, "গুলশান, ঢাকা");
  assert.equal(cat.stores[0].productCount, 1);
  const stores = await j(env, "GET", "/v1/catalog/stores");
  assert.equal(stores.ok, true);
  assert.equal(stores.stores.length, 1);
});
