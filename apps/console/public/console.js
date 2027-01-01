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

  var K = { lang: "mfc.lang", mode: "mfc.mode", device: "mfc.device", deviceUntil: "mfc.deviceUntil", token: "mfc.token" };
  var SETUP_CODE = "";
  try {
    var setupQs = new URLSearchParams(location.search).get("setup");
    if (setupQs && setupQs.length >= 16 && setupQs.length <= 128) SETUP_CODE = setupQs;
  } catch (e) {}

  function readLS(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function writeLS(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function readSS(k) { try { return sessionStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function writeSS(k, v) { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (e) {} }

  var S = {
    lang: "en",
    mode: readLS(K.mode) === "desktop" ? "desktop" : "mobile",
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
    copied: false,
    copiedKey: "",
    setup: null // { code, state: "intro" | "creating" | "done", label }
  };

  function L(bn, en) { return en; }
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

  /* Inline stroke icons (no external assets; CSP-safe). */
  var SVG_NS = "http://www.w3.org/2000/svg";
  var ICON_PATHS = {
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    inbox: "M4 13l2.5-7h11L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 13h4l1.5 2.5h5L16 13h4",
    box: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
    star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
    receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h4",
    map: "M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    tag: "M20 12l-8 8-8-8V4h8zM8 8h.01",
    wallet: "M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1H5a2 2 0 0 1-2-2zM5 8h16v11H5a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM16 13h2",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
    support: "M4 13v-1a8 8 0 0 1 16 0v1M4 13h3v6H5a1 1 0 0 1-1-1zM20 13h-3v6h2a1 1 0 0 0 1-1zM12 21h4",
    percent: "M5 19L19 5M7 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 18a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
    list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
    shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
    refresh: "M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6",
    lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
    arrowLeft: "M15 18l-6-6 6-6",
    chevron: "M9 6l6 6-6 6",
    menu: "M4 7h16M4 12h16M4 17h16",
    monitor: "M3 5h18v12H3zM8 21h8M12 17v4",
    phone: "M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
    sliders: "M4 7h8M16 7h4M4 17h4M12 17h8M14 4v6M8 14v6",
    card: "M3 6h18v12H3zM3 10h18M7 15h4",
    users: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 11a3 3 0 1 0 0-6M17 20a6 6 0 0 0-3-5",
    truck: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    dots: "M5 12h.01M12 12h.01M19 12h.01",
    dot: "M12 12h.01"
  };
  function ico(name) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "ico");
    var path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", ICON_PATHS[name] || ICON_PATHS.dot);
    svg.appendChild(path);
    return svg;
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

  async function copyText(text, key) {
    try {
      await navigator.clipboard.writeText(String(text));
      S.copiedKey = key; render();
      setTimeout(function () { if (S.copiedKey === key) { S.copiedKey = ""; render(); } }, 1800);
    } catch (e) {
      S.error = L("কপি করা যায়নি — হাতে লিখে নিন।", "Couldn't copy — please write it down manually.");
      render();
    }
  }
  function copyButton(text, key, label) {
    return h("button", { type: "button", class: "btn btn-sm", onclick: function () { copyText(text, key); } },
      S.copiedKey === key ? L("কপি হয়েছে ✓", "Copied ✓") : (label || L("কপি করুন", "Copy")));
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
      setup_code_invalid: ["এই সেটআপ লিংকটি অকার্যকর, ব্যবহার করা হয়ে গেছে বা মেয়াদ শেষ। পুরোনো ডিভাইস থেকে নতুন লিংক তৈরি করুন।", "This setup link is invalid, already used or expired. Create a fresh one from your other device."],
      totp_reset_expired: ["নতুন Authenticator সিক্রেটের সময় শেষ। আবার শুরু করুন।", "The new Authenticator secret expired. Start the reset again."],
      totp_not_enrolled: ["Google Authenticator সেটআপ করা নেই।", "Google Authenticator is not set up yet."],
      passkey_limit: ["একাধিক অনুমতি নেই — পুরোনো একটি passkey মুছে ফেলুন বা সার্ভারের সীমা বাড়ান।", "The passkey limit is reached — remove an old passkey or raise the server limit."],
      passkey_not_found: ["সেই passkeyটি পাওয়া যায়নি — হয়তো আগেই মুছে ফেলা হয়েছে।", "That passkey was not found — it may already have been removed."],
      last_passkey: ["শেষ passkey মুছা যাবে না — অন্তত একটি থাকতে হবে।", "The last passkey cannot be removed — at least one must stay."],
      recovery_invalid: ["রিকভারি কোড সঠিক নয় বা ইতিমধ্যে ব্যবহার করা হয়েছে।", "That recovery code is not correct or was already used."],
      no_recovery_codes: ["কোনো রিকভারি কোড তৈরি করা নেই। নিরাপত্তা পাতা থেকে তৈরি করুন।", "No recovery codes exist. Create them from the Security page."],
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
      invalid_decision: ["সিদ্ধান্ত সঠিক নয়।", "That decision is not valid."],
      empty_settings: ["সংরক্ষণ করার মতো কোনো সেটিংস নেই।", "There are no settings to save."],
      online_payment_not_integrated: ["অনলাইন পেমেন্ট গেটওয়ে এখনো চেকআউটে যুক্ত হয়নি — এখন শুধু ক্যাশ অন ডেলিভারি চালু আছে।", "Online payment checkout is not integrated yet — cash on delivery is the only live method."],
      keys_required: ["ব্লক করার জন্য অন্তত একটি আইডেন্টিটি দরকার।", "At least one customer identity is required."],
      account_suspended: ["এই অ্যাকাউন্টটি স্থগিত বা মুছে ফেলা হয়েছে।", "This account is suspended or deleted."],
      account_deleted: ["এই অ্যাকাউন্টটি স্থায়ীভাবে মুছে ফেলা হয়েছে — নতুন আবেদন করা যাবে না।", "This account was permanently deleted — a new application is not allowed."],
      service_disabled: ["এই সার্ভিসটি অ্যাডমিন থেকে বন্ধ করা আছে।", "This service is turned off by the admin."],
      cod_disabled: ["ক্যাশ অন ডেলিভারি এই মুহূর্তে বন্ধ আছে।", "Cash on delivery is turned off right now."],
      maintenance: ["সাইট এখন রক্ষণাবেক্ষণে আছে।", "The platform is under maintenance."],
      applications_closed: ["নতুন আবেদন এই মুহূর্তে বন্ধ আছে।", "New applications are closed right now."],
      support_disabled: ["সাপোর্ট টিকেট এই মুহূর্তে বন্ধ আছে।", "Support tickets are turned off right now."],
      payouts_disabled: ["পেআউট অনুরোধ এই মুহূর্তে বন্ধ আছে।", "Payout requests are turned off right now."],
      online_payment_unavailable: ["অনলাইন পেমেন্ট এখনো চালু হয়নি।", "Online payment is not available yet."],
      below_min_order: ["সর্বনিম্ন অর্ডারের চেয়ে কম।", "Below the minimum order amount."]
    };
    var m = M[code] || M.server_error;
    return m[1];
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
    try { return new Date(ms).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }); }
    catch (e) { return new Date(ms).toLocaleString(); }
  }
  function methodLabel(m) {
    if (m === "passkey") return L("Passkey (Google / ডিভাইস স্ক্রিন লক)", "Passkey (Google / device screen lock)");
    if (m === "totp") return L("Google Authenticator OTP", "Google Authenticator OTP");
    if (m === "trusted_device") return L("বিশ্বস্ত ডিভাইস (স্বয়ংক্রিয় আনলক)", "Trusted device (automatic unlock)");
    if (m === "recovery") return L("রিকভারি কোড", "Recovery code");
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
    initFreshNavHistory();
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

  /* ------------------------- setup link / recovery -------------------------- */
  function clearSetupQuery() {
    try { history.replaceState({}, "", location.pathname); } catch (e) {}
    SETUP_CODE = "";
  }
  async function setupPasskeyCreate() {
    if (S.busy || !S.setup) return;
    if (!window.PublicKeyCredential || !navigator.credentials) { S.error = errText("webauthn_unsupported"); render(); return; }
    S.busy = "setup"; S.error = ""; S.setup.state = "creating"; render();
    try {
      var optRes = await apiOrThrow("/v1/admin/setup/passkey/options", { method: "POST", body: { code: S.setup.code } });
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
      var verify = await apiOrThrow("/v1/admin/setup/passkey/verify", {
        method: "POST",
        body: {
          code: S.setup.code,
          challengeId: optRes.challengeId,
          label: "New phone (setup link)",
          credential: { id: cred.id, clientDataJSON: bufToB64u(resp.clientDataJSON), attestationObject: bufToB64u(resp.attestationObject), transports: transports }
        }
      });
      S.busy = "";
      S.setup.state = "done";
      S.setup.label = verify.passkey && verify.passkey.label ? verify.passkey.label : "Passkey";
      clearSetupQuery();
      render();
    } catch (e) {
      S.busy = "";
      S.error = errText(e && e.code ? e.code : "server_error");
      if (e && (e.code === "setup_code_invalid")) { S.setup = null; clearSetupQuery(); S.view = "login"; }
      else if (S.setup) S.setup.state = "intro";
      render();
    }
  }
  function goLoginFromSetup() {
    S.setup = null;
    clearSetupQuery();
    S.loginTab = "passkey"; S.error = ""; S.notice = "";
    S.view = "login";
    render();
  }
  async function recoveryLogin() {
    if (S.busy) return;
    var el = $("recovery-code");
    var code = String(el ? el.value : "").trim();
    if (code.length < 8) { S.error = L("রিকভারি কোডটি লিখুন (কমপক্ষে ৮ অক্ষর)।", "Enter the recovery code (at least 8 characters)."); render(); return; }
    S.busy = "login"; S.error = ""; S.notice = ""; render();
    var r = await api("/v1/admin/login/recovery", { method: "POST", body: { code: code, trustDevice: !!S.trustDevice } });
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

    // One-time setup link: add a passkey on a new phone without logging in there.
    if (SETUP_CODE) {
      var setupCode = SETUP_CODE;
      if (S.token) { S.token = ""; writeSS(K.token, ""); }
      S.setup = { code: setupCode, state: "intro", label: "" };
      S.view = "setup"; render(); return;
    }

    // Already have a session in this tab?
    if (S.token) {
      var sr = await api("/v1/admin/session", { token: S.token });
      if (sr.ok) {
        adoptSession(sr);
        resetOps();
        S.view = "console"; S.error = ""; restoreNavHistory(); render(); startTimers(); loadAudit(); return;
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
        h("span", { class: "brand-logo-wrap" }, h("img", { class: "brand-logo", src: "brand/icon.png", alt: "" })),
        h("span", { class: "brand-copy" }, "Meera Foodi", h("small", { text: "Admin Console" }))
      ),
      h("span", { class: "top-note", text: "Private access" })
    );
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
    app.className = S.view === "console" && S.mode === "mobile" ? "app-mobile-console" : "";
    document.documentElement.setAttribute("lang", S.lang);
    document.documentElement.setAttribute("data-mode", S.mode);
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
    else if (S.view === "setup") main = renderSetupLink();
    else if (S.view === "login") main = renderLogin();
    else main = renderConsole();
    app.appendChild(main);
    updateCountdowns();
  }

  function renderLogin() {
    var card = h("div", { class: "card auth-card" });
    card.appendChild(h("div", { class: "eyebrow", text: L("অ্যাডমিন প্রবেশ", "Admin access") }));
    card.appendChild(h("h1", { text: L("দুই ধাপে যাচাই করে লগইন", "Two-factor login") }));
    card.appendChild(h("p", { class: "lead", text: L("প্রতিবার লগইনে passkey (Google Password Manager / ডিভাইস স্ক্রিন লক), Google Authenticator-এর ৬ সংখ্যার কোড বা একটি রিকভারি কোড লাগবে। নতুন ফোনে লগইন করার জন্য নিরাপত্তা পাতা থেকে একটি নতুন passkey যোগ করুন বা একটি ওয়ান-টাইম সেটআপ লিংক তৈরি করুন।", "Every login needs your passkey (Google Password Manager / device screen lock), a 6-digit Google Authenticator code, or a recovery code. To log in on a new phone, add a new passkey from the Security page or create a one-time setup link.") }));

    addAlert(card, "info", S.notice);
    addAlert(card, "error", S.error);

    // Trusted device unlock banner (after "Lock now" or when a trusted token still lives in this browser)
    if (S.deviceToken && S.deviceUntil > Date.now()) {
      card.appendChild(h("div", { class: "alert alert-ok" },
        h("div", null,
          h("div", null, L("এই ডিভাইসটি বিশ্বস্ত — আরও ", "This device is trusted for another "), h("b", { "data-countdown": "trust" }, ""), L(" পর্যন্ত passkey ছাড়াই আনলক করা যাবে।", " without a passkey prompt.")),
          h("button", { type: "button", class: "btn btn-green btn-sm mt-2", disabled: !!S.busy, onclick: unlockTrusted }, S.busy === "trusted" ? L("আনলক হচ্ছে…", "Unlocking…") : L("বিশ্বস্ত ডিভাইস দিয়ে আনলক করুন", "Unlock with trusted device"))
        )
      ));
    }

    var tabs = h("div", { class: "tabs", role: "tablist" },
      h("button", { type: "button", class: "tab" + (S.loginTab === "passkey" ? " on" : ""), role: "tab", "aria-selected": S.loginTab === "passkey" ? "true" : "false", onclick: function () { S.loginTab = "passkey"; S.error = ""; render(); } }, L("Passkey (Google)", "Passkey (Google)")),
      h("button", { type: "button", class: "tab" + (S.loginTab === "totp" ? " on" : ""), role: "tab", "aria-selected": S.loginTab === "totp" ? "true" : "false", onclick: function () { S.loginTab = "totp"; S.error = ""; render(); } }, L("Authenticator OTP", "Authenticator OTP")),
      h("button", { type: "button", class: "tab" + (S.loginTab === "recovery" ? " on" : ""), role: "tab", "aria-selected": S.loginTab === "recovery" ? "true" : "false", onclick: function () { S.loginTab = "recovery"; S.error = ""; render(); } }, L("Recovery code", "Recovery code"))
    );
    card.appendChild(tabs);

    var panel = h("div", { class: "tab-panel" });
    if (S.loginTab === "passkey") {
      if (S.platformOk === false) panel.appendChild(alertBox("warn", L("এই ব্রাউজার/ডিভাইসে প্ল্যাটফর্ম passkey পাওয়া যাচ্ছে না। ফোন বা কম্পিউটারের স্ক্রিন লকসহ Chrome ব্যবহার করুন, অথবা পাশের ট্যাব থেকে Google Authenticator OTP দিন।", "No platform passkey is available in this browser/device. Use Chrome with your phone or computer screen lock, or use the Google Authenticator OTP tab.")));
      panel.appendChild(h("p", { class: "small muted", text: L("ফোনের স্ক্রিন লক, ফিঙ্গারপ্রিন্ট বা Google Password Manager দিয়ে passkey যাচাই হবে।", "Verify with your phone's screen lock, fingerprint or Google Password Manager.") }));
      panel.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!S.busy, onclick: passkeyLogin }, S.busy === "login" ? L("যাচাই হচ্ছে…", "Verifying…") : L("Passkey দিয়ে লগইন করুন", "Log in with passkey")));
      panel.appendChild(h("p", { class: "hint", text: L("নতুন ফোনে passkey না থাকলে পাশের ট্যাব থেকে OTP বা রিকভারি কোড দিন, অথবা পুরোনো ডিভাইস থেকে একটি ওয়ান-টাইম সেটআপ লিংক তৈরি করে নতুন ফোনে passkey সেটআপ করুন।", "If a new phone has no passkey, use the Authenticator OTP or Recovery code tab, or create a one-time setup link from the other device and set up a passkey on the new phone.")}));
    } else if (S.loginTab === "recovery") {
      panel.appendChild(h("div", { class: "field" },
        h("span", { text: L("রিকভারি কোড", "Recovery code") }),
        h("input", { id: "recovery-code", class: "input code", type: "text", inputmode: "text", autocomplete: "one-time-code", maxlength: "16", placeholder: "XXXXX-XXXXX", "aria-label": "Recovery code" })
      ));
      panel.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!S.busy, onclick: recoveryLogin }, S.busy === "login" ? L("যাচাই হচ্ছে…", "Verifying…") : L("রিকভারি কোড দিয়ে লগইন করুন", "Log in with recovery code")));
      panel.appendChild(h("p", { class: "hint", text: L("প্রতিটি রিকভারি কোড একবারই কাজ করে। নিরাপত্তা পাতা থেকে নতুন কোড তৈরি করলে পুরনোগুলো কাজ করা বন্ধ হয়ে যায়।", "Each recovery code works once. Creating new codes on the Security page invalidates the old ones.")}));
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

  function qrSvg(uri, size) {
    if (!uri || typeof window.qrcode !== "function") return null;
    try {
      var qr = window.qrcode(0, "M");
      qr.addData(String(uri));
      qr.make();
      var n = qr.getModuleCount();
      var d = "";
      for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
          if (qr.isDark(r, c)) d += "M" + c + " " + r + "h1v1h-1z";
        }
      }
      var svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 " + n + " " + n);
      svg.setAttribute("class", "qr-svg");
      svg.setAttribute("aria-hidden", "true");
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "currentColor");
      svg.appendChild(path);
      if (size) { svg.setAttribute("width", String(size)); svg.setAttribute("height", String(size)); }
      return svg;
    } catch (e) { return null; }
  }

  function renderSetupLink() {
    var card = h("div", { class: "card auth-card" });
    card.appendChild(h("div", { class: "eyebrow", text: L("একটিমাত্র সেটআপ লিংক", "One-time setup link") }));
    if (!S.setup || S.setup.state === "intro") {
      card.appendChild(h("h1", { text: L("এই ফোনে passkey তৈরি করুন", "Create a passkey on this phone") }));
      card.appendChild(h("p", { class: "lead", text: L("এই ওয়ান-টাইম লিংকটি সাইন-ইন করা আপনার অন্য ডিভাইস থেকে তৈরি হয়েছে। এখানে একটি নতুন passkey তৈরি করলে এই ফোন থেকে সরাসরি লগইন করা যাবে — অন্য ফোনের OTP লাগবে না।", "This one-time link was created from your other signed-in device. Create a new passkey here and this phone can log in directly — no OTP needed on the other phone.")}));
      addAlert(card, "error", S.error);
      card.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!S.busy, onclick: setupPasskeyCreate }, S.busy === "setup" ? L("তৈরি হচ্ছে…", "Creating…") : L("এই ডিভাইসে passkey তৈরি করুন", "Create passkey on this device")));
      card.appendChild(h("button", { type: "button", class: "btn btn-block mt-2", disabled: !!S.busy, onclick: goLoginFromSetup }, L("লগইন পাতায় যান", "Go to login")));
      card.appendChild(h("p", { class: "hint", text: L("লিংকটি একবারই কাজ করে এবং মাত্র ১৫ মিনিট থাকে। পুরনো ডিভাইস থেকে নতুন লিংক তৈরি করলেই আবার ব্যবহার করা যাবে।", "The link works only once and lasts just 15 minutes. You can always create a fresh link from the other device.")}));
      return h("div", { class: "center-wrap" }, card);
    }
    if (S.setup.state === "creating") {
      card.appendChild(h("h1", { text: L("এই ডিভাইসে passkey তৈরি হচ্ছে…", "Creating a passkey on this device…") }));
      card.appendChild(spinner(L("ডিভাইস স্ক্রিন লক দিয়ে যাচাই করুন…", "Verify with your device screen lock…")));
      return h("div", { class: "center-wrap" }, card);
    }
    card.appendChild(h("h1", { text: L("Passkey তৈরি সম্পন্ন", "Passkey created") }));
    card.appendChild(alertBox("ok", L("নতুন ডিভাইসে passkey যোগ হয়েছে: ", "New passkey added to this device: ") + (S.setup.label || "Passkey")));
    card.appendChild(h("p", { class: "lead", text: L("এখন এই ফোন থেকে লগইন করার সময় “Passkey (Google)” ট্যাব থেকে যাচাই করুন। পুরনো ফোন/কম্পিউটার ও অন্য passkey যাচাই মেথড অক্ষত আছে।", "Now verify from the “Passkey (Google)” tab when logging in on this phone. Your other device, passkeys and login methods stay unchanged.")}));
      card.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: !!S.busy, onclick: goLoginFromSetup }, L("লগইন পাতায় যান", "Go to login")));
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
    profileReqs: null, profileReqsErr: "", profileReqStatus: "pending", profileReqBusy: "",
    sec: null, secErr: "", secLoading: false, secNotice: "",
    secTotp: null, secReset: null, secCodes: null, secSetupLink: null,
    settings: null, settingsErr: "", settingsBusy: "",
    customers: null, customersErr: "", customersLimited: false, customerQuery: "",
    customerDetail: null, customerDetailErr: "", customerDetailKey: "", customerBusy: "",
    people: null, peopleErr: "", peopleCounts: null, peopleStatusCounts: null, peopleLimited: false, peopleType: "all", peopleStatus: "all", peopleQuery: "",
    peopleTotal: 0, peopleBulkReason: "", peopleBulkConfirm: "", peopleBulkBusy: "", peopleBulkResult: null,
    personType: "", personKey: "", person: null, personErr: "", personTab: "overview", personBusy: "",
    gsearchQ: "", gsearch: null, gsearchErr: "", gsearchBusy: false, exportBusy: "",
    payLog: null, payLogErr: "", payLogSummary: null, payLogPayments: null,
    dash: null, dashErr: "", overviewModule: ""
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
    OPS.sec = null; OPS.secErr = ""; OPS.secLoading = false; OPS.secNotice = "";
    OPS.secTotp = null; OPS.secReset = null; OPS.secCodes = null; OPS.secSetupLink = null;
    OPS.settings = null; OPS.settingsErr = ""; OPS.settingsBusy = "";
    OPS.customers = null; OPS.customersErr = ""; OPS.customersLimited = false; OPS.customerQuery = "";
    OPS.customerDetail = null; OPS.customerDetailErr = ""; OPS.customerDetailKey = ""; OPS.customerBusy = "";
    OPS.people = null; OPS.peopleErr = ""; OPS.peopleCounts = null; OPS.peopleStatusCounts = null; OPS.peopleLimited = false; OPS.peopleType = "all"; OPS.peopleStatus = "all"; OPS.peopleQuery = "";
    OPS.peopleTotal = 0; OPS.peopleBulkReason = ""; OPS.peopleBulkConfirm = ""; OPS.peopleBulkBusy = ""; OPS.peopleBulkResult = null;
    OPS.personType = ""; OPS.personKey = ""; OPS.person = null; OPS.personErr = ""; OPS.personTab = "overview"; OPS.personBusy = "";
    OPS.gsearchQ = ""; OPS.gsearch = null; OPS.gsearchErr = ""; OPS.gsearchBusy = false; OPS.exportBusy = "";
    OPS.payLog = null; OPS.payLogErr = ""; OPS.payLogSummary = null; OPS.payLogPayments = null;
    OPS.dash = null; OPS.dashErr = ""; OPS.overviewModule = "";
  }

  /* --------------------------- in-app browser history ---------------------- */
  /* The console is a single page: every module, tab and detail view is a screen.
   * Keep browser/phone Back inside the console (detail -> list -> module -> tab)
   * instead of leaving the site, by mirroring the visible screen in history.state. */
  var NAV_TABS = ["overview", "people", "customers", "partners", "products", "reviews", "support", "orders", "bookings", "delivery", "coupons", "payouts", "profileReqs", "control", "payments", "fees", "audit", "security", "more"];
  var navEpoch = "";
  function newNavEpoch() { return String(Date.now()) + ":" + Math.random().toString(36).slice(2, 8); }
  function navSnapshot() {
    return {
      tab: OPS.tab || "overview",
      overviewModule: OPS.overviewModule || "",
      detailId: OPS.detailId || "",
      orderDetailId: OPS.orderDetailId || "",
      bookingDetailId: OPS.bookingDetailId || "",
      customerDetailKey: OPS.customerDetailKey || "",
      personType: OPS.personType || "",
      personKey: OPS.personKey || "",
      ticketQuery: OPS.ticketQuery || ""
    };
  }
  function sanitizeNav(nav) {
    nav = nav || {};
    var out = {
      tab: NAV_TABS.indexOf(nav.tab) >= 0 ? nav.tab : "overview",
      overviewModule: String(nav.overviewModule || "").slice(0, 40),
      detailId: String(nav.detailId || "").slice(0, 200),
      orderDetailId: String(nav.orderDetailId || "").slice(0, 200),
      bookingDetailId: String(nav.bookingDetailId || "").slice(0, 200),
      customerDetailKey: String(nav.customerDetailKey || "").slice(0, 200),
      personType: String(nav.personType || ""),
      personKey: String(nav.personKey || "").slice(0, 200),
      ticketQuery: String(nav.ticketQuery || "").slice(0, 80)
    };
    if (out.tab !== "overview" || (out.overviewModule && !overviewModuleMeta(out.overviewModule))) out.overviewModule = "";
    if (["customer", "rider", "merchant"].indexOf(out.personType) < 0) out.personType = out.personKey ? "customer" : "";
    if (!out.personKey) out.personType = "";
    return out;
  }
  function navSame(a, b) {
    a = sanitizeNav(a); b = sanitizeNav(b);
    return a.tab === b.tab && a.overviewModule === b.overviewModule && a.detailId === b.detailId &&
      a.orderDetailId === b.orderDetailId && a.bookingDetailId === b.bookingDetailId &&
      a.customerDetailKey === b.customerDetailKey && a.personType === b.personType &&
      a.personKey === b.personKey && a.ticketQuery === b.ticketQuery;
  }
  function navWith(overrides) {
    var snap = navSnapshot();
    if (overrides) Object.keys(overrides).forEach(function (k) { snap[k] = overrides[k]; });
    return sanitizeNav(snap);
  }
  function overviewRootNav() {
    return { tab: "overview", overviewModule: "", detailId: "", orderDetailId: "", bookingDetailId: "", customerDetailKey: "", personType: "", personKey: "", ticketQuery: "" };
  }
  function navStateFor(snap, from) { return { __mfcNav: 1, epoch: navEpoch, nav: sanitizeNav(snap), from: from ? sanitizeNav(from) : null }; }
  function currentHistoryNav() {
    var st = null;
    try { st = history.state; } catch (e) { return null; }
    if (!st || !st.__mfcNav || st.epoch !== navEpoch || !st.nav) return null;
    return st;
  }
  function pushNav() {
    if (S.view !== "console" || !navEpoch) return;
    var snap = navSnapshot();
    var cur = currentHistoryNav();
    if (cur && navSame(cur.nav, snap)) return;
    try { history.pushState(navStateFor(snap, cur ? cur.nav : null), ""); } catch (e) {}
  }
  function replaceNav() {
    if (S.view !== "console" || !navEpoch) return;
    var cur = currentHistoryNav();
    try { history.replaceState(navStateFor(navSnapshot(), cur ? cur.from : null), ""); } catch (e) {}
  }
  function applyNavState(nav, skipRender) {
    var cur = navSnapshot();
    var next = sanitizeNav(nav);
    OPS.notice = ""; OPS.error = "";
    if (cur.detailId !== next.detailId) { OPS.detail = null; OPS.detailErr = ""; }
    if (cur.orderDetailId !== next.orderDetailId) { OPS.orderActionErr = ""; OPS.orderActionBusy = ""; }
    if (cur.customerDetailKey !== next.customerDetailKey) { OPS.customerDetail = null; OPS.customerDetailErr = ""; OPS.accountNotice = ""; }
    if (cur.personKey !== next.personKey || cur.personType !== next.personType) {
      OPS.person = null; OPS.personErr = ""; OPS.personTab = "overview"; OPS.personBusy = "";
    }
    OPS.tab = next.tab;
    OPS.overviewModule = next.overviewModule;
    OPS.detailId = next.detailId;
    OPS.orderDetailId = next.orderDetailId;
    OPS.bookingDetailId = next.bookingDetailId;
    OPS.customerDetailKey = next.customerDetailKey;
    OPS.personType = next.personType;
    OPS.personKey = next.personKey;
    OPS.ticketQuery = next.ticketQuery;
    if (!skipRender) render();
  }
  function navBack(target) {
    if (S.view !== "console" || !navEpoch) return;
    var snap = sanitizeNav(target);
    var cur = currentHistoryNav();
    if (cur && cur.from && navSame(cur.from, snap)) {
      try { history.back(); return; } catch (e) {}
    }
    applyNavState(snap, true);
    replaceNav();
    render();
  }
  function restoreNavHistory() {
    var st = null;
    try { st = history.state; } catch (e) {}
    if (st && st.__mfcNav && st.nav) {
      navEpoch = st.epoch || newNavEpoch();
      applyNavState(st.nav, true);
    } else {
      navEpoch = newNavEpoch();
    }
    replaceNav();
  }
  function initFreshNavHistory() {
    navEpoch = newNavEpoch();
    replaceNav();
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
  async function loadOpsDashboard() {
    if (OPS.loading) return;
    OPS.loading = "dashboard"; OPS.dashErr = "";
    var r = await opsApi("/v1/admin/ops/dashboard");
    OPS.loading = "";
    if (r.ok) { OPS.dash = r; OPS.dashErr = ""; } else { OPS.dash = null; OPS.dashErr = r.error || "server_error"; }
    render();
  }
  function opsDashboardSection() {
    var box = h("div", { class: "dash-block" });
    if (OPS.dashErr) { addAlert(box, "error", "Dashboard summary: " + errText(OPS.dashErr)); return box; }
    if (!OPS.dash) { if (OPS.loading === "dashboard") box.appendChild(spinner("Loading live dashboard…")); return box; }
    var d = OPS.dash;
    var people = d.people || {}, partners = d.partners || {}, products = d.products || {}, orders = d.orders || {}, bookings = d.bookings || {}, pay = d.payments || {}, sup = d.support || {}, rev = d.reviews || {};
    box.appendChild(h("div", { class: "quick-head" },
      h("h3", { text: "Live operations dashboard" }),
      h("span", { class: "hint-inline", text: "Updated " + fmtDate(d.time) })
    ));
    var grid = h("div", { class: "grid-2 stat-grid dash-grid" });
    function dstat(k, v, sCopy, tone, icon) {
      return h("div", { class: "stat has-ico stat-" + tone },
        h("span", { class: "stat-ico", "aria-hidden": "true" }, icon),
        h("div", { class: "stat-body" }, h("div", { class: "k", text: k }), h("div", { class: "v", text: v }), sCopy ? h("div", { class: "s", text: sCopy }) : null));
    }
    grid.appendChild(dstat("People", String(people.total || 0), "Customers " + (people.customers || 0) + " · Riders " + (people.riders || 0) + " · Merchants " + (people.merchants || 0), "brand", "👥"));
    grid.appendChild(dstat("Suspended / deleted", String(people.suspended || 0) + " / " + String(people.deleted || 0), "Restorable partner snapshots: " + (d.deletedPartners || 0), "amber", "🚫"));
    grid.appendChild(dstat("Open orders / bookings", String(orders.open || 0) + " / " + String(bookings.open || 0), "Today: " + (orders.today || 0) + " orders · " + (bookings.today || 0) + " bookings", "ride", "🛵"));
    grid.appendChild(dstat("Delivered today", String(orders.deliveredToday || 0), "Value " + taka(orders.deliveredTotalToday || 0) + " · cancelled today " + (orders.cancelledToday || 0), "grocery", "✅"));
    grid.appendChild(dstat("Cash collected today", taka(pay.cashTotalToday || 0), "All time cash " + taka(pay.cashTotal || 0) + " · online " + taka(pay.onlineTotal || 0), "food", "💵"));
    grid.appendChild(dstat("Payouts pending", String(pay.payoutsPending || 0), taka(pay.payoutsPendingAmount || 0) + " pending · paid " + taka(pay.payoutsPaidAmount || 0), "custom", "🏦"));
    grid.appendChild(dstat("Commissions / rider earnings", taka(pay.commissions || 0) + " / " + taka(pay.riderEarnings || 0), "Cash only · online gateway " + (pay.gatewayConnected ? "connected" : "not connected"), "parcel", "📊"));
    grid.appendChild(dstat("Support & reviews", (sup.open || 0) + " open · " + (rev.pending || 0) + " reviews pending", "Tickets " + (sup.total || 0) + " · reviews " + (rev.total || 0), "sky", "🎧"));
    grid.appendChild(dstat("Pending review", String(partners.pending_review || 0), "Needs info " + (partners.needs_info || 0) + " · overdue " + (partners.overdue || 0) + " · suspended " + (partners.suspended || 0), "rider", "📋"));
    grid.appendChild(dstat("Products", String(products.total || 0), "Pending " + (products.pending || 0) + " · approved " + (products.approved || 0) + " · rejected " + (products.rejected || 0), "grocery", "📦"));
    box.appendChild(grid);
    if (d.listLimited) addAlert(box, "warn", "Some older or newer records may be missing from dashboard counts because the daily server list quota is limited.");
    var exportsRow = h("div", { class: "row mt-2 dash-exports" },
      h("span", { class: "hint-inline", text: "CSV export:" }),
      exportButton("People CSV", "people", { peopleType: OPS.peopleType && OPS.peopleType !== "all" ? OPS.peopleType : "", q: OPS.peopleQuery || "", status: OPS.peopleStatus && OPS.peopleStatus !== "all" ? OPS.peopleStatus : "" }),
      exportButton("Orders CSV", "orders", {}),
      exportButton("Bookings CSV", "bookings", {}),
      exportButton("Payments CSV", "payments", {}),
      exportButton("Products CSV", "products", {})
    );
    box.appendChild(exportsRow);
    var recent = d.recent || [];
    if (recent.length) {
      var rb = h("div", { class: "ops-sub" }, h("h4", { text: "Recent admin activity" }));
      var rl = h("div", { class: "ops-hist" });
      recent.forEach(function (ev) {
        rl.appendChild(h("div", { class: "ops-hist-row" }, h("b", { text: fmtDate(ev.at) }), h("span", { text: " · " + auditActionLabel(ev.action) + (ev.adminId ? " · " + ev.adminId : "") + (ev.detail ? " — " + auditDetailText(ev) : "") })));
      });
      rb.appendChild(rl);
      box.appendChild(rb);
    }
    return box;
  }
  function opsPayLogSection() {
    var box = h("div", { class: "ops-sub" }, h("h4", { text: "Payment log" }));
    box.appendChild(h("p", { class: "hint", text: "Every delivered cash order, completed ride/parcel booking and merchant/rider payout in one log. Online payment is not connected yet, so online totals stay zero." }));
    if (OPS.payLogErr) { addAlert(box, "error", "Payment log: " + errText(OPS.payLogErr)); return box; }
    if (!OPS.payLog) { if (OPS.loading === "paylog") box.appendChild(spinner("Loading payment log…")); return box; }
    var s = OPS.payLogSummary || {};
    var pay = OPS.payLogPayments || {};
    var grid = h("div", { class: "grid-2" });
    grid.appendChild(opsMiniStat("Cash total", taka(s.cashTotal || 0), (s.cashOrders || 0) + " delivered orders · " + (s.cashBookings || 0) + " completed bookings"));
    grid.appendChild(opsMiniStat("Online total", taka(s.onlineTotal || 0), (s.onlineCount || 0) + " online entries · gateway " + (pay.gatewayConnected ? "connected" : "not connected")));
    grid.appendChild(opsMiniStat("Payouts pending", taka(s.payoutsPendingAmount || 0), (s.payoutsPending || 0) + " request(s) waiting"));
    grid.appendChild(opsMiniStat("Payouts paid", taka(s.payoutsPaidAmount || 0), (s.payoutsPaid || 0) + " request(s) settled"));
    box.appendChild(grid);
    box.appendChild(h("div", { class: "row mt-2" }, exportButton("Export payment log CSV", "payments", {})));
    var rows = OPS.payLog || [];
    if (!rows.length) { box.appendChild(h("p", { class: "hint", text: "No delivered orders, completed bookings or payouts recorded yet." })); return box; }
    box.appendChild(h("p", { class: "hint", text: rows.length + " entr" + (rows.length === 1 ? "y" : "ies") + " shown (newest first, up to 200)." }));
    var list = h("div", { class: "ops-list" });
    rows.forEach(function (r) {
      var method = r.method === "online" ? "Online" : r.type === "payout" ? (r.method || "payout") : "Cash";
      var title = r.type === "order" ? ("Order #" + r.ref) : r.type === "booking" ? ((r.kind === "ride" ? "Ride" : "Parcel") + " #" + r.ref) : ("Payout #" + r.ref);
      list.appendChild(h("div", { class: "ops-item" },
        h("div", { class: "ops-item-main" },
          h("div", { class: "ops-item-title" }, h("b", { text: title }), " ", peopleBadgePill(method), " ", peopleBadgePill(r.status || "")),
          h("div", { class: "ops-item-sub", text: [r.customer, r.phone, r.storeName, r.partnerId, r.riderId ? "rider " + r.riderId : "", r.note].filter(Boolean).join(" · ") }),
          h("div", { class: "ops-item-sub", text: [fmtDate(r.at), r.commission ? "commission " + taka(r.commission) : "", r.riderEarning ? "rider " + taka(r.riderEarning) : ""].filter(Boolean).join(" · ") })
        ),
        h("span", { class: "ops-amount " + (r.amount < 0 ? "neg" : "pos"), text: (r.amount > 0 ? "+" : "") + taka(r.amount) })
      ));
    });
    box.appendChild(list);
    return box;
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
  async function loadOpsSecurity() {
    if (OPS.secLoading || S.view !== "console") return;
    OPS.secLoading = true; OPS.secErr = ""; render();
    var r = await opsApi("/v1/admin/security/overview");
    OPS.secLoading = false;
    if (r.ok) { OPS.sec = r; OPS.secErr = ""; if (r.admin) S.admin = r.admin; }
    else OPS.secErr = errText(r.error || "server_error");
    render();
  }
  async function loadOpsSettings() {
    if (OPS.loading) return;
    OPS.loading = "settings"; OPS.settingsErr = "";
    var r = await opsApi("/v1/admin/ops/settings");
    OPS.loading = "";
    if (r.ok) { OPS.settings = r.settings || null; OPS.settingsErr = ""; } else { OPS.settings = null; OPS.settingsErr = r.error || "server_error"; }
    render();
  }
  async function loadOpsCustomers() {
    if (OPS.loading) return;
    OPS.loading = "customers"; OPS.customersErr = "";
    var r = await opsApi("/v1/admin/ops/customers?q=" + encodeURIComponent(OPS.customerQuery || ""));
    OPS.loading = "";
    if (r.ok) { OPS.customers = r.customers || []; OPS.customersLimited = !!r.listLimited; OPS.customersErr = ""; } else { OPS.customers = null; OPS.customersErr = r.error || "server_error"; }
    render();
  }
  async function loadOpsCustomerDetail(key) {
    if (OPS.loading) return;
    OPS.loading = "customerDetail"; OPS.customerDetailErr = ""; OPS.customerDetailKey = key;
    var r = await opsApi("/v1/admin/ops/customers/detail?key=" + encodeURIComponent(key));
    OPS.loading = "";
    if (r.ok) { OPS.customerDetail = r.customer || null; OPS.customerDetailErr = ""; } else { OPS.customerDetail = null; OPS.customerDetailErr = r.error || "server_error"; }
    render();
  }
  function ensureOpsFor(sec) {
    if (sec === "control" || sec === "payments" || sec === "delivery") {
      if (!OPS.settings && !OPS.settingsErr) { loadOpsSettings(); return; }
      if (sec === "payments" && OPS.settings && !OPS.payLog && !OPS.payLogErr) { loadOpsPayLog(); return; }
    }
    if (sec === "people") {
      if (OPS.personKey) { if (!OPS.person && !OPS.personErr) loadOpsPerson(OPS.personType, OPS.personKey); }
      else if (!OPS.people && !OPS.peopleErr) loadOpsPeople();
      return;
    }
    if (sec === "riders" || sec === "merchants") { if (!OPS.people && !OPS.peopleErr) loadOpsPeople(); return; }
    if (sec === "customers") {
      if (OPS.customerDetailKey) { if (!OPS.customerDetail && !OPS.customerDetailErr) loadOpsCustomerDetail(OPS.customerDetailKey); }
      else if (!OPS.customers && !OPS.customersErr) loadOpsCustomers();
      return;
    }
    if (sec === "partners") {
      if (OPS.detailId) { if (!OPS.detail && !OPS.detailErr) loadOpsPartner(OPS.detailId); }
      else if (!OPS.list && !OPS.listErr) loadOpsPartners();
      return;
    }
    if (sec === "products") { if (!OPS.products && !OPS.prodErr) loadOpsProducts(); return; }
    if (sec === "support") { if (!OPS.tickets && !OPS.ticketsErr) loadOpsTickets(); return; }
    if (sec === "fees") { if (!OPS.fees && !OPS.feesErr) loadOpsFees(); return; }
    if (sec === "orders") {
      if (!OPS.orders && !OPS.ordersErr) { loadOpsOrders(); return; }
      if (OPS.orderDetailId && OPS.riders === null && !OPS.ridersErr) loadOpsRiders();
      return;
    }
    if (sec === "bookings") {
      if (!OPS.bookings && !OPS.bookingsErr) { loadOpsBookings(); return; }
      if (OPS.bookingDetailId && OPS.riders === null && !OPS.ridersErr) loadOpsRiders();
      return;
    }
    if (sec === "reviews") { if (!OPS.reviews && !OPS.reviewsErr) loadOpsReviews(); return; }
    if (sec === "coupons") { if (!OPS.coupons && !OPS.couponsErr) loadOpsCoupons(); return; }
    if (sec === "payouts") { if (!OPS.payouts && !OPS.payoutsErr) loadOpsPayouts(); return; }
    if (sec === "profileReqs") { if (!OPS.profileReqs && !OPS.profileReqsErr) loadOpsProfileReqs(); return; }
    if (sec === "audit") { if (S.audit === null && !S.auditError) { loadAudit(); return; } }
    if (sec === "security" && !OPS.sec && !OPS.secErr && !OPS.secLoading) { loadOpsSecurity(); return; }
  }
  function ensureOps() {
    if (OPS.loading || S.view !== "console") return;
    if (OPS.tab === "overview") {
      if (OPS.overviewModule) { ensureOpsFor(OPS.overviewModule); return; }
      if (!OPS.dash && !OPS.dashErr) loadOpsDashboard();
      return;
    }
    if (OPS.tab === "more") {
      if (!OPS.dash && !OPS.dashErr) loadOpsDashboard();
      return;
    }
    ensureOpsFor(OPS.tab);
  }
  function setOpsTab(tab, skipHistory) {
    OPS.tab = tab; OPS.overviewModule = ""; OPS.notice = ""; OPS.error = ""; OPS.detailId = ""; OPS.detail = null; OPS.detailErr = "";
    if (tab !== "support") OPS.ticketQuery = "";
    OPS.orderDetailId = ""; OPS.bookingDetailId = ""; OPS.orderActionErr = ""; OPS.orderActionBusy = "";
    if (tab !== "customers") { OPS.customerDetailKey = ""; OPS.customerDetail = null; OPS.customerDetailErr = ""; }
    OPS.personKey = ""; OPS.person = null; OPS.personErr = ""; OPS.personType = ""; OPS.personTab = "overview"; OPS.personBusy = ""; OPS.peopleBulkResult = null;
    if (tab === "people") { OPS.peopleType = "all"; OPS.peopleStatus = "all"; OPS.peopleQuery = ""; OPS.peopleStatusCounts = null; OPS.people = null; OPS.peopleErr = ""; }
    if (tab === "audit" && S.audit === null && !S.auditError && S.token) loadAudit();
    if (tab === "security") { OPS.sec = null; OPS.secErr = ""; OPS.secTotp = null; OPS.secReset = null; OPS.secCodes = null; OPS.secSetupLink = null; }
    if (!skipHistory) pushNav();
    render();
  }
  function openSupportFor(ref) {
    if (OPS.tab === "overview") OPS.overviewModule = "support";
    else { OPS.tab = "support"; OPS.overviewModule = ""; }
    OPS.notice = ""; OPS.error = ""; OPS.detailId = ""; OPS.detail = null; OPS.detailErr = "";
    OPS.orderDetailId = ""; OPS.bookingDetailId = "";
    OPS.ticketStatus = ""; OPS.ticketQuery = ref || ""; OPS.tickets = null; OPS.ticketsErr = "";
    OPS.personKey = ""; OPS.personType = ""; OPS.person = null; OPS.personErr = ""; OPS.personTab = "overview"; OPS.personBusy = "";
    OPS.customerDetailKey = ""; OPS.customerDetail = null; OPS.customerDetailErr = "";
    pushNav();
    render();
  }
  function resetOpsSection(sec) {
    if (sec === "overview") { OPS.dash = null; OPS.dashErr = ""; }
    else if (sec === "people") {
      OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; OPS.peopleStatusCounts = null;
      if (OPS.personKey) { OPS.person = null; OPS.personErr = ""; }
    } else if (sec === "customers") { OPS.customers = null; OPS.customersErr = ""; OPS.customerDetail = null; OPS.customerDetailErr = ""; OPS.customerDetailKey = ""; }
    else if (sec === "riders" || sec === "merchants") { OPS.peopleType = sec === "riders" ? "rider" : "merchant"; OPS.peopleStatus = "all"; OPS.peopleQuery = ""; OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; OPS.peopleStatusCounts = null; OPS.personKey = ""; OPS.person = null; OPS.personErr = ""; }
    else if (sec === "partners") {
      OPS.list = null; OPS.listErr = ""; OPS.listLimited = false;
      if (OPS.detailId) { OPS.detail = null; OPS.detailErr = ""; }
    } else if (sec === "products") { OPS.products = null; OPS.prodErr = ""; }
    else if (sec === "support") { OPS.tickets = null; OPS.ticketsErr = ""; }
    else if (sec === "fees") { OPS.fees = null; OPS.feesErr = ""; }
    else if (sec === "orders") { OPS.orders = null; OPS.ordersErr = ""; OPS.ordersStats = null; OPS.riders = null; OPS.ridersErr = ""; OPS.orderActionErr = ""; }
    else if (sec === "bookings") { OPS.bookings = null; OPS.bookingsErr = ""; OPS.bookingsStats = null; OPS.riders = null; OPS.ridersErr = ""; }
    else if (sec === "reviews") { OPS.reviews = null; OPS.reviewsErr = ""; OPS.reviewsStats = null; }
    else if (sec === "coupons") { OPS.coupons = null; OPS.couponsErr = ""; }
    else if (sec === "payouts") { OPS.payouts = null; OPS.payoutsErr = ""; OPS.payoutsStats = null; }
    else if (sec === "profileReqs") { OPS.profileReqs = null; OPS.profileReqsErr = ""; }
    else if (sec === "control" || sec === "payments" || sec === "delivery") { OPS.settings = null; OPS.settingsErr = ""; OPS.payLog = null; OPS.payLogErr = ""; OPS.payLogSummary = null; OPS.payLogPayments = null; }
  }
  function refreshOps() {
    OPS.notice = ""; OPS.error = "";
    if (OPS.tab === "overview") resetOpsSection(OPS.overviewModule || "overview");
    else if (OPS.tab === "more") { OPS.dash = null; OPS.dashErr = ""; }
    else resetOpsSection(OPS.tab);
    render();
  }

  var OVERVIEW_MODULES = [
    { key: "people", title: "People", desc: "Customers, riders & merchants", icon: "users", tone: "brand" },
    { key: "customers", title: "Customers", desc: "Search, suspend, restore", icon: "user", tone: "ride" },
    { key: "riders", title: "Riders", desc: "Verify, assign, commission", icon: "phone", tone: "ride" },
    { key: "merchants", title: "Merchants", desc: "Store, commission, products", icon: "box", tone: "food" },
    { key: "orders", title: "Orders", desc: "Track, assign, edit, cancel", icon: "receipt", tone: "ride" },
    { key: "delivery", title: "Delivery", desc: "Food, parcel & district charges", icon: "truck", tone: "parcel" },
    { key: "partners", title: "Applications", desc: "Approve riders & merchants", icon: "inbox", tone: "food" },
    { key: "products", title: "Products", desc: "Approve, reject, delete", icon: "box", tone: "grocery" },
    { key: "payments", title: "Payments", desc: "Cash setup & payment log", icon: "card", tone: "grocery" },
    { key: "bookings", title: "Bookings", desc: "Rides, parcels & dispatch", icon: "map", tone: "parcel" },
    { key: "support", title: "Support", desc: "Tickets & replies", icon: "support", tone: "sky" },
    { key: "reviews", title: "Reviews", desc: "Moderate customer reviews", icon: "star", tone: "amber" },
    { key: "profileReqs", title: "Profile changes", desc: "Approve profile edits", icon: "user", tone: "custom" },
    { key: "coupons", title: "Coupons", desc: "Offers & discounts", icon: "tag", tone: "custom" },
    { key: "payouts", title: "Payouts", desc: "Approve & mark paid", icon: "wallet", tone: "grocery" },
    { key: "fees", title: "Fees", desc: "Commission & limits", icon: "percent", tone: "grocery" },
    { key: "audit", title: "Audit log", desc: "Last 50 security actions", icon: "shield", tone: "brand" },
    { key: "control", title: "Platform control", desc: "Features, notice, pricing", icon: "sliders", tone: "brand" }
  ];
  function overviewModuleMeta(key) {
    for (var i = 0; i < OVERVIEW_MODULES.length; i++) if (OVERVIEW_MODULES[i].key === key) return OVERVIEW_MODULES[i];
    return null;
  }
  function overviewBadge(key) {
    var d = OPS.dash; if (!d) return "";
    var people = d.people || {}, partners = d.partners || {}, products = d.products || {}, orders = d.orders || {},
      bookings = d.bookings || {}, pay = d.payments || {}, sup = d.support || {}, rev = d.reviews || {};
    if (key === "people") return (people.total || 0) + " profiles";
    if (key === "customers") return (people.customers || 0) + " customers";
    if (key === "riders") return (people.riders || 0) + " riders";
    if (key === "merchants") return (people.merchants || 0) + " merchants";
    if (key === "audit") return "last 50 actions";
    if (key === "orders") return (orders.open || 0) + " open · " + (orders.today || 0) + " today";
    if (key === "delivery") {
      var dl = OPS.settings && OPS.settings.pricing && OPS.settings.pricing.delivery;
      return dl && dl.districtPricing ? "Districts on" : "64 districts";
    }
    if (key === "partners") return (partners.pending_review || 0) + " pending" + (partners.overdue ? " · " + partners.overdue + " overdue" : "");
    if (key === "products") return (products.pending || 0) + " pending";
    if (key === "payments") return pay.gatewayConnected ? "Online on" : "Cash only";
    if (key === "bookings") return (bookings.open || 0) + " open · " + (bookings.today || 0) + " today";
    if (key === "support") return (sup.open || 0) + " open" + (sup.total ? " / " + sup.total : "");
    if (key === "reviews") return (rev.pending || 0) + " pending" + (rev.approved ? " · " + rev.approved + " ok" : "");
    if (key === "profileReqs") return (d.profileReqs && d.profileReqs.pending ? d.profileReqs.pending : 0) + " pending" + (d.profileReqs && d.profileReqs.total ? " / " + d.profileReqs.total : "");
    if (key === "coupons") return d.coupons ? d.coupons.active + " active of " + d.coupons.total : "";
    if (key === "fees") return d.feeRates ? "Ride " + d.feeRates.ride + "% / parcel " + d.feeRates.parcel + "%" : "";
    if (key === "control") return d.control ? (d.control.maintenance ? "Maintenance on" : (d.control.featuresOff ? d.control.featuresOff + " off" : "All systems live")) : "";
    if (key === "payouts") return (pay.payoutsPending || 0) + " pending" + (pay.payoutsPendingAmount ? " · " + taka(pay.payoutsPendingAmount) : "");
    return "";
  }
  function openOverviewModule(key) {
    OPS.overviewModule = key; OPS.notice = ""; OPS.error = "";
    if (key === "people") { OPS.personKey = ""; OPS.person = null; OPS.personErr = ""; OPS.personType = ""; OPS.personTab = "overview"; OPS.personBusy = ""; OPS.peopleBulkResult = null; OPS.peopleType = "all"; OPS.peopleStatus = "all"; OPS.peopleQuery = ""; OPS.peopleStatusCounts = null; }
    if (key === "customers") { OPS.customerDetailKey = ""; OPS.customerDetail = null; OPS.customerDetailErr = ""; OPS.customers = null; OPS.customersErr = ""; }
    if (key === "riders" || key === "merchants") { OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; OPS.peopleType = key === "riders" ? "rider" : "merchant"; OPS.peopleStatus = "all"; OPS.peopleQuery = ""; OPS.peopleStatusCounts = null; OPS.personKey = ""; OPS.person = null; OPS.personErr = ""; }
    if (key === "audit") { OPS.auditList = null; OPS.auditListErr = ""; S.audit = null; S.auditError = ""; }
    if (key === "partners") { OPS.detailId = ""; OPS.detail = null; OPS.detailErr = ""; }
    if (key === "orders") { OPS.orderDetailId = ""; OPS.orderActionErr = ""; OPS.riders = null; OPS.ridersErr = ""; }
    if (key === "bookings") { OPS.bookingDetailId = ""; OPS.riders = null; OPS.ridersErr = ""; }
    if (key === "delivery") { OPS.settings = null; OPS.settingsErr = ""; }
    if (key !== "people" && key !== "customers") { OPS.personKey = ""; OPS.person = null; OPS.personErr = ""; }
    pushNav();
    render();
  }
  function gotoOpsSection(tab) {
    if (OPS.tab === "overview") { openOverviewModule(tab); return; }
    setOpsTab(tab);
  }
  function opsOverviewPanel() {
    var box = h("div", { class: "ops-panel" });
    if (OPS.overviewModule) return opsOverviewModuleView(box, OPS.overviewModule);
    if (OPS.dashErr) addAlert(box, "error", "Dashboard summary could not load: " + errText(OPS.dashErr));
    if (OPS.loading === "dashboard" && !OPS.dash) box.appendChild(spinner("Loading live controls…"));
    box.appendChild(globalSearchBox());
    if (OPS.dash) {
      var d0 = OPS.dash;
      var chips = h("div", { class: "ov-chips", "aria-label": "Live counts" });
      var chipData = [
        ["Orders today", (d0.orders && d0.orders.today) || 0],
        ["Bookings today", (d0.bookings && d0.bookings.today) || 0],
        ["Cash today", taka((d0.payments && d0.payments.cashTotalToday) || 0)],
        ["Open tickets", (d0.support && d0.support.open) || 0],
        ["Pending reviews", (d0.reviews && d0.reviews.pending) || 0],
        ["Pending profile changes", (d0.profileReqs && d0.profileReqs.pending) || 0]
      ];
      chipData.forEach(function (c) {
        chips.appendChild(h("span", { class: "ov-chip" },
          h("span", { class: "ov-chip-k", text: c[0] }),
          h("span", { class: "ov-chip-v", text: String(c[1]) })
        ));
      });
      box.appendChild(chips);
    }
    box.appendChild(h("div", { class: "module-head-row" },
      h("h3", { text: "Dashboard controls" })
    ));
    var grid = h("div", { class: "module-grid", role: "list", "aria-label": "Dashboard modules" });
    OVERVIEW_MODULES.forEach(function (m) {
      var badge = overviewBadge(m.key);
      grid.appendChild(h("button", {
        type: "button", class: "module-tile tone-" + m.tone, role: "listitem",
        "aria-label": m.title + " — open controls",
        onclick: function () { openOverviewModule(m.key); }
      },
        h("span", { class: "module-ico", "aria-hidden": "true" }, ico(m.icon)),
        h("span", { class: "module-copy" }, h("b", { text: m.title }), h("small", { text: m.desc })),
        badge ? h("span", { class: "module-badge", text: badge }) : null
      ));
    });
    box.appendChild(grid);
    return box;
  }
  function opsPeopleModuleView(kind) {
    var want = kind === "riders" ? "rider" : "merchant";
    if (OPS.peopleType !== want) { OPS.peopleType = want; OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; OPS.peopleStatusCounts = null; }
    return opsPeoplePanel();
  }
  function opsOverviewModuleView(box, key) {
    var meta = overviewModuleMeta(key);
    box.appendChild(h("div", { class: "mod-head" },
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { navBack(overviewRootNav()); } }, "← Back to Overview"),
      h("div", { class: "mod-title" },
        h("span", { class: "mod-head-ico tone-" + ((meta && meta.tone) || "brand"), "aria-hidden": "true" }, ico((meta && meta.icon) || "grid")),
        h("div", null,
          h("div", { class: "eyebrow", text: "Overview workspace" }),
          h("h3", { text: meta ? meta.title : key })
        )
      )
    ));
    var body = h("div", { class: "mod-body" });
    if (key === "people") body.appendChild(opsPeoplePanel());
    else if (key === "customers") body.appendChild(opsCustomersPanel());
    else if (key === "riders" || key === "merchants") body.appendChild(opsPeopleModuleView(key));
    else if (key === "audit") { body.appendChild(auditCard()); }
    else if (key === "partners") body.appendChild(opsPartnersPanel());
    else if (key === "products") body.appendChild(opsProductsPanel());
    else if (key === "payments") body.appendChild(opsPaymentsPanel());
    else if (key === "bookings") body.appendChild(opsBookingsPanel());
    else if (key === "delivery") body.appendChild(opsDeliveryPanel());
    else if (key === "support") body.appendChild(opsSupportPanel());
    else if (key === "reviews") body.appendChild(opsReviewsPanel());
    else if (key === "profileReqs") body.appendChild(opsProfileReqsPanel());
    else if (key === "coupons") body.appendChild(opsCouponsPanel());
    else if (key === "payouts") body.appendChild(opsPayoutsPanel());
    else if (key === "fees") body.appendChild(opsFeesPanel());
    else if (key === "control") body.appendChild(opsControlPanel());
    else if (key === "orders") body.appendChild(opsOrdersPanel());
    else body.appendChild(opsFeesPanel());
    box.appendChild(body);
    return box;
  }
  function feesNote() {
    var t = OPS.overview ? OPS.overview.feesUpdatedAt : (OPS.dash ? OPS.dash.feesUpdatedAt : 0);
    return L("স্বয়ংক্রিয় যাচাই শুধু ফরম্যাট, ডকুমেন্ট আপলোড ও ডুপ্লিকেট ফোন/NID দেখে। সেলফি ফেস ম্যাচিং আলাদা প্রোভাইডার ছাড়া ম্যানুয়াল রিভিউতে পাঠানো হয়। ফি হালনাগাদ: ", "Automatic checks cover format, uploaded documents and duplicate phone/NID. Selfie face matching is sent to manual review because no face-match provider is configured. Fees updated: ") + fmtDate(t);
  }

  function opsPartnersPanel() {
    var box = h("div", { class: "ops-panel" });
    if (OPS.detailId) return opsPartnerDetail(box);
    box.appendChild(h("div", { class: "row mb-2" },
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { gotoOpsSection("people"); } }, "Open People profiles (riders & merchants)")
    ));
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
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { OPS.detail = null; OPS.detailErr = ""; OPS.detailId = a.id; OPS.notice = ""; pushNav(); render(); loadOpsPartner(a.id); } }, L("খুলুন", "Open"))
      ));
    });
    box.appendChild(list);
    return box;
  }

  function opsPartnerDetail(box) {
    var back = h("button", { type: "button", class: "btn btn-sm", onclick: function () { navBack(navWith({ detailId: "" })); } }, L("← তালিকায় ফিরুন", "← Back to list"));
    box.appendChild(back);
    if (OPS.detail && OPS.detail.application) {
      box.appendChild(h("div", { class: "row mt-2" },
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { openPartnerProfile(OPS.detail.application.id, OPS.detail.application.type); } }, "Open full profile — edit, verify, store, commission, ledger")
      ));
    }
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

    /* account status control */
    var acc = a.accountStatus === "suspended" ? "suspended" : "active";
    var accBox = h("div", { class: "ops-sub" }, h("h4", { text: "Account control" }));
    accBox.appendChild(h("p", { class: "hint", text: acc === "suspended"
      ? "Account is suspended" + (a.suspendReason ? " — " + a.suspendReason : "") + ". Login and portal access are blocked on the server."
      : "Account is active. Suspending blocks login and portal access; permanent delete removes the partner record and shop products while keeping past orders and ledger." }));
    accBox.appendChild(h("label", { class: "field" }, h("span", { text: "Reason (required for suspend and delete)" }),
      h("input", { id: "ops-account-reason", class: "input", type: "text", maxlength: "300", placeholder: "e.g. Repeated policy violation" })));
    accBox.appendChild(h("label", { class: "field" }, h("span", { text: "Type the partner ID " + a.id + " to confirm suspend or delete" }),
      h("input", { id: "ops-account-confirm", class: "input", type: "text", maxlength: "20", placeholder: a.id })));
    accBox.appendChild(h("p", { class: "hint", text: "Use the unified profile for verification, store controls, commission override, editable details, rider dispatch and restore — open People and search this ID." }));
    var accRow = h("div", { class: "row mt-2" });
    accRow.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.loading || acc === "suspended", onclick: function () { partnerAccountAction(a.id, "suspend"); } }, L("স্থগিত করুন", "Suspend account")));
    accRow.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.loading || acc !== "suspended", onclick: function () { partnerAccountAction(a.id, "activate"); } }, L("পুনরায় সক্রিয়", "Reactivate account")));
    accRow.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.loading, onclick: function () { partnerAccountAction(a.id, "delete"); } }, L("স্থায়ীভাবে মুছুন", "Delete permanently")));
    accBox.appendChild(accRow);
    box.appendChild(accBox);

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
    var act = h("div", { class: "ops-item-actions" });
    act.appendChild(h("input", { id: "ops-prod-note-" + p.id, class: "input", type: "text", maxlength: "200", placeholder: L("প্রত্যাখ্যানের কারণ (প্রত্যাখ্যান করলে বাধ্যতামূলক)", "Reject note (required to reject)") }));
    if (p.status !== "approved") act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.loading, onclick: function () { decideProduct(p.id, "approve", true); } }, L("অনুমোদন", "Approve")));
    if (p.status !== "rejected") act.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.loading, onclick: function () { decideProduct(p.id, "reject", true); } }, L("প্রত্যাখ্যান", "Reject")));
    row.appendChild(act);
    var delAct = h("div", { class: "ops-item-actions" });
    delAct.appendChild(h("input", { id: "ops-prod-del-reason-" + p.id, class: "input", type: "text", maxlength: "200", placeholder: "Delete reason (required)" }));
    delAct.appendChild(h("input", { id: "ops-prod-del-confirm-" + p.id, class: "input", type: "text", maxlength: "20", placeholder: "Type " + p.id + " to confirm delete" }));
    delAct.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.loading, onclick: function () { deleteProductFromList(p.id); } }, OPS.loading === "productDelete:" + p.id ? "Deleting…" : "Delete product"));
    row.appendChild(delAct);
    return row;
  }
  async function deleteProductFromList(id) {
    if (OPS.loading) return;
    var reason = ctrlVal("ops-prod-del-reason-" + id);
    var confirm = ctrlVal("ops-prod-del-confirm-" + id);
    if (reason.length < 2) { OPS.error = "Write a reason to delete this product."; OPS.notice = ""; render(); return; }
    if (confirm.toUpperCase() !== String(id).toUpperCase()) { OPS.error = "Type the product ID " + id + " to confirm deletion."; OPS.notice = ""; render(); return; }
    OPS.loading = "productDelete:" + id; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/products/" + encodeURIComponent(id) + "/delete", { method: "POST", body: { reason: reason, confirm: confirm } });
    OPS.loading = "";
    if (r.ok) {
      opsNotice("ok", "Product " + id + " deleted permanently.");
      OPS.products = null; OPS.prodErr = ""; OPS.dash = null; OPS.detail = null; OPS.detailErr = ""; OPS.people = null;
      render(); return;
    }
    OPS.error = errText(r.error); render();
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
    created: "created", accepted: "accepted", arrived: "arrived", picked_up: "picked up",
    delivered: "delivered", started: "started", completed: "completed", cancelled: "cancelled",
    expired: "expired", rider_cancelled: "rider cancelled", expired_requeued: "requeued"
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
    } else if (kind === "edit") {
      var en = ctrlVal("ops-order-edit-name");
      if (en.length < 2) { OPS.orderActionErr = "Write the customer name (at least 2 characters)."; OPS.notice = ""; render(); return; }
      body = { customerName: en, customerPhone: ctrlVal("ops-order-edit-phone"), dropLabel: ctrlVal("ops-order-edit-drop"), note: ctrlVal("ops-order-edit-note") };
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
          : kind === "edit"
            ? "Order details updated and saved to the audit log."
            : L("অর্ডার বাতিল করা হয়েছে; রাইডার ও গ্রাহককে জানানো হয়েছে।", "Order cancelled; the rider and customer were notified.");
      if (kind === "cancel") OPS.orderDetailId = "";
      if (kind === "cancel") replaceNav();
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
    else if (r.error === "invalid_phone") OPS.orderActionErr = "Enter a valid phone number.";
    else if (r.error === "invalid_name") OPS.orderActionErr = "Enter a valid customer name.";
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
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { OPS.orderDetailId = o.id; OPS.notice = ""; pushNav(); render(); } }, L("খুলুন", "Open"))
      ));
    });
    box.appendChild(list);
    return box;
  }

  function opsOrderDetail(box) {
    var o = null;
    (OPS.orders || []).forEach(function (x) { if (x.id === OPS.orderDetailId) o = x; });
    var ok = opsDetailShell(box, function () { navBack(navWith({ orderDetailId: "" })); },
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
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { openSupportFor(o.id); } }, L("এই অর্ডারের সাপোর্ট টিকেট", "Support tickets for this order")),
      o.customer && o.customer.phone ? h("button", { type: "button", class: "btn btn-sm", onclick: function () { openCustomerProfileByPhone(o.customer.phone); } }, "Open customer profile") : null,
      o.riderId ? h("button", { type: "button", class: "btn btn-sm", onclick: function () { openPartnerProfile(o.riderId, "rider"); } }, "Open rider profile") : null,
      o.store && o.store.id ? h("button", { type: "button", class: "btn btn-sm", onclick: function () { openPartnerProfile(o.store.id, "merchant"); } }, "Open shop profile") : null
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

    var eb = h("div", { class: "ops-sub" }, h("h4", { text: "Edit order details" }));
    eb.appendChild(h("p", { class: "hint", text: "Update customer contact, delivery label or the note shown to the rider. Items, totals and money stay unchanged; every edit is audited." }));
    var eg = h("div", { class: "grid-2" });
    eg.appendChild(h("label", { class: "field" }, h("span", { text: "Customer name" }), h("input", { id: "ops-order-edit-name", class: "input", type: "text", maxlength: "60", value: (o.customer && o.customer.name) || "" })));
    eg.appendChild(h("label", { class: "field" }, h("span", { text: "Customer phone" }), h("input", { id: "ops-order-edit-phone", class: "input", type: "text", maxlength: "20", value: (o.customer && o.customer.phone) || "" })));
    eg.appendChild(h("label", { class: "field" }, h("span", { text: "Delivery label / area" }), h("input", { id: "ops-order-edit-drop", class: "input", type: "text", maxlength: "120", value: (o.drop && (o.drop.label || o.drop.name)) || "" })));
    eg.appendChild(h("label", { class: "field" }, h("span", { text: "Customer / delivery note" }), h("input", { id: "ops-order-edit-note", class: "input", type: "text", maxlength: "240", value: o.note || "" })));
    eb.appendChild(eg);
    eb.appendChild(h("div", { class: "row mt-2" }, h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.orderActionBusy, onclick: function () { opsOrderAction(o, "edit"); } }, OPS.orderActionBusy === "edit" ? "Saving…" : "Save order changes")));
    box.appendChild(eb);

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
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { OPS.bookingDetailId = b.id; OPS.notice = ""; pushNav(); render(); } }, L("খুলুন", "Open"))
      ));
    });
    box.appendChild(list);
    return box;
  }

  function opsBookingDetail(box) {
    var b = null;
    (OPS.bookings || []).forEach(function (x) { if (x.id === OPS.bookingDetailId) b = x; });
    var ok = opsDetailShell(box, function () { navBack(navWith({ bookingDetailId: "" })); },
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
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { openSupportFor(b.id); } }, L("এই বুকিংয়ের সাপোর্ট টিকেট", "Support tickets for this booking")),
      b.customer && b.customer.phone ? h("button", { type: "button", class: "btn btn-sm", onclick: function () { openCustomerProfileByPhone(b.customer.phone); } }, "Open customer profile") : null,
      b.riderId ? h("button", { type: "button", class: "btn btn-sm", onclick: function () { openPartnerProfile(b.riderId, "rider"); } }, "Open rider profile") : null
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
    if (!["completed", "cancelled", "expired"].includes(b.status)) {
      var actBox = h("div", { class: "ops-sub" }, h("h4", { text: "Admin actions" }));
      if (["searching", "accepted", "arrived"].includes(b.status)) {
        var riders = OPS.riders || [];
        var rsel = h("select", { class: "input", id: "ops-bk-assign-rider", "aria-label": "Rider" },
          h("option", { value: "", text: riders.length ? "Select a rider" : (OPS.ridersErr ? "Riders could not be loaded" : "Loading riders…") })
        );
        riders.forEach(function (rd) {
          var opt = h("option", { value: rd.id, text: rd.id + " · " + (rd.name || "—") + " · " + (rd.busy ? "busy" : (rd.online ? "online" : "offline")) });
          if (rd.id === b.riderId) opt.selected = true;
          rsel.appendChild(opt);
        });
        actBox.appendChild(h("div", { class: "ops-act-row" },
          h("label", { class: "field" }, h("span", { text: "Assign / reassign rider" }), rsel),
          h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.loading || !riders.length, onclick: function () { bookingAdminAction(b.id, "assign"); } }, OPS.loading === "bk-assign" ? "Assigning…" : "Assign rider")
        ));
      }
      actBox.appendChild(h("label", { class: "field" }, h("span", { text: "Message the customer" }),
        h("input", { id: "ops-bk-msg", class: "input", type: "text", maxlength: "400", placeholder: "e.g. Rider is on the way — please keep your phone reachable" })));
      actBox.appendChild(h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.loading, onclick: function () { bookingAdminAction(b.id, "message"); } }, L("বার্তা পাঠান", "Send message")));
      actBox.appendChild(h("label", { class: "field mt-2" }, h("span", { text: "Cancel booking (reason required)" }),
        h("input", { id: "ops-bk-cancel-reason", class: "input", type: "text", maxlength: "200", placeholder: "e.g. Customer unreachable" })));
      actBox.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.loading, onclick: function () { bookingAdminAction(b.id, "cancel"); } }, L("বুকিং বাতিল করুন", "Cancel booking")));
      box.appendChild(actBox);
    }
    var eb = h("div", { class: "ops-sub" }, h("h4", { text: "Edit booking details" }));
    eb.appendChild(h("p", { class: "hint", text: "Update customer contact, drop label or note. Fare and rider earnings stay unchanged; every edit is audited." }));
    var eg = h("div", { class: "grid-2" });
    eg.appendChild(h("label", { class: "field" }, h("span", { text: "Customer name" }), h("input", { id: "ops-bk-edit-name", class: "input", type: "text", maxlength: "60", value: (b.customer && b.customer.name) || "" })));
    eg.appendChild(h("label", { class: "field" }, h("span", { text: "Customer phone" }), h("input", { id: "ops-bk-edit-phone", class: "input", type: "text", maxlength: "20", value: (b.customer && b.customer.phone) || "" })));
    eg.appendChild(h("label", { class: "field" }, h("span", { text: "Drop label / area" }), h("input", { id: "ops-bk-edit-drop", class: "input", type: "text", maxlength: "120", value: (b.drop && (b.drop.label || b.drop.name)) || "" })));
    eg.appendChild(h("label", { class: "field" }, h("span", { text: "Note" }), h("input", { id: "ops-bk-edit-note", class: "input", type: "text", maxlength: "240", value: b.note || "" })));
    eb.appendChild(eg);
    eb.appendChild(h("div", { class: "row mt-2" }, h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.loading, onclick: function () { bookingAdminAction(b.id, "edit"); } }, OPS.loading === "bk-edit" ? "Saving…" : "Save booking changes")));
    box.appendChild(eb);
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
          h("span", { class: "pill" + (t.status === "resolved" ? "" : " pill-warn"), text: t.status === "resolved" ? L("সমাধান হয়েছে", "Resolved") : L("খোলা", "Open") })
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

  /* ------------------------- platform control pages ----------------------- */
  var CTRL_FEATURES = [
    ["food", "Food delivery", "Restaurants and home kitchens"],
    ["grocery", "Grocery", "Grocery stores"],
    ["shop", "Shops", "Toy, gadget, fashion and home shops"],
    ["pharmacy", "Pharmacy", "Medicine shops"],
    ["ride", "Ride", "Bike, CNG, car and bicycle rides"],
    ["parcel", "Parcel", "Document and parcel delivery"],
    ["customOrders", "Custom orders", "Buy-on-request custom orders"],
    ["merchantApply", "Merchant applications", "Accept new merchant sign-ups"],
    ["riderApply", "Rider applications", "Accept new rider sign-ups"],
    ["support", "Support tickets", "Help and support ticket intake"],
    ["payouts", "Payout requests", "Merchant and rider payout requests"]
  ];
  var RIDE_SERVICES_UI = [["bike", "Bike"], ["cng", "CNG"], ["car", "Car"], ["bicycle", "Bicycle"]];
  var PARCEL_TYPES_UI = [["document", "Document"], ["food", "Food"], ["gift", "Gift"], ["other", "Other"]];

  function ctrlNum(id, value, min, max, step) {
    return h("input", { id: id, class: "input", type: "number", min: String(min), max: String(max), step: step || "1", value: String(value === undefined || value === null ? "" : value) });
  }
  function ctrlCheck(id, checked, label, hint) {
    return h("label", { class: "check-row ctrl-check" },
      h("input", { type: "checkbox", id: id, checked: !!checked }),
      h("span", { class: "ctrl-check-copy" },
        h("b", { text: label }),
        hint ? h("span", { class: "small muted ctrl-check-hint", text: hint }) : null
      )
    );
  }
  function ctrlVal(id) { var el = $(id); return el ? String(el.value === undefined || el.value === null ? "" : el.value).trim() : ""; }
  function ctrlChecked(id) { var el = $(id); return !!(el && el.checked); }

  function opsControlPanel() {
    var box = h("div", { class: "ops-panel" });
    addAlert(box, "error", OPS.settingsErr ? errText(OPS.settingsErr) : "");
    if (OPS.loading === "settings" || OPS.settings === null) {
      if (!OPS.settingsErr) box.appendChild(spinner("Loading platform settings…"));
      return box;
    }
    var st = OPS.settings;
    var f = st.features || {};
    var pr = st.pricing || {};
    var rideP = pr.ride || {}, customP = pr.custom || {};

    var contentBox = h("div", { class: "ops-sub" }, h("h4", { text: "Maintenance, notice and support contacts" }));
    contentBox.appendChild(ctrlCheck("ctrl-maintenance", st.maintenance, "Maintenance mode", "Blocks new orders, bookings, custom orders and partner applications with a maintenance message."));
    var cg = h("div", { class: "grid-2" });
    cg.appendChild(h("label", { class: "field" }, h("span", { text: "Maintenance message" }),
      h("input", { id: "ctrl-maintenance-msg", class: "input", type: "text", maxlength: "200", value: st.maintenanceMessage || "" })));
    cg.appendChild(h("label", { class: "field" }, h("span", { text: "Notice banner (app and website)" }),
      h("input", { id: "ctrl-notice", class: "input", type: "text", maxlength: "240", value: st.notice || "" })));
    cg.appendChild(h("label", { class: "field" }, h("span", { text: "Support phone" }),
      h("input", { id: "ctrl-support-phone", class: "input", type: "text", maxlength: "30", value: st.supportPhone || "" })));
    cg.appendChild(h("label", { class: "field" }, h("span", { text: "Support email" }),
      h("input", { id: "ctrl-support-email", class: "input", type: "email", maxlength: "120", value: st.supportEmail || "" })));
    contentBox.appendChild(cg);
    box.appendChild(contentBox);

    var featBox = h("div", { class: "ops-sub" }, h("h4", { text: "Services and feature switches" }));
    featBox.appendChild(h("p", { class: "hint", text: "Turning a service off blocks new customer orders and bookings for it on the server. Existing orders and history stay visible." }));
    var fg = h("div", { class: "grid-2 ctrl-checks" });
    CTRL_FEATURES.forEach(function (x) { fg.appendChild(ctrlCheck("ctrl-feat-" + x[0], f[x[0]], x[1], x[2])); });
    featBox.appendChild(fg);
    box.appendChild(featBox);

    var priceBox = h("div", { class: "ops-sub" }, h("h4", { text: "Ride and custom order pricing" }));
    priceBox.appendChild(h("p", { class: "hint", text: "Ride fares use these base and per-km values when a customer books a ride. Custom order charges apply to new custom orders. Food delivery, parcel delivery, per-km rates and district-wise charges are set in Delivery." }));
    priceBox.appendChild(h("div", { class: "row mb-2" },
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { gotoOpsSection("delivery"); } }, ico("truck"), h("span", { text: "Open Delivery charges" }))
    ));
    var rb = h("div", { class: "ctrl-price-block" }, h("div", { class: "ops-cat-title", text: "Ride fares (৳)" }));
    var rg = h("div", { class: "grid-2" });
    RIDE_SERVICES_UI.forEach(function (sv) {
      var v = rideP[sv[0]] || {};
      rg.appendChild(h("div", { class: "field" },
        h("span", { text: sv[1] }),
        h("div", { class: "ctrl-pair" },
          ctrlNum("ctrl-ride-" + sv[0] + "-base", v.base, 0, 5000, "1"),
          ctrlNum("ctrl-ride-" + sv[0] + "-km", v.perKm, 0, 500, "0.5")
        ),
        h("span", { class: "small muted", text: "Base fare ৳ / per km ৳" })
      ));
    });
    rb.appendChild(rg);
    priceBox.appendChild(rb);

    var cb = h("div", { class: "ctrl-price-block" }, h("div", { class: "ops-cat-title", text: "Custom order charges (৳)" }));
    var cg2 = h("div", { class: "grid-2" });
    cg2.appendChild(h("label", { class: "field" }, h("span", { text: "Service charge" }),
      ctrlNum("ctrl-custom-service", customP.serviceCharge, 0, 5000, "1")));
    cg2.appendChild(h("label", { class: "field" }, h("span", { text: "Delivery charge" }),
      ctrlNum("ctrl-custom-delivery", customP.deliveryFee, 0, 5000, "1")));
    cb.appendChild(cg2);
    priceBox.appendChild(cb);
    box.appendChild(priceBox);

    box.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: OPS.settingsBusy === "control", onclick: saveControlSettings },
      OPS.settingsBusy === "control" ? "Saving…" : "Save platform settings"));
    return box;
  }

  function numOr(id, fallback) {
    var v = ctrlVal(id);
    var n = Number(v);
    return v !== "" && Number.isFinite(n) ? n : fallback;
  }
  async function saveControlSettings() {
    if (OPS.settingsBusy || !OPS.settings) return;
    var st = OPS.settings;
    var f = {};
    CTRL_FEATURES.forEach(function (x) { f[x[0]] = ctrlChecked("ctrl-feat-" + x[0]); });
    var pricing = {
      ride: {},
      custom: {
        serviceCharge: numOr("ctrl-custom-service", 20),
        deliveryFee: numOr("ctrl-custom-delivery", 60)
      }
    };
    RIDE_SERVICES_UI.forEach(function (sv) {
      var cur = (st.pricing && st.pricing.ride && st.pricing.ride[sv[0]]) || {};
      pricing.ride[sv[0]] = {
        base: numOr("ctrl-ride-" + sv[0] + "-base", cur.base !== undefined ? cur.base : 0),
        perKm: numOr("ctrl-ride-" + sv[0] + "-km", cur.perKm !== undefined ? cur.perKm : 0)
      };
    });
    var payload = {
      settings: {
        maintenance: ctrlChecked("ctrl-maintenance"),
        maintenanceMessage: ctrlVal("ctrl-maintenance-msg"),
        notice: ctrlVal("ctrl-notice"),
        supportPhone: ctrlVal("ctrl-support-phone"),
        supportEmail: ctrlVal("ctrl-support-email"),
        features: f,
        pricing: pricing
      }
    };
    OPS.settingsBusy = "control"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/settings", { method: "PUT", body: payload });
    OPS.settingsBusy = "";
    if (r.ok) { OPS.settings = r.settings || OPS.settings; opsNotice("ok", "Platform settings saved."); render(); return; }
    OPS.error = errText(r.error); render();
  }

  /* ------------------------------ delivery charges ------------------------ */
  /* All 64 districts of Bangladesh (same order and ids as the Worker's
   * delivery.mjs rate card). Pickup and drop add-ons apply when the admin
   * turns on district-wise charges; 0 means no add-on. */
  var DELIVERY_DISTRICTS = [
    ["comilla", "Comilla", "Chattagram"],
    ["feni", "Feni", "Chattagram"],
    ["brahmanbaria", "Brahmanbaria", "Chattagram"],
    ["rangamati", "Rangamati", "Chattagram"],
    ["noakhali", "Noakhali", "Chattagram"],
    ["chandpur", "Chandpur", "Chattagram"],
    ["lakshmipur", "Lakshmipur", "Chattagram"],
    ["chattogram", "Chattogram", "Chattagram"],
    ["coxsbazar", "Coxsbazar", "Chattagram"],
    ["khagrachhari", "Khagrachhari", "Chattagram"],
    ["bandarban", "Bandarban", "Chattagram"],
    ["sirajganj", "Sirajganj", "Rajshahi"],
    ["pabna", "Pabna", "Rajshahi"],
    ["bogura", "Bogura", "Rajshahi"],
    ["rajshahi", "Rajshahi", "Rajshahi"],
    ["natore", "Natore", "Rajshahi"],
    ["joypurhat", "Joypurhat", "Rajshahi"],
    ["chapainawabganj", "Chapainawabganj", "Rajshahi"],
    ["naogaon", "Naogaon", "Rajshahi"],
    ["jashore", "Jashore", "Khulna"],
    ["satkhira", "Satkhira", "Khulna"],
    ["meherpur", "Meherpur", "Khulna"],
    ["narail", "Narail", "Khulna"],
    ["chuadanga", "Chuadanga", "Khulna"],
    ["kushtia", "Kushtia", "Khulna"],
    ["magura", "Magura", "Khulna"],
    ["khulna", "Khulna", "Khulna"],
    ["bagerhat", "Bagerhat", "Khulna"],
    ["jhenaidah", "Jhenaidah", "Khulna"],
    ["jhalakathi", "Jhalakathi", "Barisal"],
    ["patuakhali", "Patuakhali", "Barisal"],
    ["pirojpur", "Pirojpur", "Barisal"],
    ["barisal", "Barisal", "Barisal"],
    ["bhola", "Bhola", "Barisal"],
    ["barguna", "Barguna", "Barisal"],
    ["habiganj", "Habiganj", "Sylhet"],
    ["moulvibazar", "Moulvibazar", "Sylhet"],
    ["sunamganj", "Sunamganj", "Sylhet"],
    ["sylhet", "Sylhet", "Sylhet"],
    ["narsingdi", "Narsingdi", "Dhaka"],
    ["gazipur", "Gazipur", "Dhaka"],
    ["shariatpur", "Shariatpur", "Dhaka"],
    ["narayanganj", "Narayanganj", "Dhaka"],
    ["tangail", "Tangail", "Dhaka"],
    ["kishoreganj", "Kishoreganj", "Dhaka"],
    ["manikganj", "Manikganj", "Dhaka"],
    ["dhaka", "Dhaka", "Dhaka"],
    ["munshiganj", "Munshiganj", "Dhaka"],
    ["rajbari", "Rajbari", "Dhaka"],
    ["madaripur", "Madaripur", "Dhaka"],
    ["gopalganj", "Gopalganj", "Dhaka"],
    ["faridpur", "Faridpur", "Dhaka"],
    ["panchagarh", "Panchagarh", "Rangpur"],
    ["dinajpur", "Dinajpur", "Rangpur"],
    ["lalmonirhat", "Lalmonirhat", "Rangpur"],
    ["nilphamari", "Nilphamari", "Rangpur"],
    ["gaibandha", "Gaibandha", "Rangpur"],
    ["thakurgaon", "Thakurgaon", "Rangpur"],
    ["rangpur", "Rangpur", "Rangpur"],
    ["kurigram", "Kurigram", "Rangpur"],
    ["sherpur", "Sherpur", "Mymensingh"],
    ["mymensingh", "Mymensingh", "Mymensingh"],
    ["jamalpur", "Jamalpur", "Mymensingh"],
    ["netrokona", "Netrokona", "Mymensingh"],
  ];
  var DELIVERY_DIVISIONS = [];
  DELIVERY_DISTRICTS.forEach(function (d) { if (DELIVERY_DIVISIONS.indexOf(d[2]) < 0) DELIVERY_DIVISIONS.push(d[2]); });
  function deliverySuggestedRate(d) { return d[0] === "dhaka" ? 0 : (d[2] === "Dhaka" ? 20 : 40); }
  function delNum(id, fallback) {
    var v = ctrlVal(id);
    var n = Number(v);
    return v !== "" && Number.isFinite(n) ? n : fallback;
  }
  function applyDistrictFilter() {
    var q = ctrlVal("del-district-search").toLowerCase();
    var div = ctrlVal("del-district-division");
    var rows = document.querySelectorAll(".dist-row");
    var shown = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var hay = row.getAttribute("data-search") || "";
      var ok = (div === "all" || div === "" || row.getAttribute("data-division") === div) && (!q || hay.indexOf(q) >= 0);
      row.hidden = !ok;
      if (ok) shown++;
    }
    var c = document.getElementById("del-district-count");
    if (c) c.textContent = "Showing " + shown + " of " + rows.length + " districts.";
  }
  function fillDistrictRates(mode) {
    DELIVERY_DISTRICTS.forEach(function (d) {
      var id = d[0];
      var val = mode === "suggested" ? deliverySuggestedRate(d) : 0;
      var p = document.getElementById("del-d-" + id + "-pickup");
      var dr = document.getElementById("del-d-" + id + "-drop");
      var km = document.getElementById("del-d-" + id + "-km");
      if (p) p.value = String(val);
      if (dr) dr.value = String(val);
      if (km) km.value = "0";
    });
  }
  function opsDeliveryPanel() {
    var box = h("div", { class: "ops-panel" });
    addAlert(box, "error", OPS.settingsErr ? errText(OPS.settingsErr) : "");
    if (OPS.loading === "settings" || OPS.settings === null) {
      if (!OPS.settingsErr) box.appendChild(spinner("Loading delivery charges…"));
      return box;
    }
    var st = OPS.settings;
    var pr = st.pricing || {};
    var dl = pr.delivery && typeof pr.delivery === "object" ? pr.delivery : {};
    var food = dl.food || {};
    var dp = dl.parcel || {};
    var parcelP = pr.parcel || {};
    var distMap = dl.districts && typeof dl.districts === "object" ? dl.districts : {};
    box.appendChild(h("p", { class: "hint", text: "Delivery charges apply to new orders and bookings. Orders already placed keep the fee they were created with. Saved rates are also returned by the public app config endpoint." }));
    if (st.updatedAt) box.appendChild(h("p", { class: "hint", text: "Last updated " + fmtDate(st.updatedAt) + (st.updatedBy ? " by " + st.updatedBy : "") + "." }));

    var foodBox = h("div", { class: "ops-sub" }, h("h4", { text: "Food delivery charges" }));
    var modeSel = h("select", { id: "del-food-mode", class: "input" },
      h("option", { value: "flat", text: "Store fee — each restaurant or shop's own delivery fee" }),
      h("option", { value: "distance", text: "Distance based — base charge + per km" })
    );
    modeSel.value = food.mode === "distance" ? "distance" : "flat";
    var fg = h("div", { class: "grid-2" });
    fg.appendChild(h("label", { class: "field" }, h("span", { text: "Charge mode" }), modeSel));
    fg.appendChild(h("label", { class: "field" }, h("span", { text: "Base charge (৳)" }), ctrlNum("del-food-base", food.base !== undefined ? food.base : 30, 0, 5000, "1")));
    fg.appendChild(h("label", { class: "field" }, h("span", { text: "Per km (৳)" }), ctrlNum("del-food-km", food.perKm !== undefined ? food.perKm : 12, 0, 500, "0.5")));
    fg.appendChild(h("label", { class: "field" }, h("span", { text: "Minimum delivery fee (৳)" }), ctrlNum("del-food-min", food.minFee !== undefined ? food.minFee : 0, 0, 5000, "1")));
    fg.appendChild(h("label", { class: "field" }, h("span", { text: "Maximum delivery fee (৳, 0 = no cap)" }), ctrlNum("del-food-max", food.maxFee !== undefined ? food.maxFee : 0, 0, 5000, "1")));
    fg.appendChild(h("label", { class: "field" }, h("span", { text: "Free delivery over order (৳, 0 = off)" }), ctrlNum("del-food-free", food.freeOver !== undefined ? food.freeOver : 0, 0, 1000000, "1")));
    foodBox.appendChild(fg);
    foodBox.appendChild(h("p", { class: "hint", text: "Store fee mode keeps each store's own fee. Distance based mode charges base + per km × distance to the customer, then applies the minimum, maximum and free-delivery threshold. District add-ons below are added on top when enabled." }));
    box.appendChild(foodBox);

    var parcelBox = h("div", { class: "ops-sub" }, h("h4", { text: "Parcel delivery charges" }));
    var pg = h("div", { class: "grid-2" });
    PARCEL_TYPES_UI.forEach(function (sv) {
      pg.appendChild(h("label", { class: "field" }, h("span", { text: sv[1] + " base fare (৳)" }),
        ctrlNum("del-parcel-" + sv[0], parcelP[sv[0]] !== undefined ? parcelP[sv[0]] : 70, 0, 5000, "1")));
    });
    pg.appendChild(h("label", { class: "field" }, h("span", { text: "Parcel per km (৳)" }),
      ctrlNum("del-parcel-km", pr.parcelPerKm !== undefined ? pr.parcelPerKm : 14, 0, 500, "0.5")));
    pg.appendChild(h("label", { class: "field" }, h("span", { text: "Minimum parcel fare (৳, 0 = off)" }),
      ctrlNum("del-parcel-min", dp.minFee !== undefined ? dp.minFee : 0, 0, 5000, "1")));
    pg.appendChild(h("label", { class: "field" }, h("span", { text: "Maximum parcel fare (৳, 0 = off)" }),
      ctrlNum("del-parcel-max", dp.maxFee !== undefined ? dp.maxFee : 0, 0, 5000, "1")));
    pg.appendChild(h("label", { class: "field" }, h("span", { text: "Inter-district surcharge (৳)" }),
      ctrlNum("del-inter-fee", dl.interDistrictFee !== undefined ? dl.interDistrictFee : 20, 0, 5000, "1")));
    parcelBox.appendChild(pg);
    parcelBox.appendChild(h("p", { class: "hint", text: "Parcel fare = base fare for the parcel type + per km × distance, rounded to the nearest 5 taka, then the minimum or maximum fare. District pickup, drop and per-km overrides are added when district-wise charges are on." }));
    box.appendChild(parcelBox);

    var distBox = h("div", { class: "ops-sub" }, h("h4", { text: "District-wise charges — all 64 districts" }));
    distBox.appendChild(ctrlCheck("del-district-on", dl.districtPricing === true, "Apply district-wise pickup, drop and per-km charges", "When off, global food and parcel rates apply everywhere. When on, each order or booking adds the pickup district charge, the drop district charge and the inter-district surcharge (when pickup and drop are in different districts). Custom orders add the drop district charge."));
    var tools = h("div", { class: "dist-tools" });
    tools.appendChild(h("label", { class: "field dist-search" }, h("span", { text: "Search district" }),
      h("input", { id: "del-district-search", class: "input", type: "search", placeholder: "Search district or division", oninput: applyDistrictFilter })));
    var divSel = h("select", { id: "del-district-division", class: "input", onchange: applyDistrictFilter },
      h("option", { value: "all", text: "All divisions" }),
      DELIVERY_DIVISIONS.map(function (name) { return h("option", { value: name, text: name }); })
    );
    divSel.value = "all";
    tools.appendChild(h("label", { class: "field dist-div" }, h("span", { text: "Division" }), divSel));
    tools.appendChild(h("div", { class: "row dist-btns" },
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { fillDistrictRates("suggested"); } }, h("span", { text: "Fill suggested rates" })),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { fillDistrictRates("zero"); } }, h("span", { text: "Clear all to 0" }))
    ));
    distBox.appendChild(tools);
    distBox.appendChild(h("p", { class: "hint", id: "del-district-count", text: "Showing 64 of 64 districts." }));
    distBox.appendChild(h("p", { class: "hint", text: "Suggested starting rates: Dhaka city 0, rest of Dhaka division 20, other divisions 40 taka. These prefilled values are examples only — review them before enabling district-wise charges. Per-km override 0 uses the parcel per-km rate; a value above 0 replaces it for that district." }));
    var table = h("div", { class: "dist-table", role: "table", "aria-label": "District-wise delivery charges" });
    table.appendChild(h("div", { class: "dist-head", role: "row" },
      h("span", { role: "columnheader", text: "District" }),
      h("span", { role: "columnheader", text: "Pickup ৳" }),
      h("span", { role: "columnheader", text: "Drop ৳" }),
      h("span", { role: "columnheader", text: "Per km override ৳" })
    ));
    DELIVERY_DISTRICTS.forEach(function (d) {
      var id = d[0];
      var row = distMap[id] || {};
      table.appendChild(h("div", { class: "dist-row", role: "row", "data-district": id, "data-division": d[2], "data-search": (d[1] + " " + d[2]).toLowerCase() },
        h("div", { class: "dist-name", role: "cell" }, h("b", { text: d[1] }), h("small", { text: d[2] + " division" })),
        h("label", { class: "dist-cell" }, h("span", { text: "Pickup ৳" }), ctrlNum("del-d-" + id + "-pickup", row.pickup !== undefined ? row.pickup : 0, 0, 5000, "1")),
        h("label", { class: "dist-cell" }, h("span", { text: "Drop ৳" }), ctrlNum("del-d-" + id + "-drop", row.drop !== undefined ? row.drop : 0, 0, 5000, "1")),
        h("label", { class: "dist-cell" }, h("span", { text: "Per km ৳" }), ctrlNum("del-d-" + id + "-km", row.perKm !== undefined ? row.perKm : 0, 0, 500, "0.5"))
      ));
    });
    distBox.appendChild(table);
    box.appendChild(distBox);

    box.appendChild(h("div", { class: "row mt-3" },
      h("button", { type: "button", class: "btn btn-primary", disabled: OPS.settingsBusy === "delivery", onclick: saveDeliverySettings },
        OPS.settingsBusy === "delivery" ? "Saving…" : "Save delivery charges"),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { render(); } }, h("span", { text: "Discard unsaved changes" }))
    ));
    return box;
  }
  async function saveDeliverySettings() {
    if (OPS.settingsBusy || !OPS.settings) return;
    var st = OPS.settings;
    var pr = st.pricing || {};
    var cur = pr.delivery && typeof pr.delivery === "object" ? pr.delivery : {};
    var curFood = cur.food || {};
    var curParcel = cur.parcel || {};
    var curDist = cur.districts || {};
    var parcelP = pr.parcel || {};
    var parcel = {};
    PARCEL_TYPES_UI.forEach(function (sv) {
      parcel[sv[0]] = delNum("del-parcel-" + sv[0], parcelP[sv[0]] !== undefined ? parcelP[sv[0]] : 70);
    });
    var delivery = {
      food: {
        mode: ctrlVal("del-food-mode") === "distance" ? "distance" : "flat",
        base: delNum("del-food-base", curFood.base !== undefined ? curFood.base : 30),
        perKm: delNum("del-food-km", curFood.perKm !== undefined ? curFood.perKm : 12),
        minFee: delNum("del-food-min", curFood.minFee !== undefined ? curFood.minFee : 0),
        maxFee: delNum("del-food-max", curFood.maxFee !== undefined ? curFood.maxFee : 0),
        freeOver: delNum("del-food-free", curFood.freeOver !== undefined ? curFood.freeOver : 0)
      },
      parcel: {
        minFee: delNum("del-parcel-min", curParcel.minFee !== undefined ? curParcel.minFee : 0),
        maxFee: delNum("del-parcel-max", curParcel.maxFee !== undefined ? curParcel.maxFee : 0)
      },
      districtPricing: ctrlChecked("del-district-on"),
      interDistrictFee: delNum("del-inter-fee", cur.interDistrictFee !== undefined ? cur.interDistrictFee : 20),
      districts: {}
    };
    DELIVERY_DISTRICTS.forEach(function (d) {
      var id = d[0];
      var row = curDist[id] || {};
      delivery.districts[id] = {
        pickup: delNum("del-d-" + id + "-pickup", row.pickup !== undefined ? row.pickup : 0),
        drop: delNum("del-d-" + id + "-drop", row.drop !== undefined ? row.drop : 0),
        perKm: delNum("del-d-" + id + "-km", row.perKm !== undefined ? row.perKm : 0)
      };
    });
    var payload = {
      settings: {
        pricing: {
          parcel: parcel,
          parcelPerKm: delNum("del-parcel-km", pr.parcelPerKm !== undefined ? pr.parcelPerKm : 14),
          delivery: delivery
        }
      }
    };
    OPS.settingsBusy = "delivery"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/settings", { method: "PUT", body: payload });
    OPS.settingsBusy = "";
    if (r.ok) {
      OPS.settings = r.settings || OPS.settings;
      opsNotice("ok", "Delivery charges saved. New orders and bookings use these rates.");
      render(); return;
    }
    OPS.error = errText(r.error); render();
  }

  function opsPaymentsPanel() {
    var box = h("div", { class: "ops-panel" });
    addAlert(box, "error", OPS.settingsErr ? errText(OPS.settingsErr) : "");
    if (OPS.loading === "settings" || OPS.settings === null) {
      if (!OPS.settingsErr) box.appendChild(spinner("Loading payment settings…"));
      return box;
    }
    var pay = (OPS.settings && OPS.settings.payments) || {};
    var methods = pay.methods || {};
    box.appendChild(alertBox("info", "Cash on delivery is the only live payment method right now. Online gateway checkout is not connected to the apps yet — these gateway settings are saved for the control panel and online charging stays off until the provider integration is added."));

    var cashBox = h("div", { class: "ops-sub" }, h("h4", { text: "Cash on delivery" }));
    cashBox.appendChild(ctrlCheck("pay-cash", pay.cash !== false, "Accept cash on delivery", "When off, new orders, bookings and custom orders are rejected on the server."));
    box.appendChild(cashBox);

    var methodBox = h("div", { class: "ops-sub" }, h("h4", { text: "Online methods (prepared, not live yet)" }));
    var mg = h("div", { class: "grid-2 ctrl-checks" });
    [["bkash", "bKash"], ["nagad", "Nagad"], ["sslcommerz", "SSLCOMMERZ"], ["card", "Card"]].forEach(function (m) {
      mg.appendChild(ctrlCheck("pay-m-" + m[0], methods[m[0]], m[1], "Saved preference only — not charged online yet"));
    });
    methodBox.appendChild(mg);
    box.appendChild(methodBox);

    var gw = h("div", { class: "ops-sub" }, h("h4", { text: "Gateway settings" }));
    var g1 = h("div", { class: "grid-2" });
    var prov = h("select", { id: "pay-provider", class: "input" },
      ["sslcommerz", "bkash", "nagad", "manual"].map(function (p) { return h("option", { value: p, text: p === "sslcommerz" ? "SSLCOMMERZ" : p === "bkash" ? "bKash" : p === "nagad" ? "Nagad" : "Manual"}); })
    );
    prov.value = pay.provider || "sslcommerz";
    g1.appendChild(h("label", { class: "field" }, h("span", { text: "Provider" }), prov));
    var mode = h("select", { id: "pay-mode", class: "input" },
      h("option", { value: "sandbox", text: "Sandbox (test)" }),
      h("option", { value: "live", text: "Live" })
    );
    mode.value = pay.mode === "live" ? "live" : "sandbox";
    g1.appendChild(h("label", { class: "field" }, h("span", { text: "Mode" }), mode));
    g1.appendChild(h("label", { class: "field" }, h("span", { text: "Merchant ID" }),
      h("input", { id: "pay-merchant", class: "input", type: "text", maxlength: "120", value: pay.merchantId || "" })));
    g1.appendChild(h("label", { class: "field" }, h("span", { text: "Store ID" }),
      h("input", { id: "pay-store", class: "input", type: "text", maxlength: "120", value: pay.storeId || "" })));
    g1.appendChild(h("label", { class: "field" }, h("span", { text: "Public key / API key" }),
      h("input", { id: "pay-public", class: "input", type: "text", maxlength: "200", value: pay.publicKey || "" })));
    g1.appendChild(h("label", { class: "field" }, h("span", { text: "API URL" }),
      h("input", { id: "pay-api", class: "input", type: "url", maxlength: "200", value: pay.apiUrl || "", placeholder: "https://…" })));
    g1.appendChild(h("label", { class: "field" }, h("span", { text: "Secret key" }),
      h("input", { id: "pay-secret", class: "input", type: "password", maxlength: "400", autocomplete: "new-password", value: "", placeholder: pay.secretKeySet ? "Saved — leave blank to keep" : "Not set" })));
    g1.appendChild(ctrlCheck("pay-clear-secret", false, "Clear saved secret key", pay.secretKeySet ? "A secret key is saved on the server. It is never shown again." : "No secret key is saved."));
    gw.appendChild(g1);
    var g2 = h("div", { class: "grid-2" });
    g2.appendChild(h("label", { class: "field" }, h("span", { text: "Minimum order amount (৳)" }),
      ctrlNum("pay-min", pay.minOrder || 0, 0, 1000000, "1")));
    g2.appendChild(h("label", { class: "field" }, h("span", { text: "Maximum order amount (৳)" }),
      ctrlNum("pay-max", pay.maxOrder || 200000, 0, 10000000, "1")));
    gw.appendChild(g2);
    gw.appendChild(h("label", { class: "field" }, h("span", { text: "Checkout payment note" }),
      h("input", { id: "pay-instructions", class: "input", type: "text", maxlength: "400", value: pay.instructions || "" })));
    gw.appendChild(h("label", { class: "field" }, h("span", { text: "Refund policy note" }),
      h("input", { id: "pay-refund", class: "input", type: "text", maxlength: "400", value: pay.refundPolicy || "" })));
    box.appendChild(gw);

    box.appendChild(h("button", { type: "button", class: "btn btn-primary btn-block mt-3", disabled: OPS.settingsBusy === "payments", onclick: savePaymentSettings },
      OPS.settingsBusy === "payments" ? "Saving…" : "Save payment settings"));
    box.appendChild(opsPayLogSection());
    return box;
  }

  async function savePaymentSettings() {
    if (OPS.settingsBusy || !OPS.settings) return;
    var cur = (OPS.settings && OPS.settings.payments) || {};
    var p = {
      cash: ctrlChecked("pay-cash"),
      online: false,
      methods: {
        bkash: ctrlChecked("pay-m-bkash"),
        nagad: ctrlChecked("pay-m-nagad"),
        sslcommerz: ctrlChecked("pay-m-sslcommerz"),
        card: ctrlChecked("pay-m-card")
      },
      provider: ($("pay-provider") && $("pay-provider").value) || "sslcommerz",
      mode: ($("pay-mode") && $("pay-mode").value) === "live" ? "live" : "sandbox",
      merchantId: ctrlVal("pay-merchant"),
      storeId: ctrlVal("pay-store"),
      publicKey: ctrlVal("pay-public"),
      apiUrl: ctrlVal("pay-api"),
      minOrder: numOr("pay-min", cur.minOrder || 0),
      maxOrder: numOr("pay-max", cur.maxOrder || 200000),
      instructions: ctrlVal("pay-instructions"),
      refundPolicy: ctrlVal("pay-refund"),
      clearSecretKey: ctrlChecked("pay-clear-secret")
    };
    var secret = ctrlVal("pay-secret");
    if (secret) p.secretKey = secret;
    OPS.settingsBusy = "payments"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/settings", { method: "PUT", body: { settings: { payments: p } } });
    OPS.settingsBusy = "";
    if (r.ok) { OPS.settings = r.settings || OPS.settings; opsNotice("ok", "Payment settings saved. Cash on delivery remains the live method until online checkout is connected."); render(); return; }
    OPS.error = errText(r.error); render();
  }

  function customerPill(c) {
    if (!c || !c.blocked) return h("span", { class: "pill", text: "Active" });
    if (c.blocked.type === "deleted") return h("span", { class: "pill pill-red", text: "Deleted" });
    return h("span", { class: "pill pill-warn", text: "Suspended" });
  }
  function opsCustomersPanel() {
    var box = h("div", { class: "ops-panel" });
    if (OPS.customerDetailKey) return opsCustomerDetail(box);
    box.appendChild(h("div", { class: "row mb-2" },
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { gotoOpsSection("people"); } }, "Open unified People profiles")
    ));
    var bar = h("div", { class: "ops-filters" },
      h("label", { class: "field" }, h("span", { text: "Search (name, phone, email or key)" }),
        h("input", { id: "cust-q", class: "input", type: "search", maxlength: "60", value: OPS.customerQuery || "", placeholder: "e.g. 017… or name" })),
      h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () {
        OPS.customerQuery = ctrlVal("cust-q"); OPS.customers = null; OPS.customersErr = ""; render();
      } }, "Search"),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () {
        OPS.customers = null; OPS.customersErr = ""; render();
      } }, "Refresh")
    );
    box.appendChild(bar);
    addAlert(box, "error", OPS.customersErr ? errText(OPS.customersErr) : "");
    if (OPS.customersLimited) addAlert(box, "warn", "Some newer or older customers may be missing from this scan because the daily server list quota is limited. Search by phone still matches the scanned records.");
    if (OPS.loading === "customers" || OPS.customers === null) {
      if (!OPS.customersErr) box.appendChild(spinner("Loading customers…"));
      return box;
    }
    if (!OPS.customers.length) {
      box.appendChild(h("p", { class: "hint", text: OPS.customerQuery ? "No customers match this search." : "No customer accounts or orders found yet." }));
      return box;
    }
    box.appendChild(h("p", { class: "hint", text: OPS.customers.length + " customer(s) found." }));
    var list = h("div", { class: "ops-list" });
    OPS.customers.forEach(function (c) {
      var item = h("div", { class: "ops-item" });
      item.appendChild(h("div", { class: "ops-item-main" },
        h("div", { class: "ops-item-title" }, h("b", { text: c.name || c.phone || c.key }),
          c.phone ? h("span", { class: "ops-id", text: " " + c.phone }) : null),
        h("div", { class: "ops-item-sub", text: [c.email, c.orders ? c.orders + " order(s)" : "", c.bookings ? c.bookings + " ride/parcel(s)" : "", c.lastAt ? "last " + fmtDate(c.lastAt) : ""].filter(Boolean).join(" · ") }),
        c.blocked && c.blocked.reason ? h("div", { class: "ops-item-sub", text: "Reason: " + c.blocked.reason }) : null
      ));
      item.appendChild(customerPill(c));
      item.appendChild(h("div", { class: "ops-item-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () {
          OPS.customerDetailKey = c.key; OPS.customerDetail = null; OPS.customerDetailErr = ""; OPS.notice = ""; OPS.error = ""; pushNav(); render();
        } }, "Open")
      ));
      list.appendChild(item);
    });
    box.appendChild(list);
    return box;
  }

  function opsCustomerDetail(box) {
    box.appendChild(h("button", { type: "button", class: "btn btn-sm", onclick: function () {
      navBack(navWith({ customerDetailKey: "" }));
    } }, "← Back to customers"));
    addAlert(box, "error", OPS.customerDetailErr ? errText(OPS.customerDetailErr) : "");
    if (OPS.loading === "customerDetail" && !OPS.customerDetail) {
      if (!OPS.customerDetailErr) box.appendChild(spinner("Loading customer details…"));
      return box;
    }
    var c = OPS.customerDetail;
    if (!c) return box;
    box.appendChild(h("div", { class: "ops-detail-head" },
      h("div", null,
        h("div", { class: "eyebrow", text: "Customer account" }),
        h("h3", { text: (c.name || c.phone || c.key) + (c.phone ? " · " + c.phone : "") })
      ),
      customerPill(c)
    ));
    var facts = h("div", { class: "grid-2" });
    facts.appendChild(opsMiniStat("Delivery orders", String(c.orders || 0), c.orders ? "Past orders kept for records" : "No orders yet"));
    facts.appendChild(opsMiniStat("Ride / parcel bookings", String(c.bookings || 0), c.bookings ? "Past bookings kept for records" : "No bookings yet"));
    facts.appendChild(opsMiniStat("Profile requests", String(c.requests || 0), c.hasProfile ? "Saved profile present" : "No saved profile"));
    facts.appendChild(opsMiniStat("Last activity", c.lastAt ? fmtDate(c.lastAt) : "—", c.email || ""));
    box.appendChild(facts);
    box.appendChild(h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { openPerson("customer", c.key); } }, "Open full People profile — edit, notify, orders, notes")
    ));

    var keyBox = h("div", { class: "ops-sub" }, h("h4", { text: "Linked identities" }));
    var chips = h("div", { class: "chip-row" });
    (c.keys || []).concat(c.key ? [c.key] : []).filter(function (v, i, arr) { return v && arr.indexOf(v) === i; }).forEach(function (k) {
      chips.appendChild(h("span", { class: "pill", text: k }));
    });
    keyBox.appendChild(chips);
    var profKeys = Object.keys(c.profiles || {});
    if (profKeys.length) {
      var pl = h("div", { class: "ops-list mt-2" });
      profKeys.forEach(function (pk) {
        var p = c.profiles[pk] || {};
        pl.appendChild(h("div", { class: "ops-item" }, h("div", { class: "ops-item-main" },
          h("div", { class: "ops-item-title" }, h("b", { text: p.name || "—" })),
          h("div", { class: "ops-item-sub", text: [pk, p.phone, p.email, p.updatedAt ? fmtDate(p.updatedAt) : ""].filter(Boolean).join(" · ") })
        )));
      });
      keyBox.appendChild(pl);
    }
    box.appendChild(keyBox);

    if (c.blocked) {
      addAlert(box, c.blocked.type === "deleted" ? "error" : "warn",
        (c.blocked.type === "deleted" ? "Permanently deleted" : "Suspended") +
        (c.blocked.reason ? " — " + c.blocked.reason : "") +
        (c.blocked.at ? " (" + fmtDate(c.blocked.at) + ")" : ""));
    }

    var actBox = h("div", { class: "ops-sub" }, h("h4", { text: "Account control" }));
    actBox.appendChild(h("p", { class: "hint", text: "Suspending blocks login, OTP, ordering, bookings and support from this customer on the server. Permanent delete also removes saved profiles and pending profile requests; past orders and bookings stay as financial history and the identities stay blocked." }));
    actBox.appendChild(h("label", { class: "field" }, h("span", { text: "Reason (required for suspend and delete)" }),
      h("input", { id: "cust-reason", class: "input", type: "text", maxlength: "300", placeholder: "e.g. Repeated fake orders" })));
    actBox.appendChild(h("label", { class: "field" }, h("span", { text: "Type to confirm (DELETE, the phone number or an identity key)" }),
      h("input", { id: "cust-confirm", class: "input", type: "text", maxlength: "80", placeholder: "Type DELETE or the phone number" })));
    var arow = h("div", { class: "row mt-2" });
    arow.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: OPS.customerBusy === "suspend", onclick: function () { customerAction("suspend"); } }, "Suspend account"));
    arow.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: OPS.customerBusy === "activate", onclick: function () { customerAction("activate"); } }, "Reactivate account"));
    arow.appendChild(h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: OPS.customerBusy === "delete", onclick: function () { customerAction("delete"); } }, "Delete permanently"));
    actBox.appendChild(arow);
    box.appendChild(actBox);

    function rowsBox(title, rows, mapper) {
      var b = h("div", { class: "ops-sub" }, h("h4", { text: title + " (" + (rows || []).length + ")" }));
      if (!rows || !rows.length) { b.appendChild(h("p", { class: "hint", text: "None yet." })); return b; }
      var l = h("div", { class: "ops-list" });
      rows.forEach(function (r) {
        var m = mapper(r);
        l.appendChild(h("div", { class: "ops-item" }, h("div", { class: "ops-item-main" },
          h("div", { class: "ops-item-title" }, h("b", { text: m[0] }), h("span", { class: "ops-id", text: " " + m[1] })),
          h("div", { class: "ops-item-sub", text: m[2] })
        )));
      });
      b.appendChild(l);
      return b;
    }
    box.appendChild(rowsBox("Orders", c.orderRows, function (r) {
      return [(r.storeName || "Order"), r.id || "", [r.service, r.status, taka(r.total), fmtDate(r.createdAt)].filter(Boolean).join(" · ")];
    }));
    box.appendChild(rowsBox("Rides and parcels", c.bookingRows, function (r) {
      return [(r.kind === "ride" ? "Ride" : "Parcel") + " · " + serviceText(r.service), r.id || "", [r.status, taka(r.fare), fmtDate(r.createdAt)].filter(Boolean).join(" · ")];
    }));
    return box;
  }

  async function customerAction(action) {
    if (OPS.customerBusy || !OPS.customerDetail) return;
    var c = OPS.customerDetail;
    var reason = ctrlVal("cust-reason");
    var confirm = ctrlVal("cust-confirm");
    if ((action === "suspend" || action === "delete") && reason.length < 2) {
      OPS.error = action === "suspend" ? "Write a reason to suspend this customer." : "Write a reason to delete this customer permanently.";
      OPS.notice = ""; render(); return;
    }
    if (action === "suspend" || action === "delete") {
      var ok = confirm.length >= 1 && ["DELETE", String(c.phone || "").toUpperCase(), String(c.key || "").toUpperCase()].indexOf(confirm.toUpperCase()) >= 0;
      if (!ok) { OPS.error = "Type DELETE, the phone number or the account identity key to confirm."; OPS.notice = ""; render(); return; }
    }
    var keys = (c.keys || []).slice();
    if (c.key && keys.indexOf(c.key) === -1) keys.push(c.key);
    OPS.customerBusy = action; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/customers/account", { method: "POST", body: { keys: keys, phone: c.phone || "", name: c.name || "", email: c.email || "", action: action, reason: reason, confirm: confirm } });
    OPS.customerBusy = "";
    if (r.ok) {
      opsNotice("ok", action === "suspend" ? "Customer account suspended on the server."
        : action === "activate" ? "Customer account reactivated." : "Customer account permanently deleted and identities blocked.");
      OPS.customers = null; OPS.customersErr = "";
      if (action === "delete") { OPS.customerDetailKey = ""; OPS.customerDetail = null; replaceNav(); render(); return; }
      render(); loadOpsCustomerDetail(c.key); return;
    }
    OPS.error = errText(r.error); render();
  }

  async function partnerAccountAction(id, action) {
    if (OPS.loading) return;
    var reasonEl = $("ops-account-reason");
    var reason = reasonEl ? String(reasonEl.value || "").trim() : "";
    var confirmEl = $("ops-account-confirm");
    var confirm = confirmEl ? String(confirmEl.value || "").trim() : "";
    if ((action === "suspend" || action === "delete") && reason.length < 2) {
      OPS.error = action === "suspend" ? "Write a reason to suspend this partner." : "Write a reason to delete this partner permanently.";
      OPS.notice = ""; render(); return;
    }
    if ((action === "suspend" || action === "delete") && confirm.toUpperCase() !== String(id).toUpperCase()) {
      OPS.error = "Type the partner ID " + id + " to confirm."; OPS.notice = ""; render(); return;
    }
    OPS.loading = "account"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(id) + "/account", { method: "POST", body: { action: action, reason: reason, confirm: confirm } });
    OPS.loading = "";
    if (r.ok) {
      OPS.list = null; OPS.overview = null;
      if (action === "delete") {
        opsNotice("ok", "Partner account permanently deleted. Login is blocked and shop products were removed; past orders and ledger stay for records.");
        OPS.detailId = ""; OPS.detail = null; OPS.detailErr = ""; replaceNav(); render();
        if (OPS.tab === "partners") loadOpsPartners();
        return;
      }
      opsNotice("ok", action === "suspend" ? "Partner account suspended — login and portal access are blocked." : "Partner account reactivated.");
      render(); loadOpsPartner(id); return;
    }
    OPS.error = errText(r.error); render();
  }

  async function bookingAdminAction(id, kind) {
    if (OPS.loading) return;
    var body = {};
    if (kind === "cancel") {
      body.reason = ctrlVal("ops-bk-cancel-reason");
      if (body.reason.length < 2) { OPS.error = "Write a reason to cancel this booking."; OPS.notice = ""; render(); return; }
    } else if (kind === "assign") {
      body.riderId = ctrlVal("ops-bk-assign-rider");
      if (!body.riderId) { OPS.error = "Select a rider to assign."; OPS.notice = ""; render(); return; }
    } else if (kind === "edit") {
      var en = ctrlVal("ops-bk-edit-name");
      if (en.length < 2) { OPS.error = "Write the customer name (at least 2 characters)."; OPS.notice = ""; render(); return; }
      body = { customerName: en, customerPhone: ctrlVal("ops-bk-edit-phone"), dropLabel: ctrlVal("ops-bk-edit-drop"), note: ctrlVal("ops-bk-edit-note") };
    } else {
      body.text = ctrlVal("ops-bk-msg");
      if (body.text.length < 2) { OPS.error = "Write a message for the customer."; OPS.notice = ""; render(); return; }
    }
    OPS.loading = "bk-" + kind; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/bookings/" + encodeURIComponent(id) + "/" + kind, { method: "POST", body: body });
    OPS.loading = "";
    if (r.ok) {
      opsNotice("ok", kind === "cancel" ? "Booking cancelled by admin and the customer was notified."
        : kind === "assign" ? "Rider assigned to the booking — both rider and customer were notified."
        : kind === "edit" ? "Booking details updated and saved to the audit log."
        : (r.delivered ? "Message sent to the customer." : "Saved, but the customer has no notification key so no push was delivered."));
      OPS.bookings = null; OPS.bookingsErr = ""; OPS.bookingsStats = null; OPS.riders = null; OPS.ridersErr = ""; OPS.dash = null;
      if (kind === "cancel") { OPS.bookingDetailId = ""; replaceNav(); }
      render(); loadOpsBookings(); return;
    }
    OPS.error = r.error === "invalid_phone" ? "Enter a valid phone number." : r.error === "invalid_name" ? "Enter a valid customer name." : r.error === "vehicle_mismatch" ? "This rider's vehicle does not match the ride type." : errText(r.error); render();
  }

  /* ========================= unified people profiles ======================= */
  function peopleBadgePill(text) {
    var t = String(text || "");
    var low = t.toLowerCase();
    var cls = "pill";
    if (low === "deleted" || low === "rejected" || low === "store closed" || low === "store paused" || low === "docs missing" || low === "suspended" || low === "banned") cls = "pill pill-red";
    else if (low.indexOf("pending") === 0 || low.indexOf("needs") === 0 || low === "store busy" || low === "notice" || low === "offline" || low.indexOf("order history only") === 0 || low.indexOf("profile request") >= 0) cls = "pill pill-warn";
    else if (low === "online" || low === "approved" || low === "active" || low === "store open" || low === "restorable snapshot") cls = "pill pill-green";
    return h("span", { class: cls, text: t });
  }
  function typeLabel(t) {
    if (t === "customer") return "Customer";
    if (t === "rider") return "Rider";
    if (t === "merchant") return "Merchant";
    return String(t || "Person").replace(/^./, function (c) { return c.toUpperCase(); });
  }
  function personTypeColor(t) {
    return t === "rider" ? "ride" : t === "merchant" ? "grocery" : "brand";
  }
  function gotoOrderDetail(id) {
    if (OPS.tab === "overview") {
      OPS.overviewModule = "orders";
      OPS.detailId = ""; OPS.detail = null; OPS.detailErr = "";
    } else {
      setOpsTab("orders", true);
    }
    OPS.bookingDetailId = ""; OPS.customerDetailKey = ""; OPS.customerDetail = null; OPS.customerDetailErr = "";
    OPS.personKey = ""; OPS.personType = ""; OPS.person = null; OPS.personErr = ""; OPS.personTab = "overview"; OPS.personBusy = "";
    OPS.ticketQuery = "";
    OPS.orderDetailId = id; OPS.orders = null; OPS.ordersErr = ""; OPS.ordersStats = null; OPS.notice = "";
    OPS.riders = null; OPS.ridersErr = "";
    OPS.loading = "";
    pushNav();
    render();
  }
  function gotoBookingDetail(id) {
    if (OPS.tab === "overview") {
      OPS.overviewModule = "bookings";
      OPS.detailId = ""; OPS.detail = null; OPS.detailErr = "";
    } else {
      setOpsTab("bookings", true);
    }
    OPS.orderDetailId = ""; OPS.customerDetailKey = ""; OPS.customerDetail = null; OPS.customerDetailErr = "";
    OPS.personKey = ""; OPS.personType = ""; OPS.person = null; OPS.personErr = ""; OPS.personTab = "overview"; OPS.personBusy = "";
    OPS.ticketQuery = "";
    OPS.bookingDetailId = id; OPS.bookings = null; OPS.bookingsErr = ""; OPS.bookingsStats = null; OPS.notice = "";
    OPS.riders = null; OPS.ridersErr = "";
    OPS.loading = "";
    pushNav();
    render();
  }
  function openPerson(type, key) {
    if (OPS.tab === "overview") {
      if (["people", "riders", "merchants"].indexOf(OPS.overviewModule) < 0) OPS.overviewModule = "people";
    } else if (OPS.tab !== "people") {
      if (S.mode === "desktop") { OPS.tab = "people"; OPS.overviewModule = ""; }
      else { OPS.tab = "overview"; OPS.overviewModule = "people"; }
    } else {
      OPS.overviewModule = "";
    }
    OPS.detailId = ""; OPS.detail = null; OPS.detailErr = "";
    OPS.orderDetailId = ""; OPS.orderActionErr = ""; OPS.orderActionBusy = "";
    OPS.bookingDetailId = "";
    OPS.customerDetailKey = ""; OPS.customerDetail = null; OPS.customerDetailErr = "";
    OPS.ticketQuery = "";
    OPS.personType = type || "customer"; OPS.personKey = key; OPS.person = null; OPS.personErr = "";
    OPS.personTab = "overview"; OPS.personBusy = ""; OPS.notice = ""; OPS.error = "";
    pushNav();
    render();
    loadOpsPerson(OPS.personType, key);
  }
  function openPartnerProfile(id, type) {
    OPS.detailId = ""; OPS.detail = null; OPS.detailErr = "";
    openPerson(type === "rider" ? "rider" : "merchant", id);
  }
  function openCustomerProfileByPhone(phone) {
    var p = String(phone || "").trim(); if (!p) return;
    var d = p.replace(/\D/g, "");
    if (d.length === 11 && d.indexOf("01") === 0) p = "+880" + d.slice(1);
    else if (d.length === 10 && d.charAt(0) === "1") p = "+880" + d;
    else if (d.length === 13 && d.indexOf("880") === 0) p = "+" + d;
    openPerson("customer", "phone:" + p);
  }
  async function loadOpsPeople() {
    if (OPS.loading) return;
    OPS.loading = "people"; OPS.peopleErr = "";
    var qs = "?type=" + encodeURIComponent(OPS.peopleType || "all") + "&status=" + encodeURIComponent(OPS.peopleStatus || "all") + "&q=" + encodeURIComponent(OPS.peopleQuery || "");
    var r = await opsApi("/v1/admin/ops/people" + qs);
    OPS.loading = "";
    if (r.ok) { OPS.people = r.people || []; OPS.peopleTotal = r.total || 0; OPS.peopleCounts = r.counts || null; OPS.peopleStatusCounts = r.statusCounts || null; OPS.peopleLimited = !!r.listLimited; OPS.peopleErr = ""; }
    else { OPS.people = null; OPS.peopleErr = r.error || "server_error"; }
    render();
  }
  async function loadOpsPerson(type, key) {
    if (OPS.loading) return;
    OPS.loading = "person"; OPS.personErr = "";
    var r = await opsApi("/v1/admin/ops/people/detail?type=" + encodeURIComponent(type || "customer") + "&key=" + encodeURIComponent(key || ""));
    OPS.loading = "";
    if (r.ok) { OPS.person = r; OPS.personErr = ""; } else { OPS.person = null; OPS.personErr = r.error || "server_error"; }
    render();
  }
  async function loadOpsPayLog() {
    if (OPS.loading) return;
    OPS.loading = "paylog"; OPS.payLogErr = "";
    var r = await opsApi("/v1/admin/ops/payments/log");
    OPS.loading = "";
    if (r.ok) { OPS.payLog = r.rows || []; OPS.payLogSummary = r.summary || null; OPS.payLogPayments = r.payments || null; OPS.payLogErr = ""; }
    else { OPS.payLog = null; OPS.payLogSummary = null; OPS.payLogErr = r.error || "server_error"; }
    render();
  }
  async function runGlobalSearch() {
    if (OPS.gsearchBusy) return;
    OPS.gsearchQ = String(ctrlVal("gsearch-q") || OPS.gsearchQ || "").trim();
    if (OPS.gsearchQ.length < 2) { OPS.gsearchErr = "Type at least 2 characters to search across people, orders, bookings, products and tickets."; OPS.gsearch = null; render(); return; }
    OPS.gsearchBusy = true; OPS.gsearchErr = ""; render();
    var r = await opsApi("/v1/admin/ops/search?q=" + encodeURIComponent(OPS.gsearchQ));
    OPS.gsearchBusy = false;
    if (r.ok) { OPS.gsearch = r; OPS.gsearchErr = ""; } else { OPS.gsearch = null; OPS.gsearchErr = r.error || "server_error"; }
    render();
  }
  async function downloadExport(type, params) {
    if (OPS.exportBusy) return;
    var qs = "?type=" + encodeURIComponent(type);
    if (params) Object.keys(params).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") qs += "&" + encodeURIComponent(k) + "=" + encodeURIComponent(params[k]);
    });
    OPS.exportBusy = type + ":" + JSON.stringify(params || {}); OPS.error = ""; render();
    try {
      var res = await fetch(API_BASE + "/v1/admin/ops/export" + qs, {
        method: "GET", headers: { "Authorization": "Bearer " + S.token }, cache: "no-store", credentials: "omit", redirect: "error"
      });
      if (res.status === 401) { OPS.exportBusy = ""; lock("expired"); return; }
      if (!res.ok) {
        var msg = "server_error";
        try { var j = await res.json(); msg = j.error || msg; } catch (e) {}
        OPS.exportBusy = ""; OPS.error = errText(msg); render(); return;
      }
      var csv = await res.text();
      var rows = Math.max(0, String(csv).split(/\r?\n/).length - 2);
      OPS.exportBusy = "";
      if (typeof Blob === "undefined" || !window.URL || typeof window.URL.createObjectURL !== "function") {
        opsNotice("ok", "Export ready — " + rows + " row(s)."); render(); return;
      }
      var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      var url = window.URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = "meerafoodi-" + type + ".csv"; a.rel = "noopener";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { try { window.URL.revokeObjectURL(url); } catch (e) {} }, 2000);
      opsNotice("ok", "CSV export downloaded (" + rows + " row(s))."); render();
    } catch (e) {
      OPS.exportBusy = ""; OPS.error = errText("network"); render();
    }
  }
  function exportButton(label, type, params) {
    var key = type + ":" + JSON.stringify(params || {});
    var busy = OPS.exportBusy === key;
    return h("button", { type: "button", class: "btn btn-sm", disabled: !!OPS.exportBusy, onclick: function () { downloadExport(type, params); } }, busy ? "Exporting…" : (label || "Export CSV"));
  }

  function globalSearchBox() {
    var box = h("div", { class: "gsearch" });
    box.appendChild(h("div", { class: "gsearch-row" },
      h("input", { id: "gsearch-q", class: "input", type: "search", maxlength: "80", value: OPS.gsearchQ || "", placeholder: "Search people, orders, bookings, products, tickets…", oninput: function (e) { OPS.gsearchQ = e.target.value; }, onkeydown: function (e) { if (e.key === "Enter") runGlobalSearch(); } }),
      h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: OPS.gsearchBusy, onclick: runGlobalSearch }, OPS.gsearchBusy ? "Searching…" : "Search")
    ));
    addAlert(box, "error", OPS.gsearchErr ? errText(OPS.gsearchErr) : "");
    var g = OPS.gsearch;
    if (g) {
      if (!g.total) box.appendChild(h("p", { class: "hint", text: "No results for “" + OPS.gsearchQ + "”." }));
      else {
        var res = h("div", { class: "gsearch-results" });
        function grp(title, arr, renderItem) {
          if (!arr || !arr.length) return;
          res.appendChild(h("div", { class: "gsearch-title", text: title + " (" + arr.length + ")" }));
          arr.forEach(function (it) { res.appendChild(renderItem(it)); });
        }
        grp("People", g.people, function (p) {
          return h("button", { type: "button", class: "gsearch-item", onclick: function () { openPerson(p.type, p.id || p.key); } },
            h("b", { text: (p.name || p.phone || p.id) + " · " + typeLabel(p.type) }),
            h("span", { class: "small muted", text: [p.phone, p.email, p.id, (p.badges || []).join(" · ")].filter(Boolean).join(" · ") }));
        });
        grp("Orders", g.orders, function (o) {
          return h("button", { type: "button", class: "gsearch-item", onclick: function () { gotoOrderDetail(o.id); } },
            h("b", { text: o.id + " · " + o.status }),
            h("span", { class: "small muted", text: [o.customer, o.phone, o.store, taka(o.total)].filter(Boolean).join(" · ") }));
        });
        grp("Bookings", g.bookings, function (b) {
          return h("button", { type: "button", class: "gsearch-item", onclick: function () { gotoBookingDetail(b.id); } },
            h("b", { text: b.id + " · " + (b.kind || "booking") + " · " + b.status }),
            h("span", { class: "small muted", text: [b.customer, b.phone, taka(b.fare)].filter(Boolean).join(" · ") }));
        });
        grp("Products", g.products, function (p) {
          return h("button", { type: "button", class: "gsearch-item", onclick: function () { OPS.prodStatus = ""; OPS.products = null; OPS.prodErr = ""; gotoOpsSection("products"); } },
            h("b", { text: (p.name || p.nameBn || p.id) + " · " + (p.shopName || "") }),
            h("span", { class: "small muted", text: [p.merchantId, taka(p.price), p.status].filter(Boolean).join(" · ") }));
        });
        grp("Support tickets", g.tickets, function (t) {
          return h("button", { type: "button", class: "gsearch-item", onclick: function () { openSupportFor(t.id); } },
            h("b", { text: (t.subject || "Support ticket") + " · " + t.status }),
            h("span", { class: "small muted", text: [t.id, t.name, t.phone].filter(Boolean).join(" · ") }));
        });
        box.appendChild(res);
      }
    }
    return box;
  }

  /* --------------------------- people directory ---------------------------- */
  function peopleStatusQuickBar() {
    if (OPS.peopleType !== "rider" && OPS.peopleType !== "merchant") return null;
    if (!OPS.peopleStatusCounts) return null;
    var isRider = OPS.peopleType === "rider";
    var order = isRider
      ? [["all", "All"], ["pending_review", "Pending review"], ["needs_info", "Needs info"], ["online", "Online"], ["active", "Active"], ["suspended", "Suspended"], ["deleted", "Deleted"]]
      : [["all", "All"], ["pending_review", "Pending review"], ["needs_info", "Needs info"], ["active", "Active"], ["suspended", "Suspended"], ["deleted", "Deleted"]];
    var total = 0;
    Object.keys(OPS.peopleStatusCounts).forEach(function (k) { total += OPS.peopleStatusCounts[k] || 0; });
    var bar = h("div", { class: "qa-bar", role: "group", "aria-label": "Quick status filters" });
    order.forEach(function (s) {
      var n = s[0] === "all" ? total : (OPS.peopleStatusCounts[s[0]] || 0);
      if (s[0] !== "all" && !n) return;
      bar.appendChild(h("button", {
        type: "button", class: "qa-chip" + (OPS.peopleStatus === s[0] ? " on" : ""),
        "aria-pressed": OPS.peopleStatus === s[0] ? "true" : "false",
        onclick: function () {
          OPS.peopleStatus = s[0]; OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; render();
        }
      }, h("span", { text: s[1] }), h("span", { class: "qa-chip-n", text: String(n) })));
    });
    return bar;
  }
  function opsPeoplePanel() {
    var box = h("div", { class: "ops-panel" });
    if (OPS.personKey) return opsPersonDetail(box);
    box.appendChild(h("p", { class: "hint", text: "Every customer, rider and merchant in one place — open any profile to see orders, bookings, products, ledger, documents, reviews, activity and all admin controls." }));
    box.appendChild(globalSearchBox());
    var chips = h("div", { class: "filter-chips", role: "tablist", "aria-label": "Filter people by type" });
    [["all", "All people"], ["customer", "Customers"], ["rider", "Riders"], ["merchant", "Merchants"]].forEach(function (t) {
      var cnt = OPS.peopleCounts && OPS.peopleCounts[t[0]] !== undefined ? " (" + OPS.peopleCounts[t[0]] + ")" : "";
      chips.appendChild(h("button", { type: "button", class: "chip" + (OPS.peopleType === t[0] ? " on" : ""), role: "tab", "aria-selected": OPS.peopleType === t[0] ? "true" : "false", onclick: function () {
        OPS.peopleType = t[0]; OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; OPS.peopleStatusCounts = null; render();
      } }, t[1] + cnt));
    });
    box.appendChild(chips);
    var statusSel = h("select", { class: "input", "aria-label": "Account status", onchange: function (e) {
      OPS.peopleStatus = e.target.value; OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; render();
    } },
      h("option", { value: "all", text: "All statuses" }),
      h("option", { value: "active", text: "Active" }),
      h("option", { value: "online", text: "Online riders" }),
      h("option", { value: "suspended", text: "Suspended" }),
      h("option", { value: "deleted", text: "Deleted" }),
      h("option", { value: "pending_review", text: "Pending review" }),
      h("option", { value: "needs_info", text: "Needs info" }),
      h("option", { value: "approved", text: "Approved" }),
      h("option", { value: "rejected", text: "Rejected" })
    );
    statusSel.value = OPS.peopleStatus || "all";
    box.appendChild(h("div", { class: "ops-filters" },
      h("label", { class: "field" }, h("span", { text: "Search people" }),
        h("input", { id: "people-q", class: "input", type: "search", maxlength: "80", value: OPS.peopleQuery || "", placeholder: "Name, phone, email or ID", oninput: function (e) { OPS.peopleQuery = e.target.value; }, onkeydown: function (e) { if (e.key === "Enter") { OPS.people = null; OPS.peopleErr = ""; render(); } } })),
      h("label", { class: "field" }, h("span", { text: "Status" }), statusSel),
      h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; render(); } }, "Search"),
      h("button", { type: "button", class: "btn btn-sm", onclick: function () { OPS.peopleQuery = ""; OPS.peopleType = "all"; OPS.peopleStatus = "all"; OPS.people = null; OPS.peopleErr = ""; OPS.peopleBulkResult = null; render(); } }, "Reset"),
      exportButton("Export CSV", "people", { status: OPS.peopleStatus === "all" ? "" : OPS.peopleStatus, q: OPS.peopleQuery || "", peopleType: OPS.peopleType === "all" ? "" : OPS.peopleType })
    ));
    addAlert(box, "error", OPS.peopleErr ? errText(OPS.peopleErr) : "");
    if (OPS.peopleLimited) addAlert(box, "warn", "Some newer or older people may be missing from this scan because the daily server list quota is limited.");
    if (OPS.peopleType === "rider" || OPS.peopleType === "merchant") {
      var qaBar = peopleStatusQuickBar();
      if (qaBar) box.appendChild(qaBar);
    }
    if (OPS.loading === "people" || OPS.people === null) {
      if (!OPS.peopleErr) box.appendChild(spinner("Loading people…"));
      return box;
    }
    if (OPS.peopleBulkResult) {
      var br = OPS.peopleBulkResult;
      addAlert(box, br.failed ? "warn" : "ok", "Bulk " + br.action + ": " + br.succeeded + " succeeded" + (br.failed ? ", " + br.failed + " failed (" + (br.results || []).filter(function (x) { return !x.ok; }).map(function (x) { return (x.type || "") + " " + (x.id || "") + ": " + (x.error || "failed"); }).join("; ") + ")" : "") + ".");
    }
    if (!OPS.people.length) {
      box.appendChild(h("p", { class: "hint", text: "No people match these filters." }));
      return box;
    }
    /* bulk action toolbar */
    var bulk = h("div", { class: "bulk-bar" });
    bulk.appendChild(h("label", { class: "check-row bulk-all" },
      h("input", { type: "checkbox", id: "people-sel-all", "aria-label": "Select all listed people", onchange: function (e) {
        var on = !!e.target.checked;
        Array.prototype.forEach.call(document.querySelectorAll(".person-check"), function (c) { c.checked = on; });
      } }),
      h("span", { text: "Select all listed" })
    ));
    bulk.appendChild(h("input", { id: "people-bulk-reason", class: "input", type: "text", maxlength: "300", value: OPS.peopleBulkReason || "", placeholder: "Reason (required for suspend and delete)", oninput: function (e) { OPS.peopleBulkReason = e.target.value; } }));
    bulk.appendChild(h("input", { id: "people-bulk-confirm", class: "input", type: "text", maxlength: "40", value: OPS.peopleBulkConfirm || "", placeholder: "Type DELETE to confirm bulk delete", oninput: function (e) { OPS.peopleBulkConfirm = e.target.value; } }));
    [["suspend", "Suspend selected", "btn-danger"], ["activate", "Activate / restore selected", "btn-green"], ["delete", "Delete selected", "btn-danger"], ["approve", "Approve selected", "btn-primary"]].forEach(function (a) {
      bulk.appendChild(h("button", { type: "button", class: "btn btn-sm " + a[2], disabled: !!OPS.peopleBulkBusy, onclick: function () { runBulkPeople(a[0]); } }, OPS.peopleBulkBusy === a[0] ? "Working…" : a[1]));
    });
    box.appendChild(bulk);
    box.appendChild(h("p", { class: "hint", text: OPS.peopleTotal ? OPS.peopleTotal + " people found (showing up to 300)." : OPS.people.length + " people found (showing up to 300)." }));
    var list = h("div", { class: "ops-list people-list" });
    OPS.people.forEach(function (p) {
      var pid = p.id || p.key;
      var item = h("div", { class: "ops-item person-item" });
      item.appendChild(h("label", { class: "person-check-wrap" },
        h("input", { type: "checkbox", class: "person-check", "aria-label": "Select " + (p.name || pid), "data-type": p.type, "data-id": pid })
      ));
      item.appendChild(h("div", { class: "ops-item-main" },
        h("div", { class: "ops-item-title" }, h("b", { text: p.name || p.phone || pid }),
          h("span", { class: "ops-id", text: " " + typeLabel(p.type) + " · " + pid })),
        h("div", { class: "person-badges" }, (p.badges || []).map(function (b) { return peopleBadgePill(b); })),
        h("div", { class: "ops-item-sub", text: [p.phone, p.email, p.orders ? p.orders + " order(s)" : "", p.bookings ? p.bookings + " booking(s)" : "", p.lastAt ? "last " + fmtDate(p.lastAt) : ""].filter(Boolean).join(" · ") }),
        p.suspendedReason ? h("div", { class: "ops-item-sub", text: (p.deleted ? "Reason: " : "Suspended: ") + p.suspendedReason }) : null
      ));
      item.appendChild(h("div", { class: "ops-item-actions" },
        h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { openPerson(p.type, pid); } }, "Open profile")
      ));
      list.appendChild(item);
    });
    box.appendChild(list);
    return box;
  }

  async function runBulkPeople(action) {
    if (OPS.peopleBulkBusy) return;
    var items = Array.prototype.map.call(document.querySelectorAll(".person-check:checked"), function (c) {
      return { type: c.getAttribute("data-type"), id: c.getAttribute("data-id") };
    });
    if (!items.length) { OPS.error = "Select at least one person first."; OPS.notice = ""; render(); return; }
    OPS.peopleBulkReason = ctrlVal("people-bulk-reason");
    OPS.peopleBulkConfirm = ctrlVal("people-bulk-confirm");
    if ((action === "suspend" || action === "delete") && OPS.peopleBulkReason.length < 2) {
      OPS.error = "Write a reason for bulk " + action + "."; OPS.notice = ""; render(); return;
    }
    if (action === "delete" && OPS.peopleBulkConfirm.toUpperCase() !== "DELETE") {
      OPS.error = "Type DELETE in the bulk confirmation box to delete the selected accounts permanently."; OPS.notice = ""; render(); return;
    }
    OPS.peopleBulkBusy = action; OPS.error = ""; OPS.notice = ""; OPS.peopleBulkResult = null; render();
    var r = await opsApi("/v1/admin/ops/people/bulk", { method: "POST", body: { items: items, action: action, reason: OPS.peopleBulkReason, confirm: OPS.peopleBulkConfirm } });
    OPS.peopleBulkBusy = "";
    if (r.ok) {
      OPS.peopleBulkResult = r;
      OPS.peopleBulkReason = ""; OPS.peopleBulkConfirm = "";
      OPS.people = null; OPS.peopleErr = ""; OPS.dash = null;
      OPS.list = null; OPS.products = null; OPS.orders = null; OPS.bookings = null;
      opsNotice("ok", "Bulk " + action + " finished: " + (r.succeeded || 0) + " succeeded" + (r.failed ? ", " + r.failed + " failed." : "."));
      render(); return;
    }
    OPS.error = errText(r.error); render();
  }

  /* ----------------------------- person profile ---------------------------- */
  var PERSON_TABS = [
    ["overview", "Overview"], ["orders", "Orders"], ["bookings", "Bookings"], ["products", "Products"],
    ["ledger", "Ledger"], ["documents", "Documents & verification"], ["reviews", "Reviews"], ["activity", "Activity"], ["admin", "Admin actions"]
  ];
  function opsPersonDetail(box) {
    box.appendChild(h("button", { type: "button", class: "btn btn-sm", onclick: function () {
      navBack(navWith({ personKey: "", personType: "" }));
    } }, "← Back to people"));
    addAlert(box, "error", OPS.personErr ? errText(OPS.personErr) : "");
    if (OPS.loading === "person" || (!OPS.person && !OPS.personErr)) {
      if (!OPS.personErr) box.appendChild(spinner("Loading profile…"));
      return box;
    }
    if (!OPS.person) return box;
    var p = OPS.person.person || {};
    var id = p.id || p.key;
    var detail = OPS.person;
    var orderRows = detail.orderRows || p.orderRows || [];
    var bookingRows = detail.bookingRows || p.bookingRows || [];
    var products = detail.products || p.products || [];
    var reviews = detail.reviews || p.reviews || [];
    var timeline = detail.timeline || p.timeline || [];
    var ledger = detail.ledger || p.ledger || { balance: 0, entries: [] };
    var store = detail.store || p.store || null;
    var override = detail.override || p.override || null;

    box.appendChild(h("div", { class: "ops-detail-head person-head" },
      h("div", null,
        h("div", { class: "eyebrow", text: typeLabel(p.type) + " profile" }),
        h("h3", { text: (p.name || p.phone || id) + (p.phone ? " · " + p.phone : "") })
      ),
      h("div", { class: "person-badges" }, (p.badges || []).map(function (b) { return peopleBadgePill(b); }))
    ));
    if (p.deleted) {
      addAlert(box, "warn", typeLabel(p.type) + " account is permanently deleted" + (p.suspendedReason ? " — " + p.suspendedReason : "") + ". " +
        (p.type === "customer" ? "Past orders and bookings are kept as financial history. Reactivate / restore from Admin actions." : "Snapshot kept for restore: products, store state and commission override can be brought back from Admin actions."));
    } else if (p.suspendedReason) {
      addAlert(box, "warn", "Suspended — " + p.suspendedReason + (p.suspendedAt ? " (" + fmtDate(p.suspendedAt) + ")" : "") + ". Login and app access are blocked on the server.");
    }

    var layout = h("div", { class: "person-layout" });
    /* left summary (desktop) */
    var summary = h("aside", { class: "person-summary" });
    var scard = h("div", { class: "person-card person-idcard" });
    scard.appendChild(h("span", { class: "person-avatar pa-" + personTypeColor(p.type), "aria-hidden": "true" }, String(p.name || typeLabel(p.type)).slice(0, 2).toUpperCase()));
    scard.appendChild(h("div", { class: "person-idcopy" },
      h("b", { text: p.name || "—" }),
      h("span", { class: "small muted", text: typeLabel(p.type) + " · " + id })
    ));
    var kv = h("dl", { class: "ops-dl person-kv" });
    function row(k, v) { if (v === undefined || v === null || v === "") return; kv.appendChild(h("dt", { text: k })); kv.appendChild(h("dd", { text: String(v) })); }
    row("Phone", p.phone || "—");
    row("Email", p.email || "—");
    if (p.type === "customer") {
      row("Orders", String(p.orders || 0));
      row("Bookings", String(p.bookings || 0));
      row("Profile", p.hasProfile ? "Saved profile" : "No saved profile");
      row("Devices", String(p.devices || (p.notifyKeys || []).length || 0));
      row("Last active", p.lastAt ? fmtDate(p.lastAt) : "—");
    } else {
      if (p.application) row("Application", (APP_STATUS[p.application.status] ? APP_STATUS[p.application.status][1] : p.application.status) || "—");
      if (p.type === "merchant" && store) row("Store", (store.status || "open") + (store.prepMinutes ? " · prep " + store.prepMinutes + " min" : ""));
      if (p.type === "rider") row("Rider", detail.online || p.online ? "Online" : "Offline");
      if (p.active) row("Active task", p.active.id + " · " + p.active.status);
      row("Ledger balance", taka(ledger.balance || 0));
      if (override) row("Commission override", (override.riderPct !== null && override.riderPct !== undefined ? "rider " + override.riderPct + "%" : "") + (override.merchantPct !== null && override.merchantPct !== undefined ? " merchant " + override.merchantPct + "%" : ""));
      row("Last update", p.lastAt ? fmtDate(p.lastAt) : "—");
      if (p.deleted && p.deletedAt) row("Deleted", fmtDate(p.deletedAt) + (p.deletedBy ? " · " + p.deletedBy : ""));
    }
    scard.appendChild(kv);
    scard.appendChild(h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn btn-sm btn-primary", onclick: function () { OPS.personTab = "admin"; OPS.notice = ""; OPS.error = ""; render(); } }, "Admin actions"),
      exportButton("Export CSV", "people", { q: id })
    ));
    summary.appendChild(scard);
    layout.appendChild(summary);

    /* right main with tabs */
    var main = h("div", { class: "person-main" });
    var tabs = h("div", { class: "person-tabs", role: "tablist", "aria-label": "Profile sections" });
    PERSON_TABS.forEach(function (t) {
      var count = "";
      if (t[0] === "orders") count = " (" + orderRows.length + ")";
      else if (t[0] === "bookings") count = " (" + bookingRows.length + ")";
      else if (t[0] === "products") count = " (" + products.length + ")";
      else if (t[0] === "reviews") count = " (" + reviews.length + ")";
      tabs.appendChild(h("button", { type: "button", class: "ptab" + (OPS.personTab === t[0] ? " on" : ""), role: "tab", "aria-selected": OPS.personTab === t[0] ? "true" : "false", onclick: function () { OPS.personTab = t[0]; OPS.notice = ""; OPS.error = ""; render(); } }, t[1] + count));
    });
    main.appendChild(tabs);
    var tabBox = h("div", { class: "person-tabbox" });
    if (OPS.personTab === "orders") tabBox.appendChild(personOrdersTab(p, orderRows));
    else if (OPS.personTab === "bookings") tabBox.appendChild(personBookingsTab(p, bookingRows));
    else if (OPS.personTab === "products") tabBox.appendChild(personProductsTab(p, products));
    else if (OPS.personTab === "ledger") tabBox.appendChild(personLedgerTab(p, ledger));
    else if (OPS.personTab === "documents") tabBox.appendChild(personDocumentsTab(p, detail));
    else if (OPS.personTab === "reviews") tabBox.appendChild(personReviewsTab(p, reviews));
    else if (OPS.personTab === "activity") tabBox.appendChild(personActivityTab(p, timeline));
    else if (OPS.personTab === "admin") tabBox.appendChild(personAdminTab(p, detail));
    else tabBox.appendChild(personOverviewTab(p, detail));
    main.appendChild(tabBox);
    layout.appendChild(main);
    box.appendChild(layout);
    box.appendChild(personActionBar(p));
    return box;
  }

  function personActionBar(p) {
    var bar = h("div", { class: "person-bar", role: "toolbar", "aria-label": "Profile quick actions" });
    function jump(tab, label, cls) {
      return h("button", { type: "button", class: "btn btn-sm " + (cls || ""), onclick: function () { OPS.personTab = tab; OPS.notice = ""; OPS.error = ""; render(); } }, label);
    }
    bar.appendChild(jump("admin", "Edit"));
    bar.appendChild(jump("admin", "Message"));
    if (p.deleted) {
      if (p.type === "customer") {
        bar.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.personBusy, onclick: function () { personAccountAction("activate"); } }, OPS.personBusy === "activate" ? "Restoring…" : "Restore"));
      } else {
        bar.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.personBusy, onclick: personRestorePartner }, OPS.personBusy === "restore" ? "Restoring…" : "Restore"));
      }
    } else if (p.status === "suspended") {
      bar.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.personBusy, onclick: function () { personAccountAction("activate"); } }, OPS.personBusy === "activate" ? "Working…" : "Reactivate"));
    } else {
      bar.appendChild(jump("admin", "Suspend", "btn-danger"));
    }
    return bar;
  }

  function personTabTitle(title, hint) {
    return h("div", { class: "person-tabhead" }, h("h4", { text: title }), hint ? h("p", { class: "hint", text: hint }) : null);
  }

  function personOverviewTab(p, detail) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Overview"));
    var grid = h("div", { class: "grid-2" });
    if (p.type === "customer") {
      grid.appendChild(opsMiniStat("Delivery orders", String(p.orders || 0), "Kept for accounting even after deletion"));
      grid.appendChild(opsMiniStat("Ride / parcel bookings", String(p.bookings || 0), "Kept for accounting even after deletion"));
      grid.appendChild(opsMiniStat("Profile requests", String((p.profileRequests || []).length), "Pending or decided profile edits"));
      grid.appendChild(opsMiniStat("Notification devices", String((p.notifyKeys || []).length), (p.notes || []).length + " admin note(s)"));
    } else {
      var st = p.type === "merchant" && detail.store ? detail.store : null;
      grid.appendChild(opsMiniStat("Application", p.application && APP_STATUS[p.application.status] ? APP_STATUS[p.application.status][1] : (p.appStatus || "—"), p.application && p.application.reviewNote ? p.application.reviewNote : "Reviewed by admin"));
      grid.appendChild(opsMiniStat("Ledger balance", taka((detail.ledger && detail.ledger.balance) || 0), "Earnings, payouts, commissions, adjustments"));
      if (p.type === "merchant") grid.appendChild(opsMiniStat("Store status", st ? (st.status || "open") : "—", st ? [st.prepMinutes ? "prep " + st.prepMinutes + " min" : "", st.note || "", st.openHours || ""].filter(Boolean).join(" · ") || "No notice" : ""));
      else grid.appendChild(opsMiniStat("Rider presence", detail.online ? "Online" : "Offline", detail.active ? "Active " + detail.active.id + " · " + detail.active.status : "No active task"));
      grid.appendChild(opsMiniStat("Documents / verification", p.application && p.application.verification && p.application.verification.face ? p.application.verification.face.status : "Not reviewed", (p.application && (p.application.issues || []).length) ? (p.application.issues || []).length + " issue(s)" : "No open issues"));
    }
    box.appendChild(grid);

    if (p.type === "customer") {
      var keyBox = h("div", { class: "ops-sub" }, h("h4", { text: "Linked identities" }));
      var chips = h("div", { class: "chip-row" });
      (p.keys || []).concat(p.key ? [p.key] : []).filter(function (v, i, arr) { return v && arr.indexOf(v) === i; }).forEach(function (k) { chips.appendChild(h("span", { class: "pill", text: k })); });
      keyBox.appendChild(chips);
      var profKeys = Object.keys(p.profiles || {});
      if (profKeys.length) {
        var pl = h("div", { class: "ops-list mt-2" });
        profKeys.forEach(function (pk) {
          var prof = p.profiles[pk] || {};
          pl.appendChild(h("div", { class: "ops-item" }, h("div", { class: "ops-item-main" },
            h("div", { class: "ops-item-title" }, h("b", { text: prof.name || "—" })),
            h("div", { class: "ops-item-sub", text: [pk, prof.phone, prof.email, prof.updatedAt ? fmtDate(prof.updatedAt) : ""].filter(Boolean).join(" · ") })
          )));
        });
        keyBox.appendChild(pl);
      } else keyBox.appendChild(h("p", { class: "hint", text: "No saved profile copy — this record comes from order or booking history." }));
      box.appendChild(keyBox);
      var reqs = p.profileRequests || [];
      if (reqs.length) {
        var rb = h("div", { class: "ops-sub" }, h("h4", { text: "Profile change requests (" + reqs.length + ")" }));
        var rlist = h("div", { class: "ops-list" });
        reqs.forEach(function (rq) {
          rlist.appendChild(h("div", { class: "ops-item" }, h("div", { class: "ops-item-main" },
            h("div", { class: "ops-item-title" }, h("b", { text: rq.id || "Profile request" }), " ", peopleBadgePill(rq.status || "pending")),
            h("div", { class: "ops-item-sub", text: [rq.requestedAt ? fmtDate(rq.requestedAt) : "", rq.note || "", JSON.stringify(rq.changes || {}).slice(0, 160)].filter(Boolean).join(" · ") })
          )));
        });
        rb.appendChild(rlist);
        rb.appendChild(h("button", { type: "button", class: "btn btn-sm mt-2", onclick: function () { gotoOpsSection("profileReqs"); } }, "Open profile changes workspace"));
        box.appendChild(rb);
      }
      var notes = p.notes || [];
      var nb = h("div", { class: "ops-sub" }, h("h4", { text: "Admin notes (" + notes.length + ")" }));
      if (!notes.length) nb.appendChild(h("p", { class: "hint", text: "No notes yet — edit, message, compensation and account actions add notes here." }));
      else {
        var nl = h("div", { class: "ops-list" });
        notes.slice().reverse().forEach(function (n) {
          nl.appendChild(h("div", { class: "ops-item" }, h("div", { class: "ops-item-main" },
            h("div", { class: "ops-item-title" }, h("b", { text: n.title || n.kind || "Note" })),
            h("div", { class: "ops-item-sub", text: [fmtDate(n.at), n.by || "", n.text || ""].filter(Boolean).join(" · ") })
          )));
        });
        nb.appendChild(nl);
      }
      box.appendChild(nb);
    } else {
      var app = p.application || {};
      var d = app.data || {};
      var info = h("div", { class: "ops-sub" }, h("h4", { text: "Profile details" }));
      var dl = h("dl", { class: "ops-dl" });
      function kvv(k, v) { if (v === undefined || v === null || v === "") return; dl.appendChild(h("dt", { text: k })); dl.appendChild(h("dd", { text: String(v) })); }
      if (p.type === "rider") {
        kvv("Full name", d.fullName); kvv("Phone", d.phone); kvv("Email", d.email);
        kvv("Vehicle", [d.vehicleType, d.vehicleModel, d.vehicleReg].filter(Boolean).join(" · "));
        kvv("Licence number", d.licenceNumber); kvv("NID number", d.nidNumber);
      } else {
        kvv("Shop name", d.shopName); kvv("Owner name", d.ownerName); kvv("Phone", d.phone); kvv("Email", d.email);
        kvv("Category", d.category); kvv("Trade licence", d.tradeLicenceNo); kvv("NID number", d.nidNumber);
      }
      var addr = d.presentAddress ? [d.presentAddress.line, d.presentAddress.areaId].filter(Boolean).join(", ") : "";
      kvv("Present address", addr);
      var paddr = d.permanentAddress ? [d.permanentAddress.line, d.permanentAddress.areaId].filter(Boolean).join(", ") : "";
      kvv("Permanent address", paddr);
      if (d.account) kvv("Payout account", [d.account.method, d.account.name, d.account.number, d.account.bankName].filter(Boolean).join(" · "));
      kvv("Notes", d.notes);
      info.appendChild(dl);
      if (p.type === "merchant" && detail.store) {
        var s2 = detail.store;
        info.appendChild(h("div", { class: "note-box mt-2" }, h("p", { class: "small", text: "Store now: " + (s2.status || "open") + (s2.prepMinutes ? " · prep " + s2.prepMinutes + " min" : "") + (s2.note ? " · " + s2.note : "") + (s2.openHours ? " · hours " + s2.openHours : "") })));
      }
      if (detail.active) {
        info.appendChild(h("div", { class: "note-box mt-2" }, h("p", { class: "small", text: "Active task: " + detail.active.id + " (" + (detail.active.kind || "order") + ") · " + detail.active.status + (detail.active.total ? " · " + taka(detail.active.total) : "") + (detail.active.customer ? " · " + detail.active.customer : "") })));
      }
      box.appendChild(info);
      if (detail.override) {
        box.appendChild(h("div", { class: "ops-sub" }, h("h4", { text: "Commission override" }),
          h("p", { class: "hint", text: "Rider: " + (detail.override.riderPct !== null && detail.override.riderPct !== undefined ? detail.override.riderPct + "%" : "global default") + " · Merchant: " + (detail.override.merchantPct !== null && detail.override.merchantPct !== undefined ? detail.override.merchantPct + "%" : "global default") + (detail.override.note ? " · " + detail.override.note : "") })));
      }
    }
    return box;
  }

  function personOrdersTab(p, orderRows) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Orders (" + orderRows.length + ")", "Newest orders linked to this profile. Open orders can be cancelled by an admin with a reason; both the customer and rider are notified."));
    if (!orderRows.length) { box.appendChild(h("p", { class: "hint", text: "No orders linked to this profile yet." })); return box; }
    var list = h("div", { class: "ops-list" });
    orderRows.forEach(function (o) {
      var item = h("div", { class: "ops-item" });
      item.appendChild(h("div", { class: "ops-item-main" },
        h("div", { class: "ops-item-title" }, h("b", { text: o.storeName || "Order" }), h("span", { class: "ops-id", text: " #" + o.id })),
        h("div", { class: "ops-item-sub", text: [o.service, o.status, o.merchantStatus ? "store: " + opsMerchantStatusText(o.merchantStatus) : "", taka(o.total), o.payment || "cash", o.customer, o.phone, fmtDate(o.createdAt)].filter(Boolean).join(" · ") })
      ));
      item.appendChild(opsStatusPill(o.status, ORDER_STATUS));
      if (["searching", "accepted", "arrived"].indexOf(o.status) >= 0) {
        item.appendChild(h("div", { class: "ops-item-actions" },
          h("input", { class: "input", id: "person-ord-reason-" + o.id, type: "text", maxlength: "200", placeholder: "Cancel reason (shown to customer and rider)" }),
          h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.personBusy, onclick: function () { personCancelOrder(o.id); } }, OPS.personBusy === "ordcancel:" + o.id ? "Cancelling…" : "Cancel order")
        ));
      }
      list.appendChild(item);
    });
    box.appendChild(list);
    return box;
  }

  function personBookingsTab(p, bookingRows) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Bookings (" + bookingRows.length + ")", "Ride and parcel bookings linked to this profile. Active bookings can be cancelled by an admin with a reason."));
    if (!bookingRows.length) { box.appendChild(h("p", { class: "hint", text: "No bookings linked to this profile yet." })); return box; }
    var list = h("div", { class: "ops-list" });
    bookingRows.forEach(function (b) {
      var item = h("div", { class: "ops-item" });
      item.appendChild(h("div", { class: "ops-item-main" },
        h("div", { class: "ops-item-title" }, h("b", { text: (b.kind === "ride" ? "Ride" : "Parcel") + " · " + serviceText(b.service) }), h("span", { class: "ops-id", text: " #" + b.id })),
        h("div", { class: "ops-item-sub", text: [b.status, taka(b.fare), b.customer, b.phone, b.pickup ? "from " + b.pickup : "", b.drop ? "to " + b.drop : "", fmtDate(b.createdAt)].filter(Boolean).join(" · ") })
      ));
      item.appendChild(opsStatusPill(b.status, BOOKING_STATUS));
      if (["searching", "accepted", "arrived", "in_progress"].indexOf(b.status) >= 0) {
        item.appendChild(h("div", { class: "ops-item-actions" },
          h("input", { class: "input", id: "person-bk-reason-" + b.id, type: "text", maxlength: "200", placeholder: "Cancel reason (shown to customer and rider)" }),
          h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.personBusy, onclick: function () { personCancelBooking(b.id); } }, OPS.personBusy === "bkcancel:" + b.id ? "Cancelling…" : "Cancel booking")
        ));
      }
      list.appendChild(item);
    });
    box.appendChild(list);
    return box;
  }

  function personProductsTab(p, products) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Products (" + products.length + ")"));
    if (p.type !== "merchant") { box.appendChild(h("p", { class: "hint", text: "Products belong to merchant shops. This profile is a " + typeLabel(p.type).toLowerCase() + "." })); return box; }
    if (!products.length) { box.appendChild(h("p", { class: "hint", text: "No products in this shop yet." })); return box; }
    var list = h("div", { class: "ops-list" });
    products.forEach(function (pr) {
      var row = h("div", { class: "ops-item ops-prod" });
      row.appendChild(pr.imageUrl ? h("img", { class: "ops-thumb", src: pr.imageUrl, alt: pr.name, loading: "lazy" }) : h("span", { class: "ops-thumb ops-thumb-empty", text: "🖼️" }));
      row.appendChild(h("div", { class: "ops-item-main" },
        h("div", { class: "ops-item-title" }, h("b", { text: pr.name || pr.nameBn || pr.id }), " ", h("span", { class: "ops-id", text: taka(pr.price || 0) + " · " + (pr.category || "") }), " ", peopleBadgePill(pr.status || "pending")),
        h("div", { class: "ops-item-sub", text: [pr.id, pr.unit || "", pr.rejectReason ? "Rejected: " + pr.rejectReason : "", fmtDate(pr.updatedAt)].filter(Boolean).join(" · ") })
      ));
      if (pr.status !== "approved") row.appendChild(h("div", { class: "ops-item-actions" },
        h("input", { class: "input", id: "person-prod-note-" + pr.id, type: "text", maxlength: "200", placeholder: "Review note (required to reject)" }),
        h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.personBusy, onclick: function () { personProductDecision(pr.id, "approve"); } }, "Approve"),
        h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.personBusy, onclick: function () { personProductDecision(pr.id, "reject"); } }, "Reject")
      ));
      row.appendChild(h("div", { class: "ops-item-actions" },
        h("input", { class: "input", id: "person-prod-del-note-" + pr.id, type: "text", maxlength: "200", placeholder: "Delete reason (required)" }),
        h("input", { class: "input", id: "person-prod-del-confirm-" + pr.id, type: "text", maxlength: "20", placeholder: "Type " + pr.id + " to confirm delete" }),
        h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.personBusy, onclick: function () { personProductDelete(pr.id); } }, OPS.personBusy === "proddelete:" + pr.id ? "Deleting…" : "Delete product")
      ));
      list.appendChild(row);
    });
    box.appendChild(list);
    return box;
  }

  function personLedgerTab(p, ledger) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Ledger & payments", "Money ledger for earnings, payouts, commissions, fees and manual adjustments."));
    if (p.type === "customer") { box.appendChild(h("p", { class: "hint", text: "Customers do not have a partner ledger. Cash payments are recorded on orders and bookings." })); return box; }
    if (p.deleted) { box.appendChild(h("p", { class: "hint", text: "This account is deleted — restore it first to view and manage the ledger." })); return box; }
    var led = ledger || { balance: 0, entries: [] };
    box.appendChild(h("div", { class: "ops-balance" }, h("span", { text: "Current balance" }), h("b", { text: taka(led.balance) })));
    box.appendChild(h("div", { class: "row mt-2" }, exportButton("Export ledger CSV", "ledger", { partnerId: p.id })));
    box.appendChild(h("div", { class: "ops-led-form mt-3" },
      h("select", { id: "person-led-type", class: "input", "aria-label": "Entry type" },
        h("option", { value: "earning", text: "Earning (+)" }),
        h("option", { value: "payout", text: "Payout (−)" }),
        h("option", { value: "commission", text: "Commission (−)" }),
        h("option", { value: "fee", text: "Fee (−)" }),
        h("option", { value: "adjustment", text: "Adjustment (+/−)" })
      ),
      h("input", { id: "person-led-amount", class: "input", type: "number", min: "1", max: "1000000", inputmode: "numeric", placeholder: "Amount (৳)" }),
      h("input", { id: "person-led-title", class: "input", type: "text", maxlength: "80", placeholder: "Title (e.g. Order #123)" }),
      h("input", { id: "person-led-ref", class: "input", type: "text", maxlength: "60", placeholder: "Reference / TrxID" }),
      h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.personBusy, onclick: function () { personAddLedger(p.id); } }, OPS.personBusy === "ledger" ? "Adding…" : "Add entry")
    ));
    if (!(led.entries || []).length) box.appendChild(h("p", { class: "hint", text: "No ledger entries yet." }));
    else {
      var list = h("div", { class: "ops-list" });
      led.entries.forEach(function (e) {
        list.appendChild(h("div", { class: "ops-item" },
          h("div", { class: "ops-item-main" },
            h("div", { class: "ops-item-title" }, h("b", { text: e.title || e.type })),
            h("div", { class: "ops-item-sub", text: [fmtDate(e.at), e.type, e.ref, e.note, e.by].filter(Boolean).join(" · ") })
          ),
          h("span", { class: "ops-amount " + (e.amount < 0 ? "neg" : "pos"), text: (e.amount > 0 ? "+" : "") + taka(e.amount) })
        ));
      });
      box.appendChild(list);
    }
    return box;
  }

  function personDocumentsTab(p, detail) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Documents & verification"));
    if (p.type === "customer") {
      box.appendChild(h("p", { class: "hint", text: "Customer accounts use phone OTP, email or Google identity rather than uploaded KYC documents. Linked identities and saved profile copies are listed below." }));
      var kb = h("div", { class: "ops-sub" }, h("h4", { text: "Identities" }));
      var chips = h("div", { class: "chip-row" });
      (p.keys || []).forEach(function (k) { chips.appendChild(h("span", { class: "pill", text: k })); });
      kb.appendChild(chips);
      box.appendChild(kb);
      return box;
    }
    var app = p.application || {};
    var d = app.data || {};
    var ver = app.verification || {};
    var vGrid = h("div", { class: "grid-2" });
    vGrid.appendChild(opsMiniStat("Face / selfie verification", ver.face && ver.face.status ? ver.face.status : (app.faceCheck || "manual_review"), ver.face && ver.face.note ? ver.face.note : "Manual review in admin console"));
    vGrid.appendChild(opsMiniStat("Documents", ver.documents && ver.documents.status ? ver.documents.status : "pending", ver.documents && ver.documents.note ? ver.documents.note : "NID, licence and shop documents"));
    box.appendChild(vGrid);
    var issues = app.issues || [];
    if (issues.length) {
      var ib = h("div", { class: "ops-sub" }, h("h4", { text: "Open issues (" + issues.length + ")" }), h("ul", { class: "ops-ul" }, issues.map(function (it) { return h("li", { text: issueText(it) }); })));
      box.appendChild(ib);
    }
    var photoFields = [["nidFront", "NID front"], ["nidBack", "NID back"], ["licencePhoto", "Licence"], ["vehiclePhoto", "Vehicle"], ["selfiePhoto", "Selfie"], ["tradeLicencePhoto", "Trade licence"]];
    if (d.selfiePhoto && !photoFields.some(function (x) { return x[0] === "selfiePhoto"; })) photoFields.push(["selfiePhoto", "Selfie"]);
    var pics = [];
    photoFields.forEach(function (x) { if (d[x[0]]) pics.push([x[0], x[1], d[x[0]]]); });
    (d.shopPhotos || []).forEach(function (id, i) { pics.push(["shopPhoto" + i, "Shop photo " + (i + 1), id]); });
    var media = pics.map(function (x) { var im = mediaImg(x[2], x[1]); return im ? h("figure", { class: "ops-fig" }, im, h("figcaption", { text: x[1] })) : null; }).filter(Boolean);
    if (media.length) {
      var gal = h("div", { class: "ops-gallery" });
      media.forEach(function (m) { gal.appendChild(m); });
      box.appendChild(gal);
    } else box.appendChild(h("p", { class: "hint", text: "No uploaded documents are attached to this profile." }));
    if (!p.deleted) {
      var vb = h("div", { class: "ops-sub" }, h("h4", { text: "Verification decision" }));
      vb.appendChild(h("p", { class: "hint", text: "Approve to mark documents and face check verified manually. Approving a clean application also approves the partner. Reject requires a note explaining what to fix." }));
      vb.appendChild(h("label", { class: "field" }, h("span", { text: "Verification note" }),
        h("input", { id: "person-verify-note", class: "input", type: "text", maxlength: "240", placeholder: "e.g. NID and selfie match — verified in person" })));
      vb.appendChild(h("div", { class: "row mt-2" },
        h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.personBusy, onclick: function () { personVerifySubmit("approve"); } }, "Approve verification"),
        h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.personBusy, onclick: function () { personVerifySubmit("reject"); } }, "Reject verification")
      ));
      box.appendChild(vb);
    }
    return box;
  }

  function personReviewsTab(p, reviews) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Reviews (" + reviews.length + ")"));
    if (!reviews.length) { box.appendChild(h("p", { class: "hint", text: "No product or store reviews are linked to this profile yet." })); return box; }
    var list = h("div", { class: "ops-list" });
    reviews.forEach(function (rv) {
      list.appendChild(h("div", { class: "ops-item ops-review" },
        h("div", { class: "ops-item-main" },
          h("div", { class: "ops-item-title" }, h("b", { text: rv.productName || rv.productId || "Review" }), " ", h("span", { "aria-label": rv.stars + " stars", text: "★★★★★".slice(0, rv.stars || 0) + "☆☆☆☆☆".slice(0, 5 - (rv.stars || 0)) }), " ", peopleBadgePill(rv.status || "pending")),
          h("div", { class: "ops-item-sub", text: [rv.customerName, rv.orderId ? "order " + rv.orderId : "", fmtDate(rv.createdAt)].filter(Boolean).join(" · ") }),
          rv.text ? h("div", { class: "ops-item-sub", text: "“" + rv.text + "”" }) : null,
          rv.rejectReason ? h("div", { class: "ops-item-sub", text: "Rejected: " + rv.rejectReason }) : null
        )
      ));
    });
    box.appendChild(list);
    return box;
  }

  function personActivityTab(p, timeline) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Activity & audit", "Most recent admin actions, order and booking updates, ledger entries and notes for this profile."));
    if (!timeline.length) { box.appendChild(h("p", { class: "hint", text: "No activity recorded yet." })); return box; }
    var list = h("div", { class: "ops-hist" });
    timeline.slice().forEach(function (ev) {
      list.appendChild(h("div", { class: "ops-hist-row" },
        h("b", { text: fmtDate(ev.at) }),
        h("span", { text: " · " + (ev.kind ? "[" + ev.kind + "] " : "") + (ev.title || "") + (ev.by ? " · " + ev.by : "") + (ev.detail ? " — " + ev.detail : "") })
      ));
    });
    box.appendChild(list);
    return box;
  }

  function personAdminTab(p, detail) {
    var box = h("div", { class: "person-tab" });
    box.appendChild(personTabTitle("Admin actions", "Every change is checked and enforced on the server and recorded in the audit log. Sensitive actions need a reason and typed confirmation, and the account is notified in the app."));

    if (p.deleted) {
      var rb = h("div", { class: "ops-sub" }, h("h4", { text: "Restore deleted account" }));
      if (p.type === "customer") {
        rb.appendChild(h("p", { class: "hint", text: "Reactivating restores saved profile copies and pending profile requests from the deletion snapshot and lifts the login and ordering block." }));
        rb.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.personBusy, onclick: function () { personAccountAction("activate"); } }, OPS.personBusy === "activate" ? "Restoring…" : "Restore customer account"));
      } else {
        rb.appendChild(h("p", { class: "hint", text: "Restoring recreates the partner application, login indexes, products, store state and commission override from the deletion snapshot." }));
        rb.appendChild(h("label", { class: "field" }, h("span", { text: "Restore reason (optional)" }),
          h("input", { id: "person-restore-reason", class: "input", type: "text", maxlength: "200", placeholder: "e.g. Restored after owner appeal" })));
        rb.appendChild(h("button", { type: "button", class: "btn btn-sm btn-green mt-2", disabled: !!OPS.personBusy, onclick: personRestorePartner }, OPS.personBusy === "restore" ? "Restoring…" : "Restore partner account"));
      }
      box.appendChild(rb);
      return box;
    }

    /* ---------- edit profile ---------- */
    var eb = h("div", { class: "ops-sub" }, h("h4", { text: "Edit profile details" }));
    eb.appendChild(h("p", { class: "hint", text: "Changes update the live account on the server. Changing phone or email needs an explanation because old identity history stays linked to the account." }));
    var eg = h("div", { class: "grid-2" });
    if (p.type === "customer") {
      eg.appendChild(h("label", { class: "field" }, h("span", { text: "Name" }), h("input", { id: "person-edit-name", class: "input", type: "text", maxlength: "60", value: p.name || "" })));
      eg.appendChild(h("label", { class: "field" }, h("span", { text: "Phone" }), h("input", { id: "person-edit-phone", class: "input", type: "text", maxlength: "20", value: p.phone || "", placeholder: "+8801…" })));
      eg.appendChild(h("label", { class: "field" }, h("span", { text: "Email" }), h("input", { id: "person-edit-email", class: "input", type: "email", maxlength: "120", value: p.email || "" })));
    } else {
      var d = (p.application && p.application.data) || {};
      if (p.type === "rider") {
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Full name" }), h("input", { id: "person-edit-fullName", class: "input", type: "text", maxlength: "60", value: d.fullName || "" })));
      } else {
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Shop name" }), h("input", { id: "person-edit-shopName", class: "input", type: "text", maxlength: "80", value: d.shopName || "" })));
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Owner name" }), h("input", { id: "person-edit-ownerName", class: "input", type: "text", maxlength: "60", value: d.ownerName || "" })));
      }
      eg.appendChild(h("label", { class: "field" }, h("span", { text: "Phone" }), h("input", { id: "person-edit-phone", class: "input", type: "text", maxlength: "20", value: d.phone || "" })));
      eg.appendChild(h("label", { class: "field" }, h("span", { text: "Email" }), h("input", { id: "person-edit-email", class: "input", type: "email", maxlength: "120", value: d.email || "" })));
      eg.appendChild(h("label", { class: "field" }, h("span", { text: "NID number" }), h("input", { id: "person-edit-nidNumber", class: "input", type: "text", maxlength: "30", value: d.nidNumber || "" })));
      if (p.type === "rider") {
        var vsel = h("select", { id: "person-edit-vehicleType", class: "input" }, [["bike", "Bike"], ["cng", "CNG"], ["car", "Car"], ["bicycle", "Bicycle"]].map(function (v) { return h("option", { value: v[0], text: v[1] }); }));
        vsel.value = d.vehicleType || "bike";
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Vehicle type" }), vsel));
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Vehicle model" }), h("input", { id: "person-edit-vehicleModel", class: "input", type: "text", maxlength: "60", value: d.vehicleModel || "" })));
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Vehicle registration" }), h("input", { id: "person-edit-vehicleReg", class: "input", type: "text", maxlength: "40", value: d.vehicleReg || "" })));
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Licence number" }), h("input", { id: "person-edit-licenceNumber", class: "input", type: "text", maxlength: "40", value: d.licenceNumber || "" })));
      } else {
        var cats = (detail.fees && detail.fees.merchant && detail.fees.merchant.categories) || [{ id: "food", nameEn: "Food" }, { id: "grocery", nameEn: "Grocery" }, { id: "shop", nameEn: "Shop" }, { id: "pharmacy", nameEn: "Pharmacy" }];
        var csel = h("select", { id: "person-edit-category", class: "input" }, cats.map(function (c) { return h("option", { value: c.id, text: c.nameEn || c.id }); }));
        csel.value = d.category || (cats[0] && cats[0].id) || "grocery";
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Category" }), csel));
        eg.appendChild(h("label", { class: "field" }, h("span", { text: "Trade licence number" }), h("input", { id: "person-edit-tradeLicenceNo", class: "input", type: "text", maxlength: "40", value: d.tradeLicenceNo || "" })));
      }
    }
    eb.appendChild(eg);
    eb.appendChild(h("label", { class: "field" }, h("span", { text: "Change note (required when phone or email changes)" }),
      h("input", { id: "person-edit-note", class: "input", type: "text", maxlength: "200", placeholder: "e.g. Verified new number with owner on call" })));
    eb.appendChild(h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.personBusy, onclick: personEditSubmit }, OPS.personBusy === "edit" ? "Saving…" : "Save profile changes")
    ));
    box.appendChild(eb);

    /* ---------- account control ---------- */
    var ab = h("div", { class: "ops-sub" }, h("h4", { text: "Account control" }));
    var suspended = p.status === "suspended";
    ab.appendChild(h("p", { class: "hint", text: p.type === "customer"
      ? "Suspend blocks login, OTP, ordering, bookings and support on the server. Permanent delete removes saved profiles and pending profile requests while keeping past orders, bookings and a restore snapshot."
      : "Suspend blocks partner login and portal access" + (p.type === "rider" ? " and forces the rider offline." : ".") + " Permanent delete removes the partner record and shop products while keeping a restore snapshot, past orders and ledger." }));
    ab.appendChild(h("label", { class: "field" }, h("span", { text: "Reason (required for suspend and delete)" }),
      h("input", { id: "person-reason", class: "input", type: "text", maxlength: "300", placeholder: "e.g. Repeated policy violation" })));
    ab.appendChild(h("label", { class: "field" }, h("span", { text: "Type to confirm" }),
      h("input", { id: "person-confirm", class: "input", type: "text", maxlength: "80", placeholder: p.type === "customer" ? "Type DELETE, the phone number or an identity key" : "Type the partner ID " + p.id + " to confirm" })));
    ab.appendChild(h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.personBusy || suspended, onclick: function () { personAccountAction("suspend"); } }, OPS.personBusy === "suspend" ? "Suspending…" : "Suspend account"),
      h("button", { type: "button", class: "btn btn-sm btn-green", disabled: !!OPS.personBusy || !suspended, onclick: function () { personAccountAction("activate"); } }, OPS.personBusy === "activate" ? "Working…" : "Reactivate account"),
      h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.personBusy, onclick: function () { personAccountAction("delete"); } }, OPS.personBusy === "delete" ? "Deleting…" : "Delete permanently")
    ));
    box.appendChild(ab);

    /* ---------- notifications ---------- */
    var nb = h("div", { class: "ops-sub" }, h("h4", { text: "Message / notification" }));
    nb.appendChild(h("p", { class: "hint", text: p.type === "customer"
      ? "Sends an in-app inbox message and push notification to every device registered by this customer, and saves a copy in their admin notes."
      : "Sends an in-app message to the partner (rider push notification when a device is registered) and saves it in the application history." }));
    nb.appendChild(h("label", { class: "field" }, h("span", { text: "Title" }), h("input", { id: "person-notify-title", class: "input", type: "text", maxlength: "80", placeholder: "e.g. Action needed on your account" })));
    nb.appendChild(h("label", { class: "field" }, h("span", { text: "Message" }), h("input", { id: "person-notify-text", class: "input", type: "text", maxlength: "400", placeholder: "Write the message the account holder will see" })));
    var nrow = h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.personBusy, onclick: personNotifySubmit }, OPS.personBusy === "notify" ? "Sending…" : "Send message")
    );
    if (p.type === "customer") nrow.appendChild(h("button", { type: "button", class: "btn btn-sm", disabled: !!OPS.personBusy, onclick: personResetDevices }, OPS.personBusy === "resetdevices" ? "Resetting…" : "Reset device notifications"));
    nb.appendChild(nrow);
    if (p.type === "customer") nb.appendChild(h("p", { class: "hint", text: "Reset device notifications clears saved push registrations for this customer so they re-register on next app open. Current devices: " + ((p.notifyKeys || []).length) + "." }));
    box.appendChild(nb);

    /* ---------- customer compensation note ---------- */
    if (p.type === "customer") {
      var cb = h("div", { class: "ops-sub" }, h("h4", { text: "Refund / compensation note" }));
      cb.appendChild(h("p", { class: "hint", text: "Records a promised refund or compensation in the customer's admin notes and activity timeline. Cash remains the only live payment method — actual money is settled offline." }));
      var cg = h("div", { class: "grid-2" });
      cg.appendChild(h("label", { class: "field" }, h("span", { text: "Amount (৳, optional)" }), h("input", { id: "person-comp-amount", class: "input", type: "number", min: "0", max: "1000000", step: "1", inputmode: "numeric" })));
      cg.appendChild(h("label", { class: "field" }, h("span", { text: "Note (required)" }), h("input", { id: "person-comp-note", class: "input", type: "text", maxlength: "400", placeholder: "e.g. Late delivery — ৳50 bKash refund sent" })));
      cb.appendChild(cg);
      cb.appendChild(h("div", { class: "row mt-2" }, h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.personBusy, onclick: personNoteSubmit }, OPS.personBusy === "note" ? "Saving…" : "Add compensation note")));
      box.appendChild(cb);
    }

    /* ---------- merchant store controls ---------- */
    if (p.type === "merchant") {
      var sb = h("div", { class: "ops-sub" }, h("h4", { text: "Store controls" }));
      sb.appendChild(h("p", { class: "hint", text: "Control whether customers can order from this shop right now, plus prep time, notice and opening hours. Enforced by the server for new orders." }));
      var ss = h("select", { id: "person-store-action", class: "input" },
        h("option", { value: "open", text: "Open (clear pause/busy/closed)" }),
        h("option", { value: "pause", text: "Pause for minutes" }),
        h("option", { value: "busy", text: "Busy for minutes" }),
        h("option", { value: "tomorrow", text: "Closed until tomorrow 06:00" }),
        h("option", { value: "closed", text: "Closed (store closed)" }),
        h("option", { value: "update", text: "Update details only" })
      );
      var sg = h("div", { class: "grid-2" });
      sg.appendChild(h("label", { class: "field" }, h("span", { text: "Store action" }), ss));
      sg.appendChild(h("label", { class: "field" }, h("span", { text: "Minutes (pause 5–240, busy 5–60)" }), h("input", { id: "person-store-minutes", class: "input", type: "number", min: "5", max: "240", inputmode: "numeric" })));
      sg.appendChild(h("label", { class: "field" }, h("span", { text: "Prep time (minutes)" }), h("input", { id: "person-store-prep", class: "input", type: "number", min: "5", max: "180", inputmode: "numeric", value: detail.store && detail.store.prepMinutes ? String(detail.store.prepMinutes) : "20" })));
      sg.appendChild(h("label", { class: "field" }, h("span", { text: "Open hours text" }), h("input", { id: "person-store-hours", class: "input", type: "text", maxlength: "80", value: (detail.store && detail.store.openHours) || "", placeholder: "e.g. 8:00 AM – 11:00 PM" })));
      sb.appendChild(sg);
      sb.appendChild(h("label", { class: "field" }, h("span", { text: "Store notice for customers" }), h("input", { id: "person-store-note", class: "input", type: "text", maxlength: "120", value: (detail.store && detail.store.note) || "", placeholder: "e.g. Kitchen is very busy today" })));
      sb.appendChild(h("div", { class: "row mt-2" }, h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.personBusy, onclick: personStoreSubmit }, OPS.personBusy === "store" ? "Saving…" : "Save store state")));
      box.appendChild(sb);
    }

    /* ---------- commission override ---------- */
    if (p.type === "merchant" || p.type === "rider") {
      var ov = detail.override || {};
      var cmb = h("div", { class: "ops-sub" }, h("h4", { text: "Commission override" }));
      cmb.appendChild(h("p", { class: "hint", text: "Override the global fee schedule for this partner only. Leave a field empty to use the global default. Applies to new orders, bookings and rider payouts. Type CONFIRM to save." }));
      if (p.type === "rider") cmb.appendChild(h("label", { class: "field" }, h("span", { text: "Rider commission % (global default shown by Fees)" }), h("input", { id: "person-comm-rider", class: "input", type: "number", min: "0", max: "40", step: "0.01", value: ov.riderPct !== undefined && ov.riderPct !== null ? String(ov.riderPct) : "" })));
      if (p.type === "merchant") cmb.appendChild(h("label", { class: "field" }, h("span", { text: "Merchant commission % (overrides category rate for all products)" }), h("input", { id: "person-comm-merchant", class: "input", type: "number", min: "0", max: "40", step: "0.01", value: ov.merchantPct !== undefined && ov.merchantPct !== null ? String(ov.merchantPct) : "" })));
      cmb.appendChild(h("label", { class: "field" }, h("span", { text: "Note" }), h("input", { id: "person-comm-note", class: "input", type: "text", maxlength: "200", value: ov.note || "", placeholder: "e.g. Pilot rate agreed with partner" })));
      cmb.appendChild(h("label", { class: "field" }, h("span", { text: "Confirmation" }), h("input", { id: "person-comm-confirm", class: "input", type: "text", maxlength: "20", placeholder: "Type CONFIRM" })));
      cmb.appendChild(h("div", { class: "row mt-2" }, h("button", { type: "button", class: "btn btn-sm btn-primary", disabled: !!OPS.personBusy, onclick: personCommissionSubmit }, OPS.personBusy === "commission" ? "Saving…" : "Save commission override")));
      box.appendChild(cmb);
    }

    /* ---------- rider force offline / unassign ---------- */
    if (p.type === "rider") {
      var ub = h("div", { class: "ops-sub" }, h("h4", { text: "Rider dispatch controls" }));
      ub.appendChild(h("p", { class: "hint", text: "Forces the rider offline, releases their active order or booking back to dispatch for reassignment, and clears the active task lock." }));
      ub.appendChild(h("label", { class: "field" }, h("span", { text: "Type rider ID " + p.id + " to confirm" }),
        h("input", { id: "person-unassign-confirm", class: "input", type: "text", maxlength: "20", placeholder: p.id })));
      ub.appendChild(h("div", { class: "row mt-2" },
        h("button", { type: "button", class: "btn btn-sm btn-danger", disabled: !!OPS.personBusy, onclick: personUnassign }, OPS.personBusy === "unassign" ? "Releasing…" : "Force offline & release active task"),
        h("button", { type: "button", class: "btn btn-sm", onclick: function () { gotoOpsSection("orders"); } }, "Open Orders to assign / reassign")
      ));
      box.appendChild(ub);
    }
    return box;
  }

  /* -------------------------- person profile actions ----------------------- */
  function personKeysOf(p) {
    var keys = (p.keys || []).slice();
    if (p.key && keys.indexOf(p.key) === -1) keys.push(p.key);
    return keys;
  }
  async function personAccountAction(action) {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    var reason = ctrlVal("person-reason");
    var confirm = ctrlVal("person-confirm");
    if (action === "suspend" || action === "delete") {
      if (reason.length < 2) {
        OPS.error = action === "suspend" ? "Write a reason to suspend this account." : "Write a reason to delete this account permanently.";
        OPS.notice = ""; render(); return;
      }
      if (p.type === "customer") {
        var okC = confirm.length >= 1 && ["DELETE", String(p.phone || "").toUpperCase(), String(p.key || p.id || "").toUpperCase()].indexOf(confirm.toUpperCase()) >= 0;
        if (!okC) { OPS.error = "Type DELETE, the phone number or the account identity key to confirm."; OPS.notice = ""; render(); return; }
      } else if (confirm.toUpperCase() !== String(p.id || "").toUpperCase()) {
        OPS.error = "Type the partner ID " + (p.id || "") + " to confirm."; OPS.notice = ""; render(); return;
      }
    }
    OPS.personBusy = action; OPS.error = ""; OPS.notice = ""; render();
    var r;
    if (p.type === "customer") {
      r = await opsApi("/v1/admin/ops/customers/account", { method: "POST", body: {
        keys: personKeysOf(p), phone: p.phone || "", name: p.name || "", email: p.email || "", action: action, reason: reason, confirm: confirm
      } });
    } else {
      r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(p.id) + "/account", { method: "POST", body: { action: action, reason: reason, confirm: confirm } });
    }
    OPS.personBusy = "";
    if (r.ok) {
      OPS.people = null; OPS.peopleErr = ""; OPS.dash = null; OPS.list = null; OPS.overview = null; OPS.settings = null; OPS.settingsErr = "";
      if (action === "delete") {
        opsNotice("ok", p.type === "customer"
          ? "Customer account permanently deleted. Login and ordering are blocked, profiles were snapshotted for restore and past orders/bookings stay as financial history."
          : "Partner account permanently deleted. Snapshot kept for restore, login is blocked and shop products were removed; past orders and ledger stay for records.");
        OPS.personKey = ""; OPS.person = null; OPS.personType = ""; OPS.personTab = "overview"; replaceNav(); render(); return;
      }
      opsNotice("ok", action === "suspend" ? "Account suspended on the server and the account holder was notified in the app." : "Account reactivated on the server.");
      render(); loadOpsPerson(p.type, p.id || p.key); return;
    }
    OPS.error = errText(r.error); render();
  }
  async function personRestorePartner() {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    OPS.personBusy = "restore"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(p.id) + "/restore", { method: "POST", body: { reason: ctrlVal("person-restore-reason") } });
    OPS.personBusy = "";
    if (r.ok) {
      opsNotice("ok", "Partner account restored" + (r.restoredProducts ? " with " + r.restoredProducts + " product(s)" : "") + ". Login and portal access work again.");
      OPS.people = null; OPS.peopleErr = ""; OPS.list = null; OPS.dash = null; OPS.products = null;
      render(); loadOpsPerson(p.type, p.id); return;
    }
    OPS.error = errText(r.error); render();
  }
  async function personEditSubmit() {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    var note = ctrlVal("person-edit-note");
    var phoneNew = ctrlVal("person-edit-phone");
    var emailNew = ctrlVal("person-edit-email");
    var oldPhone = p.type === "customer" ? (p.phone || "") : String((p.application && p.application.data && p.application.data.phone) || "");
    var oldEmail = p.type === "customer" ? (p.email || "") : String((p.application && p.application.data && p.application.data.email) || "");
    if ((phoneNew !== oldPhone || emailNew.toLowerCase() !== oldEmail.toLowerCase()) && note.length < 2) {
      OPS.error = "Add a change note explaining why the phone or email is changing (old identity history stays linked).";
      OPS.notice = ""; render(); return;
    }
    var body, url;
    if (p.type === "customer") {
      body = { keys: personKeysOf(p), profile: { name: ctrlVal("person-edit-name"), phone: phoneNew, email: emailNew }, note: note };
      url = "/v1/admin/ops/customers/edit";
    } else {
      var data = { phone: phoneNew, email: emailNew, nidNumber: ctrlVal("person-edit-nidNumber"), notes: undefined };
      if (p.type === "rider") {
        data.fullName = ctrlVal("person-edit-fullName");
        data.vehicleType = ctrlVal("person-edit-vehicleType");
        data.vehicleModel = ctrlVal("person-edit-vehicleModel");
        data.vehicleReg = ctrlVal("person-edit-vehicleReg");
        data.licenceNumber = ctrlVal("person-edit-licenceNumber");
      } else {
        data.shopName = ctrlVal("person-edit-shopName");
        data.ownerName = ctrlVal("person-edit-ownerName");
        data.category = ctrlVal("person-edit-category");
        data.tradeLicenceNo = ctrlVal("person-edit-tradeLicenceNo");
      }
      body = { data: data, note: note };
      url = "/v1/admin/ops/partners/" + encodeURIComponent(p.id) + "/edit";
    }
    OPS.personBusy = "edit"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi(url, { method: "POST", body: body });
    OPS.personBusy = "";
    if (r.ok) {
      opsNotice("ok", "Profile details updated and written to the audit log.");
      OPS.people = null; OPS.peopleErr = ""; OPS.customers = null; OPS.detail = null; OPS.product = null;
      var nextKey = (p.type === "customer" && r.customer && r.customer.key) ? r.customer.key : (p.id || p.key);
      OPS.personKey = nextKey;
      replaceNav();
      render(); loadOpsPerson(p.type, nextKey); return;
    }
    OPS.error = r.error === "phone_in_use" ? "That phone number already belongs to another account." : r.error === "email_in_use" ? "That email already belongs to another account." : r.error === "note_required" ? "Add a change note explaining the phone or email change." : errText(r.error);
    render();
  }
  async function personNotifySubmit() {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    var title = ctrlVal("person-notify-title");
    var text = ctrlVal("person-notify-text");
    if (title.length < 2) { OPS.error = "Write a notification title."; OPS.notice = ""; render(); return; }
    if (text.length < 2) { OPS.error = "Write the message text."; OPS.notice = ""; render(); return; }
    var body = p.type === "customer" ? { keys: personKeysOf(p), phone: p.phone || "", title: title, text: text } : { type: p.type, id: p.id, title: title, text: text };
    var url = p.type === "customer" ? "/v1/admin/ops/customers/notify" : "/v1/admin/ops/people/notify";
    OPS.personBusy = "notify"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi(url, { method: "POST", body: body });
    OPS.personBusy = "";
    if (r.ok) {
      var dev = p.type === "customer" ? (r.devices || 0) : (r.delivered ? 1 : 0);
      opsNotice("ok", "Message saved" + (r.delivered ? " and delivered to " + r.delivered + " device/channel(s)." : " — no registered push device received a push right now; the in-app record is saved."));
      render(); loadOpsPerson(p.type, p.id || p.key); return;
    }
    OPS.error = errText(r.error); render();
  }
  async function personResetDevices() {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    OPS.personBusy = "resetdevices"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/customers/notify/reset", { method: "POST", body: { keys: personKeysOf(p), phone: p.phone || "" } });
    OPS.personBusy = "";
    if (r.ok) { opsNotice("ok", "Device notifications reset — cleared " + (r.reset || 0) + " saved registration(s). The customer can register again on next app open."); render(); loadOpsPerson("customer", p.key || p.id); return; }
    OPS.error = errText(r.error); render();
  }
  async function personNoteSubmit() {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    var note = ctrlVal("person-comp-note");
    var amount = ctrlVal("person-comp-amount");
    if (note.length < 2) { OPS.error = "Write the refund / compensation note."; OPS.notice = ""; render(); return; }
    OPS.personBusy = "note"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/customers/note", { method: "POST", body: { keys: personKeysOf(p), phone: p.phone || "", amount: amount ? Number(amount) : 0, note: note } });
    OPS.personBusy = "";
    if (r.ok) { opsNotice("ok", "Refund / compensation note saved to the customer's notes and activity."); render(); loadOpsPerson("customer", p.key || p.id); return; }
    OPS.error = errText(r.error); render();
  }
  async function personStoreSubmit() {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    var action = ctrlVal("person-store-action") || "update";
    var minutes = ctrlVal("person-store-minutes");
    var prep = ctrlVal("person-store-prep");
    var body = { action: action };
    if (minutes !== "") body.minutes = Number(minutes);
    if (prep !== "") body.prepMinutes = Number(prep);
    body.note = ctrlVal("person-store-note");
    body.openHours = ctrlVal("person-store-hours");
    OPS.personBusy = "store"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(p.id) + "/store", { method: "POST", body: body });
    OPS.personBusy = "";
    if (r.ok) { opsNotice("ok", "Store state updated: " + ((r.store && r.store.status) || action) + "."); OPS.people = null; OPS.list = null; OPS.dash = null; render(); loadOpsPerson("merchant", p.id); return; }
    OPS.error = errText(r.error); render();
  }
  async function personCommissionSubmit() {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    var confirm = ctrlVal("person-comm-confirm");
    var rv = ctrlVal("person-comm-rider");
    var mv = ctrlVal("person-comm-merchant");
    if (confirm.toUpperCase() !== "CONFIRM") { OPS.error = "Type CONFIRM to change the commission override."; OPS.notice = ""; render(); return; }
    var body = { confirm: "CONFIRM", note: ctrlVal("person-comm-note") };
    if (p.type === "rider") body.riderPct = rv === "" ? null : Number(rv);
    else body.merchantPct = mv === "" ? null : Number(mv);
    if (p.type === "rider" && body.riderPct !== null && !(body.riderPct >= 0 && body.riderPct <= 40)) { OPS.error = "Rider commission must be between 0 and 40 percent."; render(); return; }
    if (p.type === "merchant" && body.merchantPct !== null && !(body.merchantPct >= 0 && body.merchantPct <= 40)) { OPS.error = "Merchant commission must be between 0 and 40 percent."; render(); return; }
    OPS.personBusy = "commission"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(p.id) + "/commission", { method: "POST", body: body });
    OPS.personBusy = "";
    if (r.ok) { opsNotice("ok", "Commission override saved for this partner. Global fees are unchanged."); OPS.people = null; OPS.list = null; render(); loadOpsPerson(p.type, p.id); return; }
    OPS.error = errText(r.error); render();
  }
  async function personVerifySubmit(decision) {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    var note = ctrlVal("person-verify-note");
    if (decision === "reject" && note.length < 2) { OPS.error = "Write a note explaining why verification is rejected."; OPS.notice = ""; render(); return; }
    OPS.personBusy = "verify"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(p.id) + "/verify", { method: "POST", body: { decision: decision, note: note } });
    OPS.personBusy = "";
    if (r.ok) {
      opsNotice("ok", decision === "approve" ? "Documents and face verification approved manually." + (r.approvedApp ? " Application approved." : "") : "Verification rejected with note.");
      OPS.people = null; OPS.list = null; OPS.detail = null; OPS.dash = null;
      render(); loadOpsPerson(p.type, p.id); return;
    }
    OPS.error = errText(r.error); render();
  }
  async function personUnassign() {
    if (OPS.personBusy || !OPS.person) return;
    var p = OPS.person.person || {};
    var confirm = ctrlVal("person-unassign-confirm");
    if (confirm.toUpperCase() !== String(p.id || "").toUpperCase()) { OPS.error = "Type the rider ID " + (p.id || "") + " to confirm."; OPS.notice = ""; render(); return; }
    OPS.personBusy = "unassign"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(p.id) + "/unassign", { method: "POST", body: { confirm: confirm } });
    OPS.personBusy = "";
    if (r.ok) {
      opsNotice("ok", "Rider forced offline" + (r.releasedId ? "; active task " + r.releasedId + " released back to dispatch." : "; no active task to release."));
      OPS.people = null; OPS.orders = null; OPS.bookings = null; OPS.riders = null; OPS.dash = null; OPS.list = null;
      render(); loadOpsPerson("rider", p.id); return;
    }
    OPS.error = errText(r.error); render();
  }
  async function personAddLedger(partnerId) {
    if (OPS.personBusy) return;
    var amount = ctrlVal("person-led-amount");
    if (!(Number(amount) > 0)) { OPS.error = "Enter a valid amount."; OPS.notice = ""; render(); return; }
    var body = { type: ctrlVal("person-led-type") || "earning", amount: Number(amount), title: ctrlVal("person-led-title"), ref: ctrlVal("person-led-ref") };
    OPS.personBusy = "ledger"; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/partners/" + encodeURIComponent(partnerId) + "/ledger", { method: "POST", body: body });
    OPS.personBusy = "";
    if (r.ok) { opsNotice("ok", "Ledger entry added. New balance " + taka(r.balance) + "."); OPS.detail = null; OPS.dash = null; render(); loadOpsPerson(OPS.personType, OPS.personKey); return; }
    OPS.error = errText(r.error); render();
  }
  async function personCancelOrder(id) {
    if (OPS.personBusy) return;
    var reason = ctrlVal("person-ord-reason-" + id);
    if (reason.length < 2) { OPS.error = "Write a reason to cancel this order."; OPS.notice = ""; render(); return; }
    OPS.personBusy = "ordcancel:" + id; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/orders/" + encodeURIComponent(id) + "/cancel", { method: "POST", body: { reason: reason } });
    OPS.personBusy = "";
    if (r.ok) {
      opsNotice("ok", "Order " + id + " cancelled; the rider and customer were notified.");
      OPS.orders = null; OPS.ordersErr = ""; OPS.ordersStats = null; OPS.bookings = null; OPS.dash = null; OPS.people = null;
      render(); loadOpsPerson(OPS.personType, OPS.personKey); return;
    }
    OPS.error = errText(r.error); render();
  }
  async function personCancelBooking(id) {
    if (OPS.personBusy) return;
    var reason = ctrlVal("person-bk-reason-" + id);
    if (reason.length < 2) { OPS.error = "Write a reason to cancel this booking."; OPS.notice = ""; render(); return; }
    OPS.personBusy = "bkcancel:" + id; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/bookings/" + encodeURIComponent(id) + "/cancel", { method: "POST", body: { reason: reason } });
    OPS.personBusy = "";
    if (r.ok) {
      opsNotice("ok", "Booking " + id + " cancelled; the customer was notified.");
      OPS.bookings = null; OPS.bookingsErr = ""; OPS.bookingsStats = null; OPS.orders = null; OPS.dash = null; OPS.people = null;
      render(); loadOpsPerson(OPS.personType, OPS.personKey); return;
    }
    OPS.error = errText(r.error); render();
  }
  async function personProductDecision(id, decision) {
    if (OPS.personBusy) return;
    var note = ctrlVal("person-prod-note-" + id);
    if (decision === "reject" && note.length < 2) { OPS.error = "Write a reason to reject this product."; OPS.notice = ""; render(); return; }
    OPS.personBusy = "product:" + id; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/products/" + encodeURIComponent(id) + "/decision", { method: "POST", body: { decision: decision, note: note } });
    OPS.personBusy = "";
    if (r.ok) {
      opsNotice("ok", "Product " + (decision === "approve" ? "approved" : "rejected") + ".");
      OPS.products = null; OPS.prodErr = ""; OPS.dash = null; OPS.people = null; OPS.detail = null;
      render(); loadOpsPerson(OPS.personType, OPS.personKey); return;
    }
    OPS.error = errText(r.error); render();
  }
  async function personProductDelete(id) {
    if (OPS.personBusy) return;
    var reason = ctrlVal("person-prod-del-note-" + id);
    var confirm = ctrlVal("person-prod-del-confirm-" + id);
    if (reason.length < 2) { OPS.error = "Write a reason to delete this product."; OPS.notice = ""; render(); return; }
    if (confirm.toUpperCase() !== String(id).toUpperCase()) { OPS.error = "Type the product ID " + id + " to confirm deletion."; OPS.notice = ""; render(); return; }
    OPS.personBusy = "proddelete:" + id; OPS.error = ""; OPS.notice = ""; render();
    var r = await opsApi("/v1/admin/ops/products/" + encodeURIComponent(id) + "/delete", { method: "POST", body: { reason: reason, confirm: confirm } });
    OPS.personBusy = "";
    if (r.ok) {
      opsNotice("ok", "Product " + id + " deleted permanently.");
      OPS.products = null; OPS.prodErr = ""; OPS.dash = null; OPS.people = null; OPS.detail = null;
      render(); loadOpsPerson(OPS.personType, OPS.personKey); return;
    }
    OPS.error = errText(r.error); render();
  }

  function renderOps() {
    var sec = h("section", { class: "card ops-card" });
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
    else if (OPS.tab === "delivery") sec.appendChild(opsDeliveryPanel());
    else if (OPS.tab === "coupons") sec.appendChild(opsCouponsPanel());
    else if (OPS.tab === "payouts") sec.appendChild(opsPayoutsPanel());
    else if (OPS.tab === "profileReqs") sec.appendChild(opsProfileReqsPanel());
    else if (OPS.tab === "control") sec.appendChild(opsControlPanel());
    else if (OPS.tab === "payments") sec.appendChild(opsPaymentsPanel());
    else if (OPS.tab === "customers") sec.appendChild(opsCustomersPanel());
    else if (OPS.tab === "people") sec.appendChild(opsPeoplePanel());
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
      delivery: ["ডেলিভারি চার্জ", "Delivery charges"],
      coupons: ["কুপন", "Coupons"],
      payouts: ["পেআউট", "Payouts"],
      profileReqs: ["প্রোফাইল পরিবর্তন", "Profile changes"],
      support: ["সাপোর্ট", "Support"],
      fees: ["চার্জ", "Fees"],
      control: ["প্ল্যাটফর্ম কন্ট্রোল", "Platform control"],
      payments: ["পেমেন্ট", "Payments"],
      customers: ["কাস্টমার", "Customers"],
      people: ["সব প্রোফাইল", "People"],
      audit: ["অডিট লগ", "Audit log"],
      security: ["নিরাপত্তা ও অ্যাকাউন্ট", "Security & account"],
      more: ["সেটিংস", "Settings"]
    };
    var m = map[tab] || map.overview;
    return L(m[0], m[1]);
  }
  function sectionSubtitle(tab) {
    var map = {
      overview: "",
      partners: "Review rider and merchant applications and record a decision.",
      products: "Approve or reject merchant products before they go public.",
      reviews: "Moderate customer product reviews before they appear publicly.",
      orders: "Track delivery orders, assign riders, message customers and cancel with a reason.",
      bookings: "Rides and parcel bookings across the platform.",
      delivery: "Food delivery, parcel delivery and district-wise charges for all 64 districts.",
      coupons: "Create and manage offer codes for the app, website and checkout.",
      payouts: "Review merchant and rider payout requests.",
      profileReqs: "Approve or reject profile edit requests from customers, merchants and riders.",
      support: "Reply to customer support tickets and update their status.",
      fees: "Set commission rates, payout fees and limits.",
      control: "Feature flags, maintenance, notice, support contacts and delivery pricing.",
      payments: "Cash on delivery, payment methods and gateway settings.",
      customers: "Find customers, review their history, suspend or permanently delete accounts.",
      people: "Every customer, rider and merchant in one place — profile details, orders, bookings, products, ledger, documents, reviews, activity and admin controls.",
      audit: "Recent security and operations actions.",
      security: "Session, trusted device and account security.",
      more: "Settings, reports, current status, CSV exports, security and display controls."
    };
    return map[tab] || map.overview;
  }
  function roleLabel(role) {
    if (!role) return "—";
    if (role === "super_admin") return "Super admin";
    return String(role).replace(/_/g, " ").replace(/^./, function (c) { return c.toUpperCase(); });
  }

  /* ------------------------- account security panel ----------------------- */
  function secBusy() { return S.busy === "sec" || OPS.secLoading; }
  function secBlock(title, desc, children) {
    var box = h("section", { class: "card sec-block" });
    box.appendChild(h("div", { class: "sec-block-head" },
      h("h3", { text: title }),
      desc ? h("p", { class: "hint", text: desc }) : null
    ));
    (children || []).forEach(function (c) { if (c) box.appendChild(c); });
    return box;
  }
  async function secCall(path, opts) {
    var r = await opsApi(path, { method: (opts && opts.method) || "POST", body: opts && opts.body });
    if (r.ok && r.admin) S.admin = r.admin;
    return r;
  }
  async function addPasskeyOnDevice() {
    if (secBusy()) return;
    var labelEl = $("sec-passkey-label");
    var label = String(labelEl ? labelEl.value : "").trim() || "New device";
    S.busy = "sec"; OPS.secErr = ""; OPS.secNotice = ""; render();
    try {
      var optRes = await apiOrThrow("/v1/admin/security/passkeys/options", { method: "POST", body: {}, token: S.token });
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
      var verify = await secCall("/v1/admin/security/passkeys/verify", {
        body: {
          challengeId: optRes.challengeId,
          label: label,
          credential: { id: cred.id, clientDataJSON: bufToB64u(resp.clientDataJSON), attestationObject: bufToB64u(resp.attestationObject), transports: transports }
        }
      });
      S.busy = "";
      if (!verify.ok) { OPS.secErr = errText(verify.error || "server_error"); render(); return; }
      OPS.sec = verify;
      OPS.secNotice = L("নতুন passkey যোগ হয়েছে: ", "New passkey added: ") + label;
      render();
    } catch (e) {
      S.busy = "";
      OPS.secErr = errText(e && e.code ? e.code : "server_error");
      render();
    }
  }
  async function removePasskey(id, label) {
    if (secBusy()) return;
    if (!confirm(L("এই passkey মুছে ফেলবেন? ফোন হারালে বা বিক্রি করলে এটা করুন।", "Remove this passkey? Do this if the phone was lost or sold."))) return;
    S.busy = "sec"; OPS.secErr = ""; OPS.secNotice = ""; render();
    var r = await secCall("/v1/admin/security/passkeys/remove", { body: { id: id } });
    S.busy = "";
    if (!r.ok) { OPS.secErr = errText(r.error || "server_error"); render(); return; }
    OPS.sec = r;
    OPS.secNotice = L("Passkey মুছে ফেলা হয়েছে: ", "Passkey removed: ") + (label || "Passkey");
    render();
  }
  async function createSetupLink() {
    if (secBusy()) return;
    S.busy = "sec"; OPS.secErr = ""; OPS.secNotice = ""; render();
    var r = await secCall("/v1/admin/security/setup-code", { body: {} });
    S.busy = "";
    if (!r.ok) { OPS.secErr = errText(r.error || "server_error"); render(); return; }
    OPS.secSetupLink = r;
    OPS.secNotice = L("একটিমাত্র সেটআপ লিংক তৈরি হয়েছে — নতুন ফোনে খুলুন।", "One-time setup link created — open it on the new phone.");
    render();
  }
  async function showTotpSecret() {
    if (secBusy()) return;
    S.busy = "sec"; OPS.secErr = ""; render();
    var r = await secCall("/v1/admin/security/totp", { method: "GET" });
    S.busy = "";
    if (!r.ok) { OPS.secErr = errText(r.error || "server_error"); render(); return; }
    OPS.secTotp = r;
    render();
  }
  async function startTotpReset() {
    if (secBusy()) return;
    if (!confirm(L("নতুন Authenticator সিক্রেট তৈরি করবেন? যাচাই শেষ হলে পুরনো ফোনের কোড কাজ করা বন্ধ হয়ে যাবে। পুরনো ফোন অক্ষত থাকবে।", "Create a new Authenticator secret? After verification, codes on the old phone stop working. The old phone stays intact."))) return;
    S.busy = "sec"; OPS.secErr = ""; render();
    var r = await secCall("/v1/admin/security/totp/reset/start", { body: {} });
    S.busy = "";
    if (!r.ok) { OPS.secErr = errText(r.error || "server_error"); render(); return; }
    OPS.secReset = r;
    OPS.secTotp = null;
    render();
  }
  async function verifyTotpReset() {
    if (secBusy() || !OPS.secReset) return;
    var el = $("reset-code");
    var code = String(el ? el.value : "").replace(/\D/g, "");
    if (!/^\d{6}$/.test(code)) { OPS.secErr = L("৬ সংখ্যার কোড লিখুন।", "Enter the 6-digit code."); render(); return; }
    S.busy = "sec"; OPS.secErr = ""; render();
    var r = await secCall("/v1/admin/security/totp/reset/verify", { body: { code: code } });
    S.busy = "";
    if (!r.ok) { OPS.secErr = errText(r.error || "server_error"); render(); return; }
    OPS.sec = r;
    OPS.secReset = null;
    OPS.secTotp = null;
    OPS.secNotice = L("Authenticator রিসেট সম্পন্ন — পুরনো ফোনের কোড এখন কাজ করবে না।", "Authenticator reset complete — codes on the old phone no longer work.");
    render();
  }
  function cancelTotpReset() {
    OPS.secReset = null; OPS.secErr = ""; render();
  }
  async function generateRecoveryCodes() {
    if (secBusy()) return;
    if (!confirm(L("নতুন রিকভারি কোড তৈরি করবেন? পুরনো কোডগুলো কাজ করা বন্ধ হয়ে যাবে।", "Generate new recovery codes? The old codes will stop working."))) return;
    S.busy = "sec"; OPS.secErr = ""; render();
    var r = await secCall("/v1/admin/security/recovery/generate", { body: {} });
    S.busy = "";
    if (!r.ok) { OPS.secErr = errText(r.error || "server_error"); render(); return; }
    OPS.secCodes = r;
    OPS.secNotice = L("নতুন রিকভারি কোড তৈরি হয়েছে — এখনই সংরক্ষণ করুন।", "New recovery codes created — save them now.");
    render();
  }
  async function lockOtherSessions() {
    if (secBusy()) return;
    if (!confirm(L("অন্য সব সেশন লক করবেন? অন্য ফোন/কম্পিউটার থেকে লগআউট হবে এবং সব বিশ্বস্ত ডিভাইস মুছে যাবে। এই ডিভাইস চলতে থাকবে।", "Lock all other sessions? Other phones/computers will be signed out and all trusted devices cleared. This device stays signed in."))) return;
    S.busy = "sec"; OPS.secErr = ""; render();
    var r = await secCall("/v1/admin/security/sessions/revoke", { body: {} });
    S.busy = "";
    if (!r.ok) { OPS.secErr = errText(r.error || "server_error"); render(); return; }
    if (S.deviceToken) clearDeviceLocal();
    S.trustedUntil = 0;
    OPS.secNotice = L("সেশন লক করা হয়েছে (", "Sessions locked (") + (r.revokedSessions || 0) + L(") এবং বিশ্বস্ত ডিভাইস মুছে ফেলা হয়েছে (", " ), trusted devices cleared (") + (r.trustedDevices || 0) + ").";
    await loadOpsSecurity();
    await loadAudit();
    render();
  }

  function qrBox(uri, altText) {
    var box = h("div", { class: "qr-box" });
    var svg = qrSvg(uri);
    if (svg) box.appendChild(svg);
    else box.appendChild(h("p", { class: "hint", text: L("QR দেখা যাচ্ছে না — নিচের সিক্রেট কপি করে হাতে লিখুন।", "QR unavailable — copy the secret below and enter it manually.") }));
    if (altText) box.appendChild(h("p", { class: "hint", text: altText }));
    return box;
  }
  function codeList(codes, key) {
    var box = h("div", { class: "code-box" });
    var grid = h("div", { class: "code-grid" });
    codes.forEach(function (c) { grid.appendChild(h("code", { class: "code-item", text: c })); });
    box.appendChild(grid);
    box.appendChild(h("div", { class: "row mt-2" },
      copyButton(codes.join("\n"), key, L("সব কোড কপি করুন", "Copy all codes")),
      h("p", { class: "hint", text: L("এই তালিকা একবারই দেখা যাবে — এখনই নোট করে রাখুন।", "This list is shown only once — write it down now.") })
    ));
    return box;
  }
  function secretRow(secret, copyKey) {
    return h("div", { class: "secret-box" },
      h("span", { class: "secret", "aria-label": "TOTP secret" }, formatSecret(secret)),
      copyButton(secret, copyKey, L("সিক্রেট কপি করুন", "Copy secret"))
    );
  }

  function securityCard() {
    var card = h("section", { class: "card sec-page" });
    card.appendChild(h("div", { class: "row-between" },
      h("div", null,
        h("div", { class: "eyebrow", text: L("অ্যাডমিন কনসোল", "Admin console") }),
        h("h2", { text: L("স্বাগতম, অ্যাডমিন", "Welcome, admin") })
      ),
      h("span", { class: "pill", text: roleLabel(S.admin ? S.admin.role : "") })
    ));
    addAlert(card, "error", S.error);
    addAlert(card, "ok", OPS.secNotice);
    addAlert(card, "error", OPS.secErr);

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
      h("div", { class: "v", text: (S.admin && S.admin.passkeyCount ? "Passkey ✓ (" + S.admin.passkeyCount + ")" : "Passkey —") + " · " + (OPS.sec && OPS.sec.totp && OPS.sec.totp.enabled ? "TOTP ✓" : "TOTP —") }),
      L("Google Authenticator দ্বিতীয় অপশন; মোট ১০ বার ভুল হলে ১৫ মিনিট লকআউট।", "Google Authenticator is the second option; 10 failures lock out for 15 min.")));
    card.appendChild(grid);

    card.appendChild(h("div", { class: "row mt-3" },
      h("button", { type: "button", class: "btn btn-primary btn-sm", disabled: !!S.busy, onclick: refreshNow }, S.busy === "refresh" ? L("রিফ্রেশ হচ্ছে…", "Refreshing…") : L("সেশন ও লগ রিফ্রেশ", "Refresh session & log")),
      h("button", { type: "button", class: "btn btn-sm", disabled: !!S.busy, onclick: function () { lockNow(false); } }, L("লক করুন", "Lock")),
      h("button", { type: "button", class: "btn btn-danger btn-sm", disabled: !!S.busy, onclick: function () { lockNow(true); } }, L("ডিভাইস ভুলে লক করুন", "Lock & forget device"))
    ));

    /* passkeys */
    var passkeysBlock = secBlock(
      L("Passkey (নতুন ফোন যোগ করুন)", "Passkeys (add a new phone)"),
      L("একই অ্যাডমিনে একাধিক ফোন/কম্পিউটারের passkey থাকতে পারে; যেকোনো একটি দিয়ে লগইন করা যাবে। শেষ passkey মুছা যাবে না।", "One admin account can hold passkeys for several phones/computers; any one of them can log in. The last passkey cannot be removed."),
      []
    );
    if (OPS.secLoading && !OPS.sec) passkeysBlock.appendChild(spinner(L("তথ্য আনা হচ্ছে…", "Loading…")));
    if (OPS.sec) {
      var pkList = h("div", { class: "sec-list" });
      (OPS.sec.passkeys || []).forEach(function (p) {
        var rows = [h("div", { class: "sec-row" },
          h("span", { class: "m-row-ico", "aria-hidden": "true" }, ico("shield")),
          h("div", { class: "sec-copy" },
            h("div", { class: "display-title", text: p.label || "Passkey" }),
            h("p", { class: "small muted", text: fmtTime(p.createdAt) + (p.transports && p.transports.length ? " · " + p.transports.join(", ") : "") })
          )
        )];
        rows.push(h("div", { class: "row" },
          ((OPS.sec.passkeys || []).length > 1
            ? h("button", { type: "button", class: "btn btn-danger btn-sm", disabled: secBusy(), onclick: function () { removePasskey(p.id, p.label); } }, L("মুছুন", "Remove"))
            : h("span", { class: "pill pill-warn", text: L("শেষ passkey", "Last passkey") }))
        ));
        pkList.appendChild(h("div", { class: "sec-item" }, rows));
      });
      passkeysBlock.appendChild(pkList);
      var labelField = h("label", { class: "field mt-3" },
        h("span", { text: L("নতুন passkey-এর নাম (ঐচ্ছিক)", "New passkey name (optional)") }),
        h("input", { id: "sec-passkey-label", class: "input", type: "text", maxlength: "40", placeholder: "Second phone", "aria-label": "New passkey name" })
      );
      passkeysBlock.appendChild(labelField);
      passkeysBlock.appendChild(h("div", { class: "row mt-2" },
        h("button", { type: "button", class: "btn btn-primary", disabled: secBusy(), onclick: addPasskeyOnDevice }, S.busy === "sec" ? L("তৈরি হচ্ছে…", "Working…") : L("এই ডিভাইসে passkey তৈরি করুন", "Create passkey on this device"))
      ));
    }
    card.appendChild(passkeysBlock);

    /* one-time setup link for a new phone without OTP there */
    var linkBlock = secBlock(
      L("নতুন ফোনে OTP ছাড়াই সেটআপ", "Set up a new phone without OTP"),
      L("পুরোনো লগইন করা ডিভাইস থেকে একটি ওয়ান-টাইম লিংক তৈরি করুন। নতুন ফোনে লিংকটি খুলে passkey তৈরি করলেই ওই ফোন থেকে লগইন করা যাবে — সেখানে OTP লাগবে না।", "Create a one-time link from your signed-in device. Open it on the new phone to create a passkey there — that phone can then log in without an OTP."),
      []
    );
    if (OPS.secSetupLink) {
      linkBlock.appendChild(h("div", { class: "link-box" },
        h("div", { class: "secret-box" },
          h("span", { class: "secret", "aria-label": "Setup code" }, OPS.secSetupLink.code),
          copyButton(OPS.secSetupLink.code, "setup-code", L("কোড কপি", "Copy code"))
        ),
        h("div", { class: "row mt-2" },
          h("a", { class: "btn btn-sm", href: OPS.secSetupLink.url, target: "_blank", rel: "noopener noreferrer" }, L("লিংক খুলুন", "Open link")),
          copyButton(OPS.secSetupLink.url, "setup-url", L("লিংক কপি করুন", "Copy link"))
        ),
        h("p", { class: "hint", text: L("মেয়াদ: ", "Expires: ") + fmtTime(OPS.secSetupLink.expiresAt) + L(" · একবারই ব্যবহার করা যাবে।", " · can be used only once.") })
      ));
    }
    linkBlock.appendChild(h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn", disabled: secBusy(), onclick: createSetupLink }, S.busy === "sec" ? L("তৈরি হচ্ছে…", "Creating…") : L("একটিমাত্র সেটআপ লিংক তৈরি করুন", "Create one-time setup link"))
    ));
    card.appendChild(linkBlock);

    /* authenticator */
    var totpBlock = secBlock(
      L("Google Authenticator", "Google Authenticator"),
      L("বর্তমান সিক্রেট দেখে নতুন ফোনে যোগ করুন (পুরনো ফোন অক্ষত থাকবে)। অথবা নতুন সিক্রেট রিসেট করে পুরনো ফোনের কোড বাতিল করুন।", "Reveal the current secret to add it on a new phone (the old phone keeps working), or reset to a new secret and invalidate the old phone's codes."),
      []
    );
    if (!OPS.sec || !OPS.sec.totp || !OPS.sec.totp.enabled) {
      totpBlock.appendChild(h("p", { class: "hint", text: L("TOTP সেটআপ করা নেই।", "TOTP is not set up.") }));
    } else if (!OPS.secTotp && !OPS.secReset) {
      totpBlock.appendChild(h("div", { class: "row" },
        h("button", { type: "button", class: "btn btn-sm", disabled: secBusy(), onclick: showTotpSecret }, L("বর্তমান সিক্রেট দেখুন", "Show current secret")),
        h("button", { type: "button", class: "btn btn-sm", disabled: secBusy(), onclick: startTotpReset }, L("নতুন সিক্রেট রিসেট", "Reset to a new secret"))
      ));
    } else if (OPS.secReset) {
      totpBlock.appendChild(h("p", { class: "hint", text: L("নিচের নতুন সিক্রেটটি নতুন ফোনের Authenticator-এ যোগ করুন, তারপর অ্যাপে দেখানো ৬ সংখ্যার কোড দিয়ে যাচাই করুন।", "Add the new secret below to the new phone's Authenticator, then verify with the 6-digit code shown in the app.")}));
      totpBlock.appendChild(secretRow(OPS.secReset.secret, "reset-secret"));
      totpBlock.appendChild(qrBox(OPS.secReset.otpauthUri, L("ফোনের Authenticator অ্যাপ দিয়ে QR স্ক্যান করুন।", "Scan with the Authenticator app on the phone.")));
      totpBlock.appendChild(h("label", { class: "field mt-3" },
        h("span", { text: L("অ্যাপে দেখানো ৬ সংখ্যার কোড", "6-digit code shown in the app") }),
        h("input", { id: "reset-code", class: "input code", type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", placeholder: "••••••", "aria-label": "6-digit code" })
      ));
      totpBlock.appendChild(h("div", { class: "row mt-2" },
        h("button", { type: "button", class: "btn btn-green", disabled: secBusy(), onclick: verifyTotpReset }, L("যাচাই করে রিসেট", "Verify & reset")),
        h("button", { type: "button", class: "btn", disabled: secBusy(), onclick: cancelTotpReset }, L("বাতিল", "Cancel"))
      ));
      totpBlock.appendChild(h("p", { class: "hint", text: L("যাচাই শেষ হলে পুরনো ফোনের কোড কাজ করা বন্ধ হবে।", "After verification, codes on the old phone stop working.")}));
    } else {
      totpBlock.appendChild(secretRow(OPS.secTotp.secret, "totp"));
      totpBlock.appendChild(qrBox(OPS.secTotp.otpauthUri, L("ফোনের Authenticator অ্যাপ দিয়ে QR স্ক্যান করুন।", "Scan with the Authenticator app on the phone.")));
      totpBlock.appendChild(h("p", { class: "hint", text: L("এই সিক্রেট বর্তমান ফোনের কোডগুলো অক্ষত রেখে নতুন ফোনে যোগ করা যায়।", "This secret can be added on a new phone while keeping the current phone's codes working.") }));
      totpBlock.appendChild(h("div", { class: "row mt-2" },
        h("button", { type: "button", class: "btn", disabled: secBusy(), onclick: function () { OPS.secTotp = null; render(); } }, L("লুকান", "Hide"))
      ));
    }
    card.appendChild(totpBlock);

    /* recovery codes */
    var recBlock = secBlock(
      L("রিকভারি কোড", "Recovery codes"),
      L("ফোন হারালে বা অন্য কোনো উপায় না থাকলে লগইন করার জন্য একটিমাত্র ব্যবহারযোগ্য কোড। নতুন কোড তৈরি করলে পুরনোগুলো বাতিল হয়।", "One-time codes for logging in if the phone is lost or no other method works. Creating new codes invalidates the old ones."),
      []
    );
    var remaining = OPS.sec && OPS.sec.recovery ? OPS.sec.recovery.remaining : (S.admin ? S.admin.recoveryCodesRemaining || 0 : 0);
    recBlock.appendChild(h("p", { class: "small muted", text: L("বাকি কোড: ", "Codes remaining: ") + remaining }));
    recBlock.appendChild(h("div", { class: "row" },
      h("button", { type: "button", class: "btn", disabled: secBusy(), onclick: generateRecoveryCodes }, S.busy === "sec" ? L("তৈরি হচ্ছে…", "Creating…") : L("নতুন কোড তৈরি করুন", "Generate new codes"))
    ));
    if (OPS.secCodes && OPS.secCodes.codes && OPS.secCodes.codes.length) {
      recBlock.appendChild(codeList(OPS.secCodes.codes, "recovery"));
    }
    card.appendChild(recBlock);

    /* lock all other sessions */
    var lockBlock = secBlock(
      L("সব সেশন লক", "Lock all sessions"),
      L("অন্য ফোন/কম্পিউটার থেকে লগআউট করে সব বিশ্বস্ত ডিভাইস মুছে ফেলে। এই ডিভাইস চলতে থাকবে।", "Signs out every other phone/computer and clears all trusted devices. This device stays signed in."),
      [h("div", { class: "row" },
        h("button", { type: "button", class: "btn btn-danger", disabled: secBusy(), onclick: lockOtherSessions }, L("অন্য সব সেশন লক করুন", "Lock all other sessions"))
      )]
    );
    card.appendChild(lockBlock);

    card.appendChild(h("div", { class: "display-block" },
      h("div", { class: "eyebrow", text: L("ডিসপ্লে", "Display") }),
      displaySettingRow()
    ));
    return card;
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

  /* ----------------------------- display mode ------------------------------ */
  function setMode(mode) {
    S.mode = mode === "desktop" ? "desktop" : "mobile";
    writeLS(K.mode, S.mode === "desktop" ? "desktop" : "");
    if (S.mode === "desktop" && OPS.tab === "more") OPS.tab = "overview";
    render();
  }
  function modeSwitch() {
    var on = S.mode === "desktop";
    return h("button", {
      type: "button",
      class: "switch" + (on ? " on" : ""),
      role: "switch",
      "aria-checked": on ? "true" : "false",
      "aria-label": "Desktop mode",
      onclick: function () { setMode(on ? "mobile" : "desktop"); }
    }, h("span", { class: "switch-thumb", "aria-hidden": "true" }));
  }
  function displaySettingRow() {
    return h("div", { class: "display-row" },
      h("span", { class: "display-ico", "aria-hidden": "true" }, ico(S.mode === "desktop" ? "monitor" : "phone")),
      h("div", { class: "display-copy" },
        h("div", { class: "display-title", text: "Desktop mode" }),
        h("p", { class: "small muted", text: S.mode === "desktop" ? "Wide sidebar layout is on for this device. Turn it off for the mobile app-style view." : "Off — using the mobile app-style view. Turn on for the wide sidebar layout on this device." })
      ),
      modeSwitch()
    );
  }

  function refreshCurrent() {
    if (OPS.tab === "audit") { S.audit = null; S.auditError = ""; render(); loadAudit(); }
    else if (OPS.tab === "security") {
      OPS.sec = null; OPS.secErr = ""; OPS.secNotice = ""; OPS.secTotp = null; OPS.secReset = null; OPS.secCodes = null; OPS.secSetupLink = null;
      render(); loadOpsSecurity(); refreshNow();
    }
    else if (OPS.tab === "more") { OPS.dash = null; OPS.dashErr = ""; render(); }
    else refreshOps();
  }

  var BOTTOM_TABS = ["overview", "orders", "partners", "products"];
  var MORE_GROUPS = [
    ["Settings", [
      ["security", "shield", "Security & account", "Passkeys, authenticator, trusted device and display", "brand"],
      ["audit", "list", "Audit log", "Recent security and operations actions", "brand"],
      ["delivery", "truck", "Delivery", "Food, parcel, per-km and district delivery charges", "parcel"],
      ["control", "sliders", "Platform control", "Features, content, maintenance and ride pricing", "brand"],
      ["payments", "card", "Payments", "Cash on delivery and gateway settings", "grocery"],
      ["fees", "percent", "Fees", "Commission rates and payout limits", "grocery"]
    ]]
  ];

  function sectionHead() {
    return h("div", { class: "section-head" },
      h("h2", { class: "section-title", text: sectionTitle(OPS.tab) }),
      h("p", { class: "section-sub", text: sectionSubtitle(OPS.tab) })
    );
  }

  function consoleView() {
    var view = h("div", { class: "app-view" });
    view.appendChild(sectionHead());
    addAlert(view, "error", S.error);
    if (OPS.tab === "more") {
      view.appendChild(morePanel());
      setTimeout(ensureOps, 0);
    } else if (OPS.tab === "security") {
      view.appendChild(securityCard());
      if (!OPS.sec && !OPS.secErr && !OPS.secLoading && S.token) setTimeout(loadOpsSecurity, 0);
    } else if (OPS.tab === "audit") {
      if (S.audit === null && !S.auditError && S.token) setTimeout(loadAudit, 0);
      view.appendChild(auditCard());
    } else {
      view.appendChild(renderOps());
      setTimeout(ensureOps, 0);
    }
    return view;
  }

  function settingsReportsCard() {
    var card = h("section", { class: "card settings-reports" });
    card.appendChild(h("div", { class: "m-group-title", text: "Reports & system status" }));
    if (OPS.dashErr) addAlert(card, "error", "Current status could not load: " + errText(OPS.dashErr));
    if (!OPS.dash) {
      if (!OPS.dashErr) card.appendChild(spinner("Loading current status…"));
    } else {
      var d = OPS.dash;
      var people = d.people || {}, partners = d.partners || {}, products = d.products || {}, orders = d.orders || {},
        bookings = d.bookings || {}, pay = d.payments || {}, sup = d.support || {}, rev = d.reviews || {};
      var grid = h("div", { class: "grid-2" });
      grid.appendChild(opsMiniStat("People", String(people.total || 0), "Active " + (people.active || 0) + " · suspended " + (people.suspended || 0) + " · deleted " + (people.deleted || 0)));
      grid.appendChild(opsMiniStat("Orders", String(orders.total || 0), "Open " + (orders.open || 0) + " · today " + (orders.today || 0) + " · delivered today " + (orders.deliveredToday || 0)));
      grid.appendChild(opsMiniStat("Bookings", String(bookings.total || 0), "Open " + (bookings.open || 0) + " · today " + (bookings.today || 0)));
      grid.appendChild(opsMiniStat("Cash collected today", taka(pay.cashTotalToday || 0), "All-time cash " + taka(pay.cashTotal || 0) + " · online gateway " + (pay.gatewayConnected ? "connected" : "not connected")));
      grid.appendChild(opsMiniStat("Applications", String(partners.total || 0), "Pending " + (partners.pending_review || 0) + " · approved " + (partners.approved || 0) + " · overdue " + (partners.overdue || 0)));
      grid.appendChild(opsMiniStat("Products", String(products.total || 0), "Pending " + (products.pending || 0) + " · approved " + (products.approved || 0) + " · rejected " + (products.rejected || 0)));
      grid.appendChild(opsMiniStat("Support & reviews", (sup.open || 0) + " / " + (rev.pending || 0), "Open tickets · pending reviews"));
      grid.appendChild(opsMiniStat("Payouts", String(pay.payoutsPending || 0) + " pending", taka(pay.payoutsPendingAmount || 0) + " pending · " + taka(pay.payoutsPaidAmount || 0) + " paid"));
      card.appendChild(grid);
      if (d.listLimited) addAlert(card, "warn", "Some older or newer records may be missing from these counts because the daily server list quota is limited.");
      card.appendChild(h("p", { class: "hint", text: "Updated " + fmtDate(d.time) + " · cash only — online gateway is not connected." }));
    }
    var exp = h("div", { class: "ops-sub" }, h("h4", { text: "CSV export" }));
    exp.appendChild(h("p", { class: "hint", text: "Download live data as CSV files with formula-safe cells." }));
    exp.appendChild(h("div", { class: "row mt-2 dash-exports" },
      exportButton("People CSV", "people", { peopleType: OPS.peopleType && OPS.peopleType !== "all" ? OPS.peopleType : "", q: OPS.peopleQuery || "", status: OPS.peopleStatus && OPS.peopleStatus !== "all" ? OPS.peopleStatus : "" }),
      exportButton("Orders CSV", "orders", {}),
      exportButton("Bookings CSV", "bookings", {}),
      exportButton("Payments CSV", "payments", {}),
      exportButton("Products CSV", "products", {})
    ));
    card.appendChild(exp);
    var tools = h("div", { class: "ops-sub" }, h("h4", { text: "Catalogue tools" }));
    tools.appendChild(h("p", { class: "hint", text: "Rebuild the public shop and product index if older approved shops/products are missing from the catalogue." }));
    tools.appendChild(h("div", { class: "row mt-2" }, h("button", { type: "button", class: "btn btn-sm", disabled: OPS.loading === "rebuild", onclick: rebuildCatalogue }, ico("refresh"), h("span", { text: OPS.loading === "rebuild" ? "Rebuilding index…" : "Rebuild catalogue index" }))));
    card.appendChild(tools);
    var recent = (OPS.dash && OPS.dash.recent) || [];
    var ra = h("div", { class: "ops-sub" }, h("h4", { text: "Recent admin activity" }));
    if (!recent.length) ra.appendChild(h("p", { class: "hint", text: "No recent admin actions recorded." }));
    else {
      var rl = h("div", { class: "ops-hist" });
      recent.forEach(function (ev) {
        rl.appendChild(h("div", { class: "ops-hist-row" }, h("b", { text: fmtDate(ev.at) }), h("span", { text: " · " + auditActionLabel(ev.action) + (ev.adminId ? " · " + ev.adminId : "") + (ev.detail ? " — " + auditDetailText(ev) : "") })));
      });
      ra.appendChild(rl);
    }
    card.appendChild(ra);
    return card;
  }

  function morePanel() {
    var box = h("div", { class: "m-more" });

    var profile = h("section", { class: "card m-profile-card" });
    profile.appendChild(h("span", { class: "m-avatar", "aria-hidden": "true" }, ico("shield")));
    profile.appendChild(h("div", { class: "m-profile-copy" },
      h("div", { class: "m-profile-name", text: "Meera Foodi Admin" }),
      h("div", { class: "m-profile-role", text: roleLabel(S.admin ? S.admin.role : "") + (S.session && S.session.method ? " · " + methodLabel(S.session.method) : "") })
    ));
    profile.appendChild(h("span", { class: "pill", text: "Signed in" }));
    box.appendChild(profile);

    MORE_GROUPS.forEach(function (group) {
      var card = h("section", { class: "card m-menu-card" });
      card.appendChild(h("div", { class: "m-group-title", text: group[0] }));
      var list = h("div", { class: "m-menu" });
      group[1].forEach(function (t) {
        list.appendChild(h("button", { type: "button", class: "m-row m-row-" + t[4], onclick: function () { setOpsTab(t[0]); } },
          h("span", { class: "m-row-ico", "aria-hidden": "true" }, ico(t[1])),
          h("span", { class: "m-row-copy" },
            h("span", { class: "m-row-title", text: t[2] }),
            h("span", { class: "m-row-sub", text: t[3] })
          ),
          h("span", { class: "m-row-chev", "aria-hidden": "true" }, ico("chevron"))
        ));
      });
      card.appendChild(list);
      box.appendChild(card);
    });

    box.appendChild(settingsReportsCard());
    box.appendChild(notesCard());

    var display = h("section", { class: "card" });
    display.appendChild(h("div", { class: "m-group-title", text: "Display" }));
    display.appendChild(displaySettingRow());
    box.appendChild(display);

    var session = h("section", { class: "card m-session-card" });
    session.appendChild(h("div", { class: "m-group-title", text: "Session" }));
    session.appendChild(h("p", { class: "small muted", text: "Refresh the current section or lock this console on this device." }));
    session.appendChild(h("div", { class: "row mt-2" },
      h("button", { type: "button", class: "btn btn-sm", onclick: refreshCurrent }, ico("refresh"), h("span", { text: "Refresh" })),
      h("button", { type: "button", class: "btn btn-danger btn-sm", disabled: !!S.busy, onclick: function () { lockNow(false); } }, ico("lock"), h("span", { text: "Lock console" }))
    ));
    box.appendChild(session);
    return box;
  }

  function renderMobileConsole() {
    var shell = h("div", { class: "m-shell" });

    var header = h("header", { class: "m-header" });
    header.appendChild(h("div", { class: "m-top" },
      h("div", { class: "m-brand" },
        h("span", { class: "brand-logo-wrap" }, h("img", { class: "brand-logo", src: "brand/icon.png", alt: "" })),
        h("span", { class: "brand-copy m-brand-copy" },
          h("small", { text: "Meera Foodi" }),
          h("h1", { class: "m-header-title", text: "Admin Console" })
        )
      ),
      h("div", { class: "m-top-actions" },
        h("button", { type: "button", class: "m-icon-btn", "aria-label": "Refresh current section", title: "Refresh", onclick: refreshCurrent }, ico("refresh")),
        h("button", { type: "button", class: "m-icon-btn", "aria-label": "Lock console", title: "Lock console", disabled: !!S.busy, onclick: function () { lockNow(false); } }, ico("lock"))
      )
    ));
    shell.appendChild(header);

    shell.appendChild(h("main", { class: "m-view" }, consoleView()));

    var nav = h("nav", { class: "m-bottom-nav", role: "tablist", "aria-label": "Primary sections" });
    [
      ["overview", "grid", "Overview"],
      ["orders", "receipt", "Orders"],
      ["partners", "inbox", "Applications"],
      ["products", "box", "Products"],
      ["more", "dots", "More"]
    ].forEach(function (t) {
      var active = t[0] === "more" ? BOTTOM_TABS.indexOf(OPS.tab) === -1 : OPS.tab === t[0];
      nav.appendChild(h("button", {
        type: "button",
        class: "m-nav-btn" + (active ? " on" : ""),
        role: "tab",
        "aria-selected": active ? "true" : "false",
        "aria-label": t[2],
        onclick: function () { setOpsTab(t[0]); }
      }, ico(t[1]), h("span", { class: "m-nav-label", text: t[2] })));
    });
    shell.appendChild(nav);
    return shell;
  }

  function renderDesktopConsole() {
    var shell = h("div", { class: "app-shell" });

    /* ------------------------------ sidebar ----------------------------- */
    var side = h("aside", { class: "app-side" });
    side.appendChild(h("div", { class: "side-brand" },
      h("span", { class: "brand-logo-wrap" }, h("img", { class: "brand-logo", src: "brand/icon.png", alt: "" })),
      h("span", { class: "brand-copy" }, "Meera Foodi", h("small", { text: "Admin Console" }))
    ));
    var nav = h("nav", { class: "tabs ops-tabs app-nav", role: "tablist", "aria-label": "Sections" });
    function addNavGroup(label, items) {
      nav.appendChild(h("div", { class: "nav-label", role: "presentation", text: label }));
      items.forEach(function (t) {
        nav.appendChild(h("button", {
          type: "button",
          class: "tab" + (OPS.tab === t[0] ? " on" : ""),
          role: "tab",
          "aria-selected": OPS.tab === t[0] ? "true" : "false",
          title: t[2],
          onclick: function () { setOpsTab(t[0]); }
        }, ico(t[1]), h("span", { class: "nav-text", text: t[2] })));
      });
    }
    addNavGroup("Control", [
      ["people", "users", "People"],
      ["customers", "users", "Customers"],
      ["delivery", "truck", "Delivery"],
      ["control", "sliders", "Platform control"],
      ["payments", "card", "Payments"]
    ]);
    addNavGroup("Operations", [
      ["overview", "grid", "Overview"],
      ["partners", "inbox", "Applications"],
      ["products", "box", "Products"],
      ["reviews", "star", "Reviews"],
      ["orders", "receipt", "Orders"],
      ["bookings", "map", "Rides & parcels"],
      ["coupons", "tag", "Coupons"],
      ["payouts", "wallet", "Payouts"],
      ["profileReqs", "user", "Profile changes"],
      ["support", "support", "Support"]
    ]);
    addNavGroup("System", [
      ["fees", "percent", "Fees"],
      ["audit", "list", "Audit log"],
      ["security", "shield", "Security & account"],
      ["more", "dots", "Settings"]
    ]);
    side.appendChild(nav);
    side.appendChild(h("div", { class: "side-foot" },
      h("div", { class: "side-role" }, h("span", { class: "side-role-ico", "aria-hidden": "true" }, ico("shield")), h("span", null, "Role: ", h("b", { text: roleLabel(S.admin ? S.admin.role : "") }))),
      h("button", { type: "button", class: "btn btn-sm btn-block", disabled: !!S.busy, onclick: function () { lockNow(false); } }, ico("lock"), h("span", { text: "Lock console" }))
    ));
    shell.appendChild(side);

    /* --------------------------- main column --------------------------- */
    var main = h("div", { class: "app-main" });
    main.appendChild(h("header", { class: "appbar" },
      h("div", { class: "appbar-title" },
        h("span", { class: "appbar-badge", "aria-hidden": "true" }, ico("shield")),
        h("h1", { text: "Admin Console" })
      ),
      h("div", { class: "appbar-actions" },
        h("span", { class: "pill appbar-role", text: roleLabel(S.admin ? S.admin.role : "") }),
        h("button", { type: "button", class: "btn btn-sm appbar-btn", onclick: refreshCurrent }, ico("refresh"), h("span", { text: "Refresh" })),
        h("button", { type: "button", class: "btn btn-sm appbar-btn", disabled: !!S.busy, onclick: function () { lockNow(false); } }, ico("lock"), h("span", { text: "Lock" }))
      )
    ));
    main.appendChild(consoleView());
    shell.appendChild(main);
    return shell;
  }

  function renderConsole() {
    return S.mode === "desktop" ? renderDesktopConsole() : renderMobileConsole();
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
      "order.message": ["গ্রাহককে অ্যাডমিন বার্তা", "Admin message to customer"],
      "settings.updated": ["প্ল্যাটফর্ম সেটিংস হালনাগাদ", "Platform settings updated"],
      "customer.suspended": ["কাস্টমার স্থগিত", "Customer suspended"],
      "customer.activated": ["কাস্টমার পুনরায় সক্রিয়", "Customer reactivated"],
      "customer.deleted": ["কাস্টমার স্থায়ীভাবে মুছে ফেলা", "Customer permanently deleted"],
      "partner.suspended": ["পার্টনার স্থগিত", "Partner suspended"],
      "partner.activated": ["পার্টনার পুনরায় সক্রিয়", "Partner reactivated"],
      "partner.deleted": ["পার্টনার স্থায়ীভাবে মুছে ফেলা", "Partner permanently deleted"],
      "booking.cancelled": ["অ্যাডমিন বুকিং বাতিল", "Booking cancelled by admin"],
      "booking.message": ["বুকিং গ্রাহককে বার্তা", "Booking message to customer"],
      "customer.restored": ["কাস্টমার অ্যাকাউন্ট পুনরুদ্ধার", "Customer account restored"],
      "customer.edited": ["কাস্টমার প্রোফাইল সম্পাদনা", "Customer profile edited"],
      "customer.notified": ["কাস্টমারকে বার্তা", "Customer notified"],
      "customer.note_added": ["কাস্টমার রিফান্ড / ক্ষতিপূরণ নোট", "Customer refund / compensation note"],
      "customer.devices_reset": ["কাস্টমার ডিভাইস নোটিফিকেশন রিসেট", "Customer devices reset"],
      "partner.restored": ["পার্টনার অ্যাকাউন্ট পুনরুদ্ধার", "Partner account restored"],
      "partner.edited": ["পার্টনার প্রোফাইল সম্পাদনা", "Partner profile edited"],
      "partner.notified": ["পার্টনারকে বার্তা", "Partner notified"],
      "partner.commission_updated": ["পার্টনার কমিশন ওভাররাইড", "Partner commission override updated"],
      "partner.verified": ["পার্টনার ভেরিফিকেশন অনুমোদিত", "Partner verification approved"],
      "partner.verification_rejected": ["পার্টনার ভেরিফিকেশন প্রত্যাখ্যাত", "Partner verification rejected"],
      "partner.store_updated": ["দোকানের অবস্থা হালনাগাদ", "Store state updated"],
      "partner.unassigned": ["রাইডার অফলাইন ও টাস্ক রিলিজ", "Rider forced offline / task released"],
      "product.deleted": ["পণ্য স্থায়ীভাবে মুছে ফেলা", "Product deleted"]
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
      if (Array.isArray(d.keys)) parts.push(L("আইডেন্টিটি: ", "identities: ") + d.keys.join(", "));
      if (Array.isArray(d.sections)) parts.push(L("অংশ: ", "sections: ") + d.sections.join(", "));
      if (typeof d.id === "string" && d.id) parts.push(L("আইডি: ", "id: ") + d.id);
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
  window.addEventListener("popstate", function (ev) {
    if (S.view !== "console" || !navEpoch) return;
    var st = ev.state;
    if (!st || !st.__mfcNav || st.epoch !== navEpoch || !st.nav) return;
    applyNavState(st.nav, false);
  });
  window.addEventListener("storage", function (ev) {
    // Another tab changed the trusted device/token: re-check expiry, do not auto-trust.
    if (ev.key === K.device || ev.key === K.deviceUntil) { if (S.view === "console") checkExpiryOnWake(); }
  });
  boot();
})();
