/* Meera Foodi — onboarding, customer login / signup / recovery, Google sign-in, SMS + email verification. */

function menuItemHTML(to, icon, cls, title, sub, chip) {
  return '<button class="menu-item" data-act="go" data-to="' + to + '">' +
    '<span class="menu-ic ' + (cls || "") + '">' + ic(icon, "ic-sm") + '</span>' +
    '<span class="menu-text"><span class="menu-title" style="display:block">' + title + '</span>' + (sub ? '<span class="menu-sub" style="display:block">' + sub + '</span>' : "") + '</span>' +
    (chip || "") + '<span class="menu-arrow">' + ic("right", "ic-sm") + '</span></button>';
}
function initialsOf(name) {
  return String(name || "").trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join("").toUpperCase() || "M";
}
function prettyPhone(p) { return p ? p.replace(/^(\d{5})(\d{6})$/, "$1 $2") : ""; }

/* ------------------------------ ONBOARDING ----------------------------- */
var ONB = { i: 0 };

function viewOnboarding() {
  if (MF.isLoggedIn()) return { html: "", redirect: "home", plain: true };
  var slides = MEDIA.ONBOARDING, n = slides.length;
  if (ONB.i < 0) ONB.i = 0; if (ONB.i > n - 1) ONB.i = n - 1;
  var s = slides[ONB.i];
  var html = '<div class="onb">' +
    '<div class="onb-art"><img src="' + s.img + '" alt="" draggable="false"><div class="onb-shade"></div>' +
      '<div class="onb-top"><div class="onb-logo"><img src="brand/wordmark.png?v=2.12.2" alt="Meera Foodi"></div>' +
        '<button class="onb-lang" data-act="lang-toggle" aria-label="Language">' + (MF.isEn() ? "বাংলা" : "EN") + '</button></div>' +
      '<div class="onb-badge">' + ic("spark", "ic-xs") + ' Meera Foodi</div>' +
    '</div>' +
    '<div class="onb-sheet">' +
      '<div class="onb-dots">' + slides.map(function (_, i) { return '<button class="onb-dot' + (i === ONB.i ? " on" : "") + '" data-act="onb-dot" data-i="' + i + '" aria-label="' + (i + 1) + '"></button>'; }).join("") + '</div>' +
      '<h1 class="onb-title">' + MF.esc(MF.isEn() ? s.title[1] : s.title[0]) + '</h1>' +
      '<p class="onb-text">' + MF.esc(MF.isEn() ? s.text[1] : s.text[0]) + '</p>' +
      '<div class="onb-feats">' +
        '<span>' + ic("bolt", "ic-xs") + ' ' + MF.L("দ্রুত ডেলিভারি", "Fast delivery") + '</span>' +
        '<span>' + ic("pin", "ic-xs") + ' ' + MF.L("লাইভ ম্যাপ ট্র্যাকিং", "Live map tracking") + '</span>' +
        '<span>' + ic("shield", "ic-xs") + ' ' + MF.L("নিরাপদ লগইন", "Secure login") + '</span>' +
      '</div>' +
      '<div class="onb-actions">' +
        (ONB.i < n - 1
          ? '<button class="btn btn-primary btn-lg btn-block" data-act="onb-next">' + MF.L("পরবর্তী", "Next") + ' ' + ic("right", "ic-sm") + '</button>'
          : '<button class="btn btn-primary btn-lg btn-block" data-act="onb-done">' + MF.L("লগইন / রেজিস্টার করুন", "Log in / Register") + ' ' + ic("right", "ic-sm") + '</button>') +
        (ONB.i < n - 1 ? '<button class="btn btn-ghost btn-block" data-act="onb-skip">' + MF.L("এড়িয়ে যান", "Skip") + '</button>' : "") +
      '</div>' +
      '<div class="onb-foot">' + MF.L("অ্যাকাউন্ট না থাকলে এক মিনিটেই খুলে ফেলুন — অর্ডার শুরু করতে লগইন বাধ্যতামূলক।", "New here? Create an account in a minute — login is required to place orders.") + '</div>' +
    '</div></div>';
  return {
    html: html, plain: true,
    onMount: function (root) {
      var art = root.querySelector(".onb-art");
      if (art) art.classList.toggle("flip", ONB.i % 2 === 1);
    }
  };
}
ACTS["onb-next"] = function () { if (ONB.i < MEDIA.ONBOARDING.length - 1) ONB.i++; MF.haptic(8); window.__meeraRender(); };
ACTS["onb-skip"] = function () { MF.setOnboarded(); ONB.i = 0; MF.navigate("login", true); };
ACTS["onb-done"] = function () { MF.setOnboarded(); ONB.i = 0; MF.navigate("login", true); };
ACTS["onb-dot"] = function (el) { ONB.i = +(el.getAttribute("data-i") || 0); window.__meeraRender(); };
ACTS["lang-toggle"] = function () {
  MF.state.lang = MF.state.lang === "en" ? "bn" : "en"; MF.save();
  document.documentElement.setAttribute("lang", MF.state.lang);
  window.__meeraRender();
};
window.__meeraOnbBack = function () {
  if (ONB.i > 0) { ONB.i--; window.__meeraRender(); return "handled"; }
  return "exit";
};

/* -------------------------------- LOGIN ------------------------------- */
var AUTH = {
  mode: "login", err: "", info: "", next: "home", newCode: "", lastPhone: "",
  otp: { sent: false, phone: "", resendAt: 0, busy: false },
  email: { sent: false, email: "", resendAt: 0, busy: false, optional: true },
  google: { busy: false },
  oauthState: "", pendingOtpPhone: "",
  /* registration: customer picks SMS or email OTP, account is created only after the code is verified */
  signupMethod: "sms",
  draft: { name: "", phone: "", email: "", password: "" },
  pending: null,
  /* forgot password: SMS OTP / email OTP / recovery code */
  forgot: { method: "sms", target: "", phone: "", email: "", resendAt: 0, busy: false }
};
var AUTH_TIMER = null;

function safeNext(n) {
  n = String(n || "home").replace(/^#\/?/, "");
  if (!n || n.indexOf("login") === 0 || n.indexOf("verify-") === 0 || n.indexOf("onboarding") === 0 || n.indexOf("//") === 0) return "home";
  return n;
}
function authPwField(name, label, ph, autocomplete, value) {
  return '<div class="field"><label for="af-' + name + '">' + label + '</label><div class="input-wrap">' + ic("lock", "ic-sm") +
    '<input class="input has-eye" id="af-' + name + '" name="' + name + '" type="password" autocomplete="' + autocomplete + '" placeholder="' + ph + '" maxlength="64" data-input="auth-pw" value="' + MF.esc(value || "") + '">' +
    '<button type="button" class="eye" data-act="toggle-pw" aria-label="' + MF.L("পাসওয়ার্ড দেখান", "Show password") + '">' + ic("eye", "ic-sm") + '</button></div></div>';
}
function authPhoneField(value, id) {
  return '<div class="field"><label for="' + (id || "af-phone") + '">' + MF.L("মোবাইল নম্বর", "Mobile number") + '</label><div class="input-wrap">' + ic("phone", "ic-sm") +
    '<input class="input num" id="' + (id || "af-phone") + '" name="phone" type="tel" inputmode="numeric" autocomplete="tel" maxlength="16" placeholder="01XXXXXXXXX" value="' + MF.esc(value || "") + '" data-input="auth-phone"></div></div>';
}
function authEmailField(value, id, label) {
  return '<div class="field"><label for="' + (id || "af-email") + '">' + (label || MF.L("ইমেইল (Gmail) — যাচাইয়ের জন্য", "Email (Gmail) — for verification")) + '</label><div class="input-wrap">' + ic("mail", "ic-sm") +
    '<input class="input" id="' + (id || "af-email") + '" name="email" type="email" inputmode="email" autocomplete="email" maxlength="80" placeholder="you@gmail.com" value="' + MF.esc(value || "") + '"></div></div>';
}
function otpField(name, id) {
  return '<div class="field"><label for="' + id + '">' + MF.L("৬ সংখ্যার কোড", "6-digit code") + '</label><div class="input-wrap">' + ic("shield", "ic-sm") +
    '<input class="input num otp-input" id="' + id + '" name="' + name + '" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="• • • • • •" data-input="otp-digits"></div></div>';
}
function authErrHTML() {
  return AUTH.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(AUTH.err) + '</div></div>' : "";
}
function authInfoHTML() {
  return AUTH.info ? '<div class="alert alert-info" role="status"><span aria-hidden="true">' + ic("clock", "ic-sm") + '</span><div>' + MF.esc(AUTH.info) + '</div></div>' : "";
}
function googleBtnHTML(label) {
  var g = '<svg class="g-ic" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.3-.4-3.5z"/></svg>';
  return '<button type="button" class="btn btn-google btn-block" data-act="google-signin">' + g + '<span>' + (label || MF.L("Google দিয়ে সাইন-ইন করুন", "Sign in with Google")) + '</span></button>';
}
function authTimerStart(root) {
  if (AUTH_TIMER) { clearInterval(AUTH_TIMER); AUTH_TIMER = null; }
  AUTH_TIMER = setInterval(function () {
    var now = Date.now();
    root.querySelectorAll("[data-resend-at]").forEach(function (el) {
      var at = +el.getAttribute("data-resend-at") || 0, left = Math.max(0, Math.ceil((at - now) / 1000));
      el.textContent = left > 0 ? MF.L(MF.locDigits(left) + " সেকেন্ড পরে আবার পাঠান", "Resend in " + MF.locDigits(left) + "s") : MF.L("কোড পাননি? আবার পাঠান", "Didn't get it? Resend code");
      el.classList.toggle("waiting", left > 0);
      el.setAttribute("data-wait", left > 0 ? "1" : "0");
    });
  }, 500);
}

function authHeroHTML() {
  return '<div class="authx-hero">' +
    '<img class="authx-bg" src="img/banners/food.jpg" alt="" draggable="false">' +
    '<div class="authx-shade"></div>' +
    '<div class="authx-top"><div class="auth-logo-plate"><img src="brand/wordmark.png?v=2.12.2" alt="Meera Foodi"></div>' +
      '<button class="onb-lang" data-act="lang-toggle" aria-label="Language">' + (MF.isEn() ? "বাংলা" : "EN") + '</button></div>' +
    '<div class="authx-copy"><h1>' + MF.L("স্বাগতম<br>Meera Foodi-তে", "Welcome to<br>Meera Foodi") + '</h1>' +
      '<p>' + MF.L("খাবার, মুদি, শপিং, রাইড ও পার্সেল — সব এক অ্যাপে।", "Food, grocery, shopping, rides & parcels — all in one app.") + '</p></div>' +
  '</div>';
}

function viewLogin(params, query) {
  var next = safeNext(query && query.next);
  if (AUTH.next !== next) { AUTH.next = next; AUTH.err = ""; }
  if (MF.isLoggedIn() && AUTH.mode !== "done" && AUTH.mode !== "email") return { html: "", redirect: next, plain: true };

  if (typeof MFAuth !== "undefined") MFAuth.config(false);

  // Google redirect can land while the login view is not open (e.g. cold start from meerafoodi://oauth)
  var panel = "";

  if (AUTH.mode === "done") {
    var meNow = MF.me();
    var meU = meNow || {};
    var hasEmail = !!(meU.email && !meU.emailVerified);
    panel =
      '<div class="center" style="padding:8px 0 4px">' +
        '<div class="success-badge">' + ic("check", "ic-lg") + '</div>' +
        '<div class="h1">' + MF.L("অ্যাকাউন্ট তৈরি হয়েছে!", "Your account is ready!") + '</div>' +
        '<p class="small muted mt-1" style="line-height:1.6">' + MF.L("স্বাগতম, <b>" + MF.esc(meNow ? meNow.name : "") + "</b>। আপনার ওয়ালেটে <b>৳১০০ স্বাগতম বোনাস</b> যোগ হয়েছে।", "Welcome, <b>" + MF.esc(meNow ? meNow.name : "") + "</b>. A <b>৳100 welcome bonus</b> has been added to your wallet.") + '</p>' +
        '<div class="alert alert-warn mt-3" style="text-align:left"><span aria-hidden="true">' + ic("shield", "ic-sm") + '</span><div>' + MF.L("নিচের <b>রিকভারি কোড</b>টি এখনই কপি করে নিরাপদ জায়গায় রেখে দিন — এটি পরে আর দেখানো হবে না। পাসওয়ার্ড ভুলে গেলে রিকভারি কোড, অথবা রেজিস্টার্ড মোবাইলে SMS OTP / ইমেইলে OTP দিয়েও রিসেট করা যাবে।", "Copy and save the <b>recovery code</b> below right now — it will not be shown again. If you forget your password you can reset it with this code, or with an SMS OTP on your registered mobile / an OTP sent to your email.") + '</div></div>' +
        '<div class="recovery-code" id="recoveryCode">' + MF.esc(AUTH.newCode) + '</div>' +
        '<button class="btn btn-outline btn-block" data-act="copy-recovery">' + ic("copy", "ic-sm") + MF.L("কোড কপি করুন", "Copy code") + '</button>' +
        '<button class="btn btn-primary btn-lg btn-block mt-2" data-act="auth-done">' + (hasEmail ? MF.L("ইমেইল যাচাই করুন", "Verify email") : MF.L("এগিয়ে যান", "Continue")) + ' ' + ic("right", "ic-sm") + '</button>' +
      '</div>';
  } else if (AUTH.mode === "email") {
    var em = AUTH.email;
    panel =
      '<button class="text-btn" data-act="email-skip" style="margin-bottom:6px">' + ic("back", "ic-xs") + MF.L("পরে করব", "Do it later") + '</button>' +
      '<div class="authx-icon">' + ic("mail", "ic-lg") + '</div>' +
      '<div class="h2" style="margin-bottom:4px">' + MF.L("ইমেইল যাচাই করুন", "Verify your email") + '</div>' +
      '<p class="small muted" style="margin-bottom:12px;line-height:1.6">' + MF.L("আমরা <b>" + MF.esc(em.email) + "</b>-এ ৬ সংখ্যার একটি কোড পাঠিয়েছি (Resend ইমেইল সার্ভিসের মাধ্যমে)। কোডটি নিচে লিখুন।", "We sent a 6-digit code to <b>" + MF.esc(em.email) + "</b> via the Resend email service. Enter it below.") + '</p>' +
      (em.busy ? '<div class="authx-busy"><span class="spinner"></span> ' + MF.L("কোড পাঠানো হচ্ছে…", "Sending code…") + '</div>' : "") +
      authInfoHTML() + authErrHTML() +
      (em.sent ? '<form class="form" data-form="email-verify" autocomplete="off" novalidate>' + otpField("code", "af-ecode") +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("যাচাই করুন", "Verify") + '</button></form>' +
        '<button class="text-btn btn-block center mt-2" data-act="email-resend" data-resend-at="' + em.resendAt + '">' + MF.L("কোড পাননি? আবার পাঠান", "Didn't get it? Resend code") + '</button>'
        : '<button class="btn btn-primary btn-lg btn-block" data-act="email-resend" data-resend-at="' + em.resendAt + '">' + ic("mail", "ic-sm") + MF.L("কোড পাঠান", "Send code") + '</button>');
  } else if (AUTH.mode === "otp") {
    var ot = AUTH.otp;
    panel =
      '<button class="text-btn" data-act="auth-mode" data-v="login" style="margin-bottom:6px">' + ic("back", "ic-xs") + MF.L("পাসওয়ার্ড দিয়ে লগইনে ফিরুন", "Back to password login") + '</button>' +
      '<div class="authx-icon">' + ic("phone", "ic-lg") + '</div>' +
      '<div class="h2" style="margin-bottom:4px">' + MF.L("SMS OTP দিয়ে লগইন", "Log in with SMS OTP") + '</div>' +
      '<p class="small muted" style="margin-bottom:12px;line-height:1.6">' + MF.L("আপনার মোবাইল নম্বরে ৬ সংখ্যার কোড পাঠানো হবে (SMS Gate গেটওয়ে দিয়ে)। এটি শুধু রেজিস্টার্ড অ্যাকাউন্টের জন্য।", "We'll text a 6-digit code to your mobile number via the SMS Gate gateway. This works for registered accounts.") + '</p>' +
      authInfoHTML() + authErrHTML() +
      (ot.busy ? '<div class="authx-busy"><span class="spinner"></span> ' + MF.L("সার্ভারের সাথে কথা বলছে…", "Talking to the server…") + '</div>' : "") +
      (!ot.sent
        ? '<form class="form" data-form="otp-send" autocomplete="off" novalidate>' + authPhoneField(ot.phone || AUTH.lastPhone, "af-ophone") +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("shield", "ic-sm") + MF.L("কোড পাঠান", "Send code") + '</button></form>'
        : '<form class="form" data-form="otp-verify" autocomplete="off" novalidate>' +
          '<div class="otp-target">' + ic("phone", "ic-xs") + ' ' + MF.esc(MF.locDigits(ot.phone)) + ' <button type="button" class="link" data-act="otp-change">' + MF.L("বদলান", "Change") + '</button></div>' +
          otpField("code", "af-ocode") +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("যাচাই করে লগইন করুন", "Verify & log in") + '</button></form>' +
          '<button class="text-btn btn-block center mt-2" data-act="otp-resend" data-resend-at="' + ot.resendAt + '">' + MF.L("কোড পাননি? আবার পাঠান", "Didn't get it? Resend code") + '</button>');
  } else if (AUTH.mode === "login" || AUTH.mode === "signup") {
    var isLogin = AUTH.mode === "login";
    panel += '<div class="auth-tabs" role="tablist">' +
      '<button class="auth-tab' + (isLogin ? " on" : "") + '" role="tab" aria-selected="' + isLogin + '" data-act="auth-mode" data-v="login">' + MF.L("লগইন", "Log in") + '</button>' +
      '<button class="auth-tab' + (!isLogin ? " on" : "") + '" role="tab" aria-selected="' + (!isLogin) + '" data-act="auth-mode" data-v="signup">' + MF.L("রেজিস্টার", "Register") + '</button></div>';
    if (isLogin) {
      panel += authInfoHTML() +
        '<form class="form" data-form="auth" autocomplete="off" novalidate>' +
          authPhoneField(AUTH.lastPhone) +
          authPwField("password", MF.L("পাসওয়ার্ড", "Password"), MF.L("আপনার পাসওয়ার্ড", "Your password"), "current-password") +
          '<div style="text-align:right;margin-top:-6px"><button type="button" class="text-btn" data-act="auth-mode" data-v="forgot">' + MF.L("পাসওয়ার্ড ভুলে গেছেন?", "Forgot password?") + '</button></div>' +
          authErrHTML() +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("lock", "ic-sm") + MF.L("লগইন করুন", "Log in") + '</button>' +
        '</form>' +
        '<div class="authx-div"><span>' + MF.L("অথবা", "or") + '</span></div>' +
        googleBtnHTML(MF.L("Google দিয়ে সরাসরি সাইন-ইন", "Continue directly with Google")) +
        '<button type="button" class="btn btn-outline btn-block mt-2" data-act="otp-start">' + ic("phone", "ic-sm") + MF.L("SMS OTP দিয়ে লগইন করুন", "Log in with SMS OTP") + '</button>' +
        '<div class="auth-foot">' + MF.L("নতুন গ্রাহক?", "New customer?") + ' <button class="link" data-act="auth-mode" data-v="signup">' + MF.L("বিনামূল্যে অ্যাকাউন্ট খুলুন", "Create a free account") + '</button></div>';
    } else {
      var dots = '<div class="strength" id="pwStrength" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';
      var dr = AUTH.draft || {};
      var byEmail = AUTH.signupMethod === "email";
      panel += authInfoHTML() +
        '<form class="form" data-form="auth" autocomplete="off" novalidate>' +
          '<div class="field"><label for="af-name">' + MF.L("পূর্ণ নাম", "Full name") + '</label><div class="input-wrap">' + ic("user", "ic-sm") +
            '<input class="input" id="af-name" name="name" type="text" autocomplete="name" maxlength="40" placeholder="' + MF.L("যেমন: রাফিয়া আক্তার", "e.g. Rafia Akter") + '" value="' + MF.esc(dr.name || "") + '"></div></div>' +
          authPhoneField(dr.phone || "") +
          authEmailField(dr.email || "", "af-email", byEmail ? MF.L("ইমেইল (Gmail) — এখানে OTP পাঠানো হবে", "Email (Gmail) — OTP will be sent here") : MF.L("ইমেইল (Gmail) — ঐচ্ছিক (পরে যাচাই করা যাবে)", "Email (Gmail) — optional (can verify later)")) +
          '<div class="field"><label>' + MF.L("OTP কোথায় পাবেন?", "Where do you want the OTP?") + '</label>' +
            '<div class="pick-two" role="radiogroup" aria-label="' + MF.L("OTP মাধ্যম", "OTP method") + '">' +
              '<button type="button" class="pick-opt' + (!byEmail ? " on" : "") + '" role="radio" aria-checked="' + (!byEmail) + '" data-act="signup-method" data-v="sms">' + ic("phone", "ic-sm") + '<span><b>' + MF.L("মোবাইল SMS", "Mobile SMS") + '</b><small>' + MF.L("নম্বরে ৬ সংখ্যার কোড", "6-digit code by SMS") + '</small></span></button>' +
              '<button type="button" class="pick-opt' + (byEmail ? " on" : "") + '" role="radio" aria-checked="' + (byEmail) + '" data-act="signup-method" data-v="email">' + ic("mail", "ic-sm") + '<span><b>' + MF.L("ইমেইল (Gmail)", "Email (Gmail)") + '</b><small>' + MF.L("ইমেইলে ৬ সংখ্যার কোড", "6-digit code by email") + '</small></span></button>' +
            '</div></div>' +
          authPwField("password", MF.L("পাসওয়ার্ড", "Password"), MF.L("কমপক্ষে ৬ অক্ষর", "At least 6 characters"), "new-password", dr.password || "") + dots +
          authPwField("password2", MF.L("পাসওয়ার্ড আবার লিখুন", "Confirm password"), MF.L("একই পাসওয়ার্ড আবার লিখুন", "Re-enter the same password"), "new-password", dr.password || "") +
          authErrHTML() +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("shield", "ic-sm") + (byEmail ? MF.L("ইমেইলে OTP পাঠান", "Send OTP to email") : MF.L("SMS-এ OTP পাঠান", "Send OTP by SMS")) + '</button>' +
          '<div class="hint center">' + MF.L("পরের ধাপে " + (byEmail ? "ইমেইলে" : "মোবাইলে") + " পাঠানো ৬ সংখ্যার OTP দিয়ে যাচাই হলেই অ্যাকাউন্ট তৈরি হবে।", "Your account is created after you verify the 6-digit OTP sent " + (byEmail ? "to your email" : "by SMS") + " in the next step.") + '</div>' +
          '<div class="hint center">' + MF.L("অ্যাকাউন্ট খুললে আপনি আমাদের", "By creating an account you agree to our") + ' <a class="link" href="#/policies">' + MF.L("শর্তাবলী ও নীতিমালায়", "terms & policies") + '</a> ' + MF.L("সম্মত হচ্ছেন।", "and consent to them.") + '</div>' +
        '</form>' +
        '<div class="authx-div"><span>' + MF.L("অথবা", "or") + '</span></div>' +
        googleBtnHTML(MF.L("Google দিয়ে অ্যাকাউন্ট খুলুন", "Sign up with Google")) +
        '<div class="auth-foot">' + MF.L("আগে থেকেই অ্যাকাউন্ট আছে?", "Already have an account?") + ' <button class="link" data-act="auth-mode" data-v="login">' + MF.L("লগইন করুন", "Log in") + '</button></div>';
    }
  } else if (AUTH.mode === "signup-otp") {
    var sp = AUTH.pending || {};
    var spEmail = sp.method === "email";
    var spTarget = spEmail ? sp.email : sp.phone;
    panel =
      '<button class="text-btn" data-act="signup-change" style="margin-bottom:6px">' + ic("back", "ic-xs") + MF.L("তথ্য বদলান", "Edit details") + '</button>' +
      '<div class="authx-icon">' + ic(spEmail ? "mail" : "phone", "ic-lg") + '</div>' +
      '<div class="h2" style="margin-bottom:4px">' + (spEmail ? MF.L("ইমেইল যাচাই করুন", "Verify your email") : MF.L("মোবাইল নম্বর যাচাই করুন", "Verify your mobile number")) + '</div>' +
      '<p class="small muted" style="margin-bottom:12px;line-height:1.6">' + (spEmail
        ? MF.L("<b>" + MF.esc(spTarget || "") + "</b>-এ ৬ সংখ্যার OTP পাঠানো হয়েছে। কোডটি নিচে লিখে অ্যাকাউন্ট খুলুন।", "We sent a 6-digit OTP to <b>" + MF.esc(spTarget || "") + "</b> by email. Enter it below to create your account.")
        : MF.L("<b>" + MF.locDigits(spTarget || "") + "</b> নম্বরে ৬ সংখ্যার OTP পাঠানো হয়েছে। কোডটি নিচে লিখে অ্যাকাউন্ট খুলুন।", "We sent a 6-digit OTP to <b>" + MF.locDigits(spTarget || "") + "</b> by SMS. Enter it below to create your account.")) + '</p>' +
      (sp.busy ? '<div class="authx-busy"><span class="spinner"></span> ' + MF.L("OTP পাঠানো হচ্ছে…", "Sending OTP…") + '</div>' : "") +
      authInfoHTML() + authErrHTML() +
      '<form class="form" data-form="signup-otp" autocomplete="off" novalidate>' +
        '<div class="otp-target">' + ic(spEmail ? "mail" : "phone", "ic-xs") + ' ' + MF.esc(spEmail ? (spTarget || "") : MF.locDigits(spTarget || "")) + ' <button type="button" class="link" data-act="signup-change">' + MF.L("বদলান", "Change") + '</button></div>' +
        otpField("code", "af-scode") +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("যাচাই করে অ্যাকাউন্ট খুলুন", "Verify & create account") + '</button>' +
      '</form>' +
      '<button class="text-btn btn-block center mt-2" data-act="signup-resend" data-resend-at="' + (sp.resendAt || 0) + '">' + MF.L("কোড পাননি? আবার পাঠান", "Didn't get it? Resend OTP") + '</button>';
  } else if (AUTH.mode === "forgot-otp") {
    var fo = AUTH.forgot || {};
    var foEmail = fo.method === "email";
    var foTarget = fo.target || "";
    panel =
      '<button class="text-btn" data-act="forgot-back" style="margin-bottom:6px">' + ic("back", "ic-xs") + MF.L("নম্বর/ইমেইল বদলান", "Change number/email") + '</button>' +
      '<div class="authx-icon">' + ic(foEmail ? "mail" : "phone", "ic-lg") + '</div>' +
      '<div class="h2" style="margin-bottom:4px">' + MF.L("OTP দিয়ে যাচাই করুন", "Verify with OTP") + '</div>' +
      '<p class="small muted" style="margin-bottom:12px;line-height:1.6">' + (foEmail
        ? MF.L("<b>" + MF.esc(foTarget) + "</b>-এ ৬ সংখ্যার রিসেট কোড পাঠানো হয়েছে (Resend ইমেইল সার্ভিস)। কোডটি যাচাই হলে নতুন পাসওয়ার্ড দিতে পারবেন।", "A 6-digit reset code was sent to <b>" + MF.esc(foTarget) + "</b> via the Resend email service. Once verified you can set a new password.")
        : MF.L("<b>" + MF.locDigits(foTarget) + "</b> নম্বরে ৬ সংখ্যার রিসেট কোড SMS-এ পাঠানো হয়েছে (SMS Gate)। কোডটি যাচাই হলে নতুন পাসওয়ার্ড দিতে পারবেন।", "A 6-digit reset code was sent by SMS to <b>" + MF.locDigits(foTarget) + "</b> via the SMS Gate gateway. Once verified you can set a new password.")) + '</p>' +
      (fo.busy ? '<div class="authx-busy"><span class="spinner"></span> ' + MF.L("সার্ভারের সাথে কথা বলছে…", "Talking to the server…") + '</div>' : "") +
      authInfoHTML() + authErrHTML() +
      '<form class="form" data-form="forgot-otp" autocomplete="off" novalidate>' +
        '<div class="otp-target">' + ic(foEmail ? "mail" : "phone", "ic-xs") + ' ' + MF.esc(foEmail ? foTarget : MF.locDigits(foTarget)) + ' <button type="button" class="link" data-act="forgot-back">' + MF.L("বদলান", "Change") + '</button></div>' +
        otpField("code", "af-fcode") +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("যাচাই করুন", "Verify") + '</button>' +
      '</form>' +
      '<button class="text-btn btn-block center mt-2" data-act="forgot-resend" data-resend-at="' + (fo.resendAt || 0) + '">' + MF.L("কোড পাননি? আবার পাঠান", "Didn't get it? Resend code") + '</button>';
  } else if (AUTH.mode === "forgot-reset") {
    panel =
      '<div class="authx-icon">' + ic("lock", "ic-lg") + '</div>' +
      '<div class="h2" style="margin-bottom:4px">' + MF.L("নতুন পাসওয়ার্ড দিন", "Set a new password") + '</div>' +
      '<p class="small muted" style="margin-bottom:12px;line-height:1.6">' + MF.L("OTP যাচাই সম্পন্ন হয়েছে। এখন আপনার অ্যাকাউন্টের জন্য একটি নতুন পাসওয়ার্ড ঠিক করুন (কমপক্ষে ৬ অক্ষর)।", "OTP verification is complete. Now choose a new password for your account (at least 6 characters).") + '</p>' +
      authErrHTML() +
      '<form class="form" data-form="forgot-reset" autocomplete="off" novalidate>' +
        authPwField("password", MF.L("নতুন পাসওয়ার্ড", "New password"), MF.L("কমপক্ষে ৬ অক্ষর", "At least 6 characters"), "new-password") +
        authPwField("password2", MF.L("নতুন পাসওয়ার্ড আবার লিখুন", "Confirm new password"), MF.L("একই পাসওয়ার্ড আবার লিখুন", "Re-enter the same password"), "new-password") +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("পাসওয়ার্ড পরিবর্তন করুন", "Change password") + '</button>' +
      '</form>';
  } else {
    // forgot password — choose SMS OTP, email OTP or the recovery code
    var fg = AUTH.forgot || { method: "sms" };
    var fMethod = fg.method === "email" ? "email" : (fg.method === "code" ? "code" : "sms");
    panel += '<button class="text-btn" data-act="auth-mode" data-v="login" style="margin-bottom:6px">' + ic("back", "ic-xs") + MF.L("লগইনে ফিরুন", "Back to login") + '</button>' +
      '<div class="h2" style="margin-bottom:4px">' + MF.L("পাসওয়ার্ড রিসেট করুন", "Reset your password") + '</div>' +
      '<p class="small muted" style="margin-bottom:12px;line-height:1.6">' + MF.L("OTP দিয়ে রিসেট করলে আপনার রেজিস্টার্ড মোবাইল নম্বর বা ইমেইলে পাঠানো ৬ সংখ্যার কোড যাচাই হবে। চাইলে আগের ৮ অক্ষরের রিকভারি কোডও ব্যবহার করতে পারেন।", "With OTP reset, a 6-digit code sent to your registered mobile number or email is verified. You can still use your 8-character recovery code instead.") + '</p>' +
      '<div class="pick-two" role="radiogroup" aria-label="' + MF.L("রিসেটের মাধ্যম", "Reset method") + '">' +
        '<button type="button" class="pick-opt' + (fMethod === "sms" ? " on" : "") + '" role="radio" aria-checked="' + (fMethod === "sms") + '" data-act="forgot-method" data-v="sms">' + ic("phone", "ic-sm") + '<span><b>' + MF.L("মোবাইল SMS OTP", "Mobile SMS OTP") + '</b><small>' + MF.L("নম্বরে ৬ সংখ্যার কোড", "6-digit code by SMS") + '</small></span></button>' +
        '<button type="button" class="pick-opt' + (fMethod === "email" ? " on" : "") + '" role="radio" aria-checked="' + (fMethod === "email") + '" data-act="forgot-method" data-v="email">' + ic("mail", "ic-sm") + '<span><b>' + MF.L("ইমেইল OTP", "Email OTP") + '</b><small>' + MF.L("ইমেইলে ৬ সংখ্যার কোড", "6-digit code by email") + '</small></span></button>' +
        '<button type="button" class="pick-opt wide' + (fMethod === "code" ? " on" : "") + '" role="radio" aria-checked="' + (fMethod === "code") + '" data-act="forgot-method" data-v="code">' + ic("shield", "ic-sm") + '<span><b>' + MF.L("রিকভারি কোড", "Recovery code") + '</b><small>' + MF.L("অ্যাকাউন্ট খোলার সময় পাওয়া ৮ অক্ষরের কোড", "8-character code shown when you signed up") + '</small></span></button>' +
      '</div>' +
      (fg.busy ? '<div class="authx-busy" style="margin-top:12px"><span class="spinner"></span> ' + MF.L("সার্ভারের সাথে কথা বলছে…", "Talking to the server…") + '</div>' : "") +
      authInfoHTML() + authErrHTML() +
      (fMethod === "sms"
        ? '<form class="form" data-form="forgot-send" autocomplete="off" novalidate>' + authPhoneField(fg.phone || AUTH.lastPhone) +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("shield", "ic-sm") + MF.L("SMS-এ OTP পাঠান", "Send OTP by SMS") + '</button>' +
          '<div class="hint center">' + MF.L("OTP শুধু এই ডিভাইসে আগে রেজিস্টার্ড মোবাইল নম্বরেই পাঠানো যায়।", "OTP can only be sent to a mobile number registered on this device.") + '</div></form>'
        : fMethod === "email"
        ? '<form class="form" data-form="forgot-send" autocomplete="off" novalidate>' + authEmailField(fg.email || "", "af-femail", MF.L("রেজিস্টার্ড ইমেইল (Gmail)", "Registered email (Gmail)")) +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("mail", "ic-sm") + MF.L("ইমেইলে OTP পাঠান", "Send OTP by email") + '</button>' +
          '<div class="hint center">' + MF.L("OTP শুধু এই ডিভাইসে আগে রেজিস্টার্ড ইমেইল ঠিকানাতেই পাঠানো যায়।", "OTP can only be sent to an email address registered on this device.") + '</div></form>'
        : '<form class="form" data-form="auth" autocomplete="off" novalidate>' +
          authPhoneField(AUTH.lastPhone || fg.phone || "") +
          '<div class="field"><label for="af-code">' + MF.L("রিকভারি কোড", "Recovery code") + '</label><div class="input-wrap">' + ic("shield", "ic-sm") +
            '<input class="input num" id="af-code" name="code" type="text" autocapitalize="characters" autocomplete="off" maxlength="14" placeholder="MF-XXXX-XXXX" style="padding-left:44px;text-transform:uppercase;letter-spacing:.06em"></div></div>' +
          authPwField("password", MF.L("নতুন পাসওয়ার্ড", "New password"), MF.L("কমপক্ষে ৬ অক্ষর", "At least 6 characters"), "new-password") +
          authPwField("password2", MF.L("নতুন পাসওয়ার্ড আবার লিখুন", "Confirm new password"), MF.L("একই পাসওয়ার্ড আবার লিখুন", "Re-enter the same password"), "new-password") +
          '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("পাসওয়ার্ড পরিবর্তন করুন", "Change password") + '</button>' +
          '<div class="hint center">' + MF.L("রিকভারি কোড অ্যাকাউন্ট খোলার সময় একবার দেখানো হয় — নিরাপদে রাখুন।", "The recovery code is shown once when you create your account — keep it safe.") + '</div>' +
        '</form>');
  }

  var html = '<div class="auth authx">' + authHeroHTML() +
    '<div class="auth-panel authx-panel">' +
      (AUTH.google.busy ? '<div class="authx-busy"><span class="spinner"></span> ' + MF.L("Google সাইন-ইন যাচাই হচ্ছে…", "Verifying Google sign-in…") + '</div>' : "") +
      panel + '</div></div>';
  return {
    html: html, plain: true,
    onMount: function (root) { authTimerStart(root); }
  };
}
window.__meeraAuthBack = function () {
  if (AUTH.mode === "email") { skipEmailStep(); return true; }
  if (AUTH.mode === "signup-otp") { backToSignup(); return true; }
  if (AUTH.mode === "forgot-otp" || AUTH.mode === "forgot-reset") {
    AUTH.mode = "forgot"; AUTH.err = ""; AUTH.info = "";
    AUTH.forgot.target = ""; AUTH.forgot.busy = false; AUTH.forgot.resendAt = 0;
    window.__meeraRender(); return true;
  }
  if (AUTH.mode === "otp" || AUTH.mode === "forgot" || AUTH.mode === "signup") { AUTH.mode = "login"; AUTH.err = ""; AUTH.info = ""; window.__meeraRender(); return true; }
  if (AUTH.mode === "login" && AUTH.otp && AUTH.otp.sent) { AUTH.otp.sent = false; AUTH.err = ""; window.__meeraRender(); return true; }
  return false;
};

ACTS["auth-mode"] = function (el) {
  if (AUTH.mode === "signup" && AUTH.draft) captureSignupDraft();
  var nextMode = el.getAttribute("data-v") || "login";
  if (AUTH.mode === "signup-otp") AUTH.pending = null;
  AUTH.mode = nextMode;
  AUTH.err = ""; AUTH.info = "";
  if (AUTH.mode === "otp") { AUTH.otp = { sent: false, phone: AUTH.lastPhone || "", resendAt: 0, busy: false }; }
  if (AUTH.mode === "forgot") { AUTH.forgot.target = ""; AUTH.forgot.busy = false; AUTH.forgot.resendAt = 0; }
  window.__meeraRender();
};
function captureSignupDraft() {
  var form = document.querySelector('#view form[data-form="auth"]');
  if (!form) return;
  var g = function (n) { var f = form.querySelector('[name="' + n + '"]'); return f ? f.value : ""; };
  AUTH.draft = { name: g("name"), phone: g("phone"), email: g("email"), password: g("password") };
}
function backToSignup() {
  var sp = AUTH.pending;
  if (sp) AUTH.draft = { name: sp.name || "", phone: sp.phone || "", email: sp.email || "", password: sp.password || "" };
  AUTH.pending = null;
  AUTH.mode = "signup";
  AUTH.err = ""; AUTH.info = "";
  window.__meeraRender();
}
ACTS["signup-method"] = function (el) {
  captureSignupDraft();
  AUTH.signupMethod = el.getAttribute("data-v") === "email" ? "email" : "sms";
  AUTH.err = ""; AUTH.info = "";
  window.__meeraRender();
};
ACTS["signup-change"] = function () { backToSignup(); };
ACTS["signup-resend"] = function (el) {
  if (el.getAttribute("data-wait") === "1") return;
  if (!AUTH.pending || AUTH.pending.busy) return;
  sendSignupOtp(true);
};
ACTS["otp-start"] = function () {
  AUTH.mode = "otp"; AUTH.err = ""; AUTH.info = "";
  AUTH.otp = { sent: false, phone: AUTH.lastPhone || "", resendAt: 0, busy: false };
  window.__meeraRender();
};
ACTS["otp-change"] = function () { AUTH.otp.sent = false; AUTH.err = ""; AUTH.info = ""; window.__meeraRender(); };
ACTS["otp-resend"] = function (el) {
  if (el.getAttribute("data-wait") === "1") return;
  requestOtp(AUTH.otp.phone, true);
};
ACTS["email-resend"] = function (el) {
  if (el.getAttribute("data-wait") === "1") return;
  requestEmailCode(AUTH.email.email, true);
};
ACTS["email-skip"] = function () { skipEmailStep(); };
function skipEmailStep() {
  AUTH.mode = "login"; AUTH.err = ""; AUTH.info = "";
  var next = AUTH.next || "home";
  MF.navigate(next, true);
}
function errKeyFor(r) {
  if (!r) return "server_error";
  if (r.error === "network" || r.status === 0) return "network";
  return r.error || "server_error";
}
function ensureLoginRoute() {
  if (MF.current().name !== "login") MF.navigate("login?next=" + encodeURIComponent(AUTH.next || "home"), true);
}
function requestOtp(phone, isResend) {
  phone = MF.normalizePhone(phone);
  if (!MF.validPhone(phone)) { AUTH.err = MFAuth.msg("invalid_phone"); window.__meeraRender(); return; }
  AUTH.err = ""; AUTH.info = ""; AUTH.otp.busy = true; AUTH.otp.phone = phone;
  window.__meeraRender();
  MFAuth.config(true).then(function (cfg) {
    if (cfg && cfg.offline) { AUTH.otp.busy = false; AUTH.err = MFAuth.msg("network"); window.__meeraRender(); return; }
    if (!cfg.capabilities || !cfg.capabilities.sms) { AUTH.otp.busy = false; AUTH.err = MFAuth.msg("sms_not_configured"); window.__meeraRender(); return; }
    return MFAuth.sendOtp(phone, "login").then(function (r) {
      AUTH.otp.busy = false;
      if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
      AUTH.otp.sent = true;
      AUTH.otp.resendAt = Date.now() + ((r.resendIn || 60) * 1000);
      AUTH.info = MF.L("কোড পাঠানো হয়েছে " + MF.locDigits(phone) + " নম্বরে · " + MF.locDigits(Math.round((r.expiresIn || 300) / 60)) + " মিনিট বৈধ", "Code sent to " + MF.locDigits(phone) + " · valid for " + MF.locDigits(Math.round((r.expiresIn || 300) / 60)) + " minutes");
      window.__meeraRender();
    });
  });
}
/* ---------------- registration OTP (SMS or email chosen by customer) ---------------- */
function sendSignupOtp(isResend) {
  var sp = AUTH.pending;
  if (!sp) { AUTH.mode = "signup"; window.__meeraRender(); return; }
  var isEmail = sp.method === "email";
  var target = isEmail ? sp.email : sp.phone;
  AUTH.err = ""; AUTH.info = ""; sp.busy = true; window.__meeraRender();
  MFAuth.config(true).then(function (cfg) {
    if (cfg && cfg.offline) { sp.busy = false; AUTH.err = MFAuth.msg("network"); window.__meeraRender(); return; }
    if (!cfg.capabilities || !cfg.capabilities[isEmail ? "email" : "sms"]) { sp.busy = false; AUTH.err = MFAuth.msg(isEmail ? "email_not_configured" : "sms_not_configured"); window.__meeraRender(); return; }
    var call = isEmail ? MFAuth.sendEmail(target, "verify") : MFAuth.sendOtp(target, "verify");
    return call.then(function (r) {
      sp.busy = false;
      if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
      sp.sent = true;
      sp.resendAt = Date.now() + ((r.resendIn || 60) * 1000);
      var mins = Math.round((r.expiresIn || (isEmail ? 600 : 300)) / 60);
      AUTH.info = MF.L("OTP পাঠানো হয়েছে " + (isEmail ? MF.esc(target) : MF.locDigits(target)) + (isEmail ? "-এ" : " নম্বরে") + " · " + MF.locDigits(mins) + " মিনিট বৈধ" + (isResend ? " (আবার পাঠানো হয়েছে)" : ""),
        "OTP sent to " + (isEmail ? target : MF.locDigits(target)) + " · valid for " + MF.locDigits(mins) + " minutes" + (isResend ? " (resent)" : ""));
      window.__meeraRender();
    });
  });
}
ACTS["otp-send"] = function () {};
FORMS["otp-send"] = function (form) {
  var q = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value : ""; };
  requestOtp(q("phone"), false);
};
FORMS["otp-verify"] = function (form) {
  var q = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value : ""; };
  var code = String(q("code") || "").replace(/\D/g, "");
  if (!/^\d{6}$/.test(code)) { AUTH.err = MFAuth.msg("code_invalid"); window.__meeraRender(); return; }
  AUTH.err = ""; AUTH.otp.busy = true; window.__meeraRender();
  MFAuth.verifyOtp(AUTH.otp.phone, code).then(function (r) {
    AUTH.otp.busy = false;
    if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
    var res = MF.loginByPhone(AUTH.otp.phone);
    if (res.err) {
      AUTH.err = res.err; AUTH.otp.sent = false; AUTH.mode = "signup"; AUTH.lastPhone = MF.normalizePhone(AUTH.otp.phone);
      window.__meeraRender(); return;
    }
    AUTH.lastPhone = MF.normalizePhone(AUTH.otp.phone);
    AUTH.otp = { sent: false, phone: "", resendAt: 0, busy: false };
    AUTH.mode = "login"; AUTH.err = ""; AUTH.info = "";
    var u = MF.me();
    MF.haptic(15);
    MF.toast(MF.L("স্বাগতম, " + (u ? u.name.split(" ")[0] : "") + "!", "Welcome, " + (u ? u.name.split(" ")[0] : "") + "!"), "ok");
    MF.navigate(AUTH.next || "home", true);
  });
};

FORMS["signup-otp"] = function (form) {
  var sp = AUTH.pending;
  if (!sp) { AUTH.mode = "signup"; window.__meeraRender(); return; }
  var el = form.querySelector('[name="code"]');
  var code = String(el ? el.value : "").replace(/\D/g, "");
  if (!/^\d{6}$/.test(code)) { AUTH.err = MFAuth.msg("code_invalid"); window.__meeraRender(); return; }
  var isEmail = sp.method === "email";
  var target = isEmail ? sp.email : sp.phone;
  AUTH.err = ""; AUTH.info = ""; sp.busy = true; window.__meeraRender();
  var call = isEmail ? MFAuth.verifyEmail(target, code) : MFAuth.verifyOtp(target, code);
  call.then(function (r) {
    sp.busy = false;
    if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
    var r2 = MF.signup({ name: sp.name, phone: sp.phone, email: sp.email, password: sp.password });
    if (r2.err) { AUTH.err = r2.err; AUTH.pending = null; AUTH.mode = "signup"; window.__meeraRender(); return; }
    if (isEmail) MF.markEmailVerified(sp.email); else MF.markPhoneVerified(sp.phone);
    AUTH.draft = { name: "", phone: "", email: "", password: "" };
    AUTH.pending = null;
    AUTH.lastPhone = r2.phone;
    AUTH.newCode = r2.code; AUTH.err = ""; AUTH.info = ""; AUTH.mode = "done";
    MF.haptic(25);
    window.__meeraRender();
  });
};

/* --------------------------- email verification ------------------------ */
function requestEmailCode(email, isResend) {
  email = String(email || "").trim().toLowerCase();
  if (!MF.validEmail(email)) { AUTH.err = MFAuth.msg("invalid_email"); window.__meeraRender(); return; }
  AUTH.err = ""; AUTH.info = ""; AUTH.email.busy = true; AUTH.email.email = email; window.__meeraRender();
  MFAuth.config(true).then(function (cfg) {
    if (cfg && cfg.offline) { AUTH.email.busy = false; AUTH.err = MFAuth.msg("network"); window.__meeraRender(); return; }
    if (!cfg.capabilities || !cfg.capabilities.email) { AUTH.email.busy = false; AUTH.err = MFAuth.msg("email_not_configured"); window.__meeraRender(); return; }
    return MFAuth.sendEmail(email, "verify").then(function (r) {
      AUTH.email.busy = false;
      if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
      AUTH.email.sent = true;
      AUTH.email.resendAt = Date.now() + ((r.resendIn || 60) * 1000);
      AUTH.info = MF.L("যাচাইকরণ কোড পাঠানো হয়েছে · " + MF.locDigits(Math.round((r.expiresIn || 600) / 60)) + " মিনিট বৈধ", "Verification code sent · valid for " + MF.locDigits(Math.round((r.expiresIn || 600) / 60)) + " minutes");
      window.__meeraRender();
    });
  });
}
function beginEmailVerification(email, optional) {
  AUTH.mode = "email"; AUTH.err = ""; AUTH.info = "";
  AUTH.email = { sent: false, email: String(email || "").trim().toLowerCase(), resendAt: 0, busy: false, optional: optional !== false };
  window.__meeraRender();
  requestEmailCode(email, false);
}
FORMS["email-verify"] = function (form) {
  var el = form.querySelector('[name="code"]');
  var code = String(el ? el.value : "").replace(/\D/g, "");
  if (!/^\d{6}$/.test(code)) { AUTH.err = MFAuth.msg("code_invalid"); window.__meeraRender(); return; }
  AUTH.err = ""; AUTH.email.busy = true; window.__meeraRender();
  MFAuth.verifyEmail(AUTH.email.email, code).then(function (r) {
    AUTH.email.busy = false;
    if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
    MF.markEmailVerified(AUTH.email.email);
    AUTH.email = { sent: false, email: "", resendAt: 0, busy: false, optional: true };
    AUTH.mode = "login"; AUTH.err = ""; AUTH.info = "";
    MF.haptic(18);
    MF.toast(MF.L("ইমেইল সফলভাবে যাচাই হয়েছে!", "Email verified successfully!"), "ok");
    MF.navigate(AUTH.next || "home", true);
  });
};

/* --------------------------- Google sign-in ---------------------------- */
function randomStateHex() {
  var a = new Uint8Array(16), s = "";
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
  else for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
  for (var j = 0; j < a.length; j++) s += ("0" + a[j].toString(16)).slice(-2);
  return s;
}
ACTS["google-signin"] = function () {
  AUTH.err = ""; AUTH.info = "";
  MFAuth.config(true).then(function (cfg) {
    if (cfg && cfg.offline) { AUTH.err = MFAuth.msg("network"); window.__meeraRender(); return; }
    if (!cfg.capabilities || !cfg.capabilities.google) {
      AUTH.err = MFAuth.msg("google_not_configured");
      window.__meeraRender();
      return;
    }
    var state = randomStateHex();
    AUTH.oauthState = state;
    var url = MFAuth.googleStartUrl(state);
    if (window.MeeraNative && window.MeeraNative.openExternal) {
      window.MeeraNative.openExternal(url);
      AUTH.info = MF.L("ব্রাউজারে Google অ্যাকাউন্ট বেছে সাইন-ইন সম্পন্ন করুন — তারপর অ্যাপে ফিরে আসবে।", "Choose your Google account in the browser — you'll be brought back to the app automatically.");
      window.__meeraRender();
    } else {
      AUTH.err = MF.L("Google সাইন-ইন অ্যান্ড্রয়েড অ্যাপ থেকে করা যায় (ব্রাউজারে সরাসরি নয়)।", "Google sign-in works from the Android app (not directly in a browser tab).");
      window.__meeraRender();
    }
  });
};
window.__meeraOAuth = function (payload) {
  payload = payload && typeof payload === "object" ? payload : {};
  ensureLoginRoute();
  if (payload.error) {
    AUTH.err = MFAuth.msg(payload.error === "access_denied" ? "access_denied" : "google_failed");
    AUTH.info = "";
    window.__meeraRender();
    return;
  }
  var ticket = String(payload.ticket || "");
  if (!ticket) return;
  if (AUTH.oauthState && payload.state && payload.state !== AUTH.oauthState) {
    AUTH.err = MFAuth.msg("google_failed"); AUTH.info = ""; window.__meeraRender(); return;
  }
  AUTH.err = ""; AUTH.google.busy = true; window.__meeraRender();
  MFAuth.googleExchange(ticket).then(function (r) {
    AUTH.google.busy = false;
    AUTH.oauthState = "";
    if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
    var res = MF.googleAccount(r.profile);
    if (res.err) { AUTH.err = res.err; window.__meeraRender(); return; }
    AUTH.mode = "login"; AUTH.err = ""; AUTH.info = "";
    var u = MF.me();
    MF.haptic(18);
    MF.toast(res.created ? MF.L("Google দিয়ে অ্যাকাউন্ট তৈরি হয়েছে — স্বাগতম!", "Account created with Google — welcome!") : MF.L("স্বাগতম, " + (u ? u.name.split(" ")[0] : "") + "!", "Welcome, " + (u ? u.name.split(" ")[0] : "") + "!"), "ok");
    MF.navigate(AUTH.next || "home", true);
  });
};

ACTS["auth-done"] = function () {
  var u = MF.me();
  if (u && u.email && !u.emailVerified) {
    beginEmailVerification(u.email, true);
    return;
  }
  AUTH.mode = "login"; AUTH.newCode = ""; AUTH.err = "";
  MF.navigate(AUTH.next || "home", true);
};
ACTS["copy-recovery"] = function () { shareCopy(AUTH.newCode); };
ACTS["toggle-pw"] = function (el) {
  var f = el.closest("form"); if (!f) return;
  var inputs = f.querySelectorAll('input[type="password"], input[data-pwshown="1"]');
  var showing = el.getAttribute("data-show") === "1";
  inputs.forEach(function (i) {
    if (showing) { i.type = "password"; i.removeAttribute("data-pwshown"); }
    else { i.type = "text"; i.setAttribute("data-pwshown", "1"); }
  });
  el.setAttribute("data-show", showing ? "0" : "1");
  el.innerHTML = ic(showing ? "eye" : "eyeoff", "ic-sm");
};
INPUTS["auth-phone"] = function (el) {
  var v = el.value.replace(/[^\d+]/g, "");
  if (v !== el.value) el.value = v;
};
INPUTS["otp-digits"] = function (el) {
  var v = el.value.replace(/\D/g, "").slice(0, 6);
  if (v !== el.value) el.value = v;
};
INPUTS["auth-pw"] = function (el) {
  var form = el.closest("form"); if (!form) return;
  var bar = form.querySelector("#pwStrength"); if (!bar) return;
  var m = AUTH.mode === "signup" ? form.querySelector('[name="password"]') : null;
  var v = m ? m.value : "";
  var s = 0;
  if (v.length >= 6) s++;
  if (v.length >= 8) s++;
  if (/[A-Za-z]/.test(v) && /\d/.test(v)) s++;
  if (/[^A-Za-z0-9]/.test(v) || v.length >= 12) s++;
  bar.querySelectorAll("i").forEach(function (d, i) { d.classList.toggle("on", i < s); });
};

FORMS["auth"] = function (form) {
  var mode = AUTH.mode;
  var q = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value : ""; };
  var phone = q("phone"), pw = q("password");
  AUTH.err = ""; AUTH.info = "";
  if (mode === "login") {
    var r = MF.login(phone, pw);
    if (r.err) { AUTH.err = r.err; MF.haptic(30); window.__meeraRender(); return; }
    AUTH.lastPhone = MF.normalizePhone(phone);
    var u = MF.me();
    MF.haptic(15);
    MF.toast(MF.L("স্বাগতম, " + (u ? u.name.split(" ")[0] : "") + "!", "Welcome, " + (u ? u.name.split(" ")[0] : "") + "!"), "ok");
    MF.navigate(AUTH.next || "home", true);
    return;
  }
  if (mode === "signup") {
    /* Registration step 1: validate the form, then verify the phone (SMS OTP) or email (email OTP) before creating the account. */
    var sgName = String(q("name") || "").trim();
    var sgPhone = MF.normalizePhone(phone);
    var sgEmail = String(q("email") || "").trim().toLowerCase();
    var sgMethod = AUTH.signupMethod === "email" ? "email" : "sms";
    if (pw !== q("password2")) { AUTH.err = MF.L("দুইবার লেখা পাসওয়ার্ড মিলছে না।", "The two passwords do not match."); MF.haptic(30); window.__meeraRender(); return; }
    if (sgName.length < 2) { AUTH.err = MF.L("আপনার পূর্ণ নাম লিখুন।", "Please enter your full name."); MF.haptic(30); window.__meeraRender(); return; }
    if (!MF.validPhone(sgPhone)) { AUTH.err = MFAuth.msg("invalid_phone"); MF.haptic(30); window.__meeraRender(); return; }
    if (!sgEmail && sgMethod === "email") { AUTH.err = MF.L("ইমেইল OTP-র জন্য আপনার Gmail/ইমেইল ঠিকানা লিখুন।", "Enter your Gmail/email address for the email OTP."); MF.haptic(30); window.__meeraRender(); return; }
    if (sgEmail && !MF.validEmail(sgEmail)) { AUTH.err = MFAuth.msg("invalid_email"); MF.haptic(30); window.__meeraRender(); return; }
    if (pw.length < 6) { AUTH.err = MF.L("পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।", "Password must be at least 6 characters."); MF.haptic(30); window.__meeraRender(); return; }
    if (MF.state.users[sgPhone]) { AUTH.err = MF.L("এই নম্বরে ইতিমধ্যে একটি অ্যাকাউন্ট আছে। লগইন করুন।", "An account already exists with this number. Please log in."); MF.haptic(30); window.__meeraRender(); return; }
    AUTH.draft = { name: sgName, phone: MF.locDigits(sgPhone), email: sgEmail, password: pw };
    AUTH.lastPhone = sgPhone;
    AUTH.pending = { name: sgName, phone: sgPhone, email: sgEmail, password: pw, method: sgMethod, sent: false, resendAt: 0, busy: false };
    AUTH.err = ""; AUTH.info = "";
    AUTH.mode = "signup-otp";
    window.__meeraRender();
    sendSignupOtp(false);
    return;
  }
  if (mode === "forgot") {
    if (pw !== q("password2")) { AUTH.err = MF.L("দুইবার লেখা নতুন পাসওয়ার্ড মিলছে না।", "The two new passwords do not match."); window.__meeraRender(); return; }
    var r3 = MF.resetPassword(phone, q("code"), pw);
    if (r3.err) { AUTH.err = r3.err; MF.haptic(30); window.__meeraRender(); return; }
    AUTH.lastPhone = MF.normalizePhone(phone);
    AUTH.mode = "login"; AUTH.err = "";
    MF.toast(MF.L("পাসওয়ার্ড পরিবর্তন হয়েছে — নতুন পাসওয়ার্ড দিয়ে লগইন করুন", "Password changed — log in with your new password"), "ok");
    window.__meeraRender();
    return;
  }
};

/* ---------------- forgot password: SMS OTP / email OTP / recovery code ---------------- */
ACTS["forgot-method"] = function (el) {
  var v = el.getAttribute("data-v");
  AUTH.forgot.method = v === "email" ? "email" : (v === "code" ? "code" : "sms");
  AUTH.err = ""; AUTH.info = "";
  window.__meeraRender();
};
ACTS["forgot-back"] = function () {
  AUTH.mode = "forgot"; AUTH.err = ""; AUTH.info = "";
  AUTH.forgot.target = ""; AUTH.forgot.busy = false; AUTH.forgot.resendAt = 0;
  window.__meeraRender();
};
ACTS["forgot-resend"] = function (el) {
  if (el.getAttribute("data-wait") === "1") return;
  if (AUTH.forgot.busy) return;
  requestForgotOtp(AUTH.forgot.method, AUTH.forgot.target, true);
};
function requestForgotOtp(method, rawTarget, isResend) {
  var fo = AUTH.forgot;
  var isEmail = method === "email";
  fo.method = isEmail ? "email" : "sms";
  var raw = String(rawTarget || "");
  var target = isEmail ? raw.trim().toLowerCase() : MF.normalizePhone(raw);
  if (isEmail) fo.email = raw; else fo.phone = raw;
  if (isEmail && !MF.validEmail(target)) { AUTH.err = MFAuth.msg("invalid_email"); window.__meeraRender(); return; }
  if (!isEmail && !MF.validPhone(target)) { AUTH.err = MFAuth.msg("invalid_phone"); window.__meeraRender(); return; }
  /* accounts are stored on this device only — reset works only for an account already registered here */
  var localUser = isEmail ? MF.findUserByEmail(target) : MF.state.users[target];
  if (!localUser) {
    AUTH.err = isEmail
      ? MF.L("এই ইমেইলে এই ডিভাইসে কোনো রেজিস্টার্ড অ্যাকাউন্ট পাওয়া যায়নি।", "No registered account with this email was found on this device.")
      : MF.L("এই নম্বরে এই ডিভাইসে কোনো রেজিস্টার্ড অ্যাকাউন্ট পাওয়া যায়নি। আগে রেজিস্টার করুন।", "No registered account with this number was found on this device. Please register first.");
    window.__meeraRender(); return;
  }
  if (!localUser.phone || !MF.validPhone(localUser.phone)) {
    AUTH.err = MF.L("এই অ্যাকাউন্টটি Google দিয়ে খোলা — Google দিয়ে লগইন করুন।", "This account was created with Google — please log in with Google.");
    window.__meeraRender(); return;
  }
  AUTH.err = ""; AUTH.info = ""; fo.busy = true; fo.target = target;
  window.__meeraRender();
  MFAuth.config(true).then(function (cfg) {
    if (cfg && cfg.offline) { fo.busy = false; AUTH.err = MFAuth.msg("network"); window.__meeraRender(); return; }
    if (!cfg.capabilities || !cfg.capabilities[isEmail ? "email" : "sms"]) { fo.busy = false; AUTH.err = MFAuth.msg(isEmail ? "email_not_configured" : "sms_not_configured"); window.__meeraRender(); return; }
    var call = isEmail ? MFAuth.sendEmail(target, "reset") : MFAuth.sendOtp(target, "reset");
    return call.then(function (r) {
      fo.busy = false;
      if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
      fo.resendAt = Date.now() + ((r.resendIn || 60) * 1000);
      AUTH.mode = "forgot-otp";
      var mins = Math.round((r.expiresIn || (isEmail ? 600 : 300)) / 60);
      AUTH.info = MF.L("রিসেট কোড পাঠানো হয়েছে " + (isEmail ? MF.esc(target) + "-এ" : MF.locDigits(target) + " নম্বরে") + " · " + MF.locDigits(mins) + " মিনিট বৈধ" + (isResend ? " (আবার পাঠানো হয়েছে)" : ""),
        "Reset code sent to " + (isEmail ? target : MF.locDigits(target)) + " · valid for " + MF.locDigits(mins) + " minutes" + (isResend ? " (resent)" : ""));
      window.__meeraRender();
    });
  });
}
FORMS["forgot-send"] = function (form) {
  var q = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value : ""; };
  var method = AUTH.forgot.method === "email" ? "email" : "sms";
  requestForgotOtp(method, method === "email" ? q("email") : q("phone"), false);
};
FORMS["forgot-otp"] = function (form) {
  var fo = AUTH.forgot;
  var el = form.querySelector('[name="code"]');
  var code = String(el ? el.value : "").replace(/\D/g, "");
  if (!/^\d{6}$/.test(code)) { AUTH.err = MFAuth.msg("code_invalid"); window.__meeraRender(); return; }
  var isEmail = fo.method === "email";
  AUTH.err = ""; AUTH.info = ""; fo.busy = true; window.__meeraRender();
  var call = isEmail ? MFAuth.verifyEmail(fo.target, code) : MFAuth.verifyOtp(fo.target, code);
  call.then(function (r) {
    fo.busy = false;
    if (!r.ok) { AUTH.err = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
    AUTH.mode = "forgot-reset"; AUTH.err = ""; AUTH.info = "";
    window.__meeraRender();
  });
};
FORMS["forgot-reset"] = function (form) {
  var fo = AUTH.forgot;
  var q = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value : ""; };
  var pw = q("password");
  if (pw !== q("password2")) { AUTH.err = MF.L("দুইবার লেখা নতুন পাসওয়ার্ড মিলছে না।", "The two new passwords do not match."); window.__meeraRender(); return; }
  var r = MF.resetPasswordByVerified(fo.target, pw);
  if (r.err) { AUTH.err = r.err; window.__meeraRender(); return; }
  AUTH.forgot = { method: fo.method === "email" ? "email" : "sms", target: "", phone: fo.phone || "", email: fo.email || "", resendAt: 0, busy: false };
  if (fo.method === "sms" || r.phone) AUTH.lastPhone = r.phone || fo.target;
  AUTH.mode = "login"; AUTH.err = ""; AUTH.info = "";
  MF.haptic(18);
  MF.toast(MF.L("পাসওয়ার্ড পরিবর্তন হয়েছে — নতুন পাসওয়ার্ড দিয়ে লগইন করুন", "Password changed — log in with your new password"), "ok");
  window.__meeraRender();
};

/* ------------- verification screens for signed-in customers ------------ */
var VERIFY = { emailBusy: false, emailSent: false, emailResendAt: 0, emailErr: "", emailInfo: "",
  phoneBusy: false, phoneSent: false, phoneResendAt: 0, phoneErr: "", phoneInfo: "", phone: "" };
var VERIFY_TIMER = null;

function verifyPage(kind) {
  var u = MF.me();
  if (!u) return { html: "", redirect: "login?next=profile", plain: true };
  var isEmail = kind === "email";
  var s = isEmail ? { busy: VERIFY.emailBusy, sent: VERIFY.emailSent, resendAt: VERIFY.emailResendAt, err: VERIFY.emailErr, info: VERIFY.emailInfo }
    : { busy: VERIFY.phoneBusy, sent: VERIFY.phoneSent, resendAt: VERIFY.phoneResendAt, err: VERIFY.phoneErr, info: VERIFY.phoneInfo };
  var target = isEmail ? (u.email || "") : (u.phone || "");
  var verified = isEmail ? !!u.emailVerified : !!u.phoneVerified;
  var title = isEmail ? MF.L("ইমেইল যাচাই", "Email verification") : MF.L("মোবাইল নম্বর যাচাই", "Mobile verification");
  var icon = isEmail ? "mail" : "phone";
  var h = subbarHTML(title, { back: "profile" }) + '<div class="pad" style="padding-top:6px">';
  if (verified) {
    h += '<div class="card card-pad center"><div class="success-badge">' + ic("check", "ic-lg") + '</div>' +
      '<div class="h2 mt-1">' + (isEmail ? MF.L("ইমেইল যাচাই করা হয়েছে", "Email verified") : MF.L("মোবাইল নম্বর যাচাই করা হয়েছে", "Mobile number verified")) + '</div>' +
      '<p class="small muted mt-1">' + MF.esc(target ? MF.L("যাচাইকৃত: ", "Verified: ") + (isEmail ? target : MF.locDigits(target)) : "") + '</p>' +
      '<button class="btn btn-primary btn-block mt-3" data-act="go" data-to="profile">' + MF.L("প্রোফাইলে ফিরুন", "Back to profile") + '</button></div></div>';
    return { html: h, plain: true };
  }
  h += '<div class="card card-pad">' +
    '<div class="authx-icon" style="margin:0 0 10px">' + ic(icon, "ic-lg") + '</div>' +
    '<div class="h3">' + (isEmail ? MF.L("আপনার ইমেইল যাচাই করুন", "Verify your email") : MF.L("আপনার মোবাইল নম্বর যাচাই করুন", "Verify your mobile number")) + '</div>' +
    '<p class="small muted" style="margin:6px 0 12px;line-height:1.6">' + (isEmail
      ? MF.L("Gmail/ইমেইলে পাঠানো ৬ সংখ্যার কোড দিয়ে যাচাই করুন (Resend সার্ভিস)।", "Confirm with the 6-digit code sent to your Gmail/email via the Resend service.")
      : MF.L("মোবাইলে SMS-এ পাঠানো ৬ সংখ্যার কোড দিয়ে যাচাই করুন (SMS Gate)।", "Confirm with the 6-digit code sent by SMS via the SMS Gate gateway.")) + '</p>' +
    (isEmail
      ? '<form class="form" data-form="profile-email" autocomplete="off" novalidate>' +
          authEmailField(target, "af-pemail", MF.L("ইমেইল ঠিকানা", "Email address")) +
          (s.busy ? '<div class="authx-busy"><span class="spinner"></span> ' + MF.L("সার্ভারের সাথে কথা বলছে…", "Talking to the server…") + '</div>' : "") +
          (s.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(s.err) + '</div></div>' : "") +
          (s.info ? '<div class="alert alert-info" role="status"><span aria-hidden="true">' + ic("clock", "ic-sm") + '</span><div>' + MF.esc(s.info) + '</div></div>' : "") +
          (s.sent ? otpField("code", "af-pvcode") + '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("যাচাই করুন", "Verify") + '</button>' : "") +
          '<button class="btn ' + (s.sent ? "btn-outline" : "btn-primary btn-lg") + ' btn-block mt-2" type="button" data-act="pemail-send" data-resend-at="' + s.resendAt + '">' + ic("mail", "ic-sm") + MF.L("যাচাইকরণ কোড পাঠান", "Send verification code") + '</button>' +
        '</form>'
      : '<form class="form" data-form="profile-phone" autocomplete="off" novalidate>' +
          authPhoneField(target || VERIFY.phone, "af-pphone") +
          (s.busy ? '<div class="authx-busy"><span class="spinner"></span> ' + MF.L("সার্ভারের সাথে কথা বলছে…", "Talking to the server…") + '</div>' : "") +
          (s.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(s.err) + '</div></div>' : "") +
          (s.info ? '<div class="alert alert-info" role="status"><span aria-hidden="true">' + ic("clock", "ic-sm") + '</span><div>' + MF.esc(s.info) + '</div></div>' : "") +
          (s.sent ? otpField("code", "af-pvcode") + '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("যাচাই করুন", "Verify") + '</button>' : "") +
          '<button class="btn ' + (s.sent ? "btn-outline" : "btn-primary btn-lg") + ' btn-block mt-2" type="button" data-act="pphone-send" data-resend-at="' + s.resendAt + '">' + ic("phone", "ic-sm") + MF.L("SMS কোড পাঠান", "Send SMS code") + '</button>' +
        '</form>') +
    '</div></div>';
  return { html: h, plain: true, onMount: function (root) { verifyTimer(root); } };
}
function verifyTimer(root) {
  if (VERIFY_TIMER) { clearInterval(VERIFY_TIMER); VERIFY_TIMER = null; }
  VERIFY_TIMER = setInterval(function () {
    var now = Date.now();
    root.querySelectorAll("[data-resend-at]").forEach(function (el) {
      var at = +el.getAttribute("data-resend-at") || 0, left = Math.max(0, Math.ceil((at - now) / 1000)), base = el.getAttribute("data-label") || (isNaN(el.getAttribute("data-orig")) ? el.textContent : el.getAttribute("data-orig"));
      if (el.getAttribute("data-orig") === null) el.setAttribute("data-orig", el.textContent);
      base = el.getAttribute("data-orig");
      el.textContent = left > 0 ? MF.L(MF.locDigits(left) + " সেকেন্ড পরে আবার পাঠান", "Resend in " + MF.locDigits(left) + "s") : base;
      el.classList.toggle("waiting", left > 0);
      el.setAttribute("data-wait", left > 0 ? "1" : "0");
    });
  }, 500);
}
function viewVerifyEmail() { return verifyPage("email"); }
function viewVerifyPhone() { return verifyPage("phone"); }

function profileSendEmailCode(email) {
  email = String(email || "").trim().toLowerCase();
  if (!MF.validEmail(email)) { VERIFY.emailErr = MFAuth.msg("invalid_email"); window.__meeraRender(); return; }
  VERIFY.emailErr = ""; VERIFY.emailInfo = ""; VERIFY.emailBusy = true; window.__meeraRender();
  MFAuth.config(true).then(function (cfg) {
    if (cfg && cfg.offline) { VERIFY.emailBusy = false; VERIFY.emailErr = MFAuth.msg("network"); window.__meeraRender(); return; }
    if (!cfg.capabilities || !cfg.capabilities.email) { VERIFY.emailBusy = false; VERIFY.emailErr = MFAuth.msg("email_not_configured"); window.__meeraRender(); return; }
    return MFAuth.sendEmail(email, "verify").then(function (r) {
      VERIFY.emailBusy = false;
      if (!r.ok) { VERIFY.emailErr = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
      MF.pendingEmailVerification(email);
      VERIFY.emailSent = true; VERIFY.emailResendAt = Date.now() + ((r.resendIn || 60) * 1000);
      VERIFY.emailInfo = MF.L("কোড পাঠানো হয়েছে " + email + "-এ · " + MF.locDigits(Math.round((r.expiresIn || 600) / 60)) + " মিনিট বৈধ", "Code sent to " + email + " · valid for " + MF.locDigits(Math.round((r.expiresIn || 600) / 60)) + " minutes");
      window.__meeraRender();
    });
  });
}
ACTS["pemail-send"] = function (el) {
  if (el.getAttribute("data-wait") === "1") return;
  var inp = document.getElementById("af-pemail");
  profileSendEmailCode(inp ? inp.value : "");
};
FORMS["profile-email"] = function (form) {
  var q = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value : ""; };
  var email = String(q("email") || "").trim().toLowerCase(), code = String(q("code") || "").replace(/\D/g, "");
  if (!code) { profileSendEmailCode(email); return; }
  if (!/^\d{6}$/.test(code)) { VERIFY.emailErr = MFAuth.msg("code_invalid"); window.__meeraRender(); return; }
  VERIFY.emailErr = ""; VERIFY.emailInfo = ""; VERIFY.emailBusy = true; window.__meeraRender();
  MFAuth.verifyEmail(email, code).then(function (r) {
    VERIFY.emailBusy = false;
    if (!r.ok) { VERIFY.emailErr = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
    MF.markEmailVerified(email);
    VERIFY.emailSent = false; VERIFY.emailErr = "";
    MF.haptic(18);
    MF.toast(MF.L("ইমেইল যাচাই সম্পন্ন হয়েছে!", "Email verified!"), "ok");
    window.__meeraRender();
  });
};
function profileSendPhoneCode(phone) {
  phone = MF.normalizePhone(phone);
  if (!MF.validPhone(phone)) { VERIFY.phoneErr = MFAuth.msg("invalid_phone"); window.__meeraRender(); return; }
  VERIFY.phoneErr = ""; VERIFY.phoneInfo = ""; VERIFY.phoneBusy = true; VERIFY.phone = phone; window.__meeraRender();
  MFAuth.config(true).then(function (cfg) {
    if (cfg && cfg.offline) { VERIFY.phoneBusy = false; VERIFY.phoneErr = MFAuth.msg("network"); window.__meeraRender(); return; }
    if (!cfg.capabilities || !cfg.capabilities.sms) { VERIFY.phoneBusy = false; VERIFY.phoneErr = MFAuth.msg("sms_not_configured"); window.__meeraRender(); return; }
    return MFAuth.sendOtp(phone, "verify").then(function (r) {
      VERIFY.phoneBusy = false;
      if (!r.ok) { VERIFY.phoneErr = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
      VERIFY.phoneSent = true; VERIFY.phoneResendAt = Date.now() + ((r.resendIn || 60) * 1000);
      VERIFY.phoneInfo = MF.L("কোড পাঠানো হয়েছে " + MF.locDigits(phone) + " নম্বরে · " + MF.locDigits(Math.round((r.expiresIn || 300) / 60)) + " মিনিট বৈধ", "Code sent to " + MF.locDigits(phone) + " · valid for " + MF.locDigits(Math.round((r.expiresIn || 300) / 60)) + " minutes");
      window.__meeraRender();
    });
  });
}
ACTS["pphone-send"] = function (el) {
  if (el.getAttribute("data-wait") === "1") return;
  var inp = document.getElementById("af-pphone");
  profileSendPhoneCode(inp ? inp.value : "");
};
FORMS["profile-phone"] = function (form) {
  var q = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value : ""; };
  var phone = MF.normalizePhone(q("phone")), code = String(q("code") || "").replace(/\D/g, "");
  if (!code) { profileSendPhoneCode(phone); return; }
  if (!/^\d{6}$/.test(code)) { VERIFY.phoneErr = MFAuth.msg("code_invalid"); window.__meeraRender(); return; }
  VERIFY.phoneErr = ""; VERIFY.phoneInfo = ""; VERIFY.phoneBusy = true; window.__meeraRender();
  MFAuth.verifyOtp(phone, code).then(function (r) {
    VERIFY.phoneBusy = false;
    if (!r.ok) { VERIFY.phoneErr = MFAuth.msg(errKeyFor(r)); window.__meeraRender(); return; }
    MF.markPhoneVerified(phone);
    VERIFY.phoneSent = false; VERIFY.phoneErr = "";
    MF.haptic(18);
    MF.toast(MF.L("মোবাইল নম্বর যাচাই সম্পন্ন হয়েছে!", "Mobile number verified!"), "ok");
    window.__meeraRender();
  });
};
