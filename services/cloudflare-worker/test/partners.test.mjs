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

function b64url(buf) { return Buffer.from(buf).toString("base64url"); }

/* Seed an enrolled admin + a valid super_admin session straight into KV (login itself is covered by admin.test.mjs). */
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
  }), env, opts.fetchImpl);
  return res;
}
async function j(env, method, path, body, opts) { return (await call(env, method, path, body, opts)).json(); }
function adminCall(env, method, path, body, extra = {}) {
  return j(env, method, path, body, { origin: ADMIN_ORIGIN, token: env._adminToken, ...extra });
}

const TINY_JPG = "data:image/jpeg;base64," + Buffer.alloc(300, 7).toString("base64");

async function upload(env, token) {
  const headers = { Authorization: token ? "Bearer " + token : undefined };
  const r = await j(env, "POST", "/v1/partner/media", { dataUrl: TINY_JPG }, { headers });
  assert.equal(r.ok, true, "media upload failed: " + JSON.stringify(r));
  return r.id;
}

async function validRider(env, token) {
  const [nidFront, nidBack, licencePhoto, vehiclePhoto, selfiePhoto] = [];
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(await upload(env, token));
  return {
    type: "rider",
    data: {
      fullName: "Karim Mia", phone: "01712345678", nidNumber: "1990123456789",
      nidFront: ids[0], nidBack: ids[1], licenceNumber: "DK-123456", licencePhoto: ids[2],
      vehicleType: "bike", vehicleModel: "Bajaj Pulsar 150", vehicleReg: "Dhaka Metro-HA-12-3456", vehiclePhoto: ids[3],
      selfiePhoto: ids[4], faceReadyAt: "2026-12-29T10:30",
      presentAddress: { areaId: "dhanmondi", line: "House 12, Road 5, Dhanmondi" },
      permanentAddress: { areaId: "mirpur", line: "House 4, Block C, Mirpur" },
      account: { method: "bkash", name: "Karim Mia", number: "01712345678" },
      agreeTerms: true
    }
  };
}

test("fees are public and media upload/serve works with validation", async () => {
  const env = await makeEnv();
  const fees = await j(env, "GET", "/v1/partner/fees");
  assert.equal(fees.ok, true);
  assert.equal(fees.fees.rider.rideCommissionPct, 15);
  assert.ok(fees.fees.merchant.categories.some(c => c.id === "food" && c.pct === 18));

  const up = await j(env, "POST", "/v1/partner/media", { dataUrl: TINY_JPG });
  assert.equal(up.ok, true);
  assert.match(up.id, /^[a-f0-9]{24}$/);
  const img = await call(env, "GET", "/v1/media/" + up.id);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("Content-Type"), "image/jpeg");
  assert.equal((await img.arrayBuffer()).byteLength, 300);

  const bad = await j(env, "POST", "/v1/partner/media", { dataUrl: "data:text/html;base64,PHNjcmlwdD4=" });
  assert.equal(bad.ok, false); assert.equal(bad.error, "invalid_image");
  const missing = await call(env, "GET", "/v1/media/aaaaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(missing.status, 404);
});

test("rider application: auto-check issues, complete submit, status, account update, duplicate guard, restore", async () => {
  const env = await makeEnv();

  /* empty application → stored as needs_info with a list of missing fields, no review deadline yet */
  const empty = await j(env, "POST", "/v1/partner/apply", { type: "rider", data: {} });
  assert.equal(empty.ok, true);
  assert.equal(empty.application.status, "needs_info");
  assert.equal(empty.application.autoVerified, false);
  assert.equal(empty.application.reviewDueAt, 0);
  assert.ok(empty.application.issues.some(i => i.field === "nidFront" && i.code === "required"));
  assert.ok(empty.application.issues.some(i => i.field === "presentAddress.line"));
  assert.ok(empty.application.issues.some(i => i.field === "account.number"));
  const token = empty.token;

  /* resubmit with a complete, valid payload using the partner token */
  const data = await validRider(env, token);
  const before = Date.now();
  const ok = await j(env, "POST", "/v1/partner/apply", data, { token });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.application.status, "pending_review");
  assert.equal(ok.application.autoVerified, true);
  assert.equal(ok.application.issues.length, 0);
  assert.equal(ok.application.faceCheck, "manual_review");
  assert.match(ok.application.id, /^R-[A-F0-9]{6}$/);
  assert.ok(ok.application.reviewDueAt >= before + 24 * 3600 * 1000 - 1000);
  assert.ok(ok.application.feesSnapshot.rider.rideCommissionPct === 15);
  assert.equal(ok.application.data.fullName, "Karim Mia");
  assert.equal(ok.application.data.phone, "+8801712345678");
  assert.equal(ok.application.token, undefined);

  /* invalid inputs are caught by automatic checks */
  const token2 = ok.token;
  const badMedia = await j(env, "POST", "/v1/partner/apply", { type: "rider", data: { ...data.data, nidFront: "aaaaaaaaaaaaaaaaaaaaaaaa" } }, { token: token2 });
  assert.equal(badMedia.application.status, "needs_info");
  assert.ok(badMedia.application.issues.some(i => i.field === "nidFront" && i.code === "media_missing"));
  /* put it back to pending for the rest of the flow */
  const re = await j(env, "POST", "/v1/partner/apply", data, { token: token2 });
  assert.equal(re.application.status, "pending_review");
  const appId = re.application.id;

  /* duplicate phone with a new application is rejected */
  const dup = await j(env, "POST", "/v1/partner/apply", data);
  assert.equal(dup.ok, false); assert.equal(dup.error, "already_applied");

  /* partner/me returns the application, fees and ledger summary */
  const me = await j(env, "GET", "/v1/partner/me", null, { token: token2 });
  assert.equal(me.ok, true);
  assert.equal(me.application.id, appId);
  assert.equal(me.ledgerBalance, 0);
  assert.deepEqual(me.products, []);
  assert.equal((await j(env, "GET", "/v1/partner/me")).error, "invalid_token");

  /* update payout account */
  const acc = await j(env, "PUT", "/v1/partner/account", { account: { method: "nagad", name: "Karim Mia", number: "01812345678" } }, { token: token2 });
  assert.equal(acc.ok, true);
  assert.equal(acc.application.data.account.method, "nagad");
  const badAcc = await j(env, "PUT", "/v1/partner/account", { account: { method: "bank", name: "K", number: "12" } }, { token: token2 });
  assert.equal(badAcc.ok, false); assert.equal(badAcc.error, "invalid_account");

  /* restore access on another device with application id + registered phone */
  const restored = await j(env, "POST", "/v1/partner/restore", { id: appId, phone: "01712345678" });
  assert.equal(restored.ok, true);
  assert.ok(restored.token.length > 20);
  assert.equal((await j(env, "GET", "/v1/partner/me", null, { token: restored.token })).application.id, appId);
  const wrong = await j(env, "POST", "/v1/partner/restore", { id: appId, phone: "01999999999" });
  assert.equal(wrong.ok, false); assert.equal(wrong.error, "not_found");

  /* earnings ledger starts empty */
  const earn = await j(env, "GET", "/v1/partner/earnings", null, { token: token2 });
  assert.equal(earn.ok, true); assert.equal(earn.balance, 0); assert.deepEqual(earn.entries, []);
});

test("partner admin routes require a super_admin session and the admin origin", async () => {
  const env = await makeEnv();
  assert.equal((await j(env, "GET", "/v1/admin/ops/overview", null, { origin: ADMIN_ORIGIN })).error, "unauthorized");
  assert.equal((await j(env, "GET", "/v1/admin/ops/overview", null, { origin: WEB_ORIGIN, token: env._adminToken })).error, "bad_origin");
  assert.equal((await call(env, "GET", "/v1/admin/ops/overview", null, { origin: WEB_ORIGIN, token: env._adminToken })).status, 403);
  const ov = await adminCall(env, "GET", "/v1/admin/ops/overview");
  assert.equal(ov.ok, true);
  assert.equal(ov.partners.total, 0);
  assert.equal(ov.reviewSlaHours, 24);
});

test("merchant flow: apply → admin approve → product moderation → public catalogue; ledger and fees", async () => {
  const env = await makeEnv();

  /* merchant application */
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await upload(env, null));
  const data = {
    type: "merchant",
    data: {
      ownerName: "Rahima Begum", shopName: "Rahima Store", category: "toy", phone: "+8801812345678", nidNumber: "1995123456789",
      nidFront: ids[0], nidBack: ids[1], shopPhotos: [ids[2], ids[3]], tradeLicenceNo: "TR-9988", tradeLicencePhoto: ids[4],
      selfiePhoto: ids[5], faceReadyAt: "2026-12-29T18:00",
      presentAddress: { areaId: "mirpur", line: "Shop 3, Mirpur 10 Circle" },
      permanentAddress: { areaId: "mirpur", line: "House 9, Block B, Mirpur" },
      account: { method: "bank", name: "Rahima Begum", number: "1234567890123", bankName: "Sonali Bank" },
      agreeTerms: true
    }
  };
  const applied = await j(env, "POST", "/v1/partner/apply", data);
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.application.status, "pending_review");
  assert.equal(applied.application.autoVerified, true);
  const appId = applied.application.id;
  const token = applied.token;
  assert.match(appId, /^M-[A-F0-9]{6}$/);

  /* a pending merchant cannot add products yet */
  const early = await j(env, "POST", "/v1/partner/products", { name: "Toy car", category: "toy", price: 450, image: "https://meerafoodi.xyz/img/products/baby.jpg", stock: 5 }, { token });
  assert.equal(early.ok, false); assert.equal(early.error, "not_approved");

  /* admin sees the application and can inspect it */
  const list = await adminCall(env, "GET", "/v1/admin/ops/partners?type=merchant&status=pending_review");
  assert.equal(list.ok, true); assert.equal(list.total, 1);
  const one = await adminCall(env, "GET", "/v1/admin/ops/partners/" + appId);
  assert.equal(one.ok, true); assert.equal(one.application.data.shopName, "Rahima Store");
  assert.equal(one.fees.merchant.categories.find(c => c.id === "toy").pct, 10);

  /* reject needs a note; approve works */
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/decision", { decision: "reject", note: "" })).error, "note_required");
  const approved = await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/decision", { decision: "approve", note: "Documents checked" });
  assert.equal(approved.ok, true);
  assert.equal(approved.application.status, "approved");
  assert.ok(approved.application.approvedAt > 0);
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/decision", { decision: "approve", note: "" })).error, "already_approved");

  /* partner can now add a product; image must be an uploaded media id or our /img/ library URL */
  const badImg = await j(env, "POST", "/v1/partner/products", { name: "Toy car", category: "toy", price: 450, image: "https://evil.example/x.jpg" }, { token });
  assert.equal(badImg.ok, false); assert.equal(badImg.error, "invalid_product");
  const mediaId = await upload(env, token);
  const created = await j(env, "POST", "/v1/partner/products", { name: "Toy car", nameBn: "খেলনা গাড়ি", category: "toy", price: 450, unit: "পিস", stock: 5, description: "Remote control car", image: mediaId }, { token });
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(created.product.status, "pending");
  assert.ok(created.product.imageUrl.endsWith("/v1/media/" + mediaId));
  const prodId = created.product.id;

  /* pending products do not appear in the public catalogue; admin approves it */
  assert.equal((await j(env, "GET", "/v1/catalog/products?q=toy")).total, 0);
  const pending = await adminCall(env, "GET", "/v1/admin/ops/products?status=pending");
  assert.equal(pending.total, 1);
  const pApproved = await adminCall(env, "POST", "/v1/admin/ops/products/" + prodId + "/decision", { decision: "approve" });
  assert.equal(pApproved.product.status, "approved");

  const cat = await j(env, "GET", "/v1/catalog/products?q=" + encodeURIComponent("খেলনা"));
  assert.equal(cat.total, 1);
  assert.equal(cat.products[0].nameBn, "খেলনা গাড়ি");
  assert.equal((await j(env, "GET", "/v1/catalog/products?category=food")).total, 0);
  assert.equal((await j(env, "GET", "/v1/catalog/products?q=toy&category=toy")).total, 1);
  assert.ok(cat.categories.some(c => c.id === "gadget"));

  /* editing sends the product back to moderation; deleting removes it */
  const edited = await j(env, "PUT", "/v1/partner/products/" + prodId, { name: "Toy car", nameBn: "খেলনা গাড়ি", category: "toy", price: 500, image: mediaId }, { token });
  assert.equal(edited.ok, true); assert.equal(edited.product.status, "pending"); assert.equal(edited.product.price, 500);
  assert.equal((await j(env, "GET", "/v1/catalog/products")).total, 0);
  const mine = await j(env, "GET", "/v1/partner/products", null, { token });
  assert.equal(mine.products.length, 1);
  const del = await j(env, "DELETE", "/v1/partner/products/" + prodId, null, { token });
  assert.equal(del.deleted, prodId);
  assert.equal((await j(env, "GET", "/v1/partner/products", null, { token })).products.length, 0);

  /* a rider cannot use merchant product routes with a merchant token: type mismatch is rejected */
  const riderData = await validRider(env, null);
  riderData.data.phone = "01712345678"; riderData.data.nidNumber = "1990123456789";
  const riderApp = await j(env, "POST", "/v1/partner/apply", riderData);
  const r401 = await j(env, "POST", "/v1/partner/products", { name: "x", category: "toy", price: 1, image: mediaId }, { token: riderApp.token });
  assert.equal(r401.ok, false); assert.equal(r401.error, "not_a_merchant");

  /* ledger: earning + payout + fee, balance is signed, audit log records it */
  const earn1 = await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/ledger", { type: "earning", amount: 1000, title: "Order #1", note: "Toy car sale" });
  assert.equal(earn1.ok, true); assert.equal(earn1.balance, 1000);
  const comm = await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/ledger", { type: "commission", amount: 100, title: "10% commission" });
  assert.equal(comm.balance, 900);
  const payout = await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/ledger", { type: "payout", amount: 500, title: "bKash payout", ref: "TXN123" });
  assert.equal(payout.balance, 400);
  const badAmt = await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/ledger", { type: "payout", amount: -50 });
  assert.equal(badAmt.error, "invalid_amount");
  const earn = await j(env, "GET", "/v1/partner/earnings", null, { token });
  assert.equal(earn.balance, 400);
  assert.equal(earn.entries.length, 3);
  assert.equal(earn.entries[0].type, "payout");

  /* fees: admin updates, bad values rejected, partner sees the new schedule */
  const fees0 = await adminCall(env, "GET", "/v1/admin/ops/fees");
  const f = JSON.parse(JSON.stringify(fees0.fees));
  f.rider.rideCommissionPct = 12;
  f.merchant.categories.find(c => c.id === "toy").pct = 8;
  const updated = await adminCall(env, "PUT", "/v1/admin/ops/fees", { fees: f });
  assert.equal(updated.ok, true); assert.equal(updated.fees.rider.rideCommissionPct, 12);
  assert.equal((await j(env, "GET", "/v1/partner/fees")).fees.merchant.categories.find(c => c.id === "toy").pct, 8);
  const badFees = JSON.parse(JSON.stringify(f)); badFees.rider.rideCommissionPct = 99;
  assert.equal((await adminCall(env, "PUT", "/v1/admin/ops/fees", { fees: badFees })).error, "invalid_rideCommissionPct");

  /* audit log includes partner operations performed through the admin console */
  const audit = await adminCall(env, "GET", "/v1/admin/ops/audit");
  assert.ok(audit.entries.some(e => e.action === "partner.approved"));
  assert.ok(audit.entries.some(e => e.action === "partner.ledger_entry"));
  assert.ok(audit.entries.some(e => e.action === "product.approved"));
  assert.ok(audit.entries.some(e => e.action === "fees.updated"));

  /* overview counts */
  const ov = await adminCall(env, "GET", "/v1/admin/ops/overview");
  assert.equal(ov.partners.total, 2);
  assert.equal(ov.partners.approved, 1);
});

test("catalogue and partner admin stay responsive when KV.list throws (daily quota)", async () => {
  const env = await makeEnv();
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await upload(env, null));
  const data = {
    type: "merchant",
    data: {
      ownerName: "Rahima Begum", shopName: "Rahima Store", category: "toy", phone: "+8801812345678", nidNumber: "1995123456789",
      nidFront: ids[0], nidBack: ids[1], shopPhotos: [ids[2], ids[3]], tradeLicenceNo: "TR-9988", tradeLicencePhoto: ids[4],
      selfiePhoto: ids[5], faceReadyAt: "2026-12-29T18:00",
      presentAddress: { areaId: "mirpur", line: "Shop 3, Mirpur 10 Circle" },
      permanentAddress: { areaId: "mirpur", line: "House 9, Block B, Mirpur" },
      account: { method: "bank", name: "Rahima Begum", number: "1234567890123", bankName: "Sonali Bank" },
      agreeTerms: true, email: "rahima.store@gmail.com"
    }
  };
  const applied = await j(env, "POST", "/v1/partner/apply", data);
  assert.equal(applied.ok, true);
  const appId = applied.application.id;
  const token = applied.token;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/decision", { decision: "approve", note: "ok" });
  const mediaId = await upload(env, token);
  const created = await j(env, "POST", "/v1/partner/products", { name: "Toy car", category: "toy", price: 450, image: mediaId, stock: 5 }, { token });
  assert.equal(created.ok, true);
  await adminCall(env, "POST", "/v1/admin/ops/products/" + created.product.id + "/decision", { decision: "approve" });

  env.KV.list = async () => { const e = new Error("KV list daily limit reached"); e.code = 10048; throw e; };
  const cat = await j(env, "GET", "/v1/catalog/products?q=toy");
  assert.equal(cat.ok, true, JSON.stringify(cat));
  assert.equal(cat.total, 1);
  const mine = await j(env, "GET", "/v1/partner/products", null, { token });
  assert.equal(mine.products.length, 1);
  const ov = await adminCall(env, "GET", "/v1/admin/ops/overview");
  assert.equal(ov.ok, true, JSON.stringify(ov));
  assert.equal(ov.products.total, 1);
  assert.equal(ov.listLimited, true);
  const partners = await adminCall(env, "GET", "/v1/admin/ops/partners");
  assert.equal(partners.ok, true);
  assert.equal(partners.total, 1);
  assert.equal(partners.listLimited, true);
});

test("CORS allows website/mobile origins for partner routes with PUT/DELETE", async () => {
  const env = await makeEnv();
  const res = await call(env, "OPTIONS", "/v1/partner/account", null, { origin: WEB_ORIGIN, headers: { "Access-Control-Request-Method": "PUT" } });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), WEB_ORIGIN);
  assert.match(res.headers.get("Access-Control-Allow-Methods"), /PUT/);
  assert.match(res.headers.get("Access-Control-Allow-Methods"), /DELETE/);
  const mob = await call(env, "GET", "/v1/partner/fees", null, { origin: "https://appassets.androidplatform.net" });
  assert.equal(mob.headers.get("Access-Control-Allow-Origin"), "https://appassets.androidplatform.net");
  const evil = await call(env, "GET", "/v1/partner/fees", null, { origin: "https://evil.example" });
  assert.equal(evil.headers.get("Access-Control-Allow-Origin"), null);
});

test("admin catalogue rebuild restores legacy partner/product indexes and reports list quota cleanly", async () => {
  const env = await makeEnv();
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await upload(env, null));
  const applied = await j(env, "POST", "/v1/partner/apply", {
    type: "merchant",
    data: {
      ownerName: "Rahima Begum", shopName: "Rahima Store", category: "toy", phone: "+8801812345678", nidNumber: "1995123456789",
      nidFront: ids[0], nidBack: ids[1], shopPhotos: [ids[2], ids[3]], tradeLicenceNo: "TR-9988", tradeLicencePhoto: ids[4],
      selfiePhoto: ids[5], faceReadyAt: "2026-12-29T18:00",
      presentAddress: { areaId: "mirpur", line: "Shop 3, Mirpur 10 Circle" },
      permanentAddress: { areaId: "mirpur", line: "House 9, Block B, Mirpur" },
      account: { method: "bank", name: "Rahima Begum", number: "1234567890123", bankName: "Sonali Bank" },
      agreeTerms: true, email: "rahima.store@gmail.com"
    }
  });
  assert.equal(applied.ok, true);
  const token = applied.token;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + applied.application.id + "/decision", { decision: "approve", note: "ok" });
  const mediaId = await upload(env, token);
  const created = await j(env, "POST", "/v1/partner/products", { name: "Toy car", category: "toy", price: 450, image: mediaId, stock: 5 }, { token });
  assert.equal(created.ok, true);
  await adminCall(env, "POST", "/v1/admin/ops/products/" + created.product.id + "/decision", { decision: "approve" });

  /* Simulate a legacy KV namespace with records but no index keys. */
  for (const k of ["papps:all", "papps:allfull", "prods:all", "prods:allfull"]) await env.KV.delete(k);
  const realList = env.KV.list.bind(env.KV);
  env.KV.list = async () => { const e = new Error("KV list daily limit reached"); e.code = 10048; throw e; };
  const before = await j(env, "GET", "/v1/catalog/products?q=toy");
  assert.equal(before.ok, true);
  assert.equal(before.total, 0, "legacy records stay hidden while list quota is exhausted");

  const quota = await adminCall(env, "POST", "/v1/admin/ops/catalog/rebuild", {});
  assert.equal(quota.ok, false);
  assert.equal(quota.error, "list_quota");
  assert.equal((await call(env, "POST", "/v1/admin/ops/catalog/rebuild", {}, { origin: ADMIN_ORIGIN, token: env._adminToken })).status, 503);

  env.KV.list = realList;
  const rebuilt = await adminCall(env, "POST", "/v1/admin/ops/catalog/rebuild", {});
  assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt));
  assert.equal(rebuilt.products, 1);
  assert.equal(rebuilt.partners, 1);
  assert.equal(rebuilt.repaired, 1);

  env.KV.list = async () => { const e = new Error("KV list daily limit reached"); e.code = 10048; throw e; };
  const after = await j(env, "GET", "/v1/catalog/products?q=toy");
  assert.equal(after.ok, true);
  assert.equal(after.total, 1);
  assert.equal(after.products[0].id, created.product.id);
  assert.equal(after.stores.length, 1);
  assert.equal(after.stores[0].id, applied.application.id);
  const ov = await adminCall(env, "GET", "/v1/admin/ops/overview");
  assert.equal(ov.ok, true);
  assert.equal(ov.products.total, 1);
  assert.equal(ov.partners.total, 1);
  assert.equal(ov.listLimited, false);
  env.KV.list = realList;
  const audit = await adminCall(env, "GET", "/v1/admin/ops/audit");
  assert.ok(audit.entries.some(e => e.action === "catalog.rebuilt"));
});

test("merchant login: phone OTP and Google ticket issue partner tokens (legacy index repair included)", async () => {
  const env = await makeEnv();
  env.SMSGATE_USERNAME = "user1";
  env.SMSGATE_PASSWORD = "pass1";
  env.SMSGATE_STATUS_WAIT_MS = "0";
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await upload(env, null));
  const applied = await j(env, "POST", "/v1/partner/apply", {
    type: "merchant",
    data: {
      ownerName: "Rahima Begum", shopName: "Rahima Store", category: "toy", phone: "01812345678", email: "Rahima@Example.com",
      nidNumber: "1995123456789", nidFront: ids[0], nidBack: ids[1], shopPhotos: [ids[2], ids[3]],
      selfiePhoto: ids[5], faceReadyAt: "2026-12-29T18:00",
      presentAddress: { areaId: "mirpur", line: "Shop 3, Mirpur 10 Circle" },
      permanentAddress: { areaId: "mirpur", line: "House 9, Block B, Mirpur" },
      account: { method: "bank", name: "Rahima Begum", number: "1234567890123", bankName: "Sonali Bank" },
      agreeTerms: true
    }
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  assert.equal(applied.application.data.email, "rahima@example.com");
  const appId = applied.application.id;

  /* Simulate a legacy application without phone/email indexes: login must still find it. */
  await env.KV.delete("pidx:phone:merchant:+8801812345678");
  await env.KV.delete("pidx:email:merchant:rahima@example.com");

  /* unknown phone is honestly not found and sends no SMS */
  const unknown = await call(env, "POST", "/v1/partner/auth/otp/request", { phone: "01700000000" }, {});
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).error, "not_found");
  assert.equal((await call(env, "POST", "/v1/partner/auth/otp/request", { phone: "123" }, {})).status, 400);

  /* phone OTP: send → wrong code → right code → partner token */
  let smsText = "";
  const smsFetch = async (url, init) => {
    if (String(url).includes("api.sms-gate.app")) {
      const b = JSON.parse(init.body);
      smsText = b.textMessage.text;
      return new Response(JSON.stringify({ id: "sms-1", state: "Sent" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const sent = await j(env, "POST", "/v1/partner/auth/otp/request", { phone: "01812345678" }, { fetchImpl: smsFetch });
  assert.equal(sent.ok, true, JSON.stringify(sent));
  assert.equal(sent.channel, "sms");
  const code = (smsText.match(/\b(\d{6})\b/) || [])[1];
  assert.match(code || "", /^\d{6}$/);
  const bad = await j(env, "POST", "/v1/partner/auth/otp/verify", { phone: "01812345678", code: "000000" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "code_invalid");
  const verified = await j(env, "POST", "/v1/partner/auth/otp/verify", { phone: "01812345678", code });
  assert.equal(verified.ok, true, JSON.stringify(verified));
  assert.equal(verified.application.id, appId);
  assert.ok(verified.token);
  const me = await j(env, "GET", "/v1/partner/me", null, { token: verified.token });
  assert.equal(me.ok, true);
  assert.equal(me.application.id, appId);

  /* Google ticket login matches the application email (case-insensitive) */
  const ticket = "a".repeat(40);
  await env.KV.put("gticket:" + ticket, JSON.stringify({ sub: "g-1", email: "RAHIMA@example.com", name: "Rahima", emailVerified: true }), { expirationTtl: 300 });
  const google = await j(env, "POST", "/v1/partner/auth/google", { ticket });
  assert.equal(google.ok, true, JSON.stringify(google));
  assert.equal(google.application.id, appId);
  assert.ok(google.token);
  const me2 = await j(env, "GET", "/v1/partner/me", null, { token: google.token });
  assert.equal(me2.ok, true);
  assert.equal(me2.application.id, appId);
  /* ticket is single-use */
  assert.equal((await j(env, "POST", "/v1/partner/auth/google", { ticket })).error, "ticket_expired");
  /* Google account with no merchant application */
  const other = "b".repeat(40);
  await env.KV.put("gticket:" + other, JSON.stringify({ sub: "g-2", email: "other@example.com", name: "Other" }), { expirationTtl: 300 });
  const none = await call(env, "POST", "/v1/partner/auth/google", { ticket: other });
  assert.equal(none.status, 404);
  assert.equal((await none.json()).error, "no_application");
  assert.equal((await call(env, "POST", "/v1/partner/auth/google", { ticket: "short" })).status, 400);

  /* the same email on a rider application is not a merchant login */
  const rider = await j(env, "POST", "/v1/partner/apply", await validRider(env, null));
  assert.equal(rider.ok, true, JSON.stringify(rider));
  const rt = "c".repeat(40);
  await env.KV.put("gticket:" + rt, JSON.stringify({ sub: "g-3", email: "rider@example.com", name: "Rider" }), { expirationTtl: 300 });
  assert.equal((await call(env, "POST", "/v1/partner/auth/google", { ticket: rt })).status, 404);
});

test("profile edits stay pending until admin approval (merchant, rider, customer)", async () => {
  const env = await makeEnv();

  /* ---------- merchant ---------- */
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await upload(env, null));
  const applied = await j(env, "POST", "/v1/partner/apply", {
    type: "merchant",
    data: {
      ownerName: "Rahima Begum", shopName: "Rahima Store", category: "toy", phone: "+8801812345678", nidNumber: "1995123456789",
      nidFront: ids[0], nidBack: ids[1], shopPhotos: [ids[2], ids[3]], tradeLicenceNo: "TR-9988", tradeLicencePhoto: ids[4],
      selfiePhoto: ids[5], faceReadyAt: "2026-12-29T18:00", email: "rahima@example.com",
      presentAddress: { areaId: "mirpur", line: "Shop 3, Mirpur 10 Circle" },
      permanentAddress: { areaId: "mirpur", line: "House 9, Block B, Mirpur" },
      account: { method: "bank", name: "Rahima Begum", number: "1234567890123", bankName: "Sonali Bank" },
      agreeTerms: true
    }
  });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const appId = applied.application.id;
  const token = applied.token;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/decision", { decision: "approve", note: "ok" });

  const invalid = await j(env, "POST", "/v1/partner/profile", { changes: { shopName: "X", email: "not-an-email" } }, { token });
  assert.equal(invalid.error, "invalid_profile");
  assert.ok(invalid.issues.some(i => i.field === "shopName"));
  assert.ok(invalid.issues.some(i => i.field === "email"));
  const same = await j(env, "POST", "/v1/partner/profile", { changes: { shopName: "Rahima Store" } }, { token });
  assert.equal(same.error, "no_changes");
  const sub = await j(env, "POST", "/v1/partner/profile", {
    changes: { shopName: "Rahima Mini Mart", ownerName: "Rahima Akter", category: "grocery", email: "new@example.com", addressLine: "Shop 9, Mirpur 2" }
  }, { token });
  assert.equal(sub.ok, true, JSON.stringify(sub));
  assert.equal(sub.application.profileRequest.status, "pending");
  assert.equal(sub.application.data.shopName, "Rahima Store", "pending edit must not apply yet");
  assert.equal((await j(env, "GET", "/v1/partner/me", null, { token })).application.data.shopName, "Rahima Store");

  const list = await adminCall(env, "GET", "/v1/admin/ops/profile-requests?status=pending");
  assert.equal(list.ok, true);
  const mreq = list.requests.find(r => r.partnerId === appId && r.kind === "merchant");
  assert.ok(mreq);
  assert.equal(mreq.changes.shopName, "Rahima Mini Mart");
  assert.equal(mreq.current.shopName, "Rahima Store");
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/profile-decision", { decision: "reject", note: "" })).error, "note_required");
  const dec = await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/profile-decision", { decision: "approve", note: "Checked" });
  assert.equal(dec.ok, true, JSON.stringify(dec));
  assert.equal(dec.application.data.shopName, "Rahima Mini Mart");
  assert.equal(dec.application.data.ownerName, "Rahima Akter");
  assert.equal(dec.application.data.category, "grocery");
  assert.equal(dec.application.data.email, "new@example.com");
  assert.equal(dec.application.data.presentAddress.line, "Shop 9, Mirpur 2");
  assert.equal(dec.application.profileRequest.status, "approved");
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/partners/" + appId + "/profile-decision", { decision: "approve", note: "" })).error, "no_profile_request");
  assert.equal((await j(env, "GET", "/v1/partner/me", null, { token })).application.data.shopName, "Rahima Mini Mart");

  /* ---------- rider (via rider token and /v1/rider/profile) ---------- */
  const riderApp = await j(env, "POST", "/v1/partner/apply", await validRider(env, null));
  assert.equal(riderApp.ok, true, JSON.stringify(riderApp));
  const riderId = riderApp.application.id;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + riderId + "/decision", { decision: "approve", note: "ok" });
  const nowSec = Math.floor(Date.now() / 1000);
  const riderToken = await signToken(env, { kind: "rider", sub: riderId, typ: "rider", iat: nowSec, exp: nowSec + 3600 });
  const rsub = await j(env, "POST", "/v1/rider/profile", {
    changes: { fullName: "Karim Ahmed", email: "karim@example.com", vehicleType: "cng", vehicleModel: "Bajaj CNG", vehicleReg: "Dhaka Metro-GA-11-2222", licenceNumber: "DK-654321" }
  }, { token: riderToken });
  assert.equal(rsub.ok, true, JSON.stringify(rsub));
  assert.equal(rsub.rider.fullName, "Karim Mia", "pending rider edit must not apply yet");
  assert.equal(rsub.rider.profileRequest.status, "pending");
  const rdec = await adminCall(env, "POST", "/v1/admin/ops/partners/" + riderId + "/profile-decision", { decision: "approve", note: "ok" });
  assert.equal(rdec.ok, true, JSON.stringify(rdec));
  assert.equal(rdec.application.data.fullName, "Karim Ahmed");
  assert.equal(rdec.application.data.vehicleType, "cng");
  assert.equal(rdec.application.data.vehicleReg, "DHAKA METRO-GA-11-2222");
  const rme = await j(env, "GET", "/v1/rider/me", null, { token: riderToken });
  assert.equal(rme.rider.fullName, "Karim Ahmed");
  assert.equal(rme.rider.profileRequest.status, "approved");

  /* ---------- customer ---------- */
  const custToken = await signToken(env, { kind: "sms", target: "+8801712345678", purpose: "login", iat: nowSec, exp: nowSec + 3600 });
  assert.equal((await call(env, "GET", "/v1/customer/profile")).status, 401);
  const cp0 = await j(env, "GET", "/v1/customer/profile", null, { token: custToken });
  assert.equal(cp0.ok, true);
  assert.equal(cp0.profile.phone, "+8801712345678");
  assert.equal(cp0.profile.name, "");
  assert.equal(cp0.request, null);
  const badName = await j(env, "POST", "/v1/customer/profile/request", { name: "A" }, { token: custToken });
  assert.equal(badName.error, "invalid_profile");
  const badEmail = await j(env, "POST", "/v1/customer/profile/request", { name: "Nadia Islam", email: "nope" }, { token: custToken });
  assert.equal(badEmail.error, "invalid_profile");
  const csub = await j(env, "POST", "/v1/customer/profile/request", { name: "Nadia Islam", email: "nadia@example.com" }, { token: custToken });
  assert.equal(csub.ok, true, JSON.stringify(csub));
  assert.equal(csub.request.status, "pending");
  assert.equal(csub.profile.name, "", "pending customer edit must not apply yet");
  const clist = await adminCall(env, "GET", "/v1/admin/ops/profile-requests?status=pending");
  const creq = clist.requests.find(r => r.kind === "customer" && String(r.account).includes("+8801712345678"));
  assert.ok(creq);
  assert.equal(creq.changes.name, "Nadia Islam");
  const cdec = await adminCall(env, "POST", "/v1/admin/ops/profile-requests/customer/decision", { id: creq.id, decision: "approve", note: "ok" });
  assert.equal(cdec.ok, true, JSON.stringify(cdec));
  assert.equal(cdec.request.status, "approved");
  const cp1 = await j(env, "GET", "/v1/customer/profile", null, { token: custToken });
  assert.equal(cp1.profile.name, "Nadia Islam");
  assert.equal(cp1.profile.email, "nadia@example.com");
  assert.equal(cp1.request.status, "approved");
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/profile-requests/customer/decision", { id: creq.id, decision: "approve", note: "" })).error, "already_decided");

  /* reject path keeps old profile and records a note */
  const csub2 = await j(env, "POST", "/v1/customer/profile/request", { name: "Another Name" }, { token: custToken });
  assert.equal(csub2.ok, true);
  assert.equal((await adminCall(env, "POST", "/v1/admin/ops/profile-requests/customer/decision", { id: csub2.request.id, decision: "reject", note: "" })).error, "note_required");
  const crej = await adminCall(env, "POST", "/v1/admin/ops/profile-requests/customer/decision", { id: csub2.request.id, decision: "reject", note: "Use your real name" });
  assert.equal(crej.ok, true);
  assert.equal((await j(env, "GET", "/v1/customer/profile", null, { token: custToken })).profile.name, "Nadia Islam");

  /* audit trail records profile decisions */
  const audit = await adminCall(env, "GET", "/v1/admin/ops/audit");
  assert.ok(audit.entries.some(e => e.action === "partner.profile_approved"));
  assert.ok(audit.entries.some(e => e.action === "customer_profile.approved"));
});
