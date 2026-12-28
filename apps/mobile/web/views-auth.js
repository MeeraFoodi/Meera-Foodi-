/* Meera Foodi — account helpers + customer login / signup / recovery. */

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

/* -------------------------------- LOGIN ------------------------------- */
var AUTH = { mode: "login", err: "", next: "home", newCode: "", lastPhone: "" };

function safeNext(n) {
  n = String(n || "home").replace(/^#\/?/, "");
  if (!n || n.indexOf("login") === 0 || n.indexOf("//") === 0) return "home";
  return n;
}
function authPwField(name, label, ph, autocomplete) {
  return '<div class="field"><label for="af-' + name + '">' + label + '</label><div class="input-wrap">' + ic("lock", "ic-sm") +
    '<input class="input has-eye" id="af-' + name + '" name="' + name + '" type="password" autocomplete="' + autocomplete + '" placeholder="' + ph + '" maxlength="64" data-input="auth-pw">' +
    '<button type="button" class="eye" data-act="toggle-pw" aria-label="' + MF.L("পাসওয়ার্ড দেখান", "Show password") + '">' + ic("eye", "ic-sm") + '</button></div></div>';
}
function authPhoneField(value) {
  return '<div class="field"><label for="af-phone">' + MF.L("মোবাইল নম্বর", "Mobile number") + '</label><div class="input-wrap">' + ic("phone", "ic-sm") +
    '<input class="input num" id="af-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel" maxlength="16" placeholder="01XXXXXXXXX" value="' + MF.esc(value || "") + '" data-input="auth-phone"></div></div>';
}
function authErrHTML() {
  return AUTH.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(AUTH.err) + '</div></div>' : "";
}

function viewLogin(params, query) {
  var next = safeNext(query && query.next);
  if (AUTH.next !== next) { AUTH.next = next; AUTH.err = ""; }
  if (MF.isLoggedIn() && AUTH.mode !== "done") return { html: "", redirect: next, plain: true };

  var hero = '<div class="auth-glow a"></div><div class="auth-glow b"></div>' +
    '<div class="auth-hero">' +
      '<div class="auth-logo-plate"><img src="brand/wordmark.png" alt="Meera Foodi"></div>' +
      '<h1>' + MF.L("স্বাগতম<br>Meera Foodi-তে", "Welcome to<br>Meera Foodi") + '</h1>' +
      '<p>' + MF.L("খাবার, মুদি, রাইড, পার্সেল আর কাস্টম অর্ডার — আপনার দিনের সবকিছু এক অ্যাপে।", "Food, grocery, rides, parcels and custom requests — everything for your day in one app.") + '</p>' +
      '<div class="auth-chips"><span class="auth-chip">🍛 ' + MF.L("খাবার", "Food") + '</span><span class="auth-chip">🏍️ ' + MF.L("রাইড", "Ride") + '</span><span class="auth-chip">📦 ' + MF.L("পার্সেল", "Parcel") + '</span><span class="auth-chip">✨ ' + MF.L("কাস্টম", "Custom") + '</span></div>' +
    '</div>';

  if (AUTH.mode === "done") {
    var meNow = MF.me();
    var panelDone =
      '<div class="auth-panel"><div class="center" style="padding:8px 0 4px">' +
        '<div class="success-badge">' + ic("check", "ic-lg") + '</div>' +
        '<div class="h1">' + MF.L("অ্যাকাউন্ট তৈরি হয়েছে!", "Your account is ready!") + '</div>' +
        '<p class="small muted mt-1" style="line-height:1.6">' + MF.L("স্বাগতম, <b>" + MF.esc(meNow ? meNow.name : "") + "</b>। আপনার ওয়ালেটে <b>৳১০০ স্বাগতম বোনাস</b> যোগ হয়েছে।", "Welcome, <b>" + MF.esc(meNow ? meNow.name : "") + "</b>. A <b>৳100 welcome bonus</b> has been added to your wallet.") + '</p>' +
        '<div class="alert alert-warn mt-3" style="text-align:left"><span aria-hidden="true">' + ic("shield", "ic-sm") + '</span><div>' + MF.L("নিচের <b>রিকভারি কোড</b>টি এখনই কপি করে নিরাপদ জায়গায় রেখে দিন। পাসওয়ার্ড ভুলে গেলে এই কোড ছাড়া অ্যাকাউন্টে ঢোকা যাবে না, আর কোডটি পরে আর দেখানো হবে না।", "Copy and save the <b>recovery code</b> below right now. If you forget your password you will need this code, and it will not be shown again.") + '</div></div>' +
        '<div class="recovery-code" id="recoveryCode">' + MF.esc(AUTH.newCode) + '</div>' +
        '<button class="btn btn-outline btn-block" data-act="copy-recovery">' + ic("copy", "ic-sm") + MF.L("কোড কপি করুন", "Copy code") + '</button>' +
        '<button class="btn btn-primary btn-lg btn-block mt-2" data-act="auth-done">' + MF.L("এগিয়ে যান", "Continue") + ' ' + ic("right", "ic-sm") + '</button>' +
      '</div></div>';
    return { html: '<div class="auth">' + hero + panelDone + '</div>', plain: true };
  }

  var panel = "";
  if (AUTH.mode === "login" || AUTH.mode === "signup") {
    var isLogin = AUTH.mode === "login";
    panel += '<div class="auth-tabs" role="tablist">' +
      '<button class="auth-tab' + (isLogin ? " on" : "") + '" role="tab" aria-selected="' + isLogin + '" data-act="auth-mode" data-v="login">' + MF.L("লগইন", "Log in") + '</button>' +
      '<button class="auth-tab' + (!isLogin ? " on" : "") + '" role="tab" aria-selected="' + (!isLogin) + '" data-act="auth-mode" data-v="signup">' + MF.L("রেজিস্টার", "Register") + '</button></div>';
    if (isLogin) {
      panel += '<form class="form" data-form="auth" autocomplete="off" novalidate>' +
        authPhoneField(AUTH.lastPhone) +
        authPwField("password", MF.L("পাসওয়ার্ড", "Password"), MF.L("আপনার পাসওয়ার্ড", "Your password"), "current-password") +
        '<div style="text-align:right;margin-top:-6px"><button type="button" class="text-btn" data-act="auth-mode" data-v="forgot">' + MF.L("পাসওয়ার্ড ভুলে গেছেন?", "Forgot password?") + '</button></div>' +
        authErrHTML() +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("lock", "ic-sm") + MF.L("লগইন করুন", "Log in") + '</button>' +
      '</form>' +
      '<div class="auth-foot">' + MF.L("নতুন গ্রাহক?", "New customer?") + ' <button class="link" data-act="auth-mode" data-v="signup">' + MF.L("বিনামূল্যে অ্যাকাউন্ট খুলুন", "Create a free account") + '</button></div>' +
      '<button class="auth-guest" data-act="auth-guest">' + MF.L("অতিথি হিসেবে দেখুন — পরে লগইন করুন", "Continue as guest — log in later") + ' ' + ic("right", "ic-xs") + '</button>';
    } else {
      var dots = '<div class="strength" id="pwStrength" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';
      panel += '<form class="form" data-form="auth" autocomplete="off" novalidate>' +
        '<div class="field"><label for="af-name">' + MF.L("পূর্ণ নাম", "Full name") + '</label><div class="input-wrap">' + ic("user", "ic-sm") +
          '<input class="input" id="af-name" name="name" type="text" autocomplete="name" maxlength="40" placeholder="' + MF.L("যেমন: রাফিয়া আক্তার", "e.g. Rafia Akter") + '"></div></div>' +
        authPhoneField("") +
        authPwField("password", MF.L("পাসওয়ার্ড", "Password"), MF.L("কমপক্ষে ৬ অক্ষর", "At least 6 characters"), "new-password") + dots +
        authPwField("password2", MF.L("পাসওয়ার্ড আবার লিখুন", "Confirm password"), MF.L("একই পাসওয়ার্ড আবার লিখুন", "Re-enter the same password"), "new-password") +
        authErrHTML() +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("user", "ic-sm") + MF.L("অ্যাকাউন্ট খুলুন", "Create account") + '</button>' +
        '<div class="hint center">' + MF.L("অ্যাকাউন্ট খুললে আপনি আমাদের", "By creating an account you agree to our") + ' <a class="link" href="#/policies">' + MF.L("শর্তাবলী ও নীতিমালায়", "terms & policies") + '</a> ' + MF.L("সম্মত হচ্ছেন।", "and consent to them.") + '</div>' +
      '</form>' +
      '<div class="auth-foot">' + MF.L("আগে থেকেই অ্যাকাউন্ট আছে?", "Already have an account?") + ' <button class="link" data-act="auth-mode" data-v="login">' + MF.L("লগইন করুন", "Log in") + '</button></div>';
    }
  } else {
    // forgot password — recovery code route
    panel += '<button class="text-btn" data-act="auth-mode" data-v="login" style="margin-bottom:6px">' + ic("back", "ic-xs") + MF.L("লগইনে ফিরুন", "Back to login") + '</button>' +
      '<div class="h2" style="margin-bottom:4px">' + MF.L("পাসওয়ার্ড রিসেট করুন", "Reset your password") + '</div>' +
      '<p class="small muted" style="margin-bottom:12px;line-height:1.6">' + MF.L("অ্যাকাউন্ট খোলার সময় পাওয়া ৮ অক্ষরের রিকভারি কোড ও মোবাইল নম্বর দিয়ে নতুন পাসওয়ার্ড সেট করুন।", "Set a new password with the 8-character recovery code you received when you signed up.") + '</p>' +
      '<form class="form" data-form="auth" autocomplete="off" novalidate>' +
        authPhoneField(AUTH.lastPhone) +
        '<div class="field"><label for="af-code">' + MF.L("রিকভারি কোড", "Recovery code") + '</label><div class="input-wrap">' + ic("shield", "ic-sm") +
          '<input class="input num" id="af-code" name="code" type="text" autocapitalize="characters" autocomplete="off" maxlength="14" placeholder="MF-XXXX-XXXX" style="padding-left:44px;text-transform:uppercase;letter-spacing:.06em"></div></div>' +
        authPwField("password", MF.L("নতুন পাসওয়ার্ড", "New password"), MF.L("কমপক্ষে ৬ অক্ষর", "At least 6 characters"), "new-password") +
        authPwField("password2", MF.L("নতুন পাসওয়ার্ড আবার লিখুন", "Confirm new password"), MF.L("একই পাসওয়ার্ড আবার লিখুন", "Re-enter the same password"), "new-password") +
        authErrHTML() +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + ic("check", "ic-sm") + MF.L("পাসওয়ার্ড পরিবর্তন করুন", "Change password") + '</button>' +
      '</form>';
  }

  var html = '<div class="auth">' + hero + '<div class="auth-panel">' + panel + '</div></div>';
  return {
    html: html, plain: true,
    onMount: function (root) {
      var inp = root.querySelector("#af-phone");
      if (inp && AUTH.mode === "signup") { /* keep focus natural */ }
    }
  };
}

ACTS["auth-mode"] = function (el) { AUTH.mode = el.getAttribute("data-v"); AUTH.err = ""; window.__meeraRender(); };
ACTS["auth-guest"] = function () {
  MF.enterGuest();
  MF.navigate(AUTH.next || "home", true);
};
ACTS["auth-done"] = function () {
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
  AUTH.err = "";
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
    if (pw !== q("password2")) { AUTH.err = MF.L("দুইবার লেখা পাসওয়ার্ড মিলছে না।", "The two passwords do not match."); window.__meeraRender(); return; }
    var r2 = MF.signup({ name: q("name"), phone: phone, password: pw });
    if (r2.err) { AUTH.err = r2.err; MF.haptic(30); window.__meeraRender(); return; }
    AUTH.lastPhone = r2.phone;
    AUTH.newCode = r2.code; AUTH.err = ""; AUTH.mode = "done";
    MF.haptic(25);
    window.__meeraRender();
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
