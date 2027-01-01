/* Meera Foodi — admin platform control center (settings, feature flags,
 * payment control panel, customer accounts, admin booking actions).
 *
 * Admin routes (super_admin session enforced by admin.mjs):
 *   GET  /v1/admin/ops/settings
 *   PUT  /v1/admin/ops/settings
 *   GET  /v1/admin/ops/customers?q=
 *   GET  /v1/admin/ops/customers/detail?key=
 *   POST /v1/admin/ops/customers/account   {keys:[...], action: suspend|activate|delete, reason, confirm}
 *   POST /v1/admin/ops/customers/edit      {keys, profile:{name, phone, email}, note}
 *   POST /v1/admin/ops/customers/notify    {keys, phone, title, text, kind}
 *   POST /v1/admin/ops/customers/notify/reset {keys, phone}
 *   GET  /v1/admin/ops/people?type=&status=&q=       unified customers/riders/merchants directory
 *   GET  /v1/admin/ops/people/detail?type=&key=      full profile bundle + timeline
 *   POST /v1/admin/ops/people/bulk                   bulk suspend/activate/delete/approve
 *   GET  /v1/admin/ops/search?q=                     global search
 *   GET  /v1/admin/ops/export?type=                  CSV export
 *   GET  /v1/admin/ops/payments/log                  cash collection log
 *   POST /v1/admin/ops/bookings/<id>/cancel|message
 */

import {
  jres, readJsonLimited, cleanStr, kvListSafe, kvGetJson, kvPutJson, kvIndexAdd, kvIndexRemove,
  adminCancelBooking, adminMessageBookingCustomer, adminEditBooking, adminAssignBooking, ledgerEntries, activeRecordFor, clearActive,
  dayStartBst, kvIndexRead
} from "./bookings.mjs";
import {
  getSettings, saveSettings, adminSettingsView,
  putCustomerBlock, removeCustomerBlock, getCustomerBlock,
  getPartnerOverride
} from "./platform.mjs";
import { partnerTimeline, buildPartnerDetail, partnerAccountAction, restorePartner } from "./partners.mjs";
import { pushNotification } from "./engagement.mjs";
import { sendRiderPush } from "./push.mjs";
import { getStoreState } from "./store_state.mjs";
import { getCoupons } from "./coupons.mjs";
function errRes(error, status) {
  return jres({ ok: false, error }, status || 400);
}
function adminIdOf(ctx) {
  return (ctx && ctx.auth && ctx.auth.admin && ctx.auth.admin.id) || "admin";
}
async function getJson(env, key) {
  try {
    const raw = await env.KV.get(key);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? v : null;
  } catch (e) { return null; }
}
async function readMany(env, keys) {
  const out = [];
  const list = keys.slice();
  for (let i = 0; i < list.length; i += 25) {
    const batch = list.slice(i, i + 25);
    const vals = await Promise.all(batch.map((k) => getJson(env, k)));
    for (let j = 0; j < batch.length; j++) out.push({ key: batch[j], val: vals[j] });
  }
  return out;
}
function normPhone(raw) {
  const d = String(raw == null ? "" : raw).replace(/[^\d+]/g, "");
  if (/^01[3-9]\d{8}$/.test(d)) return "+88" + d;
  if (/^8801[3-9]\d{8}$/.test(d)) return "+" + d;
  return d;
}
function normKey(raw) {
  const k = cleanStr(raw, 140).toLowerCase();
  if (!/^(phone|email|google):[^\s]{3,130}$/.test(k)) return "";
  return k;
}

/* ------------------------------- settings -------------------------------- */
async function putSettings(env, req, ctx) {
  const parsed = await readJsonLimited(req, 32 * 1024);
  if (parsed.error) return errRes(parsed.error, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const input = body.settings && typeof body.settings === "object" ? body.settings : body;
  const known = ["maintenance", "maintenanceMessage", "notice", "supportPhone", "supportEmail", "features", "payments", "pricing"];
  const present = known.filter((k) => input[k] !== undefined);
  if (!present.length) return errRes("empty_settings");
  if (input.payments && typeof input.payments === "object" && input.payments.online === true) {
    /* Honest guard: online gateway charging is not wired into checkout yet.
     * Online can only be enabled once a provider is actually integrated. */
    return errRes("online_payment_not_integrated", 409);
  }
  const saved = await saveSettings(env, input, adminIdOf(ctx));
  const detail = { sections: present };
  if (input.features && typeof input.features === "object") detail.features = saved.features;
  if (input.payments && typeof input.payments === "object") {
    detail.payments = { cash: saved.payments.cash, online: saved.payments.online, methods: saved.payments.methods, provider: saved.payments.provider, mode: saved.payments.mode, secretKeySet: !!saved.payments.secretKey };
  }
  if (ctx && typeof ctx.log === "function") { try { await ctx.log("settings.updated", detail); } catch (e) {} }
  return jres({ ok: true, settings: adminSettingsView(saved) });
}

/* ------------------------------- customers ------------------------------- */
function canonicalOf(identity, phone) {
  if (phone) return "phone:" + phone;
  return identity;
}

async function collectCustomers(env) {
  let listLimited = false;
  const [profKeys, blockKeys, creqKeys, orderKeys, bookKeys] = await Promise.all([
    kvListSafe(env, "cprof:", 400),
    kvListSafe(env, "cblock:", 400),
    kvListSafe(env, "creq:", 200),
    kvListSafe(env, "order:", 400),
    kvListSafe(env, "book:", 400)
  ]);
  if (profKeys === null || blockKeys === null || orderKeys === null || bookKeys === null) listLimited = true;

  const entries = new Map();
  function ensure(canonical, seed) {
    let e = entries.get(canonical);
    if (!e) {
      e = {
        key: canonical, phone: "", name: "", email: "", keys: [],
        hasProfile: false, blocked: null, orders: 0, bookings: 0, lastAt: 0,
        profiles: {}, requests: 0, orderRows: [], bookingRows: [], notifyKeys: []
      };
      entries.set(canonical, e);
    }
    if (seed) {
      if (seed.phone && !e.phone) e.phone = seed.phone;
      if (seed.name && !e.name) e.name = seed.name;
      if (seed.email && !e.email) e.email = seed.email;
    }
    return e;
  }
  function addKey(e, k) {
    const kk = normKey(k);
    if (kk && !e.keys.includes(kk)) e.keys.push(kk);
  }

  const profReads = await readMany(env, (profKeys || []).map((k) => k));
  for (const { key, val } of profReads) {
    if (!val) continue;
    const identity = key.slice("cprof:".length);
    const phone = normPhone(val.phone || (identity.indexOf("phone:") === 0 ? identity.slice(6) : ""));
    const canonical = canonicalOf(identity.toLowerCase(), phone);
    const e = ensure(canonical, { phone, name: val.name || "", email: val.email || "" });
    e.hasProfile = true;
    addKey(e, identity);
    if (phone) addKey(e, "phone:" + phone);
    if (val.email) addKey(e, "email:" + String(val.email).toLowerCase());
    e.profiles[identity] = { name: val.name || "", email: val.email || "", phone: val.phone || phone, updatedAt: val.updatedAt || 0 };
    e.lastAt = Math.max(e.lastAt, Number(val.updatedAt) || 0);
  }

  const creqReads = await readMany(env, (creqKeys || []).map((k) => k));
  for (const { val } of creqReads) {
    if (!val || val.kind !== "customer") continue;
    const identity = String(val.identity || "").toLowerCase();
    if (!identity) continue;
    const base = val.base || {};
    const phone = normPhone(base.phone || (identity.indexOf("phone:") === 0 ? identity.slice(6) : ""));
    const canonical = canonicalOf(identity, phone);
    const e = ensure(canonical, { phone, name: base.name || "", email: base.email || "" });
    addKey(e, identity);
    if (phone) addKey(e, "phone:" + phone);
    if (base.email) addKey(e, "email:" + String(base.email).toLowerCase());
    e.requests += 1;
    e.lastAt = Math.max(e.lastAt, Number(val.requestedAt) || 0);
  }

  const orderReads = await readMany(env, (orderKeys || []).map((k) => k));
  for (const { key, val } of orderReads) {
    if (!val) continue;
    const c = val.customer || {};
    const phone = normPhone(c.phone || "");
    if (!phone && !c.name) continue;
    const canonical = phone ? "phone:" + phone : "order:" + key;
    const e = ensure(canonical, { phone, name: c.name || "" });
    if (phone) addKey(e, "phone:" + phone);
    if (val.notifyKey && !e.notifyKeys.includes(val.notifyKey)) e.notifyKeys.push(val.notifyKey);
    e.orders += 1;
    const at = Number(val.createdAt) || 0;
    e.lastAt = Math.max(e.lastAt, at);
    if (e.orderRows.length < 60) {
      e.orderRows.push({
        id: val.id, kind: "order", service: val.store ? val.store.service : "", storeName: val.store ? (val.store.en || val.store.name || "") : "",
        status: val.status, total: Number(val.total) || 0, createdAt: at, updatedAt: Number(val.updatedAt) || at,
        riderId: val.riderId || "", merchantStatus: val.merchantStatus || ""
      });
    }
  }

  const bookReads = await readMany(env, (bookKeys || []).map((k) => k));
  for (const { key, val } of bookReads) {
    if (!val) continue;
    const c = val.customer || {};
    const phone = normPhone(c.phone || "");
    if (!phone && !c.name) continue;
    const canonical = phone ? "phone:" + phone : "book:" + key;
    const e = ensure(canonical, { phone, name: c.name || "" });
    if (phone) addKey(e, "phone:" + phone);
    if (val.notifyKey && !e.notifyKeys.includes(val.notifyKey)) e.notifyKeys.push(val.notifyKey);
    e.bookings += 1;
    const at = Number(val.createdAt) || 0;
    e.lastAt = Math.max(e.lastAt, at);
    if (e.bookingRows.length < 60) {
      e.bookingRows.push({
        id: val.id, kind: val.kind, service: val.service, status: val.status,
        fare: Number(val.fare) || 0, createdAt: at, updatedAt: Number(val.updatedAt) || at,
        riderId: val.riderId || ""
      });
    }
  }

  const blockReads = await readMany(env, (blockKeys || []).map((k) => k));
  for (const { key, val } of blockReads) {
    if (!val) continue;
    const identity = key.slice("cblock:".length).toLowerCase();
    const phone = identity.indexOf("phone:") === 0 ? normPhone(identity.slice(6)) : "";
    const canonical = phone ? "phone:" + phone : identity;
    const e = ensure(canonical, { phone, name: val.name || "", email: val.email || "" });
    addKey(e, identity);
    if (phone) addKey(e, "phone:" + phone);
    const rec = { type: val.type || "suspended", reason: val.reason || "", at: val.at || 0, by: val.by || "" };
    /* Deleted is the strongest state; keep it if several identities are blocked. */
    if (!e.blocked || e.blocked.type !== "deleted") e.blocked = rec;
    e.lastAt = Math.max(e.lastAt, Number(val.at) || 0);
  }

  return { entries: Array.from(entries.values()), listLimited };
}

function publicCustomer(e, detail) {
  const out = {
    key: e.key,
    phone: e.phone,
    name: e.name,
    email: e.email,
    keys: e.keys.slice(),
    hasProfile: e.hasProfile,
    blocked: e.blocked ? { type: e.blocked.type, reason: e.blocked.reason, at: e.blocked.at, by: e.blocked.by } : null,
    orders: e.orders,
    bookings: e.bookings,
    requests: e.requests,
    lastAt: e.lastAt
  };
  if (detail) {
    out.profiles = e.profiles;
    out.orderRows = e.orderRows.slice().sort((a, b) => b.createdAt - a.createdAt);
    out.bookingRows = e.bookingRows.slice().sort((a, b) => b.createdAt - a.createdAt);
    out.devices = e.notifyKeys.length;
  }
  return out;
}

async function listCustomers(env, url) {
  const q = cleanStr(url.searchParams.get("q"), 60).toLowerCase();
  const { entries, listLimited } = await collectCustomers(env);
  let out = entries.map((e) => publicCustomer(e, false));
  if (q) {
    out = out.filter((c) =>
      (c.phone || "").includes(q) ||
      (c.name || "").toLowerCase().includes(q) ||
      (c.email || "").toLowerCase().includes(q) ||
      (c.key || "").toLowerCase().includes(q)
    );
  }
  out.sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  return jres({ ok: true, customers: out.slice(0, 200), total: out.length, listLimited });
}

async function customerDetail(env, url) {
  const rawKey = cleanStr(url.searchParams.get("key"), 140).toLowerCase();
  if (!rawKey) return errRes("key_required");
  const { entries } = await collectCustomers(env);
  const wanted = entries.find((e) =>
    e.key.toLowerCase() === rawKey ||
    e.keys.some((k) => k.toLowerCase() === rawKey) ||
    (e.phone && ("phone:" + e.phone) === rawKey)
  );
  if (!wanted) return errRes("not_found", 404);
  const blocks = [];
  for (const k of wanted.keys.concat(wanted.key)) {
    const b = await getCustomerBlock(env, k);
    if (b) blocks.push(b);
  }
  const out = publicCustomer(wanted, true);
  out.blocks = blocks;
  out.notes = (await getJson(env, "cnotes:" + wanted.key)) || [];
  const reqs = [];
  for (const k of wanted.keys.concat(wanted.key)) {
    try {
      const reqId = await env.KV.get("creqidx:" + k);
      if (reqId) { const r = await getJson(env, "creq:" + reqId); if (r) reqs.push(r); }
    } catch (e) {}
  }
  out.profileRequests = reqs;
  out.timeline = await customerTimeline(env, wanted);
  return jres({ ok: true, customer: out });
}

async function customerTimeline(env, entry) {
  const out = [];
  const keyset = new Set([entry.key].concat(entry.keys || []).map((x) => String(x).toLowerCase()));
  const phoneDigits = String(entry.phone || "").replace(/\D/g, "");
  try {
    const audKeys = await kvListSafe(env, "adm:aud:", 600);
    for (const k of audKeys || []) {
      const rec = await kvGetJson(env, k);
      if (!rec || !rec.detail || typeof rec.detail !== "object") continue;
      const d = rec.detail;
      const dk = Array.isArray(d.keys) ? d.keys.map((x) => String(x).toLowerCase()) : [];
      const match = dk.some((x) => keyset.has(x)) || (phoneDigits && (String(d.phone || "").replace(/\D/g, "") === phoneDigits || dk.some((x) => x.replace(/\D/g, "").endsWith(phoneDigits))));
      if (!match) continue;
      out.push({ at: rec.at || 0, kind: "audit", title: rec.action || "audit", detail: JSON.stringify(d).slice(0, 240), by: rec.adminId || "" });
    }
  } catch (e) {}
  for (const r of entry.orderRows || []) out.push({ at: r.updatedAt || r.createdAt || 0, kind: "order", title: "Order " + r.id + " · " + r.status, detail: (r.storeName || "") + " · ৳" + (Number(r.total) || 0) });
  for (const r of entry.bookingRows || []) out.push({ at: r.updatedAt || r.createdAt || 0, kind: "booking", title: (r.kind === "ride" ? "Ride " : "Parcel ") + r.id + " · " + r.status, detail: "৳" + (Number(r.fare) || 0) });
  try { for (const n of (await getJson(env, "cnotes:" + entry.key)) || []) out.push({ at: n.at || 0, kind: "note", title: n.title || "Admin note", detail: n.text || "", by: n.by || "" }); } catch (e) {}
  out.sort((a, b) => (b.at || 0) - (a.at || 0));
  return out.slice(0, 120);
}

function confirmOk(input, keys, phone, extra) {
  const v = cleanStr(input, 80).toUpperCase();
  if (!v) return false;
  if (extra && v === String(extra).toUpperCase()) return true;
  if (phone && v === String(phone).toUpperCase()) return true;
  for (const k of keys || []) if (v === String(k).toUpperCase()) return true;
  return false;
}
async function restoreCustomerSnapshot(env, block) {
  const snap = block && block.snapshot;
  if (!snap || typeof snap !== "object") return { profiles: 0, requests: 0 };
  const now = Date.now();
  let profiles = 0, requests = 0;
  for (const p of (Array.isArray(snap.profiles) ? snap.profiles : [])) {
    if (!p || !p.key) continue;
    if (await getJson(env, "cprof:" + p.key)) continue;
    if (p.val) { await env.KV.put("cprof:" + p.key, JSON.stringify(p.val)); profiles += 1; }
  }
  for (const r of (Array.isArray(snap.requests) ? snap.requests : [])) {
    if (!r || !r.rec || !r.rec.id) continue;
    if (await getJson(env, "creq:" + r.rec.id)) continue;
    await env.KV.put("creq:" + r.rec.id, JSON.stringify(r.rec));
    if (r.idxKey) { try { await env.KV.put(r.idxKey, r.rec.id); } catch (e) {} }
    try { await kvIndexAdd(env, "creqs:all", r.rec.id); } catch (e) {}
    requests += 1;
  }
  return { profiles, requests };
}
async function customerAccount(env, req, ctx) {
  const parsed = await readJsonLimited(req, 32 * 1024);
  if (parsed.error) return errRes(parsed.error, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const action = String(body.action || "");
  if (!["suspend", "activate", "delete"].includes(action)) return errRes("invalid_action");
  const reason = cleanStr(body.reason, 300);
  if ((action === "suspend" || action === "delete") && reason.length < 2) return errRes("reason_required");
  const keys = [];
  const rawKeys = Array.isArray(body.keys) ? body.keys.slice(0, 10) : [];
  for (const raw of rawKeys) {
    const k = normKey(raw);
    if (k && !keys.includes(k)) keys.push(k);
  }
  const phone = normPhone(body.phone);
  if (phone && !keys.includes("phone:" + phone)) keys.push("phone:" + phone);
  if (!keys.length) return errRes("keys_required");
  if ((action === "suspend" || action === "delete") && !confirmOk(body.confirm, keys, phone, "DELETE")) {
    return jres({ ok: false, error: "confirm_required", expected: keys[0] }, 400);
  }
  const name = cleanStr(body.name, 60);
  const email = cleanStr(body.email, 120);
  const now = Date.now();
  const by = adminIdOf(ctx);

  if (action === "suspend") {
    for (const k of keys) {
      await putCustomerBlock(env, k, { type: "suspended", reason, at: now, by, name, email, phone });
    }
    const suspendedEntry = await resolveCustomerEntry(env, keys[0], phone);
    if (suspendedEntry) {
      for (const nk of suspendedEntry.notifyKeys || []) { try { await pushNotification(env, nk, { title: "Account suspended", body: "Your account was suspended: " + reason, kind: "admin", ref: suspendedEntry.key }); } catch (e) {} }
      await appendCustomerNote(env, suspendedEntry.key, { at: now, by, kind: "suspend", title: "Account suspended", text: reason });
    }
    if (ctx && typeof ctx.log === "function") { try { await ctx.log("customer.suspended", { keys, reason }); } catch (e) {} }
    return jres({ ok: true, action: "suspend", keys, blocked: true });
  }
  if (action === "activate") {
    let restoredProfiles = 0, restoredRequests = 0, wasDeleted = false;
    for (const k of keys) {
      const existing = await getCustomerBlock(env, k);
      if (existing && existing.type === "deleted") {
        wasDeleted = true;
        const r = await restoreCustomerSnapshot(env, existing);
        restoredProfiles += r.profiles; restoredRequests += r.requests;
      }
    }
    for (const k of keys) await removeCustomerBlock(env, k);
    if (phone) await removeCustomerBlock(env, "phone:" + phone);
    const activeEntry = await resolveCustomerEntry(env, keys[0], phone);
    if (activeEntry) {
      await appendCustomerNote(env, activeEntry.key, { at: now, by, kind: "restore", title: wasDeleted ? "Account restored" : "Account reactivated", text: reason || "reactivated by admin" });
      for (const nk of activeEntry.notifyKeys || []) { try { await pushNotification(env, nk, { title: "Account reactivated", body: "Your account is active again.", kind: "admin", ref: activeEntry.key }); } catch (e) {} }
    }
    if (ctx && typeof ctx.log === "function") { try { await ctx.log(wasDeleted ? "customer.restored" : "customer.activated", { keys, restoredProfiles, restoredRequests }); } catch (e) {} }
    return jres({ ok: true, action: "activate", keys, blocked: false, restored: wasDeleted, restoredProfiles, restoredRequests });
  }
  /* Permanent delete: snapshot then block the identities from logging in or
   * registering again, remove saved profiles and pending profile-change
   * requests, and keep past orders / bookings as financial history. The
   * snapshot inside the block lets an admin restore the account later. */
  let removedProfiles = 0, removedRequests = 0;
  for (const k of keys) {
    const profiles = [], requests = [];
    const pv = await getJson(env, "cprof:" + k);
    if (pv) { profiles.push({ key: k, val: pv }); await env.KV.delete("cprof:" + k); removedProfiles += 1; }
    try {
      const reqId = await env.KV.get("creqidx:" + k);
      if (reqId) {
        const rec = await getJson(env, "creq:" + reqId);
        if (rec) requests.push({ rec, idxKey: "creqidx:" + k });
        await env.KV.delete("creq:" + reqId);
        await env.KV.delete("creqidx:" + k);
        removedRequests += 1;
      }
    } catch (e) {}
    await putCustomerBlock(env, k, { type: "deleted", reason, at: now, by, name, email, phone, snapshot: { profiles, requests } });
  }
  const deletedEntry = await resolveCustomerEntry(env, keys[0], phone);
  if (deletedEntry) {
    for (const nk of deletedEntry.notifyKeys || []) { try { await pushNotification(env, nk, { title: "Account deleted", body: "Your account was permanently deleted: " + reason, kind: "admin", ref: deletedEntry.key }); } catch (e) {} }
  }
  if (ctx && typeof ctx.log === "function") { try { await ctx.log("customer.deleted", { keys, reason, removedProfiles, removedRequests }); } catch (e) {} }
  return jres({ ok: true, action: "delete", keys, blocked: true, deleted: true, removedProfiles, removedRequests });
}


/* ----------------------- customer admin edits / notes -------------------- */
async function appendCustomerNote(env, key, rec) {
  try {
    let list = (await getJson(env, "cnotes:" + key)) || [];
    if (!Array.isArray(list)) list = [];
    list = list.concat([rec]).slice(-80);
    await env.KV.put("cnotes:" + key, JSON.stringify(list));
  } catch (e) {}
}
async function resolveCustomerEntry(env, rawKey, phoneRaw) {
  const raw = cleanStr(rawKey, 140).toLowerCase();
  const phone = normPhone(phoneRaw || (raw.indexOf("phone:") === 0 ? raw.slice(6) : raw));
  const { entries } = await collectCustomers(env);
  return entries.find((e) =>
    (raw && (e.key.toLowerCase() === raw || e.keys.some((k) => k.toLowerCase() === raw))) ||
    (phone && e.phone === phone)
  ) || null;
}
function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || "")); }

async function customerEdit(env, req, ctx) {
  const parsed = await readJsonLimited(req, 32 * 1024);
  if (parsed.error) return errRes(parsed.error, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const rawKey = (Array.isArray(body.keys) && body.keys[0]) || body.key || body.phone || "";
  const entry = await resolveCustomerEntry(env, rawKey, body.phone);
  if (!entry) return errRes("not_found", 404);
  const prof = body.profile && typeof body.profile === "object" ? body.profile : body;
  const name = cleanStr(prof.name !== undefined ? prof.name : entry.name, 60);
  const phoneInput = prof.phone !== undefined ? prof.phone : entry.phone;
  const phone = phoneInput ? normPhone(phoneInput) : "";
  const emailInput = prof.email !== undefined ? prof.email : entry.email;
  const email = cleanStr(emailInput, 120).toLowerCase();
  const note = cleanStr(body.note || body.reason, 240);
  if (name.length < 2 && phone.length < 5) return errRes("name_required");
  if (phone && !/^\+\d{8,15}$/.test(phone)) return errRes("invalid_phone");
  if (email && !validEmail(email)) return errRes("invalid_email");
  if (!phone && !email) return errRes("phone_required");
  const oldPhone = entry.phone || "";
  const oldEmail = String(entry.email || "").toLowerCase();
  const phoneChanged = phone !== oldPhone;
  const emailChanged = email !== oldEmail;
  if ((phoneChanged || emailChanged) && note.length < 2) return errRes("note_required");
  const by = adminIdOf(ctx);
  if (phoneChanged && phone) {
    const { entries } = await collectCustomers(env);
    const clash = entries.find((e) => e !== entry && e.phone === phone);
    if (clash) return errRes("phone_in_use", 409);
  }
  if (emailChanged && email) {
    const { entries } = await collectCustomers(env);
    const clash = entries.find((e) => e !== entry && String(e.email || "").toLowerCase() === email);
    if (clash) return errRes("email_in_use", 409);
  }
  const now = Date.now();
  /* Rewrite every saved profile copy and move phone:/email: identity keys. */
  let profiles = 0;
  const allKeys = Array.from(new Set([entry.key].concat(entry.keys || [])));
  for (const idk of allKeys) {
    const old = await getJson(env, "cprof:" + idk);
    if (!old) continue;
    const next = Object.assign({}, old, { name: name || old.name || "", phone: phone || old.phone || "", email: email || old.email || "", updatedAt: now, updatedBy: by });
    let targetKey = idk;
    if (idk.indexOf("phone:") === 0 && phoneChanged) targetKey = "phone:" + phone;
    if (idk.indexOf("email:") === 0 && emailChanged) targetKey = "email:" + email;
    if (targetKey !== idk) { try { await env.KV.delete("cprof:" + idk); } catch (e) {} }
    await env.KV.put("cprof:" + targetKey, JSON.stringify(next));
    profiles += 1;
  }
  if (!phone && !profiles) {
    await env.KV.put("cprof:" + (email ? "email:" + email : entry.key), JSON.stringify({ name, phone, email, updatedAt: now, updatedBy: by, adminEdited: true }));
    profiles = 1;
  } else if (phone && !profiles) {
    await env.KV.put("cprof:phone:" + phone, JSON.stringify({ name, phone, email, updatedAt: now, updatedBy: by, adminEdited: true }));
    profiles = 1;
  } else if (phone) {
    const hasNewPhoneProfile = await getJson(env, "cprof:phone:" + phone);
    if (!hasNewPhoneProfile) {
      const fallback = await getJson(env, "cprof:" + entry.key);
      const next = Object.assign({ name, phone, email, updatedAt: now, updatedBy: by }, fallback || {});
      next.name = name || next.name || ""; next.phone = phone; next.email = email || next.email || "";
      await env.KV.put("cprof:phone:" + phone, JSON.stringify(next));
    }
  }
  /* Carry blocks/suspensions over to the new phone/email identity. */
  for (const k of allKeys) {
    const blk = await getCustomerBlock(env, k);
    if (!blk) continue;
    let target = k;
    if (k.indexOf("phone:") === 0 && phoneChanged && phone) target = "phone:" + phone;
    if (k.indexOf("email:") === 0 && emailChanged && email) target = "email:" + email;
    const next = Object.assign({}, blk, { key: target, name, phone, email });
    if (target !== k) { try { await env.KV.delete("cblock:" + k); } catch (e) {} }
    await putCustomerBlock(env, target, next);
  }
  /* Keep recent order/booking customer snapshots consistent so search/contact stays accurate. */
  if (phoneChanged || name !== (entry.name || "") || emailChanged) {
    try {
      for (const pref of ["order:", "book:"]) {
        for (const k of (await kvListSafe(env, pref, 400)) || []) {
          const rec = await getJson(env, k);
          if (!rec || !rec.customer) continue;
          const recPhone = normPhone(rec.customer.phone || "");
          if (oldPhone && recPhone === oldPhone) {
            rec.customer.name = name || rec.customer.name || "";
            if (phone) rec.customer.phone = phone;
            await kvPutJson(env, k, rec);
          }
        }
      }
    } catch (e) {}
  }
  await appendCustomerNote(env, entry.key, {
    at: now, by, kind: "edit", title: "Profile edited by admin",
    text: [phoneChanged ? "phone " + oldPhone + " → " + phone : "", emailChanged ? "email " + (oldEmail || "—") + " → " + (email || "—") : "", note].filter(Boolean).join(" · ")
  });
  if (ctx && typeof ctx.log === "function") {
    try { await ctx.log("customer.edited", { keys: allKeys.concat(phone ? ["phone:" + phone] : []), oldPhone, phone, oldEmail, email, name, note }); } catch (e) {}
  }
  const updated = await resolveCustomerEntry(env, phone ? "phone:" + phone : entry.key);
  return jres({ ok: true, edited: true, customer: updated ? publicCustomer(updated, false) : null });
}

async function customerNote(env, req, ctx) {
  const parsed = await readJsonLimited(req, 8 * 1024);
  if (parsed.error) return errRes(parsed.error, 400);
  const body = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const entry = await resolveCustomerEntry(env, body.key || (Array.isArray(body.keys) ? body.keys[0] : ""), body.phone);
  if (!entry) return errRes("not_found", 404);
  const note = cleanStr(body.note || body.text, 400);
  if (note.length < 2) return errRes("note_required");
  const amount = Number(body.amount);
  const amountTxt = Number.isFinite(amount) && amount > 0 ? "৳" + Math.round(amount * 100) / 100 : "";
  const text = (amountTxt ? "Refund / compensation " + amountTxt + " — " : "") + note;
  const now = Date.now();
  const by = adminIdOf(ctx);
  await appendCustomerNote(env, entry.key, { at: now, by, kind: "compensation", title: "Refund / compensation note", text });
  if (ctx && typeof ctx.log === "function") { try { await ctx.log("customer.note_added", { keys: entry.keys.concat(entry.key), amount: Number.isFinite(amount) ? amount : 0, note }); } catch (e) {} }
  return jres({ ok: true, saved: true, text });
}

async function customerNotify(env, req, ctx) {
  const parsed = await readJsonLimited(req, 8 * 1024);
  if (parsed.error) return errRes(parsed.error, 400);
  const body = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const entry = await resolveCustomerEntry(env, body.key || (Array.isArray(body.keys) ? body.keys[0] : ""), body.phone);
  if (!entry) return errRes("not_found", 404);
  const title = cleanStr(body.title, 80);
  const text = cleanStr(body.text || body.body, 400);
  if (title.length < 2) return errRes("title_required");
  if (text.length < 2) return errRes("text_required");
  const kind = cleanStr(body.kind, 24) || "admin";
  let delivered = 0;
  for (const nk of entry.notifyKeys || []) {
    const rec = await pushNotification(env, nk, { title, body: text, kind: "admin", ref: entry.key });
    if (rec) delivered += 1;
  }
  const now = Date.now();
  const by = adminIdOf(ctx);
  await appendCustomerNote(env, entry.key, { at: now, by, kind: "notify", title: "Admin message: " + title, text });
  if (ctx && typeof ctx.log === "function") {
    try { await ctx.log("customer.notified", { keys: entry.keys.concat(entry.key), title, delivered, devices: (entry.notifyKeys || []).length }); } catch (e) {}
  }
  return jres({ ok: true, delivered, devices: (entry.notifyKeys || []).length, saved: true });
}

async function customerNotifyReset(env, req, ctx) {
  const parsed = await readJsonLimited(req, 4 * 1024);
  if (parsed.error) return errRes(parsed.error, 400);
  const body = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const entry = await resolveCustomerEntry(env, body.key || (Array.isArray(body.keys) ? body.keys[0] : ""), body.phone);
  if (!entry) return errRes("not_found", 404);
  let reset = 0;
  for (const nk of entry.notifyKeys || []) {
    try {
      const existed = await env.KV.get("fcm:" + nk);
      await env.KV.delete("fcm:" + nk);
      if (existed) reset += 1;
    } catch (e) {}
  }
  const now = Date.now();
  await appendCustomerNote(env, entry.key, { at: now, by: adminIdOf(ctx), kind: "device_reset", title: "Device notifications reset", text: "Cleared push registrations for " + reset + " device(s); the customer can register again on next app open." });
  if (ctx && typeof ctx.log === "function") {
    try { await ctx.log("customer.devices_reset", { keys: entry.keys.concat(entry.key), devices: (entry.notifyKeys || []).length, reset }); } catch (e) {}
  }
  return jres({ ok: true, reset, devices: (entry.notifyKeys || []).length });
}

/* ---------------------- unified people directory ------------------------- */
function partnerBadges(app, extra) {
  const badges = [];
  const suspended = app.accountStatus === "suspended";
  badges.push(suspended ? "Suspended" : "Active");
  if (app.status === "pending_review") badges.push("Pending review");
  else if (app.status === "needs_info") badges.push("Needs info");
  else if (app.status === "rejected") badges.push("Rejected");
  else if (app.status === "approved") badges.push("Approved");
  if (app.type === "rider" && extra) badges.push(extra.online ? "Online" : "Offline");
  if (app.type === "merchant" && extra && extra.store) {
    const st = extra.store.status || "open";
    badges.push("Store " + st);
    if (extra.store.note) badges.push("Notice");
  }
  if ((app.issues || []).length) badges.push("Docs missing");
  return badges;
}
function partnerLifecycleStatus(app, extra) {
  if (app.accountStatus === "suspended") return "suspended";
  if (app.status === "approved") {
    if (extra && app.type === "rider" && extra.online) return "online";
    return "active";
  }
  return app.status || "pending_review";
}
async function collectPartners(env) {
  const keys = await kvListSafe(env, "papp:", 400);
  const listLimited = keys === null;
  const reads = await readMany(env, keys || []);
  const apps = [];
  for (const { key, val } of reads) {
    if (!val || !val.id) continue;
    const extra = {};
    if (val.type === "merchant") { try { extra.store = await getStoreState(env, val.id); } catch (e) { extra.store = null; } }
    if (val.type === "rider") {
      try {
        const st = await getJson(env, "rider:state:" + val.id);
        extra.online = !!(st && st.online && Date.now() - (st.at || 0) < 120000);
      } catch (e) { extra.online = false; }
    }
    apps.push({ app: val, extra });
  }
  return { apps, listLimited };
}
async function collectDeletedPartners(env) {
  const keys = await kvListSafe(env, "pdel:", 400);
  if (keys === null) return [];
  const reads = await readMany(env, keys);
  return reads.map((r) => r.val).filter((v) => v && v.id);
}
async function collectBookingCounts(env) {
  const [ok, bk] = await Promise.all([kvListSafe(env, "order:", 400), kvListSafe(env, "book:", 400)]);
  const orders = (await readMany(env, ok || [])).map((x) => x.val).filter(Boolean);
  const books = (await readMany(env, bk || [])).map((x) => x.val).filter(Boolean);
  const byStore = new Map(), byRider = new Map();
  for (const o of orders) {
    const sid = o.storeId || (o.store && o.store.id) || "";
    if (sid) byStore.set(sid, (byStore.get(sid) || 0) + 1);
    if (o.riderId) byRider.set(o.riderId, (byRider.get(o.riderId) || 0) + 1);
  }
  for (const b of books) if (b.riderId) byRider.set(b.riderId, (byRider.get(b.riderId) || 0) + 1);
  return { orders, books, byStore, byRider };
}
function partnerDirectoryItem(app, extra, counts) {
  const d = app.data || {};
  const name = app.type === "rider" ? (d.fullName || "") : (d.shopName || d.ownerName || "");
  const lastAt = Math.max(Number(app.updatedAt) || 0, Number(app.approvedAt) || 0, Number(app.submittedAt) || 0);
  return {
    type: app.type, id: app.id, name, phone: d.phone || "", email: d.email || "", status: partnerLifecycleStatus(app, extra), appStatus: app.status || "",
    badges: partnerBadges(app, extra), orders: app.type === "merchant" ? (counts.byStore.get(app.id) || 0) : (counts.byRider.get(app.id) || 0),
    bookings: counts.byRider.get(app.id) || 0, lastAt, online: !!(extra && extra.online), storeStatus: extra && extra.store ? extra.store.status : "",
    deleted: false, suspendedReason: app.suspendReason || ""
  };
}
function customerDirectoryItem(e) {
  const blocked = e.blocked;
  const status = blocked ? (blocked.type === "deleted" ? "deleted" : "suspended") : "active";
  const badges = [status === "active" ? "Active" : status === "deleted" ? "Deleted" : "Suspended"];
  if (e.orders) badges.push(e.orders + " order" + (e.orders === 1 ? "" : "s"));
  if (e.bookings) badges.push(e.bookings + " booking" + (e.bookings === 1 ? "" : "s"));
  if (!e.hasProfile && e.orders) badges.push("Order history only");
  return {
    type: "customer", id: e.key, key: e.key, name: e.name || "", phone: e.phone || "", email: e.email || "", status,
    badges: badges.concat(e.requests ? [e.requests + " profile request" + (e.requests === 1 ? "" : "s")] : []),
    orders: e.orders, bookings: e.bookings, lastAt: e.lastAt, deleted: status === "deleted",
    suspendedReason: blocked && blocked.reason ? blocked.reason : ""
  };
}
async function listPeople(env, url) {
  const q = cleanStr(url.searchParams.get("q"), 80).toLowerCase();
  const type = cleanStr(url.searchParams.get("type"), 20).toLowerCase();
  const status = cleanStr(url.searchParams.get("status"), 24).toLowerCase();
  const [{ entries, listLimited }, partnerData, deletedPartners, counts] = await Promise.all([
    collectCustomers(env), collectPartners(env), collectDeletedPartners(env), collectBookingCounts(env)
  ]);
  let out = entries.map(customerDirectoryItem);
  for (const { app, extra } of partnerData.apps) out.push(partnerDirectoryItem(app, extra, counts));
  for (const del of deletedPartners) {
    const app = Object.assign({ id: del.id, type: del.type, status: "deleted", accountStatus: "deleted", data: { phone: del.phone || "", email: del.email || "", fullName: del.type === "rider" ? del.name || "" : "", shopName: del.type === "merchant" ? del.name || "" : "" } }, {});
    out.push({
      type: del.type, id: del.id, name: del.name || "", phone: del.phone || "", email: del.email || "", status: "deleted",
      appStatus: "deleted", badges: ["Deleted", "Restorable snapshot"], orders: 0, bookings: 0,
      lastAt: del.at || 0, deleted: true, deletedAt: del.at || 0, deletedBy: del.by || "", suspendedReason: del.reason || ""
    });
  }
  out.sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  const countsByType = { all: out.length, customer: 0, rider: 0, merchant: 0, active: 0, suspended: 0, deleted: 0 };
  for (const p of out) { countsByType[p.type] = (countsByType[p.type] || 0) + 1; if (p.status in countsByType) countsByType[p.status] += 1; }
  if (type && type !== "all") out = out.filter((p) => p.type === type);
  /* Per-status counts for the selected type, before any status/search filter,
     so the console can render a quick status bar even when a filter is active. */
  const statusCounts = {};
  for (const p of out) statusCounts[p.status] = (statusCounts[p.status] || 0) + 1;
  if (status && status !== "all") out = out.filter((p) => p.status === status || p.badges.map((b) => b.toLowerCase()).includes(status));
  if (q) out = out.filter((p) => [p.name, p.phone, p.email, p.id, p.type].some((v) => String(v || "").toLowerCase().includes(q)));
  return jres({ ok: true, people: out.slice(0, 300), total: out.length, counts: countsByType, statusCounts, listLimited: listLimited || partnerData.listLimited });
}

async function buildCustomerDetailFor(env, rawKey) {
  const { entries } = await collectCustomers(env);
  const rk = String(rawKey || "").toLowerCase();
  const wanted = entries.find((e) =>
    e.key.toLowerCase() === rk ||
    e.keys.some((k) => k.toLowerCase() === rk) ||
    (e.phone && ("phone:" + e.phone) === rk)
  );
  if (!wanted) return null;
  const blocks = [];
  for (const k of wanted.keys.concat(wanted.key)) {
    const b = await getCustomerBlock(env, k);
    if (b) blocks.push(b);
  }
  const out = publicCustomer(wanted, true);
  out.blocks = blocks;
  out.notes = (await getJson(env, "cnotes:" + wanted.key)) || [];
  out.notifyKeys = wanted.notifyKeys.slice();
  const reqs = [];
  for (const k of wanted.keys.concat(wanted.key)) {
    try {
      const reqId = await env.KV.get("creqidx:" + k);
      if (reqId) { const r = await getJson(env, "creq:" + reqId); if (r) reqs.push(r); }
    } catch (e) {}
  }
  out.profileRequests = reqs;
  out.timeline = await customerTimeline(env, wanted);
  return out;
}
async function personDetail(env, url, origin) {
  const rawKey = cleanStr(url.searchParams.get("key"), 140);
  let type = cleanStr(url.searchParams.get("type"), 20).toLowerCase();
  if (!rawKey) return errRes("key_required");
  if (!type) {
    if (/^[RM]-[A-F0-9]{6}$/.test(rawKey)) type = "partner";
    else type = "customer";
  }
  if (type === "customer") {
    const c = await buildCustomerDetailFor(env, rawKey);
    if (!c) return errRes("not_found", 404);
    const custBadges = [c.blocked ? (c.blocked.type === "deleted" ? "Deleted" : "Suspended") : "Active"];
    if (c.orders) custBadges.push(c.orders + " order" + (c.orders === 1 ? "" : "s"));
    if (c.bookings) custBadges.push(c.bookings + " booking" + (c.bookings === 1 ? "" : "s"));
    if (!c.hasProfile && c.orders) custBadges.push("Order history only");
    if (c.requests) custBadges.push(c.requests + " profile request" + (c.requests === 1 ? "" : "s"));
    const person = Object.assign({ type: "customer", id: c.key, status: c.blocked ? (c.blocked.type === "deleted" ? "deleted" : "suspended") : "active", badges: custBadges, deleted: !!(c.blocked && c.blocked.type === "deleted"), suspendedReason: c.blocked ? c.blocked.reason || "" : "" }, c);
    return jres({ ok: true, type: "customer", person, customer: c });
  }
  const id = rawKey.toUpperCase();
  if (!/^[RM]-[A-F0-9]{6}$/.test(id)) return errRes("not_found", 404);
  const app = await kvGetJson(env, "papp:" + id);
  if (app) {
    const detail = await buildPartnerDetail(env, app, origin || "https://api.meerafoodi.xyz");
    const extra = {};
    if (app.type === "merchant") extra.store = detail.store;
    if (app.type === "rider") extra.online = detail.online;
    const d = app.data || {};
    const name = app.type === "rider" ? (d.fullName || "") : (d.shopName || d.ownerName || "");
    const person = Object.assign({
      type: app.type, id: app.id, name, phone: d.phone || "", email: d.email || "",
      status: partnerLifecycleStatus(app, extra), appStatus: app.status || "", badges: partnerBadges(app, extra),
      lastAt: Math.max(Number(app.updatedAt) || 0, Number(app.approvedAt) || 0, Number(app.submittedAt) || 0),
      deleted: false, suspendedReason: app.suspendReason || ""
    }, detail);
    return jres({ ok: true, type: app.type, person, application: detail.application, ledger: detail.ledger, products: detail.products, store: detail.store, override: detail.override, timeline: detail.timeline, reviews: detail.reviews, orderRows: detail.orderRows || [], bookingRows: detail.bookingRows || [] });
  }
  const del = await kvGetJson(env, "pdel:" + id);
  if (del) {
    const snap = del.snapshot || {};
    const appSnap = snap.app || { id: del.id, type: del.type, data: {}, history: [] };
    const d = appSnap.data || {};
    const name = appSnap.type === "rider" ? (d.fullName || del.name || "") : (d.shopName || del.name || "");
    const products = (Array.isArray(snap.products) ? snap.products : []).map((pr) => ({ id: pr.id, name: pr.name || "", nameBn: pr.nameBn || "", price: Number(pr.price) || 0, status: pr.status || "", category: pr.category || "", shopName: pr.shopName || name, imageUrl: pr.imageUrl || "" }));
    const person = {
      type: del.type, id: del.id, name, phone: del.phone || "", email: del.email || "", status: "deleted", appStatus: "deleted",
      badges: ["Deleted", "Restorable snapshot"], lastAt: del.at || 0, deleted: true, deletedAt: del.at || 0, deletedBy: del.by || "", suspendedReason: del.reason || "",
      application: Object.assign({ id: del.id, type: del.type, status: appSnap.status || "approved", accountStatus: "deleted", data: d, history: (appSnap.history || []).concat([{ at: del.at || 0, action: "admin_deleted", by: del.by || "", note: del.reason || "" }]) }, { verification: appSnap.verification || {} }),
      ledger: { balance: 0, entries: [] }, products, fees: null, store: snap.storeState || null, override: snap.override || null,
      online: false, activeId: "", active: null, reviews: [],
      timeline: (appSnap.history || []).concat([{ at: del.at || 0, action: "admin_deleted", by: del.by || "", note: del.reason || "" }]).sort((a, b) => (b.at || 0) - (a.at || 0))
    };
    return jres({ ok: true, type: del.type, person });
  }
  return errRes("not_found", 404);
}

/* ------------------------- bulk people actions --------------------------- */
async function bulkPeople(env, req, ctx) {
  const parsed = await readJsonLimited(req, 32 * 1024);
  if (parsed.error) return errRes(parsed.error, parsed.error === "payload_too_large" ? 413 : 400);
  const body = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const action = String(body.action || "");
  const reason = cleanStr(body.reason, 300);
  const confirm = cleanStr(body.confirm, 80).toUpperCase();
  if (!["suspend", "activate", "delete", "approve"].includes(action)) return errRes("invalid_action");
  if ((action === "suspend" || action === "delete") && reason.length < 2) return errRes("reason_required");
  if (action === "delete" && confirm !== "DELETE") return jres({ ok: false, error: "confirm_required", expected: "DELETE" }, 400);
  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
  if (!items.length) return errRes("items_required");
  const by = adminIdOf(ctx);
  const log = async (a, d) => { if (ctx && typeof ctx.log === "function") { try { await ctx.log(a, d); } catch (e) {} } };
  const results = [];
  let succeeded = 0, failed = 0;
  const counts = { orders: 0, bookings: 0 };
  for (const it of items) {
    const type = String((it && it.type) || "").toLowerCase();
    const id = String((it && (it.id || it.key)) || "");
    try {
      if (type === "customer") {
        const entry = await resolveCustomerEntry(env, id);
        if (!entry) { results.push({ type, id, ok: false, error: "not_found" }); failed += 1; continue; }
        const keys = Array.from(new Set([entry.key].concat(entry.keys || [])));
        const phone = entry.phone || "";
        if (action === "approve") { results.push({ type, id, ok: false, error: "unsupported" }); failed += 1; continue; }
        if (action === "suspend") {
          for (const k of keys) await putCustomerBlock(env, k, { type: "suspended", reason, at: Date.now(), by, name: entry.name, email: entry.email, phone });
          for (const nk of entry.notifyKeys || []) { try { await pushNotification(env, nk, { title: "Account suspended", body: "Your account was suspended: " + reason, kind: "admin", ref: entry.key }); } catch (e) {} }
          await appendCustomerNote(env, entry.key, { at: Date.now(), by, kind: "suspend", title: "Account suspended", text: reason });
          results.push({ type, id, ok: true }); succeeded += 1; continue;
        }
        if (action === "activate") {
          let restored = false;
          for (const k of keys) {
            const existing = await getCustomerBlock(env, k);
            if (existing && existing.type === "deleted") { restored = true; await restoreCustomerSnapshot(env, existing); }
          }
          for (const k of keys) await removeCustomerBlock(env, k);
          if (phone) await removeCustomerBlock(env, "phone:" + phone);
          await appendCustomerNote(env, entry.key, { at: Date.now(), by, kind: "restore", title: restored ? "Account restored" : "Account reactivated", text: reason || "reactivated by admin" });
          for (const nk of entry.notifyKeys || []) { try { await pushNotification(env, nk, { title: "Account reactivated", body: "Your account is active again.", kind: "admin", ref: entry.key }); } catch (e) {} }
          results.push({ type, id, ok: true, restored }); succeeded += 1; continue;
        }
        /* permanent delete with snapshot */
        let removedProfiles = 0, removedRequests = 0;
        const now = Date.now();
        for (const k of keys) {
          const profiles = [], requests = [];
          const pv = await getJson(env, "cprof:" + k);
          if (pv) { profiles.push({ key: k, val: pv }); await env.KV.delete("cprof:" + k); removedProfiles += 1; }
          try {
            const reqId = await env.KV.get("creqidx:" + k);
            if (reqId) {
              const rec = await getJson(env, "creq:" + reqId);
              if (rec) requests.push({ rec, idxKey: "creqidx:" + k });
              await env.KV.delete("creq:" + reqId); await env.KV.delete("creqidx:" + k); removedRequests += 1;
            }
          } catch (e) {}
          await putCustomerBlock(env, k, { type: "deleted", reason, at: now, by, name: entry.name, email: entry.email, phone, snapshot: { profiles, requests } });
        }
        await log("customer.deleted", { keys, reason, removedProfiles, removedRequests, bulk: true });
        results.push({ type, id, ok: true }); succeeded += 1; continue;
      }
      if (type === "rider" || type === "merchant" || type === "partner") {
        const pid = id.toUpperCase();
        if (!/^[RM]-[A-F0-9]{6}$/.test(pid)) { results.push({ type, id, ok: false, error: "not_found" }); failed += 1; continue; }
        if (action === "approve") {
          const app = await kvGetJson(env, "papp:" + pid);
          if (!app) { results.push({ type, id: pid, ok: false, error: "not_found" }); failed += 1; continue; }
          if ((app.issues || []).length) { results.push({ type, id: pid, ok: false, error: "unresolved_issues" }); failed += 1; continue; }
          if (app.status === "approved") { results.push({ type, id: pid, ok: true, unchanged: true }); succeeded += 1; continue; }
          const now = Date.now();
          app.status = "approved"; app.approvedAt = now; app.rejectedAt = 0; app.reviewedBy = by; app.reviewNote = reason || "approved by bulk action";
          app.updatedAt = now;
          app.history = (app.history || []).concat([{ at: now, action: "admin_approved", by, note: app.reviewNote }]).slice(-40);
          await kvPutJson(env, "papp:" + pid, app);
          await log("partner.approved", { id: pid, type: app.type, note: app.reviewNote, bulk: true });
          results.push({ type, id: pid, ok: true }); succeeded += 1; continue;
        }
        if (action === "activate" && !(await kvGetJson(env, "papp:" + pid)) && (await kvGetJson(env, "pdel:" + pid))) {
          const r = await restorePartner(env, pid, { by, reason, log });
          if (r.ok) { results.push({ type, id: pid, ok: true, restored: true }); succeeded += 1; }
          else { results.push({ type, id: pid, ok: false, error: r.error }); failed += 1; }
          continue;
        }
        const r = await partnerAccountAction(env, pid, { action, reason, confirm: pid, by, log });
        if (r.ok) { results.push({ type, id: pid, ok: true }); succeeded += 1; }
        else { results.push({ type, id: pid, ok: false, error: r.error }); failed += 1; }
        continue;
      }
      results.push({ type, id, ok: false, error: "invalid_type" }); failed += 1;
    } catch (e) {
      results.push({ type, id, ok: false, error: "server_error" }); failed += 1;
    }
  }
  return jres({ ok: true, action, results, succeeded, failed });
}

/* ---------------------- notifications for people ------------------------- */
async function personNotify(env, req, ctx) {
  const parsed = await readJsonLimited(req, 8 * 1024);
  if (parsed.error) return errRes(parsed.error, 400);
  const body = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
  const type = String(body.type || "customer").toLowerCase();
  const title = cleanStr(body.title, 80);
  const text = cleanStr(body.text || body.body, 400);
  if (title.length < 2) return errRes("title_required");
  if (text.length < 2) return errRes("text_required");
  const by = adminIdOf(ctx);
  const now = Date.now();
  if (type === "customer") {
    const entry = await resolveCustomerEntry(env, body.key || (Array.isArray(body.keys) ? body.keys[0] : ""), body.phone);
    if (!entry) return errRes("not_found", 404);
    let delivered = 0;
    for (const nk of entry.notifyKeys || []) {
      const rec = await pushNotification(env, nk, { title, body: text, kind: "admin", ref: entry.key });
      if (rec) delivered += 1;
    }
    await appendCustomerNote(env, entry.key, { at: now, by, kind: "notify", title: "Admin message: " + title, text });
    if (ctx && typeof ctx.log === "function") { try { await ctx.log("customer.notified", { keys: entry.keys.concat(entry.key), title, delivered, devices: (entry.notifyKeys || []).length }); } catch (e) {} }
    return jres({ ok: true, delivered, devices: (entry.notifyKeys || []).length, saved: true });
  }
  const id = String(body.id || body.key || "").toUpperCase();
  if (!/^[RM]-[A-F0-9]{6}$/.test(id)) return errRes("not_found", 404);
  const app = await kvGetJson(env, "papp:" + id);
  if (!app) return errRes("not_found", 404);
  let delivered = 0;
  if (app.type === "rider") {
    try { const r = await sendRiderPush(env, app.id, { title, body: text, kind: "admin", ref: app.id }); if (r && !r.skipped) delivered = 1; } catch (e) {}
  }
  app.history = (app.history || []).concat([{ at: now, action: "admin_message", by, note: title + ": " + text }]).slice(-40);
  app.updatedAt = now;
  await kvPutJson(env, "papp:" + app.id, app);
  if (ctx && typeof ctx.log === "function") { try { await ctx.log("partner.notified", { id: app.id, type: app.type, title, delivered }); } catch (e) {} }
  return jres({ ok: true, delivered, saved: true });
}

/* --------------------------- global search ------------------------------- */
async function globalSearch(env, url) {
  const q = cleanStr(url.searchParams.get("q"), 80).toLowerCase();
  if (q.length < 2) return jres({ ok: true, q, people: [], orders: [], bookings: [], products: [], tickets: [], total: 0 });
  const groups = { people: [], orders: [], bookings: [], products: [], tickets: [] };
  const [{ entries }, partnerData, deletedPartners] = await Promise.all([collectCustomers(env), collectPartners(env), collectDeletedPartners(env)]);
  const match = (s) => String(s || "").toLowerCase().includes(q);
  for (const e of entries) if (match(e.name) || match(e.phone) || match(e.email) || match(e.key) || (e.keys || []).some((k) => match(k))) groups.people.push(customerDirectoryItem(e));
  for (const { app, extra } of partnerData.apps) {
    const d = app.data || {};
    if (match(app.id) || match(d.fullName) || match(d.shopName) || match(d.ownerName) || match(d.phone) || match(d.email) || match(d.nidNumber) || match(d.licenceNumber)) {
      const item = partnerDirectoryItem(app, extra, { byStore: new Map(), byRider: new Map() });
      groups.people.push(item);
    }
  }
  for (const del of deletedPartners) if (match(del.id) || match(del.name) || match(del.phone) || match(del.email)) groups.people.push({ type: del.type, id: del.id, name: del.name || "", phone: del.phone || "", email: del.email || "", status: "deleted", badges: ["Deleted"], deleted: true, lastAt: del.at || 0 });
  groups.people.sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  groups.people = groups.people.slice(0, 15);

  const orderKeys = await kvListSafe(env, "order:", 400);
  const orderReads = await readMany(env, orderKeys || []);
  for (const { val: o } of orderReads) {
    if (!o) continue;
    const c = o.customer || {};
    const storeName = o.store ? (o.store.en || o.store.name || "") : "";
    if (match(o.id) || match(c.name) || match(c.phone) || normPhone(c.phone) === q || match(storeName) || match(o.riderId)) {
      groups.orders.push({ id: o.id, status: o.status, customer: c.name || "", phone: c.phone || "", store: storeName, total: Number(o.total) || 0, createdAt: o.createdAt || 0 });
    }
  }
  groups.orders.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  groups.orders = groups.orders.slice(0, 15);

  const bookKeys = await kvListSafe(env, "book:", 400);
  const bookReads = await readMany(env, bookKeys || []);
  for (const { val: b } of bookReads) {
    if (!b) continue;
    const c = b.customer || {};
    if (match(b.id) || match(c.name) || match(c.phone) || normPhone(c.phone) === q || match(b.riderId) || match(b.kind) || match(b.service)) {
      groups.bookings.push({ id: b.id, kind: b.kind, service: b.service, status: b.status, customer: c.name || "", phone: c.phone || "", fare: Number(b.fare) || 0, createdAt: b.createdAt || 0 });
    }
  }
  groups.bookings.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  groups.bookings = groups.bookings.slice(0, 15);

  const prodKeys = await kvListSafe(env, "prod:", 400);
  const prodReads = await readMany(env, prodKeys || []);
  for (const { val: pr } of prodReads) {
    if (!pr) continue;
    if (match(pr.id) || match(pr.name) || match(pr.nameBn) || match(pr.shopName) || match(pr.merchantId) || match(pr.category)) {
      groups.products.push({ id: pr.id, name: pr.name || "", nameBn: pr.nameBn || "", shopName: pr.shopName || "", merchantId: pr.merchantId || "", price: Number(pr.price) || 0, status: pr.status || "", imageUrl: pr.imageUrl || "" });
    }
  }
  groups.products = groups.products.slice(0, 15);

  const ticketIds = (await getJson(env, "tickets:all")) || [];
  for (const tid of (Array.isArray(ticketIds) ? ticketIds.slice(-200) : [])) {
    const t = await getJson(env, "ticket:" + tid);
    if (!t) continue;
    if (match(t.id) || match(t.name) || match(t.phone) || match(t.subject) || match(t.message)) {
      groups.tickets.push({ id: t.id, subject: t.subject || "", name: t.name || "", phone: t.phone || "", status: t.status || "", updatedAt: t.updatedAt || 0 });
    }
  }
  groups.tickets.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  groups.tickets = groups.tickets.slice(0, 15);
  const total = Object.values(groups).reduce((n, arr) => n + arr.length, 0);
  return jres({ ok: true, q, groups: groups, people: groups.people, orders: groups.orders, bookings: groups.bookings, products: groups.products, tickets: groups.tickets, total });
}

/* -------------------------- payments log / dashboard --------------------- */
async function payoutRecords(env) {
  let ids = await kvIndexRead(env, "payouts:all");
  if (ids === null) {
    const keys = await kvListSafe(env, "payout:", 500);
    ids = keys ? keys.map((k) => k.slice("payout:".length)) : [];
  }
  const out = [];
  for (const id of (ids || []).slice(-500)) {
    const p = await getJson(env, "payout:" + id);
    if (p) out.push(p);
  }
  out.sort((a, b) => (b.requestedAt || b.paidAt || 0) - (a.requestedAt || a.paidAt || 0));
  return out;
}
async function buildPaymentsLog(env) {
  const [orderKeys, bookKeys] = await Promise.all([kvListSafe(env, "order:", 400), kvListSafe(env, "book:", 400)]);
  const [orderReads, bookReads, payouts] = await Promise.all([readMany(env, orderKeys || []), readMany(env, bookKeys || []), payoutRecords(env)]);
  const rows = [];
  const summary = {
    cashOrders: 0, cashBookings: 0, cashTotal: 0, deliveredOrderValue: 0, completedBookingFare: 0,
    commissions: 0, riderEarnings: 0, onlineCount: 0, onlineTotal: 0, payoutsPending: 0, payoutsPendingAmount: 0,
    payoutsPaid: 0, payoutsPaidAmount: 0, total: 0
  };
  for (const { val: o } of orderReads) {
    if (!o || o.status !== "delivered") continue;
    const payment = o.payment === "online" ? "online" : "cash";
    const amount = Number(o.total) || 0;
    const row = {
      type: "order", ref: o.id, at: Number(o.deliveredAt || o.updatedAt || o.createdAt) || 0, amount, method: payment, status: o.status,
      customer: o.customer ? o.customer.name || "" : "", phone: o.customer ? o.customer.phone || "" : "",
      storeName: o.store ? (o.store.en || o.store.name || "") : "", partnerId: o.storeId || (o.store && o.store.id) || "", riderId: o.riderId || "",
      commission: Number(o.commission) || 0, riderEarning: Number(o.riderEarning) || 0
    };
    rows.push(row);
    summary.deliveredOrderValue += amount;
    if (payment === "cash") { summary.cashOrders += 1; summary.cashTotal += amount; }
    else { summary.onlineCount += 1; summary.onlineTotal += amount; }
    summary.commissions += row.commission; summary.riderEarnings += row.riderEarning;
  }
  for (const { val: b } of bookReads) {
    if (!b || b.status !== "completed") continue;
    const amount = Number(b.fare) || 0;
    const row = {
      type: "booking", kind: b.kind || "booking", ref: b.id, at: Number(b.completedAt || b.updatedAt || b.createdAt) || 0, amount, method: "cash", status: b.status,
      customer: b.customer ? b.customer.name || "" : "", phone: b.customer ? b.customer.phone || "" : "", storeName: "", partnerId: "", riderId: b.riderId || "",
      commission: Number(b.commission) || 0, riderEarning: Number(b.riderEarning) || 0
    };
    rows.push(row);
    summary.cashBookings += 1; summary.cashTotal += amount; summary.completedBookingFare += amount;
    summary.commissions += row.commission; summary.riderEarnings += row.riderEarning;
  }
  for (const p of payouts) {
    const amount = Number(p.amount) || 0;
    const status = p.status || "pending";
    if (status === "pending" || status === "approved") { summary.payoutsPending += 1; summary.payoutsPendingAmount += amount; }
    if (status === "paid") { summary.payoutsPaid += 1; summary.payoutsPaidAmount += amount; }
    rows.push({
      type: "payout", ref: p.id, at: Number(p.paidAt || p.decidedAt || p.requestedAt) || 0, amount: -amount, method: p.account ? (p.account.method || "") : (p.method || ""),
      status, customer: "", phone: "", storeName: "", partnerId: p.partnerId || "", riderId: "", commission: 0, riderEarning: 0,
      partnerType: p.partnerType || "", note: p.note || p.rejectReason || ""
    });
  }
  rows.sort((a, b) => (b.at || 0) - (a.at || 0));
  summary.total = rows.length;
  return { rows, summary };
}
async function paymentsLog(env, url) {
  const limit = Math.min(500, Math.max(20, parseInt(url.searchParams.get("limit"), 10) || 200));
  const { rows, summary } = await buildPaymentsLog(env);
  return jres({ ok: true, rows: rows.slice(0, limit), total: rows.length, summary, payments: { cash: true, online: false, gatewayConnected: false } });
}

async function dashboardSummary(env) {
  const now = Date.now();
  const today = dayStartBst(now);
  const [{ entries, listLimited }, partnerData, deletedPartners, counts, pay, couponList, settings] = await Promise.all([
    collectCustomers(env), collectPartners(env), collectDeletedPartners(env), collectBookingCounts(env), buildPaymentsLog(env),
    getCoupons(env), getSettings(env)
  ]);
  const partnerCounts = { total: partnerData.apps.length, rider: 0, merchant: 0, pending_review: 0, needs_info: 0, approved: 0, rejected: 0, suspended: 0, overdue: 0 };
  for (const { app } of partnerData.apps) {
    partnerCounts[app.type] = (partnerCounts[app.type] || 0) + 1;
    if (app.status in partnerCounts) partnerCounts[app.status] += 1;
    if (app.accountStatus === "suspended") partnerCounts.suspended += 1;
    if (app.status === "pending_review" && app.reviewDueAt && now > app.reviewDueAt) partnerCounts.overdue += 1;
  }
  const custCounts = { total: entries.length, active: 0, suspended: 0, deleted: 0 };
  for (const e of entries) {
    if (!e.blocked) custCounts.active += 1;
    else if (e.blocked.type === "deleted") custCounts.deleted += 1;
    else custCounts.suspended += 1;
  }
  const people = {
    total: entries.length + partnerData.apps.length + deletedPartners.length,
    customers: entries.length, riders: partnerCounts.rider, merchants: partnerCounts.merchant,
    active: custCounts.active + partnerData.apps.filter((x) => x.app.accountStatus !== "suspended").length,
    suspended: custCounts.suspended + partnerCounts.suspended,
    deleted: custCounts.deleted + deletedPartners.length
  };
  const orderStats = { total: 0, today: 0, open: 0, delivered: 0, deliveredToday: 0, deliveredTotal: 0, deliveredTotalToday: 0, cancelledToday: 0 };
  for (const o of counts.orders) {
    orderStats.total += 1;
    const at = Number(o.createdAt) || 0;
    if (at >= today) orderStats.today += 1;
    if (["searching", "accepted", "arrived", "picked_up"].includes(o.status)) orderStats.open += 1;
    if (o.status === "delivered") {
      orderStats.delivered += 1;
      orderStats.deliveredTotal += Number(o.total) || 0;
      if (Number(o.deliveredAt || o.updatedAt) >= today) { orderStats.deliveredToday += 1; orderStats.deliveredTotalToday += Number(o.total) || 0; }
    }
    if (o.status === "cancelled" && Number(o.cancelledAt || o.updatedAt) >= today) orderStats.cancelledToday += 1;
  }
  const bookStats = { total: 0, today: 0, open: 0, completed: 0, completedToday: 0, completedFareToday: 0 };
  for (const b of counts.books) {
    bookStats.total += 1;
    if ((Number(b.createdAt) || 0) >= today) bookStats.today += 1;
    if (["searching", "accepted", "arrived", "in_progress"].includes(b.status)) bookStats.open += 1;
    if (b.status === "completed") {
      bookStats.completed += 1;
      if (Number(b.completedAt || b.updatedAt) >= today) { bookStats.completedToday += 1; bookStats.completedFareToday += Number(b.fare) || 0; }
    }
  }
  const prodKeys = await kvListSafe(env, "prod:", 400);
  const prodReads = await readMany(env, prodKeys || []);
  const products = { total: 0, pending: 0, approved: 0, rejected: 0 };
  for (const { val: pr } of prodReads) if (pr) { products.total += 1; if (pr.status in products) products[pr.status] += 1; }
  let tickets = { total: 0, open: 0, resolved: 0 };
  const ticketIds = (await getJson(env, "tickets:all")) || [];
  for (const tid of (Array.isArray(ticketIds) ? ticketIds : [])) {
    const t = await getJson(env, "ticket:" + tid);
    if (t) { tickets.total += 1; if (t.status in tickets) tickets[t.status] += 1; }
  }
  let reviews = { total: 0, pending: 0, approved: 0, rejected: 0 };
  try {
    let rids = await kvIndexRead(env, "rev:all");
    if (rids === null) { const k = await kvListSafe(env, "review:", 500); rids = k ? k.map((x) => x.slice(7)) : []; }
    for (const rid of (rids || []).slice(-500)) {
      const r = await getJson(env, "review:" + rid);
      if (r) { reviews.total += 1; if (r.status in reviews) reviews[r.status] += 1; }
    }
  } catch (e) {}
  let feesUpdatedAt = 0, feeRates = { ride: 15, parcel: 15 };
  try {
    const feeRaw = await getJson(env, "fees:v1");
    feesUpdatedAt = feeRaw && feeRaw.updatedAt ? feeRaw.updatedAt : 0;
    const rr = feeRaw && feeRaw.rider ? feeRaw.rider : {};
    const pctv = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 40 ? Number(v) : d);
    feeRates.ride = pctv(rr.rideCommissionPct, 15);
    feeRates.parcel = pctv(rr.parcelCommissionPct, 15);
  } catch (e) {}
  // Profile-change request counts (customer creq index + partner profile requests, bounded).
  let profileReqPending = 0;
  try {
    const ids = (await kvIndexRead(env, "creqs:all")) || [];
    for (const id of (Array.isArray(ids) ? ids : []).slice(-60)) {
      const r = await getJson(env, "creq:" + id);
      if (r && (r.status || "pending") === "pending") profileReqPending += 1;
    }
  } catch (e) {}
  for (const { app } of partnerData.apps) {
    const pr = app && app.profileRequest;
    if (pr && (pr.status || "pending") === "pending") profileReqPending += 1;
  }
  const features = settings && settings.features ? settings.features : {};
  let featuresOff = 0;
  for (const k in features) if (features[k] === false) featuresOff += 1;
  const coupons = {
    total: couponList.length,
    active: couponList.filter((c) => c.active && (!c.expiresAt || c.expiresAt > now)).length
  };
  const recent = [];
  try {
    const audKeys = await kvListSafe(env, "adm:aud:", 600);
    for (const k of (audKeys || []).sort().reverse().slice(0, 8)) {
      const rec = await getJson(env, k);
      if (rec) recent.push({ at: rec.at || 0, action: rec.action || "", adminId: rec.adminId || "", detail: rec.detail || null });
    }
  } catch (e) {}
  return jres({
    ok: true, time: now, people, partners: partnerCounts, products, orders: orderStats, bookings: bookStats,
    payments: {
      cashTotalToday: (orderStats.deliveredTotalToday || 0) + (bookStats.completedFareToday || 0),
      cashTotal: pay.summary.cashTotal,
      cashOrders: pay.summary.cashOrders, cashBookings: pay.summary.cashBookings,
      onlineTotal: pay.summary.onlineTotal, onlineCount: pay.summary.onlineCount,
      payoutsPending: pay.summary.payoutsPending, payoutsPendingAmount: pay.summary.payoutsPendingAmount,
      payoutsPaid: pay.summary.payoutsPaid, payoutsPaidAmount: pay.summary.payoutsPaidAmount,
      commissions: pay.summary.commissions, riderEarnings: pay.summary.riderEarnings,
      cashOnly: true, gatewayConnected: false
    },
    support: tickets, reviews, feesUpdatedAt, feeRates,
    profileReqs: { pending: profileReqPending, total: profileReqPending },
    coupons, control: { maintenance: !!(settings && settings.maintenance), featuresOff },
    deletedPartners: deletedPartners.length,
    listLimited: listLimited || partnerData.listLimited, recent
  });
}

/* ------------------------------ CSV export ------------------------------- */
function csvCell(v) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function csvResponse(filename, header, rows) {
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) lines.push(r.map(csvCell).join(","));
  const body = "\uFEFF" + lines.join("\r\n") + "\r\n";
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"" + filename.replace(/[^A-Za-z0-9._-]/g, "") + "\"",
      "Cache-Control": "no-store"
    }
  });
}
function isoTime(ms) { return ms ? new Date(Number(ms)).toISOString() : ""; }
async function exportCsv(env, url) {
  const type = cleanStr(url.searchParams.get("type"), 20).toLowerCase() || "people";
  if (type === "people") {
    const listUrl = new URL(url.toString());
    listUrl.searchParams.delete("type");
    const ptype = cleanStr(url.searchParams.get("peopleType"), 20).toLowerCase();
    if (ptype && ptype !== "all") listUrl.searchParams.set("type", ptype);
    const res = await listPeople(env, listUrl);
    const data = await res.json();
    return csvResponse("meerafoodi-people-" + new Date().toISOString().slice(0, 10) + ".csv",
      ["type", "id", "name", "phone", "email", "status", "badges", "orders", "bookings", "last_active"],
      (data.people || []).map((p) => [p.type, p.id, p.name, p.phone, p.email, p.status, (p.badges || []).join(" | "), p.orders || 0, p.bookings || 0, isoTime(p.lastAt)]));
  }
  if (type === "orders") {
    const keys = await kvListSafe(env, "order:", 400);
    const reads = await readMany(env, keys || []);
    const rows = reads.map((x) => x.val).filter(Boolean).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((o) => [
      o.id, isoTime(o.createdAt), o.status, o.customer ? o.customer.name || "" : "", o.customer ? o.customer.phone || "" : "",
      o.store ? (o.store.en || o.store.name || "") : "", o.store ? o.store.service || "" : "", o.payment || "cash",
      Number(o.total) || 0, Number(o.deliveryFee) || 0, Number(o.commission) || 0, Number(o.riderEarning) || 0,
      o.riderId || "", o.merchantStatus || "", o.cancelReason || ""
    ]);
    return csvResponse("meerafoodi-orders-" + new Date().toISOString().slice(0, 10) + ".csv",
      ["id", "created_at", "status", "customer", "phone", "store", "service", "payment", "total", "delivery_fee", "commission", "rider_earning", "rider_id", "merchant_status", "cancel_reason"], rows);
  }
  if (type === "bookings") {
    const keys = await kvListSafe(env, "book:", 400);
    const reads = await readMany(env, keys || []);
    const rows = reads.map((x) => x.val).filter(Boolean).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((b) => [
      b.id, isoTime(b.createdAt), b.kind || "", b.service || "", b.status, b.customer ? b.customer.name || "" : "", b.customer ? b.customer.phone || "" : "",
      b.payment || "cash", Number(b.fare) || 0, Number(b.commission) || 0, Number(b.riderEarning) || 0, b.riderId || "", b.cancelReason || ""
    ]);
    return csvResponse("meerafoodi-bookings-" + new Date().toISOString().slice(0, 10) + ".csv",
      ["id", "created_at", "kind", "service", "status", "customer", "phone", "payment", "fare", "commission", "rider_earning", "rider_id", "cancel_reason"], rows);
  }
  if (type === "payments") {
    const { rows } = await buildPaymentsLog(env);
    return csvResponse("meerafoodi-payments-" + new Date().toISOString().slice(0, 10) + ".csv",
      ["type", "kind", "ref", "at", "amount", "method", "status", "customer", "phone", "store", "partner_id", "rider_id", "commission", "rider_earning", "note"],
      rows.map((r) => [r.type, r.kind || "", r.ref, isoTime(r.at), r.amount, r.method, r.status, r.customer, r.phone, r.storeName, r.partnerId, r.riderId, r.commission, r.riderEarning, r.note || ""]));
  }
  if (type === "products") {
    const keys = await kvListSafe(env, "prod:", 400);
    const reads = await readMany(env, keys || []);
    const rows = reads.map((x) => x.val).filter(Boolean).map((p) => [
      p.id, p.name || "", p.nameBn || "", p.shopName || "", p.merchantId || "", p.category || "", Number(p.price) || 0,
      p.unit || "", p.status || "", p.rejectReason || "", isoTime(p.updatedAt)
    ]);
    return csvResponse("meerafoodi-products-" + new Date().toISOString().slice(0, 10) + ".csv",
      ["id", "name", "name_bn", "shop", "merchant_id", "category", "price", "unit", "status", "reject_reason", "updated_at"], rows);
  }
  if (type === "ledger") {
    const partnerId = cleanStr(url.searchParams.get("partnerId"), 20).toUpperCase();
    if (!/^[RM]-[A-F0-9]{6}$/.test(partnerId)) return errRes("partner_required");
    const led = await ledgerEntries(env, partnerId);
    return csvResponse("meerafoodi-ledger-" + partnerId + ".csv",
      ["at", "type", "amount", "title", "ref", "note", "by"],
      led.entries.map((e) => [isoTime(e.at), e.type || "", Number(e.amount) || 0, e.title || "", e.ref || "", e.note || "", e.by || ""]));
  }
  return errRes("invalid_export_type");
}

/* -------------------------------- dispatch ------------------------------- */
export async function handleControlAdmin(env, req, p, method, url, ctx) {
  if (method === "GET" && p === "/v1/admin/ops/settings") {
    const s = await getSettings(env);
    return jres({ ok: true, settings: adminSettingsView(s) });
  }
  if (method === "PUT" && p === "/v1/admin/ops/settings") return putSettings(env, req, ctx);

  if (method === "GET" && p === "/v1/admin/ops/customers") return listCustomers(env, url);
  if (method === "GET" && p === "/v1/admin/ops/customers/detail") return customerDetail(env, url);
  if (method === "POST" && p === "/v1/admin/ops/customers/account") return customerAccount(env, req, ctx);
  if (method === "POST" && p === "/v1/admin/ops/customers/edit") return customerEdit(env, req, ctx);
  if (method === "POST" && p === "/v1/admin/ops/customers/notify") return customerNotify(env, req, ctx);
  if (method === "POST" && p === "/v1/admin/ops/customers/notify/reset") return customerNotifyReset(env, req, ctx);
  if (method === "POST" && p === "/v1/admin/ops/customers/note") return customerNote(env, req, ctx);

  if (method === "GET" && p === "/v1/admin/ops/people") return listPeople(env, url);
  if (method === "GET" && p === "/v1/admin/ops/people/detail") return personDetail(env, url, new URL(req.url).origin);
  if (method === "POST" && p === "/v1/admin/ops/people/bulk") return bulkPeople(env, req, ctx);
  if (method === "POST" && p === "/v1/admin/ops/people/notify") return personNotify(env, req, ctx);
  if (method === "GET" && p === "/v1/admin/ops/search") return globalSearch(env, url);
  if (method === "GET" && p === "/v1/admin/ops/dashboard") return dashboardSummary(env);
  if (method === "GET" && p === "/v1/admin/ops/payments/log") return paymentsLog(env, url);
  if (method === "GET" && p === "/v1/admin/ops/export") return exportCsv(env, url);

  const bk = /^\/v1\/admin\/ops\/bookings\/([A-Za-z0-9-]{4,40})\/(cancel|message|edit|assign)$/.exec(p);
  if (bk && method === "POST") {
    const id = bk[1].toUpperCase();
    if (bk[2] === "cancel") {
      const res = await adminCancelBooking(env, req, id, ctx);
      let body = null;
      try { body = await res.clone().json(); } catch (e) {}
      if (body && body.ok && typeof ctx.log === "function") {
        try { await ctx.log("booking.cancelled", { id, hadRider: !!body.hadRider }); } catch (e) {}
      }
      return res;
    }
    if (bk[2] === "edit") return adminEditBooking(env, req, id, ctx);
    if (bk[2] === "assign") return adminAssignBooking(env, req, id, ctx);
    const res = await adminMessageBookingCustomer(env, req, id);
    let body = null;
    try { body = await res.clone().json(); } catch (e) {}
    if (body && body.ok && typeof ctx.log === "function") {
      try { await ctx.log("booking.message", { id, delivered: !!body.delivered }); } catch (e) {}
    }
    return res;
  }
  return null;
}
