/* Meera Foodi auth gateway (Cloudflare Worker).
 *
 * Real, production-shaped integrations used by the mobile app and website:
 *  - SMS OTP via SMSGate (https://docs.sms-gate.app)          POST /v1/otp/send, /v1/otp/verify
 *  - Email verification via Resend (https://resend.com)       POST /v1/email/send, /v1/email/verify
 *  - Google Sign-In (OAuth 2.0 authorization code)            GET  /v1/auth/google/start, /callback
 *                                                             POST /v1/auth/google/exchange
 *
 * Every provider is optional: capabilities are reported honestly by /v1/health and /v1/config.
 * No secrets live in the app; they are Worker bindings set with scripts/deploy-worker.mjs.
 * Data (OTP challenges, OAuth state, Google tickets) lives in the KV namespace bound as `KV`.
 */

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const DEFAULTS = {
  SMSGATE_BASE_URL: "https://api.sms-gate.app/3rdparty/v1",
  EMAIL_FROM: "Meera Foodi <no-reply@meerafoodi.xyz>",
  APP_SCHEME: "meerafoodi",
  ALLOWED_ORIGINS: "https://appassets.androidplatform.net,https://meerafoodi.xyz,https://www.meerafoodi.xyz,http://127.0.0.1:4175,http://localhost:4175",
  OTP_TTL: "300",
  EMAIL_TTL: "600",
  OTP_RESEND_SEC: "60",
  MAX_VERIFY_TRIES: "5"
};

function cfg(env, key) { return (env && env[key] !== undefined && env[key] !== "") ? env[key] : DEFAULTS[key]; }
function flag(env, key) { return !!(env && env[key]); }

export function capabilities(env) {
  return {
    sms: !!(env.SMSGATE_USERNAME && env.SMSGATE_PASSWORD),
    email: !!env.RESEND_API_KEY,
    google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
  };
}

/* ------------------------------- helpers -------------------------------- */
const enc = new TextEncoder();

function b64url(bytes) {
  let s = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(str) {
  str = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function hex(bytes) {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < a.length; i++) s += a[i].toString(16).padStart(2, "0");
  return s;
}
async function sha256hex(text) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(String(text))));
}
function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function randomHex(nBytes) {
  const b = new Uint8Array(nBytes);
  crypto.getRandomValues(b);
  return hex(b);
}
function randomDigits(n) {
  const b = new Uint32Array(1);
  let out = "";
  while (out.length < n) {
    crypto.getRandomValues(b);
    out += String(1000000000 + (b[0] % 900000000));
  }
  return out.slice(0, n);
}
function json(data, status = 200, extra) {
  return new Response(JSON.stringify(data), { status, headers: Object.assign({}, JSON_HEADERS, extra || {}) });
}
function html(body, status = 200) {
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
function escHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
async function readJson(req) {
  try {
    const text = await req.text();
    if (text.length > 8192) return null;
    const data = JSON.parse(text || "{}");
    return data && typeof data === "object" ? data : null;
  } catch (e) { return null; }
}

/* --------------------------- token signing ----------------------------- */
async function hmacKey(env) {
  const secret = (env.TOKEN_SECRET && env.TOKEN_SECRET.length >= 16) ? env.TOKEN_SECRET : "meera-dev-only-token-secret";
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
export async function signToken(env, payload) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(body));
  return body + "." + b64url(new Uint8Array(sig));
}
export async function verifyToken(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const expect = b64url(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(parts[0]))));
  if (!safeEqual(expect, parts[1])) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) { return null; }
}

/* ------------------------------ validation ----------------------------- */
export function normalizeBdPhone(input) {
  let d = String(input || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+880")) d = d.slice(4);
  else if (d.startsWith("880")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  if (!/^1[3-9]\d{8}$/.test(d)) return null;
  return "+880" + d;
}
export function validEmail(email) {
  email = String(email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) return null;
  return email;
}

/* ----------------------------- rate limits ----------------------------- */
async function rateLimited(env, key, ttl) {
  const existing = await env.KV.get(key);
  if (existing) return true;
  await env.KV.put(key, "1", { expirationTtl: ttl });
  return false;
}
async function bumpDaily(env, key, limit) {
  const n = parseInt((await env.KV.get(key)) || "0", 10) + 1;
  await env.KV.put(key, String(n), { expirationTtl: 86400 });
  return n > limit;
}

/* ------------------------------- CORS ---------------------------------- */
function corsOrigin(req, env) {
  const origin = req.headers.get("Origin") || "";
  const allowed = cfg(env, "ALLOWED_ORIGINS").split(",").map(s => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) return origin;
  return "";
}
function withCors(res, req, env) {
  const origin = corsOrigin(req, env);
  const h = new Headers(res.headers);
  if (origin) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Vary", "Origin");
  }
  h.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  h.set("Access-Control-Allow-Headers", "Content-Type");
  h.set("Access-Control-Max-Age", "86400");
  return new Response(res.body, { status: res.status, headers: h });
}

/* ------------------------------ SMSGate -------------------------------- */
async function sendSms(env, fetchImpl, phoneE164, text) {
  const base = cfg(env, "SMSGATE_BASE_URL").replace(/\/$/, "");
  const auth = "Basic " + btoa((env.SMSGATE_USERNAME || "") + ":" + (env.SMSGATE_PASSWORD || ""));
  const body = {
    textMessage: { text },
    phoneNumbers: [phoneE164],
    ttl: parseInt(cfg(env, "OTP_TTL"), 10),
    priority: 100
  };
  if (env.SMSGATE_DEVICE_ID) body.deviceId = env.SMSGATE_DEVICE_ID;
  if (env.SMSGATE_SIM_NUMBER) body.simNumber = parseInt(env.SMSGATE_SIM_NUMBER, 10);
  const res = await fetchImpl(base + "/messages", {
    method: "POST",
    headers: { "Authorization": auth, "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify(body)
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  return { ok: res.ok, status: res.status, id: data && data.id ? String(data.id) : null };
}

/* ------------------------------- Resend -------------------------------- */
function emailHtml(code, kind, ttlMin) {
  const title = kind === "reset" ? "পাসওয়ার্ড রিসেট কোড" : "ইমেইল যাচাইকরণ কোড";
  const en = kind === "reset" ? "Password reset code" : "Email verification code";
  return '<!doctype html><html><body style="margin:0;padding:0;background:#FFF9F4;font-family:Arial,Helvetica,sans-serif;color:#15241E">' +
    '<div style="max-width:520px;margin:0 auto;padding:28px 20px">' +
      '<div style="background:#083D2E;border-radius:20px 20px 0 0;padding:22px 24px;color:#fff;font-size:20px;font-weight:800">Meera Foodi</div>' +
      '<div style="background:#fff;border-radius:0 0 20px 20px;padding:26px 24px;border:1px solid #F1E5DA;border-top:0">' +
        '<h1 style="margin:0 0 6px;font-size:20px">' + title + '</h1>' +
        '<p style="margin:0 0 18px;color:#4E5D56;font-size:14px">' + en + '</p>' +
        '<div style="background:#FFF4EC;border:2px dashed #D62839;border-radius:16px;padding:18px;text-align:center;font-size:34px;font-weight:800;letter-spacing:10px;color:#083D2E">' + code + '</div>' +
        '<p style="margin:18px 0 0;color:#4E5D56;font-size:13px;line-height:1.6">এই কোডটি ' + ttlMin + ' মিনিটের মধ্যে ব্যবহার করুন। কারো সাথে শেয়ার করবেন না।<br>This code expires in ' + ttlMin + ' minutes. Never share it with anyone.</p>' +
        '<p style="margin:16px 0 0;color:#8A9690;font-size:12px">আপনি এই অনুরোধ করেননি? ইমেইলটি উপেক্ষা করুন।<br>Didn\'t request this? You can safely ignore this email.</p>' +
      '</div>' +
      '<p style="text-align:center;color:#8A9690;font-size:12px;margin-top:16px">Meera Foodi · meerafoodi.xyz</p>' +
    '</div></body></html>';
}
function emailText(code, kind, ttlMin) {
  const bn = kind === "reset" ? "পাসওয়ার্ড রিসেট কোড" : "ইমেইল যাচাইকরণ কোড";
  return "Meera Foodi " + bn + ": " + code + "\n" + ttlMin + " মিনিটের মধ্যে ব্যবহার করুন। কারো সাথে শেয়ার করবেন না।";
}
async function sendEmail(env, fetchImpl, to, code, kind) {
  const ttl = parseInt(cfg(env, "EMAIL_TTL"), 10);
  const ttlMin = Math.max(1, Math.round(ttl / 60));
  const subject = (kind === "reset" ? "Meera Foodi — পাসওয়ার্ড রিসেট কোড" : "Meera Foodi — ইমেইল যাচাইকরণ কোড") + " (" + code + ")";
  const payload = {
    from: cfg(env, "EMAIL_FROM"),
    to: [to],
    subject,
    html: emailHtml(code, kind, ttlMin),
    text: emailText(code, kind, ttlMin)
  };
  if (env.EMAIL_REPLY_TO) payload.reply_to = env.EMAIL_REPLY_TO;
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  return { ok: res.ok, status: res.status, id: data && data.id ? String(data.id) : null };
}

/* --------------------------- challenge helper -------------------------- */
async function sendChallenge(env, fetchImpl, kind, target, purpose) {
  const isSms = kind === "sms";
  const caps = capabilities(env);
  if (isSms && !caps.sms) return json({ ok: false, error: "sms_not_configured" }, 503);
  if (!isSms && !caps.email) return json({ ok: false, error: "email_not_configured" }, 503);
  if (!["verify", "reset", "login"].includes(purpose || "verify")) purpose = "verify";
  const resendSec = parseInt(cfg(env, "OTP_RESEND_SEC"), 10);
  if (await rateLimited(env, "rl:" + kind + ":" + target, resendSec)) {
    return json({ ok: false, error: "too_soon", retryAfter: resendSec }, 429, { "Retry-After": String(resendSec) });
  }
  const day = new Date().toISOString().slice(0, 10);
  if (await bumpDaily(env, "cnt:" + kind + ":" + target + ":" + day, 10)) {
    return json({ ok: false, error: "daily_limit" }, 429);
  }
  const ttl = parseInt(cfg(env, isSms ? "OTP_TTL" : "EMAIL_TTL"), 10);
  const code = randomDigits(6);
  const rec = {
    kind, target, purpose, hash: await sha256hex(code + ":" + (env.TOKEN_SECRET || "dev") + ":" + target),
    tries: 0, exp: Date.now() + ttl * 1000, createdAt: Date.now()
  };
  let sent;
  if (isSms) {
    const text = "Meera Foodi: আপনার যাচাইকরণ কোড " + code + "। " + Math.max(1, Math.round(ttl / 60)) + " মিনিটে ব্যবহার করুন। কারো সাথে শেয়ার করবেন না।";
    sent = await sendSms(env, fetchImpl, target, text);
  } else {
    sent = await sendEmail(env, fetchImpl, target, code, purpose);
  }
  if (!sent.ok) {
    return json({ ok: false, error: isSms ? "sms_send_failed" : "email_send_failed", providerStatus: sent.status }, 502);
  }
  await env.KV.put("ch:" + rec.kind + ":" + target, JSON.stringify(rec), { expirationTtl: ttl + 30 });
  return json({ ok: true, channel: isSms ? "sms" : "email", expiresIn: ttl, resendIn: resendSec });
}

async function verifyChallenge(env, kind, target, code) {
  const key = "ch:" + kind + ":" + target;
  const raw = await env.KV.get(key);
  if (!raw) return json({ ok: false, error: "code_expired" }, 400);
  let rec;
  try { rec = JSON.parse(raw); } catch (e) { return json({ ok: false, error: "code_expired" }, 400); }
  if (!rec || rec.exp < Date.now()) { await env.KV.delete(key); return json({ ok: false, error: "code_expired" }, 400); }
  const maxTries = parseInt(cfg(env, "MAX_VERIFY_TRIES"), 10);
  if (rec.tries >= maxTries) { await env.KV.delete(key); return json({ ok: false, error: "too_many_attempts" }, 429); }
  const hash = await sha256hex(String(code || "").trim() + ":" + (env.TOKEN_SECRET || "dev") + ":" + target);
  if (!safeEqual(hash, rec.hash)) {
    rec.tries += 1;
    const left = Math.max(0, Math.round((rec.exp - Date.now()) / 1000));
    if (rec.tries >= maxTries) { await env.KV.delete(key); return json({ ok: false, error: "too_many_attempts" }, 429); }
    await env.KV.put(key, JSON.stringify(rec), { expirationTtl: Math.max(30, left + 30) });
    return json({ ok: false, error: "code_invalid", attemptsLeft: maxTries - rec.tries }, 400);
  }
  await env.KV.delete(key);
  const token = await signToken(env, { kind, target, purpose: rec.purpose, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 30 * 86400 });
  const out = { ok: true, verified: true, token };
  if (kind === "sms") out.phone = target; else out.email = target;
  return json(out);
}

/* ---------------------------- Google OAuth ----------------------------- */
function googleStartUrl(env, origin, state) {
  const redirectUri = env.GOOGLE_REDIRECT_URI || (origin + "/v1/auth/google/callback");
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", state);
  u.searchParams.set("prompt", "select_account");
  u.searchParams.set("access_type", "online");
  return u.toString();
}

function errorPage(title, message) {
  return '<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escHtml(title) + '</title><style>body{margin:0;background:#FFF9F4;font-family:system-ui,sans-serif;color:#15241E;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}main{max-width:420px;background:#fff;border:1px solid #F1E5DA;border-radius:20px;padding:28px;text-align:center}h1{font-size:20px;margin:0 0 10px}p{color:#4E5D56;line-height:1.6;margin:0 0 18px}a{display:inline-block;background:#D62839;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700}</style></head>' +
    '<body><main><h1>' + escHtml(title) + '</h1><p>' + escHtml(message) + '</p><a href="meerafoodi://oauth?error=access_denied">Meera Foodi-তে ফিরুন</a></main></body></html>';
}

async function handleGoogleCallback(ctx) {
  const { env, fetchImpl, url, req } = ctx;
  const origin = new URL(req.url).origin;
  if (!capabilities(env).google) return html(errorPage("Google সাইন-ইন চালু নেই", "GOOGLE_CLIENT_ID ও GOOGLE_CLIENT_SECRET সেট করা হয়নি।"), 503);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const oauthErr = url.searchParams.get("error") || "";
  const stateRecRaw = state ? await env.KV.get("goauth:" + state) : null;
  if (!stateRecRaw) return html(errorPage("লিংকটির মেয়াদ শেষ", "আবার Google দিয়ে সাইন-ইন করার চেষ্টা করুন।"), 400);
  const stateRec = JSON.parse(stateRecRaw);
  await env.KV.delete("goauth:" + state);
  if (oauthErr || !code) return html(errorPage("সাইন-ইন বাতিল হয়েছে", "Google অনুমতি দেওয়া হয়নি। আবার চেষ্টা করুন।"), 400);
  const redirectUri = env.GOOGLE_REDIRECT_URI || (origin + "/v1/auth/google/callback");
  const form = new URLSearchParams({
    code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri, grant_type: "authorization_code"
  });
  const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString()
  });
  let tokenData = null;
  try { tokenData = await tokenRes.json(); } catch (e) {}
  if (!tokenRes.ok || !tokenData || !tokenData.id_token) {
    return html(errorPage("Google যাচাই ব্যর্থ", "Google-এর সাথে কথা বলে লগইন সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।"), 502);
  }
  const infoRes = await fetchImpl("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(tokenData.id_token));
  let info = null;
  try { info = await infoRes.json(); } catch (e) {}
  if (!infoRes.ok || !info || info.aud !== env.GOOGLE_CLIENT_ID || !info.sub) {
    return html(errorPage("Google যাচাই ব্যর্থ", "টোকেনটি যাচাই করা যায়নি।"), 401);
  }
  const issOk = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
  if (!issOk) return html(errorPage("Google যাচাই ব্যর্থ", "ভুল ইস্যুয়ার।"), 401);
  if (String(info.email_verified) !== "true") {
    return html(errorPage("ইমেইল যাচাই হয়নি", "আপনার Google অ্যাকাউন্টের ইমেইল যাচাই করা নেই।"), 403);
  }
  const ticket = randomHex(24);
  const profile = {
    sub: String(info.sub), email: String(info.email || "").toLowerCase(), name: String(info.name || ""),
    picture: String(info.picture || ""), emailVerified: true
  };
  await env.KV.put("gticket:" + ticket, JSON.stringify(profile), { expirationTtl: 300 });
  await env.KV.put("guser:" + profile.sub, JSON.stringify({ profile, updatedAt: Date.now() }), { expirationTtl: 60 * 60 * 24 * 365 * 2 });
  const scheme = cfg(env, "APP_SCHEME");
  return new Response(null, { status: 302, headers: { "Location": scheme + "://oauth?ticket=" + ticket + "&state=" + encodeURIComponent(state), "Cache-Control": "no-store" } });
}

/* --------------------------------- app --------------------------------- */
export async function handleRequest(req, env, fetchImpl = fetch) {
  if (!env || !env.KV) return json({ ok: false, error: "server_not_configured" }, 503);
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method.toUpperCase();

  if (method === "OPTIONS") return withCors(new Response(null, { status: 204 }), req, env);
  const res = await route(req, env, fetchImpl, url, p, method);
  return withCors(res, req, env);
}

async function route(req, env, fetchImpl, url, p, method) {
  if (method === "GET" && (p === "/" || p === "/v1" || p === "/v1/health")) {
    return json({ ok: true, service: "meera-foodi-api", version: "1.0.0", time: new Date().toISOString(), capabilities: capabilities(env) });
  }
  if (method === "GET" && p === "/v1/config") {
    const caps = capabilities(env);
    return json({
      ok: true, apiVersion: "1", capabilities: caps,
      google: { enabled: caps.google, startUrl: caps.google ? "/v1/auth/google/start" : null },
      sms: { enabled: caps.sms }, email: { enabled: caps.email, from: caps.email ? cfg(env, "EMAIL_FROM") : null }
    });
  }

  /* ---- SMS OTP (SMSGate) ---- */
  if (method === "POST" && p === "/v1/otp/send") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const phone = normalizeBdPhone(body.phone || body.phoneNumber);
    if (!phone) return json({ ok: false, error: "invalid_phone" }, 400);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10), 60)) {
      return json({ ok: false, error: "rate_limited" }, 429);
    }
    return sendChallenge(env, fetchImpl, "sms", phone, body.purpose);
  }
  if (method === "POST" && p === "/v1/otp/verify") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const phone = normalizeBdPhone(body.phone || body.phoneNumber);
    if (!phone) return json({ ok: false, error: "invalid_phone" }, 400);
    if (!/^\d{6}$/.test(String(body.code || "").trim())) return json({ ok: false, error: "code_invalid" }, 400);
    return verifyChallenge(env, "sms", phone, body.code);
  }

  /* ---- Email verification (Resend) ---- */
  if (method === "POST" && p === "/v1/email/send") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const email = validEmail(body.email);
    if (!email) return json({ ok: false, error: "invalid_email" }, 400);
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    if (await bumpDaily(env, "cnt:ip:" + ip + ":" + new Date().toISOString().slice(0, 10), 60)) {
      return json({ ok: false, error: "rate_limited" }, 429);
    }
    return sendChallenge(env, fetchImpl, "email", email, body.purpose);
  }
  if (method === "POST" && p === "/v1/email/verify") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const email = validEmail(body.email);
    if (!email) return json({ ok: false, error: "invalid_email" }, 400);
    if (!/^\d{6}$/.test(String(body.code || "").trim())) return json({ ok: false, error: "code_invalid" }, 400);
    return verifyChallenge(env, "email", email, body.code);
  }

  /* ---- Google Sign-In ---- */
  if (method === "GET" && p === "/v1/auth/google/start") {
    if (!capabilities(env).google) return json({ ok: false, error: "google_not_configured" }, 503);
    let state = url.searchParams.get("state") || "";
    if (!/^[a-f0-9]{16,64}$/i.test(state)) state = randomHex(16);
    await env.KV.put("goauth:" + state, JSON.stringify({ createdAt: Date.now(), origin: new URL(req.url).origin }), { expirationTtl: 600 });
    const target = googleStartUrl(env, new URL(req.url).origin, state);
    // Browser navigation gets a redirect; fetch callers asking for JSON get the URL.
    if (url.searchParams.get("format") === "json") return json({ ok: true, url: target, state });
    return new Response(null, { status: 302, headers: { "Location": target, "Cache-Control": "no-store" } });
  }
  if (method === "GET" && p === "/v1/auth/google/callback") return handleGoogleCallback({ env, fetchImpl, url, req });
  if (method === "POST" && p === "/v1/auth/google/exchange") {
    const body = await readJson(req); if (!body) return json({ ok: false, error: "bad_request" }, 400);
    const ticket = String(body.ticket || "");
    if (!/^[a-f0-9]{32,64}$/i.test(ticket)) return json({ ok: false, error: "invalid_ticket" }, 400);
    const raw = await env.KV.get("gticket:" + ticket);
    if (!raw) return json({ ok: false, error: "ticket_expired" }, 400);
    await env.KV.delete("gticket:" + ticket);
    let profile;
    try { profile = JSON.parse(raw); } catch (e) { return json({ ok: false, error: "ticket_expired" }, 400); }
    const token = await signToken(env, { kind: "google", sub: profile.sub, email: profile.email, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 30 * 86400 });
    return json({ ok: true, profile, token });
  }

  return json({ ok: false, error: "not_found" }, 404);
}

export default { fetch: (req, env) => handleRequest(req, env) };
