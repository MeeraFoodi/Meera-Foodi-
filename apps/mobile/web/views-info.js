/* Meera Foodi — partner applications, help, about, policies. */

/* ------------------------------- PARTNER ------------------------------ */
/* Rider & merchant partner platform — talks to the Cloudflare Worker:
 *   GET  /v1/partner/fees            transparent commission/fee schedule
 *   POST /v1/partner/media           compressed photo upload (data URL -> media id)
 *   POST /v1/partner/apply           submit / resubmit application (auto checks)
 *   GET  /v1/partner/me              own application, status, fees, products
 *   PUT  /v1/partner/account         update payout account
 *   GET  /v1/partner/earnings        ledger entries + balance
 *   GET/POST/PUT/DELETE /v1/partner/products   approved merchant catalogue
 *   POST /v1/partner/restore         re-open portal with application id + phone
 * Partner tokens are stored per partner type in localStorage ("meerafoodi.partner.v1"),
 * separate from the customer account; login on mobile remains customer-only.
 */
var PARTNER_FALLBACK_CATS = [
  { id: "food", nameBn: "খাবার / রেস্টুরেন্ট", nameEn: "Food / Restaurant", pct: 18 },
  { id: "grocery", nameBn: "গ্রোসারি / বাজার", nameEn: "Grocery / Bazaar", pct: 12 },
  { id: "toy", nameBn: "খেলনা", nameEn: "Toy", pct: 10 },
  { id: "gadget", nameBn: "গ্যাজেট / ইলেকট্রনিক্স", nameEn: "Gadget / Electronics", pct: 10 },
  { id: "fashion", nameBn: "ফ্যাশন / পোশাক", nameEn: "Fashion / Clothing", pct: 12 },
  { id: "pharmacy", nameBn: "ঔষধ / ফার্মেসি", nameEn: "Medicine / Pharmacy", pct: 10 },
  { id: "home", nameBn: "হোম ও লাইফস্টাইল", nameEn: "Home & Lifestyle", pct: 12 },
  { id: "other", nameBn: "অন্যান্য", nameEn: "Other", pct: 12 }
];
var PARTNER_VEHS = [
  ["bike", "🏍️", "মোটরসাইকেল", "Motorcycle"],
  ["bicycle", "🚲", "সাইকেল", "Bicycle"],
  ["cng", "🛺", "সিএনজি / অটো", "CNG / Auto"],
  ["car", "🚗", "কার", "Car"]
];
var PARTNER_ACCS = [["bkash", "bKash"], ["nagad", "Nagad"], ["bank", "ব্যাংক", "Bank"]];
var PARTNER_FIELDS = {
  phone: ["ফোন নম্বর", "Phone number"], fullName: ["পূর্ণ নাম", "Full name"], ownerName: ["মালিকের নাম", "Owner name"],
  shopName: ["দোকানের নাম", "Shop name"], category: ["ব্যবসার ক্যাটাগরি", "Business category"], nidNumber: ["NID নম্বর", "NID number"],
  nidFront: ["NID সামনের ছবি", "NID front photo"], nidBack: ["NID পেছনের ছবি", "NID back photo"],
  licenceNumber: ["ড্রাইভিং লাইসেন্স নম্বর", "Driving licence number"], licencePhoto: ["লাইসেন্সের ছবি", "Licence photo"],
  vehicleType: ["বাহনের ধরন", "Vehicle type"], vehicleModel: ["বাহনের মডেল", "Vehicle model"], vehicleReg: ["বাহনের রেজিস্ট্রেশন", "Vehicle registration"],
  vehiclePhoto: ["বাহনের ছবি", "Vehicle photo"], shopPhotos: ["দোকানের ছবি", "Shop photos"],
  tradeLicenceNo: ["ট্রেড লাইসেন্স নম্বর", "Trade licence number"], tradeLicencePhoto: ["ট্রেড লাইসেন্সের ছবি", "Trade licence photo"],
  selfiePhoto: ["সেলফি (ফেস যাচাই)", "Selfie (face check)"], faceReadyAt: ["ফেস যাচাইয়ের প্রস্তুত সময়", "Face verification ready time"],
  email: ["ইমেইল", "Email"], notes: ["অতিরিক্ত তথ্য", "Notes"],
  "presentAddress.areaId": ["বর্তমান এলাকা", "Present area"], "presentAddress.line": ["বর্তমান ঠিকানা", "Present address"],
  "permanentAddress.areaId": ["স্থায়ী এলাকা", "Permanent area"], "permanentAddress.line": ["স্থায়ী ঠিকানা", "Permanent address"],
  "account.method": ["পেআউট পদ্ধতি", "Payout method"], "account.name": ["অ্যাকাউন্টের নাম", "Account name"],
  "account.number": ["অ্যাকাউন্ট নম্বর", "Account number"], "account.bankName": ["ব্যাংকের নাম", "Bank name"], agreeTerms: ["শর্তাবলীতে সম্মতি", "Terms agreement"]
};
function partnerIssueText(it) {
  var lab = PARTNER_FIELDS[it.field] || [it.field, it.field];
  var code = it.code === "required" ? ["দেওয়া হয়নি বা সঠিক নয়", "missing or invalid"]
    : it.code === "invalid_phone" ? ["সঠিক ১১ সংখ্যার নম্বর দিন", "enter a valid 11-digit number"]
    : it.code === "invalid_nid" ? ["NID ১০–১৭ সংখ্যার হতে হবে", "NID must be 10–17 digits"]
    : it.code === "invalid_mobile" ? ["মোবাইল নম্বর সঠিক নয়", "invalid mobile number"]
    : it.code === "invalid_account" ? ["অ্যাকাউন্ট নম্বর সঠিক নয়", "invalid account number"]
    : it.code === "media_missing" ? ["ছবি পাওয়া যায়নি — আবার আপলোড করুন", "photo missing — upload again"]
    : [it.code, it.code];
  return MF.L(lab[0], lab[1]) + " — " + MF.L(code[0], code[1]);
}
function partnerErrText(code) {
  var M = {
    network: ["সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।", "Can't reach the server. Check your internet and try again."],
    timeout: ["সার্ভার সময়মতো সাড়া দিচ্ছে না। আবার চেষ্টা করুন।", "The server took too long. Please try again."],
    rate_limited: ["অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।", "Too many attempts. Please try again later."],
    already_applied: ["এই ফোন নম্বরে ইতিমধ্যে একটি আবেদন আছে। আবেদন নম্বর ও ফোন দিয়ে পোর্টালে ফিরে দেখুন।", "An application with this phone already exists. Restore your portal with the application number and phone."],
    nid_already_used: ["এই NID দিয়ে ইতিমধ্যে আবেদন করা হয়েছে।", "This NID has already been used for an application."],
    already_approved: ["আপনার আবেদন ইতিমধ্যে অনুমোদিত — এখন পোর্টাল দেখুন।", "Your application is already approved — view the portal."],
    invalid_token: ["সেশনের মেয়াদ শেষ। আবেদন নম্বর ও ফোন দিয়ে আবার ফিরে পান।", "Session expired. Restore access with your application number and phone."],
    invalid_image: ["ছবিটি পড়া যায়নি। অন্য ছবি বেছে নিন (JPG/PNG/WebP)।", "Couldn't read the image. Pick another (JPG/PNG/WebP)."],
    image_too_large: ["ছবিটি অনেক বড়। ছোট ছবি বেছে নিন।", "The image is too large. Choose a smaller photo."],
    payload_too_large: ["ছবিটি অনেক বড় হয়ে গেছে। আবার চেষ্টা করুন।", "The photo is too large. Please try again."],
    not_approved: ["অ্যাডমিন অনুমোদনের পরেই পণ্য যোগ করা যাবে।", "Products can be added after admin approval."],
    invalid_product: ["পণ্যের তথ্য সঠিক নয় — নাম, ক্যাটাগরি, দাম (১–১০,০০,০০০) ও ছবি দেখুন।", "Product details are invalid — check name, category, price (1–10,00,000) and image."],
    not_found: ["তথ্য পাওয়া যায়নি। আবেদন নম্বর ও নম্বর দেখে আবার চেষ্টা করুন।", "Not found. Check the application number and phone and try again."],
    not_a_merchant: ["এই সুবিধাটি শুধু দোকানদার অ্যাকাউন্টের জন্য।", "This feature is only for merchant accounts."],
    invalid_account: ["পেআউট অ্যাকাউন্টের তথ্য সঠিক নয়।", "Payout account details are invalid."],
    server_not_configured: ["সার্ভার এখনো প্রস্তুত নয়।", "The server is not configured yet."],
    server_error: ["সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।", "Server problem. Please try again shortly."],
    bad_request: ["অনুরোধটি সঠিক নয়। আবার চেষ্টা করুন।", "Bad request. Please try again."]
  };
  var m = M[code] || M.server_error;
  return MF.L(m[0], m[1]);
}
function partnerSessionAll() {
  try { var raw = localStorage.getItem("meerafoodi.partner.v1"); var o = raw ? JSON.parse(raw) : null; return (o && o.sessions) ? o : { sessions: {} }; } catch (e) { return { sessions: {} }; }
}
function partnerSessionGet(type) { var a = partnerSessionAll(); return a.sessions[type] || null; }
function partnerSessionSet(type, s) {
  var a = partnerSessionAll();
  if (s) a.sessions[type] = s; else delete a.sessions[type];
  try { localStorage.setItem("meerafoodi.partner.v1", JSON.stringify(a)); } catch (e) {}
}
function partnerApi(path, method, body, token, ms) {
  if (!window.MFAuth || typeof MFAuth.api !== "function") return Promise.resolve({ ok: false, status: 0, error: "network" });
  return MFAuth.api(path, method || "GET", body || null, ms || 15000, token || null);
}
function partnerMediaUrl(id) { return MFAuth.base() + "/v1/media/" + id; }
function partnerLocalNow() {
  var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
}
function partnerNewForm() {
  return { name: "", phone: "", email: "", nid: "", shopName: "", category: "", licenceNo: "", vehicleType: "bike", vehicleModel: "", vehicleReg: "", tradeNo: "", faceReadyAt: "", presentAreaId: null, presentLine: "", permAreaId: null, permLine: "", accMethod: "bkash", accName: "", accNumber: "", accBank: "", notes: "", agree: false };
}
var PARTNER = {
  kind: "merchant", prefilled: false, err: "", notice: "", busy: "",
  form: partnerNewForm(),
  photos: { nidFront: null, nidBack: null, selfie: null, licencePhoto: null, vehiclePhoto: null, tradeLicencePhoto: null, shop: [] },
  uploading: {},
  fees: null, feesLoading: false, feesErr: "",
  me: null, meLoading: false, meErr: "", meLoadedFor: "",
  earnings: null, earnLoading: false, earnErr: "",
  editing: false, started: false, mode: "apply",
  restore: { id: "", phone: "", busy: false, err: "" },
  accSave: "", accErr: "",
  prod: { open: false, id: null, name: "", nameBn: "", category: "", price: "", unit: "", stock: "", description: "", image: "", preview: "", uploading: false, busy: false, err: "", delId: "" },
  tone: (function () { try { return localStorage.getItem("meerafoodi.riderSound.v1") || "chime"; } catch (e) { return "chime"; } })()
};
PARTNER.tone = (function () { try { return localStorage.getItem("meerafoodi.riderSound.v1") || "chime"; } catch (e) { return "chime"; } })();

/* ------------------------- transparent fee schedule ------------------- */
function partnerCats() {
  var f = PARTNER.fees;
  if (f && f.merchant && f.merchant.categories && f.merchant.categories.length) return f.merchant.categories;
  return PARTNER_FALLBACK_CATS;
}
function partnerCatName(id) {
  var c = partnerCats().filter(function (x) { return x.id === id; })[0];
  return c ? MF.L(c.nameBn, c.nameEn) : id;
}
function partnerPct(n) { return MF.locDigits(String(Math.round(Number(n) * 100) / 100)) + "%"; }
function partnerFeesHTML(kind, fees) {
  var box = '<div class="card card-pad p-fees">';
  if (!fees) {
    box += '<div class="h3">' + MF.L("কমিশন ও চার্জের হিসাব", "Commission & charges") + '</div>';
    if (PARTNER.feesErr) box += '<div class="alert alert-err mt-2"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(partnerErrText(PARTNER.feesErr)) + '</div></div>' +
      '<button class="btn btn-sm mt-2" data-act="partner-reload-fees">' + ic("refresh", "ic-sm") + MF.L("আবার চেষ্টা করুন", "Try again") + '</button>';
    else box += '<div class="p-loading mt-2">' + MF.L("চার্জের তালিকা আনা হচ্ছে…", "Loading the fee schedule…") + '</div>';
    return box + '</div>';
  }
  var cur = kind === "rider" ? fees.rider : fees.merchant;
  box += '<div class="row-between"><div class="h3">' + MF.L("স্বচ্ছ আয়, কমিশন ও চার্জ", "Transparent earnings, commission & fees") + '</div><span class="pill pill-green">' + MF.L("লাইভ হার", "Live rates") + '</span></div>';
  box += '<div class="p-fee-rows mt-2">';
  if (kind === "rider") {
    box += '<div class="p-fee-row"><span>' + MF.L("রাইড কমিশন", "Ride commission") + '</span><b>' + partnerPct(cur.rideCommissionPct) + '</b></div>' +
      '<div class="p-fee-row"><span>' + MF.L("ডেলিভারি কমিশন", "Delivery commission") + '</span><b>' + partnerPct(cur.deliveryCommissionPct) + '</b></div>' +
      '<div class="p-fee-row"><span>' + MF.L("পার্সেল কমিশন", "Parcel commission") + '</span><b>' + partnerPct(cur.parcelCommissionPct) + '</b></div>';
  } else {
    partnerCats().forEach(function (c) {
      var use = (fees.merchant && fees.merchant.categories || []).filter(function (x) { return x.id === c.id; })[0] || c;
      box += '<div class="p-fee-row"><span>' + MF.esc(MF.L(c.nameBn, c.nameEn)) + (c.id === (PARTNER.form.category || "") ? ' <span class="mini-tag gold">' + MF.L("নির্বাচিত", "selected") + '</span>' : "") + '</span><b>' + partnerPct(use.pct) + '</b></div>';
    });
  }
  box += '<div class="p-fee-row"><span>' + MF.L("পেআউট ফি", "Payout fee") + '</span><b>' + MF.money(cur.payoutFeeBdt) + (cur.payoutFeePct ? " + " + partnerPct(cur.payoutFeePct) : "") + '</b></div>' +
    '<div class="p-fee-row"><span>' + MF.L("ন্যূনতম পেআউট", "Minimum payout") + '</span><b>' + MF.money(cur.minPayoutBdt) + '</b></div>' +
    '<div class="p-fee-row"><span>' + MF.L("পেআউটের দিন", "Payout schedule") + '</span><b style="text-align:right;max-width:62%">' + MF.esc(MF.L(cur.payoutScheduleBn, cur.payoutScheduleEn)) + '</b></div></div>';
  box += '<div class="tiny muted mt-2" style="line-height:1.6">' + MF.esc(MF.L(cur.noteBn, cur.noteEn)) + '</div>';
  return box + '</div>';
}
function partnerEnsureFees(force) {
  if (PARTNER.feesLoading) return;
  if (PARTNER.fees && !force) return;
  PARTNER.feesLoading = true; PARTNER.feesErr = ""; PARTNER.fees = null;
  partnerApi("/v1/partner/fees").then(function (r) {
    PARTNER.feesLoading = false;
    if (r && r.ok && r.fees) PARTNER.fees = r.fees; else PARTNER.feesErr = (r && r.error) || "network";
    window.__meeraRender();
  });
}

/* --------------------------- photo compression ------------------------ */
function partnerCompress(file) {
  return new Promise(function (resolve, reject) {
    if (!file || !/^image\//.test(file.type || "")) { reject(new Error("invalid_image")); return; }
    if (file.size > 15 * 1024 * 1024) { reject(new Error("image_too_large")); return; }
    var reader = new FileReader();
    reader.onerror = function () { reject(new Error("invalid_image")); };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () { reject(new Error("invalid_image")); };
      img.onload = function () {
        try {
          var maxDim = 1280, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          if (!w || !h) { reject(new Error("invalid_image")); return; }
          var scale = Math.min(1, maxDim / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale)), chh = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement("canvas");
          var ctx = canvas.getContext("2d");
          var q = 0.82, out = "", tries = 0;
          canvas.width = cw; canvas.height = chh;
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cw, chh);
          ctx.drawImage(img, 0, 0, cw, chh);
          out = canvas.toDataURL("image/jpeg", q);
          while (out.length > 590000 && tries < 10) {
            tries++;
            if (q > 0.48) q -= 0.09;
            else { cw = Math.max(320, Math.round(cw * 0.78)); chh = Math.max(240, Math.round(chh * 0.78)); canvas.width = cw; canvas.height = chh; ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cw, chh); ctx.drawImage(img, 0, 0, cw, chh); q = 0.68; }
            out = canvas.toDataURL("image/jpeg", q);
          }
          if (out.length > 620000) { reject(new Error("image_too_large")); return; }
          resolve(out);
        } catch (e) { reject(new Error("invalid_image")); }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
function partnerUploadField(field, file) {
  if (PARTNER.uploading[field]) return;
  PARTNER.uploading[field] = true; PARTNER.err = "";
  window.__meeraRender();
  partnerCompress(file).then(function (dataUrl) {
    return partnerApi("/v1/partner/media", "POST", { dataUrl: dataUrl }, null, 30000).then(function (r) {
      PARTNER.uploading[field] = false;
      if (!r || !r.ok) { PARTNER.err = partnerErrText((r && r.error) || "server_error"); MF.toast(PARTNER.err, "err"); window.__meeraRender(); return; }
      var entry = { id: r.id, preview: dataUrl };
      if (field === "shop") {
        if (PARTNER.photos.shop.length >= 4) PARTNER.photos.shop.shift();
        PARTNER.photos.shop.push(entry);
      } else { PARTNER.photos[field] = entry; }
      MF.haptic(12); window.__meeraRender();
    });
  }).catch(function (e) {
    PARTNER.uploading[field] = false;
    PARTNER.err = partnerErrText((e && e.message) || "invalid_image"); MF.toast(PARTNER.err, "err"); window.__meeraRender();
  });
}
function partnerPhotoPreview(entry) {
  if (!entry) return "";
  if (entry.preview) return entry.preview;
  return entry.id ? partnerMediaUrl(entry.id) : "";
}
function partnerUploadBox(field, label, opt) {
  opt = opt || {};
  var entry = PARTNER.photos[field];
  var busy = !!PARTNER.uploading[field];
  var prev = partnerPhotoPreview(entry);
  var body;
  if (busy) body = '<div class="p-up-busy">' + ic("clock", "ic-sm") + '<span>' + MF.L("আপলোড হচ্ছে…", "Uploading…") + '</span></div>';
  else if (prev) body = '<img src="' + MF.esc(prev) + '" alt="' + MF.esc(label) + '"><span class="p-up-ok">' + ic("check", "ic-xs") + '</span>';
  else body = '<span class="p-up-ic">' + ic("plus", "ic-lg") + '</span><span>' + MF.L("ছবি তুলুন / বাছুন", "Take / choose photo") + '</span>';
  return '<div class="p-up' + (prev ? " has" : "") + '">' +
    '<div class="p-up-label">' + MF.esc(label) + (opt.optional ? ' <span class="muted">(' + MF.L("ঐচ্ছিক", "optional") + ')</span>' : ' <span class="p-req">*</span>') + '</div>' +
    '<label class="p-up-box">' + body +
      '<input class="p-file" type="file" accept="image/*" data-change="partner-photo" data-field="' + field + '"' + (busy ? ' disabled' : '') + ' aria-label="' + MF.esc(label) + '">' +
    '</label>' +
    (prev && !busy ? '<button type="button" class="p-up-rm" data-act="partner-photo-rm" data-field="' + field + '" aria-label="' + MF.L("ছবি মুছুন", "Remove photo") + '">' + MF.L("মুছুন", "Remove") + '</button>' : '') +
    '</div>';
}
CHANGES["partner-photo"] = function (el) {
  var file = el.files && el.files[0];
  var field = el.getAttribute("data-field");
  if (!file || !field) return;
  partnerUploadField(field, file);
};
ACTS["partner-photo-rm"] = function (el) {
  var field = el.getAttribute("data-field");
  if (field === "shop" || field === "nidFront" || field === "nidBack" || field === "selfie" || field === "licencePhoto" || field === "vehiclePhoto" || field === "tradeLicencePhoto") {
    PARTNER.photos[field] = null; window.__meeraRender();
  }
};
ACTS["partner-shop-rm"] = function (el) {
  var i = Number(el.getAttribute("data-i"));
  if (i >= 0) { PARTNER.photos.shop.splice(i, 1); window.__meeraRender(); }
};

/* ------------------------- rider alert sound (Web Audio) -------------- */
var RIDER_TONES = [["chime", "🔔", "মিষ্টি চাইম", "Chime"], ["horn", "📯", "হর্ন", "Horn"], ["pulse", "🔔", "বিপ বিপ", "Beep pulse"]];
function riderAlertPlay(tone) {
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { MF.toast(MF.L("এই ডিভাইসে সাউন্ড বাজানো যাচ্ছে না।", "Sound is not available on this device."), "err"); return; }
    var ctx = riderAlertPlay.ctx || (riderAlertPlay.ctx = new AC());
    if (ctx.state === "suspended" && ctx.resume) { try { ctx.resume(); } catch (e) {} }
    var t0 = ctx.currentTime + 0.03;
    function beep(freq, start, dur, type, vol) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t0 + start);
      g.gain.linearRampToValueAtTime(vol || 0.22, t0 + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + start + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0 + start); o.stop(t0 + start + dur + 0.03);
    }
    if (tone === "horn") {
      [0, 0.34].forEach(function (s) { beep(392, s, 0.2, "sawtooth", 0.12); beep(494, s, 0.2, "sawtooth", 0.1); });
    } else if (tone === "pulse") {
      [0, 0.16, 0.32, 0.62, 0.78].forEach(function (s) { beep(880, s, 0.1, "square", 0.09); });
    } else {
      [[659.25, 0, 0.2], [783.99, 0.18, 0.2], [1046.5, 0.36, 0.32]].forEach(function (n) { beep(n[0], n[1], n[2], "sine", 0.24); });
      beep(523.25, 0.72, 0.28, "sine", 0.16);
    }
  } catch (e) { MF.toast(MF.L("সাউন্ড বাজানো যায়নি।", "Could not play the sound."), "err"); }
}
window.MFRiderAlert = { play: function (tone) { riderAlertPlay(tone || PARTNER.tone); }, tone: function () { return PARTNER.tone; } };
ACTS["rider-tone"] = function (el) {
  var v = el.getAttribute("data-v") || "chime";
  PARTNER.tone = v;
  try { localStorage.setItem("meerafoodi.riderSound.v1", v); } catch (e) {}
  riderAlertPlay(v); window.__meeraRender();
};
ACTS["rider-tone-test"] = function () { riderAlertPlay(PARTNER.tone); };

/* ------------------------------ prefill ------------------------------- */
function partnerPrefill() {
  if (PARTNER.prefilled) return;
  var u = MF.me();
  if (u) {
    var f = PARTNER.form;
    if (!f.name) f.name = u.name || "";
    if (!f.phone) f.phone = u.phone || "";
    if (!f.email && u.email) f.email = u.email;
    if (!f.accName) f.accName = u.name || "";
    if (!f.accNumber) f.accNumber = u.phone || "";
  }
  var da = MF.defaultAddress();
  if (da) {
    if (!PARTNER.form.presentAreaId) PARTNER.form.presentAreaId = da.areaId;
    if (!PARTNER.form.presentLine) PARTNER.form.presentLine = da.line;
  }
  PARTNER.prefilled = true;
}
function partnerPopulateFromApp(app) {
  var d = app.data || {}, f = partnerNewForm();
  f.name = (app.type === "rider" ? d.fullName : d.ownerName) || "";
  f.phone = d.phone ? String(d.phone).replace(/^\+880/, "0") : "";
  f.email = d.email || "";
  f.nid = d.nidNumber || "";
  f.shopName = d.shopName || "";
  f.category = d.category || "";
  f.licenceNo = d.licenceNumber || "";
  f.vehicleType = d.vehicleType || "bike";
  f.vehicleModel = d.vehicleModel || "";
  f.vehicleReg = d.vehicleReg || "";
  f.tradeNo = d.tradeLicenceNo || "";
  f.faceReadyAt = d.faceReadyAt || "";
  f.presentAreaId = d.presentAddress && d.presentAddress.areaId || null;
  f.presentLine = d.presentAddress && d.presentAddress.line || "";
  f.permAreaId = d.permanentAddress && d.permanentAddress.areaId || null;
  f.permLine = d.permanentAddress && d.permanentAddress.line || "";
  f.accMethod = d.account && d.account.method || "bkash";
  f.accName = d.account && d.account.name || "";
  f.accNumber = d.account && d.account.number || "";
  f.accBank = d.account && d.account.bankName || "";
  f.notes = d.notes || "";
  f.agree = !!d.agreeTerms;
  PARTNER.form = f;
  function ph(id) { return id ? { id: id, preview: "" } : null; }
  PARTNER.photos = {
    nidFront: ph(d.nidFront), nidBack: ph(d.nidBack), selfie: ph(d.selfiePhoto),
    licencePhoto: ph(d.licencePhoto), vehiclePhoto: ph(d.vehiclePhoto), tradeLicencePhoto: ph(d.tradeLicencePhoto),
    shop: Array.isArray(d.shopPhotos) ? d.shopPhotos.map(ph) : []
  };
  PARTNER.prefilled = true;
}

/* ------------------------------ loading ------------------------------- */
function partnerLoadMe(force) {
  var s = partnerSessionGet(PARTNER.kind);
  if (!s || !s.token) return;
  if (PARTNER.meLoading) return;
  if (PARTNER.me && PARTNER.meLoadedFor === PARTNER.kind && !force) return;
  PARTNER.meLoading = true; PARTNER.meErr = "";
  partnerApi("/v1/partner/me", "GET", null, s.token).then(function (r) {
    PARTNER.meLoading = false;
    if (r && r.ok) {
      PARTNER.me = r; PARTNER.meLoadedFor = PARTNER.kind;
      if (r.fees) PARTNER.fees = r.fees;
      PARTNER.earnings = { balance: r.ledgerBalance || 0, entries: PARTNER.earnings && PARTNER.earnings.entries || [], fees: r.fees, feesSnapshot: r.application && r.application.feesSnapshot };
      if (PARTNER.editing && r.application && r.application.status === "approved") PARTNER.editing = false;
    } else {
      PARTNER.meErr = (r && r.error) || "network";
      if (r && r.status === 401) { partnerSessionSet(PARTNER.kind, null); PARTNER.me = null; PARTNER.meLoadedFor = ""; PARTNER.mode = "restore"; }
    }
    window.__meeraRender();
  });
  partnerLoadEarnings(false);
}
function partnerLoadEarnings(force) {
  var s = partnerSessionGet(PARTNER.kind);
  if (!s || !s.token || PARTNER.earnLoading) return;
  if (PARTNER.earnings && PARTNER.earnings.entries && !force) return;
  PARTNER.earnLoading = true; PARTNER.earnErr = "";
  partnerApi("/v1/partner/earnings", "GET", null, s.token).then(function (r) {
    PARTNER.earnLoading = false;
    if (r && r.ok) { PARTNER.earnings = r; }
    else { PARTNER.earnErr = (r && r.error) || "network"; if (r && r.status === 401) { partnerSessionSet(PARTNER.kind, null); PARTNER.me = null; PARTNER.meLoadedFor = ""; PARTNER.mode = "restore"; } }
    window.__meeraRender();
  });
}

/* ------------------------------ views --------------------------------- */
function viewPartner(params, query) {
  var kind = query && query.kind === "rider" ? "rider" : "merchant";
  if (PARTNER.kind !== kind) {
    PARTNER.kind = kind; PARTNER.err = ""; PARTNER.notice = ""; PARTNER.me = null; PARTNER.meLoadedFor = ""; PARTNER.earnings = null; PARTNER.editing = false; PARTNER.started = false;
    PARTNER.prod = { open: false, id: null, name: "", nameBn: "", category: "", price: "", unit: "", stock: "", description: "", image: "", preview: "", uploading: false, busy: false, err: "", delId: "" };
    PARTNER.accSave = ""; PARTNER.accErr = "";
  }
  var u = MF.me();
  var isM = kind === "merchant";
  var head = subbarHTML(MF.L("পার্টনার পোর্টাল", "Partner portal"), { back: u ? "settings" : "home" });
  var kindChips = '<div class="opt-row" style="padding:0 0 2px"><button class="opt-btn' + (isM ? " on" : "") + '" data-act="partner-kind" data-v="merchant">🏪 ' + MF.L("দোকানদার", "Merchant") + '</button><button class="opt-btn' + (!isM ? " on" : "") + '" data-act="partner-kind" data-v="rider">🏍️ ' + MF.L("রাইডার", "Rider") + '</button></div>';
  partnerEnsureFees(false);
  var top = '<div class="pad" style="padding-top:6px">' + kindChips + '</div>';

  var session = partnerSessionGet(kind);
  if (session) {
    if (!PARTNER.me || PARTNER.meLoadedFor !== kind) {
      /* kick off loading, show spinner */
      setTimeout(function () { partnerLoadMe(false); }, 0);
      var wait = top + '<div class="pad" style="padding-top:12px"><div class="card card-pad p-loading">' + MF.L("পার্টনার তথ্য আনা হচ্ছে…", "Loading your partner account…") + '</div>';
      if (PARTNER.meErr && PARTNER.meErr !== "invalid_token") {
        wait += '<div class="card card-pad mt-2"><div class="alert alert-err"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(partnerErrText(PARTNER.meErr)) + '</div></div><button class="btn btn-primary btn-block mt-2" data-act="partner-reload">' + ic("refresh", "ic-sm") + MF.L("আবার চেষ্টা করুন", "Try again") + '</button></div>';
      }
      return { html: head + wait + '</div>', plain: true, live: function () { return "partner-wait:" + kind + ":" + PARTNER.meLoading + ":" + PARTNER.meErr; } };
    }
    if (PARTNER.editing) {
      return { html: head + top + partnerFormHTML(kind, true), plain: true, live: partnerLiveSig };
    }
    return { html: head + top + partnerPortalHTML(kind), plain: true, live: partnerLiveSig };
  }
  if (PARTNER.mode === "restore") {
    return { html: head + top + partnerRestoreHTML(kind), plain: true, live: partnerLiveSig };
  }
  if (PARTNER.started) {
    return { html: head + top + partnerFormHTML(kind, false), plain: true, live: partnerLiveSig };
  }
  return { html: head + top + partnerApplyIntroHTML(kind), plain: true, live: partnerLiveSig };
}
function partnerLiveSig() {
  var up = 0; for (var k in PARTNER.uploading) if (PARTNER.uploading[k]) up++;
  var f = PARTNER.form;
  return ["partner-state", PARTNER.kind, PARTNER.editing ? "edit" : "view", PARTNER.mode, up, PARTNER.fees ? "f" : "nf", PARTNER.me ? PARTNER.me.application.status + ":" + PARTNER.me.application.updatedAt + ":" + (PARTNER.me.products || []).length : "nm", PARTNER.earnings ? PARTNER.earnings.entries.length + ":" + PARTNER.earnings.balance : "ne", PARTNER.prod.open ? (PARTNER.prod.id || "new") + ":" + PARTNER.prod.uploading + ":" + PARTNER.prod.busy : "pc", f.presentAreaId, f.permAreaId, f.category, f.vehicleType, f.accMethod, f.agree ? 1 : 0, PARTNER.busy, PARTNER.restore.busy, PARTNER.accSave].join("|");
}

function partnerApplyIntroHTML(kind) {
  var isM = kind === "merchant";
  var u = MF.me();
  var loginNote = u ? "" : '<div class="alert alert-info mt-2"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div class="small">' + MF.L("আবেদন করতে গ্রাহক অ্যাকাউন্টে লগইন থাকা দরকার — প্রোফাইল ও ফোন নম্বর স্বয়ংক্রিয়ভাবে বসে যাবে। পার্টনার প্রোফাইল আলাদা থাকবে।", "Log in with a customer account to apply — your profile and phone number fill in automatically. Your partner profile stays separate.") + '</div></div>' +
    '<button class="btn btn-primary btn-lg btn-block mt-2" data-act="partner-login">' + ic("user", "ic-sm") + MF.L("লগইন / রেজিস্টার", "Log in / Register") + '</button>';
  var hero = '<div class="promo-hero" style="--g1:' + (isM ? "#0E5A44;--g2:#082E23" : "#B45309;--g2:#7C2D12") + '"><span class="pe">' + (isM ? "🏪" : "🏍️") + '</span><h2>' + (isM ? MF.L("নিজের দোকান অনলাইনে আনুন", "Bring your shop online") : MF.L("Meera Foodi-র সঙ্গে আয় করুন", "Earn with Meera Foodi")) + '</h2><p>' + (isM ? MF.L("খাবার, মুদি, খেলনা, গ্যাজেট, ফ্যাশন, ফার্মেসি — যেকোনো দোকান যুক্ত করুন, নিজের পণ্য ও ছবি যোগ করুন।", "Food, grocery, toys, gadgets, fashion, pharmacy — add your shop, products and photos.") : MF.L("মোটরসাইকেল, সাইকেল, সিএনজি বা কার দিয়ে রাইড, ডেলিভারি ও পার্সেল করুন — আয় ও কমিশন আগেই স্পষ্ট দেখে নিন।", "Ride, deliver and send parcels with your bike, bicycle, CNG or car — see earnings and commission upfront.")) + '</p></div>';
  var steps = '<div class="card card-pad mt-2"><div class="h3">' + MF.L("কীভাবে কাজ করে", "How it works") + '</div>' +
    '<div class="p-steps mt-2">' +
      '<div class="p-step"><b>১</b><span>' + MF.L("তথ্য, NID/লাইসেন্স, ছবি ও পেআউট অ্যাকাউন্ট দিয়ে আবেদন জমা দিন।", "Submit your details, NID/licence, photos and payout account.") + '</span></div>' +
      '<div class="p-step"><b>২</b><span>' + MF.L("স্বয়ংক্রিয় যাচাই: ফরম্যাট, ডকুমেন্ট আপলোড ও ডুপ্লিকেট ফোন/NID দেখা হয়। সেলফি ফেস ম্যাচিং আমাদের টিম ম্যানুয়ালি যাচাই করে।", "Automatic check: formats, uploaded documents and duplicate phone/NID. Selfie face matching is reviewed manually by our team.") + '</span></div>' +
      '<div class="p-step"><b>৩</b><span>' + MF.L("Meera Foodi অনুমোদন ২৪ ঘণ্টার মধ্যে (অ্যাপে ও পোর্টালে অবস্থা লাইভ দেখা যাবে)।", "Meera Foodi approval within 24 hours (live status in the app and portal).") + '</span></div>' +
      '<div class="p-step"><b>৪</b><span>' + MF.L("অনুমোদনের পর পেআউট অ্যাকাউন্ট, আয়ের লেজার" + (isM ? " ও পণ্যের ক্যাটালগ" : " ও রাইড অ্যালার্ট সাউন্ড") + " ব্যবহার করুন।", "After approval use your payout account, earnings ledger" + (isM ? " and product catalogue" : " and ride alert sound") + ".") + '</span></div>' +
    '</div></div>';
  var actions = '<div class="row mt-3" style="gap:10px;flex-wrap:wrap">' +
    '<button class="btn btn-primary btn-lg grow" data-act="partner-start"' + (u ? '' : ' disabled') + '>' + ic("edit", "ic-sm") + MF.L("নতুন আবেদন শুরু করুন", "Start new application") + '</button>' +
    '<button class="btn btn-lg" data-act="partner-restore-open">' + MF.L("আগের আবেদন ফিরে পান", "Restore my application") + '</button></div>';
  return '<div class="pad" style="padding-top:10px">' + hero + loginNote + steps + partnerFeesHTML(kind, PARTNER.fees) + actions + '</div>';
}

function partnerRestoreHTML(kind) {
  var r = PARTNER.restore;
  return '<div class="pad" style="padding-top:10px"><div class="card card-pad">' +
    '<div class="h3">' + MF.L("পোর্টালে ফিরে আসুন", "Restore your portal") + '</div>' +
    '<p class="small muted mt-1" style="line-height:1.6">' + MF.L("আগের আবেদনের নম্বর (যেমন R-AB12CD বা M-AB12CD) ও সেই সময়ের ফোন নম্বর দিন। তথ্য মিললে এই ডিভাইসে পার্টনার পোর্টাল খুলে যাবে।", "Enter your application number (e.g. R-AB12CD or M-AB12CD) and the phone number you applied with. If they match, the partner portal opens on this device.") + '</p>' +
    '<div class="form mt-2">' +
      '<div class="field"><label>' + MF.L("আবেদন নম্বর", "Application number") + '</label><div class="input-wrap">' + ic("card", "ic-sm") + '<input class="input" data-input="partner-restore" data-field="id" value="' + MF.esc(r.id) + '" maxlength="10" autocapitalize="characters" placeholder="R-AB12CD"></div></div>' +
      '<div class="field"><label>' + MF.L("রেজিস্টার্ড ফোন নম্বর", "Registered phone number") + '</label><div class="input-wrap">' + ic("phone", "ic-sm") + '<input class="input num" data-input="partner-restore" data-field="phone" value="' + MF.esc(r.phone) + '" inputmode="numeric" maxlength="16" placeholder="01XXXXXXXXX"></div></div>' +
    '</div>' +
    (r.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(r.err) + '</div></div>' : "") +
    '<button class="btn btn-primary btn-lg btn-block mt-3" data-act="partner-restore-go"' + (r.busy ? ' disabled' : '') + '>' + (r.busy ? MF.L("অপেক্ষা করুন…", "Please wait…") : ic("refresh", "ic-sm") + MF.L("পোর্টাল খুলুন", "Open portal")) + '</button>' +
    '<button class="btn btn-ghost btn-block mt-2" data-act="partner-restore-cancel">' + MF.L("← নতুন আবেদনে ফিরুন", "← Back to new application") + '</button>' +
    '</div></div>';
}
INPUTS["partner-restore"] = function (el) {
  var fl = el.getAttribute("data-field");
  var v = el.value;
  if (fl === "id") v = v.toUpperCase();
  if (fl === "phone") { v = v.replace(/[^\d+]/g, ""); if (v !== el.value) el.value = v; }
  PARTNER.restore[fl] = v;
};
ACTS["partner-restore-open"] = function () { PARTNER.mode = "restore"; PARTNER.restore.err = ""; window.__meeraRender(); };
ACTS["partner-restore-cancel"] = function () { PARTNER.mode = "apply"; window.__meeraRender(); };
ACTS["partner-restore-go"] = function () {
  var r = PARTNER.restore;
  if (r.busy) return;
  var id = String(r.id || "").trim().toUpperCase(), phone = String(r.phone || "").trim();
  if (!/^[RM]-[A-F0-9]{6}$/.test(id)) { r.err = MF.L("সঠিক আবেদন নম্বর লিখুন (যেমন R-AB12CD)।", "Enter a valid application number (e.g. R-AB12CD)."); window.__meeraRender(); return; }
  if (!MF.validPhone(phone)) { r.err = MF.L("সঠিক ১১ সংখ্যার ফোন নম্বর দিন।", "Enter a valid 11-digit phone number."); window.__meeraRender(); return; }
  r.busy = true; r.err = "";
  window.__meeraRender();
  partnerApi("/v1/partner/restore", "POST", { id: id, phone: phone }).then(function (res) {
    r.busy = false;
    if (!res || !res.ok) { r.err = partnerErrText((res && res.error) || "not_found"); window.__meeraRender(); return; }
    var typ = res.application && res.application.type === "rider" ? "rider" : "merchant";
    partnerSessionSet(typ, { token: res.token, id: res.application.id });
    if (PARTNER.kind !== typ) { PARTNER.kind = typ; }
    PARTNER.me = null; PARTNER.meLoadedFor = ""; PARTNER.earnings = null; PARTNER.editing = false; PARTNER.started = false; PARTNER.mode = "apply";
    PARTNER.restore = { id: "", phone: "", busy: false, err: "" };
    MF.haptic(20); MF.toast(MF.L("পোর্টাল খুলে গেছে", "Portal opened"), "ok");
    MF.navigate("partner?kind=" + typ, true);
    window.__meeraRender();
  });
};

/* --------------------------- application form ------------------------- */
function partnerFormHTML(kind, editing) {
  var isM = kind === "merchant";
  var f = PARTNER.form;
  var u = MF.me();
  if (!u && !editing) return partnerApplyIntroHTML(kind);
  var cats = partnerCats();
  var html = '<div class="pad" style="padding-top:10px;display:flex;flex-direction:column;gap:12px">';
  if (editing) {
    var app = PARTNER.me && PARTNER.me.application;
    var st = app ? app.status : "needs_info";
    html += '<div class="card card-pad"><div class="row-between"><div class="h3">' + MF.L("তথ্য ঠিক করে আবার জমা দিন", "Correct and resubmit") + '</div><span class="pill ' + (st === "rejected" ? "pill-red" : "pill-amber") + '">' + (st === "rejected" ? MF.L("প্রত্যাখ্যাত", "Rejected") : MF.L("তথ্য বাকি", "Needs info")) + '</span></div>' +
      (app && app.reviewNote ? '<div class="alert alert-info mt-2"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + MF.L("রিভিউ নোট: ", "Review note: ") + MF.esc(app.reviewNote) + '</div></div>' : "") +
      (app && app.issues && app.issues.length ? '<div class="alert alert-err mt-2"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div><b>' + MF.L("যা ঠিক করতে হবে:", "What to fix:") + '</b><br>' + app.issues.map(function (it) { return "• " + MF.esc(partnerIssueText(it)); }).join("<br>") + '</div></div>' : "") +
      '<button class="btn btn-sm mt-2" data-act="partner-edit-cancel">' + MF.L("← পোর্টালে ফিরুন", "← Back to portal") + '</button></div>';
  }
  /* 1. basic */
  html += '<div class="card card-pad"><div class="p-sec-title">' + ic("user", "ic-sm") + ' ' + MF.L("১. ব্যক্তিগত তথ্য", "1. Personal details") + '</div><div class="form">' +
    '<div class="field"><label>' + MF.L(isM ? "মালিকের পূর্ণ নাম" : "পূর্ণ নাম", isM ? "Owner's full name" : "Full name") + ' *</label><div class="input-wrap">' + ic("user", "ic-sm") + '<input class="input" data-input="partner" data-field="name" value="' + MF.esc(f.name) + '" maxlength="60" placeholder="' + MF.L("আপনার নাম", "Your name") + '"></div></div>' +
    '<div class="field"><label>' + MF.L("মোবাইল নম্বর", "Mobile number") + ' *</label><div class="input-wrap">' + ic("phone", "ic-sm") + '<input class="input num" data-input="partner" data-field="phone" value="' + MF.esc(f.phone) + '" inputmode="numeric" maxlength="16" placeholder="01XXXXXXXXX"></div></div>' +
    '<div class="field"><label>' + MF.L("NID নম্বর (১০–১৭ সংখ্যা)", "NID number (10–17 digits)") + ' *</label><div class="input-wrap">' + ic("card", "ic-sm") + '<input class="input num" data-input="partner" data-field="nid" value="' + MF.esc(f.nid) + '" inputmode="numeric" maxlength="17" placeholder="1990123456789"></div></div>' +
    '<div class="field"><label>' + MF.L("ইমেইল (ঐচ্ছিক)", "Email (optional)") + '</label><div class="input-wrap">' + ic("mail", "ic-sm") + '<input class="input" data-input="partner" data-field="email" value="' + MF.esc(f.email) + '" inputmode="email" maxlength="120" placeholder="name@gmail.com"></div></div>';
  if (isM) {
    html += '<div class="field"><label>' + MF.L("দোকানের নাম", "Shop name") + ' *</label><div class="input-wrap">' + ic("store", "ic-sm") + '<input class="input" data-input="partner" data-field="shopName" value="' + MF.esc(f.shopName) + '" maxlength="60" placeholder="' + MF.L("যেমন: রহিমা স্টোর", "e.g. Rahima Store") + '"></div></div>' +
      '<div class="field"><label>' + MF.L("দোকানের ক্যাটাগরি", "Shop category") + ' *</label><div class="chips">' + cats.map(function (c) { return '<button type="button" class="chip' + (f.category === c.id ? " on" : "") + '" data-act="partner-cat" data-v="' + MF.esc(c.id) + '">' + MF.esc(MF.L(c.nameBn, c.nameEn)) + '</button>'; }).join("") + '</div></div>' +
      '<div class="field"><label>' + MF.L("ট্রেড লাইসেন্স নম্বর (ঐচ্ছিক)", "Trade licence number (optional)") + '</label><div class="input-wrap">' + ic("card", "ic-sm") + '<input class="input" data-input="partner" data-field="tradeNo" value="' + MF.esc(f.tradeNo) + '" maxlength="40" placeholder="TR-123456"></div></div>';
  } else {
    html += '<div class="field"><label>' + MF.L("বাহনের ধরন", "Vehicle type") + ' *</label><div class="chips">' + PARTNER_VEHS.map(function (c) { return '<button type="button" class="chip' + (f.vehicleType === c[0] ? " on" : "") + '" data-act="partner-veh" data-v="' + c[0] + '">' + c[1] + ' ' + MF.esc(MF.L(c[2], c[3])) + '</button>'; }).join("") + '</div></div>' +
      '<div class="field"><label>' + MF.L("ড্রাইভিং লাইসেন্স নম্বর", "Driving licence number") + ' *</label><div class="input-wrap">' + ic("card", "ic-sm") + '<input class="input" data-input="partner" data-field="licenceNo" value="' + MF.esc(f.licenceNo) + '" maxlength="30" placeholder="DK-123456"></div></div>' +
      '<div class="field"><label>' + MF.L("বাহনের মডেল", "Vehicle model") + ' *</label><div class="input-wrap">' + ic("bike", "ic-sm") + '<input class="input" data-input="partner" data-field="vehicleModel" value="' + MF.esc(f.vehicleModel) + '" maxlength="40" placeholder="' + MF.L("যেমন: বাজাজ পালসার ১৫০", "e.g. Bajaj Pulsar 150") + '"></div></div>' +
      '<div class="field"><label>' + MF.L("রেজিস্ট্রেশন নম্বর", "Registration number") + ' *</label><div class="input-wrap">' + ic("card", "ic-sm") + '<input class="input" data-input="partner" data-field="vehicleReg" value="' + MF.esc(f.vehicleReg) + '" maxlength="24" placeholder="ঢাকা মেট্রো-হ-১২-৩৪৫৬"></div></div>';
  }
  html += '</div></div>';

  /* 2. documents + photos */
  html += '<div class="card card-pad"><div class="p-sec-title">' + ic("camera", "ic-sm") + ' ' + MF.L("২. ডকুমেন্ট ও ছবি", "2. Documents & photos") + '</div>' +
    '<p class="tiny muted" style="line-height:1.6;margin-bottom:8px">' + MF.L("ছবি ফোন থেকেই ছোট (সর্বোচ্চ ৪৫০ KB) করে সার্ভারে আপলোড হয়। স্পষ্ট আলোতে মূল কাগজ/বাহন/দোকানের ছবি তুলুন।", "Photos are compressed on your phone (max 450 KB) and uploaded to the server. Take clear, well-lit photos of the original documents/vehicle/shop.") + '</p>' +
    '<div class="p-up-grid">' +
      partnerUploadBox("nidFront", MF.L("NID সামনের দিক", "NID front")) +
      partnerUploadBox("nidBack", MF.L("NID পেছনের দিক", "NID back")) +
      (isM ? partnerUploadBox("tradeLicencePhoto", MF.L("ট্রেড লাইসেন্সের ছবি", "Trade licence photo"), { optional: true })
            : partnerUploadBox("licencePhoto", MF.L("ড্রাইভিং লাইসেন্সের ছবি", "Driving licence photo")) + partnerUploadBox("vehiclePhoto", MF.L("বাহনের ছবি", "Vehicle photo"))) +
      partnerUploadBox("selfie", MF.L("সেলফি (ফেস যাচাই)", "Selfie (face check)")) +
    '</div>';
  if (isM) {
    html += '<div class="p-sub-title">' + MF.L("দোকানের ছবি (কমপক্ষে ১, সর্বোচ্চ ৪)", "Shop photos (at least 1, up to 4)") + ' *</div><div class="p-shop-grid">';
    PARTNER.photos.shop.forEach(function (s, i) {
      html += '<div class="p-shop-item"><img src="' + MF.esc(partnerPhotoPreview(s)) + '" alt="' + MF.esc(MF.L("দোকানের ছবি ", "Shop photo ") + (i + 1)) + '"><button type="button" data-act="partner-shop-rm" data-i="' + i + '" aria-label="' + MF.L("ছবি মুছুন", "Remove photo") + '">×</button></div>';
    });
    if (PARTNER.photos.shop.length < 4) html += '<div class="p-shop-add">' + partnerUploadBox("shop", MF.L("ছবি যোগ করুন", "Add photo")) + '</div>';
    html += '</div>';
  }
  html += '<div class="p-face mt-2"><div class="box-ic">' + ic("shield", "ic-sm") + '</div><div class="grow"><b>' + MF.L("ফেস যাচাইয়ের প্রস্তুত সময়", "Face verification ready time") + ' *</b><div class="tiny muted" style="line-height:1.55;margin:2px 0 6px">' + MF.L("সেলফি যাচাই ও ভিডিও কলে ফেস মিলানোর জন্য আপনি কখন প্রস্তুত থাকবেন সেই সময় দিন। ফেস ম্যাচিং স্বয়ংক্রিয় নয় — আমাদের টিম ম্যানুয়ালি যাচাই করবে।", "Tell us when you will be ready for the selfie check and a face-match video call. Face matching is not automatic — our team reviews it manually.") + '</div>' +
    '<input class="input" type="datetime-local" data-input="partner" data-field="faceReadyAt" value="' + MF.esc(f.faceReadyAt) + '" min="' + partnerLocalNow() + '"></div></div>';
  html += '</div>';

  /* 3. addresses */
  html += '<div class="card card-pad"><div class="p-sec-title">' + ic("pin", "ic-sm") + ' ' + MF.L("৩. বর্তমান ও স্থায়ী ঠিকানা", "3. Present & permanent address") + '</div><div class="form">' +
    '<div class="field"><label>' + MF.L("বর্তমান এলাকা", "Present area") + ' *</label><button type="button" class="select-btn' + (f.presentAreaId ? "" : " placeholder") + '" data-act="partner-area" data-which="present">' + ic("pin", "ic-sm") + '<span class="grow">' + MF.esc(f.presentAreaId ? MF.areaName(f.presentAreaId) + ", " + MF.L("ঢাকা", "Dhaka") : MF.L("এলাকা বেছে নিন", "Choose area")) + '</span>' + ic("down", "ic-sm") + '</button></div>' +
    '<div class="field"><label>' + MF.L("বর্তমান সম্পূর্ণ ঠিকানা", "Full present address") + ' *</label><textarea class="textarea" data-input="partner" data-field="presentLine" maxlength="180" placeholder="' + MF.L("বাসা/দোকান নম্বর, রোড, ফ্ল্যাট/ফ্লোর…", "House/shop no., road, floor…") + '">' + MF.esc(f.presentLine) + '</textarea></div>' +
    '<button type="button" class="btn btn-sm" data-act="partner-addr-copy">' + ic("copy", "ic-sm") + MF.L("স্থায়ী ঠিকানা = বর্তমান ঠিকানা", "Permanent address = present address") + '</button>' +
    '<div class="field"><label>' + MF.L("স্থায়ী এলাকা", "Permanent area") + ' *</label><button type="button" class="select-btn' + (f.permAreaId ? "" : " placeholder") + '" data-act="partner-area" data-which="perm">' + ic("pin", "ic-sm") + '<span class="grow">' + MF.esc(f.permAreaId ? MF.areaName(f.permAreaId) + ", " + MF.L("ঢাকা", "Dhaka") : MF.L("এলাকা বেছে নিন", "Choose area")) + '</span>' + ic("down", "ic-sm") + '</button></div>' +
    '<div class="field"><label>' + MF.L("স্থায়ী সম্পূর্ণ ঠিকানা", "Full permanent address") + ' *</label><textarea class="textarea" data-input="partner" data-field="permLine" maxlength="180" placeholder="' + MF.L("গ্রাম/বাসা, ডাকঘর, উপজেলা, জেলা…", "Village/house, post office, upazila, district…") + '">' + MF.esc(f.permLine) + '</textarea></div>' +
    '</div></div>';

  /* 4. payout account */
  html += '<div class="card card-pad"><div class="p-sec-title">' + ic("wallet", "ic-sm") + ' ' + MF.L("৪. পেআউট অ্যাকাউন্ট (টাকা পাঠানোর ঠিকানা)", "4. Payout account (where we send your money)") + '</div>' +
    '<div class="chips" style="margin-bottom:10px">' + PARTNER_ACCS.map(function (a) { return '<button type="button" class="chip' + (f.accMethod === a[0] ? " on" : "") + '" data-act="partner-acc-method" data-v="' + a[0] + '">' + MF.esc(MF.L(a[1], a[2] || a[1])) + '</button>'; }).join("") + '</div><div class="form">' +
    '<div class="field"><label>' + MF.L("অ্যাকাউন্টের নাম", "Account holder name") + ' *</label><div class="input-wrap">' + ic("user", "ic-sm") + '<input class="input" data-input="partner" data-field="accName" value="' + MF.esc(f.accName) + '" maxlength="60" placeholder="' + MF.L("নাম যেভাবে অ্যাকাউন্টে আছে", "Name as on the account") + '"></div></div>' +
    (f.accMethod === "bank"
      ? '<div class="field"><label>' + MF.L("ব্যাংকের নাম", "Bank name") + ' *</label><div class="input-wrap">' + ic("wallet", "ic-sm") + '<input class="input" data-input="partner" data-field="accBank" value="' + MF.esc(f.accBank) + '" maxlength="60" placeholder="' + MF.L("যেমন: সোনালী ব্যাংক", "e.g. Sonali Bank") + '"></div></div>' +
        '<div class="field"><label>' + MF.L("ব্যাংক অ্যাকাউন্ট নম্বর (৮–২০ সংখ্যা)", "Bank account number (8–20 digits)") + ' *</label><div class="input-wrap">' + ic("card", "ic-sm") + '<input class="input num" data-input="partner" data-field="accNumber" value="' + MF.esc(f.accNumber) + '" inputmode="numeric" maxlength="20" placeholder="1234567890123"></div></div>'
      : '<div class="field"><label>' + MF.L((f.accMethod === "nagad" ? "Nagad" : "bKash") + " নম্বর", (f.accMethod === "nagad" ? "Nagad" : "bKash") + " number") + ' *</label><div class="input-wrap">' + ic("phone", "ic-sm") + '<input class="input num" data-input="partner" data-field="accNumber" value="' + MF.esc(f.accNumber) + '" inputmode="numeric" maxlength="16" placeholder="01XXXXXXXXX"></div></div>') +
    '</div><div class="tiny muted" style="line-height:1.55;margin-top:6px">' + MF.L("পেআউটের দিন, ফি ও ন্যূনতম সীমা উপরের চার্জ তালিকায় দেখা যায়। অ্যাকাউন্টের মালিকের নাম আপনার নামের সঙ্গে মিল থাকা উচিত।", "Payout days, fees and minimum limits are shown in the transparent fee schedule above. The account holder name should match your name.") + '</div></div>';

  /* 5. notes + agree */
  html += '<div class="card card-pad"><div class="p-sec-title">' + ic("info", "ic-sm") + ' ' + MF.L("৫. অতিরিক্ত তথ্য ও সম্মতি", "5. Extra details & consent") + '</div><div class="form">' +
    '<div class="field"><label>' + MF.L("অতিরিক্ত তথ্য (ঐচ্ছিক)", "Additional details (optional)") + '</label><textarea class="textarea" data-input="partner" data-field="notes" maxlength="300" placeholder="' + MF.L(isM ? "যেমন: খোলা থাকার সময়, কোন কোন পণ্য বিক্রি করেন…" : "যেমন: অভিজ্ঞতা, কাজের সময়…", isM ? "e.g. opening hours, what you sell…" : "e.g. experience, working hours…") + '">' + MF.esc(f.notes) + '</textarea></div>' +
    '<label class="p-check"><input type="checkbox" data-change="partner-agree"' + (f.agree ? ' checked' : '') + '><span>' + MF.L("আমি নিশ্চিত করছি উপরের তথ্য ও ছবি সত্য এবং উপরের কমিশন/চার্জের তালিকা মেনে নিচ্ছি। মিথ্যা তথ্য দিলে আবেদন বাতিল হতে পারে।", "I confirm the details and photos are true and I accept the commission/fee schedule shown above. False information may lead to rejection.") + '</span></label>' +
    '</div></div>';

  html += partnerFeesHTML(kind, PARTNER.fees);

  if (PARTNER.err) html += '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(PARTNER.err) + '</div></div>';
  html += '<button class="btn btn-primary btn-lg btn-block" data-act="partner-submit"' + (PARTNER.busy ? ' disabled' : '') + '>' + ic("check", "ic-sm") + (PARTNER.busy === "submit" ? MF.L("যাচাই ও জমা হচ্ছে…", "Checking & submitting…") : editing ? MF.L("সংশোধিত আবেদন জমা দিন", "Submit corrected application") : MF.L("আবেদন জমা দিন", "Submit application")) + '</button>' +
    '<div class="hint center">' + MF.L("জমা দিলে স্বয়ংক্রিয় যাচাই হবে; সব ঠিক থাকলে Meera Foodi ২৪ ঘণ্টার মধ্যে অনুমোদন/সিদ্ধান্ত জানাবে। অনুমোদনের আগে পণ্য যোগ বা কাজ শুরু করা যাবে না।", "On submit, automatic checks run; if all is well Meera Foodi approves or decides within 24 hours. Products or work start only after approval.") + '</div></div>';
  return html;
}

/* ------------------------------ portal -------------------------------- */
function partnerStatusPill(status) {
  var map = {
    pending_review: ["পর্যালোচনার অপেক্ষায়", "Pending review", "pill-amber"],
    needs_info: ["তথ্য বাকি", "Needs info", "pill-red"],
    approved: ["অনুমোদিত", "Approved", "pill-green"],
    rejected: ["প্রত্যাখ্যাত", "Rejected", "pill-red"]
  };
  var m = map[status] || [status, status, "pill-amber"];
  return '<span class="pill ' + m[2] + '">' + MF.esc(MF.L(m[0], m[1])) + '</span>';
}
function partnerPortalHTML(kind) {
  var isM = kind === "merchant";
  var me = PARTNER.me, app = me.application, d = app.data || {}, f = PARTNER.form;
  var fees = PARTNER.fees || me.fees;
  var html = '<div class="pad" style="padding-top:10px;display:flex;flex-direction:column;gap:12px">';

  /* status card */
  html += '<div class="card card-pad"><div class="row-between" style="align-items:flex-start"><div><div class="tiny muted" style="font-family:var(--font-d);letter-spacing:.06em">' + MF.L(isM ? "দোকানদার পার্টনার" : "রাইডার পার্টনার", isM ? "MERCHANT PARTNER" : "RIDER PARTNER") + '</div><div class="h2" style="margin-top:2px">#' + MF.esc(app.id) + '</div></div>' + partnerStatusPill(app.status) + '</div>' +
    '<div class="p-kv mt-2"><div><span>' + MF.L("জমা", "Submitted") + '</span><b>' + MF.esc(MF.fmtWhen(app.submittedAt)) + '</b></div>' +
    (app.status === "pending_review" && app.reviewDueAt ? '<div><span>' + MF.L("২৪ ঘণ্টার সময়সীমা", "24 h deadline") + '</span><b>' + MF.esc(MF.fmtWhen(app.reviewDueAt)) + '</b></div>' : "") +
    '<div><span>' + MF.L("স্বয়ংক্রিয় যাচাই", "Automatic check") + '</span><b>' + (app.autoVerified ? MF.L("পাস", "Passed") : MF.L("বাকি আছে", "Issues pending")) + '</b></div>' +
    '<div><span>' + MF.L("ফেস যাচাই", "Face check") + '</span><b>' + MF.L("ম্যানুয়াল রিভিউ", "Manual review") + (d.faceReadyAt ? " · " + MF.esc(String(d.faceReadyAt).replace("T", " ")) : "") + '</b></div></div>';
  if (app.status === "pending_review") html += '<div class="alert alert-info mt-2"><span aria-hidden="true">' + ic("clock", "ic-sm") + '</span><div class="small">' + MF.L("আপনার আবেদন যাচাই শেষ — Meera Foodi টিম ২৪ ঘণ্টার মধ্যে অনুমোদন বা সিদ্ধান্ত জানাবে।", "Your automatic checks passed — the Meera Foodi team will approve or decide within 24 hours.") + '</div></div>';
  if (app.status === "approved") html += '<div class="alert alert-info mt-2" style="background:rgba(8,61,46,.08);border-color:rgba(8,61,46,.2)"><span aria-hidden="true">' + ic("check", "ic-sm") + '</span><div class="small">' + MF.L("অভিনন্দন! আপনি অনুমোদিত। নিচের পেআউট অ্যাকাউন্ট, আয়ের হিসাব" + (isM ? " ও পণ্য যোগ করুন।" : " ও রাইড অ্যালার্ট সাউন্ড ব্যবহার করুন।"), "Congratulations! You are approved. Use your payout account, earnings" + (isM ? " and add products below." : " and ride alert sound below.")) + '</div></div>';
  if (app.reviewNote) html += '<div class="alert alert-info mt-2"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div class="small"><b>' + MF.L("টিমের নোট: ", "Team note: ") + '</b>' + MF.esc(app.reviewNote) + '</div></div>';
  if (app.issues && app.issues.length) html += '<div class="alert alert-err mt-2"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div class="small"><b>' + MF.L("যা ঠিক করতে হবে:", "To fix:") + '</b><br>' + app.issues.map(function (it) { return "• " + MF.esc(partnerIssueText(it)); }).join("<br>") + '</div></div>';
  if (app.status === "needs_info" || app.status === "rejected") html += '<button class="btn btn-primary btn-block mt-2" data-act="partner-edit-start">' + ic("edit", "ic-sm") + MF.L("তথ্য ঠিক করে আবার জমা দিন", "Correct & resubmit") + '</button>';
  html += '<div class="row mt-2" style="gap:8px"><button class="btn btn-sm grow" data-act="partner-refresh">' + ic("refresh", "ic-sm") + MF.L("রিফ্রেশ", "Refresh") + '</button>' +
    '<button class="btn btn-sm" data-act="partner-signout">' + ic("logout", "ic-sm") + MF.L("পোর্টাল থেকে বেরোন", "Exit portal") + '</button></div></div>';

  /* rider sound (only riders) */
  if (!isM) {
    var tone = PARTNER.tone;
    html += '<div class="card card-pad"><div class="p-sec-title">' + ic("bell", "ic-sm") + ' ' + MF.L("নতুন রাইডের সাউন্ড", "Incoming ride sound") + '</div>' +
      '<p class="tiny muted" style="line-height:1.6;margin-bottom:8px">' + MF.L("রাইড অ্যাসাইন হলে ফোনে এই সাউন্ড বাজবে। নিচ থেকে সাউন্ড বেছে সঙ্গে সঙ্গে শুনে নিন — পছন্দের সাউন্ড এই ডিভাইসে সেভ থাকবে।", "When a ride is assigned this sound plays on your phone. Pick and preview a sound below — your choice is saved on this device.") + '</p>' +
      '<div class="chips">' + RIDER_TONES.map(function (t) { return '<button type="button" class="chip' + (tone === t[0] ? " on" : "") + '" data-act="rider-tone" data-v="' + t[0] + '">' + t[1] + ' ' + MF.esc(MF.L(t[2], t[3])) + '</button>'; }).join("") + '</div>' +
      '<button class="btn btn-block mt-2" data-act="rider-tone-test">' + ic("bell", "ic-sm") + MF.L("সাউন্ড শুনুন", "Play sound") + '</button>' +
      '<div class="tiny muted mt-2" style="line-height:1.55">' + MF.L("নোট: রাইড ও অর্ডার এখনো এই ডিভাইসে চলে; সার্ভার থেকে রাইড ডিসপ্যাচ চালু হওয়ার পর নতুন রাইড এলে অ্যাপ খোলা থাক অবস্থায় এই সাউন্ড বাজবে।", "Note: rides and orders currently run on-device; once server-side ride dispatch is enabled, this sound will play for new rides while the app is open.") + '</div></div>';
  }

  /* fee snapshot */
  html += '<div class="card card-pad"><div class="p-sec-title">' + ic("shield", "ic-sm") + ' ' + MF.L("আপনার আবেদনের সময়ের কমিশন ও চার্জ", "Commission & fees at the time of your application") + '</div>' +
    partnerFeesSnapshotHTML(kind, app.feesSnapshot || fees) + '</div>';

  /* payout account */
  html += '<div class="card card-pad"><div class="p-sec-title">' + ic("wallet", "ic-sm") + ' ' + MF.L("পেআউট অ্যাকাউন্ট", "Payout account") + '</div>' +
    '<div class="p-kv mt-1"><div><span>' + MF.L("পদ্ধতি", "Method") + '</span><b>' + MF.esc(String(d.account && d.account.method || "").toUpperCase()) + '</b></div><div><span>' + MF.L("নাম", "Name") + '</span><b>' + MF.esc(d.account && d.account.name || "") + '</b></div><div><span>' + MF.L("নম্বর", "Number") + '</span><b>' + MF.esc(d.account && d.account.number || "") + '</b></div>' + (d.account && d.account.bankName ? '<div><span>' + MF.L("ব্যাংক", "Bank") + '</span><b>' + MF.esc(d.account.bankName) + '</b></div>' : "") + '</div>' +
    '<div class="chips" style="margin:10px 0">' + PARTNER_ACCS.map(function (a) { return '<button type="button" class="chip' + (f.accMethod === a[0] ? " on" : "") + '" data-act="partner-acc-method" data-v="' + a[0] + '">' + MF.esc(MF.L(a[1], a[2] || a[1])) + '</button>'; }).join("") + '</div><div class="form">' +
    '<div class="field"><label>' + MF.L("অ্যাকাউন্টের নাম", "Account holder name") + '</label><div class="input-wrap">' + ic("user", "ic-sm") + '<input class="input" data-input="partner" data-field="accName" value="' + MF.esc(f.accName) + '" maxlength="60"></div></div>' +
    (f.accMethod === "bank" ? '<div class="field"><label>' + MF.L("ব্যাংকের নাম", "Bank name") + '</label><div class="input-wrap">' + ic("wallet", "ic-sm") + '<input class="input" data-input="partner" data-field="accBank" value="' + MF.esc(f.accBank) + '" maxlength="60"></div></div>' : "") +
    '<div class="field"><label>' + MF.L(f.accMethod === "bank" ? "ব্যাংক অ্যাকাউন্ট নম্বর" : "মোবাইল ব্যাংকিং নম্বর", f.accMethod === "bank" ? "Bank account number" : "Mobile banking number") + '</label><div class="input-wrap">' + ic("phone", "ic-sm") + '<input class="input num" data-input="partner" data-field="accNumber" value="' + MF.esc(f.accNumber) + '" inputmode="numeric" maxlength="20"></div></div></div>' +
    (PARTNER.accErr ? '<div class="alert alert-err mt-2"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(PARTNER.accErr) + '</div></div>' : "") +
    (PARTNER.accSave ? '<div class="alert alert-info mt-2" style="background:rgba(8,61,46,.08);border-color:rgba(8,61,46,.2)"><span aria-hidden="true">' + ic("check", "ic-sm") + '</span><div>' + MF.esc(PARTNER.accSave) + '</div></div>' : "") +
    '<button class="btn btn-primary btn-block mt-2" data-act="partner-acc-save">' + ic("check", "ic-sm") + MF.L("পেআউট অ্যাকাউন্ট সেভ করুন", "Save payout account") + '</button></div>';

  /* earnings */
  var en = PARTNER.earnings;
  html += '<div class="card card-pad"><div class="row-between"><div class="p-sec-title">' + ic("wallet", "ic-sm") + ' ' + MF.L("আয় ও লেজার", "Earnings & ledger") + '</div><button class="btn btn-sm" data-act="partner-earn-refresh">' + ic("refresh", "ic-sm") + '</button></div>';
  if (!en || (PARTNER.earnLoading && !en.entries)) html += '<div class="p-loading mt-2">' + MF.L("আয়ের হিসাব আনা হচ্ছে…", "Loading earnings…") + '</div>';
  else {
    if (PARTNER.earnErr) html += '<div class="alert alert-err mt-2"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(partnerErrText(PARTNER.earnErr)) + '</div></div>';
    html += '<div class="p-bal mt-2"><span>' + MF.L("বর্তমান ব্যালেন্স", "Current balance") + '</span><b>' + MF.money(en.balance || 0) + '</b></div>';
    if (!en.entries || !en.entries.length) html += '<div class="tiny muted mt-2">' + MF.L("এখনো কোনো লেনদেন নেই। অর্ডার/রাইডের আয় ও পেআউট হলে এখানে লাইভ দেখা যাবে।", "No transactions yet. Order/ride earnings and payouts will appear here live.") + '</div>';
    else html += '<div class="p-led">' + en.entries.map(function (e) {
      var pos = Number(e.amount) >= 0;
      return '<div class="p-led-row"><div class="grow"><div class="p-led-title">' + MF.esc(e.title || e.type) + '</div><div class="tiny muted">' + MF.esc([MF.fmtWhen(e.at), e.type, e.ref].filter(Boolean).join(" · ")) + '</div></div><b class="' + (pos ? "pos" : "neg") + '">' + (pos ? "+" : "−") + MF.money(Math.abs(Number(e.amount) || 0)) + '</b></div>';
    }).join("") + '</div>';
  }
  html += '</div>';

  /* products (approved merchants) */
  if (isM) html += partnerProductsHTML();
  return html + '</div>';
}
function partnerFeesSnapshotHTML(kind, fees) {
  if (!fees) return '<div class="tiny muted">—</div>';
  var cur = kind === "rider" ? fees.rider : fees.merchant;
  if (!cur) return '<div class="tiny muted">—</div>';
  var rows = '<div class="p-fee-rows">';
  if (kind === "rider") {
    rows += '<div class="p-fee-row"><span>' + MF.L("রাইড কমিশন", "Ride commission") + '</span><b>' + partnerPct(cur.rideCommissionPct) + '</b></div>' +
      '<div class="p-fee-row"><span>' + MF.L("ডেলিভারি কমিশন", "Delivery commission") + '</span><b>' + partnerPct(cur.deliveryCommissionPct) + '</b></div>' +
      '<div class="p-fee-row"><span>' + MF.L("পার্সেল কমিশন", "Parcel commission") + '</span><b>' + partnerPct(cur.parcelCommissionPct) + '</b></div>';
  } else {
    (cur.categories || []).forEach(function (c) { rows += '<div class="p-fee-row"><span>' + MF.esc(MF.L(c.nameBn, c.nameEn)) + '</span><b>' + partnerPct(c.pct) + '</b></div>'; });
  }
  rows += '<div class="p-fee-row"><span>' + MF.L("পেআউট ফি", "Payout fee") + '</span><b>' + MF.money(cur.payoutFeeBdt) + (cur.payoutFeePct ? " + " + partnerPct(cur.payoutFeePct) : "") + '</b></div>' +
    '<div class="p-fee-row"><span>' + MF.L("ন্যূনতম পেআউট", "Minimum payout") + '</span><b>' + MF.money(cur.minPayoutBdt) + '</b></div>' +
    '<div class="p-fee-row"><span>' + MF.L("পেউটের দিন", "Payout schedule").replace("পেউটের", "পেআউটের") + '</span><b style="text-align:right;max-width:62%">' + MF.esc(MF.L(cur.payoutScheduleBn, cur.payoutScheduleEn)) + '</b></div></div>';
  return rows + '<div class="tiny muted mt-2" style="line-height:1.55">' + MF.esc(MF.L(cur.noteBn, cur.noteEn)) + '</div>';
}

/* ------------------------------ products ------------------------------ */
function partnerProductsHTML() {
  var me = PARTNER.me;
  var app = me.application;
  var prods = me.products || [];
  var p = PARTNER.prod;
  var html = '<div class="card card-pad"><div class="row-between"><div class="p-sec-title">' + ic("store", "ic-sm") + ' ' + MF.L("আমার দোকানের পণ্য (" + prods.length + ")", "My shop products (" + prods.length + ")") + '</div>' +
    (app.status === "approved" ? '<button class="btn btn-sm btn-primary" data-act="partner-prod-new">' + ic("plus", "ic-sm") + MF.L("নতুন পণ্য", "New product") + '</button>' : "") + '</div>';
  if (app.status !== "approved") { html += '<div class="tiny muted mt-2">' + MF.L("অ্যাডমিন অনুমোদনের পর এখানে পণ্য যোগ করতে পারবেন।", "You can add products here once the admin approves your shop.") + '</div></div>'; return html; }
  html += '<div class="tiny muted mt-2" style="line-height:1.55">' + MF.L("পণ্য যোগ বা সম্পাদনা করলে অ্যাডমিন মডারেশনে যায়; অনুমোদনের পর পাবলিক ক্যাটালগে (meerafoodi.xyz/catalogue) দেখা যায়। ছবি নিজের ফোন থেকে আপলোড করুন অথবা আমাদের ছবির লাইব্রেরি URL (https://meerafoodi.xyz/img/...) দিন।", "Adding or editing a product sends it to admin moderation; once approved it appears in the public catalogue (meerafoodi.xyz/catalogue). Upload your own photo or use our image library URL (https://meerafoodi.xyz/img/...).") + '</div>';

  if (p.open) {
    var cats = partnerCats();
    html += '<div class="p-prod-form mt-2"><div class="h3">' + (p.id ? MF.L("পণ্য সম্পাদনা", "Edit product") : MF.L("নতুন পণ্য", "New product")) + '</div><div class="form">' +
      '<div class="field"><label>' + MF.L("পণ্যের নাম (বাংলা/ইংরেজি)", "Product name (Bangla/English)") + ' *</label><div class="input-wrap">' + ic("bag", "ic-sm") + '<input class="input" data-input="partner-prod" data-field="name" value="' + MF.esc(p.name) + '" maxlength="80" placeholder="' + MF.L("যেমন: রিমোট কন্ট্রোল কার", "e.g. Remote control car") + '"></div></div>' +
      '<div class="field"><label>' + MF.L("বাংলা নাম (ঐচ্ছিক)", "Bangla name (optional)") + '</label><div class="input-wrap">' + ic("bag", "ic-sm") + '<input class="input" data-input="partner-prod" data-field="nameBn" value="' + MF.esc(p.nameBn) + '" maxlength="80" placeholder="খেলনা গাড়ি"></div></div>' +
      '<div class="field"><label>' + MF.L("ক্যাটাগরি", "Category") + ' *</label><div class="chips">' + cats.map(function (c) { return '<button type="button" class="chip' + (p.category === c.id ? " on" : "") + '" data-act="partner-prod-cat" data-v="' + MF.esc(c.id) + '">' + MF.esc(MF.L(c.nameBn, c.nameEn)) + ' (' + partnerPct(c.pct) + ')</button>'; }).join("") + '</div></div>' +
      '<div class="row" style="gap:10px"><div class="field grow"><label>' + MF.L("দাম (৳)", "Price (৳)") + ' *</label><div class="input-wrap">' + ic("tag", "ic-sm") + '<input class="input num" data-input="partner-prod" data-field="price" value="' + MF.esc(p.price) + '" inputmode="numeric" maxlength="8" placeholder="450"></div></div>' +
      '<div class="field grow"><label>' + MF.L("ইউনিট (ঐচ্ছিক)", "Unit (optional)") + '</label><div class="input-wrap">' + ic("box", "ic-sm") + '<input class="input" data-input="partner-prod" data-field="unit" value="' + MF.esc(p.unit) + '" maxlength="20" placeholder="' + MF.L("পিস / কেজি", "pcs / kg") + '"></div></div></div>' +
      '<div class="field"><label>' + MF.L("স্টক (ঐচ্ছিক)", "Stock (optional)") + '</label><div class="input-wrap">' + ic("box", "ic-sm") + '<input class="input num" data-input="partner-prod" data-field="stock" value="' + MF.esc(p.stock) + '" inputmode="numeric" maxlength="7" placeholder="10"></div></div>' +
      '<div class="field"><label>' + MF.L("বিবরণ (ঐচ্ছিক)", "Description (optional)") + '</label><textarea class="textarea" data-input="partner-prod" data-field="description" maxlength="300" placeholder="' + MF.L("পণ্যের বৈশিষ্ট্য, সাইজ, ওয়ারেন্টি…", "Features, size, warranty…") + '">' + MF.esc(p.description) + '</textarea></div>' +
      '<div class="field"><label>' + MF.L("পণ্যের ছবি", "Product image") + ' *</label>' +
        '<div class="p-prod-img-row">' +
          '<div class="p-up p-prod-img"><div class="p-up-box">' + (p.uploading ? '<div class="p-up-busy">' + ic("clock", "ic-sm") + '<span>' + MF.L("আপলোড হচ্ছে…", "Uploading…") + '</span></div>' :
            (p.preview ? '<img src="' + MF.esc(p.preview) + '" alt="' + MF.L("পণ্যের ছবি", "Product image") + '"><span class="p-up-ok">' + ic("check", "ic-xs") + '</span>' : '<span class="p-up-ic">' + ic("camera", "ic-lg") + '</span><span>' + MF.L("ছবি আপলোড করুন", "Upload photo") + '</span>')) +
            '<input class="p-file" type="file" accept="image/*" data-change="partner-prod-image"' + (p.uploading ? ' disabled' : '') + ' aria-label="' + MF.L("পণ্যের ছবি আপলোড", "Upload product image") + '"></div>' +
          (p.preview ? '<button type="button" class="btn btn-sm mt-1" data-act="partner-prod-img-clear">' + MF.L("ছবি বদলান / লাইব্রেরি URL", "Change / library URL") + '</button>' : "") +
          '</div>' +
          '<div class="grow"><div class="tiny muted" style="line-height:1.55;margin-bottom:4px">' + MF.L("অথবা ইন্টারনেট লাইব্রেরির ছবি URL দিন (meerafoodi.xyz/img/...) — যেমন:", "Or paste an internet library image URL (meerafoodi.xyz/img/...) — e.g.:") + '</div>' +
            '<div class="input-wrap">' + ic("globe", "ic-sm") + '<input class="input" data-input="partner-prod" data-field="imageUrl" value="' + MF.esc(/^https:\/\//.test(p.preview || "") ? p.preview : (/^[a-f0-9]{24}$/.test(p.image || "") || /^media:/.test(p.image || "") ? "" : p.image || "")) + '" maxlength="300" placeholder="https://meerafoodi.xyz/img/products/baby.jpg"></div>' +
          '</div>' +
        '</div></div>' +
      '</div>' +
      (p.err ? '<div class="alert alert-err" role="alert"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(p.err) + '</div></div>' : "") +
      '<div class="row mt-2" style="gap:8px"><button type="button" class="btn grow" data-act="partner-prod-cancel">' + MF.L("বাতিল", "Cancel") + '</button><button type="button" class="btn btn-primary grow" data-act="partner-prod-save"' + (p.busy ? ' disabled' : '') + '>' + ic("check", "ic-sm") + (p.busy ? MF.L("সেভ হচ্ছে…", "Saving…") : MF.L("সেভ করুন", "Save product")) + '</button></div>' +
      '</div>';
  }

  if (!prods.length) html += '<div class="tiny muted mt-2">' + MF.L("এখনো কোনো পণ্য নেই। “নতুন পণ্য” চেপে প্রথম পণ্য যোগ করুন।", "No products yet. Tap “New product” to add your first item.") + '</div>';
  else html += '<div class="p-prod-list">' + prods.map(function (x) {
    var st = x.status === "approved" ? ["অনুমোদিত", "Approved", "pill-green"] : x.status === "rejected" ? ["প্রত্যাখ্যাত", "Rejected", "pill-red"] : ["মডারেশনে", "In moderation", "pill-amber"];
    return '<div class="p-prod-row"><img src="' + MF.esc(x.imageUrl) + '" alt="' + MF.esc(x.name) + '" loading="lazy"><div class="grow" style="min-width:0"><div class="p-prod-name">' + MF.esc(x.name) + (x.nameBn ? " · " + MF.esc(x.nameBn) : "") + '</div><div class="tiny muted">' + MF.esc([partnerCatName(x.category), MF.money(x.price), x.unit, x.stock !== null && x.stock !== undefined ? MF.L("স্টক ", "stock ") + x.stock : ""].filter(Boolean).join(" · ")) + '</div>' + (x.rejectReason ? '<div class="tiny" style="color:var(--red)">' + MF.L("কারণ: ", "Reason: ") + MF.esc(x.rejectReason) + '</div>' : "") +
      '<div class="row mt-1" style="gap:6px"><span class="pill ' + st[2] + '">' + MF.L(st[0], st[1]) + '</span><button type="button" class="btn btn-sm" data-act="partner-prod-edit" data-id="' + MF.esc(x.id) + '">' + MF.L("সম্পাদনা", "Edit") + '</button><button type="button" class="btn btn-sm btn-danger" data-act="partner-prod-del" data-id="' + MF.esc(x.id) + '">' + (PARTNER.prod.delId === x.id ? MF.L("নিশ্চিত?", "Sure?") : MF.L("মুছুন", "Delete")) + '</button></div></div></div>';
  }).join("") + '</div>';
  return html + '</div>';
}
function partnerProdPreview(image) {
  image = String(image || "");
  if (/^https:\/\//.test(image)) return image;
  if (/^media:([a-f0-9]{24})$/.test(image)) return partnerMediaUrl(image.slice(6));
  if (/^[a-f0-9]{24}$/.test(image)) return partnerMediaUrl(image);
  return "";
}
function partnerProdOpen(item) {
  PARTNER.prod = { open: true, id: item ? item.id : null, name: item ? item.name : "", nameBn: item ? item.nameBn || "" : "", category: item ? item.category : (PARTNER.form.category || ""), price: item ? String(item.price) : "", unit: item ? item.unit || "" : "", stock: item && item.stock !== null && item.stock !== undefined ? String(item.stock) : "", description: item ? item.description || "" : "", image: item ? item.image || "" : "", preview: item ? partnerProdPreview(item.image) : "", uploading: false, busy: false, err: "", delId: "" };
  window.__meeraRender();
}
INPUTS["partner-prod"] = function (el) {
  var fl = el.getAttribute("data-field"), p = PARTNER.prod;
  var v = el.value;
  if (fl === "imageUrl") {
    p.image = String(v || "").trim(); p.preview = /^https:\/\//.test(p.image) ? p.image : ""; return;
  }
  if (fl === "price" || fl === "stock") { v = String(v || "").replace(/[^\d]/g, ""); if (v !== el.value) el.value = v; }
  p[fl] = v;
};
CHANGES["partner-prod-image"] = function (el) {
  var file = el.files && el.files[0];
  var p = PARTNER.prod;
  if (!file || p.uploading) return;
  p.uploading = true; p.err = ""; window.__meeraRender();
  partnerCompress(file).then(function (dataUrl) {
    return partnerApi("/v1/partner/media", "POST", { dataUrl: dataUrl }, null, 30000).then(function (r) {
      p.uploading = false;
      if (!r || !r.ok) { p.err = partnerErrText((r && r.error) || "server_error"); window.__meeraRender(); return; }
      p.image = r.id; p.preview = dataUrl; window.__meeraRender();
    });
  }).catch(function (e) {
    p.uploading = false; p.err = partnerErrText((e && e.message) || "invalid_image"); window.__meeraRender();
  });
};
ACTS["partner-prod-new"] = function () { partnerProdOpen(null); };
ACTS["partner-prod-edit"] = function (el) {
  var id = el.getAttribute("data-id");
  var item = ((PARTNER.me && PARTNER.me.products) || []).filter(function (x) { return x.id === id; })[0];
  if (item) partnerProdOpen(item);
};
ACTS["partner-prod-cat"] = function (el) { PARTNER.prod.category = el.getAttribute("data-v") || ""; PARTNER.prod.err = ""; window.__meeraRender(); };
ACTS["partner-prod-cancel"] = function () { PARTNER.prod.open = false; PARTNER.prod.err = ""; window.__meeraRender(); };
ACTS["partner-prod-img-clear"] = function () { PARTNER.prod.image = ""; PARTNER.prod.preview = ""; PARTNER.prod.err = ""; window.__meeraRender(); };
ACTS["partner-prod-del"] = function (el) {
  var id = el.getAttribute("data-id");
  if (PARTNER.prod.delId !== id) { PARTNER.prod.delId = id; window.__meeraRender(); return; }
  PARTNER.prod.delId = "";
  var s = partnerSessionGet("merchant"); if (!s) return;
  partnerApi("/v1/partner/products/" + encodeURIComponent(id), "DELETE", null, s.token).then(function (r) {
    if (r && r.ok) { MF.toast(MF.L("পণ্য মুছে ফেলা হয়েছে", "Product deleted"), "ok"); partnerLoadMe(true); window.__meeraRender(); }
    else { PARTNER.prod.err = partnerErrText((r && r.error) || "server_error"); MF.toast(PARTNER.prod.err, "err"); window.__meeraRender(); }
  });
};
ACTS["partner-prod-save"] = function () {
  var p = PARTNER.prod; if (p.busy) return;
  var s = partnerSessionGet("merchant"); if (!s) { p.err = partnerErrText("invalid_token"); window.__meeraRender(); return; }
  if (p.uploading) { p.err = MF.L("ছবি আপলোড শেষ হওয়া পর্যন্ত অপেক্ষা করুন।", "Wait until the photo finishes uploading."); window.__meeraRender(); return; }
  if (String(p.name || "").trim().length < 2) { p.err = MF.L("পণ্যের নাম লিখুন।", "Enter the product name."); window.__meeraRender(); return; }
  if (!p.category) { p.err = MF.L("ক্যাটাগরি বেছে নিন।", "Choose a category."); window.__meeraRender(); return; }
  if (!(Number(p.price) >= 1)) { p.err = MF.L("সঠিক দাম লিখুন (কমপক্ষে ১ টাকা)।", "Enter a valid price (at least ৳1)."); window.__meeraRender(); return; }
  if (!p.image || !/^(https:\/\/meerafoodi\.xyz\/img\/|[a-f0-9]{24}$|media:[a-f0-9]{24}$)/.test(String(p.image))) { p.err = MF.L("পণ্যের ছবি আপলোড করুন অথবা meerafoodi.xyz/img/... লাইব্রেরি URL দিন।", "Upload a product photo or use a meerafoodi.xyz/img/... library URL."); window.__meeraRender(); return; }
  p.busy = true; p.err = "";
  window.__meeraRender();
  var body = { name: String(p.name).trim(), nameBn: String(p.nameBn || "").trim(), category: p.category, price: Number(p.price), unit: String(p.unit || "").trim(), stock: p.stock === "" ? null : Number(p.stock), description: String(p.description || "").trim(), image: String(p.image).trim() };
  var path = p.id ? "/v1/partner/products/" + encodeURIComponent(p.id) : "/v1/partner/products";
  partnerApi(path, p.id ? "PUT" : "POST", body, s.token).then(function (r) {
    p.busy = false;
    if (r && r.ok) {
      MF.haptic(15); MF.toast(MF.L("পণ্য সেভ হয়েছে — অ্যাডমিন মডারেশনে গেছে", "Product saved — sent to admin moderation"), "ok");
      p.open = false; partnerLoadMe(true); window.__meeraRender(); return;
    }
    p.err = r && r.error === "invalid_product" && r.issues && r.issues.length ? r.issues.map(function (it) { return partnerIssueText(it); }).join(" · ") : partnerErrText((r && r.error) || "server_error");
    window.__meeraRender();
  });
};

/* --------------------------- partner actions -------------------------- */
function partnerSyncFormFromApp() {
  if (!PARTNER.me) return;
  var d = PARTNER.me.application.data || {}, f = PARTNER.form;
  f.accMethod = d.account && d.account.method || f.accMethod || "bkash";
  f.accName = d.account && d.account.name || "";
  f.accNumber = d.account && d.account.number || "";
  f.accBank = d.account && d.account.bankName || "";
  f.category = f.category || d.category || "";
}
ACTS["partner-kind"] = function (el) {
  PARTNER.kind = el.getAttribute("data-v") === "rider" ? "rider" : "merchant";
  PARTNER.err = ""; PARTNER.mode = "apply"; PARTNER.editing = false; PARTNER.started = false;
  MF.navigate("partner?kind=" + PARTNER.kind, true);
};
ACTS["partner-login"] = function () {
  if (PARTNER.kind) MF.navigate("login?next=" + encodeURIComponent("partner?kind=" + PARTNER.kind));
};
ACTS["partner-start"] = function () {
  if (!requireLogin("partner?kind=" + PARTNER.kind)) return;
  partnerPrefill(); PARTNER.mode = "apply"; PARTNER.editing = false; PARTNER.started = true; PARTNER.err = ""; window.__meeraRender();
};
ACTS["partner-reload-fees"] = function () { partnerEnsureFees(true); window.__meeraRender(); };
ACTS["partner-reload"] = function () { PARTNER.meErr = ""; partnerLoadMe(true); window.__meeraRender(); };
ACTS["partner-refresh"] = function () { partnerLoadMe(true); partnerLoadEarnings(true); window.__meeraRender(); };
ACTS["partner-earn-refresh"] = function () { partnerLoadEarnings(true); window.__meeraRender(); };
ACTS["partner-signout"] = function () {
  MF.dialog({
    title: MF.L("পোর্টাল থেকে বেরোবেন?", "Exit partner portal?"),
    msg: MF.L("এই ডিভাইস থেকে পার্টনার সেশন মুছে যাবে। আবেদন নম্বর ও ফোন দিয়ে আবার ফিরে আসতে পারবেন।", "The partner session will be removed from this device. You can return with your application number and phone."),
    okText: MF.L("বেরোন", "Exit"), cancelText: MF.L("থাকুন", "Stay"), danger: true,
    onOk: function () {
      partnerSessionSet(PARTNER.kind, null);
      PARTNER.me = null; PARTNER.meLoadedFor = ""; PARTNER.earnings = null; PARTNER.editing = false; PARTNER.started = false; PARTNER.mode = "apply";
      window.__meeraRender();
    }
  });
};
ACTS["partner-edit-start"] = function () {
  if (!PARTNER.me) return;
  partnerPopulateFromApp(PARTNER.me.application);
  partnerSyncFormFromApp();
  PARTNER.editing = true; PARTNER.err = ""; window.__meeraRender();
};
ACTS["partner-edit-cancel"] = function () { PARTNER.editing = false; PARTNER.err = ""; window.__meeraRender(); };
ACTS["partner-cat"] = function (el) { PARTNER.form.category = el.getAttribute("data-v"); PARTNER.err = ""; window.__meeraRender(); };
ACTS["partner-veh"] = function (el) { PARTNER.form.vehicleType = el.getAttribute("data-v"); PARTNER.err = ""; window.__meeraRender(); };
ACTS["partner-acc-method"] = function (el) {
  PARTNER.form.accMethod = el.getAttribute("data-v") || "bkash";
  PARTNER.accErr = ""; PARTNER.accSave = ""; window.__meeraRender();
};
ACTS["partner-area"] = function (el) {
  var which = el.getAttribute("data-which") === "perm" ? "perm" : "present";
  var cur = which === "perm" ? PARTNER.form.permAreaId : PARTNER.form.presentAreaId;
  openAreaPicker(cur, MF.L(which === "perm" ? "স্থায়ী এলাকা বেছে নিন" : "বর্তমান এলাকা বেছে নিন", which === "perm" ? "Choose permanent area" : "Choose present area"), function (id) {
    if (which === "perm") PARTNER.form.permAreaId = id; else PARTNER.form.presentAreaId = id;
    PARTNER.err = ""; window.__meeraRender();
  });
};
ACTS["partner-addr-copy"] = function () {
  var f = PARTNER.form;
  f.permAreaId = f.presentAreaId; f.permLine = f.presentLine; window.__meeraRender();
};
INPUTS["partner"] = function (el) {
  var fl = el.getAttribute("data-field");
  var v = el.value;
  if (fl === "phone" || fl === "nid" || fl === "accNumber") { v = fl === "nid" ? v.replace(/[^\d]/g, "") : v.replace(/[^\d+]/g, ""); if (v !== el.value) el.value = v; }
  PARTNER.form[fl] = v;
  if (fl === "presentAreaId" || fl === "permAreaId") window.__meeraRender();
};
CHANGES["partner-agree"] = function (el) { PARTNER.form.agree = !!el.checked; };

ACTS["partner-acc-save"] = function () {
  if (PARTNER.busy === "acc") return;
  if (!window.MFAuth) return;
  var s = partnerSessionGet(PARTNER.kind); if (!s) return;
  var f = PARTNER.form;
  PARTNER.accErr = ""; PARTNER.accSave = "";
  var acc = { method: f.accMethod, name: String(f.accName || "").trim(), number: String(f.accNumber || "").replace(/[\s\-]/g, ""), bankName: f.accMethod === "bank" ? String(f.accBank || "").trim() : "" };
  PARTNER.busy = "acc"; window.__meeraRender();
  partnerApi("/v1/partner/account", "PUT", { account: acc }, s.token).then(function (r) {
    PARTNER.busy = "";
    if (r && r.ok) {
      PARTNER.accSave = MF.L("পেআউট অ্যাকাউন্ট আপডেট হয়েছে।", "Payout account updated.");
      if (PARTNER.me && r.application) PARTNER.me.application = r.application;
      MF.haptic(15); window.__meeraRender(); return;
    }
    PARTNER.accErr = r && r.error === "invalid_account" && r.issues && r.issues.length ? r.issues.map(function (it) { return partnerIssueText(it); }).join(" · ") : partnerErrText((r && r.error) || "server_error");
    window.__meeraRender();
  });
};

ACTS["partner-submit"] = function () {
  if (PARTNER.busy) return;
  var kind = PARTNER.kind, isM = kind === "merchant", f = PARTNER.form, ph = PARTNER.photos;
  var err = "";
  if (!window.MFAuth) err = partnerErrText("network");
  for (var k in PARTNER.uploading) if (PARTNER.uploading[k]) err = MF.L("ছবি আপলোড শেষ হওয়া পর্যন্ত অপেক্ষা করুন।", "Wait until the photos finish uploading.");
  var requirePhoto = { nidFront: "NID সামনের ছবি", nidBack: "NID পেছনের ছবি", selfie: "সেলফি (ফেস যাচাই)" };
  if (isM) requirePhoto.shop = "দোকানের ছবি";
  if (!kind) err = MF.L("আবেদনের ধরন বেছে নিন।", "Choose an application type.");
  else if (String(f.name || "").trim().length < 2) err = MF.L("পূর্ণ নাম লিখুন।", "Enter your full name.");
  else if (!MF.validPhone(f.phone)) err = MF.L("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।", "Enter a valid 11-digit mobile number.");
  else if (!/^\d{10,17}$/.test(String(f.nid || ""))) err = MF.L("NID নম্বর ১০–১৭ সংখ্যার হতে হবে।", "NID number must be 10–17 digits.");
  else if (isM && String(f.shopName || "").trim().length < 2) err = MF.L("দোকানের নাম লিখুন।", "Enter your shop name.");
  else if (isM && !f.category) err = MF.L("দোকানের ক্যাটাগরি বেছে নিন।", "Choose your shop category.");
  else if (!isM && String(f.licenceNo || "").trim().length < 5) err = MF.L("ড্রাইভিং লাইসেন্স নম্বর লিখুন।", "Enter your driving licence number.");
  else if (!isM && String(f.vehicleModel || "").trim().length < 2) err = MF.L("বাহনের মডেল লিখুন।", "Enter the vehicle model.");
  else if (!isM && String(f.vehicleReg || "").trim().length < 4) err = MF.L("বাহনের রেজিস্ট্রেশন নম্বর লিখুন।", "Enter the vehicle registration number.");
  else if (!ph.nidFront) err = MF.L("NID সামনের দিকের ছবি আপলোড করুন।", "Upload the NID front photo.");
  else if (!ph.nidBack) err = MF.L("NID পেছনের দিকের ছবি আপলোড করুন।", "Upload the NID back photo.");
  else if (!isM && !ph.licencePhoto) err = MF.L("ড্রাইভিং লাইসেন্সের ছবি আপলোড করুন।", "Upload the driving licence photo.");
  else if (!isM && !ph.vehiclePhoto) err = MF.L("বাহনের ছবি আপলোড করুন।", "Upload the vehicle photo.");
  else if (isM && !ph.shop.length) err = MF.L("দোকানের কমপক্ষে ১টি ছবি আপলোড করুন।", "Upload at least one shop photo.");
  else if (isM && String(f.tradeNo || "").trim() && !ph.tradeLicencePhoto) err = MF.L("ট্রেড লাইসেন্স নম্বর দিয়েছেন — লাইসেন্সের ছবিও আপলোড করুন।", "You entered a trade licence number — upload the licence photo too.");
  else if (!ph.selfie) err = MF.L("সেলফি (ফেস যাচাই) আপলোড করুন।", "Upload your selfie (face check).");
  else if (!f.faceReadyAt) err = MF.L("ফেস যাচাইয়ের প্রস্তুত সময় দিন।", "Choose your face verification ready time.");
  else if (!f.presentAreaId || String(f.presentLine || "").trim().length < 6) err = MF.L("বর্তমান এলাকা ও সম্পূর্ণ ঠিকানা দিন।", "Enter the present area and full address.");
  else if (!f.permAreaId || String(f.permLine || "").trim().length < 6) err = MF.L("স্থায়ী এলাকা ও সম্পূর্ণ ঠিকানা দিন।", "Enter the permanent area and full address.");
  else if (!f.accMethod || String(f.accName || "").trim().length < 2) err = MF.L("পেআউট অ্যাকাউন্টের নাম লিখুন।", "Enter the payout account holder name.");
  else if (f.accMethod === "bank" ? !/^\d{8,20}$/.test(String(f.accNumber || "").replace(/\s|\-/g, "")) : !MF.validPhone(f.accNumber)) err = MF.L(f.accMethod === "bank" ? "সঠিক ব্যাংক অ্যাকাউন্ট নম্বর দিন (৮–২০ সংখ্যা)।" : "সঠিক মোবাইল ব্যাংকিং নম্বর দিন।", f.accMethod === "bank" ? "Enter a valid bank account number (8–20 digits)." : "Enter a valid mobile banking number.");
  else if (f.accMethod === "bank" && String(f.accBank || "").trim().length < 2) err = MF.L("ব্যাংকের নাম লিখুন।", "Enter the bank name.");
  else if (!f.agree) err = MF.L("শর্তাবলী ও চার্জ তালিকায় সম্মতি টিক দিন।", "Tick the consent checkbox for the terms and fee schedule.");
  if (err) { PARTNER.err = err; MF.haptic(25); MF.toast(err, "err"); window.__meeraRender(); return; }

  var account = { method: f.accMethod, name: String(f.accName || "").trim(), number: String(f.accNumber || "").replace(/[\s\-]/g, ""), bankName: f.accMethod === "bank" ? String(f.accBank || "").trim() : "" };
  var data = {
    phone: MF.normalizePhone(f.phone), nidNumber: String(f.nid || ""), email: String(f.email || "").trim(),
    nidFront: ph.nidFront.id, nidBack: ph.nidBack.id, selfiePhoto: ph.selfie.id, faceReadyAt: f.faceReadyAt,
    notes: String(f.notes || "").trim(), agreeTerms: true,
    presentAddress: { areaId: f.presentAreaId, line: String(f.presentLine || "").trim() },
    permanentAddress: { areaId: f.permAreaId, line: String(f.permLine || "").trim() },
    account: account
  };
  if (isM) {
    data.ownerName = String(f.name || "").trim(); data.shopName = String(f.shopName || "").trim(); data.category = f.category;
    data.shopPhotos = ph.shop.map(function (x) { return x.id; });
    data.tradeLicenceNo = String(f.tradeNo || "").trim(); data.tradeLicencePhoto = ph.tradeLicencePhoto ? ph.tradeLicencePhoto.id : "";
  } else {
    data.fullName = String(f.name || "").trim(); data.licenceNumber = String(f.licenceNo || "").trim().toUpperCase();
    data.licencePhoto = ph.licencePhoto.id; data.vehicleType = f.vehicleType; data.vehicleModel = String(f.vehicleModel || "").trim(); data.vehicleReg = String(f.vehicleReg || "").trim().toUpperCase(); data.vehiclePhoto = ph.vehiclePhoto.id;
  }
  var sess = partnerSessionGet(kind);
  var token = PARTNER.editing && sess ? sess.token : null;
  PARTNER.busy = "submit"; PARTNER.err = "";
  window.__meeraRender();
  partnerApi("/v1/partner/apply", "POST", { type: kind, data: data }, token, 25000).then(function (r) {
    PARTNER.busy = "";
    if (!r || !r.ok) {
      PARTNER.err = r && r.error === "already_applied" ? partnerErrText("already_applied") : partnerErrText((r && r.error) || "server_error");
      MF.haptic(25); window.__meeraRender(); return;
    }
    partnerSessionSet(kind, { token: r.token, id: r.application.id });
    PARTNER.me = null; PARTNER.meLoadedFor = ""; PARTNER.earnings = null; PARTNER.editing = false; PARTNER.started = false; PARTNER.err = "";
    if (kind === "merchant") { PARTNER.photos.shop = []; }
    MF.haptic(25);
    var app = r.application, ok = app.status === "pending_review";
    var sheet = '<div class="center" style="padding:6px 0 4px"><div class="success-badge">' + ic(ok ? "check" : "alert", "ic-lg") + '</div>' +
      '<div class="h2">' + (ok ? MF.L("আবেদন জমা হয়েছে!", "Application submitted!") : MF.L("আরও তথ্য দরকার", "More information needed")) + '</div>' +
      '<p class="small muted mt-1" style="line-height:1.65">' + MF.L("আবেদন নম্বর <b>#" + MF.esc(app.id) + "</b>। ", "Application number <b>#" + MF.esc(app.id) + "</b>. ") +
      (ok ? MF.L("স্বয়ংক্রিয় যাচাই পাস হয়েছে; Meera Foodi টিম <b>২৪ ঘণ্টার মধ্যে</b> অনুমোদন বা সিদ্ধান্ত জানাবে। সেলফি ফেস যাচাই ম্যানুয়ালি হবে।", "Automatic checks passed; the Meera Foodi team will approve or decide <b>within 24 hours</b>. The selfie face check is done manually.") :
        MF.L("কিছু তথ্য বাকি আছে — নিচের তালিকা দেখে ঠিক করে আবার জমা দিন।", "Some details need fixing — see the list below, correct them and resubmit.")) + '</p>' +
      (!ok && app.issues && app.issues.length ? '<div class="alert alert-err mt-2" style="text-align:left"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div class="small">' + app.issues.map(function (it) { return "• " + MF.esc(partnerIssueText(it)); }).join("<br>") + '</div></div>' : "") +
      '<div class="alert alert-info mt-3" style="text-align:left"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div class="small">' + MF.L("পোর্টালটি এই ডিভাইসে সেভ থাকবে — অবস্থা, কমিশন, পেআউট অ্যাকাউন্ট" + (isM ? " ও পণ্য" : " ও আয়") + " এখান থেকেই দেখুন। অন্য ডিভাইসে আবেদন নম্বর ও ফোন দিয়ে ফিরে আসুন।", "The portal stays saved on this device — check status, commission, payout account" + (isM ? " and products" : " and earnings") + " here. On another device, restore with your application number and phone.") + '</div></div>' +
      '<button class="btn btn-green btn-lg btn-block mt-3" data-act="close-sheet">' + MF.L("ঠিক আছে", "Done") + '</button></div>';
    MF.openSheet({ title: false, html: sheet });
    partnerLoadMe(true); window.__meeraRender();
  });
};

/* rider alert helper is exposed as window.MFRiderAlert above */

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
    "ট্র্যাকিং পেজের ম্যাপে দোকান/পিকআপ, গন্তব্য ও রাস্তার রুট দেখা যায় (OpenFreeMap মানচিত্র, OpenStreetMap ডেটা)। ম্যাপের নিচে থাকা ট্র্যাক কোডটি রাইডার meerafoodi.xyz/rider পোর্টালে দিয়ে ফোনের GPS শেয়ার করলে রাইডারের লাইভ অবস্থান ম্যাপে দেখা যায়। ইন্টারনেট থাকলে রুট ও সময় আসে আমাদের API থেকে (OSRM)।",
    "The tracking page map shows the store/pickup, destination and the road route (OpenFreeMap maps, OpenStreetMap data). When your rider enters the tracking code shown under the map on the meerafoodi.xyz/rider portal and shares their phone GPS, you see their live position on the map. With internet, road routes and times come from our API (OSRM)."],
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
    "প্রোফাইল → সেটিংস → পার্টনার অংশ থেকে দোকানদার বা রাইডার আবেদন জমা দিন। NID/লাইসেন্স/বাহন/দোকানের ছবি, বর্তমান ও স্থায়ী ঠিকানা, ফেস যাচাইয়ের প্রস্তুত সময় ও পেআউট অ্যাকাউন্ট দিন। জমা দেওয়ার আগেই কমিশন ও চার্জের হিসাব দেখা যায়, স্বয়ংক্রিয় যাচাই হয় এবং Meera Foodi ২৪ ঘণ্টার মধ্যে অনুমোদন/সিদ্ধান্ত জানায়। আবেদনের অবস্থা, আয়ের হিসাব ও (দোকানদারের) পণ্য একই পোর্টাল থেকে দেখা যায়; অন্য ডিভাইসে আবেদন নম্বর ও ফোন দিয়ে ফিরে আসা যায়।",
    "Go to Profile → Settings → Become a partner and submit a merchant or rider application with NID/licence/vehicle/shop photos, present and permanent address, face verification ready time and payout account. The commission and fee schedule is shown before you submit, automatic checks run, and Meera Foodi approves or decides within 24 hours. Track status, earnings and (for shops) products in the same portal; on another device restore access with your application number and phone."],
  ["আমার তথ্য কোথায় থাকে?", "Where is my data stored?",
    "গ্রাহক অ্যাকাউন্ট, কার্ট, ঠিকানা ও অর্ডারের তথ্য আপনার ডিভাইসেই সংরক্ষিত থাকে এবং পাসওয়ার্ড হ্যাশ করে রাখা হয়। তবে দোকানদার/রাইডার পার্টনার আবেদনের তথ্য (নাম, NID/লাইসেন্স নম্বর ও ছবি, ঠিকানা, পেআউট অ্যাকাউন্ট, সেলফি, দোকানের পণ্য) যাচাই ও অনুমোদনের জন্য আমাদের সার্ভারে (Cloudflare) সংরক্ষিত হয়। সেটিংস থেকে যেকোনো সময় অ্যাকাউন্ট বা ডিভাইসের সব ডেটা মুছে ফেলতে পারবেন; পার্টনার তথ্য মুছতে পার্টনার পোর্টাল থেকে আমাদের টিমের কাছে অনুরোধ জানান।",
    "Customer account, cart, address and order data stay on your device and passwords are stored hashed. However, merchant/rider partner application data (name, NID/licence number and photos, addresses, payout account, selfie, shop products) is stored on our server (Cloudflare) for verification and approval. You can delete your account or all device data any time from Settings; to delete partner data, ask our team via the partner portal."]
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
      '<div class="center"><div class="about-logo"><img src="brand/logo-full.png?v=2.12.2" alt="Meera Foodi"></div>' +
        '<div class="h1">Meera Foodi</div><div class="tiny muted" style="font-family:var(--font-d);letter-spacing:.08em;margin-top:2px">SUPER APP · v1.4.0</div>' +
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
    ["গ্রাহক অ্যাকাউন্ট, কার্ট, ঠিকানা, অর্ডার ও ওয়ালেটের তথ্য আপনার ডিভাইসেই সংরক্ষিত হয়। আমরা আপনার সম্মতি ছাড়া এই তথ্য কোনো তৃতীয় পক্ষের কাছে বিক্রি বা হস্তান্তর করি না।", "Customer account, cart, address, order and wallet data are stored on your device. We do not sell or share this data with third parties without your consent."],
    ["দোকানদার বা রাইডার পার্টনার হিসেবে আবেদন করলে আপনার দেওয়া তথ্য — নাম, ফোন, ইমেইল, NID/লাইসেন্স/বাহনের নম্বর ও ছবি, সেলফি, দোকানের ছবি ও পণ্য, বর্তমান/স্থায়ী ঠিকানা, পেআউট অ্যাকাউন্ট, ফেস যাচাইয়ের প্রস্তুত সময় — যাচাই, অনুমোদন, লেনদেনের হিসাব ও পণ্য ক্যাটালগ দেখানোর জন্য আমাদের সার্ভারে (Cloudflare Worker ও KV) সংরক্ষিত হয় এবং শুধু অনুমোদিত অ্যাডমিন টিম দেখতে পারে। পার্টনার পোর্টালের সেশন টোকেন আপনার ডিভাইসে আলাদাভাবে রাখা হয়।", "If you apply as a merchant or rider partner, the information you provide — name, phone, email, NID/licence/vehicle numbers and photos, selfie, shop photos and products, present/permanent addresses, payout account and face-verification ready time — is stored on our server (Cloudflare Worker and KV) for verification, approval, ledger accounting and showing the product catalogue, and can be seen only by the authorised admin team. Your partner portal session token is kept separately on your device."],
    ["পাসওয়ার্ড সরাসরি সংরক্ষণ করা হয় না — ইউনিক সল্টসহ SHA-256 হ্যাশ আকারে রাখা হয়। তবুও পাসওয়ার্ড ও রিকভারি কোড কাউকে দেখাবেন না।", "Passwords are never stored in plain text — they are kept as a SHA-256 hash with a unique salt. Still, never share your password or recovery code."],
    ["অ্যাপটি আপনার অবস্থান বা কনট্যাক্ট অ্যাক্সেস করে না। আপনি নিজে ছবি বাছলেই কেবল সেই ছবি পড়া হয় — পার্টনার আবেদনের ডকুমেন্ট/সেলফি/দোকান/পণ্যের ছবি ফোনে ছোট করে আমাদের সার্ভারে আপলোড করা হয়। কম্পন (হ্যাপটিক ফিডব্যাক) অনুমতি ব্যবহৃত হয়।", "The app does not access your location or contacts. A photo is read only when you choose it yourself — partner document/selfie/shop/product photos are compressed on your phone and uploaded to our server. Vibration (haptic feedback) permission is used."],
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
