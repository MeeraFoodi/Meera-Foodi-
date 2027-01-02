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
  ALLOWED_ORIGINS: "https://appassets.androidplatform.net,http://127.0.0.1:4175",
  SMSGATE_STATUS_WAIT_MS: "0"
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
  assert.deepEqual(data.capabilities, { sms: false, email: false, google: false, push: false });
  res = await call({ KV: makeKV(), ...BASE_ENV }, "GET", "/v1/config");
  data = await res.json();
  assert.deepEqual(data.capabilities, { sms: true, email: true, google: true, push: false });
  assert.equal(data.google.startUrl, "/v1/auth/google/start");
  assert.deepEqual(data.routing, { enabled: true, provider: "osrm", fallback: "none" });
  assert.equal(data.tracking.enabled, true);
  assert.equal(data.tracking.minIntervalMs, 5000);
  assert.equal(data.map.tiles, "openfreemap");
  assert.equal(data.map.styleLight, "https://tiles.openfreemap.org/styles/liberty");
  assert.equal(data.map.styleDark, "https://tiles.openfreemap.org/styles/dark");
  assert.ok(data.map.attribution.includes("OpenFreeMap"));
  assert.deepEqual(data.geocoding, {
    search: "photon", searchFallback: "nominatim", reverse: "nominatim", reverseFallback: "photon", barikoi: false
  });
  assert.equal(data.maps, undefined, "legacy Google Maps key is not exposed");
  const envOrs = { KV: makeKV(), ...BASE_ENV, ORS_API_KEY: "ors-test" };
  res = await call(envOrs, "GET", "/v1/config");
  data = await res.json();
  assert.deepEqual(data.routing, { enabled: true, provider: "osrm", fallback: "openrouteservice" });
  const envBk = { KV: makeKV(), ...BASE_ENV, BARIKOI_API_KEY: "bk_real_key" };
  res = await call(envBk, "GET", "/v1/config");
  data = await res.json();
  assert.equal(data.geocoding.search, "barikoi");
  assert.equal(data.geocoding.reverse, "barikoi");
  assert.equal(data.geocoding.barikoi, true);
  const envPlaceholder = { KV: makeKV(), ...BASE_ENV, BARIKOI_API_KEY: "YOUR_BARIKOI_API_KEY" };
  res = await call(envPlaceholder, "GET", "/v1/config");
  data = await res.json();
  assert.equal(data.geocoding.barikoi, false);
  assert.equal(data.geocoding.reverse, "nominatim");
});

test("app latest release: picks the customer APK from the release list, ignores Rider releases, caches and falls back to stale", async () => {
  const kv = makeKV();
  const env = { KV: kv, ...BASE_ENV };
  const sha = "a".repeat(64), rsha = "b".repeat(64);
  const customer = {
    tag_name: "v2.2.0",
    draft: false,
    body: "Customer notes here",
    published_at: "2026-01-02T03:04:05Z",
    html_url: "https://github.com/MeeraFoodi/Meera-Foodi-/releases/tag/v2.2.0",
    assets: [
      { name: "notes.txt", size: 10, browser_download_url: "https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/v2.2.0/notes.txt" },
      { name: "MeeraFoodi-v2.2.0.apk", size: 60837591, browser_download_url: "https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/v2.2.0/MeeraFoodi-v2.2.0.apk", digest: "sha256:" + sha }
    ]
  };
  const rider = {
    tag_name: "rider-v1.0.0",
    draft: false,
    body: "Rider notes",
    published_at: "2026-02-01T00:00:00Z",
    html_url: "https://github.com/MeeraFoodi/Meera-Foodi-/releases/tag/rider-v1.0.0",
    assets: [
      { name: "MeeraFoodiRider-v1.0.0.apk", size: 41000000, browser_download_url: "https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/rider-v1.0.0/MeeraFoodiRider-v1.0.0.apk", digest: "sha256:" + rsha }
    ]
  };
  const calls = [];
  const list = [rider, customer]; // newest first: Rider release published after the customer release
  const ff = fakeFetch(calls, [["api.github.com/repos/MeeraFoodi/Meera-Foodi-/releases?per_page=30", () => new Response(JSON.stringify(list), { status: 200, headers: { "Content-Type": "application/json" } })]]);
  let res = await call(env, "GET", "/v1/app/latest", null, {}, ff);
  let data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.cached, false);
  assert.equal(data.version, "2.2.0");
  assert.equal(data.tag, "v2.2.0");
  assert.equal(data.platform, "android");
  assert.equal(data.app, undefined);
  assert.equal(data.apkUrl, "https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/v2.2.0/MeeraFoodi-v2.2.0.apk");
  assert.equal(data.size, 60837591);
  assert.equal(data.sha256, sha);
  assert.equal(data.notes, "Customer notes here");
  assert.equal(calls.length, 1);
  assert.ok(calls[0].init.headers["User-Agent"].includes("meera-foodi"));
  assert.equal(res.headers.get("Cache-Control"), "public, max-age=300");

  // Second call is served from KV without touching GitHub.
  res = await call(env, "GET", "/v1/app/latest", null, {}, ff);
  data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.cached, true);
  assert.equal(data.version, "2.2.0");
  assert.equal(calls.length, 1);

  // The Rider endpoint uses its own cache key and picks the Rider APK (tag rider-v*).
  res = await call(env, "GET", "/v1/app/latest/rider", null, {}, ff);
  data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.cached, false);
  assert.equal(data.app, "rider");
  assert.equal(data.version, "1.0.0");
  assert.equal(data.tag, "rider-v1.0.0");
  assert.equal(data.apkUrl, "https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/rider-v1.0.0/MeeraFoodiRider-v1.0.0.apk");
  assert.equal(data.size, 41000000);
  assert.equal(data.sha256, rsha);
  assert.equal(calls.length, 2);
  res = await call(env, "GET", "/v1/app/latest?app=rider", null, {}, ff);
  data = await res.json();
  assert.equal(data.cached, true);
  assert.equal(data.version, "1.0.0");

  // When GitHub is down and the fresh cache expired, the stale copy is used.
  kv._map.delete("app:latest:android");
  const down = fakeFetch([], [["api.github.com", () => new Response("rate limited", { status: 403 })]]);
  res = await call(env, "GET", "/v1/app/latest", null, {}, down);
  data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.stale, true);
  assert.equal(data.version, "2.2.0");

  // Nothing cached + GitHub down -> honest 502.
  res = await call({ KV: makeKV(), ...BASE_ENV }, "GET", "/v1/app/latest", null, {}, down);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, "app_release_unavailable");

  // Release without an APK asset is rejected; draft/prerelease releases are skipped.
  const noApk = { tag_name: "v2.2.1", draft: false, assets: [], published_at: "2026-03-01T00:00:00Z" };
  const pre = Object.assign({}, customer, { prerelease: true, published_at: "2026-04-01T00:00:00Z" });
  const ffNoApk = fakeFetch([], [["api.github.com", () => new Response(JSON.stringify([pre, noApk]), { status: 200 })]]);
  res = await call({ KV: makeKV(), ...BASE_ENV }, "GET", "/v1/app/latest", null, {}, ffNoApk);
  assert.equal(res.status, 502);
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

test("SMS OTP: an immediate handset failure (missing SEND_SMS permission) is reported, not hidden", async () => {
  const env = { KV: makeKV(), ...BASE_ENV, SMSGATE_STATUS_WAIT_MS: "150", SMSGATE_STATUS_POLL_MS: "20" };
  const ff = fakeFetch([], [["api.sms-gate.app", (url, init) => {
    if (init.method === "POST") return new Response(JSON.stringify({ id: "msg-fail-1", state: "Pending" }), { status: 202 });
    return new Response(JSON.stringify({
      id: "msg-fail-1", state: "Failed",
      recipients: [{ phoneNumber: "+8801712345678", state: "Failed", error: "send: Sending SMS message: uid 10878 does not have android.permission.SEND_SMS." }]
    }), { status: 200 });
  }]]);
  const res = await call(env, "POST", "/v1/otp/send", { phone: "01712345678" }, {}, ff);
  assert.equal(res.status, 502);
  const data = await res.json();
  assert.equal(data.error, "sms_permission_missing");
  assert.equal(data.providerStatus, 502);
  // No challenge is stored, so a code can never be verified for an SMS that failed.
  assert.equal(await env.KV.get("ch:sms:+8801712345678"), null);
});

test("SMS OTP: a message that is still Pending after the wait is accepted as queued", async () => {
  const env = { KV: makeKV(), ...BASE_ENV, SMSGATE_STATUS_WAIT_MS: "60", SMSGATE_STATUS_POLL_MS: "15" };
  const ff = fakeFetch([], [["api.sms-gate.app", (url, init) => {
    if (init.method === "POST") return new Response(JSON.stringify({ id: "msg-pending-1", state: "Pending" }), { status: 202 });
    return new Response(JSON.stringify({ id: "msg-pending-1", state: "Pending", recipients: [] }), { status: 200 });
  }]]);
  const res = await call(env, "POST", "/v1/otp/send", { phone: "01712345679" }, {}, ff);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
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

  // Rider app start returns to its own URL scheme (meerafoodirider://oauth).
  const riderState = "b1b2c3d4e5f60719";
  res = await call(env, "GET", "/v1/auth/google/start?state=" + riderState + "&app=rider&format=json");
  assert.equal(res.status, 200);
  res = await call(env, "GET", "/v1/auth/google/callback?code=abc&state=" + riderState, null, {}, ff);
  assert.equal(res.status, 302);
  assert.match(res.headers.get("Location"), /^meerafoodirider:\/\/oauth\?ticket=[a-f0-9]+&state=/);
  // Cancelled rider sign-in page links back to the Rider app scheme.
  res = await call(env, "GET", "/v1/auth/google/start?state=" + "c1b2c3d4e5f60719" + "&app=rider&format=json");
  res = await call(env, "GET", "/v1/auth/google/callback?error=access_denied&state=c1b2c3d4e5f60719");
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.ok(body.includes("meerafoodirider://oauth?error=access_denied"));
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
  assert.deepEqual(capabilities({}), { sms: false, email: false, google: false, push: false });
});

/* ORS encoded polyline helper (precision 5) for the routing tests. */
function encodePolyline(coords) {
  let out = "", prevLat = 0, prevLng = 0;
  for (const [lat, lng] of coords) {
    for (const val of [Math.round(lat * 1e5), Math.round(lng * 1e5)]) {
      let d = val - (val === Math.round(lat * 1e5) ? prevLat : prevLng);
      if (val === Math.round(lat * 1e5)) prevLat = val; else prevLng = val;
      d = d < 0 ? ~(d << 1) : (d << 1);
      while (d >= 0x20) { out += String.fromCharCode((0x20 | (d & 0x1f)) + 63); d >>= 5; }
      out += String.fromCharCode(d + 63);
    }
  }
  return out;
}

test("routing: public OSRM primary, KV cache, validation, ORS fallback", async () => {
  const env = { KV: makeKV(), ...BASE_ENV };
  const rec = [];
  const osrmBody = {
    code: "Ok",
    routes: [{
      distance: 5200.4, duration: 900.2,
      geometry: { coordinates: [[90.3742, 23.7461], [90.39, 23.77], [90.4078, 23.7925]] },
      legs: [{ steps: [
        { name: "Kazi Nazrul Islam Ave", distance: 1200.4, duration: 210.2, maneuver: { type: "depart", location: [90.3742, 23.7461] } },
        { name: "Mirpur Rd", distance: 4000, duration: 690, maneuver: { type: "turn", modifier: "left", location: [90.39, 23.77] } },
        { name: "", distance: 0, duration: 0, maneuver: { type: "arrive", location: [90.4078, 23.7925] } }
      ] }]
    }]
  };
  const ff = fakeFetch(rec, [["router.project-osrm.org", () => new Response(JSON.stringify(osrmBody), { status: 200, headers: { "Content-Type": "application/json" } })]]);
  let res = await call(env, "GET", "/v1/route?from=23.7461,90.3742&to=23.7925,90.4078", null, {}, ff);
  let data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.provider, "osrm");
  assert.equal(data.distanceM, 5200);
  assert.equal(data.durationS, 900);
  assert.equal(data.cached, false);
  assert.deepEqual(data.geometry[0], [23.7461, 90.3742]);
  assert.deepEqual(data.geometry[2], [23.7925, 90.4078]);
  assert.equal(data.steps.length, 3);
  assert.deepEqual(data.steps[0], {
    type: "depart", modifier: "", name: "Kazi Nazrul Islam Ave", instruction: "Kazi Nazrul Islam Ave",
    distanceM: 1200, durationS: 210, point: [23.7461, 90.3742]
  });
  assert.equal(data.steps[1].type, "turn");
  assert.equal(data.steps[1].modifier, "left");
  assert.equal(data.steps[1].name, "Mirpur Rd");
  assert.deepEqual(data.steps[1].point, [23.77, 90.39]);
  assert.equal(data.steps[2].type, "arrive");
  assert.equal(data.steps[2].name, "");
  assert.ok(rec[0].url.startsWith("https://router.project-osrm.org/route/v1/driving/90.3742,23.7461;90.4078,23.7925"));
  assert.ok(rec[0].url.includes("overview=full"));
  assert.ok(rec[0].url.includes("geometries=geojson"));
  assert.ok(rec[0].url.includes("steps=true"));

  // second call is served from KV cache (no new upstream request), steps included
  res = await call(env, "GET", "/v1/route?from=23.7461,90.3742&to=23.7925,90.4078", null, {}, ff);
  data = await res.json();
  assert.equal(data.cached, true);
  assert.equal(data.steps.length, 3);
  assert.equal(rec.length, 1);

  // invalid coordinates / same point
  res = await call(env, "GET", "/v1/route?from=abc&to=23.79,90.40", null, {}, ff);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "invalid_coords");
  res = await call(env, "GET", "/v1/route?from=23.75,90.38&to=23.75,90.38", null, {}, ff);
  assert.equal((await res.json()).error, "same_point");

  // ORS fallback when OSRM fails: POST body [lng,lat], polyline geometry, Authorization header
  const rec2 = [];
  const line = encodePolyline([[23.7461, 90.3742], [23.77, 90.39], [23.7925, 90.4078]]);
  const ffOrs = fakeFetch(rec2, [["api.heigit.org", (u, init) => {
    assert.equal(u, "https://api.heigit.org/openrouteservice/v2/directions/driving-car");
    assert.ok(!u.includes("ors-test"), "API key must not be placed in the URL");
    assert.equal(init.headers.Authorization, "ors-test");
    const body = JSON.parse(init.body);
    assert.deepEqual(body.coordinates, [[90.3742, 23.7461], [90.4078, 23.7925]]);
    assert.equal(body.instructions, true);
    return new Response(JSON.stringify({ routes: [{
      summary: { distance: 6123.4, duration: 1234.5 }, geometry: line,
      segments: [{ steps: [
        { instruction: "Head north on Kazi Nazrul Islam Ave", name: "Kazi Nazrul Islam Ave", type: 11, way_points: [0, 1], distance: 2000.2, duration: 300.4 },
        { instruction: "Turn left onto Mirpur Rd", name: "Mirpur Rd", type: 0, way_points: [1, 2], distance: 4123.2, duration: 934.1 }
      ] }]
    }] }), { status: 200 });
  }]]);
  const envOrs = { KV: makeKV(), ...BASE_ENV, ORS_API_KEY: "ors-test" };
  const ffOrsOnly = fakeFetch(rec2, [
    ["router.project-osrm.org", () => new Response("down", { status: 503 })],
    ["api.heigit.org", (u, init) => {
      assert.equal(u, "https://api.heigit.org/openrouteservice/v2/directions/driving-car");
      assert.ok(!u.includes("ors-test"), "API key must not be placed in the URL");
      assert.equal(init.headers.Authorization, "ors-test");
      const body = JSON.parse(init.body);
      assert.deepEqual(body.coordinates, [[90.3742, 23.7461], [90.4078, 23.7925]]);
      assert.equal(body.instructions, true);
      return new Response(JSON.stringify({ routes: [{
        summary: { distance: 6123.4, duration: 1234.5 }, geometry: line,
        segments: [{ steps: [
          { instruction: "Head north on Kazi Nazrul Islam Ave", name: "Kazi Nazrul Islam Ave", type: 11, way_points: [0, 1], distance: 2000.2, duration: 300.4 },
          { instruction: "Turn left onto Mirpur Rd", name: "Mirpur Rd", type: 0, way_points: [1, 2], distance: 4123.2, duration: 934.1 }
        ] }]
      }] }), { status: 200 });
    }]
  ]);
  res = await call(envOrs, "GET", "/v1/route?from=23.7461,90.3742&to=23.7925,90.4078", null, {}, ffOrsOnly);
  data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.provider, "openrouteservice");
  assert.equal(data.distanceM, 6123);
  assert.equal(data.durationS, 1235);
  assert.deepEqual(data.geometry[0], [23.7461, 90.3742]);
  assert.deepEqual(data.geometry[2], [23.7925, 90.4078]);
  assert.equal(data.steps.length, 2);
  assert.equal(data.steps[0].type, "depart");
  assert.equal(data.steps[0].instruction, "Head north on Kazi Nazrul Islam Ave");
  assert.deepEqual(data.steps[0].point, [23.7461, 90.3742]);
  assert.equal(data.steps[1].type, "turn");
  assert.equal(data.steps[1].modifier, "left");
  assert.equal(data.steps[1].name, "Mirpur Rd");
  assert.equal(data.steps[1].distanceM, 4123);
  assert.deepEqual(data.steps[1].point, [23.77, 90.39]);
  assert.equal(rec2.length, 2, "OSRM was tried first, then ORS fallback");
  assert.ok(rec2[0].url.startsWith("https://router.project-osrm.org/route/v1/driving/"));
  assert.ok(rec2[1].url.startsWith("https://api.heigit.org/openrouteservice/v2/directions/"));

  // OSRM succeeds even when ORS is configured (OSRM is the free primary)
  const rec3 = [];
  const ffPrimary = fakeFetch(rec3, [
    ["router.project-osrm.org", () => new Response(JSON.stringify(osrmBody), { status: 200, headers: { "Content-Type": "application/json" } })],
    ["api.heigit.org", () => new Response("down", { status: 500 })]
  ]);
  res = await call({ KV: makeKV(), ...BASE_ENV, ORS_API_KEY: "ors-test" }, "GET", "/v1/route?from=23.7461,90.3742&to=23.7925,90.4078", null, {}, ffPrimary);
  data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.provider, "osrm");
  assert.equal(rec3.length, 1);

  const ffDown = fakeFetch([], [["api.heigit.org", () => new Response("down", { status: 500 })], ["router.project-osrm.org", () => new Response("down", { status: 500 })]]);
  res = await call({ KV: makeKV(), ...BASE_ENV, ORS_API_KEY: "x" }, "GET", "/v1/route?from=23.7461,90.3742&to=23.7925,90.4078", null, {}, ffDown);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, "route_failed");
});

test("live tracking: push/get, validation, write throttling, staleness", async () => {
  const kv = makeKV();
  const env = { KV: kv, ...BASE_ENV };
  let res = await call(env, "POST", "/v1/track/push", { code: "bad code!", lat: 23.7, lng: 90.3 });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "invalid_code");
  res = await call(env, "POST", "/v1/track/push", { code: "MR1007-ABC123", lat: 99, lng: 90.3 });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "invalid_coords");

  res = await call(env, "GET", "/v1/track/get?code=MR1007-abc123");
  let data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.track, null);

  res = await call(env, "POST", "/v1/track/push", { code: "mr1007-abc123", lat: 23.7461, lng: 90.3742, heading: 92.4, speed: 6.2, accuracy: 12.2, name: "Rafiq", kind: "ride", status: "on the way" });
  data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.saved, true);
  assert.ok(data.at > 0);
  const stored = JSON.parse(kv._map.get("trk:MR1007-ABC123").val);
  assert.equal(stored.lat, 23.7461);
  assert.equal(stored.lng, 90.3742);
  assert.equal(stored.heading, 92);
  assert.equal(stored.name, "Rafiq");
  assert.equal(stored.kind, "ride");
  assert.ok(kv._map.get("trk:MR1007-ABC123").exp > Date.now(), "track key must expire");

  // immediate re-push is throttled (no KV overwrite)
  res = await call(env, "POST", "/v1/track/push", { code: "MR1007-ABC123", lat: 23.75, lng: 90.38 });
  data = await res.json();
  assert.equal(data.saved, false);
  assert.equal(data.throttled, true);
  assert.equal(JSON.parse(kv._map.get("trk:MR1007-ABC123").val).lat, 23.7461);

  res = await call(env, "GET", "/v1/track/get?code=MR1007-ABC123");
  data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.track.lat, 23.7461);
  assert.equal(data.track.name, "Rafiq");
  assert.equal(data.track.stale, false);
  assert.ok(data.track.ageMs >= 0);

  // simulate a 4.5s old record -> still throttled (5s minimum); 5.5s old -> saved; 2 min old -> stale
  stored.at = Date.now() - 4500;
  kv._map.set("trk:MR1007-ABC123", { val: JSON.stringify(stored), exp: Date.now() + 3600000 });
  res = await call(env, "POST", "/v1/track/push", { code: "MR1007-ABC123", lat: 23.755, lng: 90.385 });
  data = await res.json();
  assert.equal(data.saved, false);
  assert.equal(data.throttled, true);
  stored.at = Date.now() - 5500;
  kv._map.set("trk:MR1007-ABC123", { val: JSON.stringify(stored), exp: Date.now() + 3600000 });
  res = await call(env, "POST", "/v1/track/push", { code: "MR1007-ABC123", lat: 23.76, lng: 90.39 });
  data = await res.json();
  assert.equal(data.saved, true);
  assert.equal(JSON.parse(kv._map.get("trk:MR1007-ABC123").val).lat, 23.76);
  const old = JSON.parse(kv._map.get("trk:MR1007-ABC123").val);
  old.at = Date.now() - 120000;
  kv._map.set("trk:MR1007-ABC123", { val: JSON.stringify(old), exp: Date.now() + 3600000 });
  res = await call(env, "GET", "/v1/track/get?code=MR1007-ABC123");
  data = await res.json();
  assert.equal(data.track.stale, true);
  assert.ok(data.track.ageMs >= 119000);

  // CORS preflight allows configured website origins and rejects unknown ones
  const webEnv = { KV: makeKV(), ...BASE_ENV, ALLOWED_ORIGINS: BASE_ENV.ALLOWED_ORIGINS + ",https://meerafoodi.xyz" };
  res = await call(webEnv, "OPTIONS", "/v1/track/push", null, { Origin: "https://meerafoodi.xyz" }, null);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://meerafoodi.xyz");
  res = await call(webEnv, "OPTIONS", "/v1/track/push", null, { Origin: "https://evil.example" }, null);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
});

test("native Google Sign-In: /v1/auth/google/token verifies the ID token and config exposes the client id", async () => {
  const env = { KV: makeKV(), ...BASE_ENV };
  const cfgRes = await call(env, "GET", "/v1/config");
  const cfgData = await cfgRes.json();
  assert.equal(cfgData.google.clientId, env.GOOGLE_CLIENT_ID);
  assert.equal(cfgData.google.tokenUrl, "/v1/auth/google/token");

  const idToken = "aaa.bbb.ccc";
  const good = fakeFetch([], [
    ["oauth2.googleapis.com/tokeninfo", () => new Response(JSON.stringify({
      aud: env.GOOGLE_CLIENT_ID, sub: "777", email: "Native@Gmail.com", email_verified: "true",
      name: "Native User", picture: "", iss: "accounts.google.com"
    }), { status: 200 })]
  ]);
  let res = await call(env, "POST", "/v1/auth/google/token", { idToken }, {}, good);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.profile.email, "native@gmail.com");
  assert.equal(data.profile.sub, "777");
  assert.equal((await verifyToken(env, data.token)).kind, "google");

  res = await call(env, "POST", "/v1/auth/google/token", { idToken: "not a jwt" }, {}, good);
  assert.equal(res.status, 400);

  const wrongAud = fakeFetch([], [
    ["oauth2.googleapis.com/tokeninfo", () => new Response(JSON.stringify({ aud: "someone-else", sub: "1", email: "x@gmail.com", email_verified: "true", iss: "accounts.google.com" }), { status: 200 })]
  ]);
  res = await call(env, "POST", "/v1/auth/google/token", { idToken }, {}, wrongAud);
  assert.equal(res.status, 401);

  const unverified = fakeFetch([], [
    ["oauth2.googleapis.com/tokeninfo", () => new Response(JSON.stringify({ aud: env.GOOGLE_CLIENT_ID, sub: "1", email: "x@gmail.com", email_verified: "false", iss: "accounts.google.com" }), { status: 200 })]
  ]);
  res = await call(env, "POST", "/v1/auth/google/token", { idToken }, {}, unverified);
  assert.equal(res.status, 403);

  const off = { KV: makeKV() };
  res = await call(off, "POST", "/v1/auth/google/token", { idToken }, {}, good);
  assert.equal(res.status, 503);
});

test("geocode: Photon search normalised to BD places, Nominatim fallback, reverse lookup, validation", async () => {
  const env = { KV: makeKV(), ...BASE_ENV };
  const photon = {
    type: "FeatureCollection", features: [
      { type: "Feature", properties: { osm_type: "W", osm_id: 24448713, osm_key: "shop", osm_value: "mall", type: "house", name: "Bashundhara City", street: "Panthapath", locality: "Bangla Motor", city: "Dhaka", country: "Bangladesh", countrycode: "BD" }, geometry: { type: "Point", coordinates: [90.3906411, 23.751142] } },
      { type: "Feature", properties: { osm_type: "N", osm_id: 1, osm_key: "shop", osm_value: "mall", name: "Bashundhara Mall Kolkata", city: "Kolkata", countrycode: "IN" }, geometry: { type: "Point", coordinates: [88.36, 22.57] } },
    ]
  };
  const calls = [];
  const ff = fakeFetch(calls, [
    ["photon.komoot.io/api", (u) => new Response(JSON.stringify(photon), { status: 200 })],
  ]);
  let res = await call(env, "GET", "/v1/geocode?q=bashundhara%20city&near=23.78,90.40", null, {}, ff);
  assert.equal(res.status, 200);
  let data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.provider, "photon");
  assert.equal(data.results.length, 1, "non-BD result must be dropped");
  assert.equal(data.results[0].name, "Bashundhara City");
  assert.equal(data.results[0].label, "Bashundhara City, Panthapath, Bangla Motor, Dhaka");
  assert.equal(data.results[0].lat, 23.751142);
  assert.equal(data.results[0].lng, 90.390641);
  assert.equal(data.results[0].kind, "mall");
  assert.ok(calls[0].url.includes("bbox=88.0%2C20.5%2C92.7%2C26.7") || calls[0].url.includes("bbox=88.0,20.5,92.7,26.7"));
  assert.ok(calls[0].url.includes("limit=10"), "Photon search defaults to limit=10");
  assert.ok(calls[0].init.headers["User-Agent"].startsWith("MeeraFoodi/"));

  // Photon empty -> Nominatim fallback
  const ff2 = fakeFetch([], [
    ["photon.komoot.io/api", () => new Response(JSON.stringify({ features: [] }), { status: 200 })],
    ["nominatim.openstreetmap.org/search", () => new Response(JSON.stringify([
      { osm_type: "way", osm_id: 5, lat: "23.8103", lon: "90.4125", name: "Jamuna Future Park", type: "mall", category: "shop", display_name: "Jamuna Future Park, Progoti Sarani, Bashundhara, Dhaka", address: { road: "Progoti Sarani", suburb: "Bashundhara", city: "Dhaka", country_code: "bd" } }
    ]), { status: 200 })]
  ]);
  res = await call(env, "GET", "/v1/geocode?q=jamuna%20future%20park", null, {}, ff2);
  data = await res.json();
  assert.equal(data.provider, "nominatim");
  assert.equal(data.results[0].label, "Jamuna Future Park, Progoti Sarani, Bashundhara, Dhaka");

  // validation
  res = await call(env, "GET", "/v1/geocode?q=a", null, {}, ff);
  assert.equal(res.status, 400);

  // reverse
  const ff3 = fakeFetch([], [
    ["nominatim.openstreetmap.org/reverse", () => new Response(JSON.stringify({ osm_type: "way", osm_id: 9, lat: "23.7461", lon: "90.3742", name: "", type: "residential", category: "highway", display_name: "Road 27, Dhanmondi, Dhaka", address: { road: "Road 27", suburb: "Dhanmondi", city: "Dhaka", country_code: "bd" } }), { status: 200 })]
  ]);
  const revCalls = [];
  const ffRev = fakeFetch(revCalls, [
    ["nominatim.openstreetmap.org/reverse", () => new Response(JSON.stringify({ osm_type: "way", osm_id: 9, lat: "23.7461", lon: "90.3742", name: "", type: "residential", category: "highway", display_name: "Road 27, Dhanmondi, Dhaka", address: { road: "Road 27", suburb: "Dhanmondi", city: "Dhaka", country_code: "bd" } }), { status: 200 })]
  ]);
  res = await call(env, "GET", "/v1/geocode/reverse?at=23.7461,90.3742", null, {}, ffRev);
  assert.equal(res.status, 200);
  data = await res.json();
  assert.equal(data.provider, "nominatim");
  assert.equal(data.place.name, "Road 27");
  assert.equal(data.place.label, "Road 27, Dhanmondi, Dhaka");
  assert.equal(data.place.road, "Road 27");
  assert.equal(data.place.area, "Dhanmondi");
  assert.equal(data.place.city, "Dhaka");
  assert.ok(revCalls[0].url.includes("accept-language=bn"));
  assert.ok(revCalls[0].url.includes("format=jsonv2"));
  assert.ok(revCalls[0].init.headers["User-Agent"].startsWith("MeeraFoodi/"));
  res = await call(env, "GET", "/v1/geocode/reverse?at=abc", null, {}, ffRev);
  assert.equal(res.status, 400);

  // Barikoi is used first for exact addresses when a real key is present, with Nominatim fallback
  const bkCalls = [];
  const bkEnv = { KV: makeKV(), ...BASE_ENV, BARIKOI_API_KEY: "bk_real_key" };
  const ffBk = fakeFetch(bkCalls, [
    ["barikoi.xyz/v2/api/search/reverse/geocode", () => new Response(JSON.stringify({
      place_code: "ABC", place: { name: "House 12", address: "Road 5, Dhanmondi, Dhanmondi, Dhaka", area: "Dhanmondi", city: "Dhaka" }
    }), { status: 200 })],
    ["barikoi.xyz/v2/api/search/autocomplete", () => new Response(JSON.stringify({
      places: [{ id: "p1", name: "Dhanmondi", address: "Dhanmondi,  Dhanmondi, Dhaka", area: "Dhanmondi", city: "Dhaka", latitude: "23.7461", longitude: "90.3742" }]
    }), { status: 200 })]
  ]);
  res = await call(bkEnv, "GET", "/v1/geocode/reverse?at=23.7461,90.3742", null, {}, ffBk);
  data = await res.json();
  assert.equal(data.provider, "barikoi");
  assert.equal(data.place.label, "Road 5, Dhanmondi, Dhaka");
  assert.equal(data.place.area, "Dhanmondi");
  assert.ok(bkCalls[0].url.startsWith("https://barikoi.xyz/v2/api/search/reverse/geocode?"));
  assert.ok(bkCalls[0].url.includes("longitude=90.3742"));
  assert.ok(bkCalls[0].url.includes("latitude=23.7461"));
  assert.ok(bkCalls[0].url.includes("api_key=bk_real_key"));
  // Barikoi reverse responses may omit coordinates; the request coordinates are used.
  const ffBkNoRoad = fakeFetch([], [["barikoi.xyz/v2/api/search/reverse/geocode", () => new Response(JSON.stringify({
    place: { area: "Dhanmondi", city: "Dhaka" }
  }), { status: 200 })]]);
  res = await call(bkEnv, "GET", "/v1/geocode/reverse?at=23.7461,90.3742", null, {}, ffBkNoRoad);
  data = await res.json();
  assert.equal(data.provider, "barikoi");
  assert.equal(data.place.label, "Dhanmondi, Dhaka");
  res = await call(bkEnv, "GET", "/v1/geocode?q=dhanmondi", null, {}, ffBk);
  data = await res.json();
  assert.equal(data.provider, "barikoi");
  assert.equal(data.results[0].name, "Dhanmondi");
  assert.equal(data.results[0].label, "Dhanmondi, Dhaka");
  assert.ok(bkCalls[1].url.startsWith("https://barikoi.xyz/v2/api/search/autocomplete/place?"));
  assert.ok(bkCalls[1].url.includes("q=dhanmondi"));
  assert.ok(bkCalls[1].url.includes("api_key=bk_real_key"));
  // Barikoi failure falls back to Nominatim reverse
  const ffBkDown = fakeFetch([], [
    ["barikoi.xyz", () => new Response("down", { status: 503 })],
    ["nominatim.openstreetmap.org/reverse", () => new Response(JSON.stringify({ osm_type: "way", osm_id: 9, lat: "23.7461", lon: "90.3742", type: "residential", address: { road: "Road 27", suburb: "Dhanmondi", city: "Dhaka", country_code: "bd" } }), { status: 200 })]
  ]);
  res = await call(bkEnv, "GET", "/v1/geocode/reverse?at=23.7461,90.3742", null, {}, ffBkDown);
  data = await res.json();
  assert.equal(data.provider, "nominatim");
  assert.equal(data.place.label, "Road 27, Dhanmondi, Dhaka");
  // placeholder key is ignored -> Photon search stays free
  const phCalls = [];
  const ffPlaceholder = fakeFetch(phCalls, [["photon.komoot.io/api", () => new Response(JSON.stringify(photon), { status: 200 })]]);
  res = await call({ KV: makeKV(), ...BASE_ENV, BARIKOI_API_KEY: "YOUR_BARIKOI_API_KEY" }, "GET", "/v1/geocode?q=bashundhara%20city", null, {}, ffPlaceholder);
  data = await res.json();
  assert.equal(data.provider, "photon");
  assert.ok(phCalls[0].url.includes("limit=10"));

  // both providers down -> honest 502
  const down = fakeFetch([], [
    ["photon.komoot.io", () => new Response("nope", { status: 503 })],
    ["nominatim.openstreetmap.org", () => new Response("nope", { status: 503 })]
  ]);
  res = await call(env, "GET", "/v1/geocode?q=gulshan", null, {}, down);
  assert.equal(res.status, 502);
});

test("merchant app release + Google OAuth redirect targets (merchant app scheme vs merchant website ticket)", async () => {
  const kv = makeKV();
  const env = { KV: kv, ...BASE_ENV };
  const msha = "d".repeat(64);
  const merchantRel = {
    tag_name: "merchant-v1.0.0",
    draft: false,
    body: "Merchant app notes",
    published_at: "2026-03-01T00:00:00Z",
    html_url: "https://github.com/MeeraFoodi/Meera-Foodi-/releases/tag/merchant-v1.0.0",
    assets: [
      { name: "MeeraFoodiMerchant-v1.0.0.apk", size: 2500000, browser_download_url: "https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/merchant-v1.0.0/MeeraFoodiMerchant-v1.0.0.apk", digest: "sha256:" + msha }
    ]
  };
  const githubFetch = fakeFetch([], [["api.github.com", () => new Response(JSON.stringify([merchantRel]), { status: 200, headers: { "Content-Type": "application/json" } })]]);
  let res = await call(env, "GET", "/v1/app/latest/merchant", null, {}, githubFetch);
  let data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.app, "merchant");
  assert.equal(data.version, "1.0.0");
  assert.equal(data.tag, "merchant-v1.0.0");
  assert.equal(data.apkUrl, "https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/merchant-v1.0.0/MeeraFoodiMerchant-v1.0.0.apk");
  assert.equal(data.size, 2500000);
  assert.equal(data.sha256, msha);
  res = await call(env, "GET", "/v1/app/latest?app=merchant", null, {}, githubFetch);
  data = await res.json();
  assert.equal(data.cached, true);
  assert.equal(data.app, "merchant");

  const googleFetch = fakeFetch([], [
    ["oauth2.googleapis.com/tokeninfo", () => new Response(JSON.stringify({ aud: BASE_ENV.GOOGLE_CLIENT_ID, sub: "g-m1", email: "Shop@Example.com", email_verified: "true", iss: "https://accounts.google.com" }), { status: 200, headers: { "Content-Type": "application/json" } })],
    ["oauth2.googleapis.com/token", () => new Response(JSON.stringify({ id_token: "a.b.c" }), { status: 200, headers: { "Content-Type": "application/json" } })]
  ]);

  /* merchant app: start stores app=merchant, callback returns to meerafoodimerchant:// */
  res = await call(env, "GET", "/v1/auth/google/start?app=merchant&state=aaaa1111bbbb2222", null, {}, googleFetch);
  assert.equal(res.status, 302);
  assert.match(res.headers.get("Location"), /accounts\.google\.com/);
  const st = JSON.parse(kv._map.get("goauth:aaaa1111bbbb2222").val);
  assert.equal(st.app, "merchant");
  res = await call(env, "GET", "/v1/auth/google/callback?state=aaaa1111bbbb2222&code=ok", null, {}, googleFetch);
  assert.equal(res.status, 302);
  const loc = res.headers.get("Location") || "";
  assert.match(loc, /^meerafoodimerchant:\/\/oauth\?ticket=[a-f0-9]+/);

  /* merchant website: callback returns to /merchant/?google_ticket=... */
  res = await call(env, "GET", "/v1/auth/google/start?app=merchant_web&state=cccc3333dddd4444", null, {}, googleFetch);
  assert.equal(JSON.parse(kv._map.get("goauth:cccc3333dddd4444").val).app, "merchant_web");
  res = await call(env, "GET", "/v1/auth/google/callback?state=cccc3333dddd4444&code=ok", null, {}, googleFetch);
  assert.equal(res.status, 302);
  const webLoc = res.headers.get("Location") || "";
  assert.match(webLoc, /^https:\/\/meerafoodi\.xyz\/merchant\/\?google_ticket=[a-f0-9]+$/);
  const ticket = webLoc.split("google_ticket=")[1];
  const data2 = JSON.parse(kv._map.get("gticket:" + ticket).val);
  assert.equal(data2.email, "shop@example.com");

  /* cancelled web login returns to the merchant page with google_error */
  res = await call(env, "GET", "/v1/auth/google/start?app=merchant_web&state=eeee5555ffff6666", null, {}, googleFetch);
  res = await call(env, "GET", "/v1/auth/google/callback?state=eeee5555ffff6666&error=access_denied", null, {}, googleFetch);
  assert.equal(res.status, 400);
  const body = await res.text();
  assert.ok(body.includes("https://meerafoodi.xyz/merchant/?google_error=access_denied"));
});
