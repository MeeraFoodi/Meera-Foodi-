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
      passkey_failed: ["Passkey সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।", "Couldn't complete the passkey step. Please try again."]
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
    S.audit = null; S.auditError = "";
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
    S.audit = null; S.auditError = ""; S.busy = ""; S.enroll = null;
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

  function renderConsole() {
    var wrap = h("div", { class: "console-wrap" });

    // header card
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
    wrap.appendChild(head);

    // audit card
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
    wrap.appendChild(audit);

    // honest data note
    var notes = h("section", { class: "card" });
    notes.appendChild(h("div", { class: "eyebrow", text: L("এখনকার অবস্থা", "Current status") }));
    notes.appendChild(h("h2", { text: L("অর্ডার ও পার্টনার ডেটা এখনো সার্ভারে নেই", "Order & partner data is not server-side yet") }));
    notes.appendChild(h("p", { class: "lead", text: L("গ্রাহক অ্যাপ ও ওয়েবসাইটের অর্ডার, ওয়ালেট, মার্চেন্ট/রাইডার আবেদন এখনো প্রতিটি ডিভাইস/ব্রাউজারের লোকাল স্টোরেজে থাকে — কোনো কেন্দ্রীয় ডাটাবেস নেই। তাই এই কনসোল থেকে সেগুলো দেখা বা অনুমোদন করা যাচ্ছে না। ডাটাবেস ব্যাকএন্ড তৈরি হলে এই একই অ্যাডমিন সেশন ও রোল যাচাই ব্যবহার করে সেগুলো যুক্ত করা হবে।", "Customer app and website orders, wallets and merchant/rider applications still live in each device/browser's local storage — there is no central database yet, so they can't be viewed or approved from this console. Once the database backend exists they will plug into this same admin session and role checks.") }));
    wrap.appendChild(notes);

    return wrap;
  }
  function auditActionLabel(a) {
    var M = {
      "admin.enrolled": ["অ্যাডমিন সেটআপ সম্পন্ন", "Admin enrolled"],
      "admin.login": ["লগইন", "Login"],
      "admin.login.failed": ["ব্যর্থ লগইন", "Failed login"],
      "admin.logout": ["লগআউট", "Logout"],
      "ops.note": ["অপারেশন নোট", "Operations note"]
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
      if (typeof d.note === "string") parts.push(d.note);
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
