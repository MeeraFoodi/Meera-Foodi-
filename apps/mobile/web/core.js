/* Meera Foodi — core: state, storage, helpers, domain logic (offline-first). */
(function () {
  "use strict";
  var D = window.MF_DATA;
  var KEY = "meerafoodi.app.v1";
  var BN_DIGITS = "০১২৩৪৫৬৭৮৯";

  /* ------------------------------------------------------------------ *
   *  SHA-256 (synchronous, UTF-8) — used for salted password digests  *
   * ------------------------------------------------------------------ */
  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
  function utf8Bytes(s) {
    var out = [], i, c;
    s = String(s);
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
      else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
        c = 0x10000 + (((c & 0x3ff) << 10) | (s.charCodeAt(++i) & 0x3ff));
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      } else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return out;
  }
  function sha256(str) {
    var b = utf8Bytes(str), l = b.length, H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var hi = Math.floor(l / 0x20000000), lo = (l << 3) >>> 0;
    b.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var w = new Array(64), i, j, a, c, d, e, f, g, h, t1, t2, s0, s1;
    for (i = 0; i < b.length; i += 64) {
      for (j = 0; j < 16; j++) w[j] = (b[i + j * 4] << 24) | (b[i + j * 4 + 1] << 16) | (b[i + j * 4 + 2] << 8) | b[i + j * 4 + 3];
      for (j = 16; j < 64; j++) {
        s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
      }
      a = H[0]; c = H[1]; d = H[2]; e = H[3]; f = H[4]; g = H[5]; h = H[6]; var k2 = H[7];
      for (j = 0; j < 64; j++) {
        s1 = rotr(f, 6) ^ rotr(f, 11) ^ rotr(f, 25);
        t1 = (k2 + s1 + ((f & g) ^ (~f & h)) + K256[j] + w[j]) | 0;
        s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        t2 = (s0 + ((a & c) ^ (a & d) ^ (c & d))) | 0;
        k2 = h; h = g; g = f; f = (e + t1) | 0; e = d; d = c; c = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + c) | 0; H[2] = (H[2] + d) | 0; H[3] = (H[3] + e) | 0;
      H[4] = (H[4] + f) | 0; H[5] = (H[5] + g) | 0; H[6] = (H[6] + h) | 0; H[7] = (H[7] + k2) | 0;
    }
    var hex = "";
    for (i = 0; i < 8; i++) hex += ("00000000" + (H[i] >>> 0).toString(16)).slice(-8);
    return hex;
  }

  /* ------------------------------------------------------------------ *
   *  State                                                             *
   * ------------------------------------------------------------------ */
  function freshUser(phone, name, salt, hash, recoveryHash) {
    var now = Date.now();
    var u = {
      phone: phone, name: name, salt: salt, hash: hash, recoveryHash: recoveryHash, createdAt: now,
      email: "", emailVerified: false, phoneVerified: false, googleSub: null, authProvider: "password", avatar: "",
      addresses: [], favorites: [], orders: [], rides: [], parcels: [], requests: [], applications: [],
      wallet: { balance: 0, txns: [] },
      notifications: [], prefs: { push: true }
    };
    return u;
  }
  function defaultState() {
    return {
      v: 1, lang: "bn", theme: "light", session: null, users: {}, onboardingSeen: false,
      cart: { storeId: null, items: [] }, coupon: null, recent: [], areaId: "dhanmondi", seq: 1000,
      lock: { phone: null, tries: 0, until: 0 }, lastRoute: ""
    };
  }
  var state = defaultState();
  try {
    var raw = window.localStorage.getItem(KEY);
    if (raw) {
      var saved = JSON.parse(raw);
      if (saved && saved.v === 1) {
        state = Object.assign(defaultState(), saved);
        state.cart = Object.assign({ storeId: null, items: [] }, saved.cart || {});
      }
    }
  } catch (e) { state = defaultState(); }

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
  }

  /* ------------------------------------------------------------------ *
   *  i18n + formatting helpers                                         *
   * ------------------------------------------------------------------ */
  function L(bn, en) { return state.lang === "en" ? en : bn; }
  function isEn() { return state.lang === "en"; }
  function locDigits(s) {
    s = String(s);
    if (state.lang === "en") return s;
    return s.replace(/[0-9]/g, function (d) { return BN_DIGITS[+d]; });
  }
  function num(n) {
    var v = Number(n) || 0;
    if (Math.abs(v - Math.round(v)) > 1e-9) {
      return locDigits(v.toFixed(1).replace(/\.0$/, ""));
    }
    return locDigits(Math.round(v).toLocaleString("en-US"));
  }
  function money(n) { return "\u09F3" + num(Math.round(Number(n) || 0)); }
  function pct(n) { return locDigits(Math.round(n)) + "%"; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  var MONTHS_BN = ["জানু", "ফেব", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টে", "অক্টো", "নভে", "ডিসে"];
  var MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function clockStr(d) {
    var h = d.getHours(), m = d.getMinutes(), mm = (m < 10 ? "0" : "") + m;
    if (state.lang === "bn") {
      var per = h < 4 ? "রাত" : h < 6 ? "ভোর" : h < 12 ? "সকাল" : h < 16 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
      var h12 = h % 12; if (h12 === 0) h12 = 12;
      return per + " " + locDigits(h12 + ":" + mm);
    }
    var ampm = h >= 12 ? "PM" : "AM"; var hh = h % 12; if (hh === 0) hh = 12;
    return hh + ":" + mm + " " + ampm;
  }
  function fmtWhen(ts) {
    var d = new Date(ts), n = new Date();
    var same = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
    if (same) return L("আজ, ", "Today, ") + clockStr(d);
    var months = state.lang === "bn" ? MONTHS_BN : MONTHS_EN;
    return locDigits(d.getDate()) + " " + months[d.getMonth()] + ", " + clockStr(d);
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return L(num(sec) + " সেকেন্ড", num(sec) + " sec");
    var m = Math.floor(sec / 60), s = sec % 60;
    if (s === 0) return L(num(m) + " মিনিট", num(m) + " min");
    return L(num(m) + " মিনিট " + num(s) + " সেকেন্ড", num(m) + " min " + num(s) + " sec");
  }
  function pick(pair) { return pair ? (state.lang === "en" ? pair[1] : pair[0]) : ""; }
  function itemName(o) { return state.lang === "en" ? (o.en || o.nameEn || "") : (o.bn || o.nameBn || ""); }

  /* ------------------------------------------------------------------ *
   *  Toasts / sheets / dialogs                                         *
   * ------------------------------------------------------------------ */
  function haptic(ms) {
    try { if (window.MeeraNative && window.MeeraNative.vibrate) window.MeeraNative.vibrate(ms || 12); } catch (e) {}
  }
  function toast(msg, kind) {
    var box = document.getElementById("toasts");
    if (!box) return;
    var el = document.createElement("div");
    el.className = "toast " + (kind || "");
    var icn = kind === "err" ? "alert" : kind === "ok" ? "check" : "info";
    el.innerHTML = ic(icn, "ic-sm") + "<span>" + esc(msg) + "</span>";
    box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { el.classList.add("out"); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 280); }, 2600);
  }

  var SHEET = { open: false, onClose: null, onMount: null };
  function openSheet(opts) {
    var layer = document.getElementById("layer");
    if (!layer) return;
    SHEET.open = true; SHEET.onClose = opts.onClose || null; SHEET.onMount = opts.onMount || null;
    layer.innerHTML =
      '<div class="sheet-root" id="sheetRoot">' +
        '<div class="scrim" data-act="close-sheet"></div>' +
        '<div class="sheet ' + (opts.cls || "") + '" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || "") + '">' +
          '<div class="sheet-handle"></div>' +
          (opts.title === false ? "" :
            '<div class="sheet-head"><div class="sheet-title">' + esc(opts.title || "") + '</div>' +
            '<button class="sheet-x" data-act="close-sheet" aria-label="' + L("বন্ধ করুন", "Close") + '">' + ic("x", "ic-sm") + '</button></div>') +
          '<div class="sheet-body">' + (opts.html || "") + '</div>' +
        '</div>' +
      '</div>';
    if (SHEET.onMount) SHEET.onMount(layer.querySelector(".sheet-body"));
  }
  function closeSheet() {
    var layer = document.getElementById("layer");
    if (layer && SHEET.open) layer.innerHTML = "";
    SHEET.open = false;
    var cb = SHEET.onClose; SHEET.onClose = null; SHEET.onMount = null;
    if (cb) cb();
  }

  var DIALOG = { open: false, onOk: null };
  function dialog(opts) {
    var layer = document.getElementById("layer");
    if (!layer) return;
    DIALOG.open = true; DIALOG.onOk = opts.onOk || null;
    layer.innerHTML =
      '<div class="dialog-root" id="dialogRoot">' +
        '<div class="scrim" data-act="dialog-cancel"></div>' +
        '<div class="dialog" role="alertdialog" aria-modal="true">' +
          (opts.emoji ? '<div style="font-size:40px;margin-bottom:8px">' + opts.emoji + '</div>' : "") +
          '<div class="dialog-title">' + esc(opts.title || "") + '</div>' +
          (opts.msg ? '<div class="dialog-msg">' + (opts.htmlMsg || esc(opts.msg)) + '</div>' : "") +
          '<div class="dialog-actions">' +
            '<button class="btn btn-ghost" data-act="dialog-cancel">' + esc(opts.cancelText || L("বাতিল", "Cancel")) + '</button>' +
            '<button class="btn ' + (opts.danger ? "btn-primary" : "btn-green") + '" data-act="dialog-ok">' + esc(opts.okText || L("নিশ্চিত করুন", "Confirm")) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }
  function closeDialog() {
    var layer = document.getElementById("layer");
    if (DIALOG.open) { DIALOG.open = false; DIALOG.onOk = null; if (layer && !SHEET.open) layer.innerHTML = ""; }
  }

  /* ------------------------------------------------------------------ *
   *  Auth                                                              *
   * ------------------------------------------------------------------ */
  function normalizePhone(p) {
    p = String(p || "").replace(/[\s\-]/g, "");
    if (/^\+?8801[3-9]\d{8}$/.test(p)) p = "0" + p.replace(/^\+?880/, "");
    return p;
  }
  function validPhone(p) { return /^01[3-9]\d{8}$/.test(normalizePhone(p)); }
  function hashPass(salt, pw) { return sha256(salt + ":" + pw + ":meerafoodi"); }
  function randomHex(n) {
    var s = "", chars = "0123456789abcdef", i;
    var arr = new Uint8Array(n);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
    else for (i = 0; i < n; i++) arr[i] = Math.floor(Math.random() * 256);
    for (i = 0; i < n; i++) s += chars[arr[i] & 15];
    return s;
  }
  function randomCode() {
    var chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", s = "", arr = new Uint8Array(8), i;
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
    else for (i = 0; i < 8; i++) arr[i] = Math.floor(Math.random() * 256);
    for (i = 0; i < 8; i++) s += chars[arr[i] % chars.length];
    return "MF-" + s.slice(0, 4) + "-" + s.slice(4);
  }
  function me() { return state.session && state.users[state.session] ? state.users[state.session] : null; }
  function isLoggedIn() { return !!me(); }
  function nextId(prefix) { state.seq = (state.seq || 1000) + 1; return prefix + state.seq; }
  /* Per-booking live tracking code shared with the rider portal (matches the Worker's track code rules). */
  function newTrackCode(id) {
    var cs = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", suf = "";
    for (var i = 0; i < 4; i++) suf += cs.charAt(Math.floor(Math.random() * cs.length));
    return id + "-" + suf;
  }

  function validEmail(e) { return /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(String(e || "").trim()); }
  function welcomeNewUser(u, name) {
    walletCredit(100, ["স্বাগতম বোনাস", "Welcome bonus"], "JOIN" + state.seq, true);
    u.notifications.unshift({
      id: nextId("N"), title: [L("স্বাগতম, " + name + "!", "Welcome, " + name + "!"), "Welcome, " + name + "!"],
      body: [L("আপনার ওয়ালেটে ৳১০০ স্বাগতম বোনাস যোগ হয়েছে। উপভোগ করুন Meera Foodi!", "৳100 welcome bonus has been added to your wallet. Enjoy Meera Foodi!"), "৳100 welcome bonus has been added to your wallet. Enjoy Meera Foodi!"],
      at: Date.now(), read: false, route: "wallet"
    });
  }
  function signup(d) {
    var name = String(d.name || "").trim(), phone = normalizePhone(d.phone), pw = String(d.password || "");
    var email = String(d.email || "").trim().toLowerCase();
    if (name.length < 2) return { err: L("আপনার পূর্ণ নাম লিখুন।", "Please enter your full name.") };
    if (!validPhone(phone)) return { err: L("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন ০১৭XXXXXXXX)।", "Enter a valid 11-digit mobile number (e.g. 017XXXXXXXX).") };
    if (email && !validEmail(email)) return { err: L("সঠিক ইমেইল ঠিকানা লিখুন (যেমন name@gmail.com)।", "Enter a valid email address (e.g. name@gmail.com).") };
    if (pw.length < 6) return { err: L("পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।", "Password must be at least 6 characters.") };
    if (state.users[phone]) return { err: L("এই নম্বরে ইতিমধ্যে একটি অ্যাকাউন্ট আছে। লগইন করুন।", "An account already exists with this number. Please log in.") };
    var salt = randomHex(16), code = randomCode();
    var u = freshUser(phone, name, salt, hashPass(salt, pw), sha256(code + ":recovery"));
    u.recoveryIssue = Date.now();
    if (email) u.email = email;
    state.users[phone] = u;
    state.session = phone; state.lastRoute = "";
    welcomeNewUser(u, name);
    save();
    return { ok: true, code: code, phone: phone, email: email };
  }
  /* Signs in an existing password account after the server verified the phone OTP or Google identity. */
  function loginByPhone(phone) {
    phone = normalizePhone(phone);
    var u = state.users[phone];
    if (!u) return { err: L("এই নম্বরে কোনো অ্যাকাউন্ট নেই। আগে রেজিস্টার করুন।", "No account exists with this number. Please register first.") };
    state.lock = { phone: null, tries: 0, until: 0 };
    state.session = phone; state.lastRoute = "";
    save();
    return { ok: true, key: phone };
  }
  /* Creates or links the local account for a Google profile returned by the auth gateway. */
  function googleAccount(profile) {
    profile = profile || {};
    var sub = String(profile.sub || "");
    if (!sub) return { err: L("Google প্রোফাইলটি সঠিক নয়।", "The Google profile is not valid.") };
    var email = String(profile.email || "").trim().toLowerCase();
    var key = null, u = null, k;
    for (k in state.users) { if (state.users[k] && state.users[k].googleSub === sub) { key = k; u = state.users[k]; break; } }
    if (!u && email) {
      for (k in state.users) { var y = state.users[k]; if (y && y.email && y.email === email) { key = k; u = y; break; } }
    }
    var created = false;
    if (!u) {
      key = "g:" + sub;
      var nm = String(profile.name || "").trim() || email.split("@")[0] || "Customer";
      u = freshUser("", nm, randomHex(16), randomHex(32), randomHex(32));
      u.key = key; u.googleSub = sub; u.email = email; u.emailVerified = !!profile.emailVerified;
      u.authProvider = "google"; u.avatar = profile.picture || "";
      state.users[key] = u;
      state.session = key;
      welcomeNewUser(u, nm);
      created = true;
    } else {
      u.googleSub = sub;
      if (email) { u.email = email; u.emailVerified = !!profile.emailVerified; }
      if (profile.picture && !u.avatar) u.avatar = profile.picture;
      if (!u.key) u.key = key;
    }
    state.session = key; state.lastRoute = "";
    save();
    return { ok: true, created: created, key: key };
  }
  function markEmailVerified(email) {
    var u = me(); if (!u) return false;
    if (email) u.email = String(email).trim().toLowerCase();
    u.emailVerified = true; save(); return true;
  }
  function markPhoneVerified(phone) {
    var u = me(); if (!u) return false;
    phone = normalizePhone(phone || u.phone);
    if (validPhone(phone)) { u.phone = phone; u.phoneVerified = true; save(); return true; }
    return false;
  }
  function pendingEmailVerification(email) {
    var u = me(); if (!u) return false;
    u.pendingEmail = String(email || "").trim().toLowerCase(); save(); return true;
  }
  function setOnboarded() { state.onboardingSeen = true; save(); }
  function lockRemaining(phone) {
    if (state.lock && state.lock.phone === phone && state.lock.until > Date.now()) return Math.ceil((state.lock.until - Date.now()) / 1000);
    return 0;
  }
  function login(phone, pw) {
    phone = normalizePhone(phone); pw = String(pw || "");
    if (!validPhone(phone)) return { err: L("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।", "Enter a valid 11-digit mobile number.") };
    var wait = lockRemaining(phone);
    if (wait > 0) return { err: L("অনেকবার ভুল হয়েছে। " + num(wait) + " সেকেন্ড পরে আবার চেষ্টা করুন।", "Too many attempts. Try again in " + wait + " seconds.") };
    var u = state.users[phone];
    if (!u || u.hash !== hashPass(u.salt, pw)) {
      if (!state.lock || state.lock.phone !== phone) state.lock = { phone: phone, tries: 0, until: 0 };
      state.lock.tries++;
      if (state.lock.tries >= 5) { state.lock.until = Date.now() + 60000; state.lock.tries = 0; save(); return { err: L("৫ বার ভুল পাসওয়ার্ড। ৬০ সেকেন্ডের জন্য লগইন সাময়িকভাবে বন্ধ।", "Wrong password 5 times. Login is paused for 60 seconds.") }; }
      save();
      return { err: L("মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়।", "Mobile number or password is incorrect.") };
    }
    if (!pw) return { err: L("পাসওয়ার্ড লিখুন।", "Enter your password.") };
    state.lock = { phone: null, tries: 0, until: 0 };
    state.session = phone; state.lastRoute = "";
    save();
    return { ok: true };
  }
  function resetPassword(phone, code, pw) {
    phone = normalizePhone(phone); code = String(code || "").trim().toUpperCase(); pw = String(pw || "");
    var u = state.users[phone];
    if (!u) return { err: L("এই নম্বরে কোনো অ্যাকাউন্ট পাওয়া যায়নি।", "No account found with this number.") };
    if (u.recoveryHash !== sha256(code + ":recovery")) return { err: L("রিকভারি কোড সঠিক নয়।", "Recovery code is incorrect.") };
    if (pw.length < 6) return { err: L("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।", "New password must be at least 6 characters.") };
    u.salt = randomHex(16); u.hash = hashPass(u.salt, pw);
    state.lock = { phone: null, tries: 0, until: 0 };
    save();
    return { ok: true };
  }
  function findUserKey(u) { for (var k in state.users) if (state.users[k] === u) return k; return null; }
  function findUserByEmail(email) {
    email = String(email || "").trim().toLowerCase();
    if (!email) return null;
    for (var k in state.users) { var u = state.users[k]; if (u && u.email && String(u.email).toLowerCase() === email) return u; }
    return null;
  }
  /* Sets a new password after the server verified an SMS/email reset OTP for this phone/email. */
  function resetPasswordByVerified(identifier, pw) {
    pw = String(pw || "");
    var id = String(identifier || "").trim(), u = null, key = null, byEmail = id.indexOf("@") > 0;
    if (byEmail) { u = findUserByEmail(id); key = u ? findUserKey(u) : null; }
    else if (validPhone(id)) { key = normalizePhone(id); u = state.users[key] || null; }
    if (!u) return { err: L("এই তথ্যে এই ডিভাইসে কোনো রেজিস্টার্ড অ্যাকাউন্ট পাওয়া যায়নি।", "No registered account was found on this device for this information.") };
    if (!u.phone || !validPhone(u.phone)) return { err: L("এই অ্যাকাউন্টটি Google দিয়ে খোলা — Google দিয়ে লগইন করুন।", "This account was created with Google — please log in with Google.") };
    if (pw.length < 6) return { err: L("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।", "New password must be at least 6 characters.") };
    u.salt = randomHex(16); u.hash = hashPass(u.salt, pw);
    if (byEmail) u.emailVerified = true;
    if (state.lock && state.lock.phone === u.phone) state.lock = { phone: null, tries: 0, until: 0 };
    save();
    return { ok: true, key: key, phone: u.phone };
  }
  function changePassword(cur, next) {
    var u = me(); if (!u) return { err: "auth" };
    if (u.hash !== hashPass(u.salt, cur)) return { err: L("বর্তমান পাসওয়ার্ড সঠিক নয়।", "Current password is incorrect.") };
    if (String(next || "").length < 6) return { err: L("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।", "New password must be at least 6 characters.") };
    u.salt = randomHex(16); u.hash = hashPass(u.salt, next); save();
    return { ok: true };
  }
  function logout() {
    state.session = null; state.cart = { storeId: null, items: [] }; state.coupon = null; state.lastRoute = "";
    save();
  }
  function deleteAccount() {
    var u = me(); if (!u) return;
    delete state.users[state.session]; state.session = null; state.cart = { storeId: null, items: [] }; state.coupon = null; save();
  }

  /* ------------------------------------------------------------------ *
   *  Lookups                                                           *
   * ------------------------------------------------------------------ */
  function storeById(id) { for (var i = 0; i < D.STORES.length; i++) if (D.STORES[i].id === id) return D.STORES[i]; return null; }
  function prodById(id) { for (var i = 0; i < D.PRODUCTS.length; i++) if (D.PRODUCTS[i].id === id) return D.PRODUCTS[i]; return null; }
  function areaById(id) { for (var i = 0; i < D.AREAS.length; i++) if (D.AREAS[i][0] === id) return D.AREAS[i]; return null; }
  function areaName(id) { var a = areaById(id); return a ? (isEn() ? a[1] : a[2]) : ""; }
  function offerByCode(code) { code = String(code || "").toUpperCase(); for (var i = 0; i < D.OFFERS.length; i++) if (D.OFFERS[i].code === code) return D.OFFERS[i]; return null; }
  function productsOf(storeId) { return D.PRODUCTS.filter(function (p) { return p.storeId === storeId; }); }
  function catName(catId) { return pick(D.CATS[catId] || [catId, cap(catId)]); }
  function unitPrice(p, vi) { var v = p.variants && p.variants[vi || 0]; return p.price + (v ? v[0] : 0); }
  function variantText(p, vi) {
    var v = p.variants && p.variants[vi || 0];
    if (!v) return "";
    return isEn() ? v[1] : v[2];
  }

  /* ------------------------------------------------------------------ *
   *  Cart                                                              *
   * ------------------------------------------------------------------ */
  function cartStore() { return state.cart.storeId ? storeById(state.cart.storeId) : null; }
  function cartLines() {
    var out = [];
    state.cart.items.forEach(function (it) {
      var p = prodById(it.pid); if (!p) return;
      var vi = it.vi || 0, unit = unitPrice(p, vi);
      out.push({ pid: p.id, vi: vi, qty: it.qty, product: p, unit: unit, line: unit * it.qty, variant: variantText(p, vi) });
    });
    return out;
  }
  function cartCount() { return state.cart.items.reduce(function (a, i) { return a + i.qty; }, 0); }
  function cartSubtotal() { return cartLines().reduce(function (a, l) { return a + l.line; }, 0); }
  function findCartIdx(pid, vi) { for (var i = 0; i < state.cart.items.length; i++) if (state.cart.items[i].pid === pid && (state.cart.items[i].vi || 0) === (vi || 0)) return i; return -1; }
  function addToCart(pid, vi, qty, replace) {
    var p = prodById(pid); if (!p) return { err: "missing" };
    vi = vi || 0; qty = qty || 1;
    if (state.cart.storeId && state.cart.storeId !== p.storeId && state.cart.items.length) {
      if (!replace) return { conflict: storeById(state.cart.storeId) };
      state.cart = { storeId: p.storeId, items: [] };
    }
    state.cart.storeId = p.storeId;
    var idx = findCartIdx(pid, vi);
    if (idx >= 0) state.cart.items[idx].qty = Math.min(99, state.cart.items[idx].qty + qty);
    else state.cart.items.push({ pid: pid, vi: vi, qty: qty });
    if (state.coupon) { var b = calcBill(); if (!b.couponOk) { state.coupon = null; } }
    save();
    return { ok: true };
  }
  function setQty(idx, qty) {
    if (!state.cart.items[idx]) return;
    if (qty <= 0) state.cart.items.splice(idx, 1);
    else state.cart.items[idx].qty = Math.min(99, qty);
    if (!state.cart.items.length) { state.cart.storeId = null; state.coupon = null; }
    save();
  }
  function removeLine(idx) { setQty(idx, 0); }
  function clearCart() { state.cart = { storeId: null, items: [] }; state.coupon = null; save(); }
  function lineQty(pid, vi) { var i = findCartIdx(pid, vi || 0); return i >= 0 ? state.cart.items[i].qty : 0; }

  /* ------------------------------------------------------------------ *
   *  Coupons + bill                                                    *
   * ------------------------------------------------------------------ */
  function calcBill() {
    var lines = cartLines();
    var store = cartStore();
    var subtotal = lines.reduce(function (a, l) { return a + l.line; }, 0);
    var fee = store ? store.fee : 0;
    var c = state.coupon ? offerByCode(state.coupon) : null;
    var discount = 0, freeDel = false, min = c ? c.min : 0;
    var ok = !!(c && lines.length && subtotal >= c.min);
    if (ok) {
      if (c.kind === "percent") discount = Math.min(c.cap, Math.round(subtotal * c.value / 100));
      else if (c.kind === "flat") discount = Math.min(subtotal, c.value);
      else if (c.kind === "delivery") freeDel = true;
    }
    var delivery = freeDel && ok ? 0 : fee;
    var total = Math.max(0, subtotal - discount + delivery);
    return { lines: lines, store: store, subtotal: subtotal, fee: fee, delivery: delivery, discount: discount, freeDel: freeDel && ok, total: total, coupon: c, couponOk: ok, couponMin: min, couponGap: c ? Math.max(0, c.min - subtotal) : 0 };
  }
  function applyCoupon(code) {
    code = String(code || "").trim().toUpperCase();
    var c = offerByCode(code);
    if (!c) return { err: L("কুপন কোডটি সঠিক নয়।", "This coupon code is not valid.") };
    var sub = cartSubtotal();
    if (!state.cart.items.length) return { err: L("আগে কার্টে কিছু যোগ করুন।", "Add something to your cart first.") };
    if (sub < c.min) return { err: L("এই কুপন ব্যবহারে কমপক্ষে " + money(c.min) + " এর অর্ডার লাগবে। আরও " + money(c.min - sub) + " যোগ করুন।", "This coupon needs a minimum order of " + money(c.min) + ". Add " + money(c.min - sub) + " more.") };
    state.coupon = code; save();
    return { ok: true, offer: c };
  }
  function removeCoupon() { state.coupon = null; save(); }

  /* ------------------------------------------------------------------ *
   *  Wallet + notifications                                            *
   * ------------------------------------------------------------------ */
  function walletCredit(amount, title, note, silent) {
    var u = me(); if (!u || amount <= 0) return;
    amount = Math.round(amount);
    u.wallet.balance += amount;
    u.wallet.txns.unshift({ id: nextId("T"), kind: "credit", amount: amount, title: title, note: note || "", at: Date.now() });
    if (!silent && u.wallet.txns.length > 80) u.wallet.txns.length = 80;
    save();
  }
  function walletDebit(amount, title, note) {
    var u = me(); if (!u || amount <= 0) return false;
    amount = Math.round(amount);
    if (u.wallet.balance < amount) return false;
    u.wallet.balance -= amount;
    u.wallet.txns.unshift({ id: nextId("T"), kind: "debit", amount: amount, title: title, note: note || "", at: Date.now() });
    save();
    return true;
  }
  function notify(titleBn, titleEn, bodyBn, bodyEn, route) {
    var u = me(); if (!u) return;
    u.notifications.unshift({ id: nextId("N"), title: [titleBn, titleEn], body: [bodyBn, bodyEn], at: Date.now(), read: false, route: route || "" });
    if (u.notifications.length > 60) u.notifications.length = 60;
    save();
  }
  function unreadCount() {
    var u = me(); if (!u) return 0;
    return u.notifications.reduce(function (a, n) { return a + (n.read ? 0 : 1); }, 0);
  }
  function markAllRead() {
    var u = me(); if (!u) return;
    u.notifications.forEach(function (n) { n.read = true; });
    save();
  }

  /* ------------------------------------------------------------------ *
   *  Favourites + addresses                                            *
   * ------------------------------------------------------------------ */
  function isFav(pid) { var u = me(); return !!(u && u.favorites.indexOf(pid) >= 0); }
  function toggleFav(pid) {
    var u = me(); if (!u) return false;
    var i = u.favorites.indexOf(pid);
    if (i >= 0) u.favorites.splice(i, 1); else u.favorites.unshift(pid);
    save();
    return i < 0;
  }
  function defaultAddress() { var u = me(); return u && u.addresses.length ? (u.addresses.filter(function (a) { return a.def; })[0] || u.addresses[0]) : null; }
  function addressById(id) { var u = me(); if (!u) return null; return u.addresses.filter(function (a) { return a.id === id; })[0] || null; }
  function saveAddress(addr) {
    var u = me(); if (!u) return { err: "auth" };
    if (addr.id) {
      var old = addressById(addr.id); if (!old) return { err: "missing" };
      Object.assign(old, addr);
      if (addr.def) u.addresses.forEach(function (a) { if (a.id !== addr.id) a.def = false; });
    } else {
      addr.id = nextId("A");
      if (!u.addresses.length) addr.def = true;
      if (addr.def) u.addresses.forEach(function (a) { a.def = false; });
      u.addresses.push(addr);
    }
    save();
    return { ok: true };
  }
  function deleteAddress(id) {
    var u = me(); if (!u) return;
    var wasDef = false;
    u.addresses = u.addresses.filter(function (a) { if (a.id === id) { wasDef = a.def; return false; } return true; });
    if (wasDef && u.addresses.length) u.addresses[0].def = true;
    save();
  }
  function setDefaultAddress(id) {
    var u = me(); if (!u) return;
    u.addresses.forEach(function (a) { a.def = a.id === id; });
    save();
  }

  /* ------------------------------------------------------------------ *
   *  Progress helpers                                                  *
   * ------------------------------------------------------------------ */
  function progressOf(steps, elapsed) {
    var idx = 0, i;
    for (i = 0; i < steps.length; i++) if (elapsed >= steps[i][1]) idx = i;
    var cur = steps[idx][1], nxt = idx < steps.length - 1 ? steps[idx + 1][1] : cur;
    var frac = nxt > cur ? Math.min(1, (elapsed - cur) / (nxt - cur)) : 1;
    return {
      idx: idx, key: steps[idx][0], pct: Math.round(((idx + frac) / Math.max(1, steps.length - 1)) * 100),
      remaining: Math.max(0, steps[steps.length - 1][1] - elapsed), done: idx === steps.length - 1
    };
  }
  function elapsedOf(o) {
    if (o.cancelledAt) return Math.floor((o.cancelledAt - o.createdAt) / 1000);
    return Math.floor((Date.now() - o.createdAt) / 1000);
  }
  var STEP_LABELS = {
    placed: ["অর্ডার গৃহীত", "Order placed"],
    confirmed: ["দোকান নিশ্চিত করেছে", "Store confirmed"],
    preparing: ["প্রস্তুত হচ্ছে", "Preparing"],
    ready: ["প্রস্তুত — রাইডারের অপেক্ষায়", "Ready for pickup"],
    rider_assigned: ["রাইডার নির্ধারিত", "Rider assigned"],
    picked_up: ["পিকআপ সম্পন্ন", "Picked up"],
    on_the_way: ["পথে আছে", "On the way"],
    delivered: ["ডেলিভারি সম্পন্ন", "Delivered"],
    cancelled: ["বাতিল হয়েছে", "Cancelled"],
    searching: ["রাইডার খোঁজা হচ্ছে", "Finding a rider"],
    accepted: ["রাইডার গ্রহণ করেছেন", "Rider accepted"],
    arriving: ["রাইডার আসছেন", "Rider is coming"],
    arrived: ["রাইডার পৌঁছেছেন", "Rider has arrived"],
    started: ["যাত্রা শুরু হয়েছে", "Trip started"],
    completed: ["যাত্রা সম্পন্ন", "Trip completed"],
    paid: ["পেমেন্ট সম্পন্ন", "Payment complete"],
    received: ["অনুরোধ গৃহীত", "Request received"]
  };
  var PARCEL_LABELS = {
    placed: ["পার্সেলের অনুরোধ গৃহীত", "Parcel request placed"],
    confirmed: ["পার্সেল নিশ্চিত হয়েছে", "Parcel confirmed"],
    rider_assigned: ["রাইডার নির্ধারিত", "Rider assigned"],
    picked_up: ["পার্সেল সংগ্রহ করা হয়েছে", "Parcel picked up"],
    on_the_way: ["গন্তব্যের পথে", "On the way"],
    delivered: ["পার্সেল পৌঁছে দেওয়া হয়েছে", "Parcel delivered"]
  };
  function stepLabel(key, kind) {
    if (kind === "parcel" && PARCEL_LABELS[key]) return pick(PARCEL_LABELS[key]);
    return pick(STEP_LABELS[key] || [key, cap(key)]);
  }
  function stepList(steps, elapsed, kind, base) {
    return steps.map(function (s, i) {
      var stateKey = elapsed >= s[1] ? "done" : (i === 0 ? "now" : "todo");
      // first not-done step is 'now'
      return { key: s[0], at: base + s[1] * 1000, stateKey: stateKey };
    }).map(function (x, i, arr) {
      // recompute: now = first step without elapsed
      var elapsedKey = elapsed >= steps[i][1];
      if (elapsedKey) x.stateKey = "done";
      else x.stateKey = (i > 0 && elapsed >= steps[i - 1][1]) ? "now" : (i === 0 ? "now" : "todo");
      return x;
    });
  }

  /* ------------------------------------------------------------------ *
   *  Orders                                                            *
   * ------------------------------------------------------------------ */
  function orderById(id) { var u = me(); if (!u) return null; return u.orders.filter(function (o) { return o.id === id; })[0] || null; }
  function orderProgress(o) {
    if (o.cancelledAt) return { idx: -1, key: "cancelled", pct: 0, remaining: 0, done: false, cancelled: true };
    return progressOf(D.ORDER_STEPS, elapsedOf(o));
  }
  function placeOrder(opts) {
    var u = me(); if (!u) return { err: "auth" };
    if (!state.cart.items.length) return { err: L("কার্ট খালি।", "Your cart is empty.") };
    var addr = addressById(opts.addressId) || defaultAddress();
    if (!addr) return { err: L("আগে ডেলিভারি ঠিকানা যোগ করুন।", "Add a delivery address first.") };
    var pay = opts.payment;
    if (pay !== "cod" && pay !== "wallet") return { err: L("একটি পেমেন্ট পদ্ধতি বেছে নিন।", "Choose a payment method.") };
    var b = calcBill();
    if (state.coupon && !b.couponOk) { state.coupon = null; b = calcBill(); }
    if (pay === "wallet" && u.wallet.balance < b.total) return { err: L("ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই।", "Not enough wallet balance.") };
    var id = nextId("MF");
    if (pay === "wallet") walletDebit(b.total, ["অর্ডার পেমেন্ট", "Order payment"], "#" + id);
    var aSnap = { label: addr.label, name: addr.name, phone: addr.phone, line: addr.line, areaId: addr.areaId };
    var order = {
      id: id, storeId: b.store.id, items: b.lines.map(function (l) {
        return { pid: l.pid, vi: l.vi, variantBn: l.product.variants ? l.product.variants[l.vi][2] : "", variantEn: l.product.variants ? l.product.variants[l.vi][1] : "", qty: l.qty, unit: l.unit, emoji: l.product.emoji };
      }),
      subtotal: b.subtotal, discount: b.discount, delivery: b.delivery, total: b.total, coupon: b.couponOk ? b.coupon.code : null,
      payment: pay, address: aSnap, note: String(opts.note || "").trim().slice(0, 200), createdAt: Date.now(),
      cancelledAt: null, settled: false, rider: null, track: newTrackCode(id), otp: String(1000 + Math.floor(Math.random() * 9000)), rating: 0, review: ""
    };
    u.orders.unshift(order);
    notify(L("অর্ডার গৃহীত হয়েছে", "Order placed"), "Order #" + id + " · " + money(order.total), "আপনার অর্ডার #" + id + " গ্রহণ করা হয়েছে। মোট " + money(order.total) + "।", "Your order #" + id + " has been placed. Total " + money(order.total) + ".", "order/" + id);
    state.cart = { storeId: null, items: [] }; state.coupon = null;
    save();
    return { ok: true, id: id };
  }
  function orderItemsText(o) {
    var parts = o.items.map(function (it) {
      var p = prodById(it.pid);
      var n = p ? (isEn() ? p.en : p.bn) : it.pid;
      return n + " ×" + locDigits(it.qty);
    });
    return parts.join(", ");
  }
  function orderTotal(o) { return o.total; }
  function cancelOrder(id) {
    var u = me(), o = orderById(id); if (!u || !o) return { err: "missing" };
    var pr = orderProgress(o);
    if (o.cancelledAt) return { err: L("এই অর্ডারটি আগেই বাতিল হয়েছে।", "This order is already cancelled.") };
    if (pr.idx > 2) return { err: L("প্রস্তুতি শেষ হওয়ার পর অর্ডার বাতিল করা যায় না। সহায়তার জন্য যোগাযোগ করুন।", "Orders cannot be cancelled after preparation has finished. Contact support for help.") };
    o.cancelledAt = Date.now();
    if (o.payment === "wallet") walletCredit(o.total, ["অর্ডার রিফান্ড", "Order refund"], "#" + o.id + " বাতিল");
    notify(L("অর্ডার বাতিল হয়েছে", "Order cancelled"), "#" + o.id, o.payment === "wallet" ? L(money(o.total) + " ওয়ালেটে ফেরত দেওয়া হয়েছে।", money(o.total) + " has been refunded to your wallet.") : L("অর্ডার #" + o.id + " বাতিল করা হয়েছে।", "Order #" + o.id + " has been cancelled."), "order/" + o.id);
    save();
    return { ok: true };
  }
  function reorder(id) {
    var u = me(), o = orderById(id); if (!u || !o) return { err: "missing" };
    var items = [];
    o.items.forEach(function (it) {
      var p = prodById(it.pid); if (!p) return;
      var vi = it.vi || 0; if (p.variants && !p.variants[vi]) vi = 0;
      items.push({ pid: it.pid, vi: vi, qty: it.qty });
    });
    if (!items.length) return { err: L("এই অর্ডারের পণ্যগুলো এখন পাওয়া যাচ্ছে না।", "Items from this order are no longer available.") };
    state.cart = { storeId: o.storeId, items: items }; state.coupon = null; save();
    return { ok: true };
  }
  function rateOrder(id, stars, review) {
    var o = orderById(id); if (!o) return { err: "missing" };
    o.rating = stars; o.review = String(review || "").trim().slice(0, 300); save();
    return { ok: true };
  }

  /* ------------------------------------------------------------------ *
   *  Rides                                                             *
   * ------------------------------------------------------------------ */
  function haversineKm(a, b) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (b[3] - a[3]) * rad, dLng = (b[4] - a[4]) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[3] * rad) * Math.cos(b[3] * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function roadKm(aId, bId) {
    var a = areaById(aId), b = areaById(bId); if (!a || !b) return 3;
    var km = haversineKm(a, b) * 1.38;
    return Math.round(Math.max(1.4, km) * 10) / 10;
  }
  function calcRide(vehicle, fromId, toId) {
    var v = D.VEHICLES[vehicle]; if (!v) return null;
    var km = roadKm(fromId, toId);
    var fare = Math.round((v.base + v.perKm * km) / 5) * 5;
    var min = Math.max(5, Math.round(km / v.speed * 60) + 3);
    return { km: km, fare: fare, min: min };
  }
  function rideById(id) { var u = me(); if (!u) return null; return u.rides.filter(function (r) { return r.id === id; })[0] || null; }
  function rideProgress(r) {
    if (r.cancelledAt) return { idx: -1, key: "cancelled", pct: 0, remaining: 0, done: false, cancelled: true };
    return progressOf(D.RIDE_STEPS, elapsedOf(r));
  }
  function bookRide(opts) {
    var u = me(); if (!u) return { err: "auth" };
    if (!opts.from || !opts.to) return { err: L("পিকআপ ও গন্তব্য বেছে নিন।", "Choose pickup and destination.") };
    if (opts.from === opts.to) return { err: L("পিকআপ ও গন্তব্য আলাদা হতে হবে।", "Pickup and destination must be different.") };
    if (!D.VEHICLES[opts.vehicle]) return { err: L("গাড়ির ধরন বেছে নিন।", "Choose a vehicle type.") };
    var f = calcRide(opts.vehicle, opts.from, opts.to);
    var pay = opts.payment === "wallet" ? "wallet" : "cash";
    if (pay === "wallet" && u.wallet.balance < f.fare) return { err: L("ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই।", "Not enough wallet balance.") };
    var id = nextId("MR");
    if (pay === "wallet") walletDebit(f.fare, ["রাইড ভাড়া", "Ride fare"], "#" + id);
    var list = D.DRIVERS[opts.vehicle];
    var drv = list[(state.seq + (opts.vehicle || "").length) % list.length];
    var ride = {
      id: id, vehicle: opts.vehicle, from: opts.from, to: opts.to, km: f.km, min: f.min, fare: f.fare, payment: pay,
      createdAt: Date.now(), cancelledAt: null, settled: false, rating: 0, track: newTrackCode(id),
      driver: { bn: drv.bn, en: drv.en, modelBn: drv.modelBn, modelEn: drv.modelEn, plate: drv.plate, rating: drv.rating, trips: drv.trips },
      otp: String(1000 + Math.floor(Math.random() * 9000))
    };
    u.rides.unshift(ride); save();
    return { ok: true, id: id };
  }
  function cancelRide(id) {
    var r = rideById(id); if (!r) return { err: "missing" };
    if (r.cancelledAt) return { err: L("এই রাইড আগেই বাতিল হয়েছে।", "This ride is already cancelled.") };
    if (rideProgress(r).idx >= 4) return { err: L("যাত্রা শুরু হওয়ার পর রাইড বাতিল করা যায় না।", "A ride cannot be cancelled after the trip has started.") };
    r.cancelledAt = Date.now();
    if (r.payment === "wallet") walletCredit(r.fare, ["রাইড রিফান্ড", "Ride refund"], "#" + r.id + " বাতিল");
    save();
    return { ok: true };
  }
  function rateRide(id, stars) { var r = rideById(id); if (!r) return { err: "missing" }; r.rating = stars; save(); return { ok: true }; }

  /* ------------------------------------------------------------------ *
   *  Parcels                                                           *
   * ------------------------------------------------------------------ */
  function calcParcel(typeId, fromArea, toArea) {
    var t = D.PARCEL_TYPES.filter(function (x) { return x.id === typeId; })[0] || D.PARCEL_TYPES[0];
    var km = roadKm(fromArea, toArea);
    var fare = Math.round((t.base + km * 14) / 5) * 5;
    var min = Math.max(12, Math.round(km / 18 * 60) + 8);
    return { km: km, fare: fare, min: min, type: t };
  }
  function parcelById(id) { var u = me(); if (!u) return null; return u.parcels.filter(function (r) { return r.id === id; })[0] || null; }
  function parcelProgress(p) {
    if (p.cancelledAt) return { idx: -1, key: "cancelled", pct: 0, remaining: 0, done: false, cancelled: true };
    return progressOf(D.PARCEL_STEPS, elapsedOf(p));
  }
  function bookParcel(opts) {
    var u = me(); if (!u) return { err: "auth" };
    var f = opts.from || {}, t = opts.to || {};
    if (String(f.name || "").trim().length < 2) return { err: L("প্রেরকের নাম লিখুন।", "Enter the sender's name.") };
    if (!validPhone(f.phone)) return { err: L("প্রেরকের সঠিক মোবাইল নম্বর দিন।", "Enter a valid sender mobile number.") };
    if (!f.areaId) return { err: L("প্রেরকের এলাকা বেছে নিন।", "Choose the pickup area.") };
    if (String(f.line || "").trim().length < 4) return { err: L("পিকআপ ঠিকানা লিখুন।", "Enter the pickup address.") };
    if (String(t.name || "").trim().length < 2) return { err: L("প্রাপকের নাম লিখুন।", "Enter the receiver's name.") };
    if (!validPhone(t.phone)) return { err: L("প্রাপকের সঠিক মোবাইল নম্বর দিন।", "Enter a valid receiver mobile number.") };
    if (!t.areaId) return { err: L("প্রাপকের এলাকা বেছে নিন।", "Choose the delivery area.") };
    if (String(t.line || "").trim().length < 4) return { err: L("ডেলিভারি ঠিকানা লিখুন।", "Enter the delivery address.") };
    if (f.areaId === t.areaId && f.line.trim() === t.line.trim()) return { err: L("পিকআপ ও ডেলিভারি ঠিকানা একই হতে পারে না।", "Pickup and delivery addresses cannot be the same.") };
    var c = calcParcel(opts.type || "other", f.areaId, t.areaId);
    var pay = opts.payment === "wallet" ? "wallet" : "cash";
    if (pay === "wallet" && u.wallet.balance < c.fare) return { err: L("ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই।", "Not enough wallet balance.") };
    var id = nextId("MP");
    if (pay === "wallet") walletDebit(c.fare, ["পার্সেল ভাড়া", "Parcel fare"], "#" + id);
    var drv = D.DRIVERS.bike[state.seq % D.DRIVERS.bike.length];
    var parcel = {
      id: id, type: c.type.id, from: { name: f.name.trim(), phone: normalizePhone(f.phone), areaId: f.areaId, line: f.line.trim() },
      to: { name: t.name.trim(), phone: normalizePhone(t.phone), areaId: t.areaId, line: t.line.trim() },
      note: String(opts.note || "").trim().slice(0, 160), km: c.km, min: c.min, fare: c.fare, payment: pay, createdAt: Date.now(), cancelledAt: null, settled: false, rating: 0, track: newTrackCode(id),
      rider: { bn: drv.bn, en: drv.en, modelBn: drv.modelBn, modelEn: drv.modelEn, plate: drv.plate, rating: drv.rating, trips: drv.trips },
      otp: String(1000 + Math.floor(Math.random() * 9000))
    };
    u.parcels.unshift(parcel); save();
    return { ok: true, id: id };
  }
  function cancelParcel(id) {
    var p = parcelById(id); if (!p) return { err: "missing" };
    if (p.cancelledAt) return { err: L("এই পার্সেল আগেই বাতিল হয়েছে।", "This parcel is already cancelled.") };
    if (parcelProgress(p).idx >= 3) return { err: L("পার্সেল সংগ্রহ হওয়ার পর বাতিল করা যায় না।", "A parcel cannot be cancelled after pickup.") };
    p.cancelledAt = Date.now();
    if (p.payment === "wallet") walletCredit(p.fare, ["পার্সেল রিফান্ড", "Parcel refund"], "#" + p.id + " বাতিল");
    save();
    return { ok: true };
  }
  function rateParcel(id, stars) { var p = parcelById(id); if (!p) return { err: "missing" }; p.rating = stars; save(); return { ok: true }; }

  /* ------------------------------------------------------------------ *
   *  Custom requests + partner applications                            *
   * ------------------------------------------------------------------ */
  function submitRequest(d) {
    var u = me(); if (!u) return { err: "auth" };
    if (!d.catId) return { err: L("কোন ধরনের কাজ, তা বেছে নিন।", "Choose what kind of request this is.") };
    if (String(d.details || "").trim().length < 10) return { err: L("কী দরকার, অন্তত ১০ অক্ষরে লিখুন।", "Describe what you need in at least 10 characters.") };
    if (!validPhone(d.phone)) return { err: L("সঠিক মোবাইল নম্বর দিন।", "Enter a valid mobile number.") };
    if (!d.areaId) return { err: L("এলাকা বেছে নিন।", "Choose your area.") };
    var id = nextId("MC");
    u.requests.unshift({ id: id, catId: d.catId, details: d.details.trim().slice(0, 600), budget: Math.max(0, parseInt(d.budget, 10) || 0), phone: normalizePhone(d.phone), areaId: d.areaId, createdAt: Date.now(), status: "received" });
    notify(L("কাস্টম অনুরোধ গৃহীত", "Custom request received"), "#" + id, L("আপনার অনুরোধ আমরা পেয়েছি। আমাদের টিম শীঘ্রই " + normalizePhone(d.phone) + " নম্বরে কল করবে।", "We have received your request. Our team will call you at " + normalizePhone(d.phone) + " soon."), "requests");
    save();
    return { ok: true, id: id };
  }
  function submitApplication(kind, data) {
    var u = me(); if (!u) return { err: "auth" };
    var id = nextId("AP");
    u.applications.unshift({ id: id, kind: kind, status: "pending", at: Date.now(), data: data });
    notify(kind === "merchant" ? L("দোকানদার আবেদন জমা হয়েছে", "Merchant application submitted") : L("রাইডার আবেদন জমা হয়েছে", "Rider application submitted"), "#" + id, L("আপনার আবেদন পর্যালোচনার জন্য জমা দেওয়া হয়েছে। অনুমোদনের পর সেটিংস থেকে পোর্টাল খুলতে পারবেন।", "Your application has been submitted for review. Once approved, you can open the portal from Settings."), "settings");
    save();
    return { ok: true, id: id };
  }

  /* ------------------------------------------------------------------ *
   *  Background tick — advances live jobs, applies side effects        *
   * ------------------------------------------------------------------ */
  function tick() {
    var u = me(); if (!u) return false;
    var changed = false, now = Date.now();
    u.orders.forEach(function (o) {
      if (o.cancelledAt) return;
      var el = Math.floor((now - o.createdAt) / 1000);
      if (!o.rider && el >= 55) {
        var drv = D.DRIVERS.bike[(u.orders.indexOf(o) + String(o.id).length) % D.DRIVERS.bike.length];
        o.rider = { bn: drv.bn, en: drv.en, modelBn: drv.modelBn, modelEn: drv.modelEn, plate: drv.plate, rating: drv.rating, trips: drv.trips };
        notify(L("রাইডার নির্ধারিত হয়েছে", "Rider assigned"), "#" + o.id, L(drv.bn + " আপনার অর্ডার পিকআপ করতে যাচ্ছেন।", drv.en + " is on the way to pick up your order."), "order/" + o.id);
        changed = true;
      }
      if (!o.settled && el >= 120) {
        o.settled = true; changed = true;
        var cb = Math.round(o.total * 0.02);
        if (cb > 0) {
          walletCredit(cb, ["ক্যাশব্যাক (২%)", "Cashback (2%)"], "#" + o.id);
          notify(L("অর্ডার ডেলিভারি সম্পন্ন", "Order delivered"), "#" + o.id, L("আপনার অর্ডার পৌঁছে গেছে। " + money(cb) + " ক্যাশব্যাক ওয়ালেটে যোগ হয়েছে।", "Your order has arrived. " + money(cb) + " cashback has been added to your wallet."), "order/" + o.id);
        } else {
          notify(L("অর্ডার ডেলিভারি সম্পন্ন", "Order delivered"), "#" + o.id, L("আপনার অর্ডার পৌঁছে গেছে। উপভোগ করুন!", "Your order has arrived. Enjoy!"), "order/" + o.id);
        }
      }
    });
    u.rides.forEach(function (r) {
      if (r.cancelledAt || r.settled) return;
      var el = Math.floor((now - r.createdAt) / 1000);
      if (el >= D.RIDE_STEPS[D.RIDE_STEPS.length - 1][1]) {
        r.settled = true; changed = true;
        notify(L("রাইড সম্পন্ন হয়েছে", "Ride completed"), "#" + r.id, L(areaName(r.from) + " → " + areaName(r.to) + " যাত্রা শেষ। " + money(r.fare) + " ভাড়া পরিশোধিত।", "Trip from " + areaName(r.from) + " to " + areaName(r.to) + " is complete. Fare " + money(r.fare) + " paid."), "ride/" + r.id);
      }
    });
    u.parcels.forEach(function (p) {
      if (p.cancelledAt || p.settled) return;
      var el = Math.floor((now - p.createdAt) / 1000);
      if (el >= D.PARCEL_STEPS[D.PARCEL_STEPS.length - 1][1]) {
        p.settled = true; changed = true;
        notify(L("পার্সেল পৌঁছে দেওয়া হয়েছে", "Parcel delivered"), "#" + p.id, L("আপনার পার্সেল " + p.to.name + " এর কাছে পৌঁছে দেওয়া হয়েছে।", "Your parcel has been delivered to " + p.to.name + "."), "parcel/" + p.id);
      }
    });
    if (changed) save();
    return changed;
  }

  /* ------------------------------------------------------------------ *
   *  Router                                                            *
   * ------------------------------------------------------------------ */
  var ROUTES = {};
  var navStack = [];
  var CURRENT = { name: "home", params: {}, query: {}, path: "/home" };
  function registerRoutes(map) { Object.keys(map).forEach(function (k) { ROUTES[k] = map[k]; }); }
  function parseHash(h) {
    h = String(h || "").replace(/^#/, "");
    if (!h) h = "/home";
    if (h.charAt(0) !== "/") h = "/" + h;
    var qi = h.indexOf("?"), q = {};
    var pathPart = h, queryPart = "";
    if (qi >= 0) {
      pathPart = h.slice(0, qi); queryPart = h.slice(qi + 1);
      queryPart.split("&").forEach(function (kv) { if (!kv) return; var p = kv.split("="); q[decodeURIComponent(p[0])] = decodeURIComponent((p[1] || "").replace(/\+/g, " ")); });
    }
    var segs = pathPart.split("/").filter(Boolean);
    return { name: segs[0] || "home", params: segs.slice(1), query: q, path: pathPart };
  }
  function resolve(parsed) {
    var withParam = ROUTES[parsed.name + "/:id"];
    if (withParam && parsed.params && parsed.params.length) return { def: withParam, params: parsed.params };
    if (ROUTES[parsed.name]) return { def: ROUTES[parsed.name], params: parsed.params };
    return null;
  }
  function navigate(to, replace) {
    to = String(to || "home").replace(/^#/, "").replace(/^\//, "");
    var cur = (location.hash || "#/home").replace(/^#\/?/, "");
    if (!replace && cur !== to) navStack.push("#/" + cur);
    if (navStack.length > 40) navStack.shift();
    if (replace && cur === to) { /* force re-render via app router */ }
    var target = "#/" + to;
    if (location.hash === target && replace) { if (window.__meeraRender) window.__meeraRender(); }
    else location.hash = target;
  }
  function back(fallback) {
    var prev = navStack.pop();
    if (prev) { location.hash = prev; return true; }
    if (CURRENT.name !== "home" && fallback !== null) {
      var fb = fallback || (["home", "orders", "wallet", "profile"].indexOf(CURRENT.name) >= 0 ? "home" : "home");
      if (("#/" + CURRENT.path).replace(/\/$/, "") === "#/" + fb && CURRENT.name === "home") return false;
      navigate(fb, true);
      return true;
    }
    return false;
  }

  window.MF = {
    D: D, state: state, save: save, L: L, isEn: isEn, num: num, money: money, pct: pct, esc: esc, locDigits: locDigits, fmtWhen: fmtWhen, fmtDuration: fmtDuration, clockStr: clockStr, pick: pick, itemName: itemName,
    sha256: sha256, haptic: haptic, toast: toast, openSheet: openSheet, closeSheet: closeSheet, sheetOpen: function () { return SHEET.open; }, dialog: dialog, closeDialog: closeDialog, dialogOpen: function () { return DIALOG.open; }, dialogOk: function () { var f = DIALOG.onOk; DIALOG.open = false; DIALOG.onOk = null; var layer = document.getElementById("layer"); if (layer && !SHEET.open) layer.innerHTML = ""; if (f) f(); },
    me: me, isLoggedIn: isLoggedIn, normalizePhone: normalizePhone, validPhone: validPhone, validEmail: validEmail, signup: signup, login: login, loginByPhone: loginByPhone, googleAccount: googleAccount, markEmailVerified: markEmailVerified, markPhoneVerified: markPhoneVerified, pendingEmailVerification: pendingEmailVerification, setOnboarded: setOnboarded, resetPassword: resetPassword, resetPasswordByVerified: resetPasswordByVerified, findUserByEmail: findUserByEmail, changePassword: changePassword, logout: logout, deleteAccount: deleteAccount, lockRemaining: lockRemaining,
    storeById: storeById, prodById: prodById, areaById: areaById, areaName: areaName, offerByCode: offerByCode, productsOf: productsOf, catName: catName, unitPrice: unitPrice, variantText: variantText,
    cartStore: cartStore, cartLines: cartLines, cartCount: cartCount, cartSubtotal: cartSubtotal, addToCart: addToCart, setQty: setQty, removeLine: removeLine, clearCart: clearCart, lineQty: lineQty,
    calcBill: calcBill, applyCoupon: applyCoupon, removeCoupon: removeCoupon,
    walletCredit: walletCredit, walletDebit: walletDebit, notify: notify, unreadCount: unreadCount, markAllRead: markAllRead, isFav: isFav, toggleFav: toggleFav,
    defaultAddress: defaultAddress, addressById: addressById, saveAddress: saveAddress, deleteAddress: deleteAddress, setDefaultAddress: setDefaultAddress,
    orderById: orderById, placeOrder: placeOrder, orderProgress: orderProgress, cancelOrder: cancelOrder, reorder: reorder, rateOrder: rateOrder, orderItemsText: orderItemsText, elapsedOf: elapsedOf,
    stepLabel: stepLabel, stepList: stepList, progressOf: progressOf,
    calcRide: calcRide, bookRide: bookRide, rideById: rideById, rideProgress: rideProgress, cancelRide: cancelRide, rateRide: rateRide, roadKm: roadKm,
    calcParcel: calcParcel, bookParcel: bookParcel, parcelById: parcelById, parcelProgress: parcelProgress, cancelParcel: cancelParcel, rateParcel: rateParcel,
    trackCodeOf: function (rec) { return rec && rec.track ? String(rec.track) : (rec && rec.id ? String(rec.id) : ""); },
    submitRequest: submitRequest, submitApplication: submitApplication, tick: tick,
    registerRoutes: registerRoutes, routes: ROUTES, navigate: navigate, back: back, parseHash: parseHash, resolve: resolve, current: function () { return CURRENT; }, setCurrent: function (c) { CURRENT = c; }, navStack: navStack
  };
})();
