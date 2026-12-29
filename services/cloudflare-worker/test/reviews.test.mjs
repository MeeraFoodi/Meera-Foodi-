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


async function applyMerchant(env, over = {}) {
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await upload(env));
  const data = Object.assign({
    ownerName: "Rahima Begum", shopName: "Rahima Store", category: "toy", phone: "+8801812345678", nidNumber: "1995123456789",
    nidFront: ids[0], nidBack: ids[1], shopPhotos: [ids[2], ids[3]], tradeLicenceNo: "TR-9988", tradeLicencePhoto: ids[4],
    selfiePhoto: ids[5], faceReadyAt: "2026-12-29T18:00",
    presentAddress: { areaId: "mirpur", line: "Shop 3, Mirpur 10 Circle" },
    permanentAddress: { areaId: "mirpur", line: "House 9, Block B, Mirpur" },
    account: { method: "bank", name: "Rahima Begum", number: "1234567890123", bankName: "Sonali Bank" },
    agreeTerms: true, email: "rahima.store@gmail.com"
  }, over);
  return j(env, "POST", "/v1/partner/apply", { type: "merchant", data });
}

async function deliverOrder(env, created) {
  const id = created.order.id;
  const otp = created.order.deliveryOtp;
  const r = await approvedRider(env);
  const rt = r.token;
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });
  await j(env, "POST", "/v1/rider/location", { lat: 23.747, lng: 90.375 }, { token: rt });
  let x = await j(env, "POST", "/v1/rider/orders/" + id + "/accept", {}, { token: rt });
  assert.equal(x.ok, true, JSON.stringify(x));
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/arrive", {}, { token: rt });
  assert.equal(x.ok, true, JSON.stringify(x));
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/pickup", {}, { token: rt });
  assert.equal(x.ok, true, JSON.stringify(x));
  x = await j(env, "POST", "/v1/rider/orders/" + id + "/deliver", { otp }, { token: rt });
  assert.equal(x.ok, true, JSON.stringify(x));
  return { orderId: id, riderToken: rt };
}

test("product reviews: delivered items only, one per item, admin moderation controls public visibility and catalogue ratings", async () => {
  const env = await makeEnv();
  const applied = await applyMerchant(env);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const storeId = applied.application.id;
  const mt = applied.token;
  const dec = await adminCall(env, "POST", "/v1/admin/ops/partners/" + storeId + "/decision", { decision: "approve", note: "ok" });
  assert.equal(dec.ok, true);
  const m1 = await upload(env);
  const m2 = await upload(env);
  const p1 = await j(env, "POST", "/v1/partner/products", { name: "Toy car", nameBn: "খেলনা গাড়ি", category: "toy", price: 450, image: m1, stock: 5 }, { token: mt });
  const p2 = await j(env, "POST", "/v1/partner/products", { name: "Toy ball", nameBn: "খেলনা বল", category: "toy", price: 120, image: m2, stock: 5 }, { token: mt });
  assert.equal(p1.ok, true); assert.equal(p2.ok, true);
  await adminCall(env, "POST", "/v1/admin/ops/products/" + p1.product.id + "/decision", { decision: "approve" });
  await adminCall(env, "POST", "/v1/admin/ops/products/" + p2.product.id + "/decision", { decision: "approve" });

  const created = await j(env, "POST", "/v1/orders", orderBody({
    storeId,
    items: [{ productId: p1.product.id, qty: 1 }, { productId: p2.product.id, qty: 1 }]
  }));
  assert.equal(created.ok, true, JSON.stringify(created));
  const orderId = created.order.id;
  assert.equal(created.order.reviews.length, 0);

  /* A review cannot be posted before delivery. */
  let r = await j(env, "POST", "/v1/orders/" + orderId + "/reviews", { productId: p1.product.id, variant: 0, stars: 5, text: "দারুণ" });
  assert.equal(r.error, "not_completed");
  r = await j(env, "POST", "/v1/orders/OD-FFFFFFFF99/reviews", { productId: p1.product.id, stars: 5, text: "দারুণ" });
  assert.equal(r.error, "not_found");

  await deliverOrder(env, created);

  /* Validation once delivered. */
  r = await j(env, "POST", "/v1/orders/" + orderId + "/reviews", { productId: p1.product.id, variant: 0, stars: 6, text: "ok" });
  assert.equal(r.error, "invalid_rating");
  r = await j(env, "POST", "/v1/orders/" + orderId + "/reviews", { productId: p1.product.id, variant: 0, stars: 5, text: " " });
  assert.equal(r.error, "invalid_review_text");
  r = await j(env, "POST", "/v1/orders/" + orderId + "/reviews", { productId: "P-00000000", variant: 0, stars: 5, text: "ok" });
  assert.equal(r.error, "invalid_item");
  r = await j(env, "POST", "/v1/orders/" + orderId + "/reviews", { productId: p1.product.id, variant: 2, stars: 5, text: "ok" });
  assert.equal(r.error, "invalid_item");

  /* Submit one review per item; duplicate item is rejected. */
  r = await j(env, "POST", "/v1/orders/" + orderId + "/reviews", { productId: p1.product.id, variant: 0, stars: 5, text: "খেলনা গাড়িটা খুব সুন্দর" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.review.status, "pending");
  assert.equal(r.order.reviews.length, 1);
  const dup = await j(env, "POST", "/v1/orders/" + orderId + "/reviews", { productId: p1.product.id, variant: 0, stars: 4, text: "আবার" });
  assert.equal(dup.error, "already_reviewed");
  r = await j(env, "POST", "/v1/orders/" + orderId + "/reviews", { productId: p2.product.id, variant: 0, stars: 2, text: "বলটা ছোট" });
  assert.equal(r.ok, true);
  assert.equal(r.order.reviews.length, 2);
  const fetched = await j(env, "GET", "/v1/orders/" + orderId);
  assert.equal(fetched.order.reviews.length, 2);

  /* Pending reviews are not public and do not affect ratings yet. */
  let pub = await j(env, "GET", "/v1/reviews?productId=" + p1.product.id);
  assert.equal(pub.ok, true);
  assert.equal(pub.total, 0);
  assert.equal(pub.rating.count, 0);
  pub = await j(env, "GET", "/v1/reviews?storeId=" + storeId);
  assert.equal(pub.total, 0);
  pub = await j(env, "GET", "/v1/reviews");
  assert.equal(pub.error, "invalid_request");
  let cat = await j(env, "GET", "/v1/catalog/products?q=Toy");
  assert.equal(cat.products.find((x) => x.id === p1.product.id).rating, 0);
  assert.equal(cat.products.find((x) => x.id === p1.product.id).reviewCount, 0);

  /* Admin moderation list + approve. */
  let list = await adminCall(env, "GET", "/v1/admin/ops/reviews?status=pending");
  assert.equal(list.ok, true);
  assert.equal(list.total, 2);
  assert.equal(list.stats.pending, 2);
  const rev1 = list.reviews.find((x) => x.productId === p1.product.id);
  const rev2 = list.reviews.find((x) => x.productId === p2.product.id);
  assert.ok(rev1 && rev2);
  assert.equal(rev1.customerName, "Rahim Uddin");
  assert.equal(rev1.orderId, orderId);
  let dec1 = await adminCall(env, "POST", "/v1/admin/ops/reviews/" + rev1.id + "/decision", { decision: "approve" });
  assert.equal(dec1.ok, true, JSON.stringify(dec1));
  assert.equal(dec1.review.status, "approved");

  /* Public endpoint shows the approved review with a masked name and summary. */
  pub = await j(env, "GET", "/v1/reviews?productId=" + p1.product.id);
  assert.equal(pub.total, 1);
  assert.equal(pub.reviews[0].customerName, "Rahim U.");
  assert.equal(pub.reviews[0].text, "খেলনা গাড়িটা খুব সুন্দর");
  assert.equal(pub.reviews[0].stars, 5);
  assert.equal(pub.rating.count, 1);
  assert.equal(pub.rating.average, 5);
  assert.equal(pub.breakdown[5], 1);
  assert.equal(pub.reviews[0].orderId, undefined);

  /* Catalogue product and store now expose the approved rating. */
  cat = await j(env, "GET", "/v1/catalog/products?q=Toy");
  const cp1 = cat.products.find((x) => x.id === p1.product.id);
  assert.equal(cp1.rating, 5);
  assert.equal(cp1.reviewCount, 1);
  assert.equal(cat.stores.find((s) => s.id === storeId).rating, 5);
  assert.equal(cat.stores.find((s) => s.id === storeId).reviewCount, 1);

  /* Rejecting requires a note; rejected reviews stay hidden. */
  let rej = await adminCall(env, "POST", "/v1/admin/ops/reviews/" + rev2.id + "/decision", { decision: "reject" });
  assert.equal(rej.error, "note_required");
  rej = await adminCall(env, "POST", "/v1/admin/ops/reviews/" + rev2.id + "/decision", { decision: "reject", note: "ছবি নেই" });
  assert.equal(rej.ok, true);
  assert.equal(rej.review.status, "rejected");
  assert.equal(rej.review.rejectReason, "ছবি নেই");
  pub = await j(env, "GET", "/v1/reviews?productId=" + p2.product.id);
  assert.equal(pub.total, 0);
  pub = await j(env, "GET", "/v1/reviews?storeId=" + storeId);
  assert.equal(pub.total, 1);
  cat = await j(env, "GET", "/v1/catalog/products?q=Toy");
  assert.equal(cat.products.find((x) => x.id === p2.product.id).rating, 0);

  /* Rejecting a previously approved review removes its rating; re-approving restores it. */
  rej = await adminCall(env, "POST", "/v1/admin/ops/reviews/" + rev1.id + "/decision", { decision: "reject", note: "হটিয়ে দেওয়া হলো" });
  assert.equal(rej.ok, true);
  pub = await j(env, "GET", "/v1/reviews?productId=" + p1.product.id);
  assert.equal(pub.total, 0);
  assert.equal(pub.rating.count, 0);
  cat = await j(env, "GET", "/v1/catalog/products?q=Toy");
  assert.equal(cat.products.find((x) => x.id === p1.product.id).rating, 0);
  assert.equal(cat.stores.find((s) => s.id === storeId).rating, 0);
  dec1 = await adminCall(env, "POST", "/v1/admin/ops/reviews/" + rev1.id + "/decision", { decision: "approve" });
  assert.equal(dec1.ok, true);
  pub = await j(env, "GET", "/v1/reviews?productId=" + p1.product.id);
  assert.equal(pub.total, 1);
  assert.equal(pub.rating.average, 5);
  cat = await j(env, "GET", "/v1/catalog/products?q=Toy");
  assert.equal(cat.products.find((x) => x.id === p1.product.id).rating, 5);
  assert.equal(cat.stores.find((s) => s.id === storeId).rating, 5);

  /* Admin edge cases + audit trail + status filters. */
  let bad = await adminCall(env, "POST", "/v1/admin/ops/reviews/RV-0000000000/decision", { decision: "approve" });
  assert.equal(bad.error, "not_found");
  bad = await adminCall(env, "POST", "/v1/admin/ops/reviews/" + rev1.id + "/decision", { decision: "maybe" });
  assert.equal(bad.error, "invalid_decision");
  list = await adminCall(env, "GET", "/v1/admin/ops/reviews?status=rejected");
  assert.equal(list.total, 1);
  assert.equal(list.stats.approved, 1);
  assert.equal(list.stats.rejected, 1);
  const audit = await adminCall(env, "GET", "/v1/admin/ops/audit");
  assert.ok(audit.entries.some((e) => e.action === "review.approved"));
  assert.ok(audit.entries.some((e) => e.action === "review.rejected"));
});
