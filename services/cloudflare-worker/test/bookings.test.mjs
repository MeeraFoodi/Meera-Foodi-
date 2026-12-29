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
    },
    _map: m
  };
}

const SECRET = "test-token-secret-0123456789";
const ADMIN_HOST = "mfc-test-7k2q.meerafoodi.xyz";
const ADMIN_ORIGIN = "https://" + ADMIN_HOST;
const WEB_ORIGIN = "https://meerafoodi.xyz";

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

async function approvedRiderLogin(env, phone = "01712345678", email = "karim.rider@gmail.com") {
  const token = await signToken(env, { kind: "sms", target: "+880" + phone.slice(1), iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 });
  const res = await j(env, "POST", "/v1/rider/login", { loginToken: token });
  assert.equal(res.ok, true, "rider login failed: " + JSON.stringify(res));
  return res;
}

function bookingBody(over = {}) {
  return Object.assign({
    kind: "ride", service: "bike",
    pickup: { name: "Dhanmondi 27", label: "Dhanmondi 27, Dhaka", lat: 23.7461, lng: 90.3742 },
    drop: { name: "Gulshan 2", label: "Gulshan 2, Dhaka", lat: 23.7925, lng: 90.4078 },
    distanceM: 6200, durationS: 900,
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    note: ""
  }, over);
}

test("booking creation validates input and computes the catalog fare", async () => {
  const env = await makeEnv();
  let r = await j(env, "POST", "/v1/bookings", bookingBody({ kind: "nope" }));
  assert.equal(r.error, "invalid_kind");
  r = await j(env, "POST", "/v1/bookings", bookingBody({ service: "helicopter" }));
  assert.equal(r.error, "invalid_service");
  r = await j(env, "POST", "/v1/bookings", bookingBody({ pickup: { name: "X", lat: 51.5, lng: -0.12 } }));
  assert.equal(r.error, "outside_bd");
  r = await j(env, "POST", "/v1/bookings", bookingBody({ customer: { name: "Rahim", phone: "123" } }));
  assert.equal(r.error, "invalid_phone");
  r = await j(env, "POST", "/v1/bookings", bookingBody({ kind: "parcel", service: "other", note: "" }));
  assert.equal(r.error, "parcel_note_required");

  r = await j(env, "POST", "/v1/bookings", bookingBody());
  assert.equal(r.ok, true);
  assert.match(r.booking.id, /^RD-[A-F0-9]{10}$/);
  assert.equal(r.booking.status, "searching");
  assert.equal(r.booking.km, 6.2);
  assert.equal(r.booking.fare, 125); // round5(40 + 14 * 6.2) = round5(126.8)
  assert.match(r.booking.pickupOtp, /^\d{4}$/);
  assert.equal(r.booking.payment, "cash");
  assert.equal(r.tracking.pollMs, 3500);

  // Parcel: document base 70 + 14/km.
  r = await j(env, "POST", "/v1/bookings", bookingBody({ kind: "parcel", service: "document", note: "Files and a letter", distanceM: 3200 }));
  assert.equal(r.ok, true);
  assert.match(r.booking.id, /^PL-[A-F0-9]{10}$/);
  assert.equal(r.booking.fare, 115); // round5(70 + 14 * 3.2) = round5(114.8)

  // Customer live view + cancel.
  const id = r.booking.id;
  let view = await j(env, "GET", "/v1/bookings/" + id);
  assert.equal(view.ok, true);
  assert.equal(view.booking.status, "searching");
  assert.equal((await call(env, "GET", "/v1/bookings/RD-0000000000")).status, 404);
  const cancel = await j(env, "POST", "/v1/bookings/" + id + "/cancel", {});
  assert.equal(cancel.booking.status, "cancelled");
  assert.equal(cancel.booking.cancelBy, "customer");
  const again = await j(env, "POST", "/v1/bookings/" + id + "/cancel", {});
  assert.equal(again.error, "already_finished");
});

test("approved rider logs in with phone or Gmail token; unapproved riders are told their status", async () => {
  const env = await makeEnv();
  const app = await applyRider(env);
  assert.equal(app.ok, true);
  const id = app.application.id;
  const nowSec = Math.floor(Date.now() / 1000);
  const smsToken = await signToken(env, { kind: "sms", target: "+8801712345678", iat: nowSec, exp: nowSec + 3600 });
  const emailToken = await signToken(env, { kind: "email", target: "karim.rider@gmail.com", iat: nowSec, exp: nowSec + 3600 });

  // Pending application: 403 with the status + issues/review note.
  let res = await call(env, "POST", "/v1/rider/login", { loginToken: smsToken });
  let data = await res.json();
  assert.equal(res.status, 403);
  assert.equal(data.error, "application_pending");
  assert.equal(data.application.id, id);
  assert.equal(data.portalUrl, "https://meerafoodi.xyz/rider");

  // Unknown login -> not_applied; garbage token -> 401.
  let r = await j(env, "POST", "/v1/rider/login", { loginToken: "abc.def" });
  assert.equal(r.error, "invalid_login_token");
  r = await j(env, "POST", "/v1/rider/login", {});
  assert.equal(r.error, "login_token_required");

  // Approve via admin.
  const dec = await adminCall(env, "POST", "/v1/admin/ops/partners/" + id + "/decision", { decision: "approve", note: "ok" });
  assert.equal(dec.ok, true);

  // Phone login succeeds.
  const login = await j(env, "POST", "/v1/rider/login", { loginToken: smsToken });
  assert.equal(login.ok, true);
  assert.equal(login.rider.id, id);
  assert.equal(login.rider.fullName, "Karim Mia");
  assert.equal(login.rider.vehicleType, "bike");
  assert.equal(login.token.split(".").length, 2);
  assert.equal(login.fees.rideCommissionPct, 15);

  // Gmail / email token login also succeeds for the same rider.
  const viaEmail = await j(env, "POST", "/v1/rider/login", { loginToken: emailToken });
  assert.equal(viaEmail.ok, true);
  assert.equal(viaEmail.rider.id, id);

  // Unrelated email/phone -> not_applied.
  const otherEmail = await signToken(env, { kind: "email", target: "someone@gmail.com", iat: nowSec, exp: nowSec + 3600 });
  r = await j(env, "POST", "/v1/rider/login", { loginToken: otherEmail });
  assert.equal(r.error, "not_applied");

  // Rider endpoints reject bad / missing tokens.
  res = await call(env, "GET", "/v1/rider/me", null, { token: "bogus.token" });
  assert.equal(res.status, 401);
  res = await call(env, "GET", "/v1/rider/me");
  assert.equal(res.status, 401);
  r = await j(env, "GET", "/v1/rider/me", null, { token: login.token });
  assert.equal(r.ok, true);
  assert.equal(r.rider.online, false);
  assert.equal(r.rider.account, undefined);
  assert.equal(r.rider.payoutAccount.numberLast4, "5678");
});

test("KV.list quota failure never breaks rider login, profile, dispatch or ledger hot paths", async () => {
  const env = await makeEnv();
  const app = await applyRider(env);
  const id = app.application.id;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + id + "/decision", { decision: "approve", note: "ok" });

  // Simulate Cloudflare KV free-tier daily list quota (HTTP 429 code 10048).
  env.KV.list = async () => { const e = new Error("KV list daily limit reached"); e.code = 10048; throw e; };

  const nowSec = Math.floor(Date.now() / 1000);
  const emailToken = await signToken(env, { kind: "email", target: "karim.rider@gmail.com", iat: nowSec, exp: nowSec + 3600 });
  const smsToken = await signToken(env, { kind: "sms", target: "+8801712345678", iat: nowSec, exp: nowSec + 3600 });

  const viaEmail = await j(env, "POST", "/v1/rider/login", { loginToken: emailToken });
  assert.equal(viaEmail.ok, true, JSON.stringify(viaEmail));
  assert.equal(viaEmail.rider.id, id);
  const viaPhone = await j(env, "POST", "/v1/rider/login", { loginToken: smsToken });
  assert.equal(viaPhone.ok, true, JSON.stringify(viaPhone));

  // Unknown email must be a clean 404 not_applied, never a 500 server_error.
  const unknown = await signToken(env, { kind: "email", target: "nobody@gmail.com", iat: nowSec, exp: nowSec + 3600 });
  const res = await call(env, "POST", "/v1/rider/login", { loginToken: unknown });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, "not_applied");

  const rt = viaEmail.token;
  let me = await j(env, "GET", "/v1/rider/me", null, { token: rt });
  assert.equal(me.ok, true);
  assert.equal(me.rider.trips, 0);

  // Online dispatch and accept still work from the single-key indexes.
  const created = await j(env, "POST", "/v1/bookings", bookingBody());
  const bookingId = created.booking.id;
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });
  await j(env, "POST", "/v1/rider/location", { lat: 23.746, lng: 90.374 }, { token: rt });
  const reqs = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(reqs.online, true);
  assert.equal(reqs.requests.length, 1);
  assert.equal(reqs.requests[0].id, bookingId);
  const acc = await j(env, "POST", "/v1/rider/bookings/" + bookingId + "/accept", {}, { token: rt });
  assert.equal(acc.ok, true);

  // Trips counter and ledger read without KV.list.
  me = await j(env, "GET", "/v1/rider/me", null, { token: rt });
  assert.equal(me.rider.trips, 1);
  const earn = await j(env, "GET", "/v1/partner/earnings", null, { token: app.token });
  assert.equal(earn.ok, true);
  assert.ok(Array.isArray(earn.entries));
});

test("legacy rider without email index or papps:all heals after phone OTP login while KV.list is blocked", async () => {
  const env = await makeEnv();
  const app = await applyRider(env);
  const id = app.application.id;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + id + "/decision", { decision: "approve", note: "ok" });

  // Legacy shape: phone index exists, email index / papps:all never written.
  await env.KV.delete("pidx:email:rider:karim.rider@gmail.com");
  await env.KV.delete("papps:all");
  await env.KV.delete("papps:allfull");
  env.KV.list = async () => { const e = new Error("KV list daily limit reached"); e.code = 10048; throw e; };

  const nowSec = Math.floor(Date.now() / 1000);
  const emailToken = await signToken(env, { kind: "google", email: "Karim.Rider@Gmail.com", iat: nowSec, exp: nowSec + 3600 });
  const smsToken = await signToken(env, { kind: "sms", target: "+8801712345678", iat: nowSec, exp: nowSec + 3600 });

  // Google cannot see the legacy record while both the index and KV.list are unavailable.
  let res = await call(env, "POST", "/v1/rider/login", { loginToken: emailToken });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, "not_applied");

  // Phone OTP finds it through the phone index and repairs email + papps:all.
  let r = await j(env, "POST", "/v1/rider/login", { loginToken: smsToken });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.rider.id, id);
  assert.equal(await env.KV.get("pidx:email:rider:karim.rider@gmail.com"), id);
  assert.deepEqual(JSON.parse(await env.KV.get("papps:all")), [id]);

  // Google login now works even though KV.list is still blocked.
  r = await j(env, "POST", "/v1/rider/login", { loginToken: emailToken });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.rider.id, id);

  // Admin responses flag the incomplete index honestly until a list scan succeeds.
  let ov = await adminCall(env, "GET", "/v1/admin/ops/overview");
  assert.equal(ov.listLimited, true);
  let partners = await adminCall(env, "GET", "/v1/admin/ops/partners");
  assert.equal(partners.listLimited, true);
  assert.equal(partners.total, 1);

  // Once KV.list works again (after the retry cooldown) the full scan merges the list and clears the flag.
  delete env.KV.list;
  await env.KV.delete("papps:allretry");
  partners = await adminCall(env, "GET", "/v1/admin/ops/partners");
  assert.equal(partners.listLimited, false);
  assert.equal(partners.total, 1);
  assert.equal(await env.KV.get("papps:allfull"), "1");
});

test("legacy rider present in papps:all but missing email/phone indexes heals on Google login", async () => {
  const env = await makeEnv();
  const app = await applyRider(env);
  const id = app.application.id;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + id + "/decision", { decision: "approve", note: "ok" });
  await env.KV.delete("pidx:email:rider:karim.rider@gmail.com");
  await env.KV.delete("pidx:phone:rider:+8801712345678");
  await env.KV.delete("papps:allfull");
  env.KV.list = async () => { const e = new Error("KV list daily limit reached"); e.code = 10048; throw e; };

  const nowSec = Math.floor(Date.now() / 1000);
  const emailToken = await signToken(env, { kind: "email", target: "karim.rider@gmail.com", iat: nowSec, exp: nowSec + 3600 });
  let r = await j(env, "POST", "/v1/rider/login", { loginToken: emailToken });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.rider.id, id);
  assert.equal(await env.KV.get("pidx:email:rider:karim.rider@gmail.com"), id);
  assert.equal(await env.KV.get("pidx:phone:rider:+8801712345678"), id);

  // Restored phone index now also lets SMS OTP login through with list blocked.
  const smsToken = await signToken(env, { kind: "sms", target: "+8801712345678", iat: nowSec, exp: nowSec + 3600 });
  r = await j(env, "POST", "/v1/rider/login", { loginToken: smsToken });
  assert.equal(r.ok, true, JSON.stringify(r));
});

test("admin detail, decision and list backfill legacy indexes; failed index writes never break login", async () => {
  const env = await makeEnv();
  const realList = env.KV.list;
  const first = await applyRider(env);
  const id1 = first.application.id;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + id1 + "/decision", { decision: "approve", note: "ok" });
  await env.KV.delete("pidx:email:rider:karim.rider@gmail.com");
  await env.KV.delete("pidx:phone:rider:+8801712345678");
  await env.KV.delete("papps:all");
  await env.KV.delete("papps:allfull");
  env.KV.list = async () => { const e = new Error("KV list daily limit reached"); e.code = 10048; throw e; };

  // Admin detail GET repairs the missing indexes.
  let detail = await adminCall(env, "GET", "/v1/admin/ops/partners/" + id1);
  assert.equal(detail.ok, true);
  assert.equal(await env.KV.get("pidx:email:rider:karim.rider@gmail.com"), id1);
  assert.equal(await env.KV.get("pidx:phone:rider:+8801712345678"), id1);
  assert.deepEqual(JSON.parse(await env.KV.get("papps:all")), [id1]);

  // Admin decision POST repairs missing indexes for a second legacy application.
  const second = await applyRider(env, { phone: "01788888888", nidNumber: "1990123456791", vehicleReg: "Dhaka Metro-HA-99-0000", email: "second.rider@gmail.com" });
  const id2 = second.application.id;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + id2 + "/decision", { decision: "approve", note: "ok" });
  await env.KV.delete("pidx:email:rider:second.rider@gmail.com");
  await env.KV.delete("pidx:phone:rider:+8801788888888");
  let dec = await adminCall(env, "POST", "/v1/admin/ops/partners/" + id2 + "/decision", { decision: "needs_info", note: "recheck" });
  assert.equal(dec.ok, true);
  assert.equal(await env.KV.get("pidx:email:rider:second.rider@gmail.com"), id2);
  assert.equal(await env.KV.get("pidx:phone:rider:+8801788888888"), id2);
  // Found via the healed index (403 needs_info, not 404 not_applied) with list blocked.
  const nowSec = Math.floor(Date.now() / 1000);
  const secondToken = await signToken(env, { kind: "google", email: "second.rider@gmail.com", iat: nowSec, exp: nowSec + 3600 });
  let res = await call(env, "POST", "/v1/rider/login", { loginToken: secondToken });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, "application_needs_info");

  // A successful full list scan repairs indexes for legacy apps in papps:all.
  await env.KV.delete("pidx:email:rider:karim.rider@gmail.com");
  await env.KV.delete("pidx:phone:rider:+8801712345678");
  await env.KV.delete("papps:allfull");
  env.KV.list = realList;
  const partners = await adminCall(env, "GET", "/v1/admin/ops/partners");
  assert.equal(partners.ok, true);
  assert.equal(partners.listLimited, false);
  assert.equal(partners.total, 2);
  assert.equal(await env.KV.get("pidx:email:rider:karim.rider@gmail.com"), id1);
  assert.equal(await env.KV.get("pidx:phone:rider:+8801712345678"), id1);

  // Index write failures (e.g. KV write quota) must never fail a valid login.
  const third = await applyRider(env, { phone: "01777777777", nidNumber: "1990123456792", vehicleReg: "Dhaka Metro-HA-11-1111", email: "third.rider@gmail.com" });
  const id3 = third.application.id;
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + id3 + "/decision", { decision: "approve", note: "ok" });
  await env.KV.delete("pidx:email:rider:third.rider@gmail.com");
  await env.KV.delete("papps:allfull");
  const realPut = env.KV.put;
  env.KV.put = async (k, v, opts) => {
    if (String(k).startsWith("pidx:") || k === "papps:all") { const e = new Error("KV write quota reached"); e.code = 10048; throw e; }
    return realPut(k, v, opts);
  };
  const sms3 = await signToken(env, { kind: "sms", target: "+8801777777777", iat: nowSec, exp: nowSec + 3600 });
  const login3 = await j(env, "POST", "/v1/rider/login", { loginToken: sms3 });
  assert.equal(login3.ok, true, JSON.stringify(login3));
  assert.equal(login3.rider.id, id3);
});

test("full live flow: request -> accept -> arrive -> OTP start -> complete -> ledger + rating", async () => {
  const env = await makeEnv();
  const app = await applyRider(env);
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + app.application.id + "/decision", { decision: "approve", note: "ok" });
  const login = await approvedRiderLogin(env);
  const rt = login.token;
  const riderId = login.rider.id;

  // Offline rider sees no requests.
  let r = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(r.online, false);
  assert.equal(r.requests.length, 0);

  // Customer books a bike ride.
  const created = await j(env, "POST", "/v1/bookings", bookingBody());
  const id = created.booking.id;
  const otp = created.booking.pickupOtp;

  // Going online (plus one GPS push) exposes the matching request without the customer phone or OTP.
  r = await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });
  assert.equal(r.online, true);
  r = await j(env, "POST", "/v1/rider/location", { lat: 23.75, lng: 90.38, heading: 120, speed: 22, accuracy: 8 }, { token: rt });
  assert.equal(r.saved, true);
  r = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(r.online, true);
  assert.equal(r.requests.length, 1);
  assert.equal(r.requests[0].id, id);
  assert.equal(r.requests[0].fare, 125);
  assert.equal(r.requests[0].commission, 19);
  assert.equal(r.requests[0].riderEarning, 106);
  assert.equal(r.requests[0].customer.phone, "");
  assert.equal(r.requests[0].pickupOtp, undefined);

  // A different vehicle type (CNG) rider must not see this bike request; parcel requests are open to all vehicles.
  const cngApp = await applyRider(env, { phone: "01799999999", nidNumber: "1990123456790", vehicleType: "cng", email: "cng.rider@gmail.com" });
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + cngApp.application.id + "/decision", { decision: "approve", note: "ok" });
  const cngLogin = await j(env, "POST", "/v1/rider/login", {
    loginToken: await signToken(env, { kind: "sms", target: "+8801799999999", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })
  });
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: cngLogin.token });
  let cngReq = await j(env, "GET", "/v1/rider/requests", null, { token: cngLogin.token });
  assert.equal(cngReq.requests.length, 0);
  let cngAccept = await call(env, "POST", "/v1/rider/bookings/" + id + "/accept", {}, { token: cngLogin.token });
  assert.equal(cngAccept.status, 403);
  assert.equal((await cngAccept.json()).error, "vehicle_mismatch");

  // Decline hides the request for the bike rider.
  r = await j(env, "POST", "/v1/rider/bookings/" + id + "/decline", {}, { token: rt });
  assert.equal(r.ok, true);
  r = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(r.requests.length, 0);
  // A different bike rider can still see and accept it; first accept wins.
  const bike2 = await applyRider(env, { phone: "01788888888", nidNumber: "1990123456791", vehicleReg: "Dhaka Metro-HA-99-0000", email: "bike2.rider@gmail.com" });
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + bike2.application.id + "/decision", { decision: "approve", note: "ok" });
  const bike2Login = await j(env, "POST", "/v1/rider/login", {
    loginToken: await signToken(env, { kind: "sms", target: "+8801788888888", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })
  });
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: bike2Login.token });
  r = await j(env, "GET", "/v1/rider/requests", null, { token: bike2Login.token });
  assert.equal(r.requests.length, 1);

  // Original rider accepts (decline was cleared? no — use bike2 accept to verify accept on another rider).
  const accept = await j(env, "POST", "/v1/rider/bookings/" + id + "/accept", {}, { token: bike2Login.token });
  assert.equal(accept.ok, true);
  assert.equal(accept.booking.status, "accepted");
  assert.equal(accept.booking.customer.phone, "+8801812345678");
  const accept2 = await call(env, "POST", "/v1/rider/bookings/" + id + "/accept", {}, { token: rt });
  assert.equal(accept2.status, 409);
  assert.equal((await accept2.json()).error, "not_available");

  // Customer sees the rider + live GPS after the rider pushes location.
  await j(env, "POST", "/v1/rider/location", { lat: 23.7465, lng: 90.3745, heading: 45 }, { token: bike2Login.token });
  let view = await j(env, "GET", "/v1/bookings/" + id);
  assert.equal(view.booking.status, "accepted");
  assert.equal(view.booking.rider.name, "Karim Mia");
  assert.equal(view.booking.rider.vehicleReg, "DHAKA METRO-HA-99-0000");
  assert.equal(view.booking.rider.phone, "+8801788888888");
  assert.equal(view.booking.riderLocation.lat, 23.7465);
  assert.equal(view.booking.riderLocation.heading, 45);
  assert.ok(view.booking.pickupOtp === otp);

  // Cannot complete before starting; cannot arrive from searching.
  let res = await call(env, "POST", "/v1/rider/bookings/" + id + "/complete", {}, { token: bike2Login.token });
  assert.equal(res.status, 409);

  // Arrive -> wrong OTP -> start with correct OTP.
  r = await j(env, "POST", "/v1/rider/bookings/" + id + "/arrive", {}, { token: bike2Login.token });
  assert.equal(r.booking.status, "arrived");
  res = await call(env, "POST", "/v1/rider/bookings/" + id + "/start", { otp: otp === "1234" ? "4321" : "0000" }, { token: bike2Login.token });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "invalid_otp");
  r = await j(env, "POST", "/v1/rider/bookings/" + id + "/start", { otp }, { token: bike2Login.token });
  assert.equal(r.ok, true);
  assert.equal(r.booking.status, "in_progress");

  // Customer cannot cancel after the trip started.
  res = await call(env, "POST", "/v1/bookings/" + id + "/cancel", {});
  assert.equal(res.status, 409);

  // Complete -> fare + commission ledger entries, active pointer cleared.
  r = await j(env, "POST", "/v1/rider/bookings/" + id + "/complete", {}, { token: bike2Login.token });
  assert.equal(r.ok, true);
  assert.equal(r.booking.status, "completed");
  assert.equal(r.booking.earning, 106);
  const bike2Id = bike2Login.rider.id;
  let earn = await j(env, "GET", "/v1/rider/earnings", null, { token: bike2Login.token });
  assert.equal(earn.balance, 106);
  assert.equal(earn.todayEarning, 125);
  assert.equal(earn.todayTrips, 1);
  assert.equal(earn.entries.some(e => e.type === "commission" && e.amount === -19), true);
  let me = await j(env, "GET", "/v1/rider/me", null, { token: bike2Login.token });
  assert.equal(me.rider.activeBooking, null);
  assert.equal(me.rider.trips, 1);
  earn = await j(env, "GET", "/v1/rider/earnings", null, { token: rt });
  assert.equal(earn.balance, 0);
  assert.equal(riderId.length > 0, true);
  assert.equal(bike2Id.length > 0, true);

  // Customer view is completed, tracking is cleared; rate once.
  view = await j(env, "GET", "/v1/bookings/" + id);
  assert.equal(view.booking.status, "completed");
  assert.equal(view.booking.riderLocation, null);
  res = await call(env, "POST", "/v1/bookings/" + id + "/rate", { stars: 6 });
  assert.equal(res.status, 400);
  r = await j(env, "POST", "/v1/bookings/" + id + "/rate", { stars: 5 });
  assert.equal(r.ok, true);
  assert.equal(r.booking.rating.stars, 5);
  res = await call(env, "POST", "/v1/bookings/" + id + "/rate", { stars: 4 });
  assert.equal(res.status, 409);
  me = await j(env, "GET", "/v1/rider/me", null, { token: bike2Login.token });
  assert.equal(me.rider.rating, 5);

  // Trip history lists the completed trip.
  r = await j(env, "GET", "/v1/rider/trips", null, { token: bike2Login.token });
  assert.equal(r.trips.length, 1);
  assert.equal(r.trips[0].id, id);
  assert.equal(r.trips[0].fare, 125);

  // Admin bookings list hides the pickup OTP and reports stats.
  const admin = await adminCall(env, "GET", "/v1/admin/ops/bookings");
  assert.equal(admin.ok, true);
  assert.equal(admin.stats.completed, 1);
  assert.equal(admin.bookings.length, 1);
  assert.equal(admin.bookings[0].pickupOtp, undefined);
  assert.equal(admin.bookings[0].riderId, bike2Id);
});

test("parcel bookings are offered to any approved vehicle; rider cancel re-queues; expiry closes stale search", async () => {
  const env = await makeEnv();
  const app = await applyRider(env, { vehicleType: "bicycle" });
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + app.application.id + "/decision", { decision: "approve", note: "ok" });
  const login = await approvedRiderLogin(env);
  const rt = login.token;
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });

  const created = await j(env, "POST", "/v1/bookings", bookingBody({ kind: "parcel", service: "food", note: "Two lunch boxes" }));
  assert.equal(created.ok, true);
  const id = created.booking.id;
  assert.equal(created.booking.fare, 175); // round5(90 + 14 * 6.2) = round5(176.8)
  let r = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(r.requests.length, 1);
  assert.equal(r.requests[0].kind, "parcel");
  const accept = await j(env, "POST", "/v1/rider/bookings/" + id + "/accept", {}, { token: rt });
  assert.equal(accept.booking.status, "accepted");
  // Second request while busy: rider sees active booking, no new offers.
  const created2 = await j(env, "POST", "/v1/bookings", bookingBody({ kind: "parcel", service: "gift", note: "Birthday gift", distanceM: 2000 }));
  r = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(r.booking.id, id);
  assert.equal(r.requests.length, 0);
  // Accepting another trip while on one is refused.
  const busy = await call(env, "POST", "/v1/rider/bookings/" + created2.booking.id + "/accept", {}, { token: rt });
  assert.equal(busy.status, 409);
  assert.equal((await busy.json()).error, "already_on_trip");

  // Rider gives up before pickup -> booking goes back to searching for others, rider cannot re-accept immediately.
  r = await j(env, "POST", "/v1/rider/bookings/" + id + "/cancel", {}, { token: rt });
  assert.equal(r.searchingAgain, true);
  let view = await j(env, "GET", "/v1/bookings/" + id);
  assert.equal(view.booking.status, "searching");
  assert.equal(view.booking.rider, null);
  r = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(r.requests.some(x => x.id === id), false);

  // Expiry: a booking created and then left searching past its TTL becomes expired.
  const kv = env.KV;
  const raw = JSON.parse(await kv.get("book:" + created2.booking.id));
  raw.expiresAt = Date.now() - 1000;
  await kv.put("book:" + raw.id, JSON.stringify(raw));
  view = await j(env, "GET", "/v1/bookings/" + raw.id);
  assert.equal(view.booking.status, "expired");
  assert.equal(view.booking.cancelReason, "no_rider");
  const lateAccept = await call(env, "POST", "/v1/rider/bookings/" + raw.id + "/accept", {}, { token: rt });
  assert.equal(lateAccept.status, 409);
});

test("rider GPS push engine: online heartbeat expires and tracking room is mirrored only for the active booking", async () => {
  const env = await makeEnv();
  const app = await applyRider(env);
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + app.application.id + "/decision", { decision: "approve", note: "ok" });
  const login = await approvedRiderLogin(env);
  const rt = login.token;
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });
  const created = await j(env, "POST", "/v1/bookings", bookingBody({ kind: "parcel", service: "document", note: "Papers", distanceM: 1000 }));
  const id = created.booking.id;
  await j(env, "POST", "/v1/rider/bookings/" + id + "/accept", {}, { token: rt });
  await j(env, "POST", "/v1/rider/location", { lat: 23.7462, lng: 90.3744, heading: 90, speed: 18, accuracy: 5 }, { token: rt });
  const trk = await j(env, "GET", "/v1/track/get?code=" + id);
  assert.equal(trk.ok, true);
  assert.equal(trk.track.lat, 23.7462);
  assert.equal(trk.track.status, "accepted");
  assert.equal(trk.track.heading, 90);

  // Invalid coords rejected; going offline stops the heartbeat.
  let res = await call(env, "POST", "/v1/rider/location", { lat: 200, lng: 90 }, { token: rt });
  assert.equal(res.status, 400);
  let r = await j(env, "POST", "/v1/rider/status", { online: false }, { token: rt });
  assert.equal(r.online, false);
  // Simulate a stale online heartbeat (app killed without going offline).
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: rt });
  const st = JSON.parse(await env.KV.get("rider:state:" + login.rider.id));
  st.at = Date.now() - 10 * 60 * 1000;
  await env.KV.put("rider:state:" + login.rider.id, JSON.stringify(st));
  r = await j(env, "GET", "/v1/rider/requests", null, { token: rt });
  assert.equal(r.online, false);
  // Active booking is still returned while the heartbeat is stale.
  assert.equal(r.booking.id, id);
});

test("nearby dispatch: requests go to online riders within radius first, nearest first, then fall back to other online matching riders", async () => {
  const env = await makeEnv();
  const nearApp = await applyRider(env);
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + nearApp.application.id + "/decision", { decision: "approve", note: "ok" });
  const near = await approvedRiderLogin(env);
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: near.token });
  await j(env, "POST", "/v1/rider/location", { lat: 23.7462, lng: 90.3744 }, { token: near.token });

  const farApp = await applyRider(env, { phone: "01788888888", nidNumber: "1990123456791", vehicleReg: "Dhaka Metro-HA-99-0000", email: "far.rider@gmail.com" });
  await adminCall(env, "POST", "/v1/admin/ops/partners/" + farApp.application.id + "/decision", { decision: "approve", note: "ok" });
  const far = await j(env, "POST", "/v1/rider/login", {
    loginToken: await signToken(env, { kind: "sms", target: "+8801788888888", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })
  });
  await j(env, "POST", "/v1/rider/status", { online: true }, { token: far.token });
  await j(env, "POST", "/v1/rider/location", { lat: 23.8500, lng: 90.4500 }, { token: far.token });

  // Booking A is near the first rider's GPS; the far rider must not see it in the first wave.
  const a = await j(env, "POST", "/v1/bookings", bookingBody());
  const idA = a.booking.id;
  let nearReq = await j(env, "GET", "/v1/rider/requests", null, { token: near.token });
  assert.equal(nearReq.requests.length, 1);
  assert.equal(nearReq.requests[0].id, idA);
  assert.equal(nearReq.requests[0].nearby, true);
  assert.ok(nearReq.requests[0].pickupDistanceM < 1000, "near rider distance should be small");
  assert.ok(nearReq.requests[0].pickupEtaS >= 60);
  assert.equal(nearReq.dispatch.radiusM, 3000);
  let farReq = await j(env, "GET", "/v1/rider/requests", null, { token: far.token });
  assert.equal(farReq.requests.length, 0);

  // After the fallback window, the far online bike rider sees it too (marked not nearby).
  const rawA = JSON.parse(await env.KV.get("book:" + idA));
  rawA.createdAt = Date.now() - 60000;
  await env.KV.put("book:" + idA, JSON.stringify(rawA));
  farReq = await j(env, "GET", "/v1/rider/requests", null, { token: far.token });
  assert.equal(farReq.requests.length, 1);
  assert.equal(farReq.requests[0].id, idA);
  assert.equal(farReq.requests[0].nearby, false);
  assert.ok(farReq.requests[0].pickupDistanceM > 3000);

  // A second (older) booking near the far rider sorts ahead by live GPS distance.
  const b = await j(env, "POST", "/v1/bookings", bookingBody({
    pickup: { name: "Gulshan 1", label: "Gulshan 1, Dhaka", lat: 23.7800, lng: 90.4150 },
    drop: { name: "Banani", label: "Banani, Dhaka", lat: 23.7930, lng: 90.4040 }
  }));
  const rawB = JSON.parse(await env.KV.get("book:" + b.booking.id));
  rawB.createdAt = Date.now() - 30000;
  await env.KV.put("book:" + rawB.id, JSON.stringify(rawB));
  farReq = await j(env, "GET", "/v1/rider/requests", null, { token: far.token });
  assert.equal(farReq.requests.length, 2);
  assert.equal(farReq.requests[0].id, b.booking.id);
  assert.ok(farReq.requests[0].pickupDistanceM < farReq.requests[1].pickupDistanceM);

  // With nobody online within the radius, a fresh request falls back to matching far riders immediately.
  await j(env, "POST", "/v1/rider/status", { online: false }, { token: near.token });
  const c = await j(env, "POST", "/v1/bookings", bookingBody({
    pickup: { name: "Bashundhara", label: "Bashundhara R/A, Dhaka", lat: 23.8223, lng: 90.4265 },
    drop: { name: "Gulshan 2", label: "Gulshan 2, Dhaka", lat: 23.7925, lng: 90.4078 }
  }));
  farReq = await j(env, "GET", "/v1/rider/requests", null, { token: far.token });
  assert.equal(farReq.requests.some(x => x.id === c.booking.id && x.nearby === false), true);
});
