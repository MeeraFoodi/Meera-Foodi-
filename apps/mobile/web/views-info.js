/* Meera Foodi — partner applications, help, about, policies. */

/* ------------------------------- PARTNER ------------------------------ */
var PARTNER_CATS = [
  ["restaurant", "🍽️", "রেস্টুরেন্ট / খাবার", "Restaurant / Food"],
  ["grocery", "🥬", "গ্রোসারি / বাজার", "Grocery / Bazaar"],
  ["pharmacy", "💊", "ফার্মেসি", "Pharmacy"],
  ["shop", "🛍️", "দোকান / শপিং", "Shop / Retail"],
  ["other", "✨", "অন্যান্য", "Other"]
];
var PARTNER_VEHS = [
  ["bike", "🏍️", "মোটরসাইকেল", "Motorcycle"],
  ["bicycle", "🚲", "সাইকেল", "Bicycle"],
  ["cng", "🛺", "সিএনজি / অটো", "CNG / Auto"]
];
var PARTNER = {
  kind: "merchant", prefilled: false, err: "",
  form: { name: "", phone: "", business: "", category: "", vehicle: "", licence: "", areaId: null, address: "", note: "" }
};
function partnerPrefill() {
  if (PARTNER.prefilled) return;
  var u = MF.me();
  if (u) { if (!PARTNER.form.name) PARTNER.form.name = u.name; if (!PARTNER.form.phone) PARTNER.form.phone = u.phone; }
  var da = MF.defaultAddress();
  if (da) { if (!PARTNER.form.areaId) PARTNER.form.areaId = da.areaId; if (!PARTNER.form.address) PARTNER.form.address = da.line; }
  PARTNER.prefilled = true;
}
function appCardsHTML(list) {
  return list.map(function (a) {
    var isM = a.kind === "merchant";
    var sub = isM ? [a.data.business, MF.areaName(a.data.areaId)] : [MF.areaName(a.data.areaId), MF.D.VEHICLES[a.data.vehicle] ? (MF.isEn() ? MF.D.VEHICLES[a.data.vehicle].en : MF.D.VEHICLES[a.data.vehicle].bn) : a.data.vehicle];
    return '<div class="card card-pad"><div class="row-between" style="align-items:flex-start"><div class="row" style="min-width:0"><span class="party-ic">' + (isM ? "🏪" : "🏍️") + '</span><div style="min-width:0"><div class="h3">' + (isM ? MF.L("দোকানদার আবেদন", "Merchant application") : MF.L("রাইডার আবেদন", "Rider application")) + ' · #' + MF.esc(a.id) + '</div><div class="tiny muted">' + MF.esc(MF.fmtWhen(a.at)) + '</div></div></div>' +
      '<span class="pill pill-amber">' + ic("clock", "ic-xs") + ' ' + MF.L("পর্যালোচনাধীন", "In review") + '</span></div>' +
      '<div class="row mt-2" style="flex-wrap:wrap;gap:6px"><span class="pill">' + MF.esc(sub.filter(Boolean).join(" · ")) + '</span><span class="pill">' + ic("phone", "ic-xs") + ' ' + MF.esc(a.data.phone) + '</span></div>' +
      '<div class="alert alert-info mt-2"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div class="small">' + MF.L("আপনার আবেদন আমাদের টিম পর্যালোচনা করছে। অনুমোদনের পর ওয়েবসাইটের পার্টনার পোর্টাল (meerafoodi.xyz/" + (isM ? "merchant" : "rider") + ") থেকে কাজ শুরু করতে পারবেন। প্রয়োজনে আমাদের টিম আপনার নম্বরে যোগাযোগ করবে।", "Our team is reviewing your application. Once approved you can start working from the partner portal on our website (meerafoodi.xyz/" + (isM ? "merchant" : "rider") + "). Our team will contact you if needed.") + '</div></div></div>';
  }).join("");
}
function viewPartner(params, query) {
  var kind = query && query.kind === "rider" ? "rider" : "merchant";
  if (PARTNER.kind !== kind) { PARTNER.kind = kind; PARTNER.err = ""; }
  var u = MF.me();
  var isM = kind === "merchant";
  var head = subbarHTML(MF.L("পার্টনার আবেদন", "Partner application"), { back: u ? "settings" : "home" });
  if (!u) {
    return { html: head + emptyHTML(isM ? "🏪" : "🏍️", MF.L("আবেদন করতে লগইন করুন", "Log in to apply"), MF.L("পার্টনার আবেদন জমা দিতে ও অবস্থা দেখতে একটি গ্রাহক অ্যাকাউন্টে লগইন করুন।", "Log in with a customer account to submit and track your partner application."), { label: MF.L("লগইন / রেজিস্টার", "Log in / Register"), to: "login?next=" + encodeURIComponent("partner?kind=" + kind), icon: "user" }), plain: true };
  }
  partnerPrefill();
  var f = PARTNER.form;
  var kindChips = '<div class="opt-row" style="padding:0 0 2px"><button class="opt-btn' + (isM ? " on" : "") + '" data-act="partner-kind" data-v="merchant">🏪 ' + MF.L("দোকানদার", "Merchant") + '</button><button class="opt-btn' + (!isM ? " on" : "") + '" data-act="partner-kind" data-v="rider">🏍️ ' + MF.L("রাইডার", "Rider") + '</button></div>';
  var hero = '<div class="promo-hero" style="--g1:' + (isM ? "#0E5A44;--g2:#083D2E" : "#B45309;--g2:#7C2D12") + '"><span class="pe">' + (isM ? "🏪" : "🏍️") + '</span><h2>' + (isM ? MF.L("নিজের দোকান বড় করুন", "Grow your business") : MF.L("Meera Foodi-র সঙ্গে আয় করুন", "Earn with Meera Foodi")) + '</h2><p>' + (isM ? MF.L("রেস্টুরেন্ট, মুদি, ফার্মেসি বা যেকোনো দোকান Meera Foodi-তে যুক্ত করে নতুন গ্রাহকের কাছে পৌঁছান।", "Bring your restaurant, grocery, pharmacy or shop to Meera Foodi and reach new customers.") : MF.L("নিজের মোটরসাইকেল, সাইকেল বা সিএনজি দিয়ে ডেলিভারি ও রাইডের কাজ করুন — সময় বেছে নেওয়ার সুবিধা।", "Deliver orders and rides with your motorcycle, bicycle or CNG on a flexible schedule.")) + '</p></div>';

  var fields = '<div class="form">' +
    '<div class="field"><label>' + MF.L("পূর্ণ নাম", "Full name") + '</label><div class="input-wrap">' + ic("user", "ic-sm") + '<input class="input" data-input="partner" data-field="name" value="' + MF.esc(f.name) + '" maxlength="40" placeholder="' + MF.L("আপনার নাম", "Your name") + '"></div></div>' +
    '<div class="field"><label>' + MF.L("মোবাইল নম্বর", "Mobile number") + '</label><div class="input-wrap">' + ic("phone", "ic-sm") + '<input class="input num" data-input="partner" data-field="phone" value="' + MF.esc(f.phone) + '" inputmode="numeric" maxlength="16" placeholder="01XXXXXXXXX"></div></div>';
  if (isM) {
    fields += '<div class="field"><label>' + MF.L("দোকানের / ব্যবসার নাম", "Shop / business name") + '</label><div class="input-wrap">' + ic("store", "ic-sm") + '<input class="input" data-input="partner" data-field="business" value="' + MF.esc(f.business) + '" maxlength="50" placeholder="' + MF.L("যেমন: ধানমন্ডি বিরিয়ানি হাউস", "e.g. Dhanmondi Biryani House") + '"></div></div>' +
      '<div class="field"><label>' + MF.L("ব্যবসার ধরন", "Business type") + '</label><div class="chips">' + PARTNER_CATS.map(function (c) { return '<button type="button" class="chip' + (f.category === c[0] ? " on" : "") + '" data-act="partner-cat" data-v="' + c[0] + '">' + c[1] + ' ' + MF.esc(MF.isEn() ? c[3] : c[2]) + '</button>'; }).join("") + '</div></div>';
  } else {
    fields += '<div class="field"><label>' + MF.L("যে বাহন দিয়ে কাজ করবেন", "Vehicle you will use") + '</label><div class="chips">' + PARTNER_VEHS.map(function (c) { return '<button type="button" class="chip' + (f.vehicle === c[0] ? " on" : "") + '" data-act="partner-veh" data-v="' + c[0] + '">' + c[1] + ' ' + MF.esc(MF.isEn() ? c[3] : c[2]) + '</button>'; }).join("") + '</div></div>' +
      '<div class="field"><label>' + MF.L("ড্রাইভিং লাইসেন্স নম্বর", "Driving licence number") + '</label><div class="input-wrap">' + ic("card", "ic-sm") + '<input class="input num" data-input="partner" data-field="licence" value="' + MF.esc(f.licence) + '" maxlength="30" placeholder="' + MF.L("লাইসেন্স নম্বর লিখুন", "Enter licence number") + '"></div></div>';
  }
  fields += '<div class="field"><label>' + MF.L(isM ? "দোকানের এলাকা" : "আপনার এলাকা", isM ? "Shop area" : "Your area") + '</label><button type="button" class="select-btn' + (f.areaId ? "" : " placeholder") + '" data-act="partner-area">' + ic("pin", "ic-sm") + '<span class="grow">' + MF.esc(f.areaId ? MF.areaName(f.areaId) + ", " + MF.L("ঢাকা", "Dhaka") : MF.L("এলাকা বেছে নিন", "Choose area")) + '</span>' + ic("down", "ic-sm") + '</button></div>' +
    '<div class="field"><label>' + MF.L(isM ? "দোকানের সম্পূর্ণ ঠিকানা" : "বাসার সম্পূর্ণ ঠিকানা", isM ? "Full shop address" : "Full residential address") + '</label><textarea class="textarea" data-input="partner" data-field="address" maxlength="180" placeholder="' + MF.L("বাসা/দোকান নম্বর, রোড, ফ্ল্যাট/ফ্লোর…", "House/shop no., road, floor…") + '">' + MF.esc(f.address) + '</textarea></div>' +
    '<div class="field"><label>' + MF.L("অতিরিক্ত তথ্য (ঐচ্ছিক)", "Additional details (optional)") + '</label><textarea class="textarea" data-input="partner" data-field="note" maxlength="300" placeholder="' + MF.L(isM ? "যেমন: খোলা থাকার সময়, মেনুর ধরন…" : "যেমন: অভিজ্ঞতা, কাজের সময়…", isM ? "e.g. opening hours, type of menu…" : "e.g. experience, preferred hours…") + '">' + MF.esc(f.note) + '</textarea></div>' +
    (PARTNER.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(PARTNER.err) + '</div></div>' : "") +
    '<button class="btn btn-primary btn-lg btn-block" data-act="partner-submit">' + ic("check", "ic-sm") + MF.L("আবেদন জমা দিন", "Submit application") + '</button>' +
    '<div class="hint center">' + MF.L("আবেদন জমা দিলে আমাদের টিম যাচাই করে অনুমোদন দেবে। অনুমোদনের আগে কোনো লেনদেন বা পোর্টাল অ্যাক্সেস চালু হবে না।", "After you apply our team will verify and approve it. No transactions or portal access are enabled before approval.") + '</div></div>';

  var apps = u.applications.length ? '<div class="sec-head" style="padding-top:18px"><div class="sec-title" style="font-size:15px">' + MF.L("আপনার আবেদনসমূহ", "Your applications") + '</div></div><div class="pad" style="display:flex;flex-direction:column;gap:10px">' + appCardsHTML(u.applications) + '</div>' : "";

  var html = head + '<div class="pad" style="padding-top:6px">' + kindChips + '</div><div class="pad" style="padding-top:10px">' + hero + '</div>' +
    '<div class="pad" style="padding-top:12px"><div class="card card-pad"><div class="h3" style="margin-bottom:12px">' + MF.L("আবেদনের তথ্য", "Application details") + '</div>' + fields + '</div></div>' + apps;
  return {
    html: html, plain: true,
    live: function () { return "partner:" + kind + ":" + u.applications.length + ":" + f.areaId + ":" + f.category + ":" + f.vehicle + ":" + f.business + ":" + f.licence; }
  };
}
ACTS["partner-kind"] = function (el) { PARTNER.kind = el.getAttribute("data-v") === "rider" ? "rider" : "merchant"; PARTNER.err = ""; MF.navigate("partner?kind=" + PARTNER.kind, true); };
ACTS["partner-cat"] = function (el) { PARTNER.form.category = el.getAttribute("data-v"); PARTNER.err = ""; window.__meeraRender(); };
ACTS["partner-veh"] = function (el) { PARTNER.form.vehicle = el.getAttribute("data-v"); PARTNER.err = ""; window.__meeraRender(); };
ACTS["partner-area"] = function () {
  openAreaPicker(PARTNER.form.areaId, MF.L("এলাকা বেছে নিন", "Choose area"), function (id) { PARTNER.form.areaId = id; PARTNER.err = ""; window.__meeraRender(); });
};
INPUTS["partner"] = function (el) {
  var fl = el.getAttribute("data-field");
  var v = el.value;
  if (fl === "phone") { v = v.replace(/[^\d+]/g, ""); if (v !== el.value) el.value = v; }
  PARTNER.form[fl] = v;
};
ACTS["partner-submit"] = function () {
  if (!requireLogin("partner?kind=" + PARTNER.kind)) return;
  var f = PARTNER.form, kind = PARTNER.kind, err = "";
  var phoneOk = MF.validPhone(f.phone);
  if (String(f.name).trim().length < 2) err = MF.L("আপনার পূর্ণ নাম লিখুন।", "Enter your full name.");
  else if (!phoneOk) err = MF.L("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।", "Enter a valid 11-digit mobile number.");
  else if (kind === "merchant") {
    if (String(f.business).trim().length < 2) err = MF.L("দোকানের বা ব্যবসার নাম লিখুন।", "Enter your shop or business name.");
    else if (!f.category) err = MF.L("ব্যবসার ধরন বেছে নিন।", "Choose a business type.");
  } else {
    if (!f.vehicle) err = MF.L("বাহনের ধরন বেছে নিন।", "Choose your vehicle type.");
    else if (String(f.licence).trim().length < 5) err = MF.L("ড্রাইভিং লাইসেন্স নম্বর লিখুন।", "Enter your driving licence number.");
  }
  if (!err && !f.areaId) err = MF.L("এলাকা বেছে নিন।", "Choose your area.");
  if (!err && String(f.address).trim().length < 6) err = MF.L("সম্পূর্ণ ঠিকানা লিখুন।", "Enter your full address.");
  if (err) { PARTNER.err = err; MF.haptic(25); MF.toast(err, "err"); window.__meeraRender(); return; }

  var data = kind === "merchant"
    ? { business: String(f.business).trim(), owner: String(f.name).trim(), phone: MF.normalizePhone(f.phone), category: f.category, areaId: f.areaId, address: String(f.address).trim(), note: String(f.note).trim() }
    : { name: String(f.name).trim(), phone: MF.normalizePhone(f.phone), vehicle: f.vehicle, licence: String(f.licence).trim(), areaId: f.areaId, address: String(f.address).trim(), note: String(f.note).trim() };
  var r = MF.submitApplication(kind, data);
  if (r.err) { PARTNER.err = r.err === "auth" ? MF.L("আবার লগইন করুন।", "Please log in again.") : r.err; window.__meeraRender(); return; }
  PARTNER.err = "";
  if (kind === "merchant") { f.business = ""; f.category = ""; } else { f.vehicle = ""; f.licence = ""; }
  f.note = "";
  MF.haptic(25);
  var phone = MF.normalizePhone(f.phone);
  MF.openSheet({
    title: false,
    html: '<div class="center" style="padding:6px 0 4px"><div class="success-badge">' + ic("check", "ic-lg") + '</div>' +
      '<div class="h2">' + MF.L("আবেদন জমা হয়েছে!", "Application submitted!") + '</div>' +
      '<p class="small muted mt-1" style="line-height:1.6">' + MF.L("আপনার আবেদন নম্বর <b>#" + r.id + "</b>। আমাদের টিম তথ্যগুলো যাচাই করে অনুমোদনের বিষয়ে <b>" + phone + "</b> নম্বরে জানাবে।", "Your application number is <b>#" + r.id + "</b>. Our team will verify the details and contact you at <b>" + phone + "</b> about approval.") + '</p>' +
      '<div class="alert alert-info mt-3" style="text-align:left"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + MF.L("অনুমোদনের পর ওয়েবসাইটের পার্টনার পোর্টাল থেকে অর্ডার, মেনু ও আয় দেখতে পারবেন।", "Once approved you can manage orders, menu and earnings from the partner portal on our website.") + '</div></div>' +
      '<button class="btn btn-green btn-lg btn-block mt-3" data-act="close-sheet">' + MF.L("ঠিক আছে", "Done") + '</button></div>'
  });
  window.__meeraRender();
};

/* --------------------------------- HELP ------------------------------- */
var FAQS = [
  ["অর্ডার কীভাবে করব?", "How do I place an order?",
    "হোম থেকে খাবার, গ্রোসারি, শপিং বা ফার্মেসি বেছে নিন, পণ্য কার্টে যোগ করুন, চেকআউটে ঠিকানা ও পেমেন্ট পদ্ধতি বেছে অর্ডার নিশ্চিত করুন। “আমার অর্ডার” থেকে অর্ডারের অবস্থা লাইভ দেখতে পাবেন।",
    "Pick food, grocery, shopping or pharmacy from Home, add items to your cart, then choose your address and payment method at checkout. Track the order live from My orders."],
  ["পেমেন্ট কীভাবে করব?", "How can I pay?",
    "এখন ক্যাশ অন ডেলিভারি ও Meera Wallet দিয়ে পেমেন্ট করা যায়। bKash, Nagad ও কার্ড/ব্যাংক পেমেন্ট শীঘ্রই চালু হবে।",
    "You can currently pay with Cash on delivery or Meera Wallet. bKash, Nagad and card/bank payments are coming soon."],
  ["ক্যাশব্যাক কীভাবে পাব?", "How does cashback work?",
    "Meera Wallet দিয়ে ডেলিভারি অর্ডারের পেমেন্ট করলে অর্ডার ডেলিভারি সম্পন্ন হওয়ার সঙ্গে সঙ্গে অর্ডারের ২% ক্যাশব্যাক ওয়ালেটে যোগ হয়।",
    "Pay for a delivery order with Meera Wallet and 2% of the order value is credited to your wallet as soon as the order is delivered."],
  ["কুপন কীভাবে ব্যবহার করব?", "How do I use a coupon?",
    "কার্টে কুপন কোড লিখে “প্রয়োগ” চাপুন, অথবা অফার পেজ থেকে “ব্যবহার করুন” বেছে নিন। এক অর্ডারে একটি কুপন ব্যবহার করা যায় এবং ন্যূনতম অর্ডারের শর্ত প্রযোজ্য।",
    "Enter the coupon code in your cart and tap Apply, or choose Use offer from the Offers page. One coupon per order and minimum order conditions apply."],
  ["অর্ডার বাতিল বা রিফান্ড?", "Can I cancel or get a refund?",
    "দোকান প্রস্তুতি শেষ করার আগে পর্যন্ত অর্ডার বাতিল করা যায়। ওয়ালেটে পেমেন্ট করা থাকলে সম্পূর্ণ টাকা সঙ্গে সঙ্গে ওয়ালেটে ফেরত যায়; ক্যাশ অন ডেলিভারিতে কোনো টাকা কাটা হয় না।",
    "You can cancel an order until the store finishes preparing it. Wallet payments are refunded to your wallet instantly; nothing is charged on cash-on-delivery orders."],
  ["লাইভ ম্যাপে রাইডার দেখব কীভাবে?", "How do I see my rider live on the map?",
    "ট্র্যাকিং পেজের ম্যাপে দোকান/পিকআপ, গন্তব্য ও রাস্তার রুট দেখা যায় (OpenStreetMap)। ম্যাপের নিচে থাকা ট্র্যাক কোডটি রাইডার meerafoodi.xyz/rider পোর্টালে দিয়ে ফোনের GPS শেয়ার করলে রাইডারের লাইভ অবস্থান ম্যাপে দেখা যায়। ইন্টারনেট থাকলে রুট ও সময় আসে আমাদের API থেকে (OpenRouteService/OSRM)।",
    "The tracking page map shows the store/pickup, destination and the road route (OpenStreetMap). When your rider enters the tracking code shown under the map on the meerafoodi.xyz/rider portal and shares their phone GPS, you see their live position on the map. With internet, road routes and times come from our API (OpenRouteService/OSRM)."],
  ["ডেলিভারি কত সময় লাগে?", "How long does delivery take?",
    "প্রতিটি দোকানের আনুমানিক সময় দোকানের পেজে দেখা যায়। অর্ডারের পর ট্র্যাকিং পেজে বাকি সময়, রাইডারের তথ্য ও ডেলিভারি ওটিপি লাইভ দেখা যায়।",
    "Each store page shows an estimated delivery time. After ordering, the tracking page shows the remaining time, rider details and delivery OTP live."],
  ["রাইড ও পার্সেল কীভাবে বুক করব?", "How do I book rides and parcels?",
    "হোম থেকে রাইড বেছে পিকআপ ও গন্তব্য ঠিক করে বাইক, সিএনজি বা কার নির্বাচন করুন; ভাড়া দেখে বুক করুন। পার্সেলের জন্য প্রেরক-প্রাপকের তথ্য ও পার্সেলের ধরন দিন, ভাড়া দেখে নিশ্চিত করুন। পেমেন্ট নগদ বা Meera Wallet দিয়ে করা যায়।",
    "Open Ride from Home, choose pickup and destination, select bike, CNG or car and book after seeing the fare. For parcels, add sender and receiver details, pick a parcel type and confirm after seeing the fare. Pay with cash or Meera Wallet."],
  ["পাসওয়ার্ড ভুলে গেলে?", "Forgot your password?",
    "লগইন পেজের “পাসওয়ার্ড ভুলে গেছেন?” থেকে রেজিস্টার্ড মোবাইল নম্বরে SMS OTP অথবা ইমেইলে OTP যাচাই করে নতুন পাসওয়ার্ড সেট করুন। চাইলে অ্যাকাউন্ট খোলার সময় পাওয়া ৮ অক্ষরের রিকভারি কোডও ব্যবহার করা যায়। OTP শুধু এই ডিভাইসে থাকা অ্যাকাউন্টের জন্য কাজ করে।",
    "Use Forgot password on the login page to verify a 6-digit OTP sent by SMS to your registered mobile number or by email, then set a new password. You can still use the 8-character recovery code shown when you created your account. OTP reset works for accounts stored on this device."],
  ["দোকানদার বা রাইডার হতে চাই?", "How do I become a merchant or rider?",
    "প্রোফাইল → সেটিংস → পার্টনার অংশ থেকে দোকানদার বা রাইডার আবেদন জমা দিন। আবেদনের অবস্থা সেখানেই দেখতে পাবেন; অনুমোদনের পর ওয়েবসাইটের পার্টনার পোর্টাল ব্যবহার করা যাবে।",
    "Go to Profile → Settings → Become a partner and submit a merchant or rider application. You can track its status there; after approval you can use the partner portals on our website."],
  ["আমার তথ্য কোথায় থাকে?", "Where is my data stored?",
    "এই অ্যাপে অ্যাকাউন্ট, কার্ট, ঠিকানা ও অর্ডারের তথ্য আপনার ডিভাইসেই সংরক্ষিত থাকে এবং পাসওয়ার্ড হ্যাশ করে রাখা হয়। সেটিংস থেকে যেকোনো সময় অ্যাকাউন্ট বা সব ডেটা মুছে ফেলতে পারবেন।",
    "Account, cart, address and order data stay on your device and passwords are stored hashed. You can delete your account or all data any time from Settings."]
];
function viewHelp() {
  var faq = FAQS.map(function (f) {
    return '<details><summary><span>' + MF.esc(MF.isEn() ? f[1] : f[0]) + '</span>' + ic("down", "ic-sm") + '</summary><div class="faq-a">' + MF.esc(MF.isEn() ? f[3] : f[2]) + '</div></details>';
  }).join("");
  var html = subbarHTML(MF.L("সহায়তা ও প্রশ্নোত্তর", "Help & FAQ"), { back: "profile" }) +
    '<div class="pad" style="padding-top:6px;display:flex;flex-direction:column;gap:14px">' +
      '<div class="card card-pad" style="background:linear-gradient(135deg,var(--green-2),var(--green));color:#fff;border-color:transparent">' +
        '<div class="h2" style="color:#fff">' + MF.L("কীভাবে সাহায্য করতে পারি?", "How can we help?") + '</div>' +
        '<p class="small mt-1" style="color:rgba(255,255,255,.82);line-height:1.6">' + MF.L("নিচের সাধারণ প্রশ্নগুলোর উত্তর দেখুন। সমাধান না পেলে আমাদের ইমেইল করুন — অর্ডার বা অনুরোধ নম্বর উল্লেখ করলে দ্রুত সাহায্য করা সহজ হয়।", "Browse the common questions below. If you still need help, email us with your order or request number so we can assist faster.") + '</p>' +
        '<div class="row mt-2" style="gap:8px;flex-wrap:wrap"><button class="btn btn-sm" style="background:#fff;color:#0B3D2E;border-color:transparent" data-act="open-external" data-url="mailto:support@meerafoodi.xyz?subject=Meera%20Foodi%20Support">' + ic("mail", "ic-sm") + MF.L("ইমেইল করুন", "Email us") + '</button>' +
        '<button class="btn btn-sm" style="background:rgba(255,255,255,.16);color:#fff;border-color:rgba(255,255,255,.28)" data-act="open-external" data-url="https://meerafoodi.xyz">' + ic("globe", "ic-sm") + 'meerafoodi.xyz</button></div></div>' +
      '<div class="faq">' + faq + '</div>' +
      '<div class="card-soft card-pad small muted" style="line-height:1.65">' + ic("mail", "ic-xs") + ' <b style="color:var(--ink)">support@meerafoodi.xyz</b><br>' + MF.L("সহায়তার সময়: প্রতিদিন সকাল ৯টা – রাত ১০টা। ইমেইলের উত্তর সাধারণত ২৪ ঘণ্টার মধ্যে দেওয়া হয়।", "Support hours: daily 9:00 AM – 10:00 PM. Emails are usually answered within 24 hours.") + '</div>' +
    '</div>';
  return { html: html, plain: true };
}

/* --------------------------------- ABOUT ------------------------------ */
function viewAbout() {
  var items = [
    ["🍛", MF.L("খাবার ও মুদি", "Food & grocery"), MF.L("ধানমন্ডি, মোহাম্মদপুর, গুলশানসহ ঢাকার জনপ্রিয় রেস্টুরেন্ট ও বাজার", "Popular Dhaka restaurants and bazaars across Dhanmondi, Mohammadpur, Gulshan and more")],
    ["🛍️", MF.L("শপিং ও ফার্মেসি", "Shopping & pharmacy"), MF.L("গ্যাজেট, ফ্যাশন ও প্রতিদিনের ঔষধ একই অ্যাপে", "Gadgets, fashion and everyday medicine in the same app")],
    ["🏍️", MF.L("রাইড", "Ride"), MF.L("বাইক, সিএনজি বা কার — আগেই দেখা ভাড়ায় ঢাকায় যাতায়াত", "Bike, CNG or car across Dhaka with upfront fares")],
    ["📦", MF.L("পার্সেল", "Parcel"), MF.L("ডকুমেন্ট, খাবার বা গিফট — শহরের ভেতরে দ্রুত ডেলিভারি", "Documents, food or gifts delivered quickly across the city")],
    ["✨", MF.L("কাস্টম অর্ডার", "Custom orders"), MF.L("বিশেষ কিছু দরকার? লিখে জানান, আমাদের টিম ব্যবস্থা করবে", "Need something special? Tell us and our team will arrange it")]
  ];
  var html = subbarHTML(MF.L("আমাদের সম্পর্কে", "About us"), { back: "profile" }) +
    '<div class="pad" style="display:flex;flex-direction:column;gap:14px;padding-top:8px">' +
      '<div class="center"><div class="about-logo"><img src="brand/logo-full.png" alt="Meera Foodi"></div>' +
        '<div class="h1">Meera Foodi</div><div class="tiny muted" style="font-family:var(--font-d);letter-spacing:.08em;margin-top:2px">SUPER APP · v1.3.2</div>' +
        '<p class="small muted mt-2" style="line-height:1.7;max-width:330px;margin-left:auto;margin-right:auto">' + MF.L("Meera Foodi একটি বাংলাদেশি সুপার অ্যাপ — খাবার, মুদি, শপিং, ঔষধ, রাইড, পার্সেল আর কাস্টম অর্ডার সব এক জায়গায়। সহজ ভাষা, স্বচ্ছ দাম আর নির্ভরযোগ্য সেবা আমাদের লক্ষ্য।", "Meera Foodi is a Bangladeshi super app bringing food, grocery, shopping, medicine, rides, parcels and custom requests together. Simple language, transparent prices and dependable service are our goal.") + '</p></div>' +
      '<div class="card card-pad"><div class="h3" style="margin-bottom:10px">' + MF.L("এক অ্যাপে যা যা পাবেন", "Everything in one app") + '</div>' +
        items.map(function (it) { return '<div class="txn-row" style="align-items:flex-start"><span class="party-ic">' + it[0] + '</span><div class="grow"><div class="txn-title">' + MF.esc(it[1]) + '</div><div class="txn-sub" style="line-height:1.55">' + MF.esc(it[2]) + '</div></div></div>'; }).join("") + '</div>' +
      '<div class="card card-pad"><div class="h3" style="margin-bottom:8px">' + MF.L("আমাদের প্রতিশ্রুতি", "Our promises") + '</div>' +
        '<div class="small" style="line-height:1.8">' + ic("shield", "ic-xs") + ' ' + MF.L("স্বচ্ছ দাম — সব মূল্যে ভ্যাটসহ, লুকানো চার্জ নেই", "Transparent pricing — VAT included, no hidden charges") + '<br>' + ic("leaf", "ic-xs") + ' ' + MF.L("স্থানীয় দোকান ও উদ্যোক্তাদের পাশে থাকা", "Standing beside local shops and entrepreneurs") + '<br>' + ic("heart", "ic-xs") + ' ' + MF.L("গ্রাহকের তথ্য ও গোপনীয়তার প্রতি সম্মান", "Respect for customer data and privacy") + '</div></div>' +
      '<div class="menu-group">' +
        menuItemHTML("help", "help", "blue", MF.L("সহায়তা ও প্রশ্নোত্তর", "Help & FAQ"), MF.L("উত্তর ও যোগাযোগের উপায়", "Answers and contact options")) +
        menuItemHTML("policies", "shield", "", MF.L("শর্তাবলী ও নীতিমালা", "Terms & policies"), MF.L("স্বচ্ছ নীতিমালা পড়ুন", "Read our transparent policies")) +
      '</div>' +
      '<div class="home-copy">© ' + MF.num(new Date().getFullYear()) + ' Meera Foodi · meerafoodi.xyz<br>' + MF.L("ঢাকা, বাংলাদেশ", "Dhaka, Bangladesh") + '</div>' +
    '</div>';
  return { html: html, plain: true };
}

/* -------------------------------- POLICIES ---------------------------- */
var POLICY_SECTIONS = [
  ["terms", "📜", "ব্যবহারের শর্তাবলী", "Terms of service", [
    ["অ্যাপটি ব্যবহার করে বা অ্যাকাউন্ট খুলে আপনি এই শর্তাবলীতে সম্মত হচ্ছেন। সঠিক নাম, মোবাইল নম্বর ও ঠিকানা দেওয়ার দায়িত্ব আপনার।", "By using the app or creating an account you agree to these terms. You are responsible for providing accurate name, mobile number and address details."],
    ["অ্যাকাউন্টের পাসওয়ার্ড ও রিকভারি কোড গোপন রাখা আপনার দায়িত্ব। আপনার অ্যাকাউন্ট থেকে করা অর্ডার বা বুকিংয়ের দায় আপনার ওপর থাকবে।", "You are responsible for keeping your password and recovery code confidential. Orders or bookings made from your account are your responsibility."],
    ["সব পণ্যের মূল্য ভ্যাটসহ দেখানো হয়। ডেলিভারি চার্জ ও কুপনজনিত ছাড় চেকআউটের আগে বিলের বিবরণে স্পষ্টভাবে দেখানো হয়। পণ্য স্টকের ওপর নির্ভরশীল।", "All product prices are shown with VAT included. Delivery fees and coupon discounts are clearly shown in the bill before checkout. Availability depends on stock."],
    ["কুপন শুধুমাত্র উল্লিখিত শর্তে (ন্যূনতম অর্ডার, মেয়াদ) ব্যবহারযোগ্য; এক অর্ডারে একটি কুপন। কুপন বা ওয়ালেট বোনাসের অপব্যবহারের ক্ষেত্রে অ্যাকাউন্ট সীমিত করা হতে পারে।", "Coupons are valid only under the stated conditions (minimum order, validity), one per order. Misuse of coupons or wallet bonuses may lead to account restrictions."],
    ["আইনবিরোধী, ক্ষতিকর বা প্রতারণামূলক কাজে অ্যাপ ব্যবহার নিষিদ্ধ। যেকোনো সময় সেবার ধরন বা এই শর্তাবলী হালনাগাদ করা হতে পারে; বড় পরিবর্তন অ্যাপে জানানো হবে।", "Using the app for unlawful, harmful or fraudulent activity is prohibited. Services or these terms may be updated; major changes will be communicated in the app."]
  ]],
  ["privacy", "🔒", "প্রাইভেসি পলিসি", "Privacy policy", [
    ["এই সংস্করণে অ্যাকাউন্ট, কার্ট, ঠিকানা, অর্ডার ও ওয়ালেটের তথ্য আপনার ডিভাইসেই সংরক্ষিত হয়। আমরা আপনার সম্মতি ছাড়া এই তথ্য কোনো তৃতীয় পক্ষের কাছে বিক্রি বা হস্তান্তর করি না।", "In this version, account, cart, address, order and wallet data are stored on your device. We do not sell or share this data with third parties without your consent."],
    ["পাসওয়ার্ড সরাসরি সংরক্ষণ করা হয় না — ইউনিক সল্টসহ SHA-256 হ্যাশ আকারে রাখা হয়। তবুও পাসওয়ার্ড ও রিকভারি কোড কাউকে দেখাবেন না।", "Passwords are never stored in plain text — they are kept as a SHA-256 hash with a unique salt. Still, never share your password or recovery code."],
    ["অ্যাপটি আপনার অবস্থান, কনট্যাক্ট বা ফাইল অ্যাক্সেস করে না। শুধুমাত্র কম্পন (হ্যাপটিক ফিডব্যাক) অনুমতি ব্যবহার করা হয়।", "The app does not access your location, contacts or files. Only vibration (haptic feedback) permission is used."],
    ["সেটিংস → ডেটা ও গোপনীয়তা থেকে যেকোনো সময় অ্যাকাউন্ট অথবা ডিভাইসের সব ডেটা মুছে ফেলতে পারবেন। মুছে ফেলা তথ্য ফেরানো যায় না।", "You can delete your account or all data on the device any time from Settings → Data & privacy. Deleted data cannot be recovered."]
  ]],
  ["refund", "💸", "রিফান্ড ও বাতিলকরণ নীতি", "Refund & cancellation policy", [
    ["অর্ডার: দোকান প্রস্তুতি শেষ করার আগে পর্যন্ত (অর্ডার শুরুর ৪৫ সেকেন্ডের মধ্যে) অর্ডার বাতিল করা যায়। ওয়ালেটে পেমেন্ট করা থাকলে সম্পূর্ণ টাকা সঙ্গে সঙ্গে ওয়ালেটে ফেরত যায়। ক্যাশ অন ডেলিভারিতে বাতিলে কোনো টাকা কাটা হয় না। প্রস্তুতির পর বাতিল করতে হলে সহায়তা নিতে হবে।", "Orders: an order can be cancelled until the store finishes preparing it (within 45 seconds of placing). Wallet payments are refunded in full to your wallet instantly. Nothing is charged on cancelled cash-on-delivery orders. After preparation, contact support for help."],
    ["রাইড: যাত্রা শুরুর আগে পর্যন্ত রাইড বাতিল করা যায়; ওয়ালেটে পেমেন্ট করা থাকলে ভাড়া সম্পূর্ণ ফেরত যায়। যাত্রা শুরুর পর বাতিল করা যায় না।", "Rides: a ride can be cancelled before the trip starts; wallet payments are fully refunded. It cannot be cancelled once the trip has started."],
    ["পার্সেল: পার্সেল সংগ্রহ হওয়ার আগে পর্যন্ত বাতিল করা যায়; ওয়ালেট পেমেন্ট সম্পূর্ণ ফেরত যায়। সংগ্রহ হওয়ার পর বাতিল করা যায় না।", "Parcels: a parcel can be cancelled before pickup; wallet payments are fully refunded. It cannot be cancelled after pickup."],
    ["ভুল, ক্ষতিগ্রস্ত বা অনুপস্থিত পণ্য পেলে ডেলিভারির পরপরই অর্ডার নম্বরসহ support@meerafoodi.xyz এ যোগাযোগ করুন। যাচাই করে ওয়ালেটে রিফান্ড বা সমমানের সমাধান দেওয়া হবে।", "If an item is wrong, damaged or missing, contact support@meerafoodi.xyz right after delivery with your order number. After verification we will issue a wallet refund or an equivalent resolution."]
  ]],
  ["delivery", "🛵", "ডেলিভারি নীতি", "Delivery policy", [
    ["দোকানের পেজে দেখানো সময় approximate — রাস্তা, আবহাওয়া ও অর্ডারের চাপ অনুযায়ী পরিবর্তিত হতে পারে। লাইভ ট্র্যাকিং পেজে বাকি সময় ও রাইডারের তথ্য দেখা যায়।", "The time shown on a store page is an estimate and may vary with traffic, weather and order load. The live tracking page shows the remaining time and rider details."],
    ["ডেলিভারির সময় রাইডারকে দেওয়া ওটিপি শেয়ার করুন। ওটিপি ছাড়া বা ভুল ঠিকানায় ডেলিভারি সম্পন্ন নাও হতে পারে।", "Share the delivery OTP with the rider on arrival. Delivery may not be completed without the OTP or at an incorrect address."],
    ["ঠিকানা পরিবর্তন করতে হলে অর্ডার প্রস্তুতির আগেই সহায়তার মাধ্যমে জানাতে হবে; অতিরিক্ত দূরত্বের ক্ষেত্রে অতিরিক্ত চার্জ প্রযোজ্য হতে পারে।", "Address changes must be requested through support before preparation; extra distance may incur additional charges."],
    ["ঢাকার বাইরের ডেলিভারি এই মুহূর্তে প্রযোজ্য নয়। নির্ধারিত এলাকার বাইরে অর্ডার নেওয়া হলে তা বাতিল ও রিফান্ড করা হবে।", "Deliveries outside Dhaka are not available at the moment. Orders outside the service areas will be cancelled and refunded."]
  ]],
  ["wallet", "👛", "ওয়ালেট, ক্যাশব্যাক ও কুপন নীতি", "Wallet, cashback & coupon policy", [
    ["নতুন অ্যাকাউন্ট খুললে ওয়ালেটে ৳১০০ স্বাগতম বোনাস যোগ হয় (একটি মোবাইল নম্বরে একবার)। ওয়ালেট ব্যালেন্স অ্যাপের ভেতরে অর্ডার, রাইড ও পার্সেলের পেমেন্টে ব্যবহার করা যায়; সরাসরি নগদ উত্তোলন করা যায় না।", "A ৳100 welcome bonus is added when you create a new account (once per mobile number). Wallet balance can be used for orders, rides and parcels inside the app; it cannot be withdrawn as cash."],
    ["Meera Wallet দিয়ে ডেলিভারি অর্ডারের পেমেন্ট করলে ডেলিভারি সম্পন্ন হওয়ার পর অর্ডারের ২% ক্যাশব্যাক ওয়ালেটে যোগ হয়। বাতিল বা রিফান্ড হওয়া অর্ডারে ক্যাশব্যাক প্রযোজ্য নয়।", "Paying for a delivery order with Meera Wallet earns 2% cashback in your wallet once the order is delivered. Cancelled or refunded orders do not earn cashback."],
    ["চলতি কুপন: MEERA20 — ২০% ছাড় সর্বোচ্চ ৳১২০ (ন্যূনতম অর্ডার ৳২৯৯); FREEDEL — ফ্রি ডেলিভারি (ন্যূনতম অর্ডার ৳৪৯৯); FLAT50 — ৳৫০ ছাড় (ন্যূনতম অর্ডার ৳৫৯৯)। শর্ত যেকোনো সময় পরিবর্তন হতে পারে।", "Current coupons: MEERA20 — 20% off up to ৳120 (min order ৳299); FREEDEL — free delivery (min order ৳499); FLAT50 — ৳50 off (min order ৳599). Terms may change at any time."]
  ]]
];
function viewPolicies() {
  var intro = '<div class="pad" style="padding-top:6px"><div class="alert alert-info"><span aria-hidden="true">' + ic("shield", "ic-sm") + '</span><div>' + MF.L("স্বচ্ছতা আমাদের প্রতিশ্রুতি। নিচে ব্যবহারের শর্ত, গোপনীয়তা, রিফান্ড, ডেলিভারি এবং ওয়ালেট-কুপন সংক্রান্ত নীতিমালা সহজ ভাষায় দেওয়া হলো। সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬।", "Transparency is our promise. Below are our terms of use, privacy, refund, delivery and wallet-coupon policies in plain language. Last updated: December 2026.") + '</div></div></div>';
  var body = POLICY_SECTIONS.map(function (sec) {
    return '<div class="card card-pad"><div class="row" style="margin-bottom:8px"><span class="party-ic">' + sec[1] + '</span><div class="h3">' + MF.esc(MF.isEn() ? sec[3] : sec[2]) + '</div></div>' +
      (MF.isEn() ? sec[4].map(function (p) { return '<p class="small muted" style="line-height:1.75;margin-top:8px">' + MF.esc(p[1]) + '</p>'; }).join("") : sec[4].map(function (p) { return '<p class="small muted" style="line-height:1.75;margin-top:8px">' + MF.esc(p[0]) + '</p>'; }).join("")) + '</div>';
  }).join("");
  var html = subbarHTML(MF.L("শর্তাবলী ও নীতিমালা", "Terms & policies"), { back: "profile" }) +
    intro + '<div class="pad" style="display:flex;flex-direction:column;gap:12px">' + body +
    '<div class="card-soft card-pad small muted" style="line-height:1.65">' + MF.L("নীতিমালা সংক্রান্ত কোনো প্রশ্ন থাকলে লিখুন: ", "Questions about these policies? Write to ") + '<b style="color:var(--ink)">support@meerafoodi.xyz</b></div></div>';
  return { html: html, plain: true };
}
