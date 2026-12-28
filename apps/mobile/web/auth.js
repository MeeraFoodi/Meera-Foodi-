/* Meera Foodi — auth gateway client.
 *
 * Talks to the Cloudflare Worker at https://api.meerafoodi.xyz (services/cloudflare-worker):
 *   POST /v1/otp/send | /v1/otp/verify        phone OTP via SMSGate
 *   POST /v1/email/send | /v1/email/verify    email OTP via Resend
 *   GET  /v1/auth/google/start | /callback    Google OAuth (returns to app via meerafoodi://oauth)
 *   POST /v1/auth/google/exchange             one-time ticket -> profile
 *   GET  /v1/config                           which providers are actually configured
 *
 * Nothing here is simulated: when a provider is not configured on the server the Worker answers
 * 503 *_not_configured and the UI shows an honest message instead of pretending to send.
 */
var MFAuth = (function () {
  var DEFAULT_BASE = "https://api.meerafoodi.xyz";
  var CFG_KEY = "meerafoodi.authcfg.v2";
  var cache = { at: 0, data: null, offline: false };
  try {
    var raw = window.localStorage.getItem(CFG_KEY);
    if (raw) { var c = JSON.parse(raw); if (c && c.data) cache = { at: c.at || 0, data: c.data, offline: false }; }
  } catch (e) {}

  function base() {
    try { var b = window.localStorage.getItem("meerafoodi.apiBase"); if (b) return String(b).replace(/\/$/, ""); } catch (e) {}
    return DEFAULT_BASE;
  }
  function remember(cfg) {
    cache = { at: Date.now(), data: cfg, offline: false };
    try { window.localStorage.setItem(CFG_KEY, JSON.stringify({ at: cache.at, data: cfg })); } catch (e) {}
  }
  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; reject(new Error("timeout")); } }, ms);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
        function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
    });
  }
  function api(path, method, body, ms, token) {
    var opt = { method: method || "GET", headers: { "Accept": "application/json" } };
    if (token) opt.headers["Authorization"] = "Bearer " + token;
    if (body) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    return withTimeout(fetch(base() + path, opt), ms || 12000).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = JSON.parse(txt || "{}"); } catch (e) {}
        if (!data || typeof data !== "object") return { ok: false, status: res.status, error: "server_error" };
        if (!res.ok || data.ok === false) { data.ok = false; data.status = res.status; return data; }
        data.ok = true; data.status = res.status; return data;
      });
    }).catch(function () {
      return { ok: false, status: 0, error: "network" };
    });
  }
  function config(force) {
    /* cached /v1/config (capabilities + map/routing/tracking flags) is reused for 5 minutes */
    if (!force && cache.data && cache.data.capabilities && Date.now() - cache.at < 5 * 60 * 1000) return Promise.resolve(cache.data);
    return api("/v1/config", "GET", null, 6000).then(function (r) {
      if (r && r.ok && r.capabilities) { remember(r); return r; }
      cache.offline = true;
      return cache.data || { ok: false, capabilities: { sms: false, email: false, google: false }, offline: true };
    });
  }
  function caps() {
    var d = cache.data;
    return d && d.capabilities ? d.capabilities : { sms: false, email: false, google: false };
  }
  function known() { return !!cache.data; }
  function offline() { return cache.offline; }

  function sendOtp(phone, purpose) { return api("/v1/otp/send", "POST", { phone: phone, purpose: purpose || "verify" }); }
  function verifyOtp(phone, code) { return api("/v1/otp/verify", "POST", { phone: phone, code: code }); }
  function sendEmail(email, purpose) { return api("/v1/email/send", "POST", { email: email, purpose: purpose || "verify" }); }
  function verifyEmail(email, code) { return api("/v1/email/verify", "POST", { email: email, code: code }); }
  function googleExchange(ticket) { return api("/v1/auth/google/exchange", "POST", { ticket: ticket }); }
  function googleStartUrl(state) { return base() + "/v1/auth/google/start?state=" + encodeURIComponent(state); }

  function msg(code) {
    var bn = MF.state.lang !== "en";
    var M = {
      network: ["সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", "Can't reach the server. Check your internet connection and try again."],
      timeout: ["সার্ভার সময়মতো সাড়া দিচ্ছে না। আবার চেষ্টা করুন।", "The server took too long to respond. Please try again."],
      sms_not_configured: ["SMS গেটওয়ে এখনো সার্ভারে চালু করা হয়নি (SMSGATE_USERNAME / SMSGATE_PASSWORD সেট করা বাকি)।", "The SMS gateway is not switched on yet on the server (SMSGATE_USERNAME / SMSGATE_PASSWORD still need to be set)."],
      email_not_configured: ["ইমেইল সার্ভিস এখনো চালু করা হয়নি (RESEND_API_KEY সেট করা বাকি)।", "The email service is not switched on yet (RESEND_API_KEY still needs to be set)."],
      google_not_configured: ["Google সাইন-ইন এখনো চালু করা হয়নি (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET সেট করা বাকি)।", "Google sign-in is not switched on yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET still need to be set)."],
      too_soon: ["একটু আগেই কোড পাঠানো হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।", "A code was just sent. Please wait a moment before asking again."],
      daily_limit: ["আজকের জন্য কোড পাঠানোর সীমা শেষ। কাল আবার চেষ্টা করুন।", "Today's limit for codes to this number/email is reached. Try again tomorrow."],
      rate_limited: ["অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।", "Too many attempts. Please try again a little later."],
      code_invalid: ["কোডটি সঠিক নয়। আবার দেখে লিখুন।", "That code is not right. Please check and try again."],
      code_expired: ["কোডের মেয়াদ শেষ বা ভুল হয়ে গেছে। নতুন কোড চান।", "The code has expired or was already used. Request a new one."],
      too_many_attempts: ["অনেকবার ভুল কোড দেওয়া হয়েছে। নতুন কোড নিন।", "Too many wrong attempts. Request a new code."],
      invalid_phone: ["সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন ০১৭XXXXXXXX)।", "Enter a valid 11-digit mobile number (e.g. 017XXXXXXXX)."],
      invalid_email: ["সঠিক ইমেইল ঠিকানা লিখুন (যেমন name@gmail.com)।", "Enter a valid email address (e.g. name@gmail.com)."],
      sms_send_failed: ["SMS পাঠানো যায়নি। সার্ভারের SMS গেটওয়ে সংযোগ বা ব্যালেন্স দেখুন।", "The SMS could not be sent. Check the SMS gateway connection or balance on the server."],
      sms_permission_missing: ["SMS পাঠানো যায়নি — গেটওয়ে ফোনের SMSGate অ্যাপে SMS পাঠানোর অনুমতি দেওয়া নেই। ফোনের Settings → Apps → SMSGate → Permissions → SMS → Allow করুন, তারপর আবার চেষ্টা করুন।", "The SMS could not be sent because the SMSGate app on the gateway phone does not have SMS permission. Allow it in Settings → Apps → SMSGate → Permissions → SMS, then try again."],
      email_send_failed: ["ইমেইল পাঠানো যায়নি। সার্ভারের Resend কী ও প্রেরকের ডোমেইন যাচাই করুন।", "The email could not be sent. Check the server's Resend key and verified sender domain."],
      google_failed: ["Google সাইন-ইন সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।", "Google sign-in could not be completed. Please try again."],
      access_denied: ["Google অনুমতি দেওয়া হয়নি। আবার চেষ্টা করুন।", "Google permission was not granted. Please try again."],
      ticket_expired: ["সাইন-ইন লিংকের মেয়াদ শেষ। আবার Google চাপুন।", "The sign-in link expired. Tap Google again."],
      invalid_ticket: ["সাইন-ইন লিংকটি সঠিক নয়। আবার চেষ্টা করুন।", "That sign-in link is not valid. Please try again."],
      server_error: ["সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।", "The server had a problem. Please try again shortly."],
      not_found: ["সার্ভিসটি পাওয়া যায়নি।", "The service was not found."]
    };
    var m = M[code] || M.server_error;
    return bn ? m[0] : m[1];
  }
  return { base: base, api: api, config: config, caps: caps, known: known, offline: offline, sendOtp: sendOtp, verifyOtp: verifyOtp, sendEmail: sendEmail, verifyEmail: verifyEmail, googleExchange: googleExchange, googleStartUrl: googleStartUrl, msg: msg };
})();
