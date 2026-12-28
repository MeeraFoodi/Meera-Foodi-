/* Meera Foodi — settings + change password. */

var PWF = { cur: "", next: "", conf: "", err: "" };

function viewSettings() {
  var u = MF.me();
  var dark = MF.state.theme === "dark";
  var backTo = u ? "profile" : "home";
  var head = subbarHTML(MF.L("সেটিংস", "Settings"), { back: backTo });

  var appearance =
    '<div class="sec-head" style="padding-top:6px"><div class="sec-title" style="font-size:14px;color:var(--ink-2)">' + MF.L("দেখার ধরন ও ভাষা", "Appearance & language") + '</div></div>' +
    '<div class="menu-group">' +
      '<button class="menu-item" data-act="toggle-theme" role="switch" aria-checked="' + dark + '"><span class="menu-ic purple">' + ic(dark ? "moon" : "sun", "ic-sm") + '</span>' +
        '<span class="menu-text"><span class="menu-title" style="display:block">' + MF.L("ডার্ক মোড", "Dark mode") + '</span><span class="menu-sub" style="display:block">' + (dark ? MF.L("এখন ডার্ক থিম চালু আছে", "Dark theme is on") : MF.L("রাতের জন্য গাঢ় থিম চালু করুন", "Switch to a darker theme for night")) + '</span></span><span class="switch' + (dark ? " on" : "") + '" aria-hidden="true"></span></button>' +
      '<div class="menu-item" style="flex-wrap:wrap"><span class="menu-ic blue">' + ic("globe", "ic-sm") + '</span><span class="menu-text"><span class="menu-title" style="display:block">' + MF.L("ভাষা", "Language") + '</span><span class="menu-sub" style="display:block">' + MF.L("বাংলা / English", "Bangla / English") + '</span></span>' +
        '<span class="opt-row" style="flex-wrap:nowrap"><button class="opt-btn' + (!MF.isEn() ? " on" : "") + '" data-act="set-lang" data-v="bn" aria-pressed="' + (!MF.isEn()) + '">বাংলা</button><button class="opt-btn' + (MF.isEn() ? " on" : "") + '" data-act="set-lang" data-v="en" aria-pressed="' + MF.isEn() + '">English</button></span></div>' +
    '</div>';

  var account = "";
  if (u) {
    account =
      '<div class="sec-head" style="padding-top:16px"><div class="sec-title" style="font-size:14px;color:var(--ink-2)">' + MF.L("অ্যাকাউন্ট ও নিরাপত্তা", "Account & security") + '</div></div>' +
      '<div class="menu-group">' +
        menuItemHTML("wallet", "wallet", "green", MF.L("Meera Wallet", "Meera Wallet"), MF.L("ব্যালেন্স " + MF.money(u.wallet.balance), "Balance " + MF.money(u.wallet.balance))) +
        (u.authProvider !== "google" || u.phone ? '<button class="menu-item" data-act="open-change-pw"><span class="menu-ic amber">' + ic("lock", "ic-sm") + '</span><span class="menu-text"><span class="menu-title" style="display:block">' + MF.L("পাসওয়ার্ড পরিবর্তন করুন", "Change password") + '</span><span class="menu-sub" style="display:block">' + MF.L("নিয়মিত পাসওয়ার্ড বদলালে অ্যাকাউন্ট নিরাপদ থাকে", "Changing it regularly keeps your account safe") + '</span></span><span class="menu-arrow">' + ic("right", "ic-sm") + '</span></button>' : "") +
        menuItemHTML("notifications", "bell", "red", MF.L("নোটিফিকেশন", "Notifications"), MF.L("অর্ডার, রাইড ও অফারের আপডেট", "Order, ride and offer updates")) +
        '<button class="menu-item" data-act="logout"><span class="menu-ic red">' + ic("logout", "ic-sm") + '</span><span class="menu-text"><span class="menu-title" style="display:block">' + MF.L("লগআউট", "Log out") + '</span><span class="menu-sub" style="display:block">' + MF.esc(u.phone ? prettyPhone(u.phone) : (u.email || "")) + '</span></span><span class="menu-arrow">' + ic("right", "ic-sm") + '</span></button>' +
      '</div>';
  } else {
    account =
      '<div class="pad" style="padding-top:16px"><button class="card card-pad row" data-act="go" data-to="login?next=settings" style="width:100%;text-align:left;gap:12px"><span class="menu-ic red">' + ic("user", "ic-sm") + '</span><span class="grow"><span class="menu-title" style="display:block">' + MF.L("লগইন / রেজিস্টার করুন", "Log in / Register") + '</span><span class="menu-sub" style="display:block">' + MF.L("অর্ডার, ওয়ালেট ও ঠিকানা সেভ রাখুন", "Keep your orders, wallet and addresses saved") + '</span></span>' + ic("right", "ic-sm") + '</button></div>';
  }

  var apps = (u && u.applications.length) ? '<div class="pad" style="padding-top:10px;display:flex;flex-direction:column;gap:8px">' + u.applications.map(function (a) {
    return '<div class="card-soft card-pad row" style="gap:10px"><span class="menu-ic ' + (a.kind === "merchant" ? "green" : "amber") + '">' + ic(a.kind === "merchant" ? "store" : "bike", "ic-sm") + '</span><span class="grow"><span class="menu-title" style="display:block">' + (a.kind === "merchant" ? MF.L("দোকানদার আবেদন", "Merchant application") : MF.L("রাইডার আবেদন", "Rider application")) + ' · #' + MF.esc(a.id) + '</span><span class="menu-sub" style="display:block">' + MF.esc(MF.fmtWhen(a.at)) + '</span></span><span class="pill pill-amber">' + ic("clock", "ic-xs") + ' ' + MF.L("পর্যালোচনাধীন", "In review") + '</span></div>';
  }).join("") + '</div>' : "";

  var partner =
    '<div class="sec-head" style="padding-top:16px"><div class="sec-title" style="font-size:14px;color:var(--ink-2)">' + MF.L("পার্টনার হতে চান?", "Become a partner") + '</div></div>' +
    '<div class="menu-group">' +
      menuItemHTML("partner?kind=merchant", "store", "green", MF.L("দোকানদার আবেদন", "Merchant application"), MF.L("নিজের রেস্টুরেন্ট বা দোকান Meera Foodi-তে আনুন", "Bring your restaurant or shop to Meera Foodi")) +
      menuItemHTML("partner?kind=rider", "bike", "amber", MF.L("রাইডার আবেদন", "Rider application"), MF.L("ডেলিভারি ও রাইডের কাজে যোগ দিন", "Join as a delivery and ride partner")) +
      '<button class="menu-item" data-act="open-external" data-url="https://meerafoodi.xyz/merchant"><span class="menu-ic blue">' + ic("store", "ic-sm") + '</span><span class="menu-text"><span class="menu-title" style="display:block">' + MF.L("মার্চেন্ট পোর্টাল (ওয়েবসাইট)", "Merchant portal (website)") + '</span><span class="menu-sub" style="display:block">meerafoodi.xyz/merchant</span></span><span class="menu-arrow">' + ic("share", "ic-sm") + '</span></button>' +
      '<button class="menu-item" data-act="open-external" data-url="https://meerafoodi.xyz/rider"><span class="menu-ic blue">' + ic("bike", "ic-sm") + '</span><span class="menu-text"><span class="menu-title" style="display:block">' + MF.L("রাইডার পোর্টাল (ওয়েবসাইট)", "Rider portal (website)") + '</span><span class="menu-sub" style="display:block">meerafoodi.xyz/rider</span></span><span class="menu-arrow">' + ic("share", "ic-sm") + '</span></button>' +
    '</div>' + apps;

  var dataSec =
    '<div class="sec-head" style="padding-top:16px"><div class="sec-title" style="font-size:14px;color:var(--ink-2)">' + MF.L("ডেটা ও গোপনীয়তা", "Data & privacy") + '</div></div>' +
    '<div class="menu-group">' +
      menuItemHTML("help", "help", "blue", MF.L("সহায়তা ও প্রশ্নোত্তর", "Help & FAQ"), MF.L("সাধারণ প্রশ্নের উত্তর", "Answers to common questions")) +
      menuItemHTML("policies", "shield", "", MF.L("শর্তাবলী ও নীতিমালা", "Terms & policies"), MF.L("ব্যবহারের শর্ত, প্রাইভেসি ও রিফান্ড নীতি", "Terms of use, privacy and refund policy")) +
      menuItemHTML("about", "info", "", MF.L("অ্যাপ সম্পর্কে", "About the app"), "Meera Foodi · v1.3.2") +
      '<button class="menu-item" data-act="reset-data"><span class="menu-ic red">' + ic("refresh", "ic-sm") + '</span><span class="menu-text"><span class="menu-title" style="display:block">' + MF.L("অ্যাপ ডেটা রিসেট করুন", "Reset app data") + '</span><span class="menu-sub" style="display:block">' + MF.L("এই ডিভাইসের সব অ্যাকাউন্ট, কার্ট ও অর্ডার মুছে ফেলুন", "Erase all accounts, cart and orders on this device") + '</span></span><span class="menu-arrow">' + ic("right", "ic-sm") + '</span></button>' +
      (u ? '<button class="menu-item" data-act="delete-account"><span class="menu-ic red">' + ic("trash", "ic-sm") + '</span><span class="menu-text"><span class="menu-title" style="display:block;color:var(--red)">' + MF.L("অ্যাকাউন্ট মুছে ফেলুন", "Delete account") + '</span><span class="menu-sub" style="display:block">' + MF.L("আপনার অ্যাকাউন্ট ও সংরক্ষিত তথ্য স্থায়ীভাবে মুছে যাবে", "Your account and saved data will be permanently removed") + '</span></span><span class="menu-arrow">' + ic("right", "ic-sm") + '</span></button>' : "") +
    '</div>';

  var html = head + '<div class="pad" style="padding-top:2px;display:flex;flex-direction:column;gap:0">' + appearance + account + partner + dataSec +
    '<div class="home-copy" style="padding-top:18px">Meera Foodi v1.3.2 · meerafoodi.xyz<br>' + MF.L("ঢাকা, বাংলাদেশ", "Dhaka, Bangladesh") + '</div></div>';
  return {
    html: html, plain: true,
    live: function () { return "settings:" + MF.state.theme + ":" + MF.state.lang + ":" + (u ? u.phone + ":" + u.email + ":" + u.applications.length + ":" + u.wallet.balance : ""); }
  };
}

/* change password sheet */
function pwSheetHTML() {
  return '<form class="form" data-form="change-pw" autocomplete="off" novalidate>' +
    '<div class="field"><label>' + MF.L("বর্তমান পাসওয়ার্ড", "Current password") + '</label><div class="input-wrap">' + ic("lock", "ic-sm") + '<input class="input" type="password" data-input="pwf" data-field="cur" value="' + MF.esc(PWF.cur) + '" autocomplete="current-password" maxlength="64" placeholder="' + MF.L("বর্তমান পাসওয়ার্ড লিখুন", "Enter current password") + '"></div></div>' +
    '<div class="field"><label>' + MF.L("নতুন পাসওয়ার্ড", "New password") + '</label><div class="input-wrap">' + ic("lock", "ic-sm") + '<input class="input" type="password" data-input="pwf" data-field="next" value="' + MF.esc(PWF.next) + '" autocomplete="new-password" maxlength="64" placeholder="' + MF.L("কমপক্ষে ৬ অক্ষর", "At least 6 characters") + '"></div></div>' +
    '<div class="field"><label>' + MF.L("নতুন পাসওয়ার্ড আবার লিখুন", "Confirm new password") + '</label><div class="input-wrap">' + ic("lock", "ic-sm") + '<input class="input" type="password" data-input="pwf" data-field="conf" value="' + MF.esc(PWF.conf) + '" autocomplete="new-password" maxlength="64" placeholder="' + MF.L("একই পাসওয়ার্ড আবার লিখুন", "Re-enter the new password") + '"></div></div>' +
    (PWF.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(PWF.err) + '</div></div>' : "") +
    '<div class="sheet-foot" style="margin-top:4px"><button type="button" class="btn btn-ghost" data-act="close-sheet">' + MF.L("বাতিল", "Cancel") + '</button><button type="submit" class="btn btn-green">' + ic("check", "ic-sm") + MF.L("পাসওয়ার্ড বদলান", "Change password") + '</button></div></form>';
}
ACTS["open-change-pw"] = function () {
  if (!requireLogin("settings")) return;
  PWF = { cur: "", next: "", conf: "", err: "" };
  MF.openSheet({ title: MF.L("পাসওয়ার্ড পরিবর্তন", "Change password"), html: pwSheetHTML() });
};
INPUTS["pwf"] = function (el) { PWF[el.getAttribute("data-field")] = el.value; };
FORMS["change-pw"] = function () {
  PWF.err = "";
  if (PWF.next !== PWF.conf) PWF.err = MF.L("নতুন পাসওয়ার্ড দুইবার একই লিখুন।", "Enter the same new password twice.");
  else {
    var r = MF.changePassword(PWF.cur, PWF.next);
    if (r.err && r.err !== "auth") PWF.err = r.err;
    else if (r.ok) {
      PWF = { cur: "", next: "", conf: "", err: "" };
      MF.closeSheet();
      MF.toast(MF.L("পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে", "Password changed successfully"), "ok");
      return;
    }
  }
  var body = document.querySelector("#layer .sheet-body");
  if (body) body.innerHTML = pwSheetHTML();
};

/* global settings actions (also used from home/profile headers) */
ACTS["set-lang"] = function (el) {
  var v = el.getAttribute("data-v") === "en" ? "en" : "bn";
  if (MF.state.lang === v) return;
  MF.state.lang = v; MF.save();
  try { document.documentElement.lang = v; } catch (e) {}
  window.__meeraRender();
};
ACTS["logout"] = function () {
  MF.dialog({
    title: MF.L("লগআউট করবেন?", "Log out?"),
    msg: MF.L("আপনার কার্ট খালি হয়ে যাবে। আবার লগইন করলে অর্ডার ও ওয়ালেটের তথ্য ফিরে পাবেন।", "Your cart will be cleared. Your orders and wallet will be there when you log back in."),
    okText: MF.L("লগআউট", "Log out"), cancelText: MF.L("থাকুন", "Stay"), danger: true,
    onOk: function () {
      MF.logout();
      MF.toast(MF.L("লগআউট সম্পন্ন", "Logged out"), "ok");
      MF.navigate("home", true);
    }
  });
};
ACTS["reset-data"] = function () {
  MF.dialog({
    title: MF.L("সব ডেটা রিসেট করবেন?", "Reset all app data?"),
    emoji: "⚠️",
    msg: MF.L("এই ডিভাইসে থাকা সব অ্যাকাউন্ট, অর্ডার, ওয়ালেট, ঠিকানা ও সেটিংস মুছে যাবে। এটি ফেরানো যাবে না।", "All accounts, orders, wallet, addresses and settings on this device will be erased. This cannot be undone."),
    okText: MF.L("হ্যাঁ, রিসেট করুন", "Yes, reset"), cancelText: MF.L("না", "No"), danger: true,
    onOk: function () {
      try { window.localStorage.removeItem("meerafoodi.app.v1"); } catch (e) {}
      try { location.hash = "#/home"; location.reload(); } catch (e) {}
    }
  });
};
ACTS["delete-account"] = function () {
  var u = MF.me(); if (!u) return;
  MF.dialog({
    title: MF.L("অ্যাকাউন্ট মুছে ফেলবেন?", "Delete your account?"),
    emoji: "🗑️",
    msg: MF.L("আপনার অ্যাকাউন্ট, ওয়ালেট ব্যালেন্স, অর্ডার, ঠিকানা ও পছন্দের তালিকা স্থায়ীভাবে মুছে যাবে।", "Your account, wallet balance, orders, addresses and favourites will be permanently removed."),
    okText: MF.L("মুছে ফেলুন", "Delete account"), cancelText: MF.L("না", "No"), danger: true,
    onOk: function () {
      MF.deleteAccount();
      MF.toast(MF.L("অ্যাকাউন্ট মুছে ফেলা হয়েছে", "Account deleted"), "ok");
      MF.navigate("home", true);
      window.__meeraRender();
    }
  });
};
