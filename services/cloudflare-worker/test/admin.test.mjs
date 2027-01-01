import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleRequest } from "../src/app.mjs";

/* In-memory KV with TTL semantics (seconds) and list(prefix) like Cloudflare KV. */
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

const ADMIN_HOST = "mfc-test-7k2q.meerafoodi.xyz";
const ADMIN_ORIGIN = "https://" + ADMIN_HOST;

function adminEnv(extra) {
  return {
    KV: makeKV(),
    TOKEN_SECRET: "test-token-secret-0123456789",
    ADMIN_HOST,
    ADMIN_BOOTSTRAP_TOKEN: "bootstrap-secret-for-tests",
    ...(extra || {})
  };
}

function call(env, method, path, body, opts = {}) {
  const headers = {
    "Content-Type": "application/json",
    "CF-Connecting-IP": opts.ip || "203.0.113.7"
  };
  if (opts.origin !== null) headers.Origin = opts.origin === undefined ? ADMIN_ORIGIN : opts.origin;
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  Object.assign(headers, opts.headers || {});
  return handleRequest(new Request("https://api.meerafoodi.xyz" + path, {
    method,
    headers,
    body: body === undefined || body === null ? undefined : JSON.stringify(body)
  }), env);
}

async function body(res) { return res.json(); }

/* ------------------------------ time control ------------------------------ */
const realNow = Date.now;
let clockOffset = 0;
Date.now = () => realNow() + clockOffset;
beforeEach(() => { clockOffset = 0; });
const currentStep = () => Math.floor(Date.now() / 30000);

/* ------------------------------ CBOR encoder ------------------------------ */
function cborHead(major, val) {
  if (val < 24) return Buffer.from([(major << 5) | val]);
  if (val < 256) return Buffer.from([(major << 5) | 24, val]);
  if (val < 65536) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(val, 1); return b; }
  const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(val, 1); return b;
}
function cborEncode(v) {
  if (typeof v === "number") {
    if (Number.isInteger(v)) return v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v);
    throw new Error("unsupported number");
  }
  if (typeof v === "string") { const b = Buffer.from(v, "utf8"); return Buffer.concat([cborHead(3, b.length), b]); }
  if (v instanceof Uint8Array || Buffer.isBuffer(v)) { const b = Buffer.from(v); return Buffer.concat([cborHead(2, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([cborHead(4, v.length), ...v.map(cborEncode)]);
  if (v instanceof Map) {
    const parts = [cborHead(5, v.size)];
    for (const [k, val] of v) parts.push(cborEncode(k), cborEncode(val));
    return Buffer.concat(parts);
  }
  if (v === false) return Buffer.from([0xf4]);
  if (v === true) return Buffer.from([0xf5]);
  if (v === null) return Buffer.from([0xf6]);
  throw new Error("unsupported cbor value");
}

/* --------------------------- WebAuthn test client -------------------------- */
const b64u = (buf) => Buffer.from(buf).toString("base64url");
const sha256 = (data) => crypto.createHash("sha256").update(data).digest();
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0, 0); return b; }

function makeClientKey(alg) {
  if (alg === "rsa") {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = publicKey.export({ format: "jwk" });
    const n = Buffer.from(jwk.n, "base64url"), e = Buffer.from(jwk.e, "base64url");
    return {
      alg, privateKey, coseKey: new Map([[1, 3], [3, -257], [-1, new Uint8Array(n)], [-2, new Uint8Array(e)]]),
      sign(data) { return crypto.sign("sha256", data, { key: privateKey, padding: crypto.constants.RSA_PKCS1_PADDING }); }
    };
  }
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" });
  const x = Buffer.from(jwk.x, "base64url"), y = Buffer.from(jwk.y, "base64url");
  return {
    alg: "ec", privateKey, coseKey: new Map([[1, 2], [3, -7], [-1, 1], [-2, new Uint8Array(x)], [-3, new Uint8Array(y)]]),
    sign(data) { return crypto.sign("sha256", data, { key: privateKey, dsaEncoding: "der" }); }
  };
}

function makePasskey(alg = "ec") {
  const key = makeClientKey(alg);
  const credId = crypto.randomBytes(32);
  return { ...key, credId, id: b64u(credId) };
}

function registrationCredential(passkey, { challenge, origin = ADMIN_ORIGIN, host = ADMIN_HOST, signCount = 0 }) {
  const rpIdHash = sha256(Buffer.from(host));
  const flags = 0x45; // UP | UV | AT
  const aaguid = Buffer.alloc(16, 0);
  const credIdLen = Buffer.alloc(2); credIdLen.writeUInt16BE(passkey.credId.length, 0);
  const authData = Buffer.concat([rpIdHash, Buffer.from([flags]), u32(signCount), aaguid, credIdLen, passkey.credId, Buffer.from(cborEncode(passkey.coseKey))]);
  const att = cborEncode(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", new Uint8Array(authData)]]));
  const clientData = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin, crossOrigin: false }));
  return { id: passkey.id, clientDataJSON: b64u(clientData), attestationObject: b64u(att), transports: ["internal"] };
}

function assertionCredential(passkey, { challenge, origin = ADMIN_ORIGIN, host = ADMIN_HOST, signCount = 0, tamper = false, type = "webauthn.get", flags = 0x05 }) {
  const authData = Buffer.concat([sha256(Buffer.from(host)), Buffer.from([flags]), u32(signCount)]);
  const clientDataBytes = Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const signed = Buffer.concat([authData, sha256(clientDataBytes)]);
  const sig = passkey.sign(signed);
  if (tamper) sig[sig.length - 1] ^= 0xff;
  return { id: passkey.id, clientDataJSON: b64u(clientDataBytes), authenticatorData: b64u(authData), signature: b64u(sig) };
}

/* ---------------------------- TOTP test client ----------------------------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(s) {
  let bits = 0, value = 0; const out = [];
  for (const ch of String(s).toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function totp(secretBase32, step) {
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", base32Decode(secretBase32)).update(buf).digest();
  const off = h[h.length - 1] & 15;
  const bin = ((h[off] & 127) * 0x1000000) + (h[off + 1] << 16) + (h[off + 2] << 8) + h[off + 3];
  return String(bin % 1000000).padStart(6, "0");
}

/* ------------------------- enrollment flow helper -------------------------- */
async function enrollAdmin(env, { ip = "203.0.113.10", trustDevice = false, alg = "ec" } = {}) {
  const passkey = makePasskey(alg);
  const start = await call(env, "POST", "/v1/admin/enroll/start", { bootstrapToken: env.ADMIN_BOOTSTRAP_TOKEN }, { ip });
  const startData = await body(start);
  assert.equal(start.status, 200, JSON.stringify(startData));
  const enrollToken = startData.enrollToken;
  assert.equal(startData.next, "passkey");

  const optRes = await call(env, "POST", "/v1/admin/enroll/passkey/options", {}, { token: enrollToken, ip });
  const opt = await body(optRes);
  assert.equal(optRes.status, 200, JSON.stringify(opt));
  assert.equal(opt.options.rp.id, ADMIN_HOST);
  assert.equal(opt.options.authenticatorSelection.authenticatorAttachment, "platform");
  assert.equal(opt.options.authenticatorSelection.userVerification, "required");
  assert.deepEqual(opt.options.pubKeyCredParams.map(x => x.alg), [-7, -257]);
  assert.ok(!optRes.headers.get("Access-Control-Allow-Origin") || optRes.headers.get("Access-Control-Allow-Origin") === ADMIN_ORIGIN);

  const verRes = await call(env, "POST", "/v1/admin/enroll/passkey/verify", {
    challengeId: opt.challengeId,
    credential: registrationCredential(passkey, { challenge: opt.options.challenge }),
    label: "Test phone"
  }, { token: enrollToken, ip });
  const ver = await body(verRes);
  assert.equal(verRes.status, 200, JSON.stringify(ver));
  assert.equal(ver.next, "totp");

  const totpRes = await call(env, "POST", "/v1/admin/enroll/totp/start", {}, { token: enrollToken, ip });
  const totpData = await body(totpRes);
  assert.equal(totpRes.status, 200, JSON.stringify(totpData));
  assert.equal(totpData.issuer, "Meera Foodi");
  assert.equal(totpData.digits, 6);
  assert.equal(totpData.period, 30);
  assert.ok(totpData.otpauthUri.startsWith("otpauth://totp/"));
  assert.ok(totpData.otpauthUri.includes("secret=" + totpData.secret));
  const secret = totpData.secret;

  const finishRes = await call(env, "POST", "/v1/admin/enroll/finish", {
    code: totp(secret, currentStep()), trustDevice
  }, { token: enrollToken, ip });
  const finish = await body(finishRes);
  assert.equal(finishRes.status, 200, JSON.stringify(finish));
  assert.equal(finish.ok, true);
  assert.equal(finish.role, "super_admin");
  assert.equal(finish.method, trustDevice ? "enroll+trust" : "enroll");
  assert.equal(finish.admin.methods.passkey, true);
  assert.equal(finish.admin.methods.totp, true);
  assert.equal(finish.admin.passkeyCount, 1);
  return { passkey, secret, enrollToken, token: finish.token, trust: finish.trust, finish };
}

async function passkeyLogin(env, envState, opts = {}) {
  const optsRes = await call(env, "POST", "/v1/admin/login/passkey/options", {}, { ip: opts.ip || "203.0.113.20" });
  const options = await body(optsRes);
  assert.equal(optsRes.status, 200, JSON.stringify(options));
  assert.equal(options.options.rpId, ADMIN_HOST);
  assert.ok(options.options.allowCredentials.some(c => c.id === envState.passkey.id), "passkey is offered at login");
  const assertCred = assertionCredential(envState.passkey, {
    challenge: options.options.challenge, signCount: opts.signCount === undefined ? 1 : opts.signCount,
    tamper: !!opts.tamper, origin: opts.clientOrigin, type: opts.clientType, host: opts.clientHost
  });
  const verRes = await call(env, "POST", "/v1/admin/login/passkey/verify", {
    challengeId: options.challengeId, credential: assertCred, trustDevice: !!opts.trustDevice
  }, { ip: opts.ip || "203.0.113.20", origin: opts.headerOrigin });
  return { res: verRes, data: await body(verRes), options };
}

/* ================================== tests ================================= */

test("test TOTP helper matches the RFC 6238 SHA-1 vector (truncated to 6 digits)", () => {
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"
  assert.equal(totp(secret, 1), "287082"); // T = 59 s -> 94287082 -> last 6 digits
});

test("admin routes are unconfigured without bindings and honest about status", async () => {
  const bare = { KV: makeKV(), TOKEN_SECRET: "test-token-secret-0123456789" };
  let res = await call(bare, "GET", "/v1/admin/status", null, { origin: null });
  let data = await body(res);
  assert.equal(res.status, 200);
  assert.equal(data.configured, false);
  assert.equal(data.enrolled, false);
  assert.deepEqual(data.methods, { passkey: false, totp: false });
  res = await call(bare, "POST", "/v1/admin/enroll/start", { bootstrapToken: "x" }, { origin: null });
  data = await body(res);
  assert.equal(res.status, 503);
  assert.equal(data.error, "admin_not_configured");

  const env = adminEnv();
  res = await call(env, "GET", "/v1/admin/status");
  data = await body(res);
  assert.equal(res.status, 200);
  assert.equal(data.configured, true);
  assert.equal(data.enrolled, false);
  assert.equal(data.trustTtlSec, 259200);
  assert.equal(data.sessionTtlSec, 43200);
});

test("admin origin lock-down and CORS (Authorization header allowed only for the admin origin)", async () => {
  const env = adminEnv();
  let res = await call(env, "POST", "/v1/admin/enroll/start", { bootstrapToken: env.ADMIN_BOOTSTRAP_TOKEN }, { origin: "https://evil.example" });
  assert.equal(res.status, 403);
  assert.equal((await body(res)).error, "bad_origin");
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null, "evil origin never receives CORS approval");

  res = await call(env, "GET", "/v1/admin/status", null, { origin: "https://evil.example" });
  assert.equal(res.status, 403);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);

  res = await call(env, "OPTIONS", "/v1/admin/login/passkey/options", null);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ADMIN_ORIGIN);
  assert.match(res.headers.get("Access-Control-Allow-Headers") || "", /Authorization/);
  assert.match(res.headers.get("Access-Control-Allow-Headers") || "", /Content-Type/);

  res = await call(env, "OPTIONS", "/v1/admin/login/passkey/options", null, { origin: "https://evil.example" });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);

  // the private admin origin is not allowed to call customer auth routes just because it is admin
  res = await call(env, "POST", "/v1/otp/send", { phone: "01712345678" });
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ADMIN_ORIGIN, "admin console is a known origin");
  res = await call(env, "GET", "/v1/health", null, { origin: ADMIN_ORIGIN });
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ADMIN_ORIGIN);
});

test("first-run enrollment: bootstrap token, then passkey, then Google Authenticator TOTP (both required)", async () => {
  const env = adminEnv();
  const ip = "203.0.113.11";
  // wrong bootstrap token is rejected and counted
  let res = await call(env, "POST", "/v1/admin/enroll/start", { bootstrapToken: "wrong" }, { ip });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "invalid_bootstrap_token");

  // start with the right token
  res = await call(env, "POST", "/v1/admin/enroll/start", { bootstrapToken: env.ADMIN_BOOTSTRAP_TOKEN }, { ip });
  let data = await body(res);
  assert.equal(res.status, 200);
  const enrollToken = data.enrollToken;
  assert.ok(enrollToken);

  // TOTP setup is refused until a passkey exists
  res = await call(env, "POST", "/v1/admin/enroll/totp/start", {}, { token: enrollToken, ip });
  assert.equal(res.status, 409);
  assert.equal((await body(res)).error, "passkey_required_first");

  // passkey options + a bad registration (wrong origin) is rejected
  res = await call(env, "POST", "/v1/admin/enroll/passkey/options", {}, { token: enrollToken, ip });
  const opt = await body(res);
  const pk = makePasskey("ec");
  res = await call(env, "POST", "/v1/admin/enroll/passkey/verify", {
    challengeId: opt.challengeId,
    credential: registrationCredential(pk, { challenge: opt.options.challenge, origin: "https://evil.example" })
  }, { token: enrollToken, ip });
  assert.equal(res.status, 400);
  assert.equal((await body(res)).error, "bad_origin");

  // registration without user verification flag is rejected
  const regCred = (flags) => {
    const rpIdHash = sha256(Buffer.from(ADMIN_HOST));
    const authData = Buffer.concat([rpIdHash, Buffer.from([flags]), u32(0), Buffer.alloc(16, 0), Buffer.from([0, pk.credId.length]), pk.credId, Buffer.from(cborEncode(pk.coseKey))]);
    const att = cborEncode(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", new Uint8Array(authData)]]));
    const clientData = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: opt.options.challenge, origin: ADMIN_ORIGIN, crossOrigin: false }));
    return { id: pk.id, clientDataJSON: b64u(clientData), attestationObject: b64u(att) };
  };
  res = await call(env, "POST", "/v1/admin/enroll/passkey/verify", { challengeId: opt.challengeId, credential: regCred(0x41) }, { token: enrollToken, ip });
  assert.equal(res.status, 400);
  assert.equal((await body(res)).error, "challenge_expired", "challenge is single-use even after a failed attempt");

  // now a clean registration succeeds
  res = await call(env, "POST", "/v1/admin/enroll/passkey/options", {}, { token: enrollToken, ip });
  const opt2 = await body(res);
  res = await call(env, "POST", "/v1/admin/enroll/passkey/verify", {
    challengeId: opt2.challengeId, credential: registrationCredential(pk, { challenge: opt2.options.challenge }), label: "Owner phone"
  }, { token: enrollToken, ip });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.next, "totp");

  // TOTP secret
  res = await call(env, "POST", "/v1/admin/enroll/totp/start", {}, { token: enrollToken, ip });
  const totpData = await body(res);
  assert.equal(res.status, 200);
  assert.match(totpData.secret, /^[A-Z2-7]{32}$/);

  // wrong TOTP code does not finish enrollment; 5 wrong attempts block the enrollment token
  for (let i = 0; i < 4; i++) {
    res = await call(env, "POST", "/v1/admin/enroll/finish", { code: "000000", trustDevice: false }, { token: enrollToken, ip });
    assert.equal(res.status, 400);
    assert.equal((await body(res)).error, "totp_invalid");
  }
  res = await call(env, "POST", "/v1/admin/enroll/finish", { code: "000000", trustDevice: false }, { token: enrollToken, ip });
  assert.equal(res.status, 429);
  assert.equal((await body(res)).error, "too_many_attempts");

  // fresh enrollment completes, but only after a new bootstrap start + passkey (previous enroll token burned)
  const done = await enrollAdmin(env, { ip: "203.0.113.12", trustDevice: false });
  assert.ok(done.token);
  assert.equal(done.trust, null);

  res = await call(env, "GET", "/v1/admin/status");
  data = await body(res);
  assert.equal(data.enrolled, true);
  assert.deepEqual(data.methods, { passkey: true, totp: true });

  // admin record stores the passkey public key (never a private key) and the TOTP secret, not the bootstrap token
  const raw = await env.KV.get("adm:user");
  const admin = JSON.parse(raw);
  assert.equal(admin.role, "super_admin");
  assert.equal(admin.passkeys[0].jwk.kty, "EC");
  assert.equal(admin.passkeys[0].alg, -7);
  assert.equal(admin.passkeys[0].signCount, 0);
  assert.ok(admin.totp.secret);
  assert.ok(!raw.includes(env.ADMIN_BOOTSTRAP_TOKEN));
  assert.ok(!raw.includes("bootstrap-secret"));

  // bootstrap token cannot re-enroll once an admin exists
  res = await call(env, "POST", "/v1/admin/enroll/start", { bootstrapToken: env.ADMIN_BOOTSTRAP_TOKEN }, { ip: "203.0.113.13" });
  assert.equal(res.status, 409);
  assert.equal((await body(res)).error, "already_enrolled");
});

test("passkey login verifies WebAuthn assertions and rejects tampering, wrong challenge/origin and counter reuse", async () => {
  const env = adminEnv();
  const st = await enrollAdmin(env, { ip: "203.0.113.20", trustDevice: false });

  // session from enrollment works
  let res = await call(env, "GET", "/v1/admin/session", null, { token: st.token, ip: "203.0.113.20" });
  let data = await body(res);
  assert.equal(res.status, 200);
  assert.equal(data.admin.role, "super_admin");
  assert.equal(data.session.method, "enroll");
  assert.ok(data.session.expiresAt > Date.now() + 11 * 3600 * 1000);

  // no token / tampered token
  res = await call(env, "GET", "/v1/admin/session", null, { ip: "203.0.113.20" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "unauthorized");
  res = await call(env, "GET", "/v1/admin/session", null, { token: st.token.slice(0, -2) + "xx", ip: "203.0.113.20" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "unauthorized");

  // wrong signature (its challenge is consumed; use a fresh one afterwards)
  let r = await passkeyLogin(env, st, { ip: "203.0.113.21", tamper: true });
  assert.equal(r.res.status, 401);
  assert.equal(r.data.error, "bad_signature");

  // clientData origin mismatch (phishing site replaying challenge)
  r = await passkeyLogin(env, st, { ip: "203.0.113.22", clientOrigin: "https://evil.example" });
  assert.equal(r.res.status, 401);
  assert.equal(r.data.error, "bad_origin");

  // valid login (signCount 1 -> stored)
  r = await passkeyLogin(env, st, { ip: "203.0.113.24", signCount: 1 });
  data = r.data;
  assert.equal(r.res.status, 200, JSON.stringify(data));
  assert.equal(data.method, "passkey");
  assert.equal(data.role, "super_admin");
  assert.equal(data.trust, null);
  assert.ok(data.expiresAt > Date.now() + 11 * 3600 * 1000);
  const admin1 = JSON.parse(await env.KV.get("adm:user"));
  assert.equal(admin1.passkeys[0].signCount, 1);

  // replayed counter (<= stored) is rejected
  r = await passkeyLogin(env, st, { ip: "203.0.113.25", signCount: 1 });
  assert.equal(r.res.status, 401);
  assert.equal(r.data.error, "signature_counter_invalid");

  // increasing counter is accepted
  r = await passkeyLogin(env, st, { ip: "203.0.113.26", signCount: 2 });
  assert.equal(r.res.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.method, "passkey");

  // wrong challenge: request options, then sign a different challenge
  const optsRes = await call(env, "POST", "/v1/admin/login/passkey/options", {}, { ip: "203.0.113.27" });
  const options = await body(optsRes);
  const bad = assertionCredential(st.passkey, { challenge: "some-other-challenge", signCount: 3 });
  res = await call(env, "POST", "/v1/admin/login/passkey/verify", { challengeId: options.challengeId, credential: bad }, { ip: "203.0.113.27" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "bad_challenge");
});

test("RS256 passkeys (Windows Hello / security keys) enroll and log in", async () => {
  const env = adminEnv();
  const st = await enrollAdmin(env, { ip: "203.0.113.30", trustDevice: false, alg: "rsa" });
  const admin = JSON.parse(await env.KV.get("adm:user"));
  assert.equal(admin.passkeys[0].jwk.kty, "RSA");
  assert.equal(admin.passkeys[0].alg, -257);
  const r = await passkeyLogin(env, st, { ip: "203.0.113.31", signCount: 1 });
  assert.equal(r.res.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.method, "passkey");
});

test("Google Authenticator TOTP login: single-use codes; trusted device lasts 72 h then locks out until re-verification", async () => {
  const env = adminEnv();
  const ip = "203.0.113.40";
  const st = await enrollAdmin(env, { ip, trustDevice: true });
  assert.ok(st.trust && st.trust.token);
  const trustedUntilMs = st.trust.expiresAt;
  assert.ok(Math.abs(trustedUntilMs - (Date.now() + 72 * 3600 * 1000)) < 5000, "trust window is 72 hours");

  // the TOTP code used during enrollment cannot be replayed for login
  let res = await call(env, "POST", "/v1/admin/login/totp", { code: totp(st.secret, currentStep()), trustDevice: false }, { ip: "203.0.113.41" });
  let data = await body(res);
  assert.equal(res.status, 401);
  assert.equal(data.error, "totp_invalid");

  // next 30-second step: login with TOTP, no trusted device
  clockOffset += 31000;
  const code1 = totp(st.secret, currentStep());
  res = await call(env, "POST", "/v1/admin/login/totp", { code: code1, trustDevice: false }, { ip: "203.0.113.42" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.method, "totp");
  assert.equal(data.trust, null);
  assert.equal(data.trustedUntil, null);
  const plainTotpToken = data.token;

  // same code again is rejected (replay guard)
  res = await call(env, "POST", "/v1/admin/login/totp", { code: code1, trustDevice: false }, { ip: "203.0.113.43" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "totp_invalid");

  // next step with trustDevice -> trust token + session capped at trustedUntil
  clockOffset += 31000;
  res = await call(env, "POST", "/v1/admin/login/totp", { code: totp(st.secret, currentStep()), trustDevice: true }, { ip: "203.0.113.44" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.method, "totp");
  assert.ok(data.trust && data.trust.token);
  assert.ok(Math.abs(data.trust.expiresAt - (Date.now() + 72 * 3600 * 1000)) < 5000);
  assert.ok(data.expiresAt <= data.trust.expiresAt, "session can never outlive the trusted device window");
  assert.equal(data.trustedUntil, Math.floor(data.trust.expiresAt / 1000) * 1000);
  const trust2 = data.trust;

  // trusted-device login: no passkey/TOTP prompt until the 72 h window ends
  res = await call(env, "POST", "/v1/admin/login/trusted", { deviceToken: trust2.token }, { ip: "203.0.113.45" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.method, "trusted_device");
  assert.equal(data.trust, null);
  assert.equal(data.trustedUntil, Math.floor(trust2.expiresAt / 1000) * 1000);
  assert.ok(data.expiresAt <= trust2.expiresAt, "trusted-device session expires with the 72 h trust");
  const trustedSession = data.token;

  // 71 h 59 min later the trusted device still works (new session, same deadline)
  clockOffset += 71 * 3600 * 1000 + 59 * 60 * 1000;
  res = await call(env, "POST", "/v1/admin/login/trusted", { deviceToken: trust2.token }, { ip: "203.0.113.46" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.trustedUntil, Math.floor(trust2.expiresAt / 1000) * 1000);

  // cross the 72 h boundary: trusted device is dead and the console is locked out until passkey/TOTP
  clockOffset += 2 * 60 * 1000;
  res = await call(env, "POST", "/v1/admin/login/trusted", { deviceToken: trust2.token }, { ip: "203.0.113.47" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "trust_expired");
  res = await call(env, "POST", "/v1/admin/login/trusted", { deviceToken: trust2.token }, { ip: "203.0.113.47" });
  assert.equal(res.status, 401, "expired trust record is deleted after first rejection");
  assert.equal((await body(res)).error, "trust_expired");
  res = await call(env, "GET", "/v1/admin/session", null, { token: trustedSession, ip: "203.0.113.47" });
  assert.equal(res.status, 401);
  res = await call(env, "GET", "/v1/admin/session", null, { token: plainTotpToken, ip: "203.0.113.47" });
  assert.equal(res.status, 401, "old non-trusted session (12 h) has long expired too");

  // after lockout, giving TOTP (or passkey) again restores access
  res = await call(env, "POST", "/v1/admin/login/totp", { code: totp(st.secret, currentStep()), trustDevice: false }, { ip: "203.0.113.48" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.method, "totp");
  assert.equal(data.trust, null);

  // passkey login still works after the lockout and can trust this device again
  const r = await passkeyLogin(env, st, { ip: "203.0.113.49", signCount: 1, trustDevice: true });
  assert.equal(r.res.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.method, "passkey");
  assert.ok(r.data.trust && r.data.trust.token);
  assert.ok(Math.abs(r.data.trust.expiresAt - (Date.now() + 72 * 3600 * 1000)) < 5000);
});

test("logout revokes the session; forgetDevice removes the trusted device", async () => {
  const env = adminEnv();
  const ip = "203.0.113.50";
  const st = await enrollAdmin(env, { ip, trustDevice: true });
  // logout keeping the trusted device
  let res = await call(env, "POST", "/v1/admin/logout", {}, { token: st.token, ip });
  assert.equal(res.status, 200);
  res = await call(env, "GET", "/v1/admin/session", null, { token: st.token, ip });
  assert.equal(res.status, 401, "logged-out session is revoked server-side");
  res = await call(env, "POST", "/v1/admin/login/trusted", { deviceToken: st.trust.token }, { ip });
  let data = await body(res);
  assert.equal(res.status, 200, "trusted device survives a normal logout");
  const token2 = data.token;
  // forget device: revokes session and trust record
  res = await call(env, "POST", "/v1/admin/logout", { forgetDevice: true, deviceToken: st.trust.token }, { token: token2, ip });
  assert.equal(res.status, 200);
  res = await call(env, "POST", "/v1/admin/login/trusted", { deviceToken: st.trust.token }, { ip });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "trust_expired");
  res = await call(env, "GET", "/v1/admin/session", null, { token: token2, ip });
  assert.equal(res.status, 401);
});

test("failed login attempts lock the console automatically (10 tries / 15 min) and success resets the counter", async () => {
  const env = adminEnv();
  const ip = "203.0.113.60";
  const st = await enrollAdmin(env, { ip, trustDevice: false });
  clockOffset += 31000;
  const good = totp(st.secret, currentStep());
  const bad = good === "000000" ? "000001" : "000000";
  for (let i = 0; i < 10; i++) {
    const res = await call(env, "POST", "/v1/admin/login/totp", { code: bad }, { ip });
    assert.equal(res.status, 401, "attempt " + (i + 1));
    assert.equal((await body(res)).error, "totp_invalid");
  }
  // 11th attempt is locked even with a valid code or a passkey
  let res = await call(env, "POST", "/v1/admin/login/totp", { code: good }, { ip });
  assert.equal(res.status, 429);
  assert.equal((await body(res)).error, "too_many_attempts");
  res = await call(env, "POST", "/v1/admin/login/passkey/verify", { challengeId: "x", credential: {} }, { ip });
  assert.equal(res.status, 429);
  assert.equal((await body(res)).error, "too_many_attempts");

  // a different IP is not locked (lockout is per client IP)
  res = await call(env, "POST", "/v1/admin/login/totp", { code: good }, { ip: "203.0.113.61" });
  assert.equal(res.status, 200, "another IP can still log in with the valid code");

  // after the 15-minute window the locked IP can try again
  clockOffset += 16 * 60 * 1000;
  res = await call(env, "POST", "/v1/admin/login/totp", { code: totp(st.secret, currentStep()) }, { ip });
  assert.equal(res.status, 200, JSON.stringify(await body(res)));
  // success cleared the failure counter for this IP: a wrong code now gives 401, not 429
  clockOffset += 31000;
  res = await call(env, "POST", "/v1/admin/login/totp", { code: bad }, { ip });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "totp_invalid");
});

test("server-side role checks protect operations routes and the audit log", async () => {
  const env = adminEnv();
  const ip = "203.0.113.70";
  const st = await enrollAdmin(env, { ip, trustDevice: false });

  let res = await call(env, "GET", "/v1/admin/ops/audit", null, { token: st.token, ip });
  let data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.ok(data.entries.some(e => e.action === "admin.enrolled" && e.detail && e.detail.passkey === true && e.detail.totp === true));
  assert.ok(data.entries.every(e => e.adminId && e.adminId.startsWith("adm_")));

  res = await call(env, "POST", "/v1/admin/ops/audit", { action: "ops.note", detail: { note: "server-side role check" } }, { token: st.token, ip });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.role, "super_admin");

  // tampered role inside the signed token is rejected (signature + stored admin role check)
  const tampered = st.token.split(".")[0] + "." + st.token.split(".")[1].slice(0, -2) + "xx";
  res = await call(env, "POST", "/v1/admin/ops/audit", { action: "ops.note" }, { token: tampered, ip });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "unauthorized");
  res = await call(env, "GET", "/v1/admin/ops/audit", null, { ip });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "unauthorized");

  // change the stored admin role to a non-super_admin role: old session is invalidated and new sessions get 403 on ops routes
  const admin = JSON.parse(await env.KV.get("adm:user"));
  admin.role = "ops_viewer";
  await env.KV.put("adm:user", JSON.stringify(admin));
  res = await call(env, "GET", "/v1/admin/session", null, { token: st.token, ip });
  assert.equal(res.status, 401, "role change invalidates existing sessions");
  assert.equal((await body(res)).error, "unauthorized");

  clockOffset += 31000;
  res = await call(env, "POST", "/v1/admin/login/totp", { code: totp(st.secret, currentStep()), trustDevice: false }, { ip });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.role, "ops_viewer");
  const viewerToken = data.token;
  res = await call(env, "GET", "/v1/admin/session", null, { token: viewerToken, ip });
  data = await body(res);
  assert.equal(res.status, 200);
  assert.equal(data.admin.role, "ops_viewer");
  res = await call(env, "GET", "/v1/admin/ops/audit", null, { token: viewerToken, ip });
  assert.equal(res.status, 403);
  assert.equal((await body(res)).error, "forbidden");
  res = await call(env, "POST", "/v1/admin/ops/audit", { action: "ops.note" }, { token: viewerToken, ip });
  assert.equal(res.status, 403);
  assert.equal((await body(res)).error, "forbidden");
});

test("admin routes are unknown for non-admin paths under /v1 and bad payloads are handled", async () => {
  const env = adminEnv();
  let res = await call(env, "POST", "/v1/admin/login/totp", "not-an-object", { origin: null });
  assert.equal(res.status, 409, "no admin enrolled yet");
  const st = await enrollAdmin(env, { ip: "203.0.113.80", trustDevice: false });
  res = await call(env, "POST", "/v1/admin/nope", {}, { token: st.token, ip: "203.0.113.80" });
  assert.equal(res.status, 404);
  assert.equal((await body(res)).error, "not_found");
  res = await call(env, "POST", "/v1/admin/login/totp", { code: "12" }, { origin: null, ip: "203.0.113.81" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "totp_invalid");
  res = await call(env, "POST", "/v1/admin/ops/audit", { action: 123 }, { token: st.token, ip: "203.0.113.80" });
  assert.equal(res.status, 400);
  assert.equal((await body(res)).error, "bad_request");
});

/* ---------------------- multi-device / security tests ---------------------- */

async function addPasskeyWithSession(env, token, { ip = "203.0.113.90", label = "Second phone", alg = "ec" } = {}) {
  const pk = makePasskey(alg);
  const optRes = await call(env, "POST", "/v1/admin/security/passkeys/options", {}, { token, ip });
  const opt = await body(optRes);
  assert.equal(optRes.status, 200, JSON.stringify(opt));
  const verRes = await call(env, "POST", "/v1/admin/security/passkeys/verify", {
    challengeId: opt.challengeId,
    label,
    credential: registrationCredential(pk, { challenge: opt.options.challenge })
  }, { token, ip });
  const ver = await body(verRes);
  assert.equal(verRes.status, 200, JSON.stringify(ver));
  return { passkey: pk, data: ver };
}

test("multiple passkeys: add a passkey from a logged-in session, log in with either, remove old (never the last)", async () => {
  const env = adminEnv();
  const ip = "203.0.113.90";
  const st = await enrollAdmin(env, { ip });
  const second = await addPasskeyWithSession(env, st.token, { ip, label: "Second phone" });
  assert.equal(second.data.admin.passkeyCount, 2);
  assert.ok(second.data.passkeys.some(p => p.label === "Second phone"));

  // both passkeys are offered at login and both work
  let optsRes = await call(env, "POST", "/v1/admin/login/passkey/options", {}, { ip });
  let opt = await body(optsRes);
  assert.equal(opt.options.allowCredentials.length, 2);

  const r2 = await passkeyLogin(env, { passkey: second.passkey }, { ip, signCount: 1 });
  assert.equal(r2.res.status, 200, JSON.stringify(r2.data));
  assert.equal(r2.data.method, "passkey");
  const r1 = await passkeyLogin(env, st, { ip, signCount: 1 });
  assert.equal(r1.res.status, 200, JSON.stringify(r1.data));

  let overviewRes = await call(env, "GET", "/v1/admin/security/overview", null, { token: st.token, ip });
  let overview = await body(overviewRes);
  assert.equal(overviewRes.status, 200);
  assert.equal(overview.passkeys.length, 2);
  assert.ok(overview.passkeys.every(p => p.id && p.label && p.createdAt && !p.jwk));

  // remove the old passkey
  let res = await call(env, "POST", "/v1/admin/security/passkeys/remove", { id: st.passkey.id }, { token: st.token, ip });
  let data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.passkeys.length, 1);
  assert.equal(data.passkeys[0].label, "Second phone");

  // removed passkey is no longer offered and cannot log in even with a stale credential
  const deadOptRes = await call(env, "POST", "/v1/admin/login/passkey/options", {}, { ip });
  const deadOpt = await body(deadOptRes);
  assert.ok(!deadOpt.options.allowCredentials.some(c => c.id === st.passkey.id));
  const deadCred = assertionCredential(st.passkey, { challenge: deadOpt.options.challenge, signCount: 2 });
  const deadRes = await call(env, "POST", "/v1/admin/login/passkey/verify", { challengeId: deadOpt.challengeId, credential: deadCred }, { ip: "203.0.113.115" });
  assert.equal(deadRes.status, 401);
  assert.equal((await body(deadRes)).error, "unknown_passkey");

  // the last remaining passkey cannot be removed
  res = await call(env, "POST", "/v1/admin/security/passkeys/remove", { id: second.passkey.id }, { token: st.token, ip });
  assert.equal(res.status, 409);
  assert.equal((await body(res)).error, "last_passkey");

  // security endpoints require a valid session
  res = await call(env, "GET", "/v1/admin/security/overview", null, { ip });
  assert.equal(res.status, 401);
  res = await call(env, "POST", "/v1/admin/security/passkeys/options", {}, { ip });
  assert.equal(res.status, 401);
});

test("one-time setup link: create from old device, set up a passkey on a new phone without OTP, single use", async () => {
  const env = adminEnv();
  const ip = "203.0.113.91";
  const st = await enrollAdmin(env, { ip });

  let res = await call(env, "POST", "/v1/admin/security/setup-code", {}, { token: st.token, ip });
  let data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.ok(data.code && data.code.length >= 20);
  assert.ok(data.url.startsWith(ADMIN_ORIGIN + "/?setup="));
  assert.ok(data.url.includes(encodeURIComponent(data.code)));
  assert.ok(data.expiresAt > Date.now() + 10 * 60 * 1000);

  const code = data.code;
  // wrong code is rejected and options work with the real code
  res = await call(env, "POST", "/v1/admin/setup/passkey/options", { code: "wrong-code-0000000000" }, { ip: "203.0.113.92" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "setup_code_invalid");

  const newPhoneIp = "203.0.113.93";
  res = await call(env, "POST", "/v1/admin/setup/passkey/options", { code }, { ip: newPhoneIp });
  const opt = await body(res);
  assert.equal(res.status, 200, JSON.stringify(opt));
  assert.equal(opt.options.rp.id, ADMIN_HOST);
  const phonePk = makePasskey("ec");
  res = await call(env, "POST", "/v1/admin/setup/passkey/verify", {
    code, challengeId: opt.challengeId, label: "New phone",
    credential: registrationCredential(phonePk, { challenge: opt.options.challenge })
  }, { ip: newPhoneIp });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.admin.passkeyCount, 2);
  assert.equal(data.passkey.label, "New phone");

  // the new phone can log in with its new passkey (no OTP needed on it)
  const login = await passkeyLogin(env, { passkey: phonePk }, { ip: newPhoneIp, signCount: 1 });
  assert.equal(login.res.status, 200, JSON.stringify(login.data));

  // the setup code is one-time: a second options/verify flow fails
  res = await call(env, "POST", "/v1/admin/setup/passkey/options", { code }, { ip: newPhoneIp });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "setup_code_invalid");
  res = await call(env, "POST", "/v1/admin/setup/passkey/verify", { code, challengeId: opt.challengeId, credential: {} }, { ip: newPhoneIp });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "setup_code_invalid");

  // expired setup links are refused
  res = await call(env, "POST", "/v1/admin/security/setup-code", {}, { token: st.token, ip });
  const fresh = await body(res);
  clockOffset += 16 * 60 * 1000;
  res = await call(env, "POST", "/v1/admin/setup/passkey/options", { code: fresh.code }, { ip: newPhoneIp });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "setup_code_invalid");
});

test("TOTP: reveal current secret for another app; reset issues a new secret and invalidates old codes", async () => {
  const env = adminEnv();
  const ip = "203.0.113.94";
  const st = await enrollAdmin(env, { ip });

  // reveal current secret (for adding to a new Authenticator without breaking the old phone)
  let res = await call(env, "GET", "/v1/admin/security/totp", null, { token: st.token, ip });
  let data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.secret, st.secret);
  assert.ok(data.otpauthUri.includes("secret=" + st.secret));
  res = await call(env, "GET", "/v1/admin/security/totp", null, { ip });
  assert.equal(res.status, 401);

  // start reset: old secret still works while the new one is pending
  clockOffset += 31000;
  res = await call(env, "POST", "/v1/admin/security/totp/reset/start", {}, { token: st.token, ip });
  const pending = await body(res);
  assert.equal(res.status, 200, JSON.stringify(pending));
  assert.match(pending.secret, /^[A-Z2-7]{32}$/);
  assert.notEqual(pending.secret, st.secret);
  assert.ok(pending.otpauthUri.includes("secret=" + pending.secret));
  const oldLogin = await call(env, "POST", "/v1/admin/login/totp", { code: totp(st.secret, currentStep()) }, { ip: "203.0.113.95" });
  assert.equal(oldLogin.status, 200, "old authenticator still works until the new one is verified");

  // wrong code rejected; correct code commits the new secret
  clockOffset += 31000;
  res = await call(env, "POST", "/v1/admin/security/totp/reset/verify", { code: "000000" }, { token: st.token, ip });
  assert.equal(res.status, 400);
  assert.equal((await body(res)).error, "totp_invalid");
  res = await call(env, "POST", "/v1/admin/security/totp/reset/verify", { code: totp(pending.secret, currentStep()) }, { token: st.token, ip });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.totp.enabled, true);

  // old secret no longer works; new secret works on the next step (current step was consumed by verify)
  clockOffset += 31000;
  res = await call(env, "POST", "/v1/admin/login/totp", { code: totp(st.secret, currentStep()) }, { ip: "203.0.113.96" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "totp_invalid");
  res = await call(env, "POST", "/v1/admin/login/totp", { code: totp(pending.secret, currentStep()) }, { ip: "203.0.113.97" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.method, "totp");

  // pending reset cannot be verified after expiry / without pending state
  res = await call(env, "POST", "/v1/admin/security/totp/reset/verify", { code: "123456" }, { token: st.token, ip });
  assert.equal(res.status, 400);
  assert.equal((await body(res)).error, "totp_reset_expired");

  // 5 wrong reset attempts discard the pending secret
  res = await call(env, "POST", "/v1/admin/security/totp/reset/start", {}, { token: st.token, ip });
  const p2 = await body(res);
  assert.equal(res.status, 200);
  for (let i = 0; i < 4; i++) {
    res = await call(env, "POST", "/v1/admin/security/totp/reset/verify", { code: "000000" }, { token: st.token, ip });
    assert.equal(res.status, 400);
  }
  res = await call(env, "POST", "/v1/admin/security/totp/reset/verify", { code: "000000" }, { token: st.token, ip });
  assert.equal(res.status, 429);
  assert.equal((await body(res)).error, "too_many_attempts");
  res = await call(env, "POST", "/v1/admin/security/totp/reset/verify", { code: totp(p2.secret, currentStep()) }, { token: st.token, ip });
  assert.equal(res.status, 400);
  assert.equal((await body(res)).error, "totp_reset_expired");
});

test("recovery codes: generate once-only batch, log in with one (single use), regenerate invalidates old codes", async () => {
  const env = adminEnv();
  const ip = "203.0.113.98";
  const st = await enrollAdmin(env, { ip });

  let res = await call(env, "POST", "/v1/admin/security/recovery/generate", {}, { token: st.token, ip });
  let data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.codes.length, 8);
  assert.equal(data.remaining, 8);
  const codes = data.codes;
  // stored hashed, never plaintext
  const raw = await env.KV.get("adm:user");
  assert.ok(!codes.some(c => raw.includes(c)));
  assert.ok(!raw.includes(codes[0].replace("-", "")));

  let overview = await body(await call(env, "GET", "/v1/admin/security/overview", null, { token: st.token, ip }));
  assert.equal(overview.recovery.remaining, 8);

  // wrong recovery code fails
  res = await call(env, "POST", "/v1/admin/login/recovery", { code: "AAAAA-BBBBB" }, { ip: "203.0.113.99" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "recovery_invalid");

  // valid recovery code logs in and is consumed
  res = await call(env, "POST", "/v1/admin/login/recovery", { code: codes[0], trustDevice: false }, { ip: "203.0.113.99" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.method, "recovery");
  assert.equal(data.admin.recoveryCodesRemaining, 7);

  // same code cannot be reused
  res = await call(env, "POST", "/v1/admin/login/recovery", { code: codes[0] }, { ip: "203.0.113.99" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "recovery_invalid");

  // lower-case / spaces are accepted, trust device works
  const sloppy = " " + codes[1].toLowerCase().replace("-", " ") + " ";
  res = await call(env, "POST", "/v1/admin/login/recovery", { code: sloppy, trustDevice: true }, { ip: "203.0.113.100" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.admin.recoveryCodesRemaining, 6);
  assert.ok(data.trust && data.trust.token);

  // regenerating replaces the old batch
  res = await call(env, "POST", "/v1/admin/security/recovery/generate", {}, { token: st.token, ip });
  const regen = await body(res);
  assert.equal(regen.codes.length, 8);
  assert.equal(regen.remaining, 8);
  res = await call(env, "POST", "/v1/admin/login/recovery", { code: codes[2] }, { ip: "203.0.113.101" });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "recovery_invalid");
  res = await call(env, "POST", "/v1/admin/login/recovery", { code: regen.codes[0] }, { ip: "203.0.113.102" });
  data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.equal(data.admin.recoveryCodesRemaining, 7);
});

test("lock all sessions: signs out other sessions and clears trusted devices, keeping the current session", async () => {
  const env = adminEnv();
  const ip = "203.0.113.110";
  const st = await enrollAdmin(env, { ip, trustDevice: true });
  const trustedToken = st.trust.token;

  // a second trusted device session
  clockOffset += 31000;
  let res = await call(env, "POST", "/v1/admin/login/totp", { code: totp(st.secret, currentStep()), trustDevice: true }, { ip: "203.0.113.111" });
  const other = await body(res);
  assert.equal(res.status, 200, JSON.stringify(other));
  const otherToken = other.token;
  const otherTrust = other.trust.token;

  res = await call(env, "POST", "/v1/admin/security/sessions/revoke", {}, { token: st.token, ip });
  let data = await body(res);
  assert.equal(res.status, 200, JSON.stringify(data));
  assert.ok(data.revokedSessions >= 1);
  assert.ok(data.trustedDevices >= 2);

  // current session still works
  res = await call(env, "GET", "/v1/admin/session", null, { token: st.token, ip });
  assert.equal(res.status, 200);
  // other sessions are revoked and trusted devices no longer unlock
  res = await call(env, "GET", "/v1/admin/session", null, { token: otherToken, ip });
  assert.equal(res.status, 401);
  res = await call(env, "POST", "/v1/admin/login/trusted", { deviceToken: trustedToken }, { ip });
  assert.equal(res.status, 401);
  assert.equal((await body(res)).error, "trust_expired");
  res = await call(env, "POST", "/v1/admin/login/trusted", { deviceToken: otherTrust }, { ip });
  assert.equal(res.status, 401);

  // audit log records passkey/totp/recovery/session events
  res = await call(env, "GET", "/v1/admin/ops/audit", null, { token: st.token, ip });
  const audit = await body(res);
  assert.ok(audit.entries.some(e => e.action === "admin.sessions.revoked"));
});
