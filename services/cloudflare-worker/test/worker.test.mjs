import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest, normalizeBdPhone, validEmail, verifyToken, capabilities } from "../src/app.mjs";

/* Minimal in-memory KV with TTL semantics (seconds). */
function makeKV() {
  const m = new Map();
  return {
    async get(k) { const v = m.get(k); if (!v) return null; if (v.exp && v.exp < Date.now()) { m.delete(k); return null; } return v.val; },
    async put(k, v, opts) { m.set(k, { val: String(v), exp: opts && opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : 0 }); },
    async delete(k) { m.delete(k); },
    _map: m
  };
}

const BASE_ENV = {
  TOKEN_SECRET: "test-token-secret-0123456789",
  SMSGATE_USERNAME: "user1",
  SMSGATE_PASSWORD: "pass1",
  RESEND_API_KEY: "re_test_key",
  EMAIL_FROM: "Meera Foodi <no-reply@meerafoodi.xyz>",
  GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "test-secret",
  ALLOWED_ORIGINS: "https://appassets.androidplatform.net,http://127.0.0.1:4175"
};

function fakeFetch(recorder, handlers) {
  return async (url, init) => {
    recorder.push({ url: String(url), init });
    const u = String(url);
    for (const [pat, fn] of handlers || []) {
      if (u.includes(pat)) return fn(String(url), init);
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
}

function call(env, method, path, body, headers, fetchImpl) {
  const req = new Request("https://api.meerafoodi.xyz" + path, {
    method,
    headers: Object.assign({ "Content-Type": "application/json", "Origin": "https://appassets.androidplatform.net" }, headers || {}),
    body: body ? JSON.stringify(body) : undefined
  });
  return handleRequest(req, env, fetchImpl || fetch);
}

test("validators: phone + email", () => {
  assert.equal(normalizeBdPhone("01712345678"), "+8801712345678");
  assert.equal(normalizeBdPhone("+8801712345678"), "+8801712345678");
  assert.equal(normalizeBdPhone("880 1712-345678"), "+8801712345678");
  assert.equal(normalizeBdPhone("0171234567"), null);
  assert.equal(normalizeBdPhone("01112345678"), null);
  assert.equal(validEmail("User@Gmail.com"), "user@gmail.com");
  assert.equal(validEmail("bad@"), null);
});

test("health + config report capabilities honestly", async () => {
  const env = { KV: makeKV() };
  let res = await call(env, "GET", "/v1/health");
  let data = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(data.capabilities, { sms: false, email: false, google: false });
  res = await call({ KV: makeKV(), ...BASE_ENV }, "GET", "/v1/config");
  data = await res.json();
  assert.deepEqual(data.capabilities, { sms: true, email: true, google: true });
  assert.equal(data.google.startUrl, "/v1/auth/google/start");
  assert.deepEqual(data.maps, { enabled: false, key: null });
  res = await call({ KV: makeKV(), ...BASE_ENV, GOOGLE_MAPS_API_KEY: "AIzaTestKey" }, "GET", "/v1/config");
  data = await res.json();
  assert.deepEqual(data.maps, { enabled: true, key: "AIzaTestKey" });
});

test("SMS OTP: not configured is honest 503, wrong code counted, right code verified", async () => {
  let res = await call({ KV: makeKV() }, "POST", "/v1/otp/send", { phone: "01712345678" });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "sms_not_configured");

  const env = { KV: makeKV(), ...BASE_ENV };
  const rec = [];
  let sentText = "";
  const ff = fakeFetch(rec, [["api.sms-gate.app", (url, init) => {
    const body = JSON.parse(init.body);
    sentText = body.textMessage.text;
    assert.equal(init.headers.Authorization, "Basic " + btoa("user1:pass1"));
    assert.deepEqual(body.phoneNumbers, ["+8801712345678"]);
    assert.equal(body.ttl, 300);
    assert.equal(body.priority, 100);
    return new Response(JSON.stringify({ id: "msg-1", status: "queued" }), { status: 202 });
  }]]);
  res = await call(env, "POST", "/v1/otp/send", { phone: "01712345678" }, {}, ff);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).channel, "sms");
  const code = sentText.match(/(\d{6})/)[1];
  assert.ok(/Meera Foodi/.test(sentText));
  assert.ok(/^[\x20-\x7E]+$/.test(sentText), "SMS must be GSM-7 ASCII: " + sentText);
  assert.ok(sentText.includes("verification code is " + code));
  assert.ok(rec[0].url.endsWith("/3rdparty/v1/messages"));

  // resend inside 60 s is rate limited
  res = await call(env, "POST", "/v1/otp/send", { phone: "01712345678" }, {}, ff);
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, "too_soon");

  // wrong code
  res = await call(env, "POST", "/v1/otp/verify", { phone: "01712345678", code: code === "000000" ? "111111" : "000000" });
  assert.equal(res.status, 400);
  const wrong = await res.json();
  assert.equal(wrong.error, "code_invalid");
  assert.equal(wrong.attemptsLeft, 4);

  // right code
  res = await call(env, "POST", "/v1/otp/verify", { phone: "01712345678", code });
  assert.equal(res.status, 200);
  const ok = await res.json();
  assert.equal(ok.verified, true);
  assert.equal(ok.phone, "+8801712345678");
  const payload = await verifyToken(env, ok.token);
  assert.equal(payload.kind, "sms");
  assert.equal(payload.target, "+8801712345678");

  // code cannot be reused
  res = await call(env, "POST", "/v1/otp/verify", { phone: "01712345678", code });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "code_expired");
});

test("SMS OTP: five wrong attempts burn the code; provider failure returns 502", async () => {
  const env = { KV: makeKV(), ...BASE_ENV };
  let sentText = "";
  let fail = false;
  const ff = fakeFetch([], [["api.sms-gate.app", (url, init) => {
    if (fail) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    sentText = JSON.parse(init.body).textMessage.text;
    return new Response(JSON.stringify({ id: "m" }), { status: 202 });
  }]]);
  let res = await call(env, "POST", "/v1/otp/send", { phone: "01812345678" }, {}, ff);
  assert.equal(res.status, 200);
  const code = sentText.match(/(\d{6})/)[1];
  const bad = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 4; i++) {
    res = await call(env, "POST", "/v1/otp/verify", { phone: "01812345678", code: bad });
    assert.equal(res.status, 400);
  }
  res = await call(env, "POST", "/v1/otp/verify", { phone: "01812345678", code: bad });
  assert.equal(res.status, 429);
  res = await call(env, "POST", "/v1/otp/verify", { phone: "01812345678", code });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "code_expired");

  // provider failure on a fresh number
  fail = true;
  res = await call(env, "POST", "/v1/otp/send", { phone: "01912345678" }, {}, ff);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, "sms_send_failed");
});

test("Email verification via Resend", async () => {
  let res = await call({ KV: makeKV() }, "POST", "/v1/email/send", { email: "a@gmail.com" });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "email_not_configured");

  const env = { KV: makeKV(), ...BASE_ENV };
  let payload = null;
  const ff = fakeFetch([], [["api.resend.com/emails", (url, init) => {
    payload = JSON.parse(init.body);
    assert.equal(init.headers.Authorization, "Bearer re_test_key");
    return new Response(JSON.stringify({ id: "email-1" }), { status: 200 });
  }]]);
  res = await call(env, "POST", "/v1/email/send", { email: "Customer@Gmail.com", purpose: "verify" }, {}, ff);
  assert.equal(res.status, 200);
  const send = await res.json();
  assert.equal(send.channel, "email");
  assert.equal(send.expiresIn, 600);
  assert.deepEqual(payload.to, ["customer@gmail.com"]);
  assert.equal(payload.from, "Meera Foodi <no-reply@meerafoodi.xyz>");
  const code = payload.subject.match(/(\d{6})/)[1];
  assert.ok(payload.html.includes(code));
  assert.ok(payload.text.includes(code));
  // branded HTML email: logo, brand colours, photo strip, CTA and bilingual copy
  assert.ok(payload.html.includes("https://meerafoodi.xyz/brand/wordmark.png"));
  assert.ok(payload.html.includes("https://meerafoodi.xyz/img/banners/food.jpg"));
  assert.ok(payload.html.includes("#083D2E") && payload.html.includes("#D62839") && payload.html.includes("#F4A300"));
  assert.ok(payload.html.includes("Meera Foodi"));
  assert.ok(payload.html.includes("এই কোডটি কারো সাথে শেয়ার করবেন না"));
  assert.ok(payload.html.includes('href="https://meerafoodi.xyz/"'));
  assert.ok(payload.text.includes("meerafoodi.xyz"));
  res = await call(env, "POST", "/v1/email/verify", { email: "customer@gmail.com", code });
  assert.equal(res.status, 200);
  const ok = await res.json();
  assert.equal(ok.email, "customer@gmail.com");
  assert.equal((await verifyToken(env, ok.token)).kind, "email");
});

test("Google OAuth: start -> callback -> one-time ticket -> exchange", async () => {
  const env = { KV: makeKV(), ...BASE_ENV };
  const state = "a1b2c3d4e5f60718";
  let res = await call(env, "GET", "/v1/auth/google/start?state=" + state + "&format=json");
  assert.equal(res.status, 200);
  const start = await res.json();
  const authUrl = new URL(start.url);
  assert.equal(authUrl.origin + authUrl.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(authUrl.searchParams.get("client_id"), env.GOOGLE_CLIENT_ID);
  assert.equal(authUrl.searchParams.get("redirect_uri"), "https://api.meerafoodi.xyz/v1/auth/google/callback");
  assert.equal(authUrl.searchParams.get("response_type"), "code");
  assert.equal(authUrl.searchParams.get("scope"), "openid email profile");
  assert.equal(authUrl.searchParams.get("state"), state);
  assert.ok(await env.KV.get("goauth:" + state));

  const ff = fakeFetch([], [
    ["oauth2.googleapis.com/tokeninfo", () => new Response(JSON.stringify({
      aud: env.GOOGLE_CLIENT_ID, sub: "1234567890", email: "Rafiq@Gmail.com", email_verified: "true",
      name: "Rafiq Hasan", picture: "https://lh3.googleusercontent.com/a/x", iss: "https://accounts.google.com"
    }), { status: 200 })],
    ["oauth2.googleapis.com/token", () => new Response(JSON.stringify({ id_token: "idtok" }), { status: 200 })]
  ]);
  res = await call(env, "GET", "/v1/auth/google/callback?code=abc&state=" + state, null, {}, ff);
  assert.equal(res.status, 302);
  const loc = res.headers.get("Location");
  assert.match(loc, /^meerafoodi:\/\/oauth\?ticket=[a-f0-9]+&state=/);
  const ticket = new URL(loc.replace("meerafoodi://", "https://x/")).searchParams.get("ticket");
  assert.equal(await env.KV.get("goauth:" + state), null);

  res = await call(env, "POST", "/v1/auth/google/exchange", { ticket });
  assert.equal(res.status, 200);
  const ex = await res.json();
  assert.equal(ex.profile.email, "rafiq@gmail.com");
  assert.equal(ex.profile.emailVerified, true);
  assert.equal(ex.profile.sub, "1234567890");
  assert.equal((await verifyToken(env, ex.token)).kind, "google");

  res = await call(env, "POST", "/v1/auth/google/exchange", { ticket });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "ticket_expired");
});

test("Google callback rejects wrong audience and unverified email", async () => {
  const env = { KV: makeKV(), ...BASE_ENV };
  const run = async (info) => {
    const state = "abcdef0123456789";
    await call(env, "GET", "/v1/auth/google/start?state=" + state + "&format=json");
    const ff = fakeFetch([], [
      ["oauth2.googleapis.com/tokeninfo", () => new Response(JSON.stringify(info), { status: 200 })],
      ["oauth2.googleapis.com/token", () => new Response(JSON.stringify({ id_token: "idtok" }), { status: 200 })]
    ]);
    return call(env, "GET", "/v1/auth/google/callback?code=abc&state=" + state, null, {}, ff);
  };
  let res = await run({ aud: "other-client", sub: "1", email: "a@gmail.com", email_verified: "true", iss: "https://accounts.google.com" });
  assert.equal(res.status, 401);
  res = await run({ aud: env.GOOGLE_CLIENT_ID, sub: "1", email: "a@gmail.com", email_verified: "false", iss: "https://accounts.google.com" });
  assert.equal(res.status, 403);
  res = await run({ aud: env.GOOGLE_CLIENT_ID, sub: "1", email: "a@gmail.com", email_verified: "true", iss: "evil.example" });
  assert.equal(res.status, 401);
});

test("Google start without credentials is a clear 503; CORS is restricted to allowed origins", async () => {
  let res = await call({ KV: makeKV() }, "GET", "/v1/auth/google/start");
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "google_not_configured");

  const env = { KV: makeKV(), ...BASE_ENV };
  res = await call(env, "OPTIONS", "/v1/otp/send", null, { "Origin": "https://appassets.androidplatform.net" });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://appassets.androidplatform.net");
  res = await call(env, "GET", "/v1/health", null, { "Origin": "https://evil.example" });
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
});

test("token signature is verified and tampering fails", async () => {
  const env = { KV: makeKV(), ...BASE_ENV };
  const tok = await (await import("../src/app.mjs")).signToken(env, { a: 1, exp: Math.floor(Date.now() / 1000) + 60 });
  const valid = await verifyToken(env, tok);
  assert.equal(valid.a, 1);
  assert.equal(await verifyToken(env, tok.slice(0, -2) + (tok.endsWith("A") ? "BB" : "AA")), null);
  const expired = await (await import("../src/app.mjs")).signToken(env, { a: 1, exp: 1 });
  assert.equal(await verifyToken(env, expired), null);
  assert.deepEqual(capabilities({}), { sms: false, email: false, google: false });
});
