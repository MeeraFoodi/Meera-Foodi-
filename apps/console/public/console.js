/* Meera Foodi private admin console — static, dependency-free client.
 *
 * Security model (enforced server-side by services/cloudflare-worker/src/admin.mjs):
 *  - Origin lock: API only answers requests coming from this console's private host.
 *  - Two factors: WebAuthn passkey (platform authenticator / Google Password Manager) AND
 *    Google Authenticator compatible TOTP are both enrolled at first setup.
 *  - Login with passkey OR TOTP. Optional "trust this device" stores an opaque device token
 *    for 72 h; before it expires the console re-opens without another prompt; at 72 h the
 *    session and trust both expire server-side and the UI locks immediately.
 *  - 10 failed attempts in 15 minutes lock the IP out automatically.
 *  - Sessions are short-lived (12 h max, shorter when trusting a device) and revocable.
 * No secrets live in this file. The API base is fixed; only localhost may override it for testing.
 */
(function () {
  "use strict";

  var API_BASE = "https://api.meerafoodi.xyz";
  try {
    var qs = new URLSearchParams(location.search);
    var localDev = location.hostname === "127.0.0.1" || location.hostname === "localhost";
    if (localDev && /^https?:\/\//.test(qs.get("api") || "")) API_BASE = qs.get("api").replace(/\/$/, "");
  } catch (e) {}

  var K = { lang: "mfc.lang", device: "mfc.device", deviceUntil: "mfc.deviceUntil", token: "mfc.token" };

  function readLS(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function writeLS(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function readSS(k) { try { return sessionStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function writeSS(k, v) { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (e) {} }

  var S = {
    lang: readLS(K.lang) === "en" ? "en" : "bn",
    view: "loading",
    status: null,
    token: readSS(K.token),
    deviceToken: readLS(K.device),
    deviceUntil: parseInt(readLS(K.deviceUntil), 10) || 0,
    admin: null,
    session: null,
    trustedUntil: 0,
    loginTab: "passkey",
    trustDevice: false,
    busy: "",
    error: "",
    notice: "",
    enroll: null, // { token, step: "passkey" | "totp", secret, otpauthUri, loadingTotp }
    platformOk: null,
    audit: null,
    auditError: "",
    bootError: "",
    polling: false,
    copied: false
  };

  function L(bn, en) { return S.lang === "en" ? en : bn; }
  function $(id) { return document.getElementById(id); }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k === "checked" || k === "disabled" || k === "value") el[k] = v;
        else if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var kids = arguments[i];
      if (kids === null || kids === undefined || kids === false) continue;
      if (Array.isArray(kids)) {
        kids.forEach(function (kid) { if (kid !== null && kid !== undefined && kid !== false) el.appendChild(typeof kid === "object" ? kid : document.createTextNode(String(kid))); });
      } else {
        el.appendChild(typeof kids === "object" ? kids : document.createTextNode(String(kids)));
      }
    }
    return el;
  }

  function b64uToBuf(s) {
    s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bufToB64u(buf) {
    var bytes = new Uint8Array(buf), s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  /* ------------------------------- API client ------------------------------ */
  async function api(path, opts) {
    opts = opts || {};
    var headers = { "Accept": "application/json" };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.token) headers["Authorization"] = "Bearer " + opts.token;
    try {
      var res = await fetch(API_BASE + path, {
        method: opts.method || "GET",
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        cache: "no-store",
        credentials: "omit",
        redirect: "error"
      });
      var txt = await res.text();
      var data = null;
      try { data = JSON.parse(txt || "{}"); } catch (e) {}
      if (!data || typeof data !== "object") return { ok: false, status: res.status, error: "server_error" };
      if (!res.ok || data.ok === false) { data.ok = false; data.status = res.status; return data; }
      data.ok = true; data.status = res.status; return data;
    } catch (e) {
      return { ok: false, status: 0, error: "network" };
    }
  }
  async function apiOrThrow(path, opts) {
    var r = await api(path, opts);
    if (!r.ok) { var err = new Error(r.error || "server_error"); err.code = r.error || "server_error"; err.data = r; throw err; }
    return r;
  }

  function errText(code) {
    var M = {
      network: ["সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", "Can't reach the server. Check your internet connection and try again."],
      server_error: ["সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।", "The server had a problem. Please try again shortly."],
      bad_origin: ["এই ঠিকানা থেকে অ্যাডমিন কনসোল ব্যবহার করা যাবে না।", "This address is not allowed to use the admin console."],
      invalid_bootstrap_token: ["বুটস্ট্র্যাপ টোকেন সঠিক নয়।", "That bootstrap token is not correct."],
      already_enrolled: ["অ্যাডমিন অ্যাকাউন্ট ইতিমধ্যেই সেটআপ করা আছে।", "The admin account is already enrolled."],
      admin_not_configured: ["সার্ভারে অ্যাডমিন কনসোল এখনো কনফিগার করা হয়নি।", "The admin console is not configured on the server yet."],
      too_many_attempts: ["অনেকবার ভুল হয়েছে — সাময়িকভাবে লক করা হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।", "Too many failed attempts — temporarily locked. Try again in 15 minutes."],
      enroll_expired: ["সেটআপের সময় শেষ হয়ে গেছে। বুটস্ট্র্যাপ টোকেন দিয়ে আবার শুরু করুন।", "Setup timed out. Start again with the bootstrap token."],
      challenge_expired: ["নিরাপত্তা চ্যালেঞ্জের মেয়াদ শেষ। আবার চেষ্টা করুন।", "The security challenge expired. Please try again."],
      challenge_invalid: ["নিরাপত্তা চ্যালেঞ্জ মেলেনি। আবার চেষ্টা করুন।", "The security challenge did not match. Please try again."],
      bad_credential: ["Passkey তথ্য সঠিক নয়। আবার চেষ্টা করুন।", "The passkey data was not valid. Please try again."],
      bad_challenge: ["Passkey চ্যালেঞ্জ মেলেনি। আবার চেষ্টা করুন।", "The passkey challenge did not match. Please try again."],
      bad_origin: ["এই ঠিকানা থেকে passkey ব্যবহার করা যাবে না।", "The passkey was created for a different address."],
      bad_rp: ["Passkey-এর ঠিকানা (RP ID) মেলেনি।", "The passkey's relying party did not match."],
      bad_signature: ["Passkey যাচাই করা যায়নি।", "The passkey signature could not be verified."],
      user_not_verified: ["ডিভাইসের স্ক্রিন লক দিয়ে passkey যাচাই করতে হবে।", "The passkey must be verified with your device screen lock."],
      user_not_present: ["Passkey যাচাই সম্পন্ন হয়নি।", "The passkey verification was not completed."],
      credential_mismatch: ["Passkey মেলেনি। আবার চেষ্টা করুন।", "The passkey did not match. Please try again."],
      unsupported_key: ["এই ধরনের passkey সাপোর্ট করা হয় না।", "This kind of passkey is not supported."],
      attestation_unsupported: ["এই passkey সেটআপ সাপোর্ট করা হয় না।", "This passkey setup is not supported."],
      passkey_required_first: ["আগে passkey তৈরি করতে হবে।", "Create the passkey first."],
      enroll_incomplete: ["সেটআপ অসম্পূর্ণ। আবার শুরু করুন।", "Setup is incomplete. Please start again."],
      totp_invalid: ["Google Authenticator কোড সঠিক নয়।", "That Google Authenticator code is not correct."],
      trust_expired: ["৭২ ঘণ্টার বিশ্বস্ত মেয়াদ শেষ — আবার passkey বা OTP দিয়ে লগইন করতে হবে।", "The 72-hour trusted-device window expired — verify again with passkey or OTP."],
      session_expired: ["সেশনের মেয়াদ শেষ — আবার লগইন করুন।", "Session expired — please verify again."],
      reverify_required: ["আবার যাচাই করা দরকার — passkey বা OTP দিন।", "Verification is required again — use passkey or OTP."],
      unauthorized: ["লগইন করা নেই বা সেশনটি আর বৈধ নয়।", "Not signed in, or the session is no longer valid."],
      forbidden: ["আপনার রোলে এই কাজের অনুমতি নেই।", "Your role is not allowed to do this."],
      passkey_not_enrolled: ["কোনো passkey সেটআপ করা নেই।", "No passkey is enrolled."],
      webauthn_unsupported: ["এই ব্রাউজারে passkey (WebAuthn) সাপোর্ট নেই। Chrome বা Safari-র নতুন সংস্করণ ব্যবহার করুন।", "This browser does not support passkeys (WebAuthn). Use a recent Chrome or Safari."],
      passkey_cancelled: ["Passkey দেখানো বাতিল বা সময় শেষ হয়েছে। আবার চেষ্টা করুন।", "The passkey prompt was cancelled or timed out. Please try again."],
      passkey_security: ["Passkey চালাতে এই পাতার ঠিকানা/https যাচাই করা যায়নি।", "This page's address/https could not be verified for a passkey."],
      passkey_unsupported: ["এই ডিভাইসে passkey সাপোর্ট নেই।", "This device does not support passkeys."],
      passkey_failed: ["Passkey সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।", "Couldn't complete the passkey step. Please try again."],
      invalid_code: ["কুপন কোড ৩–১৬ অক্ষরের A–Z, 0–9, _ বা - হতে হবে।", "Coupon code must be 3–16 characters: A–Z, 0–9, _ or -."],
      invalid_kind: ["কুপনের ধরন সঠিক নয়।", "That coupon type is not valid."],
      invalid_value: ["কুপনের মান সঠিক নয় (শতকরা ১–৯০, ফ্ল্যাট ১–১০০০০০, ডেলিভারি ০)।", "That coupon value is not valid (percent 1–90, flat 1–100000, delivery 0)."],
      invalid_cap: ["সর্বোচ্চ ছাড় ০–১০০০০০ এর মধ্যে হতে হবে।", "Maximum discount must be between 0 and 100000."],
      invalid_min: ["সর্বনিম্ন অর্ডার ০–১০০০০০ এর মধ্যে হতে হবে।", "Minimum order must be between 0 and 100000."],
      invalid_expiry: ["মেয়াদ ৫ বছরের মধ্যে ভবিষ্যতের তারিখ হতে হবে।", "Expiry must be a future date within 5 years."],
      title_required: ["বাংলা ও ইংরেজি দুটি শিরোনামই লিখুন।", "Write both the Bangla and English titles."],
      invalid_colour: ["রং #RRGGBB ফরম্যাটে দিন।", "Colours must be in #RRGGBB format."],
      not_found: ["খুঁজে পাওয়া যায়নি — হয়তো ইতিমধ্যেই মুছে ফেলা হয়েছে।", "Not found — it may already have been removed."],
      invalid_action: ["এই কাজটি করা যাচ্ছে না।", "That action is not allowed."],
      store_paused: ["দোকান এখন অর্ডার নিচ্ছে না।", "The store is not taking orders right now."],
      invalid_status: ["এই অবস্থায় এই কাজটি করা যাবে না — তালিকা রিফ্রেশ করুন।", "This action is not allowed in the current status — refresh the list."],
      reason_required: ["কারণ লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a reason (at least 2 characters)."],
      note_required: ["নোট লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a note (at least 2 characters)."],
      message_required: ["গ্রাহককে পাঠানোর বার্তা লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a message for the customer (at least 2 characters)."],
      customer_unreachable: ["গ্রাহকের নোটিফিকেশন কী নেই — বার্তা পাঠানো যাচ্ছে না।", "The customer has no notification key — the message cannot be delivered."],
      invalid_amount: ["টাকার পরিমাণ সঠিক নয় (পূর্ণসংখ্যা দিন)।", "That amount is not valid (whole taka only)."],
      below_minimum: ["সর্বনিম্ন উত্তোলনের চেয়ে কম।", "Below the minimum payout amount."],
      insufficient_balance: ["পর্যাপ্ত ব্যালেন্স নেই (আগের অনুরোধগুলো বাদে)।", "Not enough available balance (pending requests are reserved)."],
      invalid_rider: ["রাইডার আইডি সঠিক নয়।", "That rider ID is not valid."],
      already_assigned: ["এই অর্ডার ইতিমধ্যেই ওই রাইডারকে দেওয়া আছে।", "This order is already assigned to that rider."],
      rider_busy: ["এই রাইডারের অন্য একটি অর্ডার চলছে।", "This rider already has another active order."],
      rider_not_approved: ["রাইডারটি অনুমোদিত নয়।", "That rider is not approved."],
      invalid_decision: ["সিদ্ধান্ত সঠিক নয়।", "That decision is not valid."]
    };
    var m = M[code] || M.server_error;
    return S.lang === "en" ? m[1] : m[0];
  }
  function credErrorCode(e) {
    if (!e) return "passkey_failed";
    if (e.name === "NotAllowedError") return "passkey_cancelled";
    if (e.name === "SecurityError") return "passkey_security";
    if (e.name === "NotSupportedError") return "passkey_unsupported";
    return "passkey_failed";
  }

  /* --------------------------------- time ---------------------------------- */
  function fmtRemaining(ms) {
    ms = Math.max(0, ms);
    var total = Math.floor(ms / 1000);
    var hh = Math.floor(total / 3600), mm = Math.floor((total % 3600) / 60), ss = total % 60;
    if (hh > 0) return L(hh + " ঘণ্টা " + mm + " মিনিট", hh + "h " + mm + "m");
    if (mm > 0) return L(mm + " মিনিট " + ss + " সেকেন্ড", mm + "m " + ss + "s");
    return L(ss + " সেকেন্ড", ss + "s");
  }
  function fmtTime(ms) {
    if (!ms) return "—";
    try { return new Date(ms).toLocaleString(S.lang === "en" ? "en-GB" : "bn-BD", { dateStyle: "medium", timeStyle: "short" }); }
    catch (e) { return new Date(ms).toLocaleString(); }
  }
  function methodLabel(m) {
    if (m === "passkey") return L("Passkey (Google / ডিভাইস স্ক্রিন লক)", "Passkey (Google / device screen lock)");
    if (m === "totp") return L("Google Authenticator OTP", "Google Authenticator OTP");
    if (m === "trusted_device") return L("বিশ্বস্ত ডিভাইস (স্বয়ংক্রিয় আনলক)", "Trusted device (automatic unlock)");
    if (m === "enroll" || m === "enroll+trust") return L("প্রথম সেটআপ", "First-time setup");
    return m || "—";
  }

  /* ------------------------------- timers ---------------------------------- */
  var tickTimer = null, pollTimer = null;

  function stopTimers() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  function startTimers() {
    stopTimers();
    tickTimer = setInterval(tickClock, 1000);
    pollTimer = setInterval(pollSession, 45000);
  }
  function tickClock() {
    if (S.view !== "console") return;
    var now = Date.now();
    if (S.trustedUntil && now >= S.trustedUntil) { lock("trust_expired"); return; }
    if (S.session && S.session.expiresAt && now >= S.session.expiresAt) { lock("expired"); return; }
    updateCountdowns();
  }
  function updateCountdowns() {
    var now = Date.now();
    document.querySelectorAll("[data-countdown]").forEach(function (el) {
      var kind = el.getAttribute("data-countdown");
      if (kind === "session" && S.session && S.session.expiresAt) el.textContent = fmtRemaining(S.session.expiresAt - now);
      else if (kind === "trust" && S.trustedUntil) el.textContent = fmtRemaining(S.trustedUntil - now);
    });
  }
  function checkExpiryOnWake() {
    if (S.view !== "console") return;
    tickClock();
    if (S.view === "console") pollSession();
  }

  /* ------------------------- session / lock management --------------------- */
  function clearDeviceLocal() {
    S.deviceToken = ""; S.deviceUntil = 0; S.trustedUntil = 0;
    writeLS(K.device, ""); writeLS(K.deviceUntil, "");
  }
  function adoptSession(r) {
    S.admin = r.admin || S.admin;
    S.session = { method: r.session.method || "", expiresAt: r.session.expiresAt || 0 };
    S.trustedUntil = r.session.trustedUntil || 0;
    if (S.trustedUntil && S.trustedUntil > S.deviceUntil) { S.deviceUntil = S.trustedUntil; writeLS(K.deviceUntil, String(S.deviceUntil)); }
  }
  function adoptLogin(r) {
    stopTimers();
    S.token = r.token || "";
    writeSS(K.token, S.token);
    S.admin = r.admin || null;
    S.session = { method: r.method || "", expiresAt: r.expiresAt || 0 };
    if (r.trust && r.trust.token) {
      S.deviceToken = r.trust.token;
      S.deviceUntil = r.trust.expiresAt || 0;
      writeLS(K.device, S.deviceToken);
      writeLS(K.deviceUntil, String(S.deviceUntil));
      S.trustedUntil = S.deviceUntil;
    } else if (r.trustedUntil && r.method === "trusted_device") {
      S.trustedUntil = r.trustedUntil;
    } else {
      // Signed in without trusting this device: forget any local trusted-device token so the next visit asks for 2FA again.
      clearDeviceLocal();
    }
    S.view = "console"; S.error = ""; S.notice = ""; S.busy = ""; S.loginTab = "passkey"; S.trustDevice = false;
    S.audit = null; S.auditError = ""; resetOps();
    render();
    startTimers();
    loadAudit();
  }
  function lock(reason) {
    var trustExpired = reason === "trust_expired" || (S.trustedUntil && Date.now() >= S.trustedUntil && S.session && S.session.expiresAt && Date.now() >= S.session.expiresAt);
    stopTimers();
    if (trustExpired) clearDeviceLocal();
    S.token = ""; writeSS(K.token, "");
    S.session = null; S.admin = null; S.trustedUntil = 0;
    S.audit = null; S.auditError = ""; S.busy = ""; S.enroll = null; resetOps();
    S.view = "login"; S.error = "";
    S.notice = trustExpired
      ? L("৭২ ঘণ্টার বিশ্বস্ত মেয়াদ শেষ হয়েছে — স্বয়ংক্রিয়ভাবে লক হয়েছে। আবার passkey অথবা Google Authenticator OTP দিয়ে লগইন করুন।", "The 72-hour trusted-device window expired — automatically locked. Verify again with your passkey or Google Authenticator OTP.")
      : (reason === "expired" ? L("সেশনের মেয়াদ শেষ — আবার লগইন করুন।", "Session expired — please verify again.") : L("কনসোল লক করা হয়েছে।", "Console locked."));
    render();
  }
  async function pollSession() {
    if (S.view !== "console" || !S.token || S.polling) return;
    S.polling = true;
    var r = await api("/v1/admin/session", { token: S.token });
    S.polling = false;
    if (S.view !== "console") return;
    if (r.ok) { adoptSession(r); updateCountdowns(); return; }
    if (r.status === 401) lock(r.error === "reverify_required" ? "trust_expired" : "expired");
  }
  async function lockNow(forget) {
    if (S.busy) return;
    S.busy = "lock"; S.error = ""; render();
    var token = S.token;
    var body = { forgetDevice: !!forget };
    if (forget && S.deviceToken) body.deviceToken = S.deviceToken;
    if (token) await api("/v1/admin/logout", { method: "POST", body: body, token: token });
    stopTimers();
    S.busy = "";
    S.token = ""; writeSS(K.token, "");
    S.session = null; S.admin = null; S.trustedUntil = 0; S.audit = null; S.auditError = "";
    if (forget) clearDeviceLocal();
    S.view = "login"; S.error = "";
    S.notice = forget
      ? L("সেশন শেষ এবং এই ডিভাইসকে বিশ্বস্ত তালিকা থেকে মুছে ফেলা হয়েছে।", "Signed out and this device was removed from the trusted list.")
      : (S.deviceToken && S.deviceUntil > Date.now()
        ? L("লক করা হয়েছে। এই ডিভাইসটি বিশ্বস্ত হিসেবে সক্রিয় আছে — নিচের বোতামে আনলক করুন, অথবা passkey/OTP দিন।", "Locked. This device is still trusted — unlock below, or use passkey/OTP.")
        : L("লক করা হয়েছে। আবার passkey বা Google Authenticator OTP দিয়ে লগইন করুন।", "Locked. Verify again with your passkey or Google Authenticator OTP."));
    render();
  }
  async function refreshNow() {
    if (S.busy) return;
    S.busy = "refresh"; S.error = ""; render();
    var r = await api("/v1/admin/session", { token: S.token });
    S.busy = "";
    if (r.ok) { adoptSession(r); await loadAudit(); render(); return; }
    if (r.status === 401) { lock(r.error === "reverify_required" ? "trust_expired" : "expired"); return; }
    S.error = errText(r.error); render();
  }
  async function loadAudit() {
    if (!S.token) return;
    var r = await api("/v1/admin/ops/audit", { token: S.token });
    if (r.ok) { S.audit = Array.isArray(r.entries) ? r.entries : []; S.auditError = ""; }
    else if (r.status === 401) { lock(r.error === "reverify_required" ? "trust_expired" : "expired"); return; }
    else if (r.status === 403) { S.audit = null; S.auditError = L("আপনার রোলে অডিট লগ দেখার অনুমতি নেই (শুধু super_admin পারে)।", "Your role is not allowed to view the audit log (super_admin only)."); }
    else { S.auditError = errText(r.error); }
    if (S.view === "console") render();
  }

  /* ------------------------------ login actions ---------------------------- */
  async function unlockTrusted() {
    if (S.busy) return;
    S.busy = "trusted"; S.error = ""; S.notice = ""; render();
    var r = await api("/v1/admin/login/trusted", { method: "POST", body: { deviceToken: S.deviceToken } });
    S.busy = "";
    if (r.ok) { adoptLogin(r); return; }
    if (r.status === 401) { clearDeviceLocal(); S.notice = errText(r.error === "trust_expired" ? "trust_expired" : "unauthorized"); }
    else S.error = errText(r.error);
    render();
  }
  async function passkeyLogin() {
    if (S.busy) return;
    if (!window.PublicKeyCredential || !navigator.credentials) { S.error = errText("webauthn_unsupported"); render(); return; }
    S.busy = "login"; S.error = ""; S.notice = ""; render();
    try {
      var optRes = await apiOrThrow("/v1/admin/login/passkey/options", { method: "POST", body: {} });
      var o = optRes.options || {};
      var publicKey = {
        challenge: b64uToBuf(o.challenge),
        rpId: o.rpId,
        allowCredentials: (o.allowCredentials || []).map(function (c) { return { type: c.type || "public-key", id: b64uToBuf(c.id), transports: c.transports || [] }; }),
        userVerification: o.userVerification || "required",
        timeout: o.timeout || 60000
      };
      var cred;
      try { cred = await navigator.credentials.get({ publicKey: publicKey }); }
      catch (e) { var ce = new Error("passkey"); ce.code = credErrorCode(e); throw ce; }
      if (!cred || !cred.response) { var ne = new Error("passkey"); ne.code = "passkey_failed"; throw ne; }
      var resp = cred.response;
      var verify = await apiOrThrow("/v1/admin/login/passkey/verify", {
        method: "POST",
        body: {
          challengeId: optRes.challengeId,
          trustDevice: !!S.trustDevice,
          credential: {
            id: cred.id,
            clientDataJSON: bufToB64u(resp.clientDataJSON),
            authenticatorData: bufToB64u(resp.authenticatorData),
            signature: bufToB64u(resp.signature)
          }
        }
      });
      S.busy = "";
      adoptLogin(verify);
    } catch (e) {
      S.busy = ""; S.error = errText(e && e.code ? e.code : "server_error"); render();
    }
  }
  async function totpLogin() {
    if (S.busy) return;
    var el = $("totp-code");
    var code = String(el ? el.value : "").replace(/\D/g, "");
    if (!/^\d{6}$/.test(code)) { S.error = L("৬ সংখ্যার কোড লিখুন।", "Enter the 6-digit code."); render(); return; }
    S.busy = "login"; S.error = ""; S.notice = ""; render();
    var r = await api("/v1/admin/login/totp", { method: "POST", body: { code: code, trustDevice: !!S.trustDevice } });
    S.busy = "";
    if (r.ok) { adoptLogin(r); return; }
    S.error = errText(r.error);
    render();
  }

  /* --------------------------- enrollment actions -------------------------- */
  async function enrollStart() {
    if (S.busy) return;
    var el = $("bootstrap-token");
    var token = String(el ? el.value : "").trim();
    if (!token) { S.error = L("বুটস্ট্র্যাপ টোকেন লিখুন।", "Enter the bootstrap token."); render(); return; }
    S.busy = "enroll"; S.error = ""; render();
    var r = await api("/v1/admin/enroll/start", { method: "POST", body: { bootstrapToken: token } });
    S.busy = "";
    if (!r.ok) { S.error = errText(r.error); render(); return; }
    S.enroll = { token: r.enrollToken, step: "passkey", secret: "", otpauthUri: "", loadingTotp: false };
    S.error = ""; render();
  }
  async function enrollPasskey() {
    if (S.busy || !S.enroll) return;
    if (!window.PublicKeyCredential || !navigator.credentials) { S.error = errText("webauthn_unsupported"); render(); return; }
    S.busy = "enroll"; S.error = ""; render();
    try {
      var optRes = await apiOrThrow("/v1/admin/enroll/passkey/options", { method: "POST", body: {}, token: S.enroll.token });
      var o = optRes.options || {};
      var publicKey = {
        challenge: b64uToBuf(o.challenge),
        rp: o.rp,
        user: { id: b64uToBuf(o.user.id), name: o.user.name, displayName: o.user.displayName },
        pubKeyCredParams: o.pubKeyCredParams,
        timeout: o.timeout || 60000,
        attestation: o.attestation || "none",
        authenticatorSelection: o.authenticatorSelection
      };
      var cred;
      try { cred = await navigator.credentials.create({ publicKey: publicKey }); }
      catch (e) { var ce = new Error("passkey"); ce.code = credErrorCode(e); throw ce; }
      if (!cred || !cred.response) { var ne = new Error("passkey"); ne.code = "passkey_failed"; throw ne; }
      var resp = cred.response;
      var transports = typeof resp.getTransports === "function" ? resp.getTransports() : [];
      await apiOrThrow("/v1/admin/enroll/passkey/verify", {
        method: "POST",
        token: S.enroll.token,
        body: {
          challengeId: optRes.challengeId,
          label: "Admin device",
          credential: { id: cred.id, clientDataJSON: bufToB64u(resp.clientDataJSON), attestationObject: bufToB64u(resp.attestationObject), transports: transports }
        }
      });
      S.enroll.step = "totp";
      S.busy = "";
      await loadEnrollTotp();
    } catch (e) {
      S.busy = "";
      S.error = errText(e && e.code ? e.code : "server_error");
      if (e && (e.code === "enroll_expired" || e.code === "challenge_expired")) { S.enroll = null; }
      render();
    }
  }
  async function loadEnrollTotp() {
    if (!S.enroll) return;
    S.enroll.loadingTotp = true; S.error = ""; render();
    var r = await api("/v1/admin/enroll/totp/start", { method: "POST", body: {}, token: S.enroll.token });
    if (!S.enroll) return;
    S.enroll.loadingTotp = false;
    if (!r.ok) {
      S.error = errText(r.error);
      if (r.error === "enroll_expired") S.enroll = null;
      render(); return;
    }
    S.enroll.secret = r.secret; S.enroll.otpauthUri = r.otpauthUri;
    render();
  }
  async function enrollFinish() {
    if (S.busy || !S.enroll) return;
    var el = $("totp-code");
    var code = String(el ? el.value : "").replace(/\D/g, "");
    if (!/^\d{6}$/.test(code)) { S.error = L("অ্যাপে দেখানো ৬ সংখ্যার কোডটি লিখুন।", "Enter the 6-digit code shown in the app."); render(); return; }
    S.busy = "enroll"; S.error = ""; render();
    var r = await api("/v1/admin/enroll/finish", { method: "POST", token: S.enroll.token, body: { code: code, trustDevice: !!S.trustDevice } });
    S.busy = "";
    if (r.ok) { S.enroll = null; adoptLogin(r); return; }
    S.error = errText(r.error);
    if (r.error === "too_many_attempts" || r.error === "enroll_expired") S.enroll = null;
    render();
  }
  async function copySecret() {
    if (!S.enroll || !S.enroll.secret) return;
    try { await navigator.clipboard.writeText(S.enroll.secret); S.copied = true; render(); setTimeout(function () { S.copied = false; render(); }, 1800); }
    catch (e) { S.error = L("কপি করা যায়নি — সিক্রেটটি হাতে লিখে নিন।", "Couldn't copy — please write the secret down manually."); render(); }
  }
  function formatSecret(secret) { return String(secret || "").replace(/(.{4})/g, "$1 ").trim(); }

  /* ---------------------------------- boot --------------------------------- */
  async function detectPlatform() {
    try {
      if (window.PublicKeyCredential && typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function") {
        S.platformOk = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      } else S.platformOk = false;
    } catch (e) { S.platformOk = false; }
  }
  async function boot() {
    S.view = "loading"; render();
    await detectPlatform();
    var st = await api("/v1/admin/status");
    if (!st.ok) { S.bootError = errText(st.error); S.view = "error"; render(); return; }
    S.status = st;
    if (!st.configured) { S.view = "unconfigured"; render(); return; }
    if (!st.enrolled) { S.view = "enroll"; S.enroll = null; render(); return; }

    // Already have a session in this tab?
    if (S.token) {
      var sr = await api("/v1/admin/session", { token: S.token });
      if (sr.ok) {
        adoptSession(sr);
        resetOps();
        S.view = "console"; S.error = ""; render(); startTimers(); loadAudit(); return;
      }
      S.token = ""; writeSS(K.token, "");
    }
    // Trusted device: reopen without another passkey/TOTP prompt until the 72 h trust expires.
    if (S.deviceToken) {
      S.view = "loading"; render();
      var tr = await api("/v1/admin/login/trusted", { method: "POST", body: { deviceToken: S.deviceToken } });
      if (tr.ok) { adoptLogin(tr); return; }
      if (tr.status === 401) {
        var expired = tr.error === "trust_expired";
        clearDeviceLocal();
        S.notice = expired
          ? L("এই ডিভাইসের ৭২ ঘণ্টার বিশ্বস্ত মেয়াদ শেষ — স্বয়ংক্রিয়ভাবে লক হয়েছে। আবার passkey অথবা Google Authenticator OTP দিয়ে লগইন করুন।", "This device's 72-hour trusted window has ended — automatically locked. Verify again with your passkey or Google Authenticator OTP.")
          : errText(tr.error);
      } else { S.bootError = errText(tr.error); S.view = "error"; render(); return; }
    }
    S.view = "login"; render();
  }

  /* --------------------------------- render -------------------------------- */
  function topbar() {
    return h("header", { class: "topbar" },
      h("div", { class: "brand" },
        h("span", { class: "brand-mark", "aria-hidden": "true" }, "MF"),
        h("span", null, "Meera Foodi", h("small", { text: L("প্রাইভেট কনসোল", "Private console") }))
      ),
      h("button", { type: "button", class: "lang-btn", onclick: toggleLang, "aria-label": "Language" }, S.lang === "en" ? "বাংলা" : "English")
    );
  }
  function toggleLang() {
    S.lang = S.lang === "en" ? "bn" : "en";
    writeLS(K.lang, S.lang);
    document.documentElement.setAttribute("lang", S.lang);
    render();
  }
  function alertBox(kind, text) {
    if (!text) return null;
    var cls = kind === "error" ? "alert-err" : kind === "warn" ? "alert-warn" : kind === "ok" ? "alert-ok" : "alert-info";
    return h("div", { class: "alert " + cls, role: kind === "error" ? "alert" : "status" }, text);
  }
  function addAlert(parent, kind, text) { var el = alertBox(kind, text); if (el) parent.appendChild(el); }
  function spinner(label) { return h("div", { class: "loading-box" }, h("span", { class: "spinner", "aria-hidden": "true" }), label); }

  function render() {
    var app = $("app");
    if (!app) return;
    app.textContent = "";
    document.documentElement.setAttribute("lang", S.lang);
    document.title = L("মীরা ফুডি কনসোল", "Meera Foodi Console");
    if (S.view === "console") { app.appendChild(renderConsole()); updateCountdowns(); return; }
    app.appendChild(topbar());
    var main;
    if (S.view === "loading") main = h("div", { class: "center-wrap" }, h("div", { class: "card auth-card" }, spinner(L("নিরাপদভাবে যাচাই করা হচ্ছে…", "Checking securely…"))));
    else if (S.view === "error") main = h("div", { class: "center-wrap" }, h("div", { class: "card auth-card" },
      h("div", { class: "eyebrow", text: L("সংযোগ সমস্যা", "Connection problem") }),
      h("h1", { text: L("সার্ভারের সাথে কথা বলা যাচ্ছে না", "Can't reach the server") }),
      alertBox("error", S.bootError || L("ইন্টারনেট দেখে আবার চেষ্টা করুন।", "Check your internet and try again.")),
      h("button", { type: "button", class: "btn btn-primary btn-block mt-3", onclick: boot }, L("আবার চেষ্টা করুন", "Try again"))
    ));
    else if (S.view === "unconfigured") main = h("div", { class: "center-wrap" }, h("div", { class: "card auth-card" },
      h("div", { class: "eyebrow", text: L("সেটআপ বাকি", "Setup pending") }),
      h("h1", { text: L("কনসোল এখনো চালু করা হয়নি", "Console not enabled yet") }),
      h("p", { class: "lead", text: L("সার্ভারে ADMIN_HOST ও ADMIN_BOOTSTRAP_TOKEN সেট করা হলে এই পাতায় প্রথমবারের সেটআপ (passkey + Google Authenticator) দেখা যাবে।", "Once ADMIN_HOST and ADMIN_BOOTSTRAP_TOKEN are configured on the server, first-time setup (passkey + Google Authenticator) will appear here.") })
    ));
    else if (S.view === "enroll") main = renderEnroll();
    else if (S.view === "login") main = renderLogin();
    else main = renderConsole();
    app.appendChild(main);
    updateCountdowns();
  }

  function renderLogin() {
    var card = h("div", { class: "card auth-card" });
    card.appendChild(h("div", { class: "eyebrow", text: L("অ্যাডমিন প্রবেশ", "Admin access") }));
    card.appendChild(h("h1", { text: L("দুই ধাপে যাচাই করে লগইন", "Two-factor login") }));
    card.appendChild(h("p", { class: "lead", text: L("প্রতিবার লগইনে passkey (Google Password Manager / ডিভাইস স্ক্রিন লক) অথবা দ্বিতীয় অপশন হিসেবে Google Authenticator-এর ৬ সংখ্যার কোড লাগবে।", "Every login needs your passkey (Google Password Manager / device screen lock) or, as the second option, a 6-digit Google Authenticator code.") }));

    addAlert(card, "info", S.notice);
    addAlert(card, "error", S.error);

    // Trusted device unlock banner (after "Lock now" or when a trusted token still lives in this browser)
    if (S.deviceToken && S.deviceUntil > Date.now()) {
      card.appendChild(h("div", { class: "alert alert-ok", style: null },
        h("div", null,
          h("div", null, L("এই ডিভাইসটি বিশ্বস্ত — আরও ", "This device is trusted for another "), h("b", { "data-countdown": "trust" }, ""), L(" পর্যন্ত passkey ছাড়াই আনলক করা যাবে।", " without a passkey prompt.")),
          h("button", { type: "button", class: "btn btn-green btn-sm mt-2", disabled: !!S.busy, onclick: unlockTrusted }, S.busy === "trusted" ? L("আনলক হচ্ছে…", "Unlocking…") : L("বিশ্বস্ত ডিভাইস দিয়ে আনলক করুন", "Unlock with trusted device"))
        )
      ));
    }

    var tabs = h("div", { class: "tabs", role: "tablist" },
      h("button", { type: "button", class: "tab" + (S.loginTab === "passkey" ? " on" : ""), role: "tab", "aria-selected": S.loginTab === "passkey" ? "true" : "false", onclick: function () { S.loginTab = "passkey"; S.error = ""; render(); } }, L("Passkey (Google)", "Passkey (Google)")),
      h("button", { type: "button", class: "tab" + (S.loginTab === "totp" ? " on" : ""), role: "tab", "aria-selected": S.loginTab === "totp" ? "true" : "false", onclick: function () { S.loginTab = "totp"; S.error = ""; render(); } }, L("Authenticator OTP", "Authenticator OTP"))
    );
    card.appendChild(tabs);

    var panel = h("div", { class: "tab-panel" });
    if (S.loginTab === "passkey") {
      if (S.platformOk === false) panel.appendChild(alertBox("warn", L("এই ব্রাউজার/ডিভাইসে প্ল্যাটফর্ম passkey পাওয়া যাচ্ছে না। ফোন বা কম্পিউটারের স্ক্রিন লকসহ Chrome ব্যবহার করুন, অথবা পাশের ট্যাব থেকে Google Authenticator OTP দিন।", "No platform passkey is available in this browser/device. Use Chrome with your phone or computer screen lock, or use the Google Authenticator OTP tab.")));
      panel.appendChild(h("p", { class: "small muted", text: L("ফোনের স্ক্রিন লক, ফিঙ্গারপ্রিন্ট বা Google Password Manager দিয়ে passkey যাচাই হবে।", "Verify with your phone's screen lock, fingerprint or Google Password Manager.") }));
      panel.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!S.busy, onclick: passkeyLogin }, S.busy === "login" ? L("যাচাই হচ্ছে…", "Verifying…") : L("Passkey দিয়ে লগইন করুন", "Log in with passkey")));
    } else {
      panel.appendChild(h("div", { class: "field" },
        h("span", { text: L("Google Authenticator কোড", "Google Authenticator code") }),
        h("input", { id: "totp-code", class: "input code", type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", placeholder: "••••••", "aria-label": "6-digit code" })
      ));
      panel.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!S.busy, onclick: totpLogin }, S.busy === "login" ? L("যাচাই হচ্ছে…", "Verifying…") : L("OTP দিয়ে লগইন করুন", "Log in with OTP")));
      panel.appendChild(h("p", { class: "hint", text: L("Google Authenticator অ্যাপে “Meera Foodi” অ্যাকাউন্টের ৬ সংখ্যার কোডটি ৩০ সেকেন্ড পর পর বদলায়।", "The 6-digit code for the “Meera Foodi” account in Google Authenticator changes every 30 seconds.") }));
    }
    card.appendChild(panel);

    card.appendChild(h("label", { class: "check-row mt-3" },
      h("input", { type: "checkbox", checked: !!S.trustDevice, onchange: function (e) { S.trustDevice = !!e.target.checked; } }),
      h("span", null, L("এই ডিভাইসটি ৭২ ঘণ্টার জন্য বিশ্বস্ত হিসেবে রাখুন — এর মধ্যে আবার passkey/OTP চাইবে না। ৭২ ঘণ্টা শেষে স্বয়ংক্রিয়ভাবে লক হবে এবং আবার যাচাই করতে হবে।", "Trust this device for 72 hours — no passkey/OTP prompt within that window. After 72 hours it locks automatically and asks for verification again."))
    ));
    card.appendChild(h("p", { class: "hint", text: L("১০ বার ভুল হলে এই ঠিকানা থেকে ১৫ মিনিটের জন্য লগইন লক হয়ে যাবে।", "10 failed attempts lock this address out for 15 minutes.") }));
    return h("div", { class: "center-wrap" }, card);
  }

  function renderEnroll() {
    var card = h("div", { class: "card auth-card" });
    card.appendChild(h("div", { class: "eyebrow", text: L("প্রথমবারের সেটআপ", "First-time setup") }));
    if (!S.enroll) {
      card.appendChild(h("h1", { text: L("অ্যাডমিন কনসোল সেটআপ", "Set up the admin console") }));
      card.appendChild(h("p", { class: "lead", text: L("বুটস্ট্র্যাপ টোকেন দিয়ে শুরু করুন। এরপর প্রথমে passkey (Google Password Manager / ডিভাইস স্ক্রিন লক) এবং তারপর Google Authenticator-এর TOTP সেটআপ করতে হবে — দুটোই বাধ্যতামূলক।", "Start with the bootstrap token. Then enroll a passkey (Google Password Manager / device screen lock) and a Google Authenticator TOTP secret — both are required.") }));
      addAlert(card, "error", S.error);
      card.appendChild(h("label", { class: "field mt-3" },
        h("span", { text: L("বুটস্ট্র্যাপ টোকেন", "Bootstrap token") }),
        h("input", { id: "bootstrap-token", class: "input", type: "password", autocomplete: "off", spellcheck: "false", placeholder: "••••••••••••", "aria-label": "Bootstrap token" })
      ));
      card.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!S.busy, onclick: enrollStart }, S.busy === "enroll" ? L("যাচাই হচ্ছে…", "Checking…") : L("সেটআপ শুরু করুন", "Start setup")));
      card.appendChild(h("p", { class: "hint", text: L("টোকেনটি শুধু প্রথমবারের সেটআপের জন্য; একবার সেটআপ শেষ হলে আর কাজ করবে না।", "The token only works for first-time setup; once an admin exists it stops working.") }));
      return h("div", { class: "center-wrap" }, card);
    }

    var step = S.enroll.step;
    card.appendChild(h("h1", { text: step === "passkey" ? L("ধাপ ১: Passkey তৈরি করুন", "Step 1: Create your passkey") : L("ধাপ ২: Google Authenticator যোগ করুন", "Step 2: Add Google Authenticator") }));
    card.appendChild(h("div", { class: "steps", "aria-hidden": "true" },
      h("span", { class: "step-dot on" }),
      h("span", { class: "step-dot" + (step === "totp" ? " on" : "") })
    ));
    addAlert(card, "error", S.error);

    if (step === "passkey") {
      card.appendChild(h("p", { class: "lead", text: L("এই ব্রাউজারের ডিভাইস স্ক্রিন লক / Google Password Manager একটি passkey তৈরি করবে। এটি শুধু আপনার ডিভাইসেই থাকে — সার্ভারে শুধু পাবলিক কী জমা হয়।", "Your browser's screen lock / Google Password Manager will create a passkey. It stays on your device; the server only stores the public key.") }));
      if (S.platformOk === false) addAlert(card, "warn", L("এই ব্রাউজার/ডিভাইসে প্ল্যাটফর্ম passkey (Google Password Manager) পাওয়া যাচ্ছে না। ফোন বা কম্পিউটারের স্ক্রিন লকসহ Chrome-এ খুলে চেষ্টা করুন।", "No platform passkey (Google Password Manager) was found in this browser/device. Open this page in Chrome on a phone or computer with a screen lock."));
      card.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!S.busy, onclick: enrollPasskey }, S.busy === "enroll" ? L("অপেক্ষা করুন…", "Please wait…") : L("Passkey তৈরি করুন", "Create passkey")));
    } else {
      if (S.enroll.loadingTotp || !S.enroll.secret) {
        card.appendChild(spinner(L("TOTP সিক্রেট তৈরি হচ্ছে…", "Creating the TOTP secret…")));
        if (!S.enroll.loadingTotp) setTimeout(loadEnrollTotp, 0);
      } else {
        card.appendChild(h("p", { class: "lead", text: L("Google Authenticator অ্যাপে নিচের সিক্রেটটি যোগ করুন। সময়ভিত্তিক (Time-based) এবং ৬ সংখ্যার কোড নির্বাচন করুন।", "Add the secret below in the Google Authenticator app. Use time-based, 6-digit codes.") }));
        card.appendChild(h("div", { class: "secret-box" },
          h("span", { class: "secret", "aria-label": "TOTP secret" }, formatSecret(S.enroll.secret)),
          h("button", { type: "button", class: "btn btn-sm", onclick: copySecret }, S.copied ? L("কপি হয়েছে ✓", "Copied ✓") : L("সিক্রেট কপি করুন", "Copy secret"))
        ));
        card.appendChild(h("p", { class: "hint", text: L("Google Authenticator → + → “Enter a setup key” → অ্যাকাউন্টের নাম “Meera Foodi” → Key-তে সিক্রেটটি বসান → Time-based → Add। ফোনে অ্যাপ থাকলে নিচের লিংকটিও কাজ করতে পারে:", "Google Authenticator → + → “Enter a setup key” → account name “Meera Foodi” → paste the secret as Key → Time-based → Add. On a phone the link below may also open the app:") }));
        card.appendChild(h("p", { class: "mt-2" }, h("a", { href: S.enroll.otpauthUri, class: "small" }, L("otpauth:// লিংক খুলুন (ফোনে)", "Open otpauth:// link (on phone)"))));
        card.appendChild(h("label", { class: "field mt-3" },
          h("span", { text: L("অ্যাপে দেখানো ৬ সংখ্যার কোড", "6-digit code shown in the app") }),
          h("input", { id: "totp-code", class: "input code", type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", placeholder: "••••••", "aria-label": "6-digit code" })
        ));
        card.appendChild(h("label", { class: "check-row mt-3" },
          h("input", { type: "checkbox", checked: !!S.trustDevice, onchange: function (e) { S.trustDevice = !!e.target.checked; } }),
          h("span", null, L("এই ডিভাইসটিকে ৭২ ঘণ্টার জন্য বিশ্বস্ত হিসেবে রাখুন", "Trust this device for 72 hours"))
        ));
        card.appendChild(h("button", { type: "button", class: "btn btn-green btn-block mt-3", disabled: !!S.busy, onclick: enrollFinish }, S.busy === "enroll" ? L("সেটআপ সম্পন্ন হচ্ছে…", "Finishing setup…") : L("যাচাই করে সেটআপ শেষ করুন", "Verify & finish setup")));
      }
    }
    return h("div", { class: "center-wrap" }, card);
  }

  /* ------------------------- partner & catalogue ops ---------------------- */
  var OPS = {
    tab: "overview", loading: "",
    overview: null, ovErr: "", ovLimited: false,
    list: null, listErr: "", listLimited: false, type: "", status: "",
    detail: null, detailErr: "", detailId: "",
    products: null, prodErr: "", prodStatus: "pending",
    tickets: null, ticketsErr: "", ticketStatus: "", ticketBusy: "", ticketQuery: "",
    fees: null, feesErr: "", notice: "", error: "",
    orders: null, ordersErr: "", orderStatus: "", ordersStats: null, orderDetailId: "",
    riders: null, ridersErr: "", orderActionErr: "", orderActionBusy: "",
    bookings: null, bookingsErr: "", bookingStatus: "", bookingsStats: null, bookingDetailId: "",
    reviews: null, reviewsErr: "", reviewStatus: "pending", reviewsStats: null,
    coupons: null, couponsErr: "", couponBusy: "", couponDraft: emptyCouponDraft(),
    payouts: null, payoutsErr: "", payoutStatus: "pending", payoutsStats: null, payoutBusy: "",
    profileReqs: null, profileReqsErr: "", profileReqStatus: "pending", profileReqBusy: ""
  };
  function resetOps() {
    OPS.tab = "overview"; OPS.loading = ""; OPS.overview = null; OPS.ovErr = ""; OPS.ovLimited = false;
    OPS.list = null; OPS.listErr = ""; OPS.listLimited = false; OPS.type = ""; OPS.status = "";
    OPS.detail = null; OPS.detailErr = ""; OPS.detailId = "";
    OPS.products = null; OPS.prodErr = ""; OPS.prodStatus = "pending";
    OPS.tickets = null; OPS.ticketsErr = ""; OPS.ticketStatus = ""; OPS.ticketBusy = ""; OPS.ticketQuery = "";
    OPS.fees = null; OPS.feesErr = ""; OPS.notice = ""; OPS.error = "";
    OPS.orders = null; OPS.ordersErr = ""; OPS.orderStatus = ""; OPS.ordersStats = null; OPS.orderDetailId = "";
    OPS.riders = null; OPS.ridersErr = ""; OPS.orderActionErr = ""; OPS.orderActionBusy = "";
    OPS.bookings = null; OPS.bookingsErr = ""; OPS.bookingStatus = ""; OPS.bookingsStats = null; OPS.bookingDetailId = "";
    OPS.reviews = null; OPS.reviewsErr = ""; OPS.reviewStatus = "pending"; OPS.reviewsStats = null;
    OPS.coupons = null; OPS.couponsErr = ""; OPS.couponBusy = ""; OPS.couponDraft = emptyCouponDraft();
    OPS.payouts = null; OPS.payoutsErr = ""; OPS.payoutStatus = "pending"; OPS.payoutsStats = null; OPS.payoutBusy = "";
    OPS.profileReqs = null; OPS.profileReqsErr = ""; OPS.profileReqStatus = "pending"; OPS.profileReqBusy = "";
  }
  function emptyCouponDraft() {
    return { code: "", kind: "percent", value: "", cap: "", min: "", c1: "#C8440B", c2: "#F4A300", emoji: "🎟️",
      titleEn: "", titleBn: "", descEn: "", descBn: "", active: true, expireDate: "" };
  }
  function couponDraftFrom(c) {
    if (!c) return emptyCouponDraft();
    var ex = "";
    if (c.expiresAt) { try { ex = new Date(c.expiresAt + 6 * 3600000).toISOString().slice(0, 10); } catch (e) { ex = ""; } }
    return {
      code: c.code || "", kind: c.kind || "flat", value: String(c.value === undefined ? "" : c.value),
      cap: c.cap ? String(c.cap) : "", min: c.min ? String(c.min) : "",
      c1: c.c1 || "#C8440B", c2: c.c2 || "#F4A300", emoji: c.emoji || "🎟️",
      titleEn: c.titleEn || "", titleBn: c.titleBn || "", descEn: c.descEn || "", descBn: c.descBn || "",
      active: c.active !== false, expireDate: ex
    };
  }
  async function opsApi(path, opts) {
    opts = opts || {};
    var r = await api(path, { method: opts.method || "GET", body: opts.body, token: S.token });
    if (r.status === 401) { lock(r.error === "reverify_required" ? "trust_expired" : "expired"); }
    return r;
  }
  function taka(n) {
    var v = Math.round((Number(n) || 0) * 100) / 100;
    return "৳" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  function fmtDate(ms) { return ms ? fmtTime(ms) : "—"; }
  function opsNotice(kind, text) { OPS.notice = text ? { kind: kind, text: text } : ""; }
  function opsError(r, fallback) { return errText((r && r.error) || fallback || "server_error"); }

  var APP_STATUS = {
    pending_review: ["পর্যালোচনার অপেক্ষায়", "Pending review"],
    needs_info: ["তথ্য বাকি", "Needs info"],
    approved: ["অনুমোদিত", "Approved"],
    rejected: ["প্রত্যাখ্যাত", "Rejected"]
  };
  function statusPill(status) {
    var m = APP_STATUS[status] || [status, status];
    var cls = status === "approved" ? "pill" : status === "rejected" ? "pill pill-red" : "pill pill-warn";
    return h("span", { class: cls, text: L(m[0], m[1]) });
  }
  var FIELD_LABELS = {
    phone: ["ফোন", "Phone"], fullName: ["পূর্ণ নাম", "Full name"], ownerName: ["মালিকের নাম", "Owner name"], shopName: ["দোকানের নাম", "Shop name"],
    category: ["ক্যাটাগরি", "Category"], nidNumber: ["NID নম্বর", "NID number"], nidFront: ["NID সামনের ছবি", "NID front"], nidBack: ["NID পেছনের ছবি", "NID back"],
    licenceNumber: ["লাইসেন্স নম্বর", "Licence number"], licencePhoto: ["লাইসেন্সের ছবি", "Licence photo"],
    vehicleType: ["বাহন", "Vehicle"], vehicleModel: ["মডেল", "Model"], vehicleReg: ["রেজিস্ট্রেশন", "Registration"], vehiclePhoto: ["বাহনের ছবি", "Vehicle photo"],
    shopPhotos: ["দোকানের ছবি", "Shop photos"], tradeLicenceNo: ["ট্রেড লাইসেন্স নম্বর", "Trade licence no."], tradeLicencePhoto: ["ট্রেড লাইসেন্সের ছবি", "Trade licence photo"],
    selfiePhoto: ["সেলফি (ফেস যাচাই)", "Selfie (face check)"], faceReadyAt: ["ফেস যাচাইয়ের প্রস্তুত সময়", "Face verification ready time"],
    email: ["ইমেইল", "Email"], notes: ["অতিরিক্ত তথ্য", "Notes"], name: ["নাম", "Name"], addressLine: ["ঠিকানা", "Address"],
    "presentAddress.areaId": ["বর্তমান এলাকা", "Present area"], "presentAddress.line": ["বর্তমান ঠিকানা", "Present address"],
    "permanentAddress.areaId": ["স্থায়ী এলাকা", "Permanent area"], "permanentAddress.line": ["স্থায়ী ঠিকানা", "Permanent address"],
    "account.method": ["পেআউট পদ্ধতি", "Payout method"], "account.name": ["অ্যাকাউন্টের নাম", "Account name"], "account.number": ["অ্যাকাউন্ট নম্বর", "Account number"], "account.bankName": ["ব্যাংকের নাম", "Bank name"]
  };
  var ISSUE_CODES = {
    required: ["আবশ্যক — দেওয়া হয়নি", "required — missing"], invalid_phone: ["ফোন নম্বর সঠিক নয়", "invalid phone"], invalid_nid: ["NID ১০–১৭ সংখ্যার হতে হবে", "NID must be 10–17 digits"],
    invalid_mobile: ["মোবাইল নম্বর সঠিক নয়", "invalid mobile number"], invalid_account: ["অ্যাকাউন্ট নম্বর সঠিক নয়", "invalid account number"], media_missing: ["ছবি পাওয়া যায়নি — আবার আপলোড করুন", "photo missing — upload again"],
    invalid_email: ["ইমেইল সঠিক নয়", "invalid email"]
  };
  function issueText(it) {
    var lab = FIELD_LABELS[it.field] || [it.field, it.field];
    var code = ISSUE_CODES[it.code] || [it.code, it.code];
    return L(lab[0], lab[1]) + " — " + L(code[0], code[1]);
  }
  function mediaImg(id, label) {
    if (!id || !/^[a-f0-9]{24}$/.test(String(id))) return null;
    var a = h("a", { class: "ops-media", href: API_BASE + "/v1/media/" + id, target: "_blank", rel: "noopener noreferrer", title: label || "photo" },
      h("img", { src: API_BASE + "/v1/media/" + id, alt: label || "uploaded photo", loading: "lazy" }));
    return a;
  }

  async function loadOpsOverview() {
    if (OPS.loading) return;
    OPS.loading = "overview"; OPS.ovErr = "";
    var r = await opsApi("/v1/admin/ops/overview");
    OPS.loading = "";
    if (r.ok) { OPS.overview = r; OPS.ovErr = ""; OPS.ovLimited = !!r.listLimited; } else OPS.ovErr = r.error || "server_error";
    render();
  }
  async function loadOpsPartners() {
    if (OPS.loading) return;
    OPS.loading = "partners"; OPS.listErr = "";
    var qs = "?type=" + encodeURIComponent(OPS.type) + "&status=" + encodeURIComponent(OPS.status);
    var r = await opsApi("/v1/admin/ops/partners" + qs);
    OPS.loading = "";
    if (r.ok) { OPS.list = r.applications || []; OPS.listErr = ""; OPS.listLimited = !!r.listLimited; } else OPS.listErr = r.error || "server_error";
    render();
  }
  async function loadOpsPartner(id) {
    if (OPS.loading) return;
    OPS.loading = "detail"; OPS.detailErr = ""; OPS.detailId = id;
    if (OPS.detail && OPS.detail.application && OPS.detail.application.id !== id) OPS.detail = null;
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(id));
    OPS.loading = "";
    if (r.ok) { OPS.detail = r; OPS.detailErr = ""; } else { OPS.detail = null; OPS.detailErr = r.error || "server_error"; }
    render();
  }
  async function loadOpsProducts() {
    if (OPS.loading) return;
    OPS.loading = "products"; OPS.prodErr = "";
    var r = await opsApi("/v1/admin/ops/products?status=" + encodeURIComponent(OPS.prodStatus));
    OPS.loading = "";
    if (r.ok) { OPS.products = r.products || []; OPS.prodErr = ""; } else OPS.prodErr = r.error || "server_error";
    render();
  }
  async function loadOpsTickets() {
    if (OPS.loading) return;
    OPS.loading = "tickets"; OPS.ticketsErr = "";
    var r = await opsApi("/v1/admin/ops/support?status=" + encodeURIComponent(OPS.ticketStatus));
    OPS.loading = "";
    if (r.ok) { OPS.tickets = r.tickets || []; OPS.ticketsErr = ""; } else OPS.ticketsErr = r.error || "server_error";
    render();
  }
  async function loadOpsFees() {
    if (OPS.loading) return;
    OPS.loading = "fees"; OPS.feesErr = "";
    var r = await opsApi("/v1/admin/ops/fees");
    OPS.loading = "";
    if (r.ok) { OPS.fees = r.fees; OPS.feesErr = ""; } else OPS.feesErr = r.error || "server_error";
    render();
  }
  async function rebuildCatalogue() {
    if (OPS.loading) return;
    OPS.loading = "rebuild"; OPS.notice = ""; OPS.error = "";
    render();
    var r = await opsApi("/v1/admin/ops/catalog/rebuild", { method: "POST", body: {} });
    OPS.loading = "";
    if (r.ok) {
      OPS.overview = null; OPS.ovErr = ""; OPS.list = null; OPS.listErr = ""; OPS.listLimited = false;
      OPS.products = null; OPS.prodErr = "";
      opsNotice("ok", L("ক্যাটালগ ইনডেক্স নতুন করে তৈরি হয়েছে — আবেদন ", "Catalogue index rebuilt — applications ") + (r.partners || 0) + L("টি, পণ্য ", ", products ") + (r.products || 0) + L("টি।", "."));
    } else if (r.error === "list_quota") {
      OPS.error = L("সার্ভারের দৈনিক তালিকা সীমা (KV list) শেষ — এখন রিবিল্ড করা যাচ্ছে না। ০০:০০ UTC (বাংলাদেশ সময় ০৬:০০) এর পর আবার চেষ্টা করুন। নতুন অনুমোদিত দোকান/পণ্য এখনই তালিকায় আসে।", "The daily server list quota (KV list) is exhausted — rebuild cannot run yet. Try again after 00:00 UTC (06:00 BD). Newly approved shops and products are indexed immediately.");
    } else {
      OPS.error = errText(r.error || "server_error");
    }
    render();
  }
  async function loadOpsOrders() {
    if (OPS.loading) return;
    OPS.loading = "orders"; OPS.ordersErr = "";
    var r = await opsApi("/v1/admin/ops/orders?status=" + encodeURIComponent(OPS.orderStatus));
    OPS.loading = "";
    if (r.ok) { OPS.orders = r.orders || []; OPS.ordersStats = r.stats || null; OPS.ordersErr = ""; } else OPS.ordersErr = r.error || "server_error";
    render();
  }
  async function loadOpsBookings() {
    if (OPS.loading) return;
    OPS.loading = "bookings"; OPS.bookingsErr = "";
    var r = await opsApi("/v1/admin/ops/bookings?status=" + encodeURIComponent(OPS.bookingStatus));
    OPS.loading = "";
    if (r.ok) { OPS.bookings = r.bookings || []; OPS.bookingsStats = r.stats || null; OPS.bookingsErr = ""; } else OPS.bookingsErr = r.error || "server_error";
    render();
  }
  async function loadOpsReviews() {
    if (OPS.loading) return;
    OPS.loading = "reviews"; OPS.reviewsErr = "";
    var r = await opsApi("/v1/admin/ops/reviews?status=" + encodeURIComponent(OPS.reviewStatus));
    OPS.loading = "";
    if (r.ok) { OPS.reviews = r.reviews || []; OPS.reviewsStats = r.stats || null; OPS.reviewsErr = ""; } else OPS.reviewsErr = r.error || "server_error";
    render();
  }
  async function loadOpsRiders() {
    if (OPS.loading) return;
    OPS.loading = "riders"; OPS.ridersErr = "";
    var r = await opsApi("/v1/admin/ops/riders");
    OPS.loading = "";
    if (r.ok) { OPS.riders = r.riders || []; OPS.ridersErr = ""; } else { OPS.riders = null; OPS.ridersErr = r.error || "server_error"; }
    render();
  }
  async function loadOpsCoupons() {
    if (OPS.loading) return;
    OPS.loading = "coupons"; OPS.couponsErr = "";
    var r = await opsApi("/v1/admin/ops/coupons");
    OPS.loading = "";
    if (r.ok) { OPS.coupons = r.coupons || []; OPS.couponsErr = ""; } else OPS.couponsErr = r.error || "server_error";
    render();
  }
  async function loadOpsPayouts() {
    if (OPS.loading) return;
    OPS.loading = "payouts"; OPS.payoutsErr = "";
    var r = await opsApi("/v1/admin/ops/payouts?status=" + encodeURIComponent(OPS.payoutStatus));
    OPS.loading = "";
    if (r.ok) { OPS.payouts = r.payouts || []; OPS.payoutsStats = r.stats || null; OPS.payoutsErr = ""; } else OPS.payoutsErr = r.error || "server_error";
    render();
  }
  async function loadOpsProfileReqs() {
    if (OPS.loading) return;
    OPS.loading = "profileReqs"; OPS.profileReqsErr = "";
    var r = await opsApi("/v1/admin/ops/profile-requests?status=" + encodeURIComponent(OPS.profileReqStatus));
    OPS.loading = "";
    if (r.ok) { OPS.profileReqs = r.requests || []; OPS.profileReqsErr = ""; } else OPS.profileReqsErr = r.error || "server_error";
    render();
  }
  function ensureOps() {
    if (OPS.loading || S.view !== "console") return;
    if (OPS.tab === "overview" && !OPS.overview && !OPS.ovErr) { loadOpsOverview(); return; }
    if (OPS.tab === "partners") {
      if (OPS.detailId) { if (!OPS.detail && !OPS.detailErr) loadOpsPartner(OPS.detailId); }
      else if (!OPS.list && !OPS.listErr) loadOpsPartners();
      return;
    }
    if (OPS.tab === "products" && !OPS.products && !OPS.prodErr) { loadOpsProducts(); return; }
    if (OPS.tab === "support" && !OPS.tickets && !OPS.ticketsErr) { loadOpsTickets(); return; }
    if (OPS.tab === "fees" && !OPS.fees && !OPS.feesErr) { loadOpsFees(); return; }
    if (OPS.tab === "orders" && !OPS.orders && !OPS.ordersErr) { loadOpsOrders(); return; }
    if (OPS.tab === "bookings" && !OPS.bookings && !OPS.bookingsErr) { loadOpsBookings(); return; }
    if (OPS.tab === "reviews" && !OPS.reviews && !OPS.reviewsErr) { loadOpsReviews(); return; }
    if (OPS.tab === "coupons" && !OPS.coupons && !OPS.couponsErr) { loadOpsCoupons(); return; }
    if (OPS.tab === "payouts" && !OPS.payouts && !OPS.payoutsErr) { loadOpsPayouts(); return; }
    if (OPS.tab === "profileReqs" && !OPS.profileReqs && !OPS.profileReqsErr) { loadOpsProfileReqs(); return; }
    if (OPS.tab === "orders" && OPS.orderDetailId && OPS.riders === null && !OPS.ridersErr) { loadOpsRiders(); return; }
  }
  function setOpsTab(tab) {
    OPS.tab = tab; OPS.notice = ""; OPS.error = ""; OPS.detailId = ""; OPS.detail = null; OPS.detailErr = "";
    if (tab !== "support") OPS.ticketQuery = "";
    OPS.orderDetailId = ""; OPS.bookingDetailId = ""; OPS.orderActionErr = ""; OPS.orderActionBusy = "";
    if (tab === "audit" && S.audit === null && !S.auditError && S.token) loadAudit();
    render();
  }
  function openSupportFor(ref) {
    OPS.tab = "support"; OPS.notice = ""; OPS.error = ""; OPS.detailId = ""; OPS.detail = null; OPS.detailErr = "";
    OPS.orderDetailId = ""; OPS.bookingDetailId = "";
    OPS.ticketStatus = ""; OPS.ticketQuery = ref || ""; OPS.tickets = null; OPS.ticketsErr = "";
    render();
  }
  function refreshOps() {
    OPS.notice = ""; OPS.error = "";
    if (OPS.tab === "overview") { OPS.overview = null; OPS.ovErr = ""; }
    else if (OPS.tab === "partners") {
      OPS.list = null; OPS.listErr = ""; OPS.listLimited = false;
      if (OPS.detailId) { OPS.detail = null; OPS.detailErr = ""; }
    } else if (OPS.tab === "products") { OPS.products = null; OPS.prodErr = ""; }
    else if (OPS.tab === "support") { OPS.tickets = null; OPS.ticketsErr = ""; }
    else if (OPS.tab === "fees") { OPS.fees = null; OPS.feesErr = ""; }
    else if (OPS.tab === "orders") { OPS.orders = null; OPS.ordersErr = ""; OPS.ordersStats = null; OPS.riders = null; OPS.ridersErr = ""; OPS.orderActionErr = ""; }
    else if (OPS.tab === "bookings") { OPS.bookings = null; OPS.bookingsErr = ""; OPS.bookingsStats = null; }
    else if (OPS.tab === "reviews") { OPS.reviews = null; OPS.reviewsErr = ""; OPS.reviewsStats = null; }
    else if (OPS.tab === "coupons") { OPS.coupons = null; OPS.couponsErr = ""; }
    else if (OPS.tab === "payouts") { OPS.payouts = null; OPS.payoutsErr = ""; OPS.payoutsStats = null; }
    else if (OPS.tab === "profileReqs") { OPS.profileReqs = null; OPS.profileReqsErr = ""; }
    render();
  }

  function opsOverviewPanel() {
    var box = h("div", { class: "ops-panel" });
    OPS.loading === "overview" && !OPS.overview ? box.appendChild(spinner(L("সারসংক্ষেপ আনা হচ্ছে…", "Loading overview…"))) : null;
    addAlert(box, "error", OPS.ovErr ? errText(OPS.ovErr) : "");
    if (OPS.ovLimited) addAlert(box, "warn", L("সারসংক্ষেপ অসম্পূর্ণ হতে পারে: কিছু পুরোনো আবেদন/পণ্য এখনো তালিকায় যোগ হয়নি (সার্ভারের দৈনিক তালিকা সীমা)। কিছুক্ষণ পর রিফ্রেশ করুন।", "Counts may be incomplete: some older applications/products are not in the index yet (daily server list quota). Refresh again later."));
    if (OPS.overview) {
      var p = OPS.overview.partners || {}, pr = OPS.overview.products || {};
      var grid = h("div", { class: "grid-2" });
      function stat(k, v, s) { return h("div", { class: "stat" }, h("div", { class: "k", text: k }), h("div", { class: "v", text: v }), s ? h("div", { class: "s", text: s }) : null); }
      grid.appendChild(stat(L("মোট আবেদন", "Total applications"), String(p.total || 0), L("রাইডার ", "Riders ") + (p.rider || 0) + L(" · দোকান ", " · Merchants ") + (p.merchant || 0)));
      grid.appendChild(stat(L("পর্যালোচনার অপেক্ষায়", "Waiting for review"), String(p.pending_review || 0), L("২৪ ঘণ্টার SLA · সময় পার ", "24 h SLA · overdue ") + (p.overdue || 0)));
      grid.appendChild(stat(L("অনুমোদিত", "Approved"), String(p.approved || 0), L("তথ্য বাকি ", "Needs info ") + (p.needs_info || 0) + L(" · প্রত্যাখ্যাত ", " · Rejected ") + (p.rejected || 0)));
      grid.appendChild(stat(L("পণ্য", "Products"), String(pr.total || 0), L("অপেক্ষমাণ ", "pending ") + (pr.pending || 0) + L(" · অনুমোদিত ", " · approved ") + (pr.approved || 0) + L(" · প্রত্যাখ্যাত ", " · rejected ") + (pr.rejected || 0)));
      box.appendChild(grid);
      box.appendChild(h("p", { class: "hint", text: feesNote() }));
      box.appendChild(h("div", { class: "row mt-3" },
        h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: function () { setOpsTab("partners"); } }, L("আবেদন দেখুন", "View applications")),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () { setOpsTab("profileReqs"); } }, L("প্রোফাইল পরিবর্তন", "Profile changes")),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () { setOpsTab("products"); } }, L("পণ্য মডারেশন", "Product moderation")),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () { setOpsTab("orders"); } }, L("অর্ডার", "Orders")),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () { setOpsTab("bookings"); } }, L("রাইড ও পার্সেল", "Rides & parcels")),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () { setOpsTab("reviews"); } }, L("রিভিউ মডারেশন", "Review moderation")),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () { setOpsTab("support"); } }, L("সাপোর্ট টিকেট", "Support tickets")),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () { setOpsTab("fees"); } }, L("চার্জ ও কমিশন", "Fees & commission")),
        h("button", { type: "button", class: "btn btn-sm", disabled: OPS.loading === "rebuild", onclick: rebuildCatalogue }, OPS.loading === "rebuild" ? L("ইনডেক্স তৈরি হচ্ছে…", "Rebuilding index…") : L("ক্যাটালগ ইনডেক্স রিবিল্ড", "Rebuild catalogue index"))
      ));
      box.appendChild(h("p", { class: "hint", text: L("পুরোনো অনুমোদিত দোকান/পণ্য যদি পাবলিক ক্যাটালগে না দেখায়, এই বাটনটি একবার চাপুন — এটি সার্ভারে ২টি তালিকা কল দিয়ে ইনডেক্স নতুন করে বানায় (দৈনিক সীমা শেষ হলে ০০:০০ UTC / বাংলাদেশ ০৬:০০ এর পর চেষ্টা করুন)।", "If older approved shops/products are missing from the public catalogue, press this button once — it rebuilds the index using 2 server list calls (if the daily quota is exhausted, try after 00:00 UTC / 06:00 BD).") }));
    }
    return box;
  }
  function feesNote() {
    return L("স্বয়ংক্রিয় যাচাই শুধু ফরম্যাট, ডকুমেন্ট আপলোড ও ডুপ্লিকেট ফোন/NID দেখে। সেলফি ফেস ম্যাচিং আলাদা প্রোভাইডার ছাড়া ম্যানুয়াল রিভিউতে পাঠানো হয়। ফি হালনাগাদ: ", "Automatic checks cover format, uploaded documents and duplicate phone/NID. Selfie face matching is sent to manual review because no face-match provider is configured. Fees updated: ") + fmtDate(OPS.overview.feesUpdatedAt);
  }

  function opsPartnersPanel() {
    var box = h("div", { class: "ops-panel" });
    if (OPS.detailId) return opsPartnerDetail(box);
    var bar = h("div", { class: "ops-filters" },
      h("label", { class: "field" }, h("span", { text: L("ধরন", "Type") }),
        h("select", { class: "input", onchange: function (e) { OPS.type = e.target.value; OPS.list = null; OPS.listErr = ""; OPS.listLimited = false; render(); } },
          h("option", { value: "", text: L("সব", "All") }),
          h("option", { value: "rider", text: L("রাইডার", "Rider") }),
          h("option", { value: "merchant", text: L("দোকানদার", "Merchant") })
        )
      ),
      h("label", { class: "field" }, h("span", { text: L("অবস্থা", "Status") }),
        h("select", { class: "input", onchange: function (e) { OPS.status = e.target.value; OPS.list = null; OPS.listErr = ""; OPS.listLimited = false; render(); } },
          h("option", { value: "", text: L("সব", "All") }),
          h("option", { value: "pending_review", text: L("পর্যালোচনার অপেক্ষায়", "Pending review") }),
          h("option", { value: "needs_info", text: L("তথ্য বাকি", "Needs info") }),
          h("option", { value: "approved", text: L("অনুমোদিত", "Approved") }),
          h("option", { value: "rejected", text: L("প্রত্যাখ্যাত", "Rejected") })
        )
      ),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.list = null; OPS.listErr = ""; OPS.listLimited = false; render(); } }, L("রিফ্রেশ", "Refresh"))
    );
    // keep select values in sync (h() ignores `selected` on option; set after creation)
    var sels = bar.querySelectorAll("select");
    if (sels[0]) sels[0].value = OPS.type;
    if (sels[1]) sels[1].value = OPS.status;
    box.appendChild(bar);
    addAlert(box, "error", OPS.listErr ? errText(OPS.listErr) : "");
    if (OPS.listLimited) addAlert(box, "warn", L("তালিকায় কিছু পুরোনো আবেদন দেখা যাচ্ছে না (সার্ভারের দৈনিক তালিকা সীমা)। রাইডার ফোন OTP দিয়ে লগইন করলে বা কিছুক্ষণ পর রিফ্রেশ করলে আবেদন ফিরে আসবে।", "Some older applications are missing from this list (daily server list quota). They return after the rider logs in with phone OTP or after a later refresh."));
    if (OPS.loading === "partners" || OPS.list === null) { if (!OPS.listErr) box.appendChild(spinner(L("আবেদন তালিকা আনা হচ্ছে…", "Loading applications…"))); return box; }
    if (!OPS.list.length) { box.appendChild(h("p", { class: "hint", text: L("এই ফিল্টারে কোনো আবেদন নেই।", "No applications match this filter.") })); return box; }
    var list = h("div", { class: "ops-list" });
    OPS.list.forEach(function (a) {
      var d = a.data || {};
      var name = a.type === "rider" ? d.fullName : d.shopName;
      list.appendChild(h("div", { class: "ops-item" },
        h("div", { class: "ops-item-main" },
          h("div", { class: "ops-item-title" }, h("b", { text: (a.type === "rider" ? "🏍️ " : "🏪 ") + (name || "—") }), h("span", { class: "ops-id", text: " #" + a.id })),
          h("div", { class: "ops-item-sub", text: [a.type === "rider" ? L("রাইডার", "Rider") : L("দোকানদার", "Merchant"), d.phone || "", fmtDate(a.submittedAt)].filter(Boolean).join(" · ") })
        ),
        statusPill(a.status),
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { OPS.detail = null; OPS.detailErr = ""; OPS.detailId = a.id; OPS.notice = ""; render(); loadOpsPartner(a.id); } }, L("খুলুন", "Open"))
      ));
    });
    box.appendChild(list);
    return box;
  }

  function opsPartnerDetail(box) {
    var back = h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.detailId = ""; OPS.detail = null; OPS.detailErr = ""; OPS.list = null; OPS.notice = ""; render(); } }, L("← তালিকায় ফিরুন", "← Back to list"));
    box.appendChild(back);
    addAlert(box, "error", OPS.detailErr ? errText(OPS.detailErr) : "");
    if (OPS.loading === "detail" && !OPS.detail) { if (!OPS.detailErr) box.appendChild(spinner(L("আবেদনের বিস্তারিত আনা হচ্ছে…", "Loading application…"))); return box; }
    if (!OPS.detail) return box;
    var a = OPS.detail.application, d = a.data || {};
    var title = a.type === "rider" ? d.fullName : d.shopName;
    box.appendChild(h("div", { class: "ops-detail-head" },
      h("div", null, h("div", { class: "eyebrow", text: a.type === "rider" ? L("রাইডার আবেদন", "Rider application") : L("দোকানদার আবেদন", "Merchant application") }),
        h("h3", { text: (title || "—") + " · #" + a.id })),
      statusPill(a.status)
    ));
    var facts = h("div", { class: "grid-2" });
    function fact(k, v, s) { return h("div", { class: "stat" }, h("div", { class: "k", text: k }), h("div", { class: "v", text: v }), s ? h("div", { class: "s", text: s }) : null); }
    facts.appendChild(fact(L("জমা", "Submitted"), fmtDate(a.submittedAt), L("স্বয়ংক্রিয় যাচাই: ", "Auto-verified: ") + (a.autoVerified ? L("হ্যাঁ", "yes") : L("না", "no"))));
    facts.appendChild(fact(L("২৪ ঘণ্টার রিভিউ সময়সীমা", "24 h review deadline"), a.reviewDueAt ? fmtTime(a.reviewDueAt) : "—", a.status === "pending_review" && a.reviewDueAt && Date.now() > a.reviewDueAt ? L("সময় পার হয়েছে!", "Overdue!") : ""));
    facts.appendChild(fact(L("ফেস যাচাই", "Face check"), L("ম্যানুয়াল রিভিউ", "Manual review"), L("প্রস্তুত সময়: ", "Ready time: ") + (d.faceReadyAt ? String(d.faceReadyAt).replace("T", " ") : "—")));
    facts.appendChild(fact(L("ফোন / পেআউট", "Phone / payout"), d.phone || "—", d.account ? [d.account.method, d.account.name, d.account.number].filter(Boolean).join(" · ") : ""));
    box.appendChild(facts);
    if ((a.issues || []).length) {
      var iss = h("div", { class: "alert alert-err" }, h("div", null, h("b", { text: L("যাচাইয়ে বাকি বিষয়:", "Issues found by automatic checks:") }),
        h("ul", { class: "ops-ul" }, a.issues.map(function (it) { return h("li", { text: issueText(it) }); }))));
      box.appendChild(iss);
    }
    if (a.reviewNote) box.appendChild(h("div", { class: "alert alert-info", text: L("রিভিউ নোট: ", "Review note: ") + a.reviewNote }));

    /* uploaded photos */
    var photoFields = [];
    [["nidFront", "NID front"], ["nidBack", "NID back"], ["licencePhoto", "Licence"], ["vehiclePhoto", "Vehicle"], ["selfiePhoto", "Selfie"], ["tradeLicencePhoto", "Trade licence"]].forEach(function (x) { if (d[x[0]]) photoFields.push([x[0], x[1], d[x[0]]]); });
    (d.shopPhotos || []).forEach(function (id, i) { photoFields.push(["shopPhoto" + i, "Shop photo " + (i + 1), id]); });
    var media = photoFields.map(function (x) { var im = mediaImg(x[2], x[1]); return im ? h("figure", { class: "ops-fig" }, im, h("figcaption", { text: x[1] })) : null; }).filter(Boolean);
    if (media.length) { var gal = h("div", { class: "ops-gallery" }); media.forEach(function (m) { gal.appendChild(m); }); box.appendChild(gal); }

    /* key details */
    var det = h("dl", { class: "ops-dl" });
    function row(k, v) { if (v === undefined || v === null || v === "") return; det.appendChild(h("dt", { text: k })); det.appendChild(h("dd", { text: String(v) })); }
    row(L("এনআইডি", "NID"), d.nidNumber);
    if (a.type === "rider") {
      row(L("ড্রাইভিং লাইসেন্স", "Driving licence"), d.licenceNumber);
      row(L("বাহন", "Vehicle"), [d.vehicleType, d.vehicleModel, d.vehicleReg].filter(Boolean).join(" · "));
    } else {
      row(L("ব্যবসার ক্যাটাগরি", "Business category"), d.category);
      row(L("ট্রেড লাইসেন্স", "Trade licence"), d.tradeLicenceNo);
    }
    row(L("বর্তমান ঠিকানা", "Present address"), d.presentAddress ? [d.presentAddress.areaId, d.presentAddress.line].filter(Boolean).join(", ") : "");
    row(L("স্থায়ী ঠিকানা", "Permanent address"), d.permanentAddress ? [d.permanentAddress.areaId, d.permanentAddress.line].filter(Boolean).join(", ") : "");
    row(L("পেআউট অ্যাকাউন্ট", "Payout account"), d.account ? [d.account.method, d.account.name, d.account.number, d.account.bankName].filter(Boolean).join(" · ") : "");
    row(L("ইমেইল", "Email"), d.email);
    row(L("অতিরিক্ত নোট", "Notes"), d.notes);
    box.appendChild(det);

    /* history */
    if ((OPS.detail.application.history || []).length) {
      var hist = h("details", { class: "ops-hist" }, h("summary", { text: L("আবেদনের ইতিহাস (" + a.history.length + ")", "Application history (" + a.history.length + ")") }));
      a.history.slice().reverse().forEach(function (hrow) { hist.appendChild(h("div", { class: "ops-hist-row", text: fmtTime(hrow.at) + " · " + hrow.action + (hrow.by ? " · " + hrow.by : "") + (hrow.note ? " — " + hrow.note : "") })); });
      box.appendChild(hist);
    }

    /* decision */
    var decBox = h("div", { class: "ops-sub" }, h("h4", { text: L("সিদ্ধান্ত", "Decision") }));
    decBox.appendChild(h("label", { class: "field" }, h("span", { text: L("নোট (প্রত্যাখ্যান / তথ্য চাইলে বাধ্যতামূলক)", "Note (required for reject / needs info)") }),
      h("input", { id: "ops-dec-note", class: "input", type: "text", maxlength: "300", placeholder: L("যেমন: NID ছবি অস্পষ্ট — আবার আপলোড করুন", "e.g. NID photo is blurry — please re-upload") })));
    var decRow = h("div", { class: "row mt-2" });
    [["approve", L("অনুমোদন করুন", "Approve"), "btn-green"], ["needs_info", L("তথ্য চান", "Needs info"), ""], ["reject", L("প্রত্যাখ্যান করুন", "Reject"), "btn-danger"]].forEach(function (x) {
      decRow.appendChild(h("button", { type: "button", class: "btn btn-sm " + x[2], disabled: !!OPS.loading || (x[0] === "approve" && (a.issues || []).length > 0), onclick: function () { decidePartner(a.id, x[0]); } }, x[1]));
    });
    decBox.appendChild(decRow);
    if ((a.issues || []).length) decBox.appendChild(h("p", { class: "hint", text: L("বাকি বিষয়গুলো আগে সমাধান না হলে অনুমোদন করা যাবে না — পার্টনার পোর্টাল থেকে তথ্য ঠিক করে আবার জমা দিলে সেগুলো মুছে যাবে।", "Cannot approve while issues remain — the partner must correct and resubmit from the partner portal.") }));
    box.appendChild(decBox);

    /* ledger */
    var led = OPS.detail.ledger || { entries: [], balance: 0 };
    var ledBox = h("div", { class: "ops-sub" }, h("h4", { text: L("টাকার হিসাব (লেজার)", "Money ledger") }));
    ledBox.appendChild(h("div", { class: "ops-balance" }, h("span", { text: L("বর্তমান ব্যালেন্স", "Current balance") }), h("b", { text: taka(led.balance) })));
    var lrow = h("div", { class: "ops-led-form" },
      h("select", { id: "ops-led-type", class: "input", "aria-label": "Entry type" },
        h("option", { value: "earning", text: L("আয় (যোগ)", "Earning (+)") }),
        h("option", { value: "payout", text: L("পেআউট (বিয়োগ)", "Payout (−)") }),
        h("option", { value: "commission", text: L("কমিশন (বিয়োগ)", "Commission (−)") }),
        h("option", { value: "fee", text: L("চার্জ (বিয়োগ)", "Fee (−)") }),
        h("option", { value: "adjustment", text: L("সমন্বয় (+/−)", "Adjustment (+/−)") })
      ),
      h("input", { id: "ops-led-amount", class: "input", type: "number", min: "1", max: "1000000", inputmode: "numeric", placeholder: L("টাকা", "Amount") }),
      h("input", { id: "ops-led-title", class: "input", type: "text", maxlength: "80", placeholder: L("বিবরণ (যেমন অর্ডার #১২৩)", "Title (e.g. Order #123)") }),
      h("input", { id: "ops-led-ref", class: "input", type: "text", maxlength: "60", placeholder: L("রেফারেন্স / TrxID", "Reference / TrxID") }),
      h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.loading, onclick: function () { addLedger(a.id); } }, L("এন্ট্রি যোগ করুন", "Add entry"))
    );
    ledBox.appendChild(lrow);
    if (!led.entries.length) ledBox.appendChild(h("p", { class: "hint", text: L("এখনো কোনো লেনদেন নেই।", "No ledger entries yet.") }));
    else {
      var llist = h("div", { class: "ops-list" });
      led.entries.forEach(function (e) {
        llist.appendChild(h("div", { class: "ops-item" },
          h("div", { class: "ops-item-main" },
            h("div", { class: "ops-item-title" }, h("b", { text: e.title || e.type })),
            h("div", { class: "ops-item-sub", text: [fmtDate(e.at), e.type, e.ref, e.note].filter(Boolean).join(" · ") })
          ),
          h("span", { class: "ops-amount " + (e.amount < 0 ? "neg" : "pos"), text: (e.amount > 0 ? "+" : "") + taka(e.amount) })
        ));
      });
      ledBox.appendChild(llist);
    }
    box.appendChild(ledBox);

    /* merchant products */
    if (a.type === "merchant") {
      var prods = OPS.detail.products || [];
      var pBox = h("div", { class: "ops-sub" }, h("h4", { text: L("দোকানের পণ্য (" + prods.length + ")", "Shop products (" + prods.length + ")") }));
      if (!prods.length) pBox.appendChild(h("p", { class: "hint", text: L("এখনো কোনো পণ্য যোগ করা হয়নি।", "No products added yet.") }));
      else {
        var pl = h("div", { class: "ops-list" });
        prods.forEach(function (p) { pl.appendChild(productRow(p)); });
        pBox.appendChild(pl);
      }
      box.appendChild(pBox);
    }
    return box;
  }

  async function decidePartner(id, decision) {
    if (OPS.loading) return;
    var noteEl = $("ops-dec-note");
    var note = noteEl ? String(noteEl.value || "").trim() : "";
    if ((decision === "reject" || decision === "needs_info") && note.length < 2) {
      OPS.error = L("প্রত্যাখ্যান বা তথ্য চাওয়ার জন্য একটি নোট লিখুন।", "Write a note to reject or request more info.");
      OPS.notice = ""; render(); return;
    }
    OPS.loading = "decide"; OPS.error = ""; OPS.notice = "";
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(id) + "/decision", { method: "POST", body: { decision: decision, note: note } });
    OPS.loading = "";
    if (r.ok) {
      opsNotice("ok", decision === "approve" ? L("আবেদন অনুমোদন করা হয়েছে। পার্টনার এখন পোর্টাল ব্যবহার করতে পারবেন।", "Application approved. The partner can now use the portal.")
        : decision === "reject" ? L("আবেদন প্রত্যাখ্যান করা হয়েছে।", "Application rejected.") : L("আরও তথ্যের অনুরোধ পাঠানো হয়েছে।", "Marked as needs info."));
      OPS.list = null; OPS.overview = null;
      render(); loadOpsPartner(id); return;
    }
    OPS.error = errText(r.error);
    if (r.error === "note_required") OPS.error = L("নোট লিখুন।", "A note is required.");
    if (r.error === "unresolved_issues") OPS.error = L("বাকি বিষয়গুলো আগে সমাধান না হলে অনুমোদন করা যাবে না।", "Issues must be resolved before approval.");
    render();
  }

  async function addLedger(id) {
    if (OPS.loading) return;
    var type = $("ops-led-type") ? $("ops-led-type").value : "earning";
    var amount = $("ops-led-amount") ? $("ops-led-amount").value : "";
    var title = $("ops-led-title") ? String($("ops-led-title").value || "").trim() : "";
    var ref = $("ops-led-ref") ? String($("ops-led-ref").value || "").trim() : "";
    if (!(Number(amount) > 0)) { OPS.error = L("সঠিক টাকার পরিমাণ লিখুন।", "Enter a valid amount."); OPS.notice = ""; render(); return; }
    OPS.loading = "ledger"; OPS.error = ""; OPS.notice = "";
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(id) + "/ledger", { method: "POST", body: { type: type, amount: Number(amount), title: title, ref: ref } });
    OPS.loading = "";
    if (r.ok) { opsNotice("ok", L("লেজারে এন্ট্রি যোগ হয়েছে। নতুন ব্যালেন্স ", "Ledger entry added. New balance ") + taka(r.balance)); render(); loadOpsPartner(id); return; }
    OPS.error = r.error === "invalid_amount" ? L("টাকার পরিমাণ ১ থেকে ১০,০০,০০০ এর মধ্যে পূর্ণসংখ্যা হতে হবে।", "Amount must be a whole number between 1 and 1,000,000.") : errText(r.error);
    render();
  }

  function productRow(p) {
    var row = h("div", { class: "ops-item ops-prod" });
    var thumb = p.imageUrl ? h("img", { class: "ops-thumb", src: p.imageUrl, alt: p.name, loading: "lazy" }) : h("span", { class: "ops-thumb ops-thumb-empty", text: "🖼️" });
    row.appendChild(thumb);
    row.appendChild(h("div", { class: "ops-item-main" },
      h("div", { class: "ops-item-title" }, h("b", { text: p.name + (p.nameBn ? " / " + p.nameBn : "") })),
      h("div", { class: "ops-item-sub", text: [p.shopName, p.category, taka(p.price), p.unit, p.stock !== null && p.stock !== undefined ? L("স্টক ", "stock ") + p.stock : "", p.status].filter(Boolean).join(" · ") }),
      p.rejectReason ? h("div", { class: "ops-item-sub", text: L("প্রত্যাখ্যানের কারণ: ", "Reject reason: ") + p.rejectReason }) : null
    ));
    row.appendChild(h("span", { class: "pill" + (p.status === "pending" ? " pill-warn" : p.status === "rejected" ? " pill-red" : ""), text: p.status === "approved" ? L("অনুমোদিত", "Approved") : p.status === "rejected" ? L("প্রত্যাখ্যাত", "Rejected") : L("অপেক্ষমাণ", "Pending") }));
    if (p.status === "pending") {
      var act = h("div", { class: "ops-item-actions" });
      act.appendChild(h("input", { id: "ops-prod-note-" + p.id, class: "input", type: "text", maxlength: "200", placeholder: L("প্রত্যাখ্যানের কারণ", "Reject note") }));
      act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.loading, onclick: function () { decideProduct(p.id, "approve", true); } }, L("অনুমোদন", "Approve")));
      act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.loading, onclick: function () { decideProduct(p.id, "reject", true); } }, L("প্রত্যাখ্যান", "Reject")));
      row.appendChild(act);
    }
    return row;
  }
  async function decideProduct(id, decision, inDetail) {
    if (OPS.loading) return;
    var noteEl = $("ops-prod-note-" + id);
    var note = noteEl ? String(noteEl.value || "").trim() : "";
    if (decision === "reject" && note.length < 2) { OPS.error = L("প্রত্যাখ্যানের কারণ লিখুন।", "Write a rejection reason."); OPS.notice = ""; render(); return; }
    OPS.loading = "product"; OPS.error = ""; OPS.notice = "";
    var r = await opsApi("/v1/admin/ops/products/" + encodeURIComponent(id) + "/decision", { method: "POST", body: { decision: decision, note: note } });
    OPS.loading = "";
    if (r.ok) {
      opsNotice("ok", decision === "approve" ? L("পণ্যটি অনুমোদিত হয়েছে — এখন পাবলিক ক্যাটালগে দেখা যাবে।", "Product approved — it now appears in the public catalogue.") : L("পণ্যটি প্রত্যাখ্যান করা হয়েছে।", "Product rejected."));
      OPS.products = null; OPS.overview = null;
      render();
      if (inDetail && OPS.detailId) loadOpsPartner(OPS.detailId); else if (OPS.tab === "products") loadOpsProducts();
      return;
    }
    OPS.error = r.error === "note_required" ? L("প্রত্যাখ্যানের কারণ লিখুন।", "A rejection reason is required.") : errText(r.error);
    render();
  }

  var PROFILE_KIND = {
    customer: ["গ্রাহক", "Customer"], merchant: ["দোকানদার", "Merchant"], rider: ["রাইডার", "Rider"]
  };
  function profileReqRow(req) {
    var row = h("div", { class: "ops-item" });
    var kind = PROFILE_KIND[req.kind] || [req.kind, req.kind];
    var changes = req.changes || {};
    var cur = req.current || {};
    var changeRows = h("div", { class: "ops-item-sub" });
    Object.keys(changes).forEach(function (k) {
      var lab = FIELD_LABELS[k] || [k, k];
      var before = cur[k] === undefined || cur[k] === "" ? "—" : String(cur[k]);
      var after = changes[k] === undefined || changes[k] === "" ? "—" : String(changes[k]);
      changeRows.appendChild(h("div", { text: L(lab[0], lab[1]) + ": " + before + " → " + after }));
    });
    row.appendChild(h("div", { class: "ops-item-main" },
      h("div", { class: "ops-item-title" }, h("b", { text: L(kind[0], kind[1]) + " · " + (req.name || "—") })),
      h("div", { class: "ops-item-sub", text: (req.account || "") + (req.partnerId ? " · " + req.partnerId : "") + " · " + fmtDate(req.requestedAt) }),
      changeRows,
      req.note ? h("div", { class: "ops-item-sub", text: L("নোট: ", "Note: ") + req.note }) : null
    ));
    row.appendChild(h("span", { class: "pill" + (req.status === "pending" ? " pill-warn" : req.status === "rejected" ? " pill-red" : ""),
      text: req.status === "approved" ? L("অনুমোদিত", "Approved") : req.status === "rejected" ? L("প্রত্যাখ্যাত", "Rejected") : L("অপেক্ষমাণ", "Pending") }));
    if (req.status === "pending") {
      var act = h("div", { class: "ops-item-actions" });
      act.appendChild(h("input", { id: "ops-preq-note-" + req.id, class: "input", type: "text", maxlength: "300", placeholder: L("প্রত্যাখ্যানের কারণ / নোট", "Reject reason / note") }));
      act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.loading, onclick: function () { decideProfileReq(req, "approve"); } }, L("অনুমোদন", "Approve")));
      act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.loading, onclick: function () { decideProfileReq(req, "reject"); } }, L("প্রত্যাখ্যান", "Reject")));
      row.appendChild(act);
    }
    return row;
  }
  async function decideProfileReq(req, decision) {
    if (OPS.loading) return;
    var noteEl = $("ops-preq-note-" + req.id);
    var note = noteEl ? String(noteEl.value || "").trim() : "";
    if (decision === "reject" && note.length < 2) {
      OPS.error = L("প্রত্যাখ্যানের জন্য একটি নোট লিখুন।", "Write a note to reject.");
      OPS.notice = ""; render(); return;
    }
    OPS.loading = "profileReq"; OPS.error = ""; OPS.notice = "";
    var path = req.kind === "customer"
      ? "/v1/admin/ops/profile-requests/customer/decision"
      : "/v1/admin/ops/partners/" + encodeURIComponent(req.partnerId) + "/profile-decision";
    var body = req.kind === "customer" ? { id: req.id, decision: decision, note: note } : { decision: decision, note: note };
    var r = await opsApi(path, { method: "POST", body: body });
    OPS.loading = "";
    if (r.ok) {
      opsNotice("ok", decision === "approve"
        ? L("প্রোফাইল পরিবর্তন অনুমোদিত হয়েছে — ব্যবহারকারীর পরবর্তী রিফ্রেশে নতুন তথ্য কার্যকর হবে।", "Profile change approved — it applies on the user's next refresh.")
        : L("প্রোফাইল পরিবর্তন প্রত্যাখ্যান করা হয়েছে।", "Profile change rejected."));
      OPS.profileReqs = null; OPS.overview = null;
      render();
      if (OPS.tab === "profileReqs") loadOpsProfileReqs();
      return;
    }
    OPS.error = errText(r.error);
    if (r.error === "note_required") OPS.error = L("নোট লিখুন।", "A note is required.");
    if (r.error === "already_decided" || r.error === "no_profile_request") OPS.error = L("এই অনুরোধটি ইতিমধ্যে নিষ্পত্তি হয়েছে।", "This request has already been decided.");
    render();
  }
  function opsProfileReqsPanel() {
    var box = h("div", { class: "ops-panel" });
    var sel = h("select", { class: "input", "aria-label": "Profile request status", onchange: function (e) { OPS.profileReqStatus = e.target.value; OPS.profileReqs = null; OPS.profileReqsErr = ""; render(); } },
      h("option", { value: "pending", text: L("অপেক্ষমাণ", "Pending") }),
      h("option", { value: "approved", text: L("অনুমোদিত", "Approved") }),
      h("option", { value: "rejected", text: L("প্রত্যাখ্যাত", "Rejected") }),
      h("option", { value: "all", text: L("সব", "All") })
    );
    sel.value = OPS.profileReqStatus;
    box.appendChild(h("div", { class: "ops-filters" }, h("label", { class: "field" }, h("span", { text: L("অবস্থা", "Status") }), sel),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.profileReqs = null; OPS.profileReqsErr = ""; render(); } }, L("রিফ্রেশ", "Refresh"))));
    box.appendChild(h("p", { class: "hint", text: L("গ্রাহক, দোকানদার ও রাইডারের প্রোফাইল সম্পাদনার অনুরোধ এখানে আসে। অনুমোদন করলে তবেই নতুন তথ্য কার্যকর হয়; প্রত্যাখ্যান করলে পুরোনো তথ্যই থাকে।", "Profile edit requests from customers, merchants and riders arrive here. Changes apply only after approval; rejection keeps the old profile.") }));
    addAlert(box, "error", OPS.profileReqsErr ? errText(OPS.profileReqsErr) : "");
    if (OPS.loading === "profileReqs" || OPS.profileReqs === null) { if (!OPS.profileReqsErr) box.appendChild(spinner(L("প্রোফাইল অনুরোধ আনা হচ্ছে…", "Loading profile requests…"))); return box; }
    if (!OPS.profileReqs.length) { box.appendChild(h("p", { class: "hint", text: L("এই ফিল্টারে কোনো প্রোফাইল পরিবর্তনের অনুরোধ নেই।", "No profile change requests in this filter.") })); return box; }
    var list = h("div", { class: "ops-list" });
    OPS.profileReqs.forEach(function (req) { list.appendChild(profileReqRow(req)); });
    box.appendChild(list);
    return box;
  }
  function opsProductsPanel() {
    var box = h("div", { class: "ops-panel" });
    var sel = h("select", { class: "input", "aria-label": "Product status", onchange: function (e) { OPS.prodStatus = e.target.value; OPS.products = null; OPS.prodErr = ""; render(); } },
      h("option", { value: "pending", text: L("অপেক্ষমাণ", "Pending") }),
      h("option", { value: "approved", text: L("অনুমোদিত", "Approved") }),
      h("option", { value: "rejected", text: L("প্রত্যাখ্যাত", "Rejected") }),
      h("option", { value: "", text: L("সব", "All") })
    );
    sel.value = OPS.prodStatus;
    box.appendChild(h("div", { class: "ops-filters" }, h("label", { class: "field" }, h("span", { text: L("অবস্থা", "Status") }), sel),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.products = null; OPS.prodErr = ""; render(); } }, L("রিফ্রেশ", "Refresh"))));
    addAlert(box, "error", OPS.prodErr ? errText(OPS.prodErr) : "");
    if (OPS.loading === "products" || OPS.products === null) { if (!OPS.prodErr) box.appendChild(spinner(L("পণ্য তালিকা আনা হচ্ছে…", "Loading products…"))); return box; }
    if (!OPS.products.length) { box.appendChild(h("p", { class: "hint", text: L("এই ফিল্টারে কোনো পণ্য নেই। দোকানদাররা অনুমোদনের পর নিজের পোর্টাল থেকে পণ্য যোগ করলে এখানে দেখা যাবে।", "No products in this filter. Once approved merchants add products from their portal they will appear here.") })); return box; }
    var list = h("div", { class: "ops-list" });
    OPS.products.forEach(function (p) { list.appendChild(productRow(p)); });
    box.appendChild(list);
    return box;
  }

  var ORDER_STATUS = {
    searching: ["রাইডার খোঁজা হচ্ছে", "Searching for rider", "warn"],
    accepted: ["গ্রহণ করেছে", "Accepted", "warn"],
    arrived: ["পৌঁছেছে", "Arrived", "warn"],
    picked_up: ["পিকআপ হয়েছে", "Picked up", "warn"],
    delivered: ["ডেলিভারি হয়েছে", "Delivered", ""],
    cancelled: ["বাতিল", "Cancelled", "red"],
    expired: ["মেয়াদ শেষ", "Expired", "red"]
  };
  var BOOKING_STATUS = {
    searching: ["রাইডার খোঁজা হচ্ছে", "Searching for rider", "warn"],
    accepted: ["গ্রহণ করেছে", "Accepted", "warn"],
    arrived: ["পৌঁছেছে", "Arrived", "warn"],
    in_progress: ["চলছে", "In progress", "warn"],
    completed: ["সম্পন্ন", "Completed", ""],
    cancelled: ["বাতিল", "Cancelled", "red"],
    expired: ["মেয়াদ শেষ", "Expired", "red"]
  };
  var SERVICE_TEXT = {
    food: ["খাবার", "Food"], grocery: ["গ্রোসারি", "Grocery"], shop: ["শপ", "Shops"],
    ride: ["রাইড", "Ride"], parcel: ["পার্সেল", "Parcel"], document: ["ডকুমেন্ট", "Document"], gift: ["গিফট", "Gift"], other: ["অন্যান্য", "Other"]
  };
  var MERCHANT_STATUS = {
    new: ["নতুন অর্ডার", "New order", "warn"],
    accepted: ["দোকান গ্রহণ করেছে", "Accepted by store", "warn"],
    preparing: ["তৈরি হচ্ছে", "Preparing", "warn"],
    ready: ["পিকআপের জন্য প্রস্তুত", "Ready for pickup", ""],
    rejected: ["দোকান প্রত্যাখ্যান করেছে", "Rejected by store", "red"]
  };
  function opsMerchantStatusText(st) {
    var m = MERCHANT_STATUS[st] || [st, st];
    return L(m[0], m[1]);
  }
  var OPS_BY = { customer: ["গ্রাহক", "Customer"], rider: ["রাইডার", "Rider"], support: ["সাপোর্ট", "Support"], system: ["সিস্টেম", "System"], admin: ["অ্যাডমিন", "Admin"] };
  var OPS_ACT = {
    created: "তৈরি / created", accepted: "গ্রহণ / accepted", arrived: "পৌঁছেছে / arrived", picked_up: "পিকআপ / picked up",
    delivered: "ডেলিভারি / delivered", started: "শুরু / started", completed: "সম্পন্ন / completed", cancelled: "বাতিল / cancelled",
    expired: "মেয়াদ শেষ / expired", rider_cancelled: "রাইডার বাতিল / rider cancelled", expired_requeued: "আবার খোঁজা / requeued"
  };
  function opsStatusPill(status, map) {
    var m = map[status] || [status, status, "warn"];
    return h("span", { class: "pill" + (m[2] === "red" ? " pill-red" : m[2] === "warn" ? " pill-warn" : ""), text: L(m[0], m[1]) });
  }
  function serviceText(svc) {
    var m = SERVICE_TEXT[svc] || [svc || "—", svc || "—"];
    return L(m[0], m[1]);
  }
  function opsPointText(p) {
    if (!p) return "—";
    return [p.name, p.label].filter(Boolean).join(" · ");
  }
  function opsPointCell(p) {
    if (!p) return "—";
    var txt = opsPointText(p);
    if (typeof p.lat === "number" && typeof p.lng === "number") {
      var url = "https://www.openstreetmap.org/?mlat=" + p.lat + "&mlon=" + p.lng + "#map=16/" + p.lat + "/" + p.lng;
      return h("span", null, txt + " ", h("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: L("ম্যাপে দেখুন", "View on map") }));
    }
    return txt;
  }
  function opsHistRow(x) {
    var by = x.by ? (OPS_BY[x.by] ? L(OPS_BY[x.by][0], OPS_BY[x.by][1]) : x.by) : "";
    var act = OPS_ACT[x.action] || x.action || "";
    return h("div", { class: "ops-hist-row", text: [fmtDate(x.at), act, by, x.note].filter(Boolean).join(" · ") });
  }
  function opsHistoryBox(hist, title) {
    if (!hist || !hist.length) return null;
    var box = h("details", { class: "ops-hist", open: true }, h("summary", { text: (title || L("ইতিহাস", "History")) + " (" + hist.length + ")" }));
    hist.slice().reverse().forEach(function (x) { box.appendChild(opsHistRow(x)); });
    return box;
  }
  function opsMiniStat(k, v, s) {
    return h("div", { class: "stat" }, h("div", { class: "k", text: k }), h("div", { class: "v", text: v }), s ? h("div", { class: "s", text: s }) : null);
  }
  function opsFact(det, k, v) {
    if (v === undefined || v === null || v === "") return;
    det.appendChild(h("dt", { text: k }));
    det.appendChild(h("dd", null, v));
  }
  function opsDetailShell(box, backFn, eyebrow, title, pill, err, loading, hasData) {
    box.appendChild(h("button", { type: "button", class: "btn btn-sm", onclick: backFn }, L("← তালিকায় ফিরুন", "← Back to list")));
    addAlert(box, "error", err ? errText(err) : "");
    if (loading && !hasData) { if (!err) box.appendChild(spinner(L("বিস্তারিত আনা হচ্ছে…", "Loading details…"))); return false; }
    if (!hasData) return false;
    box.appendChild(h("div", { class: "ops-detail-head" },
      h("div", null, h("div", { class: "eyebrow", text: eyebrow }), h("h3", { text: title })),
      pill
    ));
    return true;
  }

  function starsText(n) {
    var k = Math.max(0, Math.min(5, Number(n) || 0));
    return "★★★★★".slice(0, k) + "☆☆☆☆☆".slice(0, 5 - k);
  }
  var REVIEW_STATUS = {
    pending: ["অপেক্ষমাণ", "Pending"],
    approved: ["অনুমোদিত", "Approved"],
    rejected: ["প্রত্যাখ্যাত", "Rejected"]
  };
  async function decideReview(id, decision) {
    if (OPS.loading) return;
    var noteEl = $("ops-rev-note-" + id);
    var note = noteEl ? String(noteEl.value || "").trim() : "";
    if (decision === "reject" && note.length < 2) { OPS.error = L("প্রত্যাখ্যানের কারণ লিখুন।", "Write a rejection reason."); OPS.notice = ""; render(); return; }
    OPS.loading = "review"; OPS.error = ""; OPS.notice = "";
    var r = await opsApi("/v1/admin/ops/reviews/" + encodeURIComponent(id) + "/decision", { method: "POST", body: { decision: decision, note: note } });
    OPS.loading = "";
    if (r.ok) {
      opsNotice("ok", decision === "approve" ? L("রিভিউ অনুমোদিত — এখন পণ্যের পেজে দেখা যাবে ও রেটিংয়ে যোগ হবে।", "Review approved — it now appears on the product page and counts toward the rating.") : L("রিভিউ প্রত্যাখ্যাত — পাবলিক পেজ থেকে লুকানো থাকবে।", "Review rejected — it stays hidden from public pages."));
      OPS.reviews = null; OPS.reviewsStats = null; OPS.overview = null;
      render();
      if (OPS.tab === "reviews") loadOpsReviews();
      return;
    }
    OPS.error = r.error === "note_required" ? L("প্রত্যাখ্যানের কারণ লিখুন।", "A rejection reason is required.") : errText(r.error);
    render();
  }
  function reviewRow(rv) {
    var st = REVIEW_STATUS[rv.status] || [rv.status, rv.status];
    var row = h("div", { class: "ops-item ops-review" });
    row.appendChild(h("div", { class: "ops-item-main" },
      h("div", { class: "ops-item-title" },
        h("b", { text: (rv.productNameEn || rv.productId) + (rv.productNameBn ? " / " + rv.productNameBn : "") }),
        " ",
        h("span", { "aria-label": (rv.stars || 0) + " stars", text: starsText(rv.stars) })
      ),
      h("div", { class: "ops-item-sub", text: [
        rv.storeNameEn || rv.storeId, rv.customerName || L("নাম নেই", "no name"),
        rv.orderId, rv.variantEn || rv.variantBn || "", fmtDate(rv.createdAt)
      ].filter(Boolean).join(" · ") }),
      h("div", { class: "ops-item-sub", text: "“" + (rv.text || "") + "”" }),
      rv.rejectReason ? h("div", { class: "ops-item-sub", text: L("প্রত্যাখ্যানের কারণ: ", "Reject reason: ") + rv.rejectReason }) : null,
      rv.moderatedAt ? h("div", { class: "ops-item-sub", text: L("সিদ্ধান্ত: ", "Moderated: ") + fmtDate(rv.moderatedAt) + (rv.moderatedBy ? " · " + rv.moderatedBy : "") }) : null
    ));
    row.appendChild(h("span", { class: "pill" + (rv.status === "pending" ? " pill-warn" : rv.status === "rejected" ? " pill-red" : ""), text: L(st[0], st[1]) }));
    var act = h("div", { class: "ops-item-actions" });
    if (rv.status !== "rejected") {
      act.appendChild(h("input", { id: "ops-rev-note-" + rv.id, class: "input", type: "text", maxlength: "200", placeholder: L("প্রত্যাখ্যানের কারণ (দরকার হলে)", "Reject note (if rejecting)") }));
    }
    if (rv.status !== "approved") {
      act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.loading, onclick: function () { decideReview(rv.id, "approve"); } }, L("অনুমোদন", "Approve")));
    }
    if (rv.status !== "rejected") {
      act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.loading, onclick: function () { decideReview(rv.id, "reject"); } }, L("প্রত্যাখ্যান", "Reject")));
    }
    row.appendChild(act);
    return row;
  }
  function opsReviewsPanel() {
    var box = h("div", { class: "ops-panel" });
    var sel = h("select", { class: "input", "aria-label": "Review status", onchange: function (e) { OPS.reviewStatus = e.target.value; OPS.reviews = null; OPS.reviewsErr = ""; OPS.reviewsStats = null; render(); } },
      h("option", { value: "pending", text: L("অপেক্ষমাণ", "Pending") }),
      h("option", { value: "approved", text: L("অনুমোদিত", "Approved") }),
      h("option", { value: "rejected", text: L("প্রত্যাখ্যাত", "Rejected") }),
      h("option", { value: "", text: L("সব", "All") })
    );
    sel.value = OPS.reviewStatus;
    box.appendChild(h("div", { class: "ops-filters" }, h("label", { class: "field" }, h("span", { text: L("অবস্থা", "Status") }), sel),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.reviews = null; OPS.reviewsErr = ""; render(); } }, L("রিফ্রেশ", "Refresh"))));
    if (OPS.reviewsStats) {
      var st = OPS.reviewsStats;
      box.appendChild(h("p", { class: "hint", text: L("মোট ", "Total ") + (st.total || 0) + L(" · অপেক্ষমাণ ", " · pending ") + (st.pending || 0) + L(" · অনুমোদিত ", " · approved ") + (st.approved || 0) + L(" · প্রত্যাখ্যাত ", " · rejected ") + (st.rejected || 0) }));
    }
    addAlert(box, "error", OPS.reviewsErr ? errText(OPS.reviewsErr) : "");
    if (OPS.loading === "reviews" || OPS.reviews === null) { if (!OPS.reviewsErr) box.appendChild(spinner(L("রিভিউ তালিকা আনা হচ্ছে…", "Loading reviews…"))); return box; }
    if (!OPS.reviews.length) { box.appendChild(h("p", { class: "hint", text: L("এই ফিল্টারে কোনো রিভিউ নেই। ডেলিভারি সম্পন্ন অর্ডারের গ্রাহকরা পণ্যের রিভিউ দিলে এখানে আসবে।", "No reviews in this filter. Customer reviews for items from delivered orders appear here.") })); return box; }
    var list = h("div", { class: "ops-list" });
    OPS.reviews.forEach(function (rv) { list.appendChild(reviewRow(rv)); });
    box.appendChild(list);
    return box;
  }

  async function opsOrderAction(o, kind) {
    if (OPS.orderActionBusy) return;
    OPS.orderActionErr = ""; OPS.notice = ""; OPS.error = "";
    var body = {};
    if (kind === "assign") {
      var sel = $("ops-assign-rider");
      var riderId = sel ? String(sel.value || "") : "";
      if (!riderId) { OPS.orderActionErr = L("রাইডার নির্বাচন করুন।", "Select a rider."); render(); return; }
      body = { riderId: riderId };
    } else if (kind === "message") {
      var msgEl = $("ops-order-msg");
      var text = msgEl ? String(msgEl.value || "").trim() : "";
      if (text.length < 2) { OPS.orderActionErr = L("বার্তা লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a message (at least 2 characters)."); render(); return; }
      body = { text: text };
    } else if (kind === "cancel") {
      var rc = $("ops-order-cancel-reason");
      var reason = rc ? String(rc.value || "").trim() : "";
      if (reason.length < 2) { OPS.orderActionErr = L("বাতিলের কারণ লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a cancellation reason (at least 2 characters)."); render(); return; }
      body = { reason: reason };
    } else return;
    OPS.orderActionBusy = kind; OPS.loading = "order-action";
    render();
    var r = await opsApi("/v1/admin/ops/orders/" + encodeURIComponent(o.id) + "/" + kind, { method: "POST", body: body });
    OPS.orderActionBusy = ""; OPS.loading = "";
    if (r.ok) {
      var okMsg = kind === "assign"
        ? L("রাইডার দেওয়া হয়েছে — রাইডার অ্যাপে অনুরোধ পৌঁছেছে ও গ্রাহককে জানানো হয়েছে।", "Rider assigned — their app was notified and the customer was informed.")
        : kind === "message"
          ? L("বার্তা গ্রাহকের ইনবক্স ও পুশে পাঠানো হয়েছে।", "Message sent to the customer's inbox and push.")
          : L("অর্ডার বাতিল করা হয়েছে; রাইডার ও গ্রাহককে জানানো হয়েছে।", "Order cancelled; the rider and customer were notified.");
      if (kind === "cancel") OPS.orderDetailId = "";
      OPS.orderStatus = "";
      OPS.orders = null; OPS.ordersErr = ""; OPS.ordersStats = null;
      OPS.riders = null; OPS.ridersErr = "";
      opsNotice("ok", okMsg);
      OPS.loading = "orders";
      render();
      OPS.loading = "";
      loadOpsOrders();
      return;
    }
    if (r.error === "reason_required") OPS.orderActionErr = L("বাতিলের কারণ লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a cancellation reason (at least 2 characters).");
    else if (r.error === "message_required") OPS.orderActionErr = L("বার্তা লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a message (at least 2 characters).");
    else OPS.orderActionErr = errText(r.error || "server_error");
    render();
  }

  function opsOrdersPanel() {
    var box = h("div", { class: "ops-panel" });
    if (OPS.orderDetailId) return opsOrderDetail(box);
    var bar = h("div", { class: "ops-filters" },
      h("label", { class: "field" }, h("span", { text: L("অবস্থা", "Status") }),
        h("select", { class: "input", "aria-label": "Order status", onchange: function (e) { OPS.orderStatus = e.target.value; OPS.orders = null; OPS.ordersErr = ""; OPS.ordersStats = null; render(); } },
          h("option", { value: "", text: L("সব", "All") }),
          h("option", { value: "searching", text: L("রাইডার খোঁজা হচ্ছে", "Searching for rider") }),
          h("option", { value: "accepted", text: L("গ্রহণ করেছে", "Accepted") }),
          h("option", { value: "arrived", text: L("পৌঁছেছে", "Arrived") }),
          h("option", { value: "picked_up", text: L("পিকআপ হয়েছে", "Picked up") }),
          h("option", { value: "delivered", text: L("ডেলিভারি হয়েছে", "Delivered") }),
          h("option", { value: "cancelled", text: L("বাতিল", "Cancelled") }),
          h("option", { value: "expired", text: L("মেয়াদ শেষ", "Expired") })
        )
      ),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.orders = null; OPS.ordersErr = ""; OPS.ordersStats = null; render(); } }, L("রিফ্রেশ", "Refresh"))
    );
    var sel = bar.querySelector("select"); if (sel) sel.value = OPS.orderStatus;
    box.appendChild(bar);
    addAlert(box, "error", OPS.ordersErr ? errText(OPS.ordersErr) : "");
    if (OPS.loading === "orders" || OPS.orders === null) { if (!OPS.ordersErr) box.appendChild(spinner(L("অর্ডার তালিকা আনা হচ্ছে…", "Loading orders…"))); return box; }
    var st = OPS.ordersStats;
    if (st) {
      var active = (st.searching || 0) + (st.accepted || 0) + (st.arrived || 0) + (st.picked_up || 0);
      var g = h("div", { class: "grid-2" });
      g.appendChild(opsMiniStat(L("মোট অর্ডার", "Total orders"), String(st.total || 0), L("সক্রিয় ", "Active ") + active + L(" · ডেলিভারি ", " · delivered ") + (st.delivered || 0)));
      g.appendChild(opsMiniStat(L("বাতিল / মেয়াদ শেষ", "Cancelled / expired"), String((st.cancelled || 0) + (st.expired || 0)), L("বাতিল ", "Cancelled ") + (st.cancelled || 0) + L(" · মেয়াদ ", " · expired ") + (st.expired || 0)));
      g.appendChild(opsMiniStat(L("ডেলিভারি হওয়া অর্ডারের মূল্য", "Delivered order value"), taka(st.deliveredTotal || 0), L("ক্যাশ অন ডেলিভারি", "Cash on delivery")));
      g.appendChild(opsMiniStat(L("রাইডার আয় (ডেলিভারি)", "Rider earnings (delivered)"), taka(st.riderEarning || 0), L("কমিশন বাদে", "After commission")));
      box.appendChild(g);
      box.appendChild(h("p", { class: "hint", text: L("সবচেয়ে নতুন ১২০টি অর্ডার দেখানো হয়; ভিন্ন অবস্থা দেখতে উপরের ফিল্টার ব্যবহার করুন।", "The newest 120 orders are shown; use the filter above for a specific status.") }));
    }
    if (!OPS.orders.length) { box.appendChild(h("p", { class: "hint", text: L("এই ফিল্টারে কোনো অর্ডার নেই। গ্রাহকরা অ্যাপ বা ওয়েবসাইট থেকে অর্ডার করলে এখানে দেখা যাবে।", "No orders match this filter. Orders placed from the app or website appear here.") })); return box; }
    var list = h("div", { class: "ops-list" });
    OPS.orders.forEach(function (o) {
      var storeName = o.store ? (S.lang === "en" ? o.store.en : o.store.bn) : "—";
      list.appendChild(h("div", { class: "ops-item" },
        h("div", { class: "ops-item-main" },
          h("div", { class: "ops-item-title" }, h("b", { text: (o.store && o.store.emoji ? o.store.emoji + " " : "") + storeName + " " }), h("span", { class: "ops-id", text: "#" + o.id })),
          h("div", { class: "ops-item-sub", text: [serviceText(o.service), o.customer ? o.customer.name : "", o.customer ? o.customer.phone : "", taka(o.total), (o.itemCount || 0) + L(" আইটেম", " items"), o.merchantStatus ? L("দোকান: ", "Store: ") + opsMerchantStatusText(o.merchantStatus) : "", fmtDate(o.createdAt)].filter(Boolean).join(" · ") })
        ),
        opsStatusPill(o.status, ORDER_STATUS),
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { OPS.orderDetailId = o.id; OPS.notice = ""; render(); } }, L("খুলুন", "Open"))
      ));
    });
    box.appendChild(list);
    return box;
  }

  function opsOrderDetail(box) {
    var o = null;
    (OPS.orders || []).forEach(function (x) { if (x.id === OPS.orderDetailId) o = x; });
    var ok = opsDetailShell(box, function () { OPS.orderDetailId = ""; render(); },
      L("ডেলিভারি অর্ডার", "Delivery order"),
      o ? ((o.store && o.store.emoji ? o.store.emoji + " " : "") + (o.store ? (S.lang === "en" ? o.store.en : o.store.bn) : "—") + " · #" + o.id) : ("#" + OPS.orderDetailId),
      o ? opsStatusPill(o.status, ORDER_STATUS) : null,
      OPS.ordersErr, OPS.loading === "orders", !!o);
    if (!ok) return box;
    var facts = h("div", { class: "grid-2" });
    facts.appendChild(opsMiniStat(L("মোট (ক্যাশ অন ডেলিভারি)", "Total (cash on delivery)"), taka(o.total), L("পণ্য ", "Items ") + taka(o.subtotal) + L(" · ডেলিভারি ", " · delivery ") + taka(o.deliveryFee) + (o.discount ? L(" · ছাড় ", " · discount ") + taka(o.discount) : "")));
    facts.appendChild(opsMiniStat(L("সময়", "Timeline"), fmtDate(o.createdAt), [o.deliveredAt ? L("ডেলিভারি ", "delivered ") + fmtDate(o.deliveredAt) : "", o.cancelledAt ? L("বাতিল ", "cancelled ") + fmtDate(o.cancelledAt) : ""].filter(Boolean).join(" · ") || L("আপডেট ", "updated ") + fmtDate(o.updatedAt)));
    facts.appendChild(opsMiniStat(L("গ্রাহক", "Customer"), o.customer ? (o.customer.name || "—") : "—", o.customer ? o.customer.phone : ""));
    facts.appendChild(opsMiniStat(L("রাইডার", "Rider"), o.rider ? (o.rider.name || "—") : L("এখনো নয়", "Not assigned yet"), o.rider ? [o.rider.phone, o.rider.vehicleType, o.rider.vehicleModel, o.rider.vehicleReg].filter(Boolean).join(" · ") : (o.riderId || "")));
    if (o.merchantStatus) facts.appendChild(opsMiniStat(L("দোকানের অবস্থা", "Store status"), opsMerchantStatusText(o.merchantStatus), o.merchantRejectReason ? L("কারণ: ", "Reason: ") + o.merchantRejectReason : ""));
    if (o.merchantCommission !== undefined) facts.appendChild(opsMiniStat(L("দোকানের কমিশন (আনুমানিক)", "Store commission (snapshot)"), taka(o.merchantCommission || 0), (o.merchantCommissionPct || 0) + "% · " + L("ডেলিভারিতে লেজারে কাটা হয়", "deducted from the store ledger on delivery")));
    box.appendChild(facts);
    var act = h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { openSupportFor(o.id); } }, L("এই অর্ডারের সাপোর্ট টিকেট", "Support tickets for this order"))
    );
    box.appendChild(act);
    if (["searching", "accepted", "arrived"].indexOf(o.status) >= 0) {
      var ac = h("div", { class: "ops-sub" }, h("h4", { text: L("অ্যাডমিন অ্যাকশন", "Admin actions") }));
      addAlert(ac, "error", OPS.orderActionErr);
      var riders = OPS.riders || [];
      var rsel = h("select", { class: "input", id: "ops-assign-rider", "aria-label": "Rider" },
        h("option", { value: "", text: riders.length ? L("রাইডার নির্বাচন করুন", "Select a rider") : (OPS.ridersErr ? L("রাইডার তালিকা আনা যায়নি", "Riders could not be loaded") : L("রাইডার তালিকা আনা হচ্ছে…", "Loading riders…")) })
      );
      riders.forEach(function (rd) {
        var tag = rd.id + " · " + (rd.name || "—") + " · " + (rd.busy ? L("ব্যস্ত", "busy") : (rd.online ? L("অনলাইন", "online") : L("অফলাইন", "offline")));
        var opt = h("option", { value: rd.id, text: tag });
        if (rd.id === o.riderId) opt.selected = true;
        rsel.appendChild(opt);
      });
      ac.appendChild(h("div", { class: "ops-act-row" },
        h("label", { class: "field" }, h("span", { text: L("রাইডার দিন / বদলান", "Assign / reassign rider") }), rsel),
        h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.orderActionBusy || !riders.length, onclick: function () { opsOrderAction(o, "assign"); } }, OPS.orderActionBusy === "assign" ? L("দেওয়া হচ্ছে…", "Assigning…") : L("রাইডার নিশ্চিত করুন", "Assign rider"))
      ));
      ac.appendChild(h("div", { class: "ops-act-row" },
        h("label", { class: "field" }, h("span", { text: L("গ্রাহককে বার্তা", "Message customer") }), h("input", { class: "input", id: "ops-order-msg", type: "text", maxlength: "200", placeholder: L("যেমন: রাইডার পথে আছে, ১০ মিনিট লাগবে", "e.g. Rider is on the way, 10 minutes") })),
        h("button", { type: "button", class: "btn btn-sm", disabled: !!OPS.orderActionBusy, onclick: function () { opsOrderAction(o, "message"); } }, OPS.orderActionBusy === "message" ? L("পাঠানো হচ্ছে…", "Sending…") : L("বার্তা পাঠান", "Send message"))
      ));
      ac.appendChild(h("div", { class: "ops-act-row" },
        h("label", { class: "field" }, h("span", { text: L("অর্ডার বাতিলের কারণ", "Cancel order reason") }), h("input", { class: "input", id: "ops-order-cancel-reason", type: "text", maxlength: "200", placeholder: L("গ্রাহক ও রাইডার দুজনেই এই কারণ দেখবে", "Both customer and rider will see this reason") })),
        h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.orderActionBusy, onclick: function () { opsOrderAction(o, "cancel"); } }, OPS.orderActionBusy === "cancel" ? L("বাতিল হচ্ছে…", "Cancelling…") : L("অর্ডার বাতিল করুন", "Cancel order"))
      ));
      ac.appendChild(h("p", { class: "hint", text: L("রাইডার দিলে রাইডার অ্যাপে সঙ্গে সঙ্গে অনুরোধ যায় ও অবস্থা “গ্রহণ করেছে” হয়ে যায়; বাতিল করলে রাইডার মুক্ত হন ও দুজনের কাছেই কারণ পৌঁছায়।", "Assigning sends the request to the Rider app immediately and marks the order accepted; cancelling frees the rider and delivers the reason to both sides.") }));
      box.appendChild(ac);
    }

    var det = h("dl", { class: "ops-dl" });
    opsFact(det, L("সার্ভিস", "Service"), serviceText(o.service) + " · " + (o.store ? (o.store.areaBn || o.store.areaEn || "") : ""));
    opsFact(det, L("পিকআপ (দোকান)", "Pickup (store)"), opsPointCell(o.pickup));
    opsFact(det, L("ডেলিভারি ঠিকানা", "Delivery address"), opsPointCell(o.drop));
    opsFact(det, L("দূরত্ব", "Distance"), o.km !== undefined ? (o.km + " km") : "");
    opsFact(det, L("কুপন", "Coupon"), o.couponCode || "");
    opsFact(det, L("গ্রাহকের নোট", "Customer note"), o.note);
    opsFact(det, L("বাতিলের কারণ", "Cancellation reason"), o.cancelReason ? ((o.cancelBy ? o.cancelBy + " — " : "") + o.cancelReason) : "");
    opsFact(det, L("রাইডার কমিশন", "Rider commission"), (o.commission !== undefined ? (taka(o.commission) + " (" + (o.commissionPct || 0) + "%) · " + L("রাইডার আয় ", "rider earns ") + taka(o.riderEarning || 0)) : ((o.commissionPct || 0) + "%")));
    if (o.rating) opsFact(det, L("গ্রাহকের রেটিং", "Customer rating"), "★ " + (o.rating.stars || "—") + (o.rating.note ? " — " + o.rating.note : ""));
    box.appendChild(det);

    var itBox = h("div", { class: "ops-sub" }, h("h4", { text: L("পণ্য (" + (o.itemCount || 0) + " আইটেম)", "Items (" + (o.itemCount || 0) + ")") }));
    if (!(o.items || []).length) itBox.appendChild(h("p", { class: "hint", text: "—" }));
    else {
      var il = h("div", { class: "ops-list" });
      o.items.forEach(function (it) {
        var nm = S.lang === "en" ? (it.nameEn || it.nameBn) : (it.nameBn || it.nameEn);
        var vr = S.lang === "en" ? (it.variantEn || "") : (it.variantBn || "");
        il.appendChild(h("div", { class: "ops-item" },
          h("div", { class: "ops-item-main" },
            h("div", { class: "ops-item-title" }, h("b", { text: (it.emoji ? it.emoji + " " : "") + (nm || it.name || "—") + (vr ? " · " + vr : "") })),
            h("div", { class: "ops-item-sub", text: taka(it.unitPrice || 0) + " × " + (it.qty || 0) })
          ),
          h("span", { class: "ops-amount pos", text: taka(it.lineTotal || 0) })
        ));
      });
      itBox.appendChild(il);
    }
    box.appendChild(itBox);
    var hist = opsHistoryBox(o.history, L("অর্ডারের ইতিহাস", "Order history"));
    if (hist) box.appendChild(hist);
    return box;
  }

  function opsBookingsPanel() {
    var box = h("div", { class: "ops-panel" });
    if (OPS.bookingDetailId) return opsBookingDetail(box);
    var bar = h("div", { class: "ops-filters" },
      h("label", { class: "field" }, h("span", { text: L("অবস্থা", "Status") }),
        h("select", { class: "input", "aria-label": "Booking status", onchange: function (e) { OPS.bookingStatus = e.target.value; OPS.bookings = null; OPS.bookingsErr = ""; OPS.bookingsStats = null; render(); } },
          h("option", { value: "", text: L("সব", "All") }),
          h("option", { value: "searching", text: L("রাইডার খোঁজা হচ্ছে", "Searching for rider") }),
          h("option", { value: "accepted", text: L("গ্রহণ করেছে", "Accepted") }),
          h("option", { value: "arrived", text: L("পৌঁছেছে", "Arrived") }),
          h("option", { value: "in_progress", text: L("চলছে", "In progress") }),
          h("option", { value: "completed", text: L("সম্পন্ন", "Completed") }),
          h("option", { value: "cancelled", text: L("বাতিল", "Cancelled") }),
          h("option", { value: "expired", text: L("মেয়াদ শেষ", "Expired") })
        )
      ),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.bookings = null; OPS.bookingsErr = ""; OPS.bookingsStats = null; render(); } }, L("রিফ্রেশ", "Refresh"))
    );
    var sel = bar.querySelector("select"); if (sel) sel.value = OPS.bookingStatus;
    box.appendChild(bar);
    addAlert(box, "error", OPS.bookingsErr ? errText(OPS.bookingsErr) : "");
    if (OPS.loading === "bookings" || OPS.bookings === null) { if (!OPS.bookingsErr) box.appendChild(spinner(L("রাইড ও পার্সেল বুকিং আনা হচ্ছে…", "Loading rides & parcels…"))); return box; }
    var st = OPS.bookingsStats;
    if (st) {
      var active = (st.searching || 0) + (st.accepted || 0) + (st.arrived || 0) + (st.in_progress || 0);
      var g = h("div", { class: "grid-2" });
      g.appendChild(opsMiniStat(L("মোট বুকিং", "Total bookings"), String(st.total || 0), L("সক্রিয় ", "Active ") + active + L(" · সম্পন্ন ", " · completed ") + (st.completed || 0)));
      g.appendChild(opsMiniStat(L("বাতিল / মেয়াদ শেষ", "Cancelled / expired"), String((st.cancelled || 0) + (st.expired || 0)), L("বাতিল ", "Cancelled ") + (st.cancelled || 0) + L(" · মেয়াদ ", " · expired ") + (st.expired || 0)));
      g.appendChild(opsMiniStat(L("সম্পন্ন বুকিংয়ের ভাড়া", "Completed booking fares"), taka(st.completedFare || 0), L("ক্যাশ অন ডেলিভারি", "Cash on delivery")));
      g.appendChild(opsMiniStat(L("রাইডার আয় (সম্পন্ন)", "Rider earnings (completed)"), taka(st.riderEarning || 0), L("কমিশন বাদে", "After commission")));
      box.appendChild(g);
      box.appendChild(h("p", { class: "hint", text: L("সবচেয়ে নতুন ১২০টি বুকিং দেখানো হয়; ভিন্ন অবস্থা দেখতে উপরের ফিল্টার ব্যবহার করুন।", "The newest 120 bookings are shown; use the filter above for a specific status.") }));
    }
    if (!OPS.bookings.length) { box.appendChild(h("p", { class: "hint", text: L("এই ফিল্টারে কোনো বুকিং নেই। গ্রাহকরা রাইড বা পার্সেল বুক করলে এখানে দেখা যাবে।", "No bookings match this filter. Rides and parcels booked by customers appear here.") })); return box; }
    var list = h("div", { class: "ops-list" });
    OPS.bookings.forEach(function (b) {
      var icon = b.kind === "ride" ? "🚗 " : "📦 ";
      list.appendChild(h("div", { class: "ops-item" },
        h("div", { class: "ops-item-main" },
          h("div", { class: "ops-item-title" }, h("b", { text: icon + serviceText(b.service) + " " }), h("span", { class: "ops-id", text: "#" + b.id })),
          h("div", { class: "ops-item-sub", text: [opsPointText(b.pickup), "→", opsPointText(b.drop), b.customer ? b.customer.phone : "", taka(b.fare), fmtDate(b.createdAt)].filter(Boolean).join(" · ") })
        ),
        opsStatusPill(b.status, BOOKING_STATUS),
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { OPS.bookingDetailId = b.id; OPS.notice = ""; render(); } }, L("খুলুন", "Open"))
      ));
    });
    box.appendChild(list);
    return box;
  }

  function opsBookingDetail(box) {
    var b = null;
    (OPS.bookings || []).forEach(function (x) { if (x.id === OPS.bookingDetailId) b = x; });
    var ok = opsDetailShell(box, function () { OPS.bookingDetailId = ""; render(); },
      b && b.kind === "parcel" ? L("পার্সেল বুকিং", "Parcel booking") : L("রাইড বুকিং", "Ride booking"),
      b ? ((b.kind === "ride" ? "🚗 " : "📦 ") + serviceText(b.service) + " · #" + b.id) : ("#" + OPS.bookingDetailId),
      b ? opsStatusPill(b.status, BOOKING_STATUS) : null,
      OPS.bookingsErr, OPS.loading === "bookings", !!b);
    if (!ok) return box;
    var facts = h("div", { class: "grid-2" });
    facts.appendChild(opsMiniStat(L("ভাড়া (ক্যাশ অন ডেলিভারি)", "Fare (cash on delivery)"), taka(b.fare), b.km !== undefined ? (b.km + " km") : ""));
    facts.appendChild(opsMiniStat(L("সময়", "Timeline"), fmtDate(b.createdAt), [b.completedAt ? L("সম্পন্ন ", "completed ") + fmtDate(b.completedAt) : "", b.cancelledAt ? L("বাতিল ", "cancelled ") + fmtDate(b.cancelledAt) : ""].filter(Boolean).join(" · ") || L("আপডেট ", "updated ") + fmtDate(b.updatedAt)));
    facts.appendChild(opsMiniStat(L("গ্রাহক", "Customer"), b.customer ? (b.customer.name || "—") : "—", b.customer ? b.customer.phone : ""));
    facts.appendChild(opsMiniStat(L("রাইডার", "Rider"), b.rider ? (b.rider.name || "—") : L("এখনো নয়", "Not assigned yet"), b.rider ? [b.rider.phone, b.rider.vehicleType, b.rider.vehicleModel, b.rider.vehicleReg].filter(Boolean).join(" · ") : (b.riderId || "")));
    box.appendChild(facts);
    box.appendChild(h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { openSupportFor(b.id); } }, L("এই বুকিংয়ের সাপোর্ট টিকেট", "Support tickets for this booking"))
    ));
    var det = h("dl", { class: "ops-dl" });
    opsFact(det, L("ধরন", "Kind"), (b.kind === "ride" ? L("রাইড", "Ride") : L("পার্সেল", "Parcel")) + " · " + serviceText(b.service));
    opsFact(det, L("পিকআপ", "Pickup"), opsPointCell(b.pickup));
    opsFact(det, L("গন্তব্য", "Drop"), opsPointCell(b.drop));
    opsFact(det, L("দূরত্ব", "Distance"), b.km !== undefined ? (b.km + " km") : "");
    opsFact(det, L("গ্রাহকের নোট", "Customer note"), b.note);
    opsFact(det, L("বাতিলের কারণ", "Cancellation reason"), b.cancelReason ? ((b.cancelBy ? b.cancelBy + " — " : "") + b.cancelReason) : "");
    opsFact(det, L("রাইডার কমিশন", "Rider commission"), (b.commission !== undefined ? (taka(b.commission) + " (" + (b.commissionPct || 0) + "%) · " + L("রাইডার আয় ", "rider earns ") + taka(b.riderEarning || 0)) : ((b.commissionPct || 0) + "%")));
    if (b.rating) opsFact(det, L("গ্রাহকের রেটিং", "Customer rating"), "★ " + (b.rating.stars || "—") + (b.rating.note ? " — " + b.rating.note : ""));
    box.appendChild(det);
    var hist = opsHistoryBox(b.history, L("বুকিংয়ের ইতিহাস", "Booking history"));
    if (hist) box.appendChild(hist);
    return box;
  }

  function supportHistory(t) {
    var hist = h("div", { class: "ops-hist" });
    (t.history || []).forEach(function (m) {
      var who = m.by === "customer" ? L("গ্রাহক", "Customer") : L("সাপোর্ট", "Support");
      hist.appendChild(h("div", { class: "ops-hist-row" },
        h("b", { text: who + " · " }), h("span", { text: fmtDate(m.at) + " · " }),
        h("span", { text: m.message || "" }),
        m.status ? h("span", { class: "pill" + (m.status === "resolved" ? "" : " pill-warn"), text: m.status === "resolved" ? L("সমাধান", "Resolved") : L("খোলা", "Open") }) : null));
    });
    return hist;
  }
  function opsSupportPanel() {
    var box = h("div", { class: "ops-panel" });
    var bar = h("div", { class: "ops-filters" },
      h("label", { class: "field" }, h("span", { text: L("অবস্থা", "Status") }),
        h("select", { class: "input", "aria-label": "Ticket status", onchange: function (e) { OPS.ticketStatus = e.target.value; OPS.tickets = null; OPS.ticketsErr = ""; render(); } },
          h("option", { value: "", text: L("সব", "All") }),
          h("option", { value: "open", text: L("খোলা", "Open") }),
          h("option", { value: "resolved", text: L("সমাধান হয়েছে", "Resolved") })
        )
      ),
      h("label", { class: "field" }, h("span", { text: L("খুঁজুন (আইডি / অর্ডার / ফোন)", "Search (id / order / phone)") }),
        h("input", { id: "ops-sup-search", class: "input", type: "search", maxlength: "60", value: OPS.ticketQuery, placeholder: L("যেমন OD-… বা ফোন নম্বর", "e.g. OD-… or phone number"), onchange: function (e) { OPS.ticketQuery = String(e.target.value || "").trim(); render(); } })
      ),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.tickets = null; OPS.ticketsErr = ""; render(); } }, L("রিফ্রেশ", "Refresh"))
    );
    var sel = bar.querySelector("select");
    if (sel) sel.value = OPS.ticketStatus;
    box.appendChild(bar);
    addAlert(box, "error", OPS.ticketsErr ? errText(OPS.ticketsErr) : "");
    if (OPS.loading === "tickets" || OPS.tickets === null) { if (!OPS.ticketsErr) box.appendChild(spinner(L("সাপোর্ট টিকেট আনা হচ্ছে…", "Loading support tickets…"))); return box; }
    var q = String(OPS.ticketQuery || "").trim().toLowerCase();
    var rows = !q ? OPS.tickets : OPS.tickets.filter(function (t) {
      return [t.id, t.subject, t.name, t.phone, t.orderId, t.message].filter(Boolean).join(" ").toLowerCase().indexOf(q) >= 0;
    });
    if (q) box.appendChild(h("p", { class: "hint", text: L("“" + OPS.ticketQuery + "” এর সাথে মিলে এমন " + rows.length + "টি টিকেট।", rows.length + " ticket(s) matching “" + OPS.ticketQuery + "”.") }));
    if (!rows.length) { box.appendChild(h("p", { class: "hint", text: q ? L("এই খোঁজে কোনো সাপোর্ট টিকেট মেলেনি।", "No support tickets match this search.") : L("এই ফিল্টারে কোনো সাপোর্ট টিকেট নেই। গ্রাহকরা অ্যাপ বা ওয়েবসাইটের Help & Support থেকে টিকেট পাঠালে এখানে দেখা যাবে।", "No support tickets in this filter. Tickets sent from Help & Support in the app or website appear here.") })); return box; }
    var list = h("div", { class: "ops-list" });
    rows.forEach(function (t) {
      var item = h("div", { class: "ops-item ops-ticket" });
      item.appendChild(h("div", { class: "ops-item-main" },
        h("div", { class: "ops-item-title" },
          h("b", { text: t.subject || "—" }), h("span", { class: "ops-id", text: " " + t.id }),
          h("span", { class: "pill" + (t.status === "resolved" ? "" : " pill-warn"), style: "margin-left:8px", text: t.status === "resolved" ? L("সমাধান হয়েছে", "Resolved") : L("খোলা", "Open") })
        ),
        h("div", { class: "ops-item-sub", text: [t.name || "", t.phone || "", t.orderId ? "Ref " + t.orderId : "", fmtDate(t.updatedAt)].filter(Boolean).join(" · ") })
      ));
      item.appendChild(supportHistory(t));
      var form = h("div", { class: "ops-led-form" },
        h("select", { id: "ops-sup-status-" + t.id, class: "input", "aria-label": "Set ticket status" },
          h("option", { value: "open", text: L("খোলা রাখুন", "Keep open") }),
          h("option", { value: "resolved", text: L("সমাধান হিসেবে চিহ্নিত করুন", "Mark resolved") })
        ),
        h("input", { id: "ops-sup-msg-" + t.id, class: "input", type: "text", maxlength: "1000", placeholder: L("গ্রাহককে উত্তর লিখুন…", "Write a reply to the customer…") }),
        h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.ticketBusy || !!OPS.loading, onclick: function () { replyTicket(t.id); } }, OPS.ticketBusy === t.id ? L("পাঠানো হচ্ছে…", "Sending…") : L("উত্তর পাঠান", "Send reply"))
      );
      var statusSel = form.querySelector("select");
      if (statusSel) statusSel.value = t.status === "resolved" ? "resolved" : "open";
      item.appendChild(form);
      list.appendChild(item);
    });
    box.appendChild(list);
    return box;
  }
  async function replyTicket(id) {
    if (OPS.ticketBusy || OPS.loading) return;
    var msgEl = $("ops-sup-msg-" + id), stEl = $("ops-sup-status-" + id);
    var message = msgEl ? String(msgEl.value || "").trim() : "";
    var status = stEl ? stEl.value : "open";
    if (message.length < 2 && status !== "resolved") {
      OPS.error = L("গ্রাহককে একটি উত্তর লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a reply to the customer (at least 2 characters).");
      OPS.notice = ""; render(); return;
    }
    OPS.ticketBusy = id; OPS.error = ""; OPS.notice = "";
    var r = await opsApi("/v1/admin/ops/support/" + encodeURIComponent(id) + "/reply", { method: "POST", body: { message: message, status: status } });
    OPS.ticketBusy = "";
    if (r.ok) {
      opsNotice("ok", L("উত্তর পাঠানো হয়েছে ও গ্রাহকের ইনবক্সে নোটিফিকেশন গেছে।", "Reply sent and a notification was added to the customer's inbox."));
      OPS.tickets = null;
      render(); loadOpsTickets(); return;
    }
    OPS.error = r.error === "invalid_message" ? L("উত্তরটি একটু বিস্তারিত লিখুন।", "Please write a little more detail.") : errText(r.error);
    render();
  }
  function td(label, inputEl) { return h("label", { class: "field" }, h("span", { text: label }), inputEl); }
  function feeInput(path, value, isNum) {
    return h("input", { class: "input", type: isNum ? "number" : "text", "data-fee": path, value: String(value === undefined || value === null ? "" : value), min: isNum ? "0" : null, step: isNum ? "0.01" : null, maxlength: isNum ? null : "400" });
  }
  function opsFeesPanel() {
    var box = h("div", { class: "ops-panel" });
    addAlert(box, "error", OPS.feesErr ? errText(OPS.feesErr) : "");
    if (OPS.loading === "fees" || OPS.fees === null) { if (!OPS.feesErr) box.appendChild(spinner(L("চার্জ তালিকা আনা হচ্ছে…", "Loading fees…"))); return box; }
    var f = OPS.fees, r = f.rider || {}, m = f.merchant || {};
    box.appendChild(h("p", { class: "hint", text: L("এই হারগুলো পার্টনার আবেদন ফরম, পার্টনার পোর্টাল ও নতুন আবেদনের স্ন্যাপশটে সাথে সাথে দেখানো হয়। পরিবর্তন করলে নতুন আবেদনে নতুন হার যুক্ত হবে; পুরোনো আবেদনের স্ন্যাপশট অপরিবর্তিত থাকবে।", "These rates are shown live on the application forms, partner portals and new application snapshots. Changes apply to new snapshots; old snapshots stay as they were.") }));
    var riderBox = h("div", { class: "ops-sub" }, h("h4", { text: L("রাইডার কমিশন ও পেআউট", "Rider commission & payout") }));
    var rg = h("div", { class: "grid-2" });
    rg.appendChild(td(L("রাইড কমিশন (%)", "Ride commission (%)"), feeInput("rider.rideCommissionPct", r.rideCommissionPct, true)));
    rg.appendChild(td(L("ডেলিভারি কমিশন (%)", "Delivery commission (%)"), feeInput("rider.deliveryCommissionPct", r.deliveryCommissionPct, true)));
    rg.appendChild(td(L("পার্সেল কমিশন (%)", "Parcel commission (%)"), feeInput("rider.parcelCommissionPct", r.parcelCommissionPct, true)));
    rg.appendChild(td(L("পেআউট ফি (৳)", "Payout fee (৳)"), feeInput("rider.payoutFeeBdt", r.payoutFeeBdt, true)));
    rg.appendChild(td(L("ন্যূনতম পেআউট (৳)", "Minimum payout (৳)"), feeInput("rider.minPayoutBdt", r.minPayoutBdt, true)));
    riderBox.appendChild(rg);
    riderBox.appendChild(td(L("পেআউট সময়সূচি (বাংলা)", "Payout schedule (Bangla)"), feeInput("rider.payoutScheduleBn", r.payoutScheduleBn, false)));
    riderBox.appendChild(td(L("পেআউট সময়সূচি (English)", "Payout schedule (English)"), feeInput("rider.payoutScheduleEn", r.payoutScheduleEn, false)));
    riderBox.appendChild(td(L("নোট (বাংলা)", "Note (Bangla)"), feeInput("rider.noteBn", r.noteBn, false)));
    riderBox.appendChild(td(L("নোট (English)", "Note (English)"), feeInput("rider.noteEn", r.noteEn, false)));
    box.appendChild(riderBox);

    var merBox = h("div", { class: "ops-sub" }, h("h4", { text: L("দোকানদার কমিশন ও পেআউট", "Merchant commission & payout") }));
    var mg = h("div", { class: "grid-2" });
    mg.appendChild(td(L("পেআউট ফি (৳)", "Payout fee (৳)"), feeInput("merchant.payoutFeeBdt", m.payoutFeeBdt, true)));
    mg.appendChild(td(L("পেআউট ফি (%)", "Payout fee (%)"), feeInput("merchant.payoutFeePct", m.payoutFeePct, true)));
    mg.appendChild(td(L("ন্যূনতম পেআউট (৳)", "Minimum payout (৳)"), feeInput("merchant.minPayoutBdt", m.minPayoutBdt, true)));
    mg.appendChild(td(L("পেআউট সময়সূচি (বাংলা)", "Payout schedule (Bangla)"), feeInput("merchant.payoutScheduleBn", m.payoutScheduleBn, false)));
    mg.appendChild(td(L("পেআউট সময়সূচি (English)", "Payout schedule (English)"), feeInput("merchant.payoutScheduleEn", m.payoutScheduleEn, false)));
    merBox.appendChild(mg);
    merBox.appendChild(td(L("নোট (বাংলা)", "Note (Bangla)"), feeInput("merchant.noteBn", m.noteBn, false)));
    merBox.appendChild(td(L("নোট (English)", "Note (English)"), feeInput("merchant.noteEn", m.noteEn, false)));
    var catTitle = h("div", { class: "ops-cat-title", text: L("পণ্যের ক্যাটাগরি ও কমিশন (%)", "Product categories & commission (%)") });
    merBox.appendChild(catTitle);
    var cats = h("div", { class: "ops-cats" });
    (m.categories || []).forEach(function (c, i) {
      cats.appendChild(h("div", { class: "ops-cat" },
        h("span", { class: "ops-cat-name", text: (c.nameBn || c.id) + " / " + (c.nameEn || c.id) + " (" + c.id + ")" }),
        feeInput("cat." + i + ".pct", c.pct, true)
      ));
    });
    merBox.appendChild(cats);
    box.appendChild(merBox);
    box.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!OPS.loading, onclick: saveFees }, OPS.loading === "fees" ? L("সংরক্ষণ হচ্ছে…", "Saving…") : L("চার্জ সংরক্ষণ করুন", "Save fees")));
    return box;
  }
  async function saveFees() {
    if (OPS.loading || !OPS.fees) return;
    var f = JSON.parse(JSON.stringify(OPS.fees));
    function setPath(path, val) {
      if (path.indexOf("cat.") === 0) {
        var parts = path.split("."), c = f.merchant.categories[Number(parts[1])];
        if (c) c.pct = Number(val);
      } else {
        var p = path.split(".");
        f[p[0]][p[1]] = typeof f[p[0]][p[1]] === "number" ? Number(val) : String(val || "");
      }
    }
    document.querySelectorAll("[data-fee]").forEach(function (el) { setPath(el.getAttribute("data-fee"), el.value); });
    OPS.loading = "fees"; OPS.error = ""; OPS.notice = "";
    var r = await opsApi("/v1/admin/ops/fees", { method: "PUT", body: { fees: f } });
    OPS.loading = "";
    if (r.ok) { OPS.fees = r.fees; OPS.overview = null; opsNotice("ok", L("চার্জ হালনাগাদ ও সংরক্ষণ করা হয়েছে।", "Fees updated and saved.")); render(); return; }
    OPS.error = r.error ? L("সংরক্ষণ ব্যর্থ: ", "Save failed: ") + r.error : errText("server_error");
    render();
  }

  var COUPON_KINDS = {
    percent: ["শতকরা ছাড়", "Percent off"],
    flat: ["ফ্ল্যাট টাকা ছাড়", "Flat taka off"],
    delivery: ["ফ্রি ডেলিভারি", "Free delivery"]
  };
  function couponSummary(c) {
    if (c.kind === "percent") return (c.value || 0) + "%" + (c.cap ? L(" (সর্বোচ্চ ", " (max ") + taka(c.cap) + ")" : "");
    if (c.kind === "flat") return taka(c.value || 0);
    return L("ডেলিভারি ফ্রি", "Free delivery");
  }
  function readCouponDraft() {
    var d = OPS.couponDraft || emptyCouponDraft();
    function v(id, fallback) { var el = $(id); return el ? String(el.value || "") : fallback; }
    var act = $("cp-active");
    return {
      code: v("cp-code", d.code || ""), kind: v("cp-kind", d.kind || "percent"),
      value: v("cp-value", d.value === undefined ? "" : String(d.value)),
      cap: v("cp-cap", d.cap === undefined ? "" : String(d.cap)),
      min: v("cp-min", d.min === undefined ? "" : String(d.min)),
      c1: v("cp-c1", d.c1 || "#C8440B"), c2: v("cp-c2", d.c2 || "#F4A300"),
      emoji: v("cp-emoji", d.emoji || "🎟️"),
      titleEn: v("cp-title-en", d.titleEn || ""), titleBn: v("cp-title-bn", d.titleBn || ""),
      descEn: v("cp-desc-en", d.descEn || ""), descBn: v("cp-desc-bn", d.descBn || ""),
      active: act ? !!act.checked : d.active !== false,
      expireDate: v("cp-expire", d.expireDate || "")
    };
  }
  async function saveCoupon() {
    if (OPS.couponBusy) return;
    var d = readCouponDraft();
    OPS.couponDraft = d;
    function numOr0(s) { s = String(s === undefined || s === null ? "" : s).trim(); return s === "" ? 0 : Number(s); }
    var body = {
      code: String(d.code || "").trim().toUpperCase(), kind: d.kind,
      value: numOr0(d.value), cap: numOr0(d.cap), min: numOr0(d.min),
      c1: String(d.c1 || "").trim(), c2: String(d.c2 || "").trim(), emoji: String(d.emoji || "").trim(),
      titleEn: String(d.titleEn || "").trim(), titleBn: String(d.titleBn || "").trim(),
      descEn: String(d.descEn || "").trim(), descBn: String(d.descBn || "").trim(),
      active: d.active !== false,
      expiresAt: d.expireDate ? new Date(d.expireDate + "T23:59:59+06:00").getTime() : 0
    };
    if (!body.code) { OPS.couponsErr = ""; OPS.error = errText("invalid_code"); render(); return; }
    if (body.expiresAt && !Number.isFinite(body.expiresAt)) { OPS.error = errText("invalid_expiry"); render(); return; }
    OPS.couponBusy = "save"; OPS.error = ""; OPS.notice = "";
    render();
    var r = await opsApi("/v1/admin/ops/coupons", { method: "POST", body: body });
    OPS.couponBusy = "";
    if (r.ok) {
      OPS.coupons = r.coupons || null;
      OPS.couponDraft = emptyCouponDraft();
      opsNotice("ok", L("কুপন সংরক্ষিত — গ্রাহক অ্যাপ, ওয়েবসাইট ও চেকআউটে সঙ্গে সঙ্গে কার্যকর।", "Coupon saved — active immediately in the apps, website and checkout."));
      render();
      return;
    }
    OPS.error = errText(r.error || "server_error");
    render();
  }
  async function deleteCoupon(code) {
    if (OPS.couponBusy) return;
    if (!window.confirm(L("কুপন " + code + " স্থায়ীভাবে মুছে ফেলবেন?", "Delete coupon " + code + " permanently?"))) return;
    OPS.couponBusy = "del:" + code; OPS.error = ""; OPS.notice = "";
    render();
    var r = await opsApi("/v1/admin/ops/coupons/" + encodeURIComponent(code), { method: "DELETE" });
    OPS.couponBusy = "";
    if (r.ok) {
      OPS.coupons = r.coupons || [];
      if (String(OPS.couponDraft.code || "").toUpperCase() === code) OPS.couponDraft = emptyCouponDraft();
      opsNotice("ok", L("কুপন মুছে ফেলা হয়েছে।", "Coupon deleted."));
      render();
      return;
    }
    OPS.error = errText(r.error || "server_error");
    render();
  }
  function couponRow(c) {
    var expired = !!(c.expiresAt && c.expiresAt <= Date.now());
    var row = h("div", { class: "ops-item" },
      h("div", { class: "ops-item-main" },
        h("div", { class: "ops-item-title" }, h("b", { text: (c.emoji ? c.emoji + " " : "") + c.code }), " ", h("span", { class: "ops-id", text: couponSummary(c) })),
        h("div", { class: "ops-item-sub", text: [c.titleBn, c.titleEn, taka(c.min || 0) + L("+ অর্ডারে", "+ order"), c.expiresAt ? L("মেয়াদ ", "expires ") + fmtDate(c.expiresAt) : L("মেয়াদ নেই", "no expiry")].filter(Boolean).join(" · ") }),
        (c.descBn || c.descEn) ? h("div", { class: "ops-item-sub", text: c.descBn || c.descEn }) : null
      ),
      h("span", { class: "pill" + (!c.active || expired ? " pill-red" : ""), text: !c.active ? L("বন্ধ", "Paused") : expired ? L("মেয়াদ শেষ", "Expired") : L("সক্রিয়", "Active") })
    );
    var act = h("div", { class: "ops-item-actions" });
    act.appendChild(h("button", { type: "button", class: "btn btn-sm", disabled: !!OPS.couponBusy, onclick: function () { OPS.error = ""; OPS.notice = ""; OPS.couponDraft = couponDraftFrom(c); render(); } }, L("সম্পাদনা", "Edit")));
    act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.couponBusy, onclick: function () { deleteCoupon(c.code); } }, OPS.couponBusy === "del:" + c.code ? L("মোছা হচ্ছে…", "Deleting…") : L("মুছুন", "Delete")));
    row.appendChild(act);
    return row;
  }
  function opsCouponsPanel() {
    var box = h("div", { class: "ops-panel" });
    var d = OPS.couponDraft || emptyCouponDraft();
    var editing = !!(d.code && (OPS.coupons || []).some(function (c) { return c.code === String(d.code).toUpperCase(); }));
    box.appendChild(h("p", { class: "hint", text: L("এখানে বানানো কুপন গ্রাহক অ্যাপের অফার পেজ, ওয়েবসাইটের /offers পেজ ও চেকআউটে সঙ্গে সঙ্গে কাজ করে; ছাড়ের হিসাব সবসময় সার্ভারে হয়। অনলাইন পেমেন্ট নেই — ক্যাশ অন ডেলিভারি মোটের উপর ছাড় বসে।", "Coupons created here are live immediately on the customer app offers tab, the website /offers page and checkout; discounts are always calculated on the server. There is no online payment — discounts apply to the cash-on-delivery total.") }));
    addAlert(box, "error", OPS.couponsErr ? errText(OPS.couponsErr) : "");
    if (OPS.coupons === null) { if (!OPS.couponsErr) box.appendChild(spinner(L("কুপন তালিকা আনা হচ্ছে…", "Loading coupons…"))); return box; }
    var list = h("div", { class: "ops-list" });
    if (!OPS.coupons.length) list.appendChild(h("p", { class: "hint", text: L("এখনো কোনো কুপন নেই — নিচের ফর্ম থেকে তৈরি করুন।", "No coupons yet — create one with the form below.") }));
    OPS.coupons.forEach(function (c) { list.appendChild(couponRow(c)); });
    box.appendChild(list);

    var form = h("div", { class: "ops-sub" }, h("h4", { text: editing ? L("কুপন সম্পাদনা: " + d.code, "Edit coupon: " + d.code) : L("নতুন কুপন", "New coupon") }));
    if (editing) form.appendChild(h("div", { class: "row mt-2" }, h("button", { type: "button", class: "btn btn-sm", disabled: !!OPS.couponBusy, onclick: function () { OPS.couponDraft = emptyCouponDraft(); render(); } }, L("নতুন কুপন ফর্মে ফিরুন", "Back to new coupon form"))));
    var g = h("div", { class: "grid-2" });
    function ff(label, child) { return h("label", { class: "field" }, h("span", { text: label }), child); }
    var codeInput = h("input", { class: "input", id: "cp-code", type: "text", maxlength: "16", placeholder: "EID10", value: d.code || "", oninput: function (e) { OPS.couponDraft.code = e.target.value.toUpperCase(); } });
    if (editing) codeInput.readOnly = true;
    g.appendChild(ff(L("কোড (A–Z, 0–9, _ -)", "Code (A–Z, 0–9, _ -)"), codeInput));
    var kindSel = h("select", { class: "input", id: "cp-kind", onchange: function (e) { OPS.couponDraft.kind = e.target.value; } },
      h("option", { value: "percent", text: L("শতকরা ছাড়", "Percent off") }),
      h("option", { value: "flat", text: L("ফ্ল্যাট টাকা ছাড়", "Flat taka off") }),
      h("option", { value: "delivery", text: L("ফ্রি ডেলিভারি", "Free delivery") })
    );
    kindSel.value = d.kind || "percent";
    g.appendChild(ff(L("ধরন", "Type"), kindSel));
    g.appendChild(ff(L("মান (শতকরা % / টাকা; ডেলিভারিতে ০)", "Value (% / taka; 0 for delivery)"), h("input", { class: "input", id: "cp-value", type: "number", min: "0", max: "100000", inputmode: "numeric", value: d.value === undefined ? "" : String(d.value), oninput: function (e) { OPS.couponDraft.value = e.target.value; } })));
    g.appendChild(ff(L("সর্বোচ্চ ছাড় (শতকরায়, ০ = সীমা নেই)", "Max discount (percent type, 0 = no cap)"), h("input", { class: "input", id: "cp-cap", type: "number", min: "0", max: "100000", inputmode: "numeric", value: d.cap === undefined ? "" : String(d.cap), oninput: function (e) { OPS.couponDraft.cap = e.target.value; } })));
    g.appendChild(ff(L("সর্বনিম্ন অর্ডার (৳)", "Minimum order (৳)"), h("input", { class: "input", id: "cp-min", type: "number", min: "0", max: "100000", inputmode: "numeric", value: d.min === undefined ? "" : String(d.min), oninput: function (e) { OPS.couponDraft.min = e.target.value; } })));
    g.appendChild(ff(L("শেষ তারিখ (ঐচ্ছিক, বাংলাদেশ সময়)", "Expiry date (optional, BD time)"), h("input", { class: "input", id: "cp-expire", type: "date", value: d.expireDate || "", onchange: function (e) { OPS.couponDraft.expireDate = e.target.value; } })));
    g.appendChild(ff(L("ইমোজি", "Emoji"), h("input", { class: "input", id: "cp-emoji", type: "text", maxlength: "8", value: d.emoji || "🎟️", oninput: function (e) { OPS.couponDraft.emoji = e.target.value; } })));
    g.appendChild(ff(L("বাংলা শিরোনাম", "Bangla title"), h("input", { class: "input", id: "cp-title-bn", type: "text", maxlength: "80", value: d.titleBn || "", oninput: function (e) { OPS.couponDraft.titleBn = e.target.value; } })));
    g.appendChild(ff(L("ইংরেজি শিরোনাম", "English title"), h("input", { class: "input", id: "cp-title-en", type: "text", maxlength: "80", value: d.titleEn || "", oninput: function (e) { OPS.couponDraft.titleEn = e.target.value; } })));
    g.appendChild(ff(L("বাংলা বিবরণ", "Bangla description"), h("input", { class: "input", id: "cp-desc-bn", type: "text", maxlength: "200", value: d.descBn || "", oninput: function (e) { OPS.couponDraft.descBn = e.target.value; } })));
    g.appendChild(ff(L("ইংরেজি বিবরণ", "English description"), h("input", { class: "input", id: "cp-desc-en", type: "text", maxlength: "200", value: d.descEn || "", oninput: function (e) { OPS.couponDraft.descEn = e.target.value; } })));
    g.appendChild(ff(L("কার্ডের রং ১ (#RRGGBB)", "Card colour 1 (#RRGGBB)"), h("input", { class: "input", id: "cp-c1", type: "text", maxlength: "7", value: d.c1 || "#C8440B", oninput: function (e) { OPS.couponDraft.c1 = e.target.value; } })));
    g.appendChild(ff(L("কার্ডের রং ২ (#RRGGBB)", "Card colour 2 (#RRGGBB)"), h("input", { class: "input", id: "cp-c2", type: "text", maxlength: "7", value: d.c2 || "#F4A300", oninput: function (e) { OPS.couponDraft.c2 = e.target.value; } })));
    form.appendChild(g);
    var activeLbl = h("label", { class: "check-row mt-2" },
      h("input", { type: "checkbox", id: "cp-active", checked: d.active !== false, onchange: function (e) { OPS.couponDraft.active = !!e.target.checked; } }),
      h("span", { text: L("সক্রিয় — গ্রাহকরা অফার পেজ ও চেকআউটে দেখতে ও ব্যবহার করতে পারবে", "Active — customers can see and use it on the offers page and checkout") })
    );
    form.appendChild(activeLbl);
    form.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!OPS.couponBusy, onclick: saveCoupon }, OPS.couponBusy === "save" ? L("সংরক্ষণ হচ্ছে…", "Saving…") : (editing ? L("কুপন হালনাগাদ করুন", "Update coupon") : L("কুপন তৈরি করুন", "Create coupon"))));
    box.appendChild(form);
    return box;
  }

  var PAYOUT_STATUS = {
    pending: ["অপেক্ষমাণ", "Pending", "warn"],
    approved: ["অনুমোদিত", "Approved", "warn"],
    paid: ["পরিশোধিত", "Paid", ""],
    rejected: ["প্রত্যাখ্যাত", "Rejected", "red"]
  };
  async function decidePayout(id, decision) {
    if (OPS.payoutBusy) return;
    var noteEl = $("ops-po-note-" + id);
    var note = noteEl ? String(noteEl.value || "").trim() : "";
    if (decision === "reject" && note.length < 2) { OPS.error = L("প্রত্যাখ্যানের কারণ লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a rejection reason (at least 2 characters)."); OPS.notice = ""; render(); return; }
    if (decision === "paid" && !window.confirm(L("৳ পরিশোধ পাঠানো হয়েছে? নিশ্চিত করলে পার্টনারের লেজার থেকে টাকা কাটা হবে।", "Has the money been sent? Confirming deducts it from the partner's ledger."))) return;
    OPS.payoutBusy = decision + ":" + id; OPS.error = ""; OPS.notice = "";
    render();
    var r = await opsApi("/v1/admin/ops/payouts/" + encodeURIComponent(id) + "/decision", { method: "POST", body: { decision: decision, note: note } });
    OPS.payoutBusy = "";
    if (r.ok) {
      var msg = decision === "approve"
        ? L("পেআউট অনুমোদিত — টাকা পাঠানোর পর “পরিশোধিত” চিহ্নিত করুন।", "Payout approved — mark it paid once the money is sent.")
        : decision === "paid"
          ? L("পেআউট পরিশোধিত — পার্টনারের লেজার থেকে টাকা কাটা হয়েছে।", "Payout marked paid — the amount was deducted from the partner ledger.")
          : L("পেআউট প্রত্যাখ্যাত — রিজার্ভ করা টাকা আবার পার্টনারের ব্যালেন্সে ফিরেছে।", "Payout rejected — the reserved amount is available to the partner again.");
      opsNotice("ok", msg);
      OPS.payouts = null; OPS.payoutsErr = ""; OPS.payoutsStats = null; OPS.overview = null;
      OPS.loading = "payouts";
      render();
      OPS.loading = "";
      loadOpsPayouts();
      return;
    }
    OPS.error = errText(r.error || "server_error");
    render();
  }
  function payoutRow(p) {
    var st = PAYOUT_STATUS[p.status] || [p.status, p.status];
    var row = h("div", { class: "ops-item" },
      h("div", { class: "ops-item-main" },
        h("div", { class: "ops-item-title" }, h("b", { text: (p.partnerName || p.partnerId || "—") + " " }), h("span", { class: "ops-id", text: "#" + p.id + " · " + (p.partnerType === "rider" ? L("রাইডার", "Rider") : L("দোকান", "Merchant")) + " · " + (p.partnerId || "") })),
        h("div", { class: "ops-item-sub", text: [
          L("অনুরোধ ", "Requested ") + taka(p.amount || 0),
          L("ফি ", "fee ") + taka(p.fee || 0),
          L("নেট ", "net ") + taka(p.netAmount || 0),
          [p.method, p.accountName, p.accountNumber, p.bankName].filter(Boolean).join(" · ") || L("অ্যাকাউন্ট নেই", "no account"),
          fmtDate(p.requestedAt || p.createdAt)
        ].filter(Boolean).join(" · ") }),
        p.paidAt ? h("div", { class: "ops-item-sub", text: L("পরিশোধ: ", "Paid: ") + fmtDate(p.paidAt) }) : null,
        p.adminNote ? h("div", { class: "ops-item-sub", text: L("অ্যাডমিন নোট: ", "Admin note: ") + p.adminNote }) : null
      ),
      h("span", { class: "pill" + (st[2] ? " pill-" + st[2] : ""), text: L(st[0], st[1]) })
    );
    var act = h("div", { class: "ops-item-actions" });
    if (p.status === "pending" || p.status === "approved") {
      act.appendChild(h("input", { class: "input", id: "ops-po-note-" + p.id, type: "text", maxlength: "200", placeholder: p.status === "pending" ? L("নোট (প্রত্যাখ্যানে আবশ্যক)", "Note (required to reject)") : L("নোট (যেমন লেনদেন আইডি)", "Note (e.g. transaction ID)") }));
      if (p.status === "pending") {
        act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.payoutBusy, onclick: function () { decidePayout(p.id, "approve"); } }, OPS.payoutBusy === "approve:" + p.id ? L("অনুমোদন হচ্ছে…", "Approving…") : L("অনুমোদন", "Approve")));
      } else {
        act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.payoutBusy, onclick: function () { decidePayout(p.id, "paid"); } }, OPS.payoutBusy === "paid:" + p.id ? L("সংরক্ষণ হচ্ছে…", "Saving…") : L("পরিশোধিত চিহ্নিত করুন", "Mark paid")));
      }
      act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.payoutBusy, onclick: function () { decidePayout(p.id, "reject"); } }, OPS.payoutBusy === "reject:" + p.id ? L("প্রত্যাখ্যান হচ্ছে…", "Rejecting…") : L("প্রত্যাখ্যান", "Reject")));
    }
    if (act.childNodes.length) row.appendChild(act);
    return row;
  }
  function opsPayoutsPanel() {
    var box = h("div", { class: "ops-panel" });
    var sel = h("select", { class: "input", "aria-label": "Payout status", onchange: function (e) { OPS.payoutStatus = e.target.value; OPS.payouts = null; OPS.payoutsErr = ""; OPS.payoutsStats = null; render(); } },
      h("option", { value: "pending", text: L("অপেক্ষমাণ", "Pending") }),
      h("option", { value: "approved", text: L("অনুমোদিত", "Approved") }),
      h("option", { value: "paid", text: L("পরিশোধিত", "Paid") }),
      h("option", { value: "rejected", text: L("প্রত্যাখ্যাত", "Rejected") }),
      h("option", { value: "", text: L("সব", "All") })
    );
    sel.value = OPS.payoutStatus;
    box.appendChild(h("div", { class: "ops-filters" }, h("label", { class: "field" }, h("span", { text: L("অবস্থা", "Status") }), sel),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.payouts = null; OPS.payoutsErr = ""; OPS.payoutsStats = null; render(); } }, L("রিফ্রেশ", "Refresh"))));
    var st = OPS.payoutsStats;
    if (st) {
      var g = h("div", { class: "grid-2" });
      g.appendChild(opsMiniStat(L("অপেক্ষমাণ অনুরোধ", "Pending requests"), String(st.pending || 0), taka(st.pendingAmount || 0)));
      g.appendChild(opsMiniStat(L("অনুমোদিত (পরিশোধ বাকি)", "Approved (to pay)"), String(st.approved || 0), L("পরিশোধিত ", "Paid ") + (st.paid || 0) + " · " + taka(st.paidAmount || 0)));
      g.appendChild(opsMiniStat(L("প্রত্যাখ্যাত", "Rejected"), String(st.rejected || 0), L("মোট অনুরোধ ", "Total requests ") + (st.total || 0)));
      box.appendChild(g);
    }
    addAlert(box, "error", OPS.payoutsErr ? errText(OPS.payoutsErr) : "");
    if (OPS.payouts === null) { if (!OPS.payoutsErr) box.appendChild(spinner(L("পেআউট অনুরোধ আনা হচ্ছে…", "Loading payouts…"))); return box; }
    if (!OPS.payouts.length) { box.appendChild(h("p", { class: "hint", text: L("এই ফিল্টারে কোনো পেআউট অনুরোধ নেই। দোকানদার ও রাইডাররা নিজেদের পোর্টাল থেকে অনুরোধ করলে এখানে আসবে।", "No payout requests in this filter. Requests from merchants and riders in their portals appear here.") })); return box; }
    box.appendChild(h("p", { class: "hint", text: L("অনুমোদনের পর আসল টাকা (বিকাশ/নগদ/ব্যাংক) পাঠিয়ে “পরিশোধিত” চিহ্নিত করুন — তখনই পার্টনারের লেজার থেকে পরিমাণ ও ফি কাটা হয়। “প্রত্যাখ্যান” করলে রিজার্ভ করা টাকা আবার পার্টনারের জন্য খুলে যায়।", "After approving, send the real money (bKash/Nagad/bank) and then mark it paid — only then are the amount and fee deducted from the partner ledger. Rejecting releases the reserved money back to the partner.") }));
    var list = h("div", { class: "ops-list" });
    OPS.payouts.forEach(function (p) { list.appendChild(payoutRow(p)); });
    box.appendChild(list);
    return box;
  }

  function renderOps() {
    var sec = h("section", { class: "card" });
    sec.appendChild(h("div", { class: "row-between" },
      h("div", null,
        h("div", { class: "eyebrow", text: L("সার্ভার-সাইড পার্টনার প্ল্যাটফর্ম", "Server-side partner platform") }),
        h("h2", { text: L("পার্টনার, পণ্য, অর্ডার, বুকিং, চার্জ ও টাকার হিসাব", "Partners, products, orders, bookings, fees & money") })
      ),
      h("button", { type: "button", class: "btn btn-sm", onclick: refreshOps }, L("রিফ্রেশ", "Refresh"))
    ));
    if (OPS.notice !== "" && typeof OPS.notice === "object") addAlert(sec, OPS.notice.kind, OPS.notice.text);
    else if (OPS.notice) addAlert(sec, "ok", OPS.notice);
    addAlert(sec, "error", OPS.error);
    if (OPS.tab === "overview") sec.appendChild(opsOverviewPanel());
    else if (OPS.tab === "partners") sec.appendChild(opsPartnersPanel());
    else if (OPS.tab === "products") sec.appendChild(opsProductsPanel());
    else if (OPS.tab === "reviews") sec.appendChild(opsReviewsPanel());
    else if (OPS.tab === "support") sec.appendChild(opsSupportPanel());
    else if (OPS.tab === "orders") sec.appendChild(opsOrdersPanel());
    else if (OPS.tab === "bookings") sec.appendChild(opsBookingsPanel());
    else if (OPS.tab === "coupons") sec.appendChild(opsCouponsPanel());
    else if (OPS.tab === "payouts") sec.appendChild(opsPayoutsPanel());
    else if (OPS.tab === "profileReqs") sec.appendChild(opsProfileReqsPanel());
    else sec.appendChild(opsFeesPanel());
    return sec;
  }

  function sectionTitle(tab) {
    var map = {
      overview: ["সারসংক্ষেপ", "Overview"],
      partners: ["আবেদন", "Applications"],
      products: ["পণ্য", "Products"],
      reviews: ["রিভিউ", "Reviews"],
      orders: ["অর্ডার", "Orders"],
      bookings: ["রাইড ও পার্সেল", "Rides & parcels"],
      coupons: ["কুপন", "Coupons"],
      payouts: ["পেআউট", "Payouts"],
      profileReqs: ["প্রোফাইল পরিবর্তন", "Profile changes"],
      support: ["সাপোর্ট", "Support"],
      fees: ["চার্জ", "Fees"],
      audit: ["অডিট লগ", "Audit log"],
      security: ["নিরাপত্তা ও অ্যাকাউন্ট", "Security & account"]
    };
    var m = map[tab] || map.overview;
    return L(m[0], m[1]);
  }

  function securityCard() {
    var head = h("section", { class: "card" });
    head.appendChild(h("div", { class: "row-between" },
      h("div", null,
        h("div", { class: "eyebrow", text: L("অ্যাডমিন কনসোল", "Admin console") }),
        h("h1", { text: L("স্বাগতম, অ্যাডমিন", "Welcome, admin") })
      ),
      h("span", { class: "pill", text: S.admin ? S.admin.role : "—" })
    ));
    addAlert(head, "error", S.error);
    var grid = h("div", { class: "grid-2" });
    function stat(k, v, s) { return h("div", { class: "stat" }, h("div", { class: "k", text: k }), v, s ? h("div", { class: "s", text: s }) : null); }
    grid.appendChild(stat(L("লগইন পদ্ধতি", "Login method"), h("div", { class: "v", text: S.session ? methodLabel(S.session.method) : "—" })));
    grid.appendChild(stat(L("সেশনের মেয়াদ", "Session expires"),
      h("div", { class: "v" }, h("span", { "data-countdown": "session" }, "—"), L(" বাকি", " left")),
      S.session ? fmtTime(S.session.expiresAt) : ""));
    var trustActive = !!(S.deviceToken && S.trustedUntil && S.trustedUntil > Date.now());
    grid.appendChild(stat(L("বিশ্বস্ত ডিভাইস", "Trusted device"),
      trustActive
        ? h("div", { class: "v" }, L("সক্রিয় · আরও ", "Active · "), h("span", { "data-countdown": "trust" }, "—"))
        : h("div", { class: "v", text: L("নেই", "Not trusted") }),
      trustActive
        ? L("৭২ ঘণ্টা পূর্ণ হলে স্বয়ংক্রিয়ভাবে লক হবে; এরপর আবার passkey/OTP লাগবে।", "Auto-locks when the 72 h window ends; passkey/OTP required again.")
        : L("এই সেশনের পর আবার passkey/OTP লাগবে (সর্বোচ্চ ১২ ঘণ্টা)।", "Next time passkey/OTP is required (session max 12 h).")));
    grid.appendChild(stat(L("নিরাপত্তা", "Security"),
      h("div", { class: "v", text: L("Passkey ✓ · TOTP ✓", "Passkey ✓ · TOTP ✓") }),
      L("Google Authenticator দ্বিতীয় অপশন; মোট ১০ বার ভুল হলে ১৫ মিনিট লকআউট।", "Google Authenticator is the second option; 10 failures lock out for 15 min.")));
    head.appendChild(grid);
    head.appendChild(h("div", { class: "row mt-3" },
      h("button", { type: "button", class: "btn btn-primary btn-sm", disabled: !!S.busy, onclick: refreshNow }, S.busy === "refresh" ? L("রিফ্রেশ হচ্ছে…", "Refreshing…") : L("সেশন ও লগ রিফ্রেশ", "Refresh session & log")),
      h("button", { type: "button", class: "btn btn-sm", disabled: !!S.busy, onclick: function () { lockNow(false); } }, L("লক করুন", "Lock")),
      h("button", { type: "button", class: "btn btn-danger btn-sm", disabled: !!S.busy, onclick: function () { lockNow(true); } }, L("ডিভাইস ভুলে লক করুন", "Lock & forget device"))
    ));
    return head;
  }

  function auditCard() {
    var audit = h("section", { class: "card" });
    audit.appendChild(h("div", { class: "row-between" },
      h("div", null,
        h("div", { class: "eyebrow", text: L("সার্ভার-সাইড রোল যাচাই", "Server-side role check") }),
        h("h2", { text: L("অডিট লগ (সর্বশেষ ৫০টি)", "Audit log (latest 50)") })
      ),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { loadAudit(); } }, L("রিফ্রেশ", "Refresh"))
    ));
    audit.appendChild(h("p", { class: "hint", text: L("এই তালিকা শুধু super_admin রোলের বৈধ সেশনে API থেকে আসে; অন্য রোল হলে সার্ভার 403 দেয়।", "This list only loads from the API for a valid super_admin session; other roles receive 403 from the server.") }));
    addAlert(audit, "error", S.auditError);
    if (S.audit === null && !S.auditError) audit.appendChild(spinner(L("অডিট লগ আনা হচ্ছে…", "Loading audit log…")));
    if (Array.isArray(S.audit)) {
      if (!S.audit.length) audit.appendChild(h("p", { class: "hint", text: L("এখনো কোনো এন্ট্রি নেই।", "No entries yet.") }));
      else {
        var list = h("div", { class: "audit-list" });
        S.audit.slice(0, 50).forEach(function (e) {
          var action = auditActionLabel(e.action);
          var detail = auditDetailText(e);
          list.appendChild(h("div", { class: "audit-row" },
            h("span", { class: "a-time", text: fmtTime(e.at) }),
            h("div", null,
              h("div", { class: "a-action", text: action }),
              detail ? h("div", { class: "a-detail", text: detail }) : null
            ),
            h("span", { class: "a-ip", text: e.ip ? String(e.ip) : "" })
          ));
        });
        audit.appendChild(list);
      }
    }
    return audit;
  }

  function notesCard() {
    var notes = h("section", { class: "card" });
    notes.appendChild(h("div", { class: "eyebrow", text: L("এখনকার অবস্থা", "Current status") }));
    notes.appendChild(h("h2", { text: L("কী সার্ভারে আছে, কী এখনো ডিভাইসে", "What is on the server and what is still on-device") }));
    notes.appendChild(h("p", { class: "lead", text: L("রাইডার/দোকানদার আবেদন (ছবি ও ডকুমেন্টসহ), পণ্যের ক্যাটালগ ও মডারেশন, কমিশন/চার্জ, পার্টনারদের আয়-পেআউট লেজার এবং গ্রাহকদের সাপোর্ট টিকেট এখন Cloudflare KV-তে সার্ভারে থাকে ও উপরের অপারেশন সেকশন থেকে নিয়ন্ত্রণ করা যায়। গ্রাহক অর্ডার (খাবার/গ্রোসারি/শপ), রাইড ও পার্সেলও সার্ভারে (KV) থাকে এবং অ্যাপ/রাইডার/ওয়েবসাইট সেগুলো প্রসেস করে; উপরের “অর্ডার” ও “রাইড ও পার্সেল” ট্যাব থেকে অবস্থা-ফিল্টারসহ তালিকা, বিস্তারিত (পণ্য, ঠিকানা, গ্রাহক, রাইডার, ভাড়া/মোট, ইতিহাস) ও সংশ্লিষ্ট সাপোর্ট টিকেট দেখা যায়। “কুপন” ট্যাবে বানানো কুপন অ্যাপ/ওয়েবসাইটের অফার পেজ ও চেকআউটে সঙ্গে সঙ্গে লাগে; “পেআউট” ট্যাব থেকে দোকান ও রাইডারদের অনুরোধ অনুমোদন, পরিশোধ বা প্রত্যাখ্যান করা যায়; অর্ডারের বিস্তারিত থেকে রাইডার নিয়োগ/বদল, গ্রাহককে বার্তা ও অর্ডার বাতিল করা যায়। অনলাইন পেমেন্ট ও ওয়ালেট চালু নেই — শুধু ক্যাশ।", "Rider/merchant applications (with photos and documents), the product catalogue and moderation, commission/fees, partner earnings-payout ledgers and customer support tickets live server-side in Cloudflare KV and are controlled from the operations section above. Customer orders (food/grocery/shop), rides and parcels are also server-side (KV) and processed by the apps, Rider app and website; the Orders and Rides & parcels tabs above show status-filtered lists, full details (items, addresses, customer, rider, totals/history) and related support tickets. Coupons created in the Coupons tab go live immediately on the apps/website offers pages and checkout; the Payouts tab lets you approve, mark paid or reject merchant and rider requests; an order's detail view lets you assign/reassign a rider, message the customer and cancel the order. Online payment and wallet are not enabled — cash only.") }));
    notes.appendChild(h("p", { class: "hint", text: L("সীমাবদ্ধতা: KV ফ্রি টিয়ারে দিনে প্রায় ১,০০০ লেখা যায় — পাইলটের জন্য যথেষ্ট, বেশি অর্ডার এলে ডাটাবেসে (D1) সরানো দরকার। সেলফি ফেস ম্যাচিং স্বয়ংক্রিয় নয় — ম্যানুয়াল রিভিউ।", "Limits: the KV free tier allows about 1,000 writes/day — fine for the pilot, but high order volume needs a real database (D1). Selfie face matching is not automatic — it is reviewed manually.") }));
    return notes;
  }

  function renderConsole() {
    var shell = h("div", { class: "app-shell" });

    /* ------------------------------ sidebar ----------------------------- */
    var side = h("aside", { class: "app-side" });
    side.appendChild(h("div", { class: "side-brand" },
      h("span", { class: "brand-mark", "aria-hidden": "true" }, "MF"),
      h("span", null, "Meera Foodi", h("small", { text: L("প্রাইভেট কনসোল", "Private console") }))
    ));
    var nav = h("nav", { class: "tabs ops-tabs app-nav", role: "tablist", "aria-label": L("সেকশন", "Sections") });
    [["overview", L("সারসংক্ষেপ", "Overview")], ["partners", L("আবেদন", "Applications")], ["products", L("পণ্য", "Products")], ["reviews", L("রিভিউ", "Reviews")], ["orders", L("অর্ডার", "Orders")], ["bookings", L("রাইড ও পার্সেল", "Rides & parcels")], ["coupons", L("কুপন", "Coupons")], ["payouts", L("পেআউট", "Payouts")], ["profileReqs", L("প্রোফাইল পরিবর্তন", "Profile changes")], ["support", L("সাপোর্ট", "Support")], ["fees", L("চার্জ", "Fees")], ["audit", L("অডিট লগ", "Audit log")], ["security", L("নিরাপত্তা ও অ্যাকাউন্ট", "Security & account")]].forEach(function (t) {
      nav.appendChild(h("button", { type: "button", class: "tab" + (OPS.tab === t[0] ? " on" : ""), role: "tab", "aria-selected": OPS.tab === t[0] ? "true" : "false", onclick: function () { setOpsTab(t[0]); } }, t[1]));
    });
    side.appendChild(nav);
    side.appendChild(h("div", { class: "side-foot" },
      h("div", { class: "side-role" }, L("রোল: ", "Role: "), h("b", { text: S.admin ? S.admin.role : "—" })),
      h("button", { type: "button", class: "btn btn-sm btn-block", disabled: !!S.busy, onclick: function () { lockNow(false); } }, L("লক করুন", "Lock"))
    ));
    shell.appendChild(side);

    /* --------------------------- main column --------------------------- */
    var main = h("div", { class: "app-main" });
    main.appendChild(h("header", { class: "appbar" },
      h("div", { class: "appbar-title" },
        h("div", { class: "eyebrow", text: L("মীরা ফুডি প্রাইভেট কনসোল", "Meera Foodi private console") }),
        h("h1", { text: sectionTitle(OPS.tab) })
      ),
      h("div", { class: "appbar-actions" },
        h("button", { type: "button", class: "lang-btn", onclick: toggleLang, "aria-label": "Language" }, S.lang === "en" ? "বাংলা" : "English"),
        h("span", { class: "pill", text: S.admin ? S.admin.role : "—" }),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () {
          if (OPS.tab === "audit") { S.audit = null; S.auditError = ""; render(); loadAudit(); }
          else if (OPS.tab === "security") refreshNow();
          else refreshOps();
        } }, L("রিফ্রেশ", "Refresh")),
        h("button", { type: "button", class: "btn btn-sm", disabled: !!S.busy, onclick: function () { lockNow(false); } }, L("লক", "Lock"))
      )
    ));

    var view = h("div", { class: "app-view" });
    addAlert(view, "error", S.error);
    if (OPS.tab === "security") {
      view.appendChild(securityCard());
    } else if (OPS.tab === "audit") {
      if (S.audit === null && !S.auditError && S.token) setTimeout(loadAudit, 0);
      view.appendChild(auditCard());
    } else {
      view.appendChild(renderOps());
      if (OPS.tab === "overview") view.appendChild(notesCard());
      setTimeout(ensureOps, 0);
    }
    main.appendChild(view);
    shell.appendChild(main);
    return shell;
  }
  function auditActionLabel(a) {
    var M = {
      "admin.enrolled": ["অ্যাডমিন সেটআপ সম্পন্ন", "Admin enrolled"],
      "admin.login": ["লগইন", "Login"],
      "admin.login.failed": ["ব্যর্থ লগইন", "Failed login"],
      "admin.logout": ["লগআউট", "Logout"],
      "ops.note": ["অপারেশন নোট", "Operations note"],
      "catalog.rebuilt": ["ক্যাটালগ ইনডেক্স রিবিল্ড", "Catalogue index rebuilt"],
      "support.replied": ["সাপোর্ট টিকেটের উত্তর", "Support ticket reply"],
      "review.approved": ["পণ্যের রিভিউ অনুমোদিত", "Product review approved"],
      "review.rejected": ["পণ্যের রিভিউ প্রত্যাখ্যাত", "Product review rejected"],
      "coupon.saved": ["কুপন সংরক্ষণ", "Coupon saved"],
      "coupon.deleted": ["কুপন মুছে ফেলা", "Coupon deleted"],
      "payout.approved": ["পেআউট অনুমোদিত", "Payout approved"],
      "payout.paid": ["পেআউট পরিশোধিত", "Payout marked paid"],
      "payout.rejected": ["পেআউট প্রত্যাখ্যাত", "Payout rejected"],
      "order.assigned": ["অর্ডারে রাইডার নিয়োগ", "Rider assigned to order"],
      "order.cancelled": ["অ্যাডমিন অর্ডার বাতিল", "Order cancelled by admin"],
      "order.message": ["গ্রাহককে অ্যাডমিন বার্তা", "Admin message to customer"]
    };
    var m = M[a];
    return m ? (S.lang === "en" ? m[1] : m[0]) : String(a || "");
  }
  function auditDetailText(e) {
    if (!e || e.detail === null || e.detail === undefined) return "";
    var d = e.detail;
    if (typeof d === "object") {
      var parts = [];
      if (d.method) parts.push(L("পদ্ধতি: ", "method: ") + methodLabel(String(d.method)) + (d.trustedDevice ? L(" · ডিভাইস বিশ্বস্ত", " · device trusted") : ""));
      if (d.passkey === true && d.totp === true) parts.push(L("passkey ও TOTP যোগ হয়েছে", "passkey and TOTP enrolled"));
      if (d.forgetDevice === true) parts.push(L("ডিভাইস মুছে ফেলা হয়েছে", "device forgotten"));
      if (typeof d.reason === "string") parts.push(L("কারণ: ", "reason: ") + d.reason);
      if (typeof d.partners === "number") parts.push(L("আবেদন ", "applications ") + d.partners + L(" · পণ্য ", " · products ") + (d.products || 0));
      if (typeof d.productId === "string" && d.productId) parts.push(L("পণ্য: ", "product: ") + d.productId);
      if (typeof d.code === "string" && d.code) parts.push(L("কুপন: ", "coupon: ") + d.code);
      if (typeof d.payoutId === "string" && d.payoutId) parts.push(L("পেআউট: ", "payout: ") + d.payoutId);
      if (typeof d.orderId === "string" && d.orderId) parts.push(L("অর্ডার: ", "order: ") + d.orderId);
      if (typeof d.riderId === "string" && d.riderId) parts.push(L("রাইডার: ", "rider: ") + d.riderId);
      if (typeof d.amount === "number") parts.push(L("টাকা: ", "amount: ") + taka(d.amount));
      if (typeof d.decision === "string" && d.decision) parts.push(L("সিদ্ধান্ত: ", "decision: ") + d.decision);
      if (typeof d.stars === "number") parts.push(L("স্টার: ", "stars: ") + d.stars);
      if (typeof d.note === "string" && d.note) parts.push(d.note);
      if (!parts.length) { try { parts.push(JSON.stringify(d).slice(0, 240)); } catch (err) { parts.push(String(d)); } }
      if (e.role) parts.push(L("রোল: ", "role: ") + e.role);
      return parts.join(" · ");
    }
    return String(d).slice(0, 240);
  }

  /* --------------------------------- start --------------------------------- */
  document.addEventListener("visibilitychange", function () { if (!document.hidden) checkExpiryOnWake(); });
  window.addEventListener("focus", checkExpiryOnWake);
  window.addEventListener("pageshow", checkExpiryOnWake);
  window.addEventListener("storage", function (ev) {
    // Another tab changed the trusted device/token: re-check expiry, do not auto-trust.
    if (ev.key === K.device || ev.key === K.deviceUntil) { if (S.view === "console") checkExpiryOnWake(); }
  });
  boot();
})();
