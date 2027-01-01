/* Meera Foodi — profile change requests with admin approval.
 *
 * Customer routes (Bearer = verified login token from OTP/email/Google):
 *   GET  /v1/customer/profile            approved profile + latest change request
 *   POST /v1/customer/profile/request    submit/replace pending profile change {name, email?}
 *
 * Partner routes (merchant app uses its partner token; rider app uses its rider token):
 *   POST /v1/partner/profile             submit/replace pending shop profile change (merchant)
 *   POST /v1/rider/profile               submit/replace pending rider profile change (rider)
 *
 * Admin routes (super_admin session enforced by admin.mjs / partners.mjs):
 *   GET  /v1/admin/ops/profile-requests?status=pending|approved|rejected|all
 *   POST /v1/admin/ops/profile-requests/customer/decision   {id, decision: approve|reject, note}
 *   POST /v1/admin/ops/partners/<id>/profile-decision       {decision: approve|reject, note}
 *
 * Nothing changes for the user until an admin approves the request; the apps
 * read the approved profile on their next refresh.
 */

import { findCustomerBlock } from "./platform.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();
const VEHICLE_TYPES = ["bike", "cng", "car", "bicycle"];

function jres(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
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
function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function tokenSecret(env) {
  return (env && env.TOKEN_SECRET && String(env.TOKEN_SECRET).length >= 16) ? String(env.TOKEN_SECRET) : "meera-dev-only-token-secret";
}
async function hmac(env, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(tokenSecret(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))));
}
export async function verifyCustomerToken(env, token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  if (!safeEqual(await hmac(env, parts[0]), parts[1])) return null;
  try {
    const payload = JSON.parse(dec.decode(fromB64url(parts[0])));
    if (!payload) return null;
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    if (!["sms", "email", "google"].includes(String(payload.kind || ""))) return null;
    return payload;
  } catch (e) { return null; }
}
function bearer(req) {
  const m = /^Bearer\s+([A-Za-z0-9_\-.]+)$/.exec(req.headers.get("Authorization") || "");
  return m ? m[1] : "";
}
function randomHex(nBytes) {
  const b = new Uint8Array(nBytes);
  crypto.getRandomValues(b);
  let s = "";
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, "0");
  return s;
}
function cleanStr(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function validEmailLoose(v) {
  const e = String(v || "").trim().toLowerCase();
  return e.length <= 254 && /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(e) ? e : null;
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
async function kvGetJson(env, key) {
  try {
    const raw = await env.KV.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
async function kvPutJson(env, key, value) { await env.KV.put(key, JSON.stringify(value)); }
async function kvIndexRead(env, key) {
  const raw = await env.KV.get(key);
  if (raw === null || raw === undefined || raw === "") return null;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : null;
  } catch (e) { return null; }
}
async function kvIndexAdd(env, key, id) {
  if (!id) return;
  const cur = (await kvIndexRead(env, key)) || [];
  if (cur.includes(id)) return;
  cur.push(id);
  await env.KV.put(key, JSON.stringify(cur));
}

/* ------------------------------- customer -------------------------------- */
export function customerIdentity(payload) {
  const kind = String((payload && payload.kind) || "");
  if (kind === "sms" && payload.target) return "phone:" + payload.target;
  if (kind === "email" && payload.target) return "email:" + String(payload.target).toLowerCase();
  if (kind === "google" && payload.sub) return "google:" + payload.sub;
  return "";
}
function defaultCustomerProfile(payload) {
  const kind = String((payload && payload.kind) || "");
  if (kind === "sms") return { name: "", email: "", phone: String(payload.target || "") };
  if (kind === "email") return { name: "", email: String(payload.target || "").toLowerCase(), phone: "" };
  return { name: "", email: String(payload.email || "").toLowerCase(), phone: "" };
}
export function publicCustomerRequest(r) {
  if (!r) return null;
  return {
    id: r.id, status: r.status, changes: r.changes || {},
    requestedAt: r.requestedAt || 0, decidedAt: r.decidedAt || 0, note: r.note || ""
  };
}
function mergeCustomerProfile(base, saved) {
  if (!saved) return base;
  return {
    name: (saved.name || base.name || ""),
    email: (saved.email !== undefined ? saved.email : base.email || ""),
    phone: (saved.phone !== undefined ? saved.phone : base.phone || ""),
    updatedAt: saved.updatedAt || 0
  };
}
async function currentCustomerProfile(env, identity, payload) {
  const base = defaultCustomerProfile(payload || {});
  const saved = await kvGetJson(env, "cprof:" + identity);
  return mergeCustomerProfile(base, saved);
}
async function latestCustomerRequest(env, identity) {
  const id = await env.KV.get("creqidx:" + identity);
  if (!id) return null;
  return kvGetJson(env, "creq:" + id);
}
export async function handleCustomerProfileRoute(req, env, p, method) {
  if (!p.startsWith("/v1/customer/profile")) return null;
  const token = bearer(req);
  const payload = await verifyCustomerToken(env, token);
  const identity = customerIdentity(payload);
  if (!payload || !identity) return jres({ ok: false, error: "invalid_token" }, 401);
  const profile = await currentCustomerProfile(env, identity, payload);
  const blk = await findCustomerBlock(env, { identity, phone: profile.phone || (identity.indexOf("phone:") === 0 ? identity.slice(6) : "") });
  if (blk) return jres({ ok: false, error: "account_suspended", accountStatus: blk.type || "suspended" }, 403);

  if (method === "GET" && p === "/v1/customer/profile") {
    return jres({
      ok: true,
      profile,
      request: publicCustomerRequest(await latestCustomerRequest(env, identity))
    });
  }
  if (method === "POST" && p === "/v1/customer/profile/request") {
    const parsed = await readJsonLimited(req, 8 * 1024);
    if (parsed.error) return jres({ ok: false, error: parsed.error }, parsed.error === "payload_too_large" ? 413 : 400);
    const raw = parsed.data.changes && typeof parsed.data.changes === "object" ? parsed.data.changes : parsed.data;
    const current = await currentCustomerProfile(env, identity, payload);
    const changes = {};
    const issues = [];
    if ("name" in raw) {
      const name = cleanStr(raw.name, 60);
      if (name.length < 2) issues.push({ field: "name", code: "required" });
      else if (name !== (current.name || "")) changes.name = name;
    }
    if ("email" in raw) {
      const rawEmail = String(raw.email == null ? "" : raw.email).trim().toLowerCase();
      const email = rawEmail ? validEmailLoose(rawEmail) : "";
      if (rawEmail && !email) issues.push({ field: "email", code: "invalid_email" });
      else if ((email || "") !== (current.email || "")) changes.email = email || "";
    }
    if (issues.length) return jres({ ok: false, error: "invalid_profile", issues }, 400);
    if (!Object.keys(changes).length) return jres({ ok: false, error: "no_changes" }, 400);
    const now = Date.now();
    const rec = {
      id: "CP-" + randomHex(5).toUpperCase(),
      kind: "customer", identity, changes,
      base: { name: current.name || "", email: current.email || "", phone: current.phone || "" },
      status: "pending", requestedAt: now, decidedAt: 0, decidedBy: "", note: ""
    };
    await kvPutJson(env, "creq:" + rec.id, rec);
    await env.KV.put("creqidx:" + identity, rec.id);
    await kvIndexAdd(env, "creqs:all", rec.id);
    return jres({
      ok: true,
      profile: current,
      request: publicCustomerRequest(rec)
    });
  }
  return jres({ ok: false, error: "not_found" }, 404);
}

/** Admin list of recent customer profile requests (newest first). */
export async function adminCustomerProfileRequests(env, status) {
  const ids = (await kvIndexRead(env, "creqs:all")) || [];
  const out = [];
  for (const id of ids.slice().reverse()) {
    const r = await kvGetJson(env, "creq:" + id);
    if (!r) continue;
    if (status && status !== "all" && r.status !== status) continue;
    const saved = await kvGetJson(env, "cprof:" + r.identity);
    const current = mergeCustomerProfile(r.base || { name: "", email: "", phone: "" }, saved);
    out.push({
      id: r.id, kind: "customer", partnerId: "",
      name: current.name || "", account: r.identity,
      status: r.status, changes: r.changes || {},
      current: { name: current.name || "", email: current.email || "" },
      requestedAt: r.requestedAt || 0, decidedAt: r.decidedAt || 0, note: r.note || ""
    });
  }
  return out;
}

/** Admin decision for a customer profile request. */
export async function decideCustomerProfile(env, req, by) {
  const parsed = await readJsonLimited(req, 8 * 1024);
  if (parsed.error) return jres({ ok: false, error: parsed.error }, 400);
  const id = cleanStr(parsed.data.id, 24);
  const decision = String(parsed.data.decision || "");
  const note = cleanStr(parsed.data.note, 300);
  if (!/^CP-[A-F0-9]{10}$/.test(id)) return jres({ ok: false, error: "not_found" }, 404);
  if (!["approve", "reject"].includes(decision)) return jres({ ok: false, error: "invalid_decision" }, 400);
  if (decision === "reject" && note.length < 2) return jres({ ok: false, error: "note_required" }, 400);
  const r = await kvGetJson(env, "creq:" + id);
  if (!r) return jres({ ok: false, error: "not_found" }, 404);
  if (r.status !== "pending") return jres({ ok: false, error: "already_decided" }, 409);
  const now = Date.now();
  if (decision === "approve") {
    const saved = await kvGetJson(env, "cprof:" + r.identity);
    const cur = mergeCustomerProfile(r.base || { name: "", email: "", phone: "" }, saved);
    const next = {
      name: r.changes && r.changes.name !== undefined ? r.changes.name : (cur.name || ""),
      email: r.changes && r.changes.email !== undefined ? r.changes.email : (cur.email || ""),
      phone: cur.phone || "",
      updatedAt: now
    };
    await kvPutJson(env, "cprof:" + r.identity, next);
    r.status = "approved";
  } else {
    r.status = "rejected";
  }
  r.decidedAt = now;
  r.decidedBy = by || "admin";
  r.note = note;
  await kvPutJson(env, "creq:" + r.id, r);
  return jres({ ok: true, request: publicCustomerRequest(r) });
}

/* ------------------------------- partners -------------------------------- */
export function publicPartnerProfileRequest(r) {
  if (!r || typeof r !== "object") return null;
  return {
    id: String(r.id || ""), status: String(r.status || "pending"),
    changes: r.changes && typeof r.changes === "object" ? r.changes : {},
    requestedAt: r.requestedAt || 0, decidedAt: r.decidedAt || 0, note: r.note || ""
  };
}
/** Allowed self-service fields, per partner type. Phone, NID, documents and payout account stay locked. */
export function normalizePartnerProfileChanges(type, raw, fees) {
  raw = raw && typeof raw === "object" ? raw : {};
  const out = {};
  const issues = [];
  function text(key, max, min, opts) {
    if (!(key in raw)) return;
    let v;
    if (opts && opts.upper) v = cleanStr(raw[key], max).toUpperCase();
    else if (opts && opts.lower) v = cleanStr(raw[key], max).toLowerCase();
    else v = cleanStr(raw[key], max);
    if (v.length < min) issues.push({ field: key, code: "required" });
    else out[key] = v;
  }
  if (type === "merchant") {
    text("ownerName", 60, 2);
    text("shopName", 60, 2);
    if ("category" in raw) {
      const cat = cleanStr(raw.category, 24).toLowerCase();
      if (!fees || !fees.merchant || !fees.merchant.categories.some(c => c.id === cat)) issues.push({ field: "category", code: "required" });
      else out.category = cat;
    }
    text("addressLine", 180, 6);
  } else if (type === "rider") {
    text("fullName", 60, 2);
    if ("vehicleType" in raw) {
      const v = cleanStr(raw.vehicleType, 12).toLowerCase();
      if (!VEHICLE_TYPES.includes(v)) issues.push({ field: "vehicleType", code: "required" });
      else out.vehicleType = v;
    }
    text("vehicleModel", 40, 2);
    text("vehicleReg", 24, 4, { upper: true });
    text("licenceNumber", 30, 5, { upper: true });
  }
  if ("email" in raw) {
    const rawEmail = String(raw.email == null ? "" : raw.email).trim().toLowerCase();
    const email = rawEmail ? validEmailLoose(rawEmail) : "";
    if (rawEmail && !email) issues.push({ field: "email", code: "invalid_email" });
    else out.email = email || "";
  }
  return { changes: out, issues };
}
function currentPartnerProfileFields(type, data) {
  const d = data || {};
  if (type === "merchant") {
    return {
      ownerName: d.ownerName || "", shopName: d.shopName || "",
      email: d.email || "", category: d.category || "",
      addressLine: (d.presentAddress && d.presentAddress.line) || ""
    };
  }
  return {
    fullName: d.fullName || "", email: d.email || "",
    vehicleType: d.vehicleType || "", vehicleModel: d.vehicleModel || "",
    vehicleReg: d.vehicleReg || "", licenceNumber: d.licenceNumber || ""
  };
}
/** Stores a pending profile change request on the partner application. Does not apply it. */
export async function submitPartnerProfileChange(env, req, app, fees) {
  const parsed = await readJsonLimited(req, 8 * 1024);
  if (parsed.error) return { ok: false, status: parsed.error === "payload_too_large" ? 413 : 400, error: parsed.error };
  const raw = parsed.data.changes && typeof parsed.data.changes === "object" ? parsed.data.changes : parsed.data;
  const { changes, issues } = normalizePartnerProfileChanges(app.type, raw, fees);
  if (issues.length) return { ok: false, status: 400, error: "invalid_profile", issues };
  const current = currentPartnerProfileFields(app.type, app.data);
  const diff = {};
  for (const key of Object.keys(changes)) {
    if (changes[key] !== (current[key] || "")) diff[key] = changes[key];
  }
  if (!Object.keys(diff).length) return { ok: false, status: 400, error: "no_changes" };
  const now = Date.now();
  app.profileRequest = {
    id: "PR-" + randomHex(5).toUpperCase(),
    status: "pending", changes: diff,
    requestedAt: now, decidedAt: 0, decidedBy: "", note: ""
  };
  await kvPutJson(env, "papp:" + app.id, app);
  return { ok: true, app, profileRequest: publicPartnerProfileRequest(app.profileRequest) };
}

/* ------------------------------ admin list ------------------------------- */
/** List customer + partner profile change requests newest first for the admin console. */
export async function adminPartnerProfileRequests(apps, status) {
  const out = [];
  for (const a of apps || []) {
    const pr = a && a.profileRequest;
    if (!pr) continue;
    if (status && status !== "all" && pr.status !== status) continue;
    const current = currentPartnerProfileFields(a.type, a.data);
    out.push({
      id: pr.id || ("PR-" + a.id), kind: a.type, partnerId: a.id,
      name: a.type === "merchant" ? (a.data.shopName || "") : (a.data.fullName || ""),
      account: (a.data && (a.data.phone || a.data.email)) || "",
      status: pr.status || "pending", changes: pr.changes || {},
      current, requestedAt: pr.requestedAt || 0,
      decidedAt: pr.decidedAt || 0, note: pr.note || ""
    });
  }
  return out;
}
