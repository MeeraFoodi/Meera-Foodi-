/* Meera Foodi — admin console security (server-side, runs inside the API Worker).
 *
 * Real two-factor admin authentication backed by Cloudflare KV:
 *  - Passkey (WebAuthn): platform authenticator, ES256/RS256, verified with Web Crypto (attestation "none").
 *  - Google Authenticator compatible TOTP: RFC 6238 HMAC-SHA1, 6 digits, 30 s, ±1 step, replay guard.
 *  - Trusted device: opaque token stored hashed in KV, valid for ADMIN_TRUST_TTL (72 h by default).
 *      Before 72 h the console can reopen with the trusted device token and no passkey prompt.
 *      At 72 h the trust record expires server-side and the console is locked out until passkey/TOTP is shown again.
 *  - Sessions: short-lived HMAC-signed tokens with a KV record so they can be revoked;
 *      trusted-device sessions are capped at the trusted-device expiry.
 *  - Server-side role check: every /v1/admin/ops/* route requires a valid admin session with an allowed role.
 *
 * The admin console is served from a private, unguessable subdomain (ADMIN_HOST); its origin is the only
 * origin allowed to call these routes (plus CORS). Bootstrap happens once with ADMIN_BOOTSTRAP_TOKEN.
 * No secrets are stored in the repository; they are Worker bindings from the gitignored .env.
 */

import { handlePartnerAdmin } from "./partners.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const ADMIN_DEFAULTS = {
  ADMIN_SESSION_TTL: "43200",      // 12 h max session
  ADMIN_TRUST_TTL: "259200",       // 72 h trusted device
  ADMIN_RP_NAME: "Meera Foodi Console",
  ADMIN_CHALLENGE_TTL: "300",
  ADMIN_ENROLL_TTL: "900",
  ADMIN_MAX_FAILS: "10",
  ADMIN_FAIL_WINDOW: "900"
};

function acfg(env, key) {
  return (env && env[key] !== undefined && env[key] !== "") ? env[key] : ADMIN_DEFAULTS[key];
}
function adminHost(env) {
  return String((env && env.ADMIN_HOST) || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}
export function adminOrigin(env) {
  const explicit = String((env && env.ADMIN_ORIGIN) || "").trim().replace(/\/$/, "");
  if (explicit) return explicit;
  const host = adminHost(env);
  return host ? "https://" + host : "";
}
export function isAdminOrigin(env, origin) {
  const o = adminOrigin(env);
  return !!o && origin === o;
}
export function adminConfigured(env) {
  return !!(adminHost(env) && env.ADMIN_BOOTSTRAP_TOKEN && env.TOKEN_SECRET && String(env.TOKEN_SECRET).length >= 16);
}

/* ------------------------------- helpers -------------------------------- */
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
function b64url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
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
function randomBytes(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}
function randomHex(n) { return hex(randomBytes(n)); }
function randomToken(nBytes = 32) { return b64url(randomBytes(nBytes)); }
function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}
async function sha256hex(text) {
  return hex(await sha256(enc.encode(String(text))));
}
async function readJson(req) {
  try {
    const text = await req.text();
    if (text.length > 16384) return null;
    const data = JSON.parse(text || "{}");
    return data && typeof data === "object" ? data : null;
  } catch (e) { return null; }
}
async function hmacKey(env) {
  return crypto.subtle.importKey("raw", enc.encode(String(env.TOKEN_SECRET)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
async function signToken(env, payload) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(body));
  return body + "." + b64url(new Uint8Array(sig));
}
async function verifyToken(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const expect = b64url(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(parts[0]))));
  if (!safeEqual(expect, parts[1])) return null;
  try {
    const payload = JSON.parse(dec.decode(fromB64url(parts[0])));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) { return null; }
}
function bearer(req) {
  const h = req.headers.get("Authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
function nowSec() { return Math.floor(Date.now() / 1000); }

/* ---------------------------- client-side limits ------------------------- */
async function failCount(env, ip) {
  const raw = await env.KV.get("adm:fail:" + ip);
  if (!raw) return 0;
  try { return parseInt(JSON.parse(raw).n || "0", 10) || 0; } catch (e) { return 0; }
}
async function bumpFail(env, ip) {
  const n = (await failCount(env, ip)) + 1;
  const ttl = parseInt(acfg(env, "ADMIN_FAIL_WINDOW"), 10) || 900;
  await env.KV.put("adm:fail:" + ip, JSON.stringify({ n }), { expirationTtl: ttl });
  return n;
}
function clientIp(req) {
  return String(req.headers.get("CF-Connecting-IP") || "local").slice(0, 64);
}

/* --------------------------------- CBOR ---------------------------------- */
function cborDecode(buf, off = 0) {
  off = off || 0;
  const ib = buf[off++];
  const major = ib >> 5;
  let ai = ib & 31;
  let val;
  if (ai < 24) val = ai;
  else if (ai === 24) { val = buf[off]; off += 1; }
  else if (ai === 25) { val = (buf[off] << 8) | buf[off + 1]; off += 2; }
  else if (ai === 26) { val = ((buf[off] * 0x1000000) + (buf[off + 1] << 16) + (buf[off + 2] << 8) + buf[off + 3]); off += 4; }
  else throw new Error("cbor_unsupported");
  switch (major) {
    case 0: return [val, off];
    case 1: return [-1 - val, off];
    case 2: return [buf.slice(off, off + val), off + val];
    case 3: return [dec.decode(buf.slice(off, off + val)), off + val];
    case 4: {
      const arr = [];
      for (let i = 0; i < val; i++) { const r = cborDecode(buf, off); arr.push(r[0]); off = r[1]; }
      return [arr, off];
    }
    case 5: {
      const map = {};
      for (let i = 0; i < val; i++) {
        const k = cborDecode(buf, off); off = k[1];
        const v = cborDecode(buf, off); off = v[1];
        map[String(k[0])] = v[0];
      }
      return [map, off];
    }
    case 7: {
      if (ai === 20) return [false, off];
      if (ai === 21) return [true, off];
      if (ai === 22) return [null, off];
      return [val, off];
    }
  }
  throw new Error("cbor_unsupported");
}

/* ------------------------------- WebAuthn -------------------------------- */
function parseAuthData(authData) {
  if (!authData || authData.length < 37) throw new Error("auth_data_short");
  const out = {
    rpIdHash: authData.slice(0, 32),
    flags: authData[32],
    signCount: ((authData[33] * 0x1000000) + (authData[34] << 16) + (authData[35] << 8) + authData[36]) >>> 0
  };
  out.up = !!(out.flags & 0x01);
  out.uv = !!(out.flags & 0x04);
  out.at = !!(out.flags & 0x40);
  if (out.at) {
    let off = 37 + 16; // skip aaguid
    if (authData.length < off + 2) throw new Error("auth_data_short");
    const len = (authData[off] << 8) | authData[off + 1];
    off += 2;
    out.credId = b64url(authData.slice(off, off + len));
    off += len;
    const r = cborDecode(authData, off);
    out.coseKey = r[0];
  }
  return out;
}
function coseToJwk(cose) {
  if (!cose || typeof cose !== "object") return null;
  const kty = cose[1], alg = cose[3];
  if (kty === 2 && alg === -7 && cose[-1] === 1) {
    return { alg: -7, jwk: { kty: "EC", crv: "P-256", x: b64url(cose[-2]), y: b64url(cose[-3]), ext: true } };
  }
  if (kty === 3 && alg === -257) {
    return { alg: -257, jwk: { kty: "RSA", n: b64url(cose[-1]), e: b64url(cose[-2]), alg: "RS256", ext: true } };
  }
  return null;
}
/** WebAuthn ECDSA signatures are ASN.1 DER; Web Crypto expects raw r||s (64 bytes for P-256). */
function derToRawEcdsa(sig) {
  if (!sig || sig[0] !== 0x30) throw new Error("bad_signature");
  let off = 2;
  if (sig[1] & 0x80) off = 2 + (sig[1] & 0x7f);
  if (sig[off] !== 0x02) throw new Error("bad_signature");
  const rlen = sig[off + 1];
  const r = sig.slice(off + 2, off + 2 + rlen);
  off = off + 2 + rlen;
  if (sig[off] !== 0x02) throw new Error("bad_signature");
  const slen = sig[off + 1];
  const s = sig.slice(off + 2, off + 2 + slen);
  const fit = (x) => {
    let a = x;
    while (a.length > 32 && a[0] === 0) a = a.slice(1);
    if (a.length > 32) throw new Error("bad_signature");
    const out = new Uint8Array(32);
    out.set(a, 32 - a.length);
    return out;
  };
  const out = new Uint8Array(64);
  out.set(fit(r), 0);
  out.set(fit(s), 32);
  return out;
}
async function verifyAssertion(env, passkey, cred, challenge, expectedType) {
  if (!cred || typeof cred !== "object") return "bad_credential";
  if (!cred.id || !cred.clientDataJSON || !cred.authenticatorData || !cred.signature) return "bad_credential";
  let clientData;
  try { clientData = JSON.parse(dec.decode(fromB64url(cred.clientDataJSON))); } catch (e) { return "bad_client_data"; }
  if (clientData.type !== expectedType) return "bad_type";
  if (!safeEqual(clientData.challenge, challenge)) return "bad_challenge";
  const origin = adminOrigin(env);
  if (!origin || clientData.origin !== origin) return "bad_origin";
  if (clientData.crossOrigin) return "bad_origin";
  let authData;
  try { authData = fromB64url(cred.authenticatorData); } catch (e) { return "bad_auth_data"; }
  let parsed;
  try { parsed = parseAuthData(authData); } catch (e) { return "bad_auth_data"; }
  const rpIdHash = await sha256(enc.encode(adminHost(env)));
  if (!safeEqual(b64url(parsed.rpIdHash), b64url(rpIdHash))) return "bad_rp";
  if (!parsed.up) return "user_not_present";
  if (!parsed.uv) return "user_not_verified";
  if (cred.id !== passkey.id) return "credential_mismatch";
  const clientHash = await sha256(fromB64url(cred.clientDataJSON));
  const signed = new Uint8Array(authData.length + clientHash.length);
  signed.set(authData, 0);
  signed.set(clientHash, authData.length);
  try {
    const alg = passkey.alg === -257 ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } : { name: "ECDSA", namedCurve: "P-256" };
    const k = await crypto.subtle.importKey("jwk", passkey.jwk, alg, false, ["verify"]);
    const sigRaw = fromB64url(cred.signature);
    const sig = passkey.alg === -257 ? sigRaw : derToRawEcdsa(sigRaw);
    const params = passkey.alg === -257 ? { name: "RSASSA-PKCS1-v1_5" } : { name: "ECDSA", hash: "SHA-256" };
    const ok = await crypto.subtle.verify(params, k, sig, signed);
    if (!ok) return "bad_signature";
  } catch (e) {
    return "verify_error";
  }
  return { ok: true, signCount: parsed.signCount };
}

/* --------------------------------- TOTP ---------------------------------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(bytes) {
  let bits = 0, value = 0, out = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(str) {
  const clean = String(str || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    value = (value << 5) | B32.indexOf(clean[i]);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}
async function totpAt(secret, step) {
  const key = base32Decode(secret);
  const msg = new Uint8Array(8);
  let t = step;
  for (let i = 7; i >= 0; i--) { msg[i] = t & 255; t = Math.floor(t / 256); }
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, msg));
  const off = mac[mac.length - 1] & 15;
  const bin = ((mac[off] & 127) * 0x1000000) + (mac[off + 1] << 16) + (mac[off + 2] << 8) + mac[off + 3];
  return String(bin % 1000000).padStart(6, "0");
}
/** Accepts the current step ±1; returns the matched step or null (no replay check). */
async function matchTotpStep(secret, code) {
  code = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return null;
  const step = Math.floor(Date.now() / 30000);
  for (const c of [step - 1, step, step + 1]) {
    if (safeEqual(await totpAt(secret, c), code)) return c;
  }
  return null;
}
/** Verifies a TOTP code and blocks reuse of the same or an older step. */
async function consumeTotp(env, secret, code) {
  const matched = await matchTotpStep(secret, code);
  if (matched == null) return null;
  const last = parseInt((await env.KV.get("adm:totp:last")) || "0", 10) || 0;
  if (matched <= last) return null;
  await env.KV.put("adm:totp:last", String(matched), { expirationTtl: 120 });
  return matched;
}
function otpauthUri(env, account, secret) {
  return "otpauth://totp/" + encodeURIComponent((acfg(env, "ADMIN_RP_NAME") || "Meera Foodi Console")) +
    "?secret=" + secret + "&issuer=" + encodeURIComponent("Meera Foodi") + "&algorithm=SHA1&digits=6&period=30";
}

/* ---------------------------- admin record / KV --------------------------- */
async function getAdmin(env) {
  const raw = await env.KV.get("adm:user");
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
async function putAdmin(env, admin) {
  admin.updatedAt = Date.now();
  await env.KV.put("adm:user", JSON.stringify(admin));
}

/* ------------------------------- enrollment ------------------------------ */
async function requireEnroll(env, req) {
  const payload = await verifyToken(env, bearer(req));
  if (!payload || payload.typ !== "admin_enroll") return { error: json({ ok: false, error: "enroll_expired" }, 401) };
  const rec = await env.KV.get("adm:enr:" + payload.jti);
  if (!rec) return { error: json({ ok: false, error: "enroll_expired" }, 401) };
  return { payload };
}
async function enrollStart(env, req) {
  if (!adminConfigured(env)) return json({ ok: false, error: "admin_not_configured" }, 503);
  const ip = clientIp(req);
  if (await failCount(env, ip) >= parseInt(acfg(env, "ADMIN_MAX_FAILS"), 10)) return json({ ok: false, error: "too_many_attempts" }, 429);
  if (await getAdmin(env)) return json({ ok: false, error: "already_enrolled" }, 409);
  const body = (await readJson(req)) || {};
  const given = String(body.bootstrapToken || "").trim();
  if (!safeEqual(given, String(env.ADMIN_BOOTSTRAP_TOKEN))) {
    await bumpFail(env, ip);
    return json({ ok: false, error: "invalid_bootstrap_token" }, 401);
  }
  const jti = randomHex(16);
  const ttl = parseInt(acfg(env, "ADMIN_ENROLL_TTL"), 10) || 900;
  await env.KV.put("adm:enr:" + jti, JSON.stringify({ step: "start", ip, at: Date.now() }), { expirationTtl: ttl });
  const token = await signToken(env, { typ: "admin_enroll", jti, iat: nowSec(), exp: nowSec() + ttl });
  return json({ ok: true, enrollToken: token, expiresIn: ttl, next: "passkey" });
}

async function enrollPasskeyOptions(env, req) {
  const e = await requireEnroll(env, req);
  if (e.error) return e.error;
  if (!adminConfigured(env)) return json({ ok: false, error: "admin_not_configured" }, 503);
  const challenge = randomToken(32);
  const cid = randomHex(12);
  await env.KV.put("adm:chal:" + cid, JSON.stringify({ kind: "reg", challenge, jti: e.payload.jti, exp: Date.now() + 300000 }), { expirationTtl: 300 });
  return json({
    ok: true, challengeId: cid,
    options: {
      challenge,
      rp: { name: acfg(env, "ADMIN_RP_NAME"), id: adminHost(env) },
      user: { id: b64url(enc.encode("meera-foodi-admin:" + e.payload.jti.slice(0, 8))), name: "admin", displayName: "Meera Foodi Admin" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      timeout: 60000,
      attestation: "none",
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" }
    }
  });
}

async function enrollPasskeyVerify(env, req) {
  const e = await requireEnroll(env, req);
  if (e.error) return e.error;
  const body = await readJson(req);
  if (!body) return json({ ok: false, error: "bad_request" }, 400);
  const chalRaw = await env.KV.get("adm:chal:" + String(body.challengeId || ""));
  if (!chalRaw) return json({ ok: false, error: "challenge_expired" }, 400);
  let chal;
  try { chal = JSON.parse(chalRaw); } catch (err) { return json({ ok: false, error: "challenge_expired" }, 400); }
  if (chal.kind !== "reg" || chal.jti !== e.payload.jti) return json({ ok: false, error: "challenge_invalid" }, 400);
  await env.KV.delete("adm:chal:" + String(body.challengeId || ""));
  const cred = body.credential;
  if (!cred || !cred.id || !cred.clientDataJSON || !cred.attestationObject) return json({ ok: false, error: "bad_credential" }, 400);
  let clientData;
  try { clientData = JSON.parse(dec.decode(fromB64url(cred.clientDataJSON))); } catch (err) { return json({ ok: false, error: "bad_client_data" }, 400); }
  if (clientData.type !== "webauthn.create") return json({ ok: false, error: "bad_type" }, 400);
  if (!safeEqual(clientData.challenge, chal.challenge)) return json({ ok: false, error: "bad_challenge" }, 400);
  if (clientData.origin !== adminOrigin(env) || clientData.crossOrigin) return json({ ok: false, error: "bad_origin" }, 400);
  let att;
  try { att = cborDecode(fromB64url(cred.attestationObject), 0)[0]; } catch (err) { return json({ ok: false, error: "bad_attestation" }, 400); }
  if (!att || typeof att !== "object" || !(att.authData instanceof Uint8Array)) return json({ ok: false, error: "bad_attestation" }, 400);
  if (att.fmt !== "none") return json({ ok: false, error: "attestation_unsupported" }, 400);
  let parsed;
  try { parsed = parseAuthData(att.authData); } catch (err) { return json({ ok: false, error: "bad_auth_data" }, 400); }
  const rpIdHash = await sha256(enc.encode(adminHost(env)));
  if (!safeEqual(b64url(parsed.rpIdHash), b64url(rpIdHash))) return json({ ok: false, error: "bad_rp" }, 400);
  if (!parsed.up || !parsed.uv || !parsed.at) return json({ ok: false, error: "user_verification_required" }, 400);
  if (parsed.credId !== cred.id) return json({ ok: false, error: "credential_mismatch" }, 400);
  const key = coseToJwk(parsed.coseKey);
  if (!key) return json({ ok: false, error: "unsupported_key" }, 400);
  const passkey = {
    id: cred.id, alg: key.alg, jwk: key.jwk, signCount: parsed.signCount || 0,
    transports: Array.isArray(cred.transports) ? cred.transports.slice(0, 4).map(String) : [],
    label: String(body.label || "Passkey").slice(0, 40), createdAt: Date.now()
  };
  await env.KV.put("adm:enrpass:" + e.payload.jti, JSON.stringify(passkey), { expirationTtl: parseInt(acfg(env, "ADMIN_ENROLL_TTL"), 10) || 900 });
  return json({ ok: true, next: "totp" });
}

async function enrollTotpStart(env, req) {
  const e = await requireEnroll(env, req);
  if (e.error) return e.error;
  const pass = await env.KV.get("adm:enrpass:" + e.payload.jti);
  if (!pass) return json({ ok: false, error: "passkey_required_first" }, 409);
  const secret = base32Encode(randomBytes(20));
  await env.KV.put("adm:enrtotp:" + e.payload.jti, JSON.stringify({ secret }), { expirationTtl: parseInt(acfg(env, "ADMIN_ENROLL_TTL"), 10) || 900 });
  return json({ ok: true, secret, otpauthUri: otpauthUri(env, "admin", secret), issuer: "Meera Foodi", account: "admin", digits: 6, period: 30 });
}

async function enrollFinish(env, req) {
  const e = await requireEnroll(env, req);
  if (e.error) return e.error;
  if (await getAdmin(env)) return json({ ok: false, error: "already_enrolled" }, 409);
  const body = (await readJson(req)) || {};
  const passRaw = await env.KV.get("adm:enrpass:" + e.payload.jti);
  const totpRaw = await env.KV.get("adm:enrtotp:" + e.payload.jti);
  if (!passRaw || !totpRaw) return json({ ok: false, error: "enroll_incomplete" }, 409);
  const passkey = JSON.parse(passRaw);
  const totp = JSON.parse(totpRaw);
  const step = await matchTotpStep(totp.secret, body.code);
  if (step == null) {
    const ttl = parseInt(acfg(env, "ADMIN_ENROLL_TTL"), 10) || 900;
    const wrong = parseInt((await env.KV.get("adm:enrwrong:" + e.payload.jti)) || "0", 10) + 1;
    await env.KV.put("adm:enrwrong:" + e.payload.jti, String(wrong), { expirationTtl: ttl });
    if (wrong >= 5) return json({ ok: false, error: "too_many_attempts" }, 429);
    return json({ ok: false, error: "totp_invalid" }, 400);
  }
  const admin = {
    id: "adm_" + randomHex(6), role: "super_admin", createdAt: Date.now(),
    passkeys: [passkey], totp: { secret: totp.secret, confirmedAt: Date.now() }, updatedAt: Date.now()
  };
  await env.KV.put("adm:totp:last", String(step), { expirationTtl: 120 });
  await putAdmin(env, admin);
  const ttl = parseInt(acfg(env, "ADMIN_ENROLL_TTL"), 10) || 900;
  for (const k of ["adm:enr:", "adm:enrpass:", "adm:enrtotp:", "adm:enrwrong:"]) await env.KV.delete(k + e.payload.jti);
  const trust = body.trustDevice ? await createTrust(env, admin, req) : null;
  const sess = await issueSession(env, admin, body.trustDevice ? "enroll+trust" : "enroll", trust ? { trustedUntil: Math.floor(trust.expiresAt / 1000) } : null);
  await audit(env, req, admin, "admin.enrolled", { passkey: true, totp: true });
  return json({ ok: true, token: sess.token, expiresAt: sess.expiresAt, role: admin.role, method: sess.method, trustedUntil: sess.trustedUntil ? sess.trustedUntil * 1000 : null, trust, admin: adminInfo(admin) });
}

function adminInfo(admin) {
  return {
    id: admin.id, role: admin.role, createdAt: admin.createdAt,
    methods: { passkey: !!(admin.passkeys && admin.passkeys.length), totp: !!(admin.totp && admin.totp.secret) },
    passkeyCount: admin.passkeys ? admin.passkeys.length : 0
  };
}

/* --------------------------- trusted device / session -------------------- */
async function createTrust(env, admin, req) {
  const token = randomToken(32);
  const h = await sha256hex("trust:" + token);
  const ttl = parseInt(acfg(env, "ADMIN_TRUST_TTL"), 10) || 259200;
  const now = Date.now();
  const rec = { adminId: admin.id, createdAt: now, expiresAt: now + ttl * 1000, ua: String(req.headers.get("User-Agent") || "").slice(0, 160) };
  await env.KV.put("adm:trust:" + h, JSON.stringify(rec), { expirationTtl: ttl });
  return { token, expiresAt: rec.expiresAt };
}
async function issueSession(env, admin, method, opts) {
  const jti = randomHex(16);
  const now = nowSec();
  const ttl = parseInt(acfg(env, "ADMIN_SESSION_TTL"), 10) || 43200;
  let exp = now + ttl;
  const trustedUntil = (opts && opts.trustedUntil) || 0;
  if (trustedUntil) exp = Math.min(exp, trustedUntil);
  if (exp <= now + 1) return null;
  const rec = { adminId: admin.id, role: admin.role, method, iat: now, exp, trustedUntil };
  await env.KV.put("adm:sess:" + jti, JSON.stringify(rec), { expirationTtl: Math.max(60, exp - now) });
  const token = await signToken(env, { typ: "admin_session", jti, sub: admin.id, role: admin.role, amr: [method], iat: now, exp, trustedUntil });
  return { token, expiresAt: exp * 1000, method, trustedUntil };
}
async function requireAdmin(env, req, roles) {
  const payload = await verifyToken(env, bearer(req));
  if (!payload || payload.typ !== "admin_session") return { error: json({ ok: false, error: "unauthorized" }, 401) };
  const sess = await env.KV.get("adm:sess:" + payload.jti);
  if (!sess) return { error: json({ ok: false, error: "session_expired" }, 401) };
  const admin = await getAdmin(env);
  if (!admin || admin.id !== payload.sub || admin.role !== payload.role) return { error: json({ ok: false, error: "unauthorized" }, 401) };
  const now = nowSec();
  if (payload.exp && payload.exp <= now) return { error: json({ ok: false, error: "session_expired" }, 401) };
  if (payload.trustedUntil && payload.trustedUntil <= now) {
    await env.KV.delete("adm:sess:" + payload.jti);
    return { error: json({ ok: false, error: "reverify_required" }, 401) };
  }
  if (roles && roles.length && !roles.includes(payload.role)) return { error: json({ ok: false, error: "forbidden" }, 403) };
  return { admin, payload };
}
async function sessionBody(env, admin, sess) {
  return {
    ok: true,
    admin: adminInfo(admin),
    session: {
      method: sess.method, createdAt: (sess.iat || 0) * 1000, expiresAt: (sess.exp || 0) * 1000,
      trustedUntil: sess.trustedUntil ? sess.trustedUntil * 1000 : null
    }
  };
}

/* --------------------------------- audit --------------------------------- */
async function audit(env, req, admin, action, detail) {
  try {
    const at = Date.now();
    const key = "adm:aud:" + String(at).padStart(14, "0") + "-" + randomHex(4);
    const rec = { at, action: String(action || "").slice(0, 80), detail: detail === undefined ? null : detail, adminId: admin ? admin.id : null, ip: clientIp(req) };
    await env.KV.put(key, JSON.stringify(rec), { expirationTtl: 2592000 });
  } catch (e) { /* audit must never break a request */ }
}

/* -------------------------------- login ---------------------------------- */
async function loginPasskeyOptions(env, req) {
  const admin = await getAdmin(env);
  if (!admin) return json({ ok: false, error: "not_enrolled" }, 409);
  if (!admin.passkeys || !admin.passkeys.length) return json({ ok: false, error: "passkey_not_enrolled" }, 409);
  const challenge = randomToken(32);
  const cid = randomHex(12);
  await env.KV.put("adm:chal:" + cid, JSON.stringify({ kind: "login", challenge, exp: Date.now() + 300000 }), { expirationTtl: 300 });
  return json({
    ok: true, challengeId: cid,
    options: {
      challenge,
      rpId: adminHost(env),
      allowCredentials: admin.passkeys.map(p => ({ type: "public-key", id: p.id, transports: p.transports || [] })),
      userVerification: "required",
      timeout: 60000
    }
  });
}
async function finishLogin(env, req, admin, method, body) {
  await env.KV.delete("adm:fail:" + clientIp(req));
  const now = Date.now();
  const trust = body && body.trustDevice ? await createTrust(env, admin, req) : null;
  const sess = await issueSession(env, admin, method, trust ? { trustedUntil: Math.floor(trust.expiresAt / 1000) } : null);
  if (!sess) return json({ ok: false, error: "session_failed" }, 500);
  await audit(env, req, admin, "admin.login", { method, trustedDevice: !!trust });
  return json({ ok: true, token: sess.token, expiresAt: sess.expiresAt, role: admin.role, method: sess.method, trustedUntil: sess.trustedUntil ? sess.trustedUntil * 1000 : null, trust, admin: adminInfo(admin) });
}
async function loginPasskeyVerify(env, req) {
  const ip = clientIp(req);
  if (await failCount(env, ip) >= parseInt(acfg(env, "ADMIN_MAX_FAILS"), 10)) return json({ ok: false, error: "too_many_attempts" }, 429);
  const admin = await getAdmin(env);
  if (!admin) return json({ ok: false, error: "not_enrolled" }, 409);
  const body = await readJson(req);
  if (!body) return json({ ok: false, error: "bad_request" }, 400);
  const chalRaw = await env.KV.get("adm:chal:" + String(body.challengeId || ""));
  if (!chalRaw) return json({ ok: false, error: "challenge_expired" }, 400);
  let chal;
  try { chal = JSON.parse(chalRaw); } catch (e) { return json({ ok: false, error: "challenge_expired" }, 400); }
  if (chal.kind !== "login") return json({ ok: false, error: "challenge_invalid" }, 400);
  await env.KV.delete("adm:chal:" + String(body.challengeId || ""));
  const cred = body.credential;
  if (!cred || !cred.id) { await bumpFail(env, ip); return json({ ok: false, error: "bad_credential" }, 400); }
  const passkey = (admin.passkeys || []).find(p => p.id === cred.id);
  if (!passkey) { await bumpFail(env, ip); return json({ ok: false, error: "unknown_passkey" }, 401); }
  const result = await verifyAssertion(env, passkey, cred, chal.challenge, "webauthn.get");
  if (!result || result.ok !== true) {
    await bumpFail(env, ip);
    await audit(env, req, admin, "admin.login.failed", { method: "passkey", reason: result || "verify_failed" });
    return json({ ok: false, error: result || "verify_failed" }, 401);
  }
  if (result.signCount && passkey.signCount && result.signCount <= passkey.signCount) {
    await bumpFail(env, ip);
    return json({ ok: false, error: "signature_counter_invalid" }, 401);
  }
  if (result.signCount > (passkey.signCount || 0)) { passkey.signCount = result.signCount; await putAdmin(env, admin); }
  return finishLogin(env, req, admin, "passkey", body);
}
async function loginTotp(env, req) {
  const ip = clientIp(req);
  if (await failCount(env, ip) >= parseInt(acfg(env, "ADMIN_MAX_FAILS"), 10)) return json({ ok: false, error: "too_many_attempts" }, 429);
  const admin = await getAdmin(env);
  if (!admin || !admin.totp || !admin.totp.secret) return json({ ok: false, error: "not_enrolled" }, 409);
  const body = await readJson(req);
  if (!body) return json({ ok: false, error: "bad_request" }, 400);
  const step = await consumeTotp(env, admin.totp.secret, body.code);
  if (step == null) {
    await bumpFail(env, ip);
    await audit(env, req, admin, "admin.login.failed", { method: "totp" });
    return json({ ok: false, error: "totp_invalid" }, 401);
  }
  return finishLogin(env, req, admin, "totp", body);
}
async function loginTrusted(env, req) {
  const body = (await readJson(req)) || {};
  const token = String(body.deviceToken || "");
  if (!token || token.length < 20) return json({ ok: false, error: "trust_expired" }, 401);
  const key = "adm:trust:" + (await sha256hex("trust:" + token));
  const raw = await env.KV.get(key);
  if (!raw) return json({ ok: false, error: "trust_expired" }, 401);
  let rec;
  try { rec = JSON.parse(raw); } catch (e) { return json({ ok: false, error: "trust_expired" }, 401); }
  const now = Date.now();
  if (!rec || !rec.expiresAt || rec.expiresAt <= now + 2000) {
    await env.KV.delete(key);
    return json({ ok: false, error: "trust_expired" }, 401);
  }
  const admin = await getAdmin(env);
  if (!admin || admin.id !== rec.adminId) { await env.KV.delete(key); return json({ ok: false, error: "trust_expired" }, 401); }
  const trustedUntil = Math.floor(rec.expiresAt / 1000);
  const sess = await issueSession(env, admin, "trusted_device", { trustedUntil });
  if (!sess) return json({ ok: false, error: "trust_expired" }, 401);
  await audit(env, req, admin, "admin.login", { method: "trusted_device" });
  return json({ ok: true, token: sess.token, expiresAt: sess.expiresAt, role: admin.role, method: sess.method, trustedUntil: sess.trustedUntil ? sess.trustedUntil * 1000 : null, trust: null, admin: adminInfo(admin) });
}

/* ------------------------------- dispatch -------------------------------- */
export async function handleAdminRoute(req, env, p, method) {
  if (!p.startsWith("/v1/admin/")) return null;
  if (adminConfigured(env)) {
    const origin = req.headers.get("Origin");
    if (origin && !isAdminOrigin(env, origin)) return json({ ok: false, error: "bad_origin" }, 403);
  }
  const ip = clientIp(req);

  if (method === "GET" && p === "/v1/admin/status") {
    const admin = await getAdmin(env);
    return json({
      ok: true, configured: adminConfigured(env), enrolled: !!admin,
      methods: admin ? { passkey: !!(admin.passkeys && admin.passkeys.length && admin.passkeys[0].jwk), totp: !!(admin.totp && admin.totp.secret) } : { passkey: false, totp: false },
      trustTtlSec: parseInt(acfg(env, "ADMIN_TRUST_TTL"), 10) || 259200,
      sessionTtlSec: parseInt(acfg(env, "ADMIN_SESSION_TTL"), 10) || 43200
    });
  }

  /* enrollment (first-run only, bootstrap token) */
  if (method === "POST" && p === "/v1/admin/enroll/start") return enrollStart(env, req);
  if (method === "POST" && p === "/v1/admin/enroll/passkey/options") return enrollPasskeyOptions(env, req);
  if (method === "POST" && p === "/v1/admin/enroll/passkey/verify") return enrollPasskeyVerify(env, req);
  if (method === "POST" && p === "/v1/admin/enroll/totp/start") return enrollTotpStart(env, req);
  if (method === "POST" && p === "/v1/admin/enroll/finish") return enrollFinish(env, req);

  /* login */
  if (method === "POST" && p === "/v1/admin/login/passkey/options") return loginPasskeyOptions(env, req);
  if (method === "POST" && p === "/v1/admin/login/passkey/verify") return loginPasskeyVerify(env, req);
  if (method === "POST" && p === "/v1/admin/login/totp") return loginTotp(env, req);
  if (method === "POST" && p === "/v1/admin/login/trusted") return loginTrusted(env, req);

  /* session */
  if (method === "GET" && p === "/v1/admin/session") {
    const auth = await requireAdmin(env, req, null);
    if (auth.error) return auth.error;
    const sess = await env.KV.get("adm:sess:" + auth.payload.jti);
    let parsed = null;
    try { parsed = sess ? JSON.parse(sess) : null; } catch (e) {}
    return json(await sessionBody(env, auth.admin, parsed || { method: auth.payload.amr && auth.payload.amr[0], iat: auth.payload.iat, exp: auth.payload.exp, trustedUntil: auth.payload.trustedUntil }));
  }
  if (method === "POST" && p === "/v1/admin/logout") {
    const auth = await requireAdmin(env, req, null);
    if (auth.error) return auth.error;
    await env.KV.delete("adm:sess:" + auth.payload.jti);
    const body = (await readJson(req)) || {};
    if (body.forgetDevice && body.deviceToken) {
      await env.KV.delete("adm:trust:" + (await sha256hex("trust:" + String(body.deviceToken))));
    }
    await audit(env, req, auth.admin, "admin.logout", { forgetDevice: !!body.forgetDevice });
    return json({ ok: true });
  }
  if (method === "POST" && p === "/v1/admin/device/forget") {
    const auth = await requireAdmin(env, req, null);
    if (auth.error) return auth.error;
    const body = (await readJson(req)) || {};
    if (body.deviceToken) await env.KV.delete("adm:trust:" + (await sha256hex("trust:" + String(body.deviceToken))));
    return json({ ok: true });
  }

  /* server-side role-protected operations: only super_admin sessions may write/read the audit log */
  if (method === "POST" && p === "/v1/admin/ops/audit") {
    const auth = await requireAdmin(env, req, ["super_admin"]);
    if (auth.error) return auth.error;
    const body = (await readJson(req)) || {};
    if (!body.action || typeof body.action !== "string") return json({ ok: false, error: "bad_request" }, 400);
    const at = Date.now();
    const key = "adm:aud:" + String(at).padStart(14, "0") + "-" + randomHex(4);
    const rec = { at, action: String(body.action).slice(0, 80), detail: body.detail === undefined ? null : JSON.parse(JSON.stringify(body.detail).slice(0, 4000)), adminId: auth.admin.id, role: auth.payload.role, ip };
    await env.KV.put(key, JSON.stringify(rec), { expirationTtl: 2592000 });
    return json({ ok: true, at, role: auth.payload.role });
  }
  if (method === "GET" && p === "/v1/admin/ops/audit") {
    const auth = await requireAdmin(env, req, ["super_admin"]);
    if (auth.error) return auth.error;
    let entries = [];
    let listLimited = false;
    if (env.KV && typeof env.KV.list === "function") {
      try {
        const listed = await env.KV.list({ prefix: "adm:aud:", limit: 1000 });
        const keys = (listed.keys || []).map(k => k.name).sort().reverse().slice(0, 50);
        for (const k of keys) {
          const raw = await env.KV.get(k);
          if (raw) { try { entries.push(JSON.parse(raw)); } catch (e) {} }
        }
      } catch (e) { listLimited = true; }
    }
    return json({ ok: true, entries, listLimited });
  }

  /* server-side role-protected operations for the partner platform (applications, catalogue, fees, ledger) */
  if (p.startsWith("/v1/admin/ops/")) {
    const auth = await requireAdmin(env, req, ["super_admin"]);
    if (auth.error) return auth.error;
    const url = new URL(req.url);
    const res = await handlePartnerAdmin(env, req, p, method, url, {
      auth,
      log: (action, detail) => audit(env, req, auth.admin, action, detail)
    });
    if (res) return res;
  }

  return json({ ok: false, error: "not_found" }, 404);
}
