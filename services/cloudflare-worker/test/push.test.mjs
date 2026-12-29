import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleRequest } from "../src/app.mjs";
import { fcmConfigured, registerRiderPush, notifyOnlineRiders, sendFcm, signServiceAccountJwt } from "../src/push.mjs";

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

function makeServiceAccount() {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  return {
    type: "service_account", project_id: "meera-foodi-test",
    private_key_id: "test-key-id",
    private_key: pem,
    client_email: "firebase-adminsdk-test@meera-foodi-test.iam.gserviceaccount.com",
    token_uri: "https://oauth2.googleapis.com/token"
  };
}

async function makeEnv(withPush) {
  const env = { KV: makeKV(), TOKEN_SECRET: "test-token-secret-0123456789" };
  if (withPush) env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify(makeServiceAccount());
  await env.KV.put("papp:M-ABC123", JSON.stringify({
    id: "M-ABC123", type: "merchant", status: "approved", submittedAt: 1, updatedAt: 2,
    data: {
      ownerName: "Test Owner", shopName: "Test Bazar", phone: "+8801711111111", category: "grocery",
      presentAddress: { areaId: "gulshan", line: "Road 1, Gulshan" },
      permanentAddress: { areaId: "gulshan", line: "Road 1, Gulshan" }
    }
  }));
  await env.KV.put("prod:P-DEADBEEF", JSON.stringify({
    id: "P-DEADBEEF", merchantId: "M-ABC123", shopName: "Test Bazar", name: "Test Rice", nameBn: "টেস্ট চাল",
    category: "grocery", price: 120, unit: "kg", stock: 20, description: "Fresh", image: "", status: "approved", createdAt: 1, updatedAt: 2
  }));
  return env;
}

async function call(env, method, path, body) {
  return handleRequest(new Request("https://api.meerafoodi.xyz" + path, {
    method,
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9", Origin: "https://meerafoodi.xyz" },
    body: body === undefined || body === null ? undefined : JSON.stringify(body)
  }), env);
}
async function j(env, method, path, body) { return (await call(env, method, path, body)).json(); }

function installFetchMock(fcmStatus = 200, fcmBody = null) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    const rec = { url: href, method: init.method || "GET", headers: init.headers || {}, body: init.body ? String(init.body) : "" };
    calls.push(rec);
    if (href.includes("oauth2.googleapis.com/token")) {
      const params = new URLSearchParams(rec.body);
      assert.equal(params.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
      assert.ok(params.get("assertion"));
      return new Response(JSON.stringify({ access_token: "ya29.test-access-token", expires_in: 3600, token_type: "Bearer" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (href.includes("fcm.googleapis.com/v1/projects/")) {
      const payload = fcmBody || { name: "projects/meera-foodi-test/messages/1" };
      return new Response(JSON.stringify(payload), { status: fcmStatus, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("unexpected fetch " + href);
  };
  return { calls, restore() { globalThis.fetch = original; } };
}

test("push capabilities are honest and registration validates inputs", async () => {
  const plain = await makeEnv(false);
  assert.equal(fcmConfigured(plain), false);
  let cfg = await j(plain, "GET", "/v1/config");
  assert.equal(cfg.notifications.push, false);
  assert.equal(cfg.capabilities.push, false);

  const env = await makeEnv(true);
  assert.equal(fcmConfigured(env), true);
  cfg = await j(env, "GET", "/v1/config");
  assert.equal(cfg.notifications.push, true);
  assert.equal(cfg.capabilities.push, true);

  const key = "device_key_1234567890abcdef";
  const token = "fcm-test-token-1234567890abcdefghijklmnop";
  let r = await j(env, "POST", "/v1/notifications/register", { key: "too-short", token });
  assert.equal(r.error, "invalid_key");
  r = await j(env, "POST", "/v1/notifications/register", { key, token: "short" });
  assert.equal(r.error, "invalid_token");
  r = await j(env, "POST", "/v1/notifications/register", { key, token, platform: "customer" });
  assert.equal(r.ok, true);
  const stored = JSON.parse(await env.KV.get("fcm:" + key));
  assert.equal(stored.token, token);
  assert.equal(stored.platform, "customer");
  assert.equal(stored.token, token);
});

test("service-account JWT uses RS256 and the messaging scope", async () => {
  const sa = makeServiceAccount();
  const jwt = await signServiceAccountJwt(sa, 1700000000);
  const [head, claims] = jwt.split(".");
  const h = JSON.parse(Buffer.from(head, "base64url").toString());
  const c = JSON.parse(Buffer.from(claims, "base64url").toString());
  assert.equal(h.alg, "RS256");
  assert.equal(c.iss, sa.client_email);
  assert.equal(c.scope, "https://www.googleapis.com/auth/firebase.messaging");
  assert.equal(c.aud, sa.token_uri);
  assert.equal(c.iat, 1700000000);
  assert.equal(c.exp, 1700003600);
});

test("registered customer device receives FCM push on order create and cancel; invalid tokens are removed", async () => {
  const env = await makeEnv(true);
  const key = "device_key_1234567890abcdef";
  const token = "fcm-test-token-1234567890abcdefghijklmnop";
  let r = await j(env, "POST", "/v1/notifications/register", { key, token });
  assert.equal(r.ok, true);
  assert.equal(r.push, true);

  const mock = installFetchMock();
  try {
    const orderBody = {
      storeId: "M-ABC123",
      items: [{ productId: "P-DEADBEEF", qty: 1 }],
      delivery: { name: "Home", label: "House 5, Road 2, Gulshan", lat: 23.7925, lng: 90.4078 },
      customer: { name: "Rahim Uddin", phone: "01812345678" },
      notifyKey: key
    };
    r = await j(env, "POST", "/v1/orders", orderBody);
    assert.equal(r.ok, true, JSON.stringify(r));
    const orderId = r.order.id;
    // One OAuth token call + one FCM send for the created-order notification.
    let oauth = mock.calls.filter((c) => c.url.includes("oauth2.googleapis.com"));
    let sends = mock.calls.filter((c) => c.url.includes("fcm.googleapis.com"));
    assert.equal(oauth.length, 1);
    assert.equal(sends.length, 1);
    assert.equal(sends[0].headers.Authorization, "Bearer ya29.test-access-token");
    let msg = JSON.parse(sends[0].body).message;
    assert.equal(msg.token, token);
    assert.equal(msg.data.type, "inbox");
    assert.equal(msg.data.kind, "order");
    assert.equal(msg.data.ref, orderId);
    assert.match(msg.notification.title, /অর্ডার/);
    assert.equal(msg.android.notification.channel_id, "meera_updates");
    assert.equal(msg.android.priority, "high");

    // Second notification reuses the cached OAuth token (still one oauth call).
    r = await j(env, "POST", "/v1/orders/" + orderId + "/cancel", {});
    assert.equal(r.ok, true);
    oauth = mock.calls.filter((c) => c.url.includes("oauth2.googleapis.com"));
    sends = mock.calls.filter((c) => c.url.includes("fcm.googleapis.com"));
    assert.equal(oauth.length, 1);
    assert.equal(sends.length, 2);
    msg = JSON.parse(sends[1].body).message;
    assert.equal(msg.data.kind, "order");
    assert.match(msg.data.ref, new RegExp(orderId));
    assert.match(msg.notification.title, /বাতিল/);

    // Inbox entries are still written alongside push.
    const inbox = await j(env, "POST", "/v1/notifications/list", { key });
    assert.equal(inbox.notifications.length, 2);
  } finally {
    mock.restore();
  }

  // FCM says the token is gone: it is removed from KV and a new order makes no FCM call.
  const mock2 = installFetchMock(404, { error: { code: 404, message: "Requested entity was not found.", status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } });
  try {
    const orderBody = {
      storeId: "M-ABC123",
      items: [{ productId: "P-DEADBEEF", qty: 1 }],
      delivery: { name: "Home", label: "House 5, Road 2, Gulshan", lat: 23.7925, lng: 90.4078 },
      customer: { name: "Rahim Uddin", phone: "01812345678" },
      notifyKey: key
    };
    r = await j(env, "POST", "/v1/orders", orderBody);
    assert.equal(r.ok, true);
    assert.equal(await env.KV.get("fcm:" + key), null);
    const before = mock2.calls.filter((c) => c.url.includes("fcm.googleapis.com")).length;
    r = await j(env, "POST", "/v1/orders/" + r.order.id + "/cancel", {});
    assert.equal(r.ok, true);
    const after = mock2.calls.filter((c) => c.url.includes("fcm.googleapis.com")).length;
    assert.equal(after, before, "no FCM call after the token was removed");
  } finally {
    mock2.restore();
  }
});

test("new ride offers are pushed only to matching online riders with a token", async () => {
  const env = await makeEnv(true);
  const mkRider = async (id, vehicle, online) => {
    await env.KV.put("papp:" + id, JSON.stringify({
      id, type: "rider", status: "approved", submittedAt: 1, updatedAt: 2,
      data: { fullName: "Rider " + id, vehicleType: vehicle }
    }));
    await env.KV.put("rider:state:" + id, JSON.stringify({ online, at: Date.now() }));
    const res = await registerRiderPush(env, new Request("https://api.meerafoodi.xyz/v1/rider/push-token", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "fcm-rider-" + id + "-1234567890abcdefghijklmnop" })
    }), { id, data: { vehicleType: vehicle } });
    assert.equal((await res.json()).ok, true);
  };
  await mkRider("R-AAAAAA", "bike", true);
  await mkRider("R-BBBBBB", "car", true);
  await mkRider("R-CCCCCC", "bike", false);
  await env.KV.put("online:riders", JSON.stringify(["R-AAAAAA", "R-BBBBBB", "R-CCCCCC"]));
  await env.KV.put("rider:active:R-BBBBBB", "BK-1234567890");

  const mock = installFetchMock();
  try {
    const res = await notifyOnlineRiders(env, {
      kind: "ride", ref: "RD-ABCDEF1234", service: "bike",
      title: "New ride request", titleBn: "নতুন রাইড অনুরোধ",
      body: "Fare 120 BDT", bodyBn: "ভাড়া ১২০ টাকা"
    });
    assert.equal(res.sent, 1);
    const sends = mock.calls.filter((c) => c.url.includes("fcm.googleapis.com"));
    assert.equal(sends.length, 1);
    const msg = JSON.parse(sends[0].body).message;
    assert.equal(msg.token, "fcm-rider-R-AAAAAA-1234567890abcdefghijklmnop");
    assert.equal(msg.data.type, "offer");
    assert.equal(msg.data.kind, "ride");
    assert.equal(msg.data.ref, "RD-ABCDEF1234");
    assert.equal(msg.android.notification.channel_id, "meera_updates");
    assert.equal(msg.android.notification.color, "#1D4ED8");
  } finally {
    mock.restore();
  }
});

test("sendFcm is a quiet no-op without a service account", async () => {
  const env = await makeEnv(false);
  const res = await sendFcm(env, "fcm-test-token-1234567890abcdefghijklmnop", { title: "x", body: "y" });
  assert.equal(res.skipped, true);
});
