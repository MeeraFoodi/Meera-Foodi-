/* Meera Foodi — services: ride, parcel, custom requests. */

/* --------------------------------- RIDE -------------------------------- */
var RIDEFORM = { from: "dhanmondi", to: null, vehicle: "bike", payment: "cash", prefilled: false };
function refreshRideDefaults() {
  if (RIDEFORM.prefilled) return;
  var da = MF.defaultAddress();
  if (da && MF.areaById(da.areaId)) RIDEFORM.from = da.areaId;
  if (!MF.areaById(RIDEFORM.from)) RIDEFORM.from = "dhanmondi";
  RIDEFORM.prefilled = true;
}
function payChipsHTML(act, current, fare, balance) {
  // cash always available; wallet if balance covers fare
  var canWallet = balance != null && fare != null && balance >= fare;
  return '<div class="opt-row">' +
    '<button class="opt-btn' + (current === "cash" ? " on" : "") + '" data-act="' + act + '" data-v="cash">' + ic("cash", "ic-sm") + MF.L("নগদ", "Cash") + '</button>' +
    '<button class="opt-btn' + (current === "wallet" ? " on" : "") + '" data-act="' + act + '" data-v="wallet"' + (canWallet ? "" : " disabled") + '>' + ic("wallet", "ic-sm") + "Meera Wallet" + (balance == null ? "" : " · " + MF.money(balance)) + '</button></div>';
}
function viewRide() {
  refreshRideDefaults();
  var u = MF.me();
  var from = RIDEFORM.from, to = RIDEFORM.to, veh = RIDEFORM.vehicle;
  var both = !!(from && to && from !== to);
  var fare = both ? MF.calcRide(veh, from, to) : null;
  if (RIDEFORM.payment === "wallet" && (!u || !fare || u.wallet.balance < fare.fare)) RIDEFORM.payment = "cash";
  var head = subbarHTML(MF.L("রাইড বুক করুন", "Book a ride"), { back: "home", right: '<a class="icon-btn" href="#/rides" aria-label="' + MF.L("রাইড হিস্ট্রি", "Ride history") + '">' + ic("clock", "ic-sm") + '</a>' });
  var picker = '<div class="card card-pad"><div class="route-pick">' +
    '<button class="route-row" data-act="ride-area" data-which="from"><span class="route-dot from"></span><span class="grow" style="text-align:left"><span class="route-kicker">' + MF.L("পিকআপ", "Pickup") + '</span><span class="route-val">' + MF.esc(MF.areaName(from)) + '</span></span><span class="route-change">' + MF.L("পরিবর্তন", "Change") + ' ' + ic("right", "ic-xs") + '</span></button>' +
    '<div class="route-line"></div>' +
    '<button class="route-row" data-act="ride-area" data-which="to"><span class="route-dot to"></span><span class="grow" style="text-align:left"><span class="route-kicker">' + MF.L("গন্তব্য", "Destination") + '</span>' + (to ? '<span class="route-val">' + MF.esc(MF.areaName(to)) + '</span>' : '<span class="route-val placeholder">' + MF.L("কোথায় যাবেন?", "Where to?") + '</span>') + '</span><span class="route-change">' + MF.L(to ? "পরিবর্তন" : "বাছুন", to ? "Change" : "Choose") + ' ' + ic("right", "ic-xs") + '</span></button>' +
    '</div>' + (to ? '<button class="btn btn-ghost btn-sm btn-block mt-1" data-act="ride-swap">' + ic("refresh", "ic-sm") + MF.L("পিকআপ ও গন্তব্য বদলান", "Swap pickup & destination") + '</button>' : "") + '</div>';

  var vehs = '<div class="sec" style="padding-top:16px"><div class="sec-head"><div class="sec-title" style="font-size:15px">' + MF.L("গাড়ির ধরন বেছে নিন", "Choose a vehicle") + '</div></div><div class="pad" style="display:flex;flex-direction:column;gap:9px">' +
    Object.keys(MF.D.VEHICLES).map(function (k) {
      var v = MF.D.VEHICLES[k], f = both ? MF.calcRide(k, from, to) : null;
      return '<button class="veh-card' + (veh === k ? " on" : "") + '" data-act="ride-vehicle" data-v="' + k + '">' +
        '<span class="veh-emoji">' + v.emoji + '</span>' +
        '<span class="grow" style="text-align:left"><span class="veh-name">' + MF.esc(MF.isEn() ? v.en : v.bn) + ' <span class="pill">' + ic("users", "ic-xs") + ' ' + MF.num(v.seats) + '</span></span>' +
        '<span class="veh-sub">' + MF.esc(MF.isEn() ? v.tagEn : v.tagBn) + (f ? ' · ' + MF.L("আনুমানিক " + MF.num(f.min) + " মিনিট", "approx. " + MF.num(f.min) + " min") : "") + '</span></span>' +
        '<span class="veh-fare">' + (f ? MF.money(f.fare) : '<span class="muted tiny">' + MF.L("গন্তব্য বাছুন", "Pick destination") + '</span>') + '</span></button>';
    }).join("") + '</div></div>';

  var sum = "";
  if (both) {
    var v = MF.D.VEHICLES[veh];
    sum = '<div class="card card-pad"><div class="h3" style="margin-bottom:10px;display:flex;align-items:center;gap:6px">' + ic("receipt", "ic-sm") + MF.L("ভাড়ার বিবরণ", "Fare breakdown") + '</div><dl class="kv">' +
      '<dt>' + MF.L("দূরত্ব", "Distance") + '</dt><dd>' + MF.num(fare.km) + ' ' + MF.L("কিমি", "km") + '</dd>' +
      '<dt>' + MF.L("আনুমানিক সময়", "Estimated time") + '</dt><dd>' + MF.num(fare.min) + ' ' + MF.L("মিনিট", "min") + '</dd>' +
      '<dt>' + MF.L("বেস ভাড়া", "Base fare") + '</dt><dd>' + MF.money(v.base) + '</dd>' +
      '<dt>' + MF.L("দূরত্বের ভাড়া (" + MF.num(fare.km) + " কিমি × " + MF.money(v.perKm) + ")", "Distance fare (" + MF.num(fare.km) + " km × " + MF.money(v.perKm) + ")") + '</dt><dd>' + MF.money(Math.round((fare.fare - v.base) / 5) * 5) + '</dd>' +
      '<dt style="font-weight:700;color:var(--ink)">' + MF.L("মোট ভাড়া", "Total fare") + '</dt><dd class="price price-lg price-red">' + MF.money(fare.fare) + '</dd></dl>' +
      '<div class="divider"></div><div class="small b" style="margin-bottom:8px">' + MF.L("পেমেন্ট পদ্ধতি", "Payment method") + '</div>' +
      payChipsHTML("ride-pay", RIDEFORM.payment, fare.fare, u ? u.wallet.balance : null) +
      (!u ? '<div class="hint mt-2">' + MF.L("ওয়ালেটে পেমেন্ট করতে লগইন করুন।", "Log in to pay with your wallet.") + '</div>' : (u.wallet.balance < fare.fare ? '<div class="hint mt-2">' + MF.L("ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই — নগদে পরিশোধ করুন বা ওয়ালেটে টাকা যোগ করুন।", "Not enough wallet balance — pay in cash or add money to your wallet.") + '</div>' : "")) +
      '</div>';
  }
  var cta = '<div class="sticky-cta"><div class="cta-total"><span>' + MF.L("মোট ভাড়া", "Total fare") + '</span><b>' + (fare ? MF.money(fare.fare) : "—") + '</b></div>' +
    '<button class="btn btn-primary btn-lg" data-act="ride-book"' + (both ? "" : " disabled") + '>' + ic("bike", "ic-sm") + MF.L("রাইড বুক করুন", "Book ride") + '</button></div>';
  var note = '<div class="alert alert-info" style="margin-top:2px"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + MF.L("ঢাকার ভেতরে রাইডের জন্য ভাড়া দূরত্ব ও গাড়ির ধরন অনুযায়ী আগেই দেখা যাচ্ছে — কোনো লুকানো চার্জ নেই।", "Fares inside Dhaka are shown upfront based on distance and vehicle type — no hidden charges.") + '</div></div>';

  var html = head + '<div class="pad" style="display:flex;flex-direction:column;gap:12px;padding-top:4px">' + picker + (!both ? '<div class="hint" style="text-align:center">' + MF.L("গন্তব্য বেছে নিলে ভাড়া ও সময় দেখা যাবে।", "Choose a destination to see fare and time.") + '</div>' : "") + '</div>' + vehs +
    (sum ? '<div class="pad" style="padding-top:14px;display:flex;flex-direction:column;gap:12px">' + sum + note + '</div>' : '<div class="pad" style="padding-top:14px">' + note + '</div>') + cta;
  return { html: html, sticky: true, live: function () { return "rideform:" + from + ":" + to + ":" + veh + ":" + RIDEFORM.payment + ":" + (u ? u.wallet.balance + ":" + u.addresses.length : ""); } };
}
ACTS["ride-area"] = function (el) {
  var which = el.getAttribute("data-which");
  var cur = which === "from" ? RIDEFORM.from : RIDEFORM.to;
  openAreaPicker(cur, which === "from" ? MF.L("পিকআপ কোথায়?", "Pickup location") : MF.L("গন্তব্য কোথায়?", "Where to?"), function (id) {
    if (which === "from") RIDEFORM.from = id; else RIDEFORM.to = id;
    RIDEFORM.payment = "cash";
    window.__meeraRender();
  });
};
ACTS["ride-swap"] = function () {
  var t = RIDEFORM.from; RIDEFORM.from = RIDEFORM.to; RIDEFORM.to = t; RIDEFORM.payment = "cash"; window.__meeraRender();
};
ACTS["ride-vehicle"] = function (el) { RIDEFORM.vehicle = el.getAttribute("data-v"); RIDEFORM.payment = "cash"; window.__meeraRender(); };
ACTS["ride-pay"] = function (el) { if (el.hasAttribute("disabled")) return; RIDEFORM.payment = el.getAttribute("data-v"); window.__meeraRender(); };
ACTS["ride-book"] = function () {
  if (!requireLogin("ride")) return;
  var r = MF.bookRide({ vehicle: RIDEFORM.vehicle, from: RIDEFORM.from, to: RIDEFORM.to, payment: RIDEFORM.payment });
  if (r.err) { MF.toast(r.err, "err"); return; }
  MF.haptic(20);
  MF.navigate("ride/" + r.id);
  MF.toast(MF.L("রাইডের অনুরোধ পাঠানো হয়েছে — রাইডার খোঁজা হচ্ছে", "Ride requested — finding a rider"), "ok");
};
function driverCardHTML(d, label) {
  return '<div class="driver-card"><div class="driver-avatar">' + ic("user", "ic-lg") + '</div><div class="grow"><div class="tiny muted">' + MF.esc(label) + '</div><div class="h3">' + MF.esc(MF.isEn() ? d.en : d.bn) + '</div>' +
    '<div class="tiny muted">' + MF.esc((MF.isEn() ? d.modelEn : d.modelBn) + " · " + d.plate) + '</div>' +
    '<div class="tiny" style="margin-top:2px"><span class="rate-inline">' + icf("star", "ic-xs") + ' ' + MF.num(d.rating) + '</span> · ' + MF.L(MF.num(d.trips) + "টি ট্রিপ", MF.num(d.trips) + " trips") + '</div></div></div>';
}
function viewRideTrack(params) {
  var r = MF.rideById(params[0]);
  var backBtn = '<button class="icon-btn" data-act="back" data-to="home" aria-label="' + MF.L("পেছনে", "Back") + '">' + ic("back") + '</button>';
  var head = '<header class="subbar">' + backBtn + '<div class="subbar-title">' + MF.L("রাইড", "Ride") + ' · #' + MF.esc(params[0]) + '</div><button class="icon-btn" data-act="share-ride" data-id="' + MF.esc(params[0]) + '" aria-label="' + MF.L("শেয়ার", "Share") + '">' + ic("share", "ic-sm") + '</button></header>';
  if (!r) return { html: head + emptyHTML("🏍️", MF.L("রাইড পাওয়া যায়নি", "Ride not found"), MF.L("এই রাইডটি খুঁজে পাওয়া যায়নি।", "We could not find this ride."), { label: MF.L("নতুন রাইড", "Book a ride"), to: "ride" }), plain: true };
  var v = MF.D.VEHICLES[r.vehicle];
  var pr = MF.rideProgress(r), el = MF.elapsedOf(r);
  var active = !pr.cancelled && !pr.done;
  var key = pr.cancelled ? "cancelled" : pr.key;
  var statusLabel = MF.stepLabel(key, "ride");
  var etaTxt = pr.cancelled ? "" : pr.done ? MF.L("সম্পন্ন", "Complete") : MF.fmtDuration(pr.remaining) + " " + MF.L("বাকি", "left");

  var hero;
  if (pr.cancelled) {
    hero = '<div class="card card-pad center" style="background:var(--red-soft);border-color:transparent"><div style="font-size:38px">🏍️</div><div class="h2 mt-1">' + MF.L("রাইড বাতিল হয়েছে", "Ride cancelled") + '</div><p class="small muted mt-1">' + (r.payment === "wallet" ? MF.L(MF.money(r.fare) + " ওয়ালেটে ফেরত দেওয়া হয়েছে।", MF.money(r.fare) + " has been refunded to your wallet.") : MF.L("এই রাইডের জন্য কোনো ভাড়া কাটা হয়নি।", "No fare was charged for this ride.")) + '</p></div>';
  } else if (pr.done) {
    hero = '<div class="card card-pad center" style="background:var(--green-soft);border-color:transparent"><div class="success-badge" style="width:70px;height:70px;border-radius:24px">' + ic("check", "ic-lg") + '</div><div class="h2">' + MF.L("যাত্রা সম্পন্ন!", "Trip completed!") + '</div><p class="small muted mt-1">' + MF.L(MF.areaName(r.from) + " থেকে " + MF.areaName(r.to) + " নিরাপদে পৌঁছে গেছেন।", "You have arrived safely from " + MF.areaName(r.from) + " to " + MF.areaName(r.to) + ".") + '</p></div>';
  } else {
    hero = '<div class="card card-pad" style="background:linear-gradient(135deg,var(--green-2),var(--green));color:#fff;border-color:transparent;box-shadow:0 16px 34px rgba(8,61,46,.26)">' +
      '<div class="row-between"><span class="pill" style="background:rgba(255,255,255,.16);color:#fff">' + v.emoji + ' ' + MF.esc(MF.isEn() ? v.en : v.bn) + '</span><span class="pill" style="background:rgba(255,255,255,.16);color:#fff">' + ic("clock", "ic-xs") + ' ' + MF.esc(etaTxt) + '</span></div>' +
      '<div class="h1" style="color:#fff;margin-top:12px;font-size:21px">' + MF.esc(statusLabel) + '</div>' +
      '<div class="small" style="color:rgba(255,255,255,.82);margin-top:4px">' + MF.esc(MF.areaName(r.from)) + ' → ' + MF.esc(MF.areaName(r.to)) + ' · ' + MF.num(r.km) + ' ' + MF.L("কিমি", "km") + '</div>' +
      '<div class="mini-progress" style="background:rgba(255,255,255,.2);margin-top:12px"><i style="width:' + pr.pct + '%"></i></div></div>';
  }

  var body = "";
  if (active) {
    if (pr.idx === 0) {
      body += '<div class="card card-pad center"><div class="radar"><i></i><i></i><i></i><div class="core">' + v.emoji + '</div></div>' +
        '<div class="h3">' + MF.L("আপনার কাছের রাইডার খোঁজা হচ্ছে…", "Looking for a nearby rider…") + '</div>' +
        '<p class="small muted mt-1">' + MF.L("কাছের উপলব্ধ রাইডারদের কাছে আপনার অনুরোধ পাঠানো হয়েছে। কয়েক সেকেন্ডের মধ্যেই রাইডার গ্রহণ করবেন।", "Your request has been sent to nearby available riders. A rider will accept within a few seconds.") + '</p></div>';
    } else {
      var rf = rideFraction(r, pr);
      body += trackMapHTML({
        kind: "ride", track: MF.trackCodeOf(r), from: r.from, to: r.to, fromLabel: MF.areaName(r.from), toLabel: MF.areaName(r.to),
        t: rf === null ? -9 : rf, eta: MF.fmtDuration(pr.remaining), status: statusLabel, active: true, done: false, emoji: v.emoji, tripKm: r.km
      });
      body += trackCodeCardHTML(MF.trackCodeOf(r), true);
      if (r.driver) body += driverCardHTML(r.driver, MF.L("আপনার রাইডার", "Your rider"));
    }
    if (pr.idx >= 2) {
      body += '<div class="otp-box"><div><div class="small b">' + MF.L("ট্রিপ শুরুর PIN", "Trip start PIN") + '</div><div class="tiny muted">' + (pr.idx === 3 ? MF.L("রাইডার পৌঁছেছেন — যাত্রা শুরুর আগে এই PIN বলুন", "Rider has arrived — share this PIN before starting") : MF.L("যাত্রা শুরুর আগে রাইডারকে এই PIN বলবেন", "Share this PIN with the rider before the trip starts")) + '</div></div><div class="code">' + MF.locDigits(r.otp) + '</div></div>';
    }
    body += '<div class="card card-pad"><div class="h3" style="margin-bottom:12px">' + MF.L("রাইডের ধাপ", "Ride progress") + '</div>' + timelineHTML(MF.D.RIDE_STEPS, r.createdAt, el, "ride", false) + '</div>';
    body += '<div class="row" style="gap:10px">' +
      '<button class="btn btn-outline" style="flex:1" data-act="share-ride" data-id="' + r.id + '">' + ic("share", "ic-sm") + MF.L("ট্রিপ শেয়ার", "Share trip") + '</button>' +
      '<button class="btn btn-danger" style="flex:1" data-act="sos">' + ic("alert", "ic-sm") + 'SOS</button></div>';
    if (pr.idx <= 3) body += '<button class="btn btn-ghost btn-block" data-act="cancel-ride" data-id="' + r.id + '">' + MF.L("রাইড বাতিল করুন", "Cancel ride") + '</button>';
  }
  if (pr.cancelled || pr.done) {
    if (!pr.cancelled) {
      body += trackMapHTML({
        kind: "ride", track: MF.trackCodeOf(r), from: r.from, to: r.to, fromLabel: MF.areaName(r.from), toLabel: MF.areaName(r.to),
        t: 1, eta: "", status: MF.L("সম্পন্ন", "Complete"), active: false, done: true, emoji: v.emoji, tripKm: r.km
      });
      body += trackCodeCardHTML(MF.trackCodeOf(r), false);
      if (r.driver) body += driverCardHTML(r.driver, MF.L("আপনার রাইডার", "Your rider"));
    }
    var breakdown = '<div class="card card-pad"><div class="h3" style="margin-bottom:10px">' + MF.L("রাইডের রসিদ", "Ride receipt") + '</div><dl class="kv">' +
      '<dt>' + MF.L("রাইড আইডি", "Ride ID") + '</dt><dd class="num">#' + MF.esc(r.id) + '</dd>' +
      '<dt>' + MF.L("গাড়ি", "Vehicle") + '</dt><dd>' + MF.esc((MF.isEn() ? v.en : v.bn) + " · " + (MF.isEn() ? r.driver.modelEn : r.driver.modelBn)) + '</dd>' +
      '<dt>' + MF.L("পিকআপ", "Pickup") + '</dt><dd>' + MF.esc(MF.areaName(r.from)) + '</dd>' +
      '<dt>' + MF.L("গন্তব্য", "Destination") + '</dt><dd>' + MF.esc(MF.areaName(r.to)) + '</dd>' +
      '<dt>' + MF.L("দূরত্ব", "Distance") + '</dt><dd>' + MF.num(r.km) + ' ' + MF.L("কিমি", "km") + '</dd>' +
      '<dt>' + MF.L("সময়", "Time") + '</dt><dd>' + MF.esc(MF.fmtWhen(r.createdAt)) + '</dd>' +
      '<dt>' + MF.L("পেমেন্ট", "Payment") + '</dt><dd>' + MF.esc(paymentLabel(r.payment)) + '</dd>' +
      '<dt style="font-weight:700;color:var(--ink)">' + MF.L("মোট ভাড়া", "Total fare") + '</dt><dd class="price price-lg price-red">' + MF.money(r.fare) + '</dd></dl>' +
      (pr.cancelled ? '<div class="alert alert-warn mt-2"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + (r.payment === "wallet" ? MF.L("রাইড বাতিলের কারণে ভাড়া ওয়ালেটে ফেরত দেওয়া হয়েছে।", "The fare was refunded to your wallet because the ride was cancelled.") : MF.L("রাইড বাতিল হয়েছে — কোনো ভাড়া প্রযোজ্য নয়।", "Ride cancelled — no fare applies.")) + '</div></div>' : "") + '</div>';
    body += breakdown;
    if (!pr.cancelled) {
      if (r.rating) body += '<div class="card card-pad center"><div class="h3">' + MF.L("আপনার রেটিং", "Your rating") + '</div><div class="rating-stars mt-2" style="justify-content:center">' + [1, 2, 3, 4, 5].map(function (n) { return '<span style="color:' + (n <= r.rating ? "#F4A300" : "var(--line-2)") + '">' + icf("star", "ic-lg") + '</span>'; }).join("") + '</div></div>';
      else body += ratingPickerHTML(r.id, "ride", r.rating, "");
    }
    body += '<button class="btn btn-green btn-block" data-act="ride-again" data-id="' + r.id + '">' + ic("refresh", "ic-sm") + MF.L("একই রুটে আবার রাইড নিন", "Book this route again") + '</button>';
  }
  var html = head + '<div class="pad" style="display:flex;flex-direction:column;gap:12px;padding-top:4px">' + hero + body + '</div>';
  return {
    html: html, plain: true,
    onMount: function () { RATE.tmp = 0; RATE.text = ""; },
    live: function () { var p = MF.rideProgress(r); return "ride:" + r.id + ":" + (p.cancelled ? "c" : p.key) + ":" + (p.cancelled || p.done ? "x" : Math.floor(MF.elapsedOf(r))) + ":" + (r.rating || 0); }
  };
}
ACTS["share-ride"] = function (el) {
  var r = MF.rideById(el.getAttribute("data-id")); if (!r) return;
  var v = MF.D.VEHICLES[r.vehicle];
  var txt = MF.L("Meera Foodi রাইড #" + r.id + "\n" + MF.areaName(r.from) + " → " + MF.areaName(r.to) + "\n" + (MF.isEn() ? v.en : v.bn) + " · " + MF.num(r.km) + " কিমি · ভাড়া " + MF.money(r.fare) + "\nস্ট্যাটাস: " + MF.stepLabel(MF.rideProgress(r).key, "ride") + (r.driver ? "\nরাইডার: " + r.driver.bn + " · " + r.driver.plate : ""),
    "Meera Foodi ride #" + r.id + "\n" + MF.areaName(r.from) + " → " + MF.areaName(r.to) + "\n" + v.en + " · " + r.km + " km · Fare " + MF.money(r.fare) + "\nStatus: " + MF.stepLabel(MF.rideProgress(r).key, "ride") + (r.driver ? "\nRider: " + r.driver.en + " · " + r.driver.plate : ""));
  shareText(txt);
};
ACTS["sos"] = function () {
  MF.dialog({
    emoji: "🆘", title: MF.L("জরুরি সহায়তা", "Emergency help"),
    msg: MF.L("জরুরি অবস্থায় জাতীয় হেল্পলাইন ৯৯৯ এ কল করুন। পরিবারের কাউকে আপনার ট্রিপের তথ্য শেয়ার করতে পারেন।", "In an emergency call the national helpline 999. You can also share your trip details with a family member."),
    okText: MF.L("৯৯৯ এ কল করুন", "Call 999"), cancelText: MF.L("বন্ধ করুন", "Close"),
    onOk: function () { openExternal("tel:999"); }
  });
};
ACTS["open-external"] = function (el) { openExternal(el.getAttribute("data-url")); };
function openExternal(url) {
  if (!/^(https?:|tel:|mailto:|sms:)/i.test(String(url || ""))) return;
  try { if (window.MeeraNative && window.MeeraNative.openExternal) { window.MeeraNative.openExternal(url); return; } } catch (e) {}
  window.open(url, "_blank");
}
ACTS["cancel-ride"] = function (el) {
  var id = el.getAttribute("data-id");
  MF.dialog({
    title: MF.L("রাইড বাতিল করবেন?", "Cancel this ride?"),
    msg: MF.L("যাত্রা শুরুর আগে বাতিল করলে কোনো চার্জ নেই। ওয়ালেটে পেমেন্ট করা থাকলে ভাড়া ফেরত যাবে।", "There is no charge for cancelling before the trip starts. Wallet payments are fully refunded."),
    okText: MF.L("হ্যাঁ, বাতিল করুন", "Yes, cancel"), cancelText: MF.L("না", "No"), danger: true,
    onOk: function () {
      var r = MF.cancelRide(id);
      if (r.err) { MF.toast(r.err, "err"); return; }
      MF.toast(MF.L("রাইড বাতিল হয়েছে", "Ride cancelled"), "ok");
      window.__meeraRender();
    }
  });
};
ACTS["ride-again"] = function (el) {
  var r = MF.rideById(el.getAttribute("data-id")); if (!r) return;
  RIDEFORM.from = r.from; RIDEFORM.to = r.to; RIDEFORM.vehicle = r.vehicle; RIDEFORM.payment = "cash"; RIDEFORM.prefilled = true;
  MF.navigate("ride");
};
function viewRides() {
  var u = MF.me();
  var head = subbarHTML(MF.L("রাইড হিস্ট্রি", "Ride history"), { back: "ride" });
  if (!u) return { html: head + emptyHTML("🔐", MF.L("লগইন করুন", "Log in"), MF.L("আপনার রাইডের ইতিহাস দেখতে লগইন করুন।", "Log in to see your ride history."), { label: MF.L("লগইন", "Log in"), to: "login?next=rides", icon: "user" }), plain: true };
  if (!u.rides.length) return { html: head + emptyHTML("🏍️", MF.L("কোনো রাইড নেই", "No rides yet"), MF.L("ঢাকার ভেতরে বাইক, সিএনজি বা কার — যেকোনো রাইডে যান সহজে।", "Get around Dhaka by bike, CNG or car in just a few taps."), { label: MF.L("রাইড বুক করুন", "Book a ride"), to: "ride", icon: "bike" }), plain: true };
  var body = '<div class="vlist pad" style="padding-top:6px">' + u.rides.map(function (r) {
    var v = MF.D.VEHICLES[r.vehicle], pr = MF.rideProgress(r);
    var pillCls = pr.cancelled ? "pill-danger" : pr.done ? "pill-green" : "pill-amber";
    return '<div class="order-card" role="button" tabindex="0" data-act="go" data-to="ride/' + r.id + '"><div class="order-top">' +
      artHTML("art-sm", "#0E5A44", "#083D2E", v.emoji) +
      '<div class="grow" style="min-width:0"><div class="row-between"><span class="order-id">#' + MF.esc(r.id) + '</span><span class="pill ' + pillCls + '">' + MF.esc(MF.stepLabel(pr.cancelled ? "cancelled" : pr.key, "ride")) + '</span></div>' +
      '<div class="order-store" style="margin-top:4px">' + MF.esc(MF.areaName(r.from)) + ' → ' + MF.esc(MF.areaName(r.to)) + '</div>' +
      '<div class="order-items">' + MF.esc((MF.isEn() ? v.en : v.bn) + " · " + MF.num(r.km) + " " + MF.L("কিমি", "km") + " · " + paymentLabel(r.payment)) + '</div></div></div>' +
      '<div class="order-foot"><span class="small muted">' + MF.esc(MF.fmtWhen(r.createdAt)) + '</span><span class="price">' + MF.money(r.fare) + '</span></div></div>';
  }).join("") + '</div>';
  return { html: head + body, plain: true, live: function () { return "rides:" + u.rides.map(function (r) { var p = MF.rideProgress(r); return p.cancelled ? "c" : p.key; }).join(","); } };
}

/* -------------------------------- PARCEL ------------------------------- */
var PF = { type: "document", from: { name: "", phone: "", areaId: null, line: "" }, to: { name: "", phone: "", areaId: null, line: "" }, payment: "cash", note: "", prefilled: false };
function pfPrefill() {
  if (PF.prefilled) return;
  var u = MF.me();
  if (u) { if (!PF.from.name) { PF.from.name = u.name; PF.from.phone = u.phone; } }
  var da = MF.defaultAddress(); if (da) { PF.from.areaId = da.areaId; PF.from.line = da.line; }
  PF.prefilled = true;
}
function viewParcel() {
  pfPrefill();
  var u = MF.me();
  var fOk = PF.from.areaId, tOk = PF.to.areaId;
  var fare = fOk && tOk ? MF.calcParcel(PF.type, PF.from.areaId, PF.to.areaId) : null;
  if (PF.payment === "wallet" && (!u || !fare || u.wallet.balance < fare.fare)) PF.payment = "cash";
  var head = subbarHTML(MF.L("পার্সেল পাঠান", "Send a parcel"), { back: "home", right: '<a class="icon-btn" href="#/parcels" aria-label="' + MF.L("পার্সেল হিস্ট্রি", "Parcel history") + '">' + ic("clock", "ic-sm") + '</a>' });
  function party(which, title, emoji) {
    var p = PF[which];
    return '<div class="card card-pad"><div class="row" style="margin-bottom:10px"><span class="party-ic">' + emoji + '</span><div class="h3">' + MF.esc(title) + '</div></div>' +
      '<div class="form"><div class="form-row">' +
        '<div class="field"><label>' + MF.L("নাম", "Name") + '</label><input class="input" data-input="pf" data-scope="' + which + '" data-field="name" value="' + MF.esc(p.name) + '" placeholder="' + MF.L("পূর্ণ নাম", "Full name") + '" autocomplete="off"></div>' +
        '<div class="field"><label>' + MF.L("মোবাইল", "Mobile") + '</label><input class="input num" data-input="pf" data-scope="' + which + '" data-field="phone" value="' + MF.esc(p.phone) + '" placeholder="01XXXXXXXXX" inputmode="numeric" maxlength="14" autocomplete="off"></div></div>' +
        '<div class="field"><label>' + MF.L(which === "from" ? "পিকআপ এলাকা" : "ডেলিভারি এলাকা", which === "from" ? "Pickup area" : "Delivery area") + '</label>' +
          '<button class="select-btn' + (p.areaId ? "" : " placeholder") + '" data-act="pf-area" data-which="' + which + '">' + ic("pin", "ic-sm") + '<span class="grow">' + MF.esc(p.areaId ? MF.areaName(p.areaId) + ", " + MF.L("ঢাকা", "Dhaka") : MF.L("এলাকা বেছে নিন", "Choose area")) + '</span>' + ic("down", "ic-sm") + '</button></div>' +
        '<div class="field"><label>' + MF.L("বিস্তারিত ঠিকানা", "Full address") + '</label><input class="input" data-input="pf" data-scope="' + which + '" data-field="line" value="' + MF.esc(p.line) + '" placeholder="' + MF.L("বাসা/হোল্ডিং, রোড, ফ্ল্যাট…", "House/holding, road, flat…") + '" autocomplete="off"></div>' +
      '</div></div>';
  }
  var types = '<div class="sec" style="padding-top:14px"><div class="sec-head"><div class="sec-title" style="font-size:15px">' + MF.L("পার্সেলে কী আছে?", "What is inside?") + '</div></div><div class="pad"><div class="type-grid">' +
    MF.D.PARCEL_TYPES.map(function (t) {
      return '<button class="type-card' + (PF.type === t.id ? " on" : "") + '" data-act="pf-type" data-v="' + t.id + '"><span class="type-emoji">' + t.emoji + '</span><span class="type-name">' + MF.esc(MF.isEn() ? t.en : t.bn) + '</span><span class="type-sub">' + MF.esc(MF.L("বেস " + MF.money(t.base) + " থেকে", "From " + MF.money(t.base))) + '</span></button>';
    }).join("") + '</div><div class="hint mt-2">' + MF.esc(MF.L(MF.isEn() ? fare ? fare.type.descEn : "" : fare ? fare.type.descBn : "", "")) + '</div></div></div>';
  var sum = "";
  if (fare) {
    sum = '<div class="card card-pad"><div class="h3" style="margin-bottom:10px;display:flex;align-items:center;gap:6px">' + ic("receipt", "ic-sm") + MF.L("পার্সেলের ভাড়া", "Parcel fare") + '</div><dl class="kv">' +
      '<dt>' + MF.L("দূরত্ব", "Distance") + '</dt><dd>' + MF.num(fare.km) + ' ' + MF.L("কিমি", "km") + '</dd>' +
      '<dt>' + MF.L("আনুমানিক সময়", "Estimated time") + '</dt><dd>' + MF.num(fare.min) + ' ' + MF.L("মিনিট", "min") + '</dd>' +
      '<dt>' + MF.L("বেস ভাড়া (" + (MF.isEn() ? fare.type.en : fare.type.bn) + ")", "Base fare (" + (MF.isEn() ? fare.type.en : fare.type.bn) + ")") + '</dt><dd>' + MF.money(fare.type.base) + '</dd>' +
      '<dt>' + MF.L("দূরত্বের ভাড়া", "Distance charge") + '</dt><dd>' + MF.money(fare.fare - fare.type.base) + '</dd>' +
      '<dt style="font-weight:700;color:var(--ink)">' + MF.L("মোট ভাড়া", "Total fare") + '</dt><dd class="price price-lg price-red">' + MF.money(fare.fare) + '</dd></dl>' +
      '<div class="divider"></div><div class="small b" style="margin-bottom:8px">' + MF.L("পেমেন্ট পদ্ধতি", "Payment method") + '</div>' + payChipsHTML("pf-pay", PF.payment, fare.fare, u ? u.wallet.balance : null) + '</div>';
  }
  var note = '<div class="card card-pad"><div class="h3" style="margin-bottom:10px">' + MF.L("অতিরিক্ত নির্দেশনা (ঐচ্ছিক)", "Extra instructions (optional)") + '</div><textarea class="textarea" data-input="pf-note" maxlength="160" placeholder="' + MF.L("যেমন: কাচের জিনিস, সাবধানে রাখবেন…", "e.g. Fragile, handle with care…") + '">' + MF.esc(PF.note) + '</textarea></div>';
  var cta = '<div class="sticky-cta"><div class="cta-total"><span>' + MF.L("মোট ভাড়া", "Total fare") + '</span><b>' + (fare ? MF.money(fare.fare) : "—") + '</b></div>' +
    '<button class="btn btn-primary btn-lg" data-act="pf-submit">' + ic("box", "ic-sm") + MF.L("পার্সেল বুক করুন", "Book parcel") + '</button></div>';
  var html = head + '<div class="pad" style="display:flex;flex-direction:column;gap:12px;padding-top:4px">' + party("from", MF.L("প্রেরকের তথ্য", "Sender details") + " · " + MF.L("পিকআপ", "Pickup"), "📤") +
    '<div style="display:grid;place-items:center;margin:-4px 0"><span class="swap-badge">' + ic("down", "ic-sm") + '</span></div>' +
    party("to", MF.L("প্রাপকের তথ্য", "Receiver details") + " · " + MF.L("ডেলিভারি", "Delivery"), "📥") + '</div>' + types +
    '<div class="pad" style="padding-top:14px;display:flex;flex-direction:column;gap:12px">' + (sum || '<div class="alert alert-info"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + MF.L("প্রেরক ও প্রাপকের এলাকা বেছে নিলে পার্সেলের ভাড়া ও আনুমানিক সময় দেখা যাবে।", "Choose pickup and delivery areas to see the parcel fare and estimated time.") + '</div></div>') + note + '</div>' + cta;
  return { html: html, sticky: true, live: function () { return "pf:" + PF.type + ":" + PF.payment + ":" + PF.from.areaId + ":" + PF.to.areaId + ":" + (u ? u.wallet.balance : ""); } };
}
INPUTS["pf"] = function (el) { var sc = el.getAttribute("data-scope"), fl = el.getAttribute("data-field"); if (PF[sc] && fl) PF[sc][fl] = el.value; };
INPUTS["pf-note"] = function (el) { PF.note = el.value; };
ACTS["pf-area"] = function (el) {
  var which = el.getAttribute("data-which");
  openAreaPicker(PF[which].areaId, which === "from" ? MF.L("পিকআপ এলাকা", "Pickup area") : MF.L("ডেলিভারি এলাকা", "Delivery area"), function (id) {
    PF[which].areaId = id; PF.payment = "cash"; window.__meeraRender();
  });
};
ACTS["pf-type"] = function (el) { PF.type = el.getAttribute("data-v"); PF.payment = "cash"; window.__meeraRender(); };
ACTS["pf-pay"] = function (el) { if (el.hasAttribute("disabled")) return; PF.payment = el.getAttribute("data-v"); window.__meeraRender(); };
ACTS["pf-submit"] = function () {
  if (!requireLogin("parcel")) return;
  var r = MF.bookParcel({ type: PF.type, from: PF.from, to: PF.to, note: PF.note, payment: PF.payment });
  if (r.err) { MF.toast(r.err, "err"); return; }
  var keepName = PF.from.name, keepPhone = PF.from.phone, keepArea = PF.from.areaId, keepLine = PF.from.line;
  PF = { type: "document", from: { name: keepName, phone: keepPhone, areaId: keepArea, line: keepLine }, to: { name: "", phone: "", areaId: null, line: "" }, payment: "cash", note: "", prefilled: true };
  MF.haptic(20);
  MF.navigate("parcel/" + r.id);
  MF.toast(MF.L("পার্সেলের অনুরোধ পাঠানো হয়েছে", "Parcel request placed"), "ok");
};
function viewParcelTrack(params) {
  var p = MF.parcelById(params[0]);
  var backBtn = '<button class="icon-btn" data-act="back" data-to="home" aria-label="' + MF.L("পেছনে", "Back") + '">' + ic("back") + '</button>';
  var head = '<header class="subbar">' + backBtn + '<div class="subbar-title">' + MF.L("পার্সেল ট্র্যাকিং", "Parcel tracking") + ' · #' + MF.esc(params[0]) + '</div><button class="icon-btn" data-act="share-parcel" data-id="' + MF.esc(params[0]) + '" aria-label="' + MF.L("শেয়ার", "Share") + '">' + ic("share", "ic-sm") + '</button></header>';
  if (!p) return { html: head + emptyHTML("📦", MF.L("পার্সেল পাওয়া যায়নি", "Parcel not found"), MF.L("এই পার্সেলটি খুঁজে পাওয়া যায়নি।", "We could not find this parcel."), { label: MF.L("নতুন পার্সেল", "Send a parcel"), to: "parcel" }), plain: true };
  var tp = MF.D.PARCEL_TYPES.filter(function (x) { return x.id === p.type; })[0] || { emoji: "📦", bn: "পার্সেল", en: "Parcel" };
  var pr = MF.parcelProgress(p), el = MF.elapsedOf(p);
  var active = !pr.cancelled && !pr.done;
  var key = pr.cancelled ? "cancelled" : pr.key;
  var etaTxt = pr.cancelled ? "" : pr.done ? MF.L("পৌঁছে গেছে", "Delivered") : MF.fmtDuration(pr.remaining) + " " + MF.L("বাকি", "left");
  var hero;
  if (pr.cancelled) {
    hero = '<div class="card card-pad center" style="background:var(--red-soft);border-color:transparent"><div style="font-size:38px">' + tp.emoji + '</div><div class="h2 mt-1">' + MF.L("পার্সেল বাতিল হয়েছে", "Parcel cancelled") + '</div><p class="small muted mt-1">' + (p.payment === "wallet" ? MF.L(MF.money(p.fare) + " ওয়ালেটে ফেরত দেওয়া হয়েছে।", MF.money(p.fare) + " has been refunded to your wallet.") : MF.L("এই পার্সেলের জন্য কোনো ভাড়া কাটা হয়নি।", "No fare was charged for this parcel.")) + '</p></div>';
  } else if (pr.done) {
    hero = '<div class="card card-pad center" style="background:var(--green-soft);border-color:transparent"><div class="success-badge" style="width:70px;height:70px;border-radius:24px">' + ic("check", "ic-lg") + '</div><div class="h2">' + MF.L("পার্সেল পৌঁছে গেছে!", "Parcel delivered!") + '</div><p class="small muted mt-1">' + MF.L(p.to.name + " এর কাছে পার্সেলটি নিরাপদে পৌঁছে দেওয়া হয়েছে।", "The parcel has been safely delivered to " + p.to.name + ".") + '</p></div>';
  } else {
    hero = '<div class="card card-pad" style="background:linear-gradient(135deg,var(--green-2),var(--green));color:#fff;border-color:transparent;box-shadow:0 16px 34px rgba(8,61,46,.26)">' +
      '<div class="row-between"><span class="pill" style="background:rgba(255,255,255,.16);color:#fff">' + tp.emoji + ' ' + MF.esc(MF.isEn() ? tp.en : tp.bn) + '</span><span class="pill" style="background:rgba(255,255,255,.16);color:#fff">' + ic("clock", "ic-xs") + ' ' + MF.esc(etaTxt) + '</span></div>' +
      '<div class="h1" style="color:#fff;margin-top:12px;font-size:21px">' + MF.esc(MF.stepLabel(key, "parcel")) + '</div>' +
      '<div class="small" style="color:rgba(255,255,255,.82);margin-top:4px">' + MF.esc(MF.areaName(p.from.areaId)) + ' → ' + MF.esc(MF.areaName(p.to.areaId)) + ' · ' + MF.num(p.km) + ' ' + MF.L("কিমি", "km") + '</div>' +
      '<div class="mini-progress" style="background:rgba(255,255,255,.2);margin-top:12px"><i style="width:' + pr.pct + '%"></i></div></div>';
  }
  var body = "";
  if (!pr.cancelled) {
    var pf = parcelFraction(p, pr);
    body += trackMapHTML({
      kind: "parcel", track: MF.trackCodeOf(p), from: p.from.areaId, to: p.to.areaId, fromLabel: MF.areaName(p.from.areaId), toLabel: MF.areaName(p.to.areaId),
      t: pf === null ? -9 : pf, eta: active ? MF.fmtDuration(pr.remaining) : "", status: MF.stepLabel(key, "parcel"),
      active: active, done: pr.done, emoji: "🛵", tripKm: p.km
    });
    body += trackCodeCardHTML(MF.trackCodeOf(p), active);
  }
  if (p.rider && pr.idx >= 2 && !pr.cancelled) body += driverCardHTML(p.rider, MF.L("আপনার ডেলিভারি রাইডার", "Your delivery rider"));
  if (active && pr.idx >= 1) body += '<div class="otp-box"><div><div class="small b">' + MF.L("ডেলিভারি ওটিপি", "Delivery OTP") + '</div><div class="tiny muted">' + MF.L("পার্সেল হস্তান্তরের সময় প্রাপককে এই কোডটি বলুন", "Share this code with the receiver at handover") + '</div></div><div class="code">' + MF.locDigits(p.otp) + '</div></div>';
  body += '<div class="card card-pad"><div class="h3" style="margin-bottom:12px">' + MF.L("পার্সেলের ধাপ", "Parcel progress") + '</div>' + timelineHTML(MF.D.PARCEL_STEPS, p.createdAt, el, "parcel", pr.cancelled) + '</div>';
  function routeCard(label, cls, name, phone, areaId, line) {
    return '<div class="parcel-party"><span class="route-dot ' + cls + '"></span><div class="grow"><div class="tiny muted b">' + MF.esc(label) + '</div><div class="txn-title">' + MF.esc(name) + ' · <span class="num">' + MF.esc(phone) + '</span></div><div class="small muted" style="margin-top:2px">' + MF.esc(line) + ', ' + MF.esc(MF.areaName(areaId)) + ', ' + MF.L("ঢাকা", "Dhaka") + '</div></div></div>';
  }
  body += '<div class="card card-pad"><div class="h3" style="margin-bottom:10px">' + MF.L("পার্সেলের তথ্য", "Parcel details") + '</div>' +
    routeCard(MF.L("প্রেরক · পিকআপ", "Sender · Pickup"), "from", p.from.name, p.from.phone, p.from.areaId, p.from.line) + '<div class="divider"></div>' +
    routeCard(MF.L("প্রাপক · ডেলিভারি", "Receiver · Delivery"), "to", p.to.name, p.to.phone, p.to.areaId, p.to.line) +
    (p.note ? '<div class="divider"></div><div class="small"><b>' + MF.L("নির্দেশনা: ", "Note: ") + '</b>' + MF.esc(p.note) + '</div>' : "") + '</div>';
  body += '<div class="card card-pad"><div class="h3" style="margin-bottom:10px">' + MF.L("ভাড়ার রসিদ", "Fare receipt") + '</div><dl class="kv">' +
    '<dt>' + MF.L("পার্সেল আইডি", "Parcel ID") + '</dt><dd class="num">#' + MF.esc(p.id) + '</dd>' +
    '<dt>' + MF.L("ধরন", "Type") + '</dt><dd>' + MF.esc(MF.isEn() ? tp.en : tp.bn) + '</dd>' +
    '<dt>' + MF.L("দূরত্ব", "Distance") + '</dt><dd>' + MF.num(p.km) + ' ' + MF.L("কিমি", "km") + '</dd>' +
    '<dt>' + MF.L("অনুরোধের সময়", "Requested at") + '</dt><dd>' + MF.esc(MF.fmtWhen(p.createdAt)) + '</dd>' +
    '<dt>' + MF.L("পেমেন্ট", "Payment") + '</dt><dd>' + MF.esc(paymentLabel(p.payment)) + '</dd>' +
    '<dt style="font-weight:700;color:var(--ink)">' + MF.L("মোট ভাড়া", "Total fare") + '</dt><dd class="price price-lg price-red">' + MF.money(p.fare) + '</dd></dl></div>';
  if (pr.done) {
    if (p.rating) body += '<div class="card card-pad center"><div class="h3">' + MF.L("আপনার রেটিং", "Your rating") + '</div><div class="rating-stars mt-2" style="justify-content:center">' + [1, 2, 3, 4, 5].map(function (n) { return '<span style="color:' + (n <= p.rating ? "#F4A300" : "var(--line-2)") + '">' + icf("star", "ic-lg") + '</span>'; }).join("") + '</div></div>';
    else body += ratingPickerHTML(p.id, "parcel", p.rating, "");
  }
  if (active && pr.idx <= 2) body += '<button class="btn btn-danger btn-block" data-act="cancel-parcel" data-id="' + p.id + '">' + ic("x", "ic-sm") + MF.L("পার্সেল বাতিল করুন", "Cancel parcel") + '</button>';
  if (pr.cancelled || pr.done) body += '<button class="btn btn-green btn-block" data-act="go" data-to="parcel">' + ic("refresh", "ic-sm") + MF.L("নতুন পার্সেল পাঠান", "Send another parcel") + '</button>';
  var html = head + '<div class="pad" style="display:flex;flex-direction:column;gap:12px;padding-top:4px">' + hero + body + '</div>';
  return {
    html: html, plain: true,
    onMount: function () { RATE.tmp = 0; RATE.text = ""; },
    live: function () { var x = MF.parcelProgress(p); return "parcel:" + p.id + ":" + (x.cancelled ? "c" : x.key) + ":" + (x.cancelled || x.done ? "x" : Math.floor(MF.elapsedOf(p))) + ":" + (p.rating || 0); }
  };
}
ACTS["share-parcel"] = function (el) {
  var p = MF.parcelById(el.getAttribute("data-id")); if (!p) return;
  var tp = MF.D.PARCEL_TYPES.filter(function (x) { return x.id === p.type; })[0] || { bn: "", en: "" };
  shareText(MF.L("Meera Foodi পার্সেল #" + p.id + "\n" + MF.areaName(p.from.areaId) + " → " + MF.areaName(p.to.areaId) + "\nপ্রাপক: " + p.to.name + "\nভাড়া: " + MF.money(p.fare) + "\nস্ট্যাটাস: " + MF.stepLabel(MF.parcelProgress(p).key, "parcel"),
    "Meera Foodi parcel #" + p.id + "\n" + MF.areaName(p.from.areaId) + " → " + MF.areaName(p.to.areaId) + "\nReceiver: " + p.to.name + "\nFare: " + MF.money(p.fare) + "\nStatus: " + MF.stepLabel(MF.parcelProgress(p).key, "parcel")));
};
ACTS["cancel-parcel"] = function (el) {
  var id = el.getAttribute("data-id");
  MF.dialog({
    title: MF.L("পার্সেল বাতিল করবেন?", "Cancel this parcel?"),
    msg: MF.L("পার্সেল সংগ্রহ হওয়ার আগে বাতিল করলে কোনো চার্জ নেই। ওয়ালেটে পেমেন্ট করা থাকলে ভাড়া ফেরত যাবে।", "There is no charge for cancelling before pickup. Wallet payments are fully refunded."),
    okText: MF.L("হ্যাঁ, বাতিল করুন", "Yes, cancel"), cancelText: MF.L("না", "No"), danger: true,
    onOk: function () {
      var r = MF.cancelParcel(id);
      if (r.err) { MF.toast(r.err, "err"); return; }
      MF.toast(MF.L("পার্সেল বাতিল হয়েছে", "Parcel cancelled"), "ok");
      window.__meeraRender();
    }
  });
};
function viewParcels() {
  var u = MF.me();
  var head = subbarHTML(MF.L("পার্সেল হিস্ট্রি", "Parcel history"), { back: "parcel", right: '<a class="icon-btn" href="#/parcel" aria-label="' + MF.L("নতুন পার্সেল", "New parcel") + '">' + ic("plus", "ic-sm") + '</a>' });
  if (!u) return { html: head + emptyHTML("🔐", MF.L("লগইন করুন", "Log in"), MF.L("আপনার পার্সেলের ইতিহাস দেখতে লগইন করুন।", "Log in to see your parcel history."), { label: MF.L("লগইন", "Log in"), to: "login?next=parcels", icon: "user" }), plain: true };
  if (!u.parcels.length) return { html: head + emptyHTML("📦", MF.L("কোনো পার্সেল নেই", "No parcels yet"), MF.L("ডকুমেন্ট, খাবার, গিফট বা যেকোনো কিছু ঢাকার ভেতরে দ্রুত পাঠান।", "Send documents, food, gifts or anything else across Dhaka quickly."), { label: MF.L("পার্সেল পাঠান", "Send a parcel"), to: "parcel", icon: "box" }), plain: true };
  var body = '<div class="vlist pad" style="padding-top:6px">' + u.parcels.map(function (p) {
    var tp = MF.D.PARCEL_TYPES.filter(function (x) { return x.id === p.type; })[0] || { emoji: "📦" };
    var pr = MF.parcelProgress(p);
    var pillCls = pr.cancelled ? "pill-danger" : pr.done ? "pill-green" : "pill-amber";
    return '<div class="order-card" role="button" tabindex="0" data-act="go" data-to="parcel/' + p.id + '"><div class="order-top">' +
      artHTML("art-sm", "#1E3A8A", "#0F2557", tp.emoji) +
      '<div class="grow" style="min-width:0"><div class="row-between"><span class="order-id">#' + MF.esc(p.id) + '</span><span class="pill ' + pillCls + '">' + MF.esc(MF.stepLabel(pr.cancelled ? "cancelled" : pr.key, "parcel")) + '</span></div>' +
      '<div class="order-store" style="margin-top:4px">' + MF.esc(MF.areaName(p.from.areaId)) + ' → ' + MF.esc(MF.areaName(p.to.areaId)) + '</div>' +
      '<div class="order-items">' + MF.esc(p.from.name + " → " + p.to.name + " · " + MF.num(p.km) + " " + MF.L("কিমি", "km")) + '</div></div></div>' +
      '<div class="order-foot"><span class="small muted">' + MF.esc(MF.fmtWhen(p.createdAt)) + '</span><span class="price">' + MF.money(p.fare) + '</span></div></div>';
  }).join("") + '</div>';
  return { html: head + body, plain: true, live: function () { return "parcels:" + u.parcels.map(function (p) { var x = MF.parcelProgress(p); return x.cancelled ? "c" : x.key; }).join(","); } };
}

/* ------------------------------- CUSTOM -------------------------------- */
var CF = { catId: null, details: "", areaId: null, phone: "", budget: "", prefilled: false };
function cfPrefill() {
  if (CF.prefilled) return;
  var u = MF.me(); if (u && !CF.phone) CF.phone = u.phone;
  var da = MF.defaultAddress(); if (da && !CF.areaId) CF.areaId = da.areaId;
  CF.prefilled = true;
}
function viewCustom() {
  cfPrefill();
  var u = MF.me();
  var head = subbarHTML(MF.L("কাস্টম অর্ডার", "Custom order"), { back: "home", right: '<a class="icon-btn" href="#/requests" aria-label="' + MF.L("আমার অনুরোধ", "My requests") + '">' + ic("receipt", "ic-sm") + '</a>' });
  var hero = '<div class="promo-hero" style="--g1:#0E5A44;--g2:#083D2E"><span class="pe">✨</span><h2>' + MF.L("যা লাগবে লিখে দিন", "Tell us what you need") + '</h2><p>' + MF.L("কেক, ফুল, ঔষধ, বাজার বা ঢাকার বাইরের জিনিস — আমাদের টিম আপনার জন্য খুঁজে ব্যবস্থা করবে।", "Cake, flowers, medicine, groceries or something from outside Dhaka — our team will arrange it for you.") + '</p></div>';
  var cats = '<div class="chips" style="gap:8px">' + MF.D.CUSTOM_CATS.map(function (c) {
    return '<button class="chip' + (CF.catId === c.id ? " on" : "") + '" data-act="cf-cat" data-v="' + c.id + '">' + c.emoji + ' ' + MF.esc(MF.isEn() ? c.en : c.bn) + '</button>';
  }).join("") + '</div>';
  var form =
    '<div class="card card-pad"><div class="form">' +
      '<div class="field"><label>' + MF.L("কী ধরনের কাজ?", "What kind of request?") + '</label>' + cats + '</div>' +
      '<div class="field"><label>' + MF.L("বিস্তারিত লিখুন", "Describe your request") + '</label><textarea class="textarea" data-input="cf-details" maxlength="600" placeholder="' + MF.L("যেমন: ২ পাউন্ডের চকলেট কেক, শুক্রবার বিকাল ৫টার মধ্যে ধানমন্ডিতে দরকার…", "e.g. A 2-pound chocolate cake needed by Friday 5 PM in Dhanmondi…") + '">' + MF.esc(CF.details) + '</textarea></div>' +
      '<div class="row" style="gap:10px"><div class="field grow"><label>' + MF.L("এলাকা", "Area") + '</label><button class="select-btn' + (CF.areaId ? "" : " placeholder") + '" data-act="cf-area" style="min-height:52px">' + ic("pin", "ic-sm") + '<span class="grow">' + MF.esc(CF.areaId ? MF.areaName(CF.areaId) : MF.L("বেছে নিন", "Choose")) + '</span>' + ic("down", "ic-sm") + '</button></div>' +
        '<div class="field grow"><label>' + MF.L("বাজেট (ঐচ্ছিক)", "Budget (optional)") + '</label><input class="input num" data-input="cf-budget" value="' + MF.esc(CF.budget) + '" inputmode="numeric" placeholder="' + MF.L("টাকায়", "In BDT") + '" maxlength="6" autocomplete="off"></div></div>' +
      '<div class="field"><label>' + MF.L("মোবাইল নম্বর", "Mobile number") + '</label><input class="input num" data-input="cf-phone" value="' + MF.esc(CF.phone) + '" inputmode="numeric" maxlength="14" placeholder="01XXXXXXXXX" autocomplete="off"></div>' +
      '<div class="alert alert-info"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + MF.L("অনুরোধ পাঠানোর পর আমাদের টিম শীঘ্রই আপনাকে কল করে দাম ও সময় নিশ্চিত করবে। তখনই কোনো পেমেন্ট করতে হবে না।", "After you send the request our team will call you to confirm the price and timing. No payment is needed now.") + '</div></div>' +
      '<button class="btn btn-primary btn-lg btn-block" data-act="cf-submit">' + ic("spark", "ic-sm") + MF.L("অনুরোধ পাঠান", "Send request") + '</button>' +
    '</div></div>';
  var list = "";
  if (u && u.requests.length) {
    list = '<div class="sec-head" style="padding-top:16px"><div class="sec-title" style="font-size:15px">' + MF.L("আপনার সাম্প্রতিক অনুরোধ", "Your recent requests") + '</div><a class="sec-link" href="#/requests">' + MF.L("সব দেখুন", "See all") + ' ' + ic("right", "ic-xs") + '</a></div>' + requestCardsHTML(u.requests.slice(0, 2));
  }
  return { html: head + '<div class="pad" style="display:flex;flex-direction:column;gap:14px;padding-top:4px">' + hero + form + '</div>' + list, plain: true };
}
function requestCardsHTML(list) {
  return '<div class="vlist pad" style="padding-top:4px">' + list.map(function (r) {
    var c = MF.D.CUSTOM_CATS.filter(function (x) { return x.id === r.catId; })[0] || { emoji: "✨", bn: "অন্যান্য", en: "Other" };
    return '<div class="card card-pad"><div class="row-between" style="align-items:flex-start"><div class="row"><span class="party-ic">' + c.emoji + '</span><div><div class="h3">' + MF.esc(MF.isEn() ? c.en : c.bn) + '</div><div class="tiny muted">#' + MF.esc(r.id) + ' · ' + MF.esc(MF.fmtWhen(r.createdAt)) + '</div></div></div>' +
      '<span class="pill pill-blue">' + MF.esc(MF.stepLabel("received", "order")) + '</span></div>' +
      '<p class="small mt-2" style="line-height:1.6">' + MF.esc(r.details) + '</p>' +
      '<div class="row mt-2" style="flex-wrap:wrap;gap:6px"><span class="pill">' + ic("pin", "ic-xs") + ' ' + MF.esc(MF.areaName(r.areaId)) + '</span>' + (r.budget ? '<span class="pill">' + MF.L("বাজেট ", "Budget ") + MF.money(r.budget) + '</span>' : "") + '<span class="pill">' + ic("phone", "ic-xs") + ' ' + MF.esc(r.phone) + '</span></div>' +
      '<div class="alert alert-ok mt-2"><span aria-hidden="true">' + ic("phone", "ic-sm") + '</span><div class="small">' + MF.L("আপনার অনুরোধ আমাদের টিম পেয়েছে। শীঘ্রই " + r.phone + " নম্বরে কল করা হবে।", "Our team has received your request and will call " + r.phone + " soon.") + '</div></div></div>';
  }).join("") + '</div>';
}
INPUTS["cf-details"] = function (el) { CF.details = el.value; };
INPUTS["cf-budget"] = function (el) { CF.budget = el.value; };
INPUTS["cf-phone"] = function (el) { CF.phone = el.value; };
ACTS["cf-cat"] = function (el) { CF.catId = el.getAttribute("data-v"); window.__meeraRender(); };
ACTS["cf-area"] = function () { openAreaPicker(CF.areaId, MF.L("এলাকা বেছে নিন", "Choose area"), function (id) { CF.areaId = id; window.__meeraRender(); }); };
ACTS["cf-submit"] = function () {
  if (!requireLogin("custom")) return;
  var r = MF.submitRequest({ catId: CF.catId, details: CF.details, phone: CF.phone, areaId: CF.areaId, budget: CF.budget });
  if (r.err) { MF.toast(r.err, "err"); return; }
  var id = r.id, phone = MF.normalizePhone(CF.phone);
  CF.catId = null; CF.details = ""; CF.budget = "";
  MF.haptic(20);
  MF.openSheet({
    title: false,
    html: '<div class="center" style="padding:6px 0 4px"><div class="success-badge">' + ic("check", "ic-lg") + '</div>' +
      '<div class="h2">' + MF.L("অনুরোধ গৃহীত হয়েছে!", "Request received!") + '</div>' +
      '<p class="small muted mt-1" style="line-height:1.6">' + MF.L("আপনার অনুরোধ নম্বর <b>#" + id + "</b>। আমাদের টিম শীঘ্রই <b>" + phone + "</b> নম্বরে কল করে বিস্তারিত নিশ্চিত করবে।", "Your request number is <b>#" + id + "</b>. Our team will call <b>" + phone + "</b> shortly to confirm the details.") + '</p>' +
      '<div class="alert alert-info mt-3" style="text-align:left"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + MF.L("ফোন পাবেন না? হেল্প সেন্টারে ইমেইল করে অনুরোধ নম্বরটি জানান।", "Missed the call? Email the help centre with your request number.") + '</div></div>' +
      '<button class="btn btn-green btn-lg btn-block mt-3" data-act="cf-done">' + MF.L("আমার অনুরোধ দেখুন", "View my requests") + '</button></div>'
  });
};
ACTS["cf-done"] = function () { MF.closeSheet(); MF.navigate("requests"); };
function viewRequests() {
  var u = MF.me();
  var head = subbarHTML(MF.L("আমার কাস্টম অনুরোধ", "My custom requests"), { back: "custom", right: '<a class="icon-btn" href="#/custom" aria-label="' + MF.L("নতুন অনুরোধ", "New request") + '">' + ic("plus", "ic-sm") + '</a>' });
  if (!u) return { html: head + emptyHTML("🔐", MF.L("লগইন করুন", "Log in"), MF.L("আপনার অনুরোধগুলো দেখতে লগইন করুন।", "Log in to see your requests."), { label: MF.L("লগইন", "Log in"), to: "login?next=requests", icon: "user" }), plain: true };
  if (!u.requests.length) return { html: head + emptyHTML("✨", MF.L("কোনো অনুরোধ নেই", "No requests yet"), MF.L("আপনার যা দরকার আমাদের লিখে জানান — বাকিটা আমরা সামলাব।", "Tell us what you need and we will take care of the rest."), { label: MF.L("অনুরোধ করুন", "Make a request"), to: "custom", icon: "spark" }), plain: true };
  return { html: head + requestCardsHTML(u.requests), plain: true, live: function () { return "req:" + u.requests.length; } };
}
