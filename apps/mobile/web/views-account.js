/* Meera Foodi — profile, wallet, addresses. */

/* ------------------------------- PROFILE ------------------------------ */
function viewProfile() {
  var u = MF.me();
  var unread = MF.unreadCount();
  var head = '<header class="topbar"><div class="brand-plate"><img src="brand/wordmark.png?v=2.12.2" alt="Meera Foodi"></div>' +
    '<div class="top-actions">' +
      '<button class="icon-btn" data-act="toggle-theme" aria-label="' + MF.L("থিম পরিবর্তন", "Toggle theme") + '">' + ic(MF.state.theme === "dark" ? "sun" : "moon") + '</button>' +
      '<button class="icon-btn" data-act="go" data-to="settings" aria-label="' + MF.L("সেটিংস", "Settings") + '">' + ic("settings") + '</button>' +
    '</div></header>';
  var html = head;

  if (u) {
    var tripCount = u.rides.length + u.parcels.length;
    html += '<section class="profile-head">' +
      '<div class="profile-top"><div class="avatar-lg">' + (u.avatar ? '<img src="' + MF.esc(u.avatar) + '" alt="" referrerpolicy="no-referrer">' : MF.esc(initialsOf(u.name))) + '</div>' +
        '<div class="grow"><div class="profile-name">' + MF.esc(u.name) + '</div><div class="profile-phone">' + (u.phone ? MF.locDigits(prettyPhone(u.phone)) : MF.esc(u.email || "")) + '</div>' +
          '<div class="profile-badges">' +
            (u.phone ? (u.phoneVerified ? '<span class="pbadge on">' + ic("check", "ic-xs") + MF.L("মোবাইল যাচাইকৃত", "Mobile verified") + '</span>' : '<span class="pbadge">' + MF.L("মোবাইল অযাচাইকৃত", "Mobile unverified") + '</span>') : "") +
            (u.email ? (u.emailVerified ? '<span class="pbadge on">' + ic("check", "ic-xs") + MF.L("ইমেইল যাচাইকৃত", "Email verified") + '</span>' : '<span class="pbadge">' + MF.L("ইমেইল অযাচাইকৃত", "Email unverified") + '</span>') : "") +
            (u.authProvider === "google" ? '<span class="pbadge on g">' + MF.L("Google অ্যাকাউন্ট", "Google account") + '</span>' : "") +
          '</div>' +
          '<div class="tiny" style="color:rgba(255,255,255,.65);margin-top:3px">' + ic("shield", "ic-xs") + ' ' + MF.L("সদস্য হয়েছেন ", "Member since ") + MF.esc(MF.fmtWhen(u.createdAt).split(",")[0]) + '</div></div>' +
        '<button class="icon-btn" data-act="go" data-to="wallet" aria-label="Meera Wallet" style="background:rgba(255,255,255,.16);border-color:rgba(255,255,255,.22);color:#fff;box-shadow:none">' + ic("wallet", "ic-sm") + '</button></div>' +
      '<div class="profile-stats">' +
        '<div class="pstat"><b>' + MF.num(u.orders.length) + '</b><span>' + MF.L("অর্ডার", "Orders") + '</span></div>' +
        '<div class="pstat"><b>' + MF.num(tripCount) + '</b><span>' + MF.L("রাইড ও পার্সেল", "Rides & parcels") + '</span></div>' +
        '<div class="pstat"><b>' + MF.money(u.wallet.balance) + '</b><span>' + MF.L("ওয়ালেট", "Wallet") + '</span></div>' +
      '</div></section>';
  }
  var g1 = "";
  if (u) {
    g1 += menuItemHTML("orders", "bag", "red", MF.L("আমার অর্ডার", "My orders"), MF.L("চলমান ও আগের সব অর্ডার", "Live tracking and order history"));
    g1 += menuItemHTML("favorites", "heart", "red", MF.L("পছন্দের তালিকা", "Favourites"), u.favorites.length ? MF.L(MF.num(u.favorites.length) + "টি পণ্য সেভ করা আছে", MF.num(u.favorites.length) + " saved products") : MF.L("পছন্দের পণ্য এক জায়গায়", "Your saved products in one place"));
  }
  g1 += menuItemHTML("wallet", "wallet", "green", MF.L("Meera Wallet", "Meera Wallet"), u ? MF.L("ব্যালেন্স " + MF.money(u.wallet.balance) + " · ২% ক্যাশব্যাক", "Balance " + MF.money(u.wallet.balance) + " · 2% cashback") : MF.L("ব্যালেন্স, ক্যাশব্যাক ও লেনদেন", "Balance, cashback and transactions"));
  if (u) g1 += menuItemHTML("addresses", "pin", "amber", MF.L("সংরক্ষিত ঠিকানা", "Saved addresses"), u.addresses.length ? MF.L(MF.num(u.addresses.length) + "টি ঠিকানা সংরক্ষিত", MF.num(u.addresses.length) + " saved addresses") : MF.L("ডেলিভারির ঠিকানা যোগ করুন", "Add your delivery addresses"));

  if (u) {
    g1 += menuItemHTML("verify-email", "mail", "blue", MF.L("ইমেইল (Gmail) যাচাই", "Email (Gmail) verification"),
      u.email ? MF.esc(u.email) + (u.emailVerified ? " · " + MF.L("যাচাইকৃত", "verified") : " · " + MF.L("যাচাই করা বাকি", "not verified yet")) : MF.L("ইমেইল যোগ করে যাচাই করুন", "Add and verify your email"),
      u.emailVerified ? '<span class="pill pill-green">' + ic("check", "ic-xs") + MF.L("যাচাইকৃত", "Verified") + '</span>' : '<span class="pill pill-amber">' + MF.L("যাচাই করুন", "Verify") + '</span>');
    g1 += menuItemHTML("verify-phone", "phone", "green", MF.L("মোবাইল নম্বর যাচাই", "Mobile number verification"),
      u.phone ? MF.locDigits(prettyPhone(u.phone)) + (u.phoneVerified ? " · " + MF.L("যাচাইকৃত", "verified") : " · SMS কোড দিয়ে যাচাই করুন") : MF.L("মোবাইল নম্বর যোগ করে যাচাই করুন", "Add and verify your mobile number"),
      u.phoneVerified ? '<span class="pill pill-green">' + ic("check", "ic-xs") + MF.L("যাচাইকৃত", "Verified") + '</span>' : '<span class="pill pill-amber">' + MF.L("যাচাই করুন", "Verify") + '</span>');
  }

  var g2 = "";
  if (u) {
    g2 += menuItemHTML("rides", "bike", "green", MF.L("রাইড হিস্ট্রি", "Ride history"), MF.L("আপনার সব রাইড ও রসিদ", "All your rides and receipts"));
    g2 += menuItemHTML("parcels", "box", "blue", MF.L("পার্সেল হিস্ট্রি", "Parcel history"), MF.L("পাঠানো পার্সেলের তালিকা", "Parcels you have sent"));
    g2 += menuItemHTML("requests", "spark", "purple", MF.L("কাস্টম অনুরোধ", "Custom requests"), u.requests.length ? MF.L(MF.num(u.requests.length) + "টি অনুরোধ", MF.num(u.requests.length) + " requests") : MF.L("বিশেষ কিছু লাগলে লিখে জানান", "Ask us for something special"));
    g2 += menuItemHTML("notifications", "bell", "red", MF.L("নোটিফিকেশন", "Notifications"), MF.L("অর্ডার, রাইড ও অফারের আপডেট", "Order, ride and offer updates"), unread ? '<span class="pill pill-red">' + MF.num(unread) + ' ' + MF.L("নতুন", "new") + '</span>' : "");
  }

  var g3 = "";
  if (u) g3 += menuItemHTML("offers", "tag", "amber", MF.L("অফার ও কুপন", "Offers & coupons"), MF.L("চলতি সব ছাড় দেখুন", "See all running discounts"));
  g3 += menuItemHTML("partner?kind=merchant", "store", "green", MF.L("দোকানদার / রাইডার পার্টনার", "Merchant / rider partner"), MF.L("স্বচ্ছ কমিশন দেখে আবেদন করুন, পোর্টালে অবস্থা দেখুন", "Apply with transparent fees, track status in the portal"));
  g3 += menuItemHTML("settings", "settings", "", MF.L("সেটিংস", "Settings"), MF.L("থিম, ভাষা, পাসওয়ার্ড ও আরও", "Theme, language, password and more"));
  g3 += menuItemHTML("help", "help", "blue", MF.L("সহায়তা ও প্রশ্নোত্তর", "Help & FAQ"), MF.L("সমস্যার উত্তর ও যোগাযোগ", "Answers and contact"));
  g3 += menuItemHTML("about", "info", "", MF.L("আমাদের সম্পর্কে", "About us"), MF.L("Meera Foodi সম্পর্কে জানুন", "Learn about Meera Foodi"));

  html += '<div class="pad" style="display:flex;flex-direction:column;gap:12px;padding-top:14px">' +
    '<div class="menu-group">' + g1 + '</div>' +
    (g2 ? '<div class="menu-group">' + g2 + '</div>' : "") +
    '<div class="menu-group">' + g3 + '</div>' +
    (u ? '<button class="btn btn-danger btn-block" data-act="logout">' + ic("logout", "ic-sm") + MF.L("লগআউট করুন", "Log out") + '</button>' : "") +
    '<div class="home-copy">Meera Foodi · v1.4.0 · meerafoodi.xyz</div></div>';

  return {
    html: html, tabs: true,
    live: function () { return "profile:" + (u ? u.name + ":" + u.email + ":" + (u.emailVerified ? 1 : 0) + ":" + (u.phoneVerified ? 1 : 0) + ":" + u.orders.length + ":" + u.rides.length + ":" + u.parcels.length + ":" + u.favorites.length + ":" + u.addresses.length + ":" + u.requests.length + ":" + u.wallet.balance : "") + ":" + unread + ":" + MF.state.theme + ":" + MF.state.lang; }
  };
}

/* -------------------------------- WALLET ------------------------------ */
function txnRowHTML(t) {
  var cr = t.kind === "credit";
  return '<div class="txn-row">' +
    '<span class="txn-ic ' + (cr ? "credit" : "debit") + '">' + ic(cr ? "plus" : "minus", "ic-sm") + '</span>' +
    '<div class="grow"><div class="txn-title">' + MF.esc(MF.pick(t.title)) + '</div><div class="txn-sub">' + MF.esc((t.note ? t.note + " · " : "") + MF.fmtWhen(t.at)) + '</div></div>' +
    '<span class="txn-amt ' + (cr ? "credit" : "debit") + '">' + (cr ? "+" : "−") + MF.money(t.amount) + '</span></div>';
}
function viewWallet() {
  var head = topbarSimple(MF.L("Meera Wallet", "Meera Wallet"), '<button class="icon-btn" data-act="open-notifications" aria-label="' + MF.L("নোটিফিকেশন", "Notifications") + '">' + ic("bell") + (MF.unreadCount() ? '<span class="badge-dot">' + MF.num(MF.unreadCount()) + '</span>' : "") + '</button>');
  var u = MF.me();
  if (!u) {
    return { html: head + emptyHTML("👛", MF.L("ওয়ালেট দেখতে লগইন করুন", "Log in to see your wallet"), MF.L("Meera Wallet-এ স্বাগতম বোনাস, ক্যাশব্যাক ও পেমেন্টের হিসাব এক জায়গায় পাবেন।", "See your welcome bonus, cashback and payments in Meera Wallet."), { label: MF.L("লগইন / রেজিস্টার", "Log in / Register"), to: "login?next=wallet", icon: "user" }), tabs: true };
  }
  var bal = u.wallet.balance, txns = u.wallet.txns || [];
  var body =
    '<section class="wallet-card">' +
      '<div class="wallet-top"><span class="wallet-brand">' + ic("wallet", "ic-sm") + ' Meera Wallet</span><span class="pill" style="background:rgba(255,255,255,.18);color:#fff">' + ic("shield", "ic-xs") + ' ' + MF.L("নিরাপদ", "Secure") + '</span></div>' +
      '<div class="wallet-label">' + MF.L("বর্তমান ব্যালেন্স", "Available balance") + '</div>' +
      '<div class="wallet-balance">' + MF.money(bal) + '</div>' +
      '<div class="wallet-actions"><button class="btn solid" data-act="wallet-topup">' + ic("plus", "ic-sm") + MF.L("টাকা যোগ করুন", "Add money") + '</button>' +
        '<button class="btn" data-act="wallet-history">' + ic("receipt", "ic-sm") + MF.L("লেনদেন", "History") + '</button></div>' +
    '</section>' +
    '<div class="pad" style="padding-top:14px;display:flex;flex-direction:column;gap:12px">' +
      '<div class="card card-pad row" style="gap:11px;align-items:flex-start"><span class="menu-ic green" style="flex:none">' + ic("spark", "ic-sm") + '</span>' +
        '<div class="small" style="line-height:1.6">' + MF.L("<b>প্রতিটি ডেলিভারি অর্ডারে ২% ক্যাশব্যাক</b> — Meera Wallet দিয়ে পেমেন্ট করলে অর্ডার ডেলিভারি সম্পন্ন হওয়ার সঙ্গে সঙ্গে ক্যাশব্যাক ওয়ালেটে যোগ হয়। রাইড ও পার্সেলেও ওয়ালেট দিয়ে পেমেন্ট করতে পারবেন।", "<b>2% cashback on every delivery order</b> — pay with Meera Wallet and cashback is credited as soon as the order is delivered. You can pay for rides and parcels with your wallet too.") + '</div></div>' +
      '<div class="card card-pad" id="txnList"><div class="row-between" style="margin-bottom:2px"><div class="h3">' + MF.L("লেনদেনের ইতিহাস", "Transaction history") + '</div><span class="pill">' + MF.num(txns.length) + ' ' + MF.L("টি", "items") + '</span></div>' +
        (txns.length ? txns.map(txnRowHTML).join("") : '<div class="hint" style="padding:10px 0">' + MF.L("এখনো কোনো লেনদেন নেই।", "No transactions yet.") + '</div>') + '</div>' +
      '<div class="hint" style="text-align:center">' + MF.L("ওয়ালেট ব্যালেন্স অ্যাপের ভেতরে অর্ডার, রাইড ও পার্সেলের পেমেন্টে ব্যবহার করা যায়।", "Wallet balance can be used for orders, rides and parcels inside the app.") + '</div>' +
    '</div>';
  return { html: head + body, tabs: true, live: function () { return "wallet:" + bal + ":" + txns.length + ":" + MF.unreadCount(); } };
}
ACTS["wallet-topup"] = function () {
  var rows = [
    ['<span class="pay-ic-txt">bKash</span>', "bKash", MF.L("মোবাইল ওয়ালেট", "Mobile wallet")],
    ['<span class="pay-ic-txt">Nagad</span>', "Nagad", MF.L("মোবাইল ওয়ালেট", "Mobile wallet")],
    [ic("card"), MF.L("কার্ড ও ব্যাংক", "Card & bank"), "SSLCommerz"]
  ].map(function (r) {
    return '<div class="pay-opt disabled" style="margin-bottom:8px"><span class="pay-ic">' + r[0] + '</span><span class="grow" style="text-align:left"><span class="pay-name">' + MF.esc(r[1]) + ' <span class="pill pill-amber">' + MF.L("শীঘ্রই আসছে", "Coming soon") + '</span></span><span class="pay-sub" style="display:block">' + MF.esc(r[2]) + '</span></span>' + ic("lock", "ic-sm") + '</div>';
  }).join("");
  MF.openSheet({
    title: MF.L("ওয়ালেটে টাকা যোগ করুন", "Add money to wallet"),
    html: '<p class="small muted" style="line-height:1.6;margin-bottom:12px">' + MF.L("bKash, Nagad ও কার্ড দিয়ে ওয়ালেটে টাকা যোগ করার সুবিধা শীঘ্রই চালু হচ্ছে। ততক্ষণ পর্যন্ত উপভোগ করুন:", "Adding money with bKash, Nagad and cards is coming soon. Until then you can enjoy:") + '</p>' +
      rows +
      '<div class="alert alert-info mt-1"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + MF.L("নতুন অ্যাকাউন্টে ৳১০০ স্বাগতম বোনাস, ওয়ালেট পেমেন্টে ২% ক্যাশব্যাক ও বাতিল/রিফান্ডে সঙ্গে সঙ্গে ওয়ালেটে ফেরত।", "৳100 welcome bonus on new accounts, 2% cashback on wallet payments and instant refunds to wallet on cancellations.") + '</div></div>' +
      '<button class="btn btn-green btn-block mt-2" data-act="close-sheet">' + MF.L("বুঝেছি", "Got it") + '</button>'
  });
};
ACTS["wallet-history"] = function () {
  var el = document.getElementById("txnList");
  if (el && el.scrollIntoView) { try { el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { el.scrollIntoView(); } }
};

/* ------------------------------ ADDRESSES ----------------------------- */
var ADDR = { open: false, editingId: null, form: null, err: "" };
function addrBlank() { var u = MF.me(); return { label: MF.L("বাসা", "Home"), name: u ? u.name : "", phone: u ? u.phone : "", areaId: MF.state.areaId || "dhanmondi", line: "", def: false }; }
var ADDR_LABELS = [["বাসা", "Home"], ["অফিস", "Office"], ["অন্যান্য", "Other"]];
function viewAddresses() {
  var u = MF.me();
  var head = subbarHTML(MF.L("সংরক্ষিত ঠিকানা", "Saved addresses"), { back: "profile", right: '<button class="icon-btn" data-act="address-add" aria-label="' + MF.L("নতুন ঠিকানা", "New address") + '">' + ic("plus", "ic-sm") + '</button>' });
  if (!u) return { html: head + emptyHTML("🔐", MF.L("লগইন করুন", "Log in"), MF.L("ঠিকানা সংরক্ষণ করতে লগইন করুন।", "Log in to save your addresses."), { label: MF.L("লগইন", "Log in"), to: "login?next=addresses", icon: "user" }), plain: true };
  var list = u.addresses.map(function (a) {
    var ar = MF.areaById(a.areaId);
    return '<div class="card card-pad"><div class="row" style="align-items:flex-start;gap:11px">' +
      '<span class="addr-pin">' + ic("pin", "ic-sm") + '</span>' +
      '<div class="grow"><div class="addr-label">' + MF.esc(a.label) + (a.def ? '<span class="pill pill-green">' + MF.L("ডিফল্ট", "Default") + '</span>' : "") + '</div>' +
        '<div class="addr-line">' + MF.esc(a.line) + ', ' + MF.esc(ar ? (MF.isEn() ? ar[1] : ar[2]) : "") + ', ' + MF.L("ঢাকা", "Dhaka") + '</div>' +
        '<div class="addr-line" style="margin-top:4px">' + ic("user", "ic-xs") + ' ' + MF.esc(a.name) + ' · <span class="num">' + MF.esc(a.phone) + '</span></div>' +
        '<div class="row mt-2" style="gap:8px;flex-wrap:wrap">' +
          (a.def ? "" : '<button class="btn btn-sm btn-ghost" data-act="addr-default" data-id="' + a.id + '">' + ic("check", "ic-xs") + MF.L("ডিফল্ট করুন", "Make default") + '</button>') +
          '<button class="btn btn-sm btn-green-soft" data-act="addr-edit" data-id="' + a.id + '">' + ic("edit", "ic-xs") + MF.L("সম্পাদনা", "Edit") + '</button>' +
          '<button class="btn btn-sm btn-danger" data-act="addr-delete" data-id="' + a.id + '">' + ic("trash", "ic-xs") + MF.L("মুছুন", "Delete") + '</button>' +
        '</div></div></div></div>';
  }).join("");
  var body = '<div class="pad" style="display:flex;flex-direction:column;gap:12px;padding-top:6px">' +
    (list || emptyHTML("📍", MF.L("কোনো ঠিকানা নেই", "No addresses yet"), MF.L("বাসা বা অফিসের ঠিকানা যোগ করুন — চেকআউটের সময় এক ট্যাপে বেছে নিতে পারবেন।", "Add your home or office address to pick it in one tap at checkout."), null)) +
    '<button class="btn btn-primary btn-lg btn-block" data-act="address-add">' + ic("plus", "ic-sm") + MF.L("নতুন ঠিকানা যোগ করুন", "Add a new address") + '</button></div>';
  return { html: head + body, plain: true, live: function () { return "addr:" + u.addresses.length + ":" + (ADDR.open ? "open" : "closed") + ":" + (ADDR.form ? ADDR.form.areaId + ":" + ADDR.form.label + ":" + ADDR.form.def : ""); } };
}
function addrSheetHTML() {
  var f = ADDR.form;
  var labels = ADDR_LABELS.map(function (l) { return '<button type="button" class="opt-btn' + (f.label === l[0] ? " on" : "") + '" data-act="addr-label" data-v="' + l[0] + '">' + MF.esc(MF.pick(l)) + '</button>'; }).join("");
  return '<form class="form" data-form="address" autocomplete="off" novalidate>' +
    '<div class="field"><label>' + MF.L("ঠিকানার ধরন", "Address type") + '</label><div class="opt-row">' + labels + '</div></div>' +
    '<div class="form-row">' +
      '<div class="field"><label>' + MF.L("প্রাপকের নাম", "Receiver name") + '</label><input class="input" data-input="addr-f" data-field="name" value="' + MF.esc(f.name) + '" maxlength="40" placeholder="' + MF.L("পূর্ণ নাম", "Full name") + '"></div>' +
      '<div class="field"><label>' + MF.L("মোবাইল", "Mobile") + '</label><input class="input num" data-input="addr-f" data-field="phone" value="' + MF.esc(f.phone) + '" inputmode="numeric" maxlength="16" placeholder="01XXXXXXXXX"></div></div>' +
    '<div class="field"><label>' + MF.L("এলাকা", "Area") + '</label><button type="button" class="select-btn' + (f.areaId ? "" : " placeholder") + '" data-act="addr-area">' + ic("pin", "ic-sm") + '<span class="grow">' + MF.esc(f.areaId ? MF.areaName(f.areaId) + ", " + MF.L("ঢাকা", "Dhaka") : MF.L("এলাকা বেছে নিন", "Choose area")) + '</span>' + ic("down", "ic-sm") + '</button></div>' +
    '<div class="field"><label>' + MF.L("বিস্তারিত ঠিকানা", "Full address") + '</label><textarea class="textarea" data-input="addr-f" data-field="line" maxlength="160" placeholder="' + MF.L("বাসা/হোল্ডিং নম্বর, রোড, ফ্ল্যাট, লিফট বা ল্যান্ডমার্ক…", "House/holding no., road, flat, lift or landmark…") + '">' + MF.esc(f.line) + '</textarea></div>' +
    '<button type="button" class="menu-item" data-act="addr-def-toggle" style="border-radius:16px;border:1px solid var(--line);min-height:52px"><span class="menu-text" style="text-align:left"><span class="menu-title" style="display:block">' + MF.L("ডিফল্ট ঠিকানা করুন", "Set as default address") + '</span><span class="menu-sub" style="display:block">' + MF.L("চেকআউটে এই ঠিকানা আগে দেখানো হবে", "This address will be preselected at checkout") + '</span></span><span class="switch' + (f.def ? " on" : "") + '" aria-hidden="true"></span></button>' +
    (ADDR.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(ADDR.err) + '</div></div>' : "") +
    '<div class="sheet-foot" style="margin-top:4px"><button type="button" class="btn btn-ghost" data-act="close-sheet">' + MF.L("বাতিল", "Cancel") + '</button><button type="submit" class="btn btn-green">' + ic("check", "ic-sm") + MF.L("ঠিকানা সংরক্ষণ করুন", "Save address") + '</button></div>' +
  '</form>';
}
function openAddressSheet(id) {
  var u = MF.me(); if (!u) { requireLogin("addresses"); return; }
  if (id) {
    var a = MF.addressById(id); if (!a) return;
    ADDR.editingId = id;
    ADDR.form = { label: a.label, name: a.name, phone: a.phone, areaId: a.areaId, line: a.line, def: !!a.def };
  } else {
    ADDR.editingId = null;
    ADDR.form = addrBlank();
    if (u.addresses.length && ADDR.form.label === MF.L("বাসা", "Home")) { /* keep */ }
  }
  ADDR.err = ""; ADDR.open = true;
  MF.openSheet({ title: id ? MF.L("ঠিকানা সম্পাদনা", "Edit address") : MF.L("নতুন ঠিকানা", "New address"), html: addrSheetHTML(), onClose: function () { ADDR.open = false; } });
  window.__meeraRender();
}
ACTS["address-add"] = function () {
  // may be called from checkout sheet — close it first so the address sheet replaces it cleanly
  if (MF.sheetOpen()) { MF.closeSheet(); }
  openAddressSheet(null);
};
ACTS["addr-edit"] = function (el) { openAddressSheet(el.getAttribute("data-id")); };
ACTS["addr-label"] = function (el) {
  ADDR.form.label = el.getAttribute("data-v");
  document.querySelectorAll("#layer .opt-btn[data-act='addr-label']").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-v") === ADDR.form.label); });
};
ACTS["addr-def-toggle"] = function (el) {
  ADDR.form.def = !ADDR.form.def;
  var sw = el.querySelector(".switch"); if (sw) sw.classList.toggle("on", ADDR.form.def);
};
ACTS["addr-area"] = function () {
  openAreaPicker(ADDR.form.areaId, MF.L("এলাকা বেছে নিন", "Choose area"), function (id) {
    ADDR.form.areaId = id; ADDR.err = "";
    MF.openSheet({ title: ADDR.editingId ? MF.L("ঠিকানা সম্পাদনা", "Edit address") : MF.L("নতুন ঠিকানা", "New address"), html: addrSheetHTML(), onClose: function () { ADDR.open = false; } });
  });
};
INPUTS["addr-f"] = function (el) {
  if (!ADDR.form) return;
  var f = el.getAttribute("data-field");
  var v = el.value;
  if (f === "phone") { v = v.replace(/[^\d+]/g, ""); if (v !== el.value) el.value = v; }
  ADDR.form[f] = v;
};
FORMS["address"] = function () {
  var f = ADDR.form; if (!f) return;
  var err = "";
  if (String(f.name).trim().length < 2) err = MF.L("প্রাপকের পূর্ণ নাম লিখুন।", "Enter the receiver's full name.");
  else if (!MF.validPhone(f.phone)) err = MF.L("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।", "Enter a valid 11-digit mobile number.");
  else if (!f.areaId) err = MF.L("এলাকা বেছে নিন।", "Choose an area.");
  else if (String(f.line).trim().length < 4) err = MF.L("বিস্তারিত ঠিকানা লিখুন।", "Enter the full address.");
  if (err) {
    ADDR.err = err;
    var body = document.querySelector("#layer .sheet-body");
    // re-render sheet body keeping entered values (they live in ADDR.form)
    if (body) {
      body.innerHTML = addrSheetHTML();
    }
    MF.toast(err, "err");
    return;
  }
  var payload = { label: f.label, name: f.name.trim(), phone: MF.normalizePhone(f.phone), areaId: f.areaId, line: f.line.trim(), def: !!f.def };
  if (ADDR.editingId) payload.id = ADDR.editingId;
  var r = MF.saveAddress(payload);
  if (r.err) { MF.toast(MF.L("ঠিকানা সংরক্ষণ করা যায়নি।", "Could not save the address."), "err"); return; }
  ADDR.open = false; ADDR.editingId = null; ADDR.form = null; ADDR.err = "";
  MF.closeSheet();
  MF.haptic(15);
  MF.toast(MF.L("ঠিকানা সংরক্ষণ হয়েছে", "Address saved"), "ok");
  window.__meeraRender();
};
ACTS["addr-default"] = function (el) {
  MF.setDefaultAddress(el.getAttribute("data-id"));
  MF.toast(MF.L("ডিফল্ট ঠিকানা পরিবর্তন হয়েছে", "Default address updated"), "ok");
  window.__meeraRender();
};
ACTS["addr-delete"] = function (el) {
  var id = el.getAttribute("data-id");
  MF.dialog({
    title: MF.L("ঠিকানা মুছে ফেলবেন?", "Delete this address?"),
    msg: MF.L("এই ঠিকানাটি আর চেকআউটে দেখা যাবে না।", "This address will no longer appear at checkout."),
    okText: MF.L("হ্যাঁ, মুছুন", "Yes, delete"), cancelText: MF.L("না", "No"), danger: true,
    onOk: function () {
      MF.deleteAddress(id);
      MF.toast(MF.L("ঠিকানা মুছে ফেলা হয়েছে", "Address deleted"), "ok");
      window.__meeraRender();
    }
  });
};
