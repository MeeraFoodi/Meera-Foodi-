/* Meera Foodi — Firebase Cloud Messaging (FCM HTTP v1) push delivery.
 *
 * The service-account JSON lives only in the Worker secret
 * `FIREBASE_SERVICE_ACCOUNT` (never in git). When it is missing every function
 * here is a quiet no-op, and the in-app notification inbox keeps working.
 *
 * Device tokens are tied to the same random per-device notifyKey that orders,
 * bookings and support tickets already use (`fcm:<notifyKey>`), so no phone
 * number or account is needed for customer push. Riders register their phone's
 * FCM token with their authenticated rider session (`fcm:rider:<riderId>`),
 * and new offers are pushed to online riders who have a registered token.
 *
 *   POST /v1/notifications/register   {key, token, platform}  customer device token
 *   POST /v1/rider/push-token         {token}                 authenticated rider token
 */

const NOTIFY_KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;
const TOKEN_TTL_SEC = 180 * 86400;
const ONLINE_MS = 2 * 60 * 1000;
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

/* In-isolate OAuth token cache: { token, exp } keyed by service-account client_email. */
const tokenCache = new Map();

function jres(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function cleanStr(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function clientIp(req) {
  return (req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For") || "local").split(",")[0].trim();
}
async function readJsonLimited(req, maxLen) {
  let text;
  try { text = await req.text(); } catch (e) { return { error: "bad_request" }; }
  if (text.length > maxLen) return { error: "payload_too_large" };
  try {
    const data = JSON.parse(text || "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "bad_request" };
    return { data };
  } catch (e) { return { error: "bad_request" }; }
}
async function bumpDaily(env, key, limit) {
  const n = parseInt((await env.KV.get(key)) || "0", 10) + 1;
  await env.KV.put(key, String(n), { expirationTtl: 86400 });
  return n > limit;
}
async function kvGetJson(env, key) {
  const raw = await env.KV.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
async function kvPutJson(env, key, value, opts) { await env.KV.put(key, JSON.stringify(value), opts); }

/** Parses the service-account secret; returns null when absent or malformed. */
export function serviceAccount(env) {
  const raw = env && env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!sa || typeof sa !== "object") return null;
    if (!sa.client_email || !sa.private_key || !sa.project_id) return null;
    return sa;
  } catch (e) {
    return null;
  }
}

export function fcmConfigured(env) {
  return !!serviceAccount(env);
}

function b64url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToBytes(pem) {
  const body = String(pem || "")
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Signs the OAuth2 JWT assertion with the service account's RSA key. */
export async function signServiceAccountJwt(sa, nowSec) {
  const now = nowSec || Math.floor(Date.now() / 1000);
  const enc = new TextEncoder();
  const header = b64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(enc.encode(JSON.stringify({
    iss: sa.client_email,
    scope: FCM_SCOPE,
    aud: sa.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  })));
  const input = header + "." + claims;
  const key = await crypto.subtle.importKey(
    "pkcs8", pemToBytes(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(input));
  return input + "." + b64url(new Uint8Array(sig));
}

async function accessToken(env, sa, force) {
  const cacheKey = sa.client_email + ":" + sa.project_id;
  const hit = tokenCache.get(cacheKey);
  if (!force && hit && hit.exp > Date.now() + 60000) return hit.token;
  const assertion = await signServiceAccountJwt(sa);
  const res = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  if (!res.ok || !data || !data.access_token) {
    const err = new Error("fcm_oauth_failed_" + res.status);
    err.code = "fcm_oauth_failed";
    throw err;
  }
  const ttl = Math.max(300, Number(data.expires_in) || 3600);
  tokenCache.set(cacheKey, { token: data.access_token, exp: Date.now() + ttl * 1000 });
  return data.access_token;
}

/**
 * Sends one FCM notification to a device token. Never throws: returns
 * `{ ok, skipped?, status?, code? }`; `code === "unregistered"` tells callers
 * to forget the stored token.
 */
export async function sendFcm(env, token, input) {
  const sa = serviceAccount(env);
  if (!sa) return { ok: false, skipped: true };
  if (!token) return { ok: false, skipped: true };
  const title = cleanStr(input && input.title, 120) || "Meera Foodi";
  const body = cleanStr(input && input.body, 400);
  const data = {};
  const rawData = (input && input.data) || {};
  for (const k of Object.keys(rawData)) {
    const v = rawData[k];
    if (v === undefined || v === null) continue;
    data[cleanStr(k, 40)] = cleanStr(v, 200);
  }
  const message = {
    token,
    notification: { title, body },
    data,
    android: {
      priority: "high",
      notification: {
        channel_id: "meera_updates",
        sound: "default",
        notification_priority: "PRIORITY_HIGH",
        visibility: "PUBLIC",
        color: cleanStr((input && input.color) || "#C8440B", 9)
      }
    }
  };
  const doSend = async (access) => fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
    method: "POST",
    headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
    body: JSON.stringify({ message })
  });
  try {
    let access = await accessToken(env, sa, false);
    let res = await doSend(access);
    if (res.status === 401) {
      access = await accessToken(env, sa, true);
      res = await doSend(access);
    }
    let payload = null;
    try { payload = await res.json(); } catch (e) {}
    if (res.ok) return { ok: true, status: res.status };
    let code = "";
    const details = payload && payload.error && Array.isArray(payload.error.details) ? payload.error.details : [];
    for (const d of details) if (d && d.errorCode) { code = String(d.errorCode); break; }
    const msg = String((payload && payload.error && payload.error.message) || "");
    if (res.status === 404 || code === "UNREGISTERED" || (code === "INVALID_ARGUMENT" && /registration token/i.test(msg))) {
      return { ok: false, status: res.status, code: "unregistered" };
    }
    return { ok: false, status: res.status, code: code || "fcm_failed" };
  } catch (e) {
    return { ok: false, status: 0, code: (e && e.code) || "fcm_error" };
  }
}

/* --------------------------- token registry ------------------------------ */
function validToken(v) {
  const s = String(v == null ? "" : v).trim();
  if (s.length < 20 || s.length > 4096) return "";
  if (/\s/.test(s)) return "";
  return s;
}

/** Customer app: register the phone's FCM token under its random notifyKey. */
export async function registerCustomerPush(env, req) {
  const ip = clientIp(req);
  const day = new Date().toISOString().slice(0, 10);
  if (await bumpDaily(env, "cnt:ip:" + ip + ":" + day + ":pushreg", 60)) {
    return jres({ ok: false, error: "rate_limited" }, 429);
  }
  const parsed = await readJsonLimited(req, 6 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const key = String(parsed.data.key == null ? "" : parsed.data.key).trim();
  if (!NOTIFY_KEY_RE.test(key)) return jres({ ok: false, error: "invalid_key", field: "key" }, 400);
  const token = validToken(parsed.data.token);
  if (!token) return jres({ ok: false, error: "invalid_token", field: "token" }, 400);
  const platform = cleanStr(parsed.data.platform, 16) === "rider" ? "rider" : "customer";
  await kvPutJson(env, "fcm:" + key, { token, platform, at: Date.now() }, { expirationTtl: TOKEN_TTL_SEC });
  return jres({ ok: true, registered: true, push: fcmConfigured(env) });
}

/** Rider app: register the phone's FCM token for the authenticated rider. */
export async function registerRiderPush(env, req, app) {
  const parsed = await readJsonLimited(req, 4 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const token = validToken(parsed.data.token);
  if (!token) return jres({ ok: false, error: "invalid_token", field: "token" }, 400);
  await kvPutJson(env, "fcm:rider:" + app.id, { token, platform: "rider", at: Date.now() }, { expirationTtl: TOKEN_TTL_SEC });
  return jres({ ok: true, registered: true, push: fcmConfigured(env) });
}

async function storedToken(env, storageKey) {
  const rec = await kvGetJson(env, storageKey);
  return rec && typeof rec.token === "string" && rec.token ? rec : null;
}

/** Sends a push for an inbox record created by pushNotification(). */
export async function sendPushForKey(env, notifyKey, rec) {
  if (!fcmConfigured(env)) return { ok: false, skipped: true };
  if (!NOTIFY_KEY_RE.test(String(notifyKey || ""))) return { ok: false, skipped: true };
  const stored = await storedToken(env, "fcm:" + notifyKey);
  if (!stored) return { ok: false, skipped: true };
  const res = await sendFcm(env, stored.token, {
    title: rec.titleBn || rec.title,
    body: rec.bodyBn || rec.body,
    data: { type: "inbox", kind: rec.kind, ref: rec.ref },
    color: "#C8440B"
  });
  if (res.code === "unregistered") {
    try { await env.KV.delete("fcm:" + notifyKey); } catch (e) {}
  }
  return res;
}

/** Sends one offer push to a rider by rider id (approved application id). */
export async function sendRiderPush(env, riderId, input) {
  if (!fcmConfigured(env)) return { ok: false, skipped: true };
  const stored = await storedToken(env, "fcm:rider:" + riderId);
  if (!stored) return { ok: false, skipped: true };
  const res = await sendFcm(env, stored.token, {
    title: (input && (input.titleBn || input.title)) || "Meera Foodi Rider",
    body: (input && (input.bodyBn || input.body)) || "",
    data: {
      type: "offer",
      kind: (input && input.kind) || "ride",
      ref: (input && input.ref) || "",
      service: (input && input.service) || ""
    },
    color: "#1D4ED8"
  });
  if (res.code === "unregistered") {
    try { await env.KV.delete("fcm:rider:" + riderId); } catch (e) {}
  }
  return res;
}

/**
 * Pushes a new ride/parcel/order offer to online, idle riders who registered a
 * push token. Rides are filtered by vehicle type. Never throws; reads only the
 * online index (no KV.list).
 */
export async function notifyOnlineRiders(env, input) {
  const result = { sent: 0, failed: 0 };
  if (!fcmConfigured(env)) return result;
  let ids;
  try { ids = await kvGetJson(env, "online:riders"); } catch (e) { return result; }
  if (!Array.isArray(ids)) return result;
  const now = Date.now();
  for (const rid of ids.slice(0, 25)) {
    if (typeof rid !== "string" || !rid) continue;
    const stored = await storedToken(env, "fcm:rider:" + rid).catch(() => null);
    if (!stored) continue;
    const st = await kvGetJson(env, "rider:state:" + rid).catch(() => null);
    if (!st || !st.online || now - (st.at || 0) >= ONLINE_MS) continue;
    if (await env.KV.get("rider:active:" + rid).catch(() => null)) continue;
    if (input && input.kind === "ride") {
      const app = await kvGetJson(env, "papp:" + rid).catch(() => null);
      if (!app || app.status !== "approved" || app.type !== "rider") continue;
      const vehicle = String((app.data && app.data.vehicleType) || "").toLowerCase();
      if (vehicle !== input.service) continue;
    }
    const r = await sendRiderPush(env, rid, input);
    if (r.ok) result.sent += 1;
    else if (!r.skipped) result.failed += 1;
  }
  return result;
}
