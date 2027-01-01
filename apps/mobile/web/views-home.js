/* Meera Foodi — shared UI partials + home, search, stores, store, cart, checkout, orders, tracking. */
var ACTS = {}, FORMS = {}, INPUTS = {}, CHANGES = {};

/* ------------------------------ partials ------------------------------ */
function artHTML(cls, c1, c2, emoji) {
  return '<div class="art ' + (cls || "") + '" style="--g1:' + c1 + ';--g2:' + c2 + '"><span class="art-emoji">' + emoji + '</span></div>';
}
function photoArt(uri, cls, emoji, alt) {
  return '<div class="art art-photo ' + (cls || "") + '"><img src="' + uri + '" alt="' + MF.esc(alt || "") + '" loading="lazy" draggable="false"><span class="art-emoji">' + emoji + '</span></div>';
}
function storePhoto(s, cls, alt) {
  return '<div class="art art-photo store-photo ' + (cls || "") + '"><img src="' + MEDIA.storeImg(s) + '" alt="' + MF.esc(alt || MF.pick([s.bn, s.en])) + '" loading="lazy" draggable="false"><span class="art-emoji">' + s.emoji + '</span></div>';
}
function etaText(s) { return MF.locDigits(s.eta[0] + "–" + s.eta[1]) + " " + MF.L("মিনিট", "min"); }
function tagLabel(tag) {
  return tag === "best" ? MF.L("বেস্টসেলার", "Bestseller") : tag === "popular" ? MF.L("জনপ্রিয়", "Popular") : tag === "new" ? MF.L("নতুন", "New") : "";
}
function prodPalette(p) {
  var pal = [["#FFF1E4", "#FFE0C7"], ["#FFE9E6", "#FFD3CB"], ["#EAF6EF", "#D2EBDD"], ["#FFF4D9", "#FFE6B0"], ["#F1ECFF", "#E1D7FF"], ["#E8F3FF", "#D2E6FF"]];
  var h = 0, i;
  for (i = 0; i < p.cat.length; i++) h = (h * 31 + p.cat.charCodeAt(i)) % 997;
  for (i = 0; i < p.id.length; i++) h = (h * 31 + p.id.charCodeAt(i)) % 997;
  return pal[h % pal.length];
}
function unitLabel(p) {
  if (p.variants) return MF.L(p.variants.length + "টি অপশন", p.variants.length + " options");
  return MF.catName(p.cat);
}
function stepperHTML(pid, vi, qty, cls) {
  return '<span class="stepper ' + (cls || "") + '">' +
    '<button data-act="line-dec" data-pid="' + pid + '" data-vi="' + (vi || 0) + '" aria-label="' + MF.L("কমান", "Decrease") + '">' + ic("minus", "ic-xs") + '</button>' +
    '<span>' + MF.num(qty) + '</span>' +
    '<button data-act="line-inc" data-pid="' + pid + '" data-vi="' + (vi || 0) + '" aria-label="' + MF.L("বাড়ান", "Increase") + '">' + ic("plus", "ic-xs") + '</button></span>';
}
function addBtnHTML(p) {
  if (p.variants) {
    return '<button class="add-btn" data-act="open-product" data-id="' + p.id + '" aria-label="' + MF.L("অপশন দেখুন", "View options") + '">' + ic("plus", "ic-sm") + '</button>';
  }
  var q = MF.lineQty(p.id, 0);
  if (q > 0) return stepperHTML(p.id, 0, q);
  return '<button class="add-btn" data-act="quick-add" data-id="' + p.id + '" aria-label="' + MF.L("কার্টে যোগ করুন", "Add to cart") + '">' + ic("plus", "ic-sm") + '</button>';
}
function storeCardHTML(s) {
  var nm = MF.pick([s.bn, s.en]), promo = MF.pick([s.promoBn, s.promoEn]);
  return '<div class="store-card" role="button" tabindex="0" data-act="go" data-to="store/' + s.id + '">' +
    '<div class="store-cover" style="--g1:' + s.c1 + ';--g2:' + s.c2 + '">' +
      '<img src="' + MEDIA.storeImg(s) + '" alt="' + MF.esc(nm) + '" loading="lazy" draggable="false">' +
      '<span class="store-shade"></span>' +
      '<span class="store-rating">' + icf("star", "ic-xs") + ' ' + MF.num(s.rating) + '</span>' +
      '<span class="store-emoji">' + s.emoji + '</span>' +
      (promo ? '<span class="store-promo">' + MF.esc(promo) + '</span>' : '') +
    '</div>' +
    '<div class="store-body">' +
      '<div class="store-name">' + MF.esc(nm) + '</div>' +
      '<div class="store-meta"><span>' + ic("clock", "ic-xs") + ' ' + etaText(s) + '</span><span class="sep"></span><span>' + MF.L("ডেলিভারি " + MF.money(s.fee), MF.money(s.fee) + " delivery") + '</span></div>' +
      '<div class="store-tags">' + (MF.isEn() ? s.tagsEn : s.tagsBn).slice(0, 2).map(function (t) { return '<span class="mini-tag">' + MF.esc(t) + '</span>'; }).join("") + '</div>' +
    '</div></div>';
}
function storeRowHTML(s) {
  var promo = MF.pick([s.promoBn, s.promoEn]);
  return '<div class="store-row" role="button" tabindex="0" data-act="go" data-to="store/' + s.id + '">' +
    storePhoto(s, "", "") +
    '<div class="store-row-body">' +
      '<div class="store-row-name">' + MF.esc(MF.pick([s.bn, s.en])) + '</div>' +
      '<div class="store-row-sub">' + MF.esc((MF.isEn() ? s.tagsEn : s.tagsBn).join(" · ")) + ' · ' + MF.esc(MF.pick([s.areaBn, s.areaEn])) + '</div>' +
      '<div class="store-row-foot"><span class="rate-inline">' + icf("star", "ic-xs") + ' ' + MF.num(s.rating) + ' <span class="muted" style="font-weight:500">(' + MF.num(s.reviews) + ')</span></span><span>' + ic("clock", "ic-xs") + ' ' + etaText(s) + '</span><span>' + MF.money(s.fee) + '</span></div>' +
      (promo ? '<div class="store-row-promo">' + ic("tag", "ic-xs") + ' ' + MF.esc(promo) + '</div>' : '') +
    '</div>' +
    '<span class="menu-arrow">' + ic("right", "ic-sm") + '</span></div>';
}
function prodCardHTML(p) {
  var pal = prodPalette(p), nm = MF.pick([p.bn, p.en]);
  var flag = p.tag === "best" ? '<span class="prod-flag best">' + tagLabel("best") + '</span>' : p.tag === "popular" ? '<span class="prod-flag">' + tagLabel("popular") + '</span>' : p.tag === "new" ? '<span class="prod-flag new">' + tagLabel("new") + '</span>' : "";
  return '<div class="prod-card" role="button" tabindex="0" data-act="open-product" data-id="' + p.id + '">' +
    '<div class="prod-art" style="--c1:' + pal[0] + ';--c2:' + pal[1] + '"><img src="' + MEDIA.prodImg(p) + '" alt="' + MF.esc(nm) + '" loading="lazy" draggable="false">' + flag + '</div>' +
    '<div class="prod-body"><div class="prod-name">' + MF.esc(nm) + '</div>' +
    '<div class="prod-unit">' + MF.esc(unitLabel(p)) + '</div>' +
    '<div class="prod-foot"><span class="price">' + MF.money(p.price) + (p.variants ? ' <small class="from">' + MF.L("থেকে", "on") + '</small>' : '') + '</span>' + addBtnHTML(p) + '</div></div></div>';
}
function prodRowHTML(p, showStore) {
  var pal = prodPalette(p), nm = MF.pick([p.bn, p.en]);
  var s = MF.storeById(p.storeId);
  var sub = showStore && s ? MF.pick([s.bn, s.en]) + ' · ' : "";
  return '<div class="prod-row" role="button" tabindex="0" data-act="open-product" data-id="' + p.id + '">' +
    photoArt(MEDIA.prodImg(p), "", p.emoji, nm) +
    '<div class="prod-row-info"><div class="prod-row-name">' + MF.esc(nm) + (p.tag ? ' <span class="mini-tag gold">' + tagLabel(p.tag) + '</span>' : '') + '</div>' +
      '<div class="prod-row-desc">' + MF.esc(sub + MF.pick([p.descBn, p.descEn])) + '</div>' +
      '<div class="prod-row-foot"><span class="price">' + MF.money(p.price) + (p.variants ? ' <small class="from">' + MF.L("থেকে", "on") + '</small>' : '') + '</span>' + addBtnHTML(p) + '</div></div></div>';
}
function sectionHead(title, linkText, to) {
  return '<div class="sec-head"><div class="sec-title">' + title + '</div>' + (linkText ? '<a class="sec-link" href="#/' + to + '">' + MF.esc(linkText) + ' ' + ic("right", "ic-xs") + '</a>' : '') + '</div>';
}
function emptyHTML(emoji, title, text, btn) {
  return '<div class="empty"><div class="empty-art">' + emoji + '</div><h3>' + MF.esc(title) + '</h3><p>' + MF.esc(text) + '</p>' +
    (btn ? '<button class="btn btn-primary" data-act="go" data-to="' + btn.to + '">' + (btn.icon ? ic(btn.icon, "ic-sm") : "") + MF.esc(btn.label) + '</button>' : '') + '</div>';
}
function subbarHTML(title, opts) {
  opts = opts || {};
  var backTo = opts.back ? ' data-to="' + opts.back + '"' : "";
  return '<header class="subbar"><button class="icon-btn" data-act="back"' + backTo + ' aria-label="' + MF.L("পেছনে", "Back") + '">' + ic("back") + '</button>' +
    '<div class="subbar-title">' + MF.esc(title) + '</div>' + (opts.right || "") + '</header>';
}
function topbarSimple(title, right) {
  return '<header class="topbar"><div class="brand-plate"><img src="brand/wordmark.png?v=2.12.2" alt="Meera Foodi"></div><div class="top-actions">' + (right || "") + '</div></header>' +
    '<div class="pad" style="padding-top:2px;padding-bottom:4px"><div class="h1">' + MF.esc(title) + '</div></div>';
}
function billHTML(b, payLabel) {
  var h = '<div class="bill">' +
    '<div class="bill-row"><span>' + MF.L("সাবটোটাল", "Subtotal") + '</span><span class="money">' + MF.money(b.subtotal) + '</span></div>';
  if (b.discount > 0) h += '<div class="bill-row discount"><span>' + MF.L("কুপন ছাড়", "Coupon discount") + (b.coupon ? ' (' + b.coupon.code + ')' : '') + '</span><span class="money">−' + MF.money(b.discount) + '</span></div>';
  if (b.freeDel) h += '<div class="bill-row discount"><span>' + MF.L("ডেলিভারি চার্জ", "Delivery fee") + ' (' + b.coupon.code + ')</span><span class="money">' + MF.L("ফ্রি", "Free") + '</span></div>';
  else h += '<div class="bill-row"><span>' + MF.L("ডেলিভারি চার্জ", "Delivery fee") + '</span><span class="money">' + MF.money(b.delivery) + '</span></div>';
  if (payLabel) h += '<div class="bill-row"><span>' + MF.L("পেমেন্ট", "Payment") + '</span><span class="money">' + MF.esc(payLabel) + '</span></div>';
  h += '<div class="bill-row total"><span>' + MF.L("সর্বমোট", "Total") + '</span><span class="money">' + MF.money(b.total) + '</span></div></div>';
  return h;
}
function timelineHTML(steps, base, elapsed, kind, cancelled) {
  return '<div class="timeline">' + steps.map(function (s, i) {
    var reached = elapsed >= s[1];
    var isNow = !cancelled && !reached && (i === 0 || elapsed >= steps[i - 1][1]);
    var cls = reached ? "done" : (isNow ? "now" : "");
    var icon = reached ? "check" : (isNow ? (kind === "ride" ? "bike" : kind === "parcel" ? "box" : "truck") : "clock");
    var timeTxt = reached ? MF.fmtWhen(base + s[1] * 1000) : isNow ? MF.L("চলছে…", "In progress…") : (kind === "ride" ? MF.L("আনুমানিক ", "Est. ") + MF.clockStr(new Date(base + s[1] * 1000)) : MF.L("বাকি আছে", "Pending"));
    return '<div class="tl-step ' + cls + '"><div class="tl-dot">' + ic(icon) + '</div><div class="grow"><div class="tl-label">' + MF.esc(MF.stepLabel(s[0], kind)) + '</div><div class="tl-time">' + MF.esc(timeTxt) + '</div></div></div>';
  }).join("") + '</div>';
}
/* Rider position along the pickup → destination route, derived from the live step timeline. */
function rideFraction(r, pr) {
  var el = MF.elapsedOf(r);
  if (pr.cancelled) return null;
  if (pr.done) return 1;
  if (el < 8) return null;                               // searching for a rider
  if (el < 18) return -0.25 + 0.2 * (el - 8) / 10;        // rider heading to pickup
  if (el < 30) return -0.05 + 0.05 * (el - 18) / 12;      // arriving
  if (el < 40) return 0;                                  // at pickup
  return 0.04 + 0.96 * Math.min(1, (el - 40) / 32);       // trip to destination
}
function parcelFraction(p, pr) {
  var el = MF.elapsedOf(p);
  if (pr.cancelled) return null;
  if (pr.done) return 1;
  if (el < 20) return null;                               // rider not assigned yet
  if (el < 34) return -0.25 + 0.25 * (el - 20) / 14;      // rider heading to pickup
  if (el < 46) return 0.04 + 0.16 * (el - 34) / 12;       // picked up
  return 0.2 + 0.8 * Math.min(1, (el - 46) / 29);         // on the way → delivered
}
function orderFraction(o, pr) {
  var el = MF.elapsedOf(o);
  if (pr.cancelled) return null;
  if (pr.done) return 1;
  if (el < 45) return null;                               // still preparing at the store
  if (el < 55) return -0.25 + 0.25 * (el - 45) / 10;      // rider heading to store
  if (el < 68) return 0;                                  // waiting at pickup
  if (el < 78) return 0.03 + 0.12 * (el - 68) / 10;       // picked up
  return 0.15 + 0.85 * Math.min(1, (el - 78) / 42);       // on the way → delivered
}
/* Live map card: MapLibre + OpenStreetMap tiles when WebGL2 is available, bundled OSM mosaic as fallback. */
function trackMapHTML(opts) {
  return MEDIA.mapHTML(opts);
}
/* Tracking code shared with the rider portal (/rider on the website). Sits outside the map so soft re-renders
 * keep the copy button fresh; the button is a full 48dp touch target (see .track-copy in app.css). */
function trackCodeCardHTML(code, active) {
  code = String(code || "");
  if (!code) return "";
  return '<div class="track-code-row"><div class="grow" style="min-width:0">' +
    '<div class="tiny b">' + MF.L("লাইভ ট্র্যাক কোড", "Live tracking code") + '</div>' +
    '<div class="tiny muted">' + (active
      ? MF.L("রাইডার meerafoodi.xyz/rider পোর্টালে এই কোড দিয়ে GPS শেয়ার করবেন।", "Your rider shares GPS with this code on the meerafoodi.xyz/rider portal.")
      : MF.L("ট্রিপ শেষ — এই কোডটি আর সক্রিয় নয়।", "Trip finished — this code is no longer active.")) + '</div>' +
    '<div class="track-code">' + MF.esc(code) + '</div></div>' +
    '<button class="icon-btn track-copy" data-act="copy-track" data-code="' + MF.esc(code) + '" aria-label="' + MF.L("ট্র্যাক কোড কপি করুন", "Copy tracking code") + '">' + ic("copy", "ic-sm") + '</button></div>';
}
function ratingPickerHTML(id, kind, current, comment) {
  // kind: 'order' | 'ride' | 'parcel'
  var r = RATE.tmp;
  return '<div class="card card-pad" id="rateCard" data-kind="' + kind + '" data-id="' + id + '">' +
    '<div class="h3">' + MF.L("কেমন ছিল আপনার অভিজ্ঞতা?", "How was your experience?") + '</div>' +
    '<p class="small muted mt-1">' + MF.L("রেটিং দিলে আমরা সেবা আরও ভালো করতে পারব।", "Your rating helps us improve the service.") + '</p>' +
    '<div class="rating-stars mt-2">' + [1, 2, 3, 4, 5].map(function (n) {
      return '<button data-act="rate-star" data-n="' + n + '" class="' + (n <= r ? "on" : "") + '" aria-label="' + MF.L(n + " স্টার", n + " star") + '">' + icf("star", "ic-lg") + '</button>';
    }).join("") + '</div>' +
    (kind === "order" ? '<textarea class="textarea mt-2" data-input="rate-text" placeholder="' + MF.L("কিছু লিখতে চান? (ঐচ্ছিক)", "Want to add a comment? (optional)") + '" maxlength="300">' + MF.esc(r.text) + '</textarea>' : "") +
    '<button class="btn btn-green btn-block mt-2" data-act="rate-submit"' + (r === 0 ? ' disabled' : '') + '>' + MF.L("রেটিং পাঠান", "Submit rating") + '</button></div>';
}
var RATE = { tmp: 0, text: "" };

/* ------------------------- area picker sheet ------------------------- */
var AREA_CB = null;
function openAreaPicker(currentId, title, onPick) {
  var rows = MF.D.AREAS.map(function (a) {
    return '<button class="area-opt' + (a[0] === currentId ? " on" : "") + '" data-act="area-opt" data-id="' + a[0] + '" data-txt="' + MF.esc((a[1] + " " + a[2]).toLowerCase()) + '">' +
      '<span class="menu-ic' + (a[0] === currentId ? " red" : "") + '">' + ic("pin", "ic-sm") + '</span><span class="grow" style="text-align:left"><span class="menu-title">' + MF.esc(MF.isEn() ? a[1] : a[2]) + '</span><span class="menu-sub" style="display:block">' + MF.esc(MF.isEn() ? a[2] : a[1]) + ' · ' + MF.L("ঢাকা", "Dhaka") + '</span></span>' +
      (a[0] === currentId ? ic("check", "ic-sm") : "") + '</button>';
  }).join("");
  AREA_CB = onPick;
  MF.openSheet({
    title: title || MF.L("এলাকা বেছে নিন", "Choose area"),
    html: '<div class="input-wrap" style="margin-bottom:10px">' + ic("search", "ic-sm") + '<input class="input" id="areaFilter" data-input="area-filter" placeholder="' + MF.L("এলাকা খুঁজুন…", "Search area…") + '" autocomplete="off"></div><div class="area-list">' + rows + '</div>'
  });
}
function setAreaFilter(val) {
  val = String(val || "").toLowerCase().trim();
  var opts = document.querySelectorAll("#layer .area-opt");
  opts.forEach(function (o) {
    var t = o.getAttribute("data-txt") || "";
    o.style.display = !val || t.indexOf(val) >= 0 ? "" : "none";
  });
}

/* --------------------------- product sheet -------------------------- */
var PSHEET = { pid: null, vi: 0, qty: 1, p: null };
function openProductSheet(pid) {
  var p = MF.prodById(pid); if (!p) return;
  var s = MF.storeById(p.storeId);
  PSHEET = { pid: pid, vi: 0, qty: 1, p: p };
  var pal = prodPalette(p);
  var fav = MF.isFav(pid);
  var html =
    '<div class="pd-art" style="--c1:' + pal[0] + ';--c2:' + pal[1] + '"><img src="' + MEDIA.prodImg(p) + '" alt="' + MF.esc(MF.pick([p.bn, p.en])) + '" draggable="false"><span class="pd-emoji">' + p.emoji + '</span>' +
      (p.tag ? '<span class="prod-flag' + (p.tag === "best" ? " best" : p.tag === "new" ? " new" : "") + '" style="top:12px;left:12px">' + tagLabel(p.tag) + '</span>' : "") +
      '<button class="icon-btn pd-fav' + (fav ? " on" : "") + '" data-act="toggle-fav" data-id="' + p.id + '" aria-label="' + MF.L("পছন্দের তালিকা", "Favourites") + '">' + icf("heart") + '</button></div>' +
    '<div class="h2">' + MF.esc(MF.pick([p.bn, p.en])) + '</div>' +
    '<div class="tiny muted" style="font-family:var(--font-d);margin-top:2px">' + MF.esc(MF.isEn() ? p.bn : p.en) + '</div>' +
    '<div class="row mt-2" style="flex-wrap:wrap;gap:6px"><span class="pill pill-green">' + icf("star", "ic-xs") + ' ' + MF.num(s.rating) + ' · ' + MF.esc(MF.pick([s.bn, s.en])) + '</span>' +
      '<span class="pill">' + MF.esc(MF.catName(p.cat)) + '</span><span class="pill">' + ic("clock", "ic-xs") + ' ' + etaText(s) + '</span></div>' +
    '<p class="muted small mt-2" style="line-height:1.65">' + MF.esc(MF.pick([p.descBn, p.descEn])) + '</p>' +
    (p.variants ? '<div class="field mt-3"><label>' + MF.L("সাইজ / অপশন বেছে নিন", "Choose a size / option") + '</label><div class="opt-row" id="psVariants">' + p.variants.map(function (v, i) {
      return '<button class="opt-btn' + (i === 0 ? " on" : "") + '" data-act="ps-variant" data-i="' + i + '">' + MF.esc(MF.isEn() ? v[1] : v[2]) + (v[0] ? ' <span class="muted">+' + MF.money(v[0]) + '</span>' : '') + '</button>';
    }).join("") + '</div></div>' : "") +
    '<div class="row-between mt-3"><div class="stepper green" style="padding:5px"><button data-act="ps-qty" data-d="-1" aria-label="' + MF.L("কমান", "Decrease") + '">' + ic("minus", "ic-sm") + '</button><span id="psQty" style="min-width:38px;font-size:15px">' + MF.num(1) + '</span><button data-act="ps-qty" data-d="1" aria-label="' + MF.L("বাড়ান", "Increase") + '">' + ic("plus", "ic-sm") + '</button></div>' +
      '<button class="btn btn-primary" id="psAdd" data-act="ps-add">' + ic("bag", "ic-sm") + '<span id="psAddTxt">' + MF.L("কার্টে যোগ করুন", "Add to cart") + ' · ' + MF.money(p.price) + '</span></button></div>' +
    '<div class="hint mt-2" style="text-align:center">' + MF.esc(MF.L("ডেলিভারি চার্জ " + MF.money(s.fee) + " · আনুমানিক " + etaText(s), "Delivery fee " + MF.money(s.fee) + " · approx. " + etaText(s))) + '</div>';
  MF.openSheet({ title: false, html: html });
}
function psUpdate() {
  var body = document.querySelector("#layer .sheet-body"); if (!body || !PSHEET.p) return;
  body.querySelectorAll("#psVariants .opt-btn").forEach(function (b) { b.classList.toggle("on", +b.getAttribute("data-i") === PSHEET.vi); });
  var q = body.querySelector("#psQty"); if (q) q.textContent = MF.num(PSHEET.qty);
  var t = body.querySelector("#psAddTxt"); if (t) t.textContent = MF.L("কার্টে যোগ করুন", "Add to cart") + " · " + MF.money(MF.unitPrice(PSHEET.p, PSHEET.vi) * PSHEET.qty);
}
function addWithConflict(pid, vi, qty, onDone) {
  var r = MF.addToCart(pid, vi, qty);
  if (r.conflict) {
    var old = r.conflict;
    MF.dialog({
      title: MF.L("কার্ট পরিবর্তন করবেন?", "Replace your cart?"),
      msg: MF.L("আপনার কার্টে " + MF.pick([old.bn, old.en]) + " এর পণ্য আছে। নতুন দোকানের পণ্য যোগ করলে আগের কার্ট মুছে যাবে।", "Your cart has items from " + MF.pick([old.bn, old.en]) + ". Adding items from a new store will clear the current cart."),
      okText: MF.L("কার্ট বদলান", "Replace cart"), cancelText: MF.L("রাখুন", "Keep"),
      onOk: function () {
        MF.addToCart(pid, vi, qty, true);
        MF.haptic(15);
        MF.toast(MF.L("নতুন দোকানের কার্ট তৈরি হয়েছে", "Cart replaced with new store items"), "ok");
        if (onDone) onDone();
        if (window.__meeraRender) window.__meeraRender();
      }
    });
    return false;
  }
  MF.haptic(10);
  MF.toast(MF.L("কার্টে যোগ হয়েছে", "Added to cart"), "ok");
  if (onDone) onDone();
  if (window.__meeraRender) window.__meeraRender();
  return true;
}

/* -------------------------------- HOME -------------------------------- */
function activeJobOf(u) {
  if (!u) return null;
  var c = [];
  u.orders.forEach(function (o) { if (!o.cancelledAt && !o.settled) c.push({ at: o.createdAt, kind: "order", id: o.id, obj: o }); });
  u.rides.forEach(function (r) { if (!r.cancelledAt && !r.settled) c.push({ at: r.createdAt, kind: "ride", id: r.id, obj: r }); });
  u.parcels.forEach(function (p) { if (!p.cancelledAt && !p.settled) c.push({ at: p.createdAt, kind: "parcel", id: p.id, obj: p }); });
  c.sort(function (a, b) { return b.at - a.at; });
  return c[0] || null;
}
function activeJobHTML(j) {
  if (!j) return "";
  var o = j.obj, pr, title, emoji, route;
  if (j.kind === "order") {
    var s = MF.storeById(o.storeId) || { emoji: "🧾", bn: "অর্ডার", en: "Order", c1: "#083D2E", c2: "#1E8A68" };
    pr = MF.orderProgress(o); title = MF.pick([s.bn, s.en]); emoji = s.emoji; route = "order/" + o.id;
  } else if (j.kind === "ride") {
    pr = MF.rideProgress(o); title = MF.L("রাইড", "Ride") + " · " + MF.areaName(o.from) + " → " + MF.areaName(o.to); emoji = MF.D.VEHICLES[o.vehicle].emoji; route = "ride/" + o.id;
  } else {
    pr = MF.parcelProgress(o); title = MF.L("পার্সেল", "Parcel") + " · " + MF.areaName(o.from.areaId) + " → " + MF.areaName(o.to.areaId); emoji = "📦"; route = "parcel/" + o.id;
  }
  var kindKey = j.kind === "order" ? "order" : j.kind;
  return '<button class="live-card" data-act="go" data-to="' + route + '">' +
    '<span class="live-ic">' + emoji + '</span>' +
    '<span class="grow" style="text-align:left"><span class="live-kicker">' + MF.L("চলমান", "Live") + ' · #' + o.id + '</span><span class="live-title">' + MF.esc(title) + '</span>' +
      '<span class="live-status">' + MF.esc(MF.stepLabel(pr.cancelled ? "cancelled" : pr.key, kindKey)) + (pr.done ? "" : ' · ' + MF.esc(MF.fmtDuration(pr.remaining)) + ' ' + MF.L("বাকি", "left")) + '</span>' +
      '<span class="mini-progress"><i style="width:' + pr.pct + '%"></i></span></span>' +
    '<span class="live-go">' + ic("right", "ic-sm") + '</span></button>';
}
function viewHome() {
  var u = MF.me(), st = MF.state;
  var name = u ? u.name.split(" ")[0] : "";
  var hour = new Date().getHours();
  var greet = hour < 6 ? MF.L("শুভ রাত্রি", "Good night") : hour < 12 ? MF.L("শুভ সকাল", "Good morning") : hour < 16 ? MF.L("শুভ দুপুর", "Good afternoon") : hour < 19 ? MF.L("শুভ সন্ধ্যা", "Good evening") : MF.L("শুভ রাত্রি", "Good night");
  var unread = MF.unreadCount();
  var initials = u ? u.name.trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join("").toUpperCase() : "";
  var active = activeJobOf(u);
  var liveHtml = activeJobHTML(active);

  var hello =
    '<section class="hello"><div class="grow">' +
      '<div class="hello-kicker">' + greet + ',</div>' +
      '<div class="hello-name">' + MF.esc(name) + ' <span>' + MF.esc(u ? "" : "") + '</span></div>' +
      '<button class="area-btn" data-act="area-pick-home" aria-label="' + MF.L("এলাকা পরিবর্তন করুন", "Change area") + '">' + ic("pin", "ic-xs") + '<span>' + MF.esc(MF.areaName(st.areaId)) + ', ' + MF.L("ঢাকা", "Dhaka") + '</span>' + ic("down", "ic-xs") + '</button>' +
    '</div>' +
    '<button class="hello-avatar" data-act="go" data-to="' + (u ? "profile" : "login") + '" aria-label="' + MF.L("প্রোফাইল", "Profile") + '">' + (u ? MF.esc(initials) : ic("user", "ic-sm")) + '</button></section>';

  var search =
    '<button class="search-pill" data-act="go" data-to="search" aria-label="' + MF.L("খুঁজুন", "Search") + '">' + ic("search") +
      '<span class="grow">' + MF.L("খাবার, মুদি, ঔষধ বা দোকান খুঁজুন…", "Search food, grocery, medicine or stores…") + '</span>' +
      '<span class="go">' + ic("right", "ic-sm") + '</span></button>';

  var svc = '<div class="svc-grid">' + MF.D.SERVICES.map(function (s) {
    return '<button class="svc svc-photo" data-act="go" data-to="' + s.route.replace(/^#\//, "") + '" style="--c1:' + s.c1 + ';--c2:' + s.c2 + ';--d1:' + s.dark1 + ';--d2:' + s.dark2 + '">' +
      '<img src="' + MEDIA.svcImg(s.id) + '" alt="" loading="lazy" draggable="false"><span class="svc-shade"></span>' +
      '<span class="svc-art">' + s.emoji + '</span><span class="svc-txt"><span class="svc-name">' + MF.esc(MF.isEn() ? s.en : s.bn) + '</span><span class="svc-en">' + MF.esc(MF.isEn() ? s.bn : s.en) + '</span></span></button>';
  }).join("") + '</div>';

  var promos = MEDIA.BANNERS.map(function (b) {
    return '<button class="banner-slide" data-act="go" data-to="' + b.to + '" style="--tone:' + b.tone + '">' +
      '<img src="' + b.img + '" alt="" loading="lazy" draggable="false"><span class="banner-shade"></span>' +
      '<span class="banner-body"><span class="banner-kicker">' + ic("spark", "ic-xs") + ' ' + MF.esc(MF.pick(b.kicker)) + '</span>' +
      '<span class="banner-title">' + MF.esc(MF.pick(b.title)) + '</span>' +
      '<span class="banner-sub">' + MF.esc(MF.pick(b.sub)) + '</span>' +
      '<span class="banner-cta">' + MF.esc(MF.pick(b.cta)) + ' ' + ic("right", "ic-xs") + '</span></span></button>';
  }).join("");
  var promoSec = '<div class="promo-rail banner-rail" id="promoRail">' + promos + '</div><div class="dots" id="promoDots">' + MEDIA.BANNERS.map(function (_, i) { return '<i class="' + (i === 0 ? "on" : "") + '"></i>'; }).join("") + '</div>';

  var reorderSec = "";
  if (u && u.orders.length) {
    var cards = u.orders.slice(0, 4).map(function (o) {
      var s = MF.storeById(o.storeId); if (!s) return "";
      return '<div class="reorder-card"><div class="row">' + storePhoto(s, "art-sm", "") +
        '<div class="grow"><div class="store-row-name">' + MF.esc(MF.pick([s.bn, s.en])) + '</div><div class="tiny muted" style="margin-top:2px">' + MF.esc(MF.orderItemsText(o)) + '</div></div></div>' +
        '<div class="row-between" style="margin-top:10px"><span class="price">' + MF.money(o.total) + ' <small class="from" style="margin-left:4px">' + MF.esc(MF.fmtWhen(o.createdAt).split(",")[0]) + '</small></span>' +
        '<button class="btn btn-sm btn-green-soft" data-act="reorder" data-id="' + o.id + '">' + ic("refresh", "ic-xs") + MF.L("আবার অর্ডার", "Reorder") + '</button></div></div>';
    }).join("");
    if (cards) reorderSec = '<section class="sec">' + sectionHead(ic("refresh", "ic-sm") + MF.L("আবার অর্ডার করুন", "Order again"), MF.L("সব অর্ডার", "All orders"), "orders") + '<div class="hscroll">' + cards + '</div></section>';
  }

  var popular = MF.D.PRODUCTS.filter(function (p) { return p.tag === "popular" || p.tag === "best"; }).slice(0, 12);
  var popSec = '<section class="sec">' + sectionHead(ic("spark", "ic-sm") + MF.L("জনপ্রিয় খাবার ও পণ্য", "Popular picks"), MF.L("সব দেখুন", "See all"), "stores") + '<div class="prod-rail">' + popular.map(prodCardHTML).join("") + '</div></section>';

  var stores = MF.D.STORES.slice().sort(function (a, b) { return b.rating - a.rating; });
  var storeSec = '<section class="sec">' + sectionHead(ic("store", "ic-sm") + MF.L("কাছের দোকান ও রেস্টুরেন্ট", "Nearby stores & restaurants"), MF.L("সব দেখুন", "See all"), "stores") + '<div class="hscroll">' + stores.map(storeCardHTML).join("") + '</div></section>';

  var trust = '<div class="trust-strip">' +
    '<div class="trust-item">' + ic("shield") + '<span>' + MF.L("নিরাপদ পেমেন্ট", "Secure payment") + '</span></div>' +
    '<div class="trust-item">' + ic("bolt") + '<span>' + MF.L("দ্রুত ডেলিভারি", "Fast delivery") + '</span></div>' +
    '<div class="trust-item">' + ic("heart") + '<span>' + MF.L("বিশ্বস্ত সেবা", "Trusted service") + '</span></div></div>';

  var footLinks = '<div class="home-links"><a href="#/about">' + MF.L("আমাদের সম্পর্কে", "About us") + '</a><span>·</span><a href="#/help">' + MF.L("সহায়তা", "Help") + '</a><span>·</span><a href="#/policies">' + MF.L("পলিসি", "Policies") + '</a></div>' +
    '<div class="home-copy">Meera Foodi · meerafoodi.xyz<br>' + MF.L("সব মূল্য ভ্যাটসহ · ঢাকা, বাংলাদেশ", "All prices include VAT · Dhaka, Bangladesh") + '</div>';

  var html =
    '<header class="topbar"><div class="brand-plate"><img src="brand/wordmark.png?v=2.12.2" alt="Meera Foodi"></div>' +
      '<div class="top-actions">' +
        '<button class="icon-btn" data-act="toggle-theme" aria-label="' + MF.L("থিম পরিবর্তন", "Toggle theme") + '">' + ic(MF.state.theme === "dark" ? "sun" : "moon") + '</button>' +
        '<button class="icon-btn" data-act="open-notifications" aria-label="' + MF.L("নোটিফিকেশন", "Notifications") + '">' + ic("bell") + (unread ? '<span class="badge-dot">' + MF.num(unread) + '</span>' : "") + '</button>' +
      '</div></header>' +
    hello + search +
    '<div class="sec" style="padding-top:16px">' + svc + '</div>' +
    '<section class="sec" style="padding-top:14px">' + promoSec + '</section>' +
    (liveHtml ? '<section class="pad" style="padding-top:14px">' + liveHtml + '</section>' : "") +
    reorderSec + popSec + storeSec + trust + footLinks;

  return {
    html: html, tabs: true,
    onMount: function (root) {
      var rail = root.querySelector("#promoRail"), dots = root.querySelectorAll("#promoDots i");
      if (!rail || !dots.length) return;
      var ticking = false;
      rail.addEventListener("scroll", function () {
        if (ticking) return; ticking = true;
        requestAnimationFrame(function () {
          ticking = false;
          var slide = rail.firstElementChild; if (!slide) return;
          var w = slide.offsetWidth + 12;
          var idx = Math.max(0, Math.min(dots.length - 1, Math.round(rail.scrollLeft / w)));
          dots.forEach(function (d, i) { d.classList.toggle("on", i === idx); });
        });
      }, { passive: true });
    },
    live: function () {
      var a = activeJobOf(MF.me());
      if (!a) return "none:" + MF.unreadCount() + ":" + MF.state.lang + ":" + MF.state.theme;
      var k = a.kind === "order" ? MF.orderProgress(a.obj).key : a.kind === "ride" ? MF.rideProgress(a.obj).key : MF.parcelProgress(a.obj).key;
      return a.kind + ":" + a.id + ":" + k + ":" + MF.unreadCount();
    }
  };
}

/* ------------------------------- SEARCH ------------------------------- */
var SEARCH = { q: "" };
function searchMatch(q) {
  q = q.toLowerCase().trim();
  var words = q.split(/\s+/).filter(Boolean);
  var prods = [], stores = [];
  if (!words.length) return { prods: prods, stores: stores };
  MF.D.PRODUCTS.forEach(function (p) {
    var s = MF.storeById(p.storeId);
    var hay = (p.bn + " " + p.en + " " + p.descBn + " " + p.descEn + " " + (MF.D.CATS[p.cat] || []).join(" ") + " " + (s ? s.bn + " " + s.en + " " + s.tagsBn.join(" ") + " " + s.tagsEn.join(" ") + " " + s.areaBn + " " + s.areaEn : "")).toLowerCase();
    if (words.every(function (w) { return hay.indexOf(w) >= 0; })) prods.push(p);
  });
  MF.D.STORES.forEach(function (s) {
    var hay = (s.bn + " " + s.en + " " + s.tagsBn.join(" ") + " " + s.tagsEn.join(" ") + " " + s.areaBn + " " + s.areaEn + " " + s.promoBn + " " + s.promoEn).toLowerCase();
    if (words.every(function (w) { return hay.indexOf(w) >= 0; })) stores.push(s);
  });
  return { prods: prods, stores: stores };
}
var SEARCH_TRENDING = [
  ["বিরিয়ানি", "Biryani"], ["কাচ্চি", "Kacchi"], ["বার্গার", "Burger"], ["কেক", "Cake"], ["চাল", "Rice"], ["ইয়ারবাডস", "Earbuds"], ["পাঞ্জাবি", "Panjabi"], ["ঔষধ", "Medicine"]
];
function searchResultsHTML(q) {
  q = String(q || "").trim();
  var rec = MF.state.recent || [];
  if (!q) {
    var top = MF.D.STORES.slice().sort(function (a, b) { return b.rating - a.rating; }).slice(0, 5);
    return (rec.length ? '<div class="sec" style="padding-top:6px"><div class="sec-head"><div class="sec-title" style="font-size:15px">' + MF.L("সাম্প্রতিক খোঁজ", "Recent searches") + '</div><button class="text-btn" data-act="clear-recent">' + MF.L("মুছুন", "Clear") + '</button></div><div class="chips pad">' + rec.map(function (r) { return '<button class="chip" data-act="search-chip" data-q="' + MF.esc(r) + '">' + ic("clock", "ic-xs") + MF.esc(r) + '</button>'; }).join("") + '</div></div>' : "") +
      '<div class="sec" style="padding-top:10px"><div class="sec-head"><div class="sec-title" style="font-size:15px">' + MF.L("জনপ্রিয় খোঁজ", "Trending searches") + '</div></div><div class="chips pad">' + SEARCH_TRENDING.map(function (t) { return '<button class="chip" data-act="search-chip" data-q="' + MF.esc(MF.isEn() ? t[1] : t[0]) + '">' + ic("search", "ic-xs") + MF.esc(MF.isEn() ? t[1] : t[0]) + '</button>'; }).join("") + '</div></div>' +
      '<div class="sec"><div class="sec-head"><div class="sec-title" style="font-size:15px">' + MF.L("জনপ্রিয় দোকান", "Top rated stores") + '</div></div><div class="vlist pad">' + top.map(storeRowHTML).join("") + '</div></div>';
  }
  var res = searchMatch(q);
  if (!res.prods.length && !res.stores.length) {
    return emptyHTML("🔍", MF.L("কিছু পাওয়া যায়নি", "Nothing found"), MF.L("“" + q + "” এর জন্য কোনো পণ্য বা দোকান পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজে দেখুন।", "No products or stores matched “" + q + "”. Try a different word."), null);
  }
  var h = "";
  if (res.prods.length) h += '<div class="sec" style="padding-top:4px"><div class="sec-head"><div class="sec-title" style="font-size:15px">' + MF.L("পণ্য", "Products") + ' <span class="pill">' + MF.num(res.prods.length) + '</span></div></div><div class="vlist pad">' + res.prods.slice(0, 24).map(function (p) { return prodRowHTML(p, true); }).join("") + '</div></div>';
  if (res.stores.length) h += '<div class="sec"><div class="sec-head"><div class="sec-title" style="font-size:15px">' + MF.L("দোকান", "Stores") + ' <span class="pill">' + MF.num(res.stores.length) + '</span></div></div><div class="vlist pad">' + res.stores.map(storeRowHTML).join("") + '</div></div>';
  return h;
}
function viewSearch() {
  var html = subbarHTML(MF.L("খুঁজুন", "Search"), { right: "" }) +
    '<div class="pad" style="padding-bottom:8px"><form class="input-wrap" data-form="search" autocomplete="off">' + ic("search", "ic-sm") +
      '<input class="input" id="searchInput" data-input="search" type="search" enterkeyhint="search" value="' + MF.esc(SEARCH.q) + '" placeholder="' + MF.L("খাবার, মুদি, ঔষধ বা দোকান…", "Food, grocery, medicine or stores…") + '" aria-label="' + MF.L("খুঁজুন", "Search") + '">' +
    '</form></div>' +
    '<div id="searchResults">' + searchResultsHTML(SEARCH.q) + '</div>';
  return {
    html: html, plain: true,
    onMount: function (root) {
      var inp = root.querySelector("#searchInput");
      if (inp) setTimeout(function () { try { inp.focus(); } catch (e) {} }, 120);
    }
  };
}
function setSearchQuery(q, fromInput) {
  SEARCH.q = q;
  var box = document.getElementById("searchResults");
  if (box) box.innerHTML = searchResultsHTML(q);
  if (!fromInput) {
    var inp = document.getElementById("searchInput");
    if (inp) inp.value = q;
  }
  // remember recent search when it has results
  q = String(q || "").trim();
  if (q.length >= 2) {
    var r = searchMatch(q);
    if (r.prods.length || r.stores.length) {
      var rec = MF.state.recent || [];
      MF.state.recent = [q].concat(rec.filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); })).slice(0, 6);
      MF.save();
    }
  }
}

/* ------------------------------- STORES ------------------------------- */
var STORES_FILTER = { service: "all", sort: "rating" };
function viewStores(params, query) {
  if (query && query.service) STORES_FILTER.service = query.service;
  var list = MF.D.STORES.filter(function (s) { return STORES_FILTER.service === "all" || s.service === STORES_FILTER.service; });
  if (STORES_FILTER.sort === "fast") list.sort(function (a, b) { return a.eta[1] - b.eta[1]; });
  else if (STORES_FILTER.sort === "fee") list.sort(function (a, b) { return a.fee - b.fee; });
  else list.sort(function (a, b) { return b.rating - a.rating; });
  var svcChips = [["all", MF.L("সব", "All")], ["food", MF.L("খাবার", "Food")], ["grocery", MF.L("গ্রোসারি", "Grocery")], ["shop", MF.L("শপিং", "Shopping")], ["pharmacy", MF.L("ফার্মা", "Pharmacy")]];
  var sortChips = [["rating", MF.L("জনপ্রিয়", "Top rated")], ["fast", MF.L("দ্রুত ডেলিভারি", "Fastest")], ["fee", MF.L("কম চার্জ", "Lowest fee")]];
  var html = subbarHTML(MF.L("সব দোকান", "All stores"), { right: '<a class="icon-btn" href="#/search" aria-label="' + MF.L("খুঁজুন", "Search") + '">' + ic("search", "ic-sm") + '</a>' }) +
    '<div class="chip-scroll" style="padding-top:2px">' + svcChips.map(function (c) { return '<button class="chip' + (STORES_FILTER.service === c[0] ? " on" : "") + '" data-act="stores-service" data-v="' + c[0] + '">' + MF.esc(c[1]) + '</button>'; }).join("") + '</div>' +
    '<div class="chip-scroll" style="padding-top:2px">' + sortChips.map(function (c) { return '<button class="chip' + (STORES_FILTER.sort === c[0] ? " on" : "") + '" data-act="stores-sort" data-v="' + c[0] + '">' + (STORES_FILTER.sort === c[0] ? ic("check", "ic-xs") : "") + MF.esc(c[1]) + '</button>'; }).join("") + '</div>' +
    '<div class="vlist pad" style="padding-top:10px">' + (list.length ? list.map(storeRowHTML).join("") : emptyHTML("🏪", MF.L("কোনো দোকান নেই", "No stores here"), MF.L("এই ক্যাটেগরিতে এখন কোনো দোকান নেই। অন্য ক্যাটেগরি দেখুন।", "There are no stores in this category yet. Try another one."), null)) + '</div>';
  return { html: html, plain: true };
}

/* ------------------------------- STORE -------------------------------- */
var STORE_CAT = { id: null, cat: "all" };
function viewStore(params) {
  var id = params[0];
  var s = MF.storeById(id);
  if (!s) return { html: subbarHTML(MF.L("দোকান", "Store")) + emptyHTML("🏪", MF.L("দোকানটি পাওয়া যায়নি", "Store not found"), MF.L("দোকানটি সরানো হয়েছে বা লিংকটি সঠিক নয়।", "This store has moved or the link is not valid."), { label: MF.L("সব দোকান দেখুন", "Browse stores"), to: "stores" }), plain: true };
  if (STORE_CAT.id !== s.id) { STORE_CAT = { id: s.id, cat: "all" }; }
  var prods = MF.productsOf(s.id);
  var cats = [];
  prods.forEach(function (p) { if (cats.indexOf(p.cat) < 0) cats.push(p.cat); });
  var shown = STORE_CAT.cat === "all" ? prods : prods.filter(function (p) { return p.cat === STORE_CAT.cat; });
  var grouped = [];
  cats.forEach(function (c) {
    var items = shown.filter(function (p) { return p.cat === c; });
    if (items.length) grouped.push({ cat: c, items: items });
  });
  var promo = MF.pick([s.promoBn, s.promoEn]);
  var hero =
    '<section class="store-hero" style="--g1:' + s.c1 + ';--g2:' + s.c2 + '">' +
      '<div class="store-hero-top"><button class="icon-btn" data-act="back" aria-label="' + MF.L("পেছনে", "Back") + '">' + ic("back") + '</button>' +
        '<button class="icon-btn" data-act="share-store" data-id="' + s.id + '" aria-label="' + MF.L("শেয়ার করুন", "Share") + '">' + ic("share", "ic-sm") + '</button></div>' +
      '<div class="store-hero-main"><div class="store-hero-emoji">' + s.emoji + '</div>' +
        '<div class="grow"><div class="store-hero-name">' + MF.esc(MF.pick([s.bn, s.en])) + '</div>' +
          '<div class="store-hero-tags">' + MF.esc((MF.isEn() ? s.tagsEn : s.tagsBn).join(" · ")) + '</div>' +
          '<div class="store-hero-tags" style="margin-top:2px">' + MF.esc(MF.pick([s.areaBn, s.areaEn])) + '</div></div></div>' +
      '<div class="store-facts">' +
        '<span class="fact">' + icf("star", "ic-xs") + ' ' + MF.num(s.rating) + ' (' + MF.num(s.reviews) + ')</span>' +
        '<span class="fact">' + ic("clock", "ic-xs") + ' ' + etaText(s) + '</span>' +
        '<span class="fact">' + ic("bike", "ic-xs") + ' ' + MF.L("ডেলিভারি " + MF.money(s.fee), MF.money(s.fee) + " delivery") + '</span>' +
      '</div></section>' +
    (promo ? '<div class="store-promo-bar">' + ic("tag", "ic-sm") + '<span>' + MF.esc(promo) + '</span></div>' : "") +
    '<div class="cat-bar"><div class="chip-scroll" style="padding-bottom:2px">' +
      '<button class="chip' + (STORE_CAT.cat === "all" ? " on" : "") + '" data-act="store-cat" data-cat="all" data-target="storeTop">' + MF.L("সব", "All") + ' · ' + MF.num(prods.length) + '</button>' +
      cats.map(function (c) { return '<button class="chip' + (STORE_CAT.cat === c ? " on" : "") + '" data-act="store-cat" data-cat="' + c + '" data-target="cat-' + c + '">' + MF.esc(MF.catName(c)) + '</button>'; }).join("") +
    '</div></div>' +
    '<div id="storeTop"></div>';
  var body = grouped.map(function (g) {
    return '<section class="sec" style="padding-top:8px"><div class="pad"><div class="cat-title" id="cat-' + g.cat + '">' + MF.esc(MF.catName(g.cat)) + ' <small>' + MF.L(MF.num(g.items.length) + "টি আইটেম", MF.num(g.items.length) + " items") + '</small></div></div>' +
      '<div class="vlist pad" style="padding-top:8px">' + g.items.map(function (p) { return prodRowHTML(p, false); }).join("") + '</div></section>';
  }).join("");
  if (!body) body = emptyHTML("🍽️", MF.L("কোনো পণ্য নেই", "No items"), MF.L("এই ক্যাটেগরিতে এখন কোনো পণ্য নেই।", "There are no items in this category yet."), null);
  var info = '<div class="pad" style="padding-top:18px"><div class="card-soft card-pad small muted" style="line-height:1.6">' +
    '<b style="color:var(--ink)">' + MF.esc(MF.pick([s.bn, s.en])) + '</b><br>' + MF.esc(MF.L("ঠিকানা: ", "Address: ")) + MF.esc(MF.pick([s.areaBn, s.areaEn])) + ' · ' + MF.esc(MF.L("খোলা প্রতিদিন সকাল ৯টা – রাত ১১টা", "Open daily 9:00 AM – 11:00 PM")) +
    '<br>' + MF.esc(MF.L("দামে ভ্যাট অন্তর্ভুক্ত। ছবি ও বিবরণ দোকানদারের দেওয়া তথ্যের ভিত্তিতে।", "Prices include VAT. Descriptions are based on store information.")) + '</div></div>';
  return {
    html: hero + body + info, plain: true,
    live: function () { return "store:" + s.id + ":" + MF.cartCount(); },
    onMount: function () {
      // ensure the active chip is scrolled into view
      var on = document.querySelector(".cat-bar .chip.on");
      if (on && on.scrollIntoView) { try { on.scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) { on.scrollIntoView(false); } }
    }
  };
}

/* -------------------------------- CART -------------------------------- */
var CART = { code: "", err: "" };
function couponBlockHTML(b) {
  if (b.coupon && b.couponOk) {
    return '<div class="applied-coupon"><div><b>' + b.coupon.code + '</b><div class="tiny" style="color:var(--ink-2);margin-top:2px">' + MF.esc(MF.isEn() ? b.coupon.titleEn : b.coupon.titleBn) + (b.coupon.kind === "delivery" ? "" : " · −" + MF.money(b.discount)) + '</div></div>' +
      '<button class="text-btn" data-act="remove-coupon">' + MF.L("সরান", "Remove") + '</button></div>';
  }
  var warn = "";
  if (b.coupon && !b.couponOk) {
    warn = '<div class="alert alert-warn mt-2"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div class="grow">' + MF.L("<b>" + b.coupon.code + "</b> এখনো প্রযোজ্য নয়। আরও " + MF.money(b.couponGap) + " যোগ করলে ছাড় পাবেন।", "<b>" + b.coupon.code + "</b> is not applied yet. Add " + MF.money(b.couponGap) + " more to unlock it.") + '</div><button class="text-btn" data-act="remove-coupon">' + MF.L("সরান", "Remove") + '</button></div>';
  }
  var sugg = MF.D.OFFERS.filter(function (o) { return o.code !== MF.state.coupon; }).map(function (o) {
    var ok = b.subtotal >= o.min;
    return '<button class="chip" data-act="apply-offer" data-code="' + o.code + '">' + ic("tag", "ic-xs") + o.code + ' · ' + MF.esc(MF.L(o.kind === "delivery" ? "ফ্রি ডেলিভারি" : (o.kind === "flat" ? MF.money(o.value) + " ছাড়" : o.value + "% ছাড়"), o.kind === "delivery" ? "Free delivery" : (o.kind === "flat" ? MF.money(o.value) + " off" : o.value + "% off"))) + (ok ? "" : " (" + MF.money(o.min) + "+)") + '</button>';
  }).join("");
  return '<form class="coupon-box" data-form="coupon" autocomplete="off"><div class="input-wrap">' + ic("tag", "ic-sm") +
    '<input class="input" id="couponInput" data-input="coupon" value="' + MF.esc(CART.code) + '" placeholder="' + MF.L("কুপন কোড লিখুন", "Enter coupon code") + '" autocapitalize="characters" aria-label="' + MF.L("কুপন কোড", "Coupon code") + '"></div>' +
    '<button class="btn btn-green" type="submit">' + MF.L("প্রয়োগ", "Apply") + '</button></form>' +
    (CART.err ? '<div class="field-err mt-1" role="alert">' + ic("alert", "ic-xs") + ' ' + MF.esc(CART.err) + '</div>' : "") +
    warn + '<div class="chips mt-2">' + sugg + '</div>';
}
function viewCart() {
  var b = MF.calcBill();
  var head = subbarHTML(MF.L("আপনার কার্ট", "Your cart"), { right: b.lines.length ? '<button class="icon-btn" data-act="clear-cart" aria-label="' + MF.L("কার্ট খালি করুন", "Clear cart") + '">' + ic("trash", "ic-sm") + '</button>' : "" });
  if (!b.lines.length) {
    return { html: head + emptyHTML("🛒", MF.L("কার্ট খালি", "Your cart is empty"), MF.L("পছন্দের খাবার, মুদি বা পণ্য যোগ করে অর্ডার শুরু করুন।", "Add your favourite food, groceries or products to start an order."), { label: MF.L("কেনাকাটা শুরু করুন", "Start shopping"), to: "stores", icon: "bag" }), plain: true };
  }
  var s = b.store;
  var items = b.lines.map(function (l, idx) {
    var pal = prodPalette(l.product);
    return '<div class="cart-item"><div class="art art-photo"><img src="' + MEDIA.prodImg(l.product) + '" alt="" loading="lazy" draggable="false"><span class="art-emoji">' + l.product.emoji + '</span></div>' +
      '<div class="grow"><div class="cart-item-name">' + MF.esc(MF.pick([l.product.bn, l.product.en])) + '</div>' +
      (l.variant ? '<div class="cart-item-var">' + MF.esc(l.variant) + ' · ' + MF.money(l.unit) + '</div>' : '<div class="cart-item-var">' + MF.esc(MF.catName(l.product.cat)) + '</div>') +
      '<div class="cart-item-foot"><span class="price">' + MF.money(l.line) + '</span>' + stepperHTML(l.pid, l.vi, l.qty) + '</div></div>' +
      '<button class="remove-btn" data-act="cart-remove" data-pid="' + l.pid + '" data-vi="' + l.vi + '" aria-label="' + MF.L("সরান", "Remove") + '">' + ic("trash", "ic-sm") + '</button></div>';
  }).join("");
  var html = head +
    '<div class="pad" style="display:flex;flex-direction:column;gap:12px">' +
      '<a class="card-soft card-pad row" href="#/store/' + s.id + '" style="text-decoration:none">' + storePhoto(s, "art-sm", "") +
        '<span class="grow"><span class="store-row-name" style="display:block">' + MF.esc(MF.pick([s.bn, s.en])) + '</span><span class="tiny muted">' + MF.esc(MF.pick([s.areaBn, s.areaEn])) + ' · ' + MF.L("ডেলিভারি " + etaText(s), etaText(s) + " delivery") + '</span></span>' +
        '<span class="pill pill-green">' + ic("clock", "ic-xs") + ' ' + etaText(s) + '</span></a>' +
      '<div class="vlist">' + items + '</div>' +
      '<a class="text-btn" href="#/store/' + s.id + '">' + ic("plus", "ic-xs") + MF.L("এই দোকান থেকে আরও যোগ করুন", "Add more from this store") + '</a>' +
      '<div class="card card-pad"><div class="h3" style="margin-bottom:10px;display:flex;align-items:center;gap:6px">' + ic("tag", "ic-sm") + MF.L("কুপন ও ছাড়", "Coupons & offers") + '</div>' + couponBlockHTML(b) + '</div>' +
      '<div class="card card-pad"><div class="h3" style="margin-bottom:10px;display:flex;align-items:center;gap:6px">' + ic("receipt", "ic-sm") + MF.L("বিলের বিবরণ", "Bill details") + '</div>' + billHTML(b) + '</div>' +
      '<div class="hint" style="display:flex;gap:8px;align-items:flex-start">' + ic("shield", "ic-sm") + '<span>' + MF.L("কার্ট ও ওয়ালেট আপনার অ্যাকাউন্টের সাথে সেভ থাকে। পেমেন্ট ক্যাশ অন ডেলিভারি অথবা Meera Wallet দিয়ে করতে পারবেন।", "Your cart and wallet stay saved with your account. Pay by cash on delivery or with Meera Wallet.") + '</span></div>' +
    '</div>' +
    '<div class="sticky-cta"><div class="cta-total"><span>' + MF.L("সর্বমোট", "Total") + '</span><b>' + MF.money(b.total) + '</b></div>' +
      '<button class="btn btn-primary btn-lg" data-act="go-checkout">' + MF.L("চেকআউটে যান", "Proceed to checkout") + ' ' + ic("right", "ic-sm") + '</button></div>';
  return { html: html, sticky: true, live: function () { return "cart:" + MF.cartCount() + ":" + b.total + ":" + (MF.state.coupon || "") + ":" + MF.isLoggedIn(); } };
}

/* ------------------------------ CHECKOUT ------------------------------ */
var CO = { addressId: null, payment: "cod", note: "", err: "" };
function viewCheckout() {
  var b = MF.calcBill();
  var u = MF.me();
  var head = subbarHTML(MF.L("চেকআউট", "Checkout"));
  if (!b.lines.length) {
    return { html: head + emptyHTML("🛒", MF.L("কার্ট খালি", "Your cart is empty"), MF.L("চেকআউট করতে আগে কার্টে পণ্য যোগ করুন।", "Add items to your cart before checking out."), { label: MF.L("কেনাকাটা করুন", "Go shopping"), to: "stores", icon: "bag" }), plain: true };
  }
  if (!u) {
    return { html: head + emptyHTML("🔐", MF.L("চেকআউট করতে লগইন করুন", "Log in to checkout"), MF.L("আপনার কার্ট ও পছন্দের ঠিকানা সংরক্ষিত থাকবে। লগইন করলেই অর্ডার সম্পন্ন করতে পারবেন।", "Your cart is saved. Log in to complete your order with a saved address."), { label: MF.L("লগইন / রেজিস্টার", "Log in / Register"), to: "login?next=checkout", icon: "user" }), plain: true };
  }
  var addrs = u.addresses;
  var sel = CO.addressId ? MF.addressById(CO.addressId) : null;
  if (!sel) { sel = MF.defaultAddress(); if (sel) CO.addressId = sel.id; }
  if (CO.payment === "wallet" && u.wallet.balance < b.total) CO.payment = "cod";
  var addrHtml;
  if (sel) {
    var a = MF.areaById(sel.areaId);
    addrHtml = '<div class="addr-card on"><span class="addr-pin">' + ic("pin", "ic-sm") + '</span><div class="grow"><div class="addr-label">' + MF.esc(sel.label) + (sel.def ? '<span class="pill pill-green">' + MF.L("ডিফল্ট", "Default") + '</span>' : "") + '</div>' +
      '<div class="addr-line">' + MF.esc(sel.line) + ', ' + MF.esc(a ? (MF.isEn() ? a[1] : a[2]) : "") + ', ' + MF.L("ঢাকা", "Dhaka") + '</div>' +
      '<div class="addr-line" style="margin-top:4px">' + ic("phone", "ic-xs") + ' ' + MF.esc(sel.name) + ' · <span class="num">' + MF.esc(sel.phone) + '</span></div></div>' +
      '<button class="text-btn" data-act="co-address">' + MF.L("পরিবর্তন", "Change") + '</button></div>';
  } else {
    addrHtml = '<button class="addr-card" data-act="address-add" style="border-style:dashed"><span class="addr-pin">' + ic("plus", "ic-sm") + '</span><span class="grow" style="text-align:left"><span class="addr-label">' + MF.L("ডেলিভারি ঠিকানা যোগ করুন", "Add a delivery address") + '</span><span class="addr-line">' + MF.L("বাসা বা অফিসের ঠিকানা যোগ করে অর্ডার সম্পন্ন করুন।", "Add your home or office address to complete the order.") + '</span></span>' + ic("right", "ic-sm") + '</button>';
  }
  var canWallet = u.wallet.balance >= b.total;
  var payOpt = function (val, icon, name, sub, disabled, pill) {
    var on = CO.payment === val && !disabled;
    return '<button class="pay-opt' + (on ? " on" : "") + (disabled ? " disabled" : "") + '" data-act="co-pay" data-v="' + val + '"' + (disabled ? " disabled" : "") + ' aria-pressed="' + (on ? "true" : "false") + '">' +
      '<span class="pay-ic">' + icon + '</span><span class="grow" style="text-align:left"><span class="pay-name">' + MF.esc(name) + (pill ? ' <span class="pill pill-amber">' + MF.esc(pill) + '</span>' : "") + '</span><span class="pay-sub" style="display:block">' + MF.esc(sub) + '</span></span>' +
      (disabled ? ic("lock", "ic-sm") : '<span class="pay-radio"></span>') + '</button>';
  };
  var pays =
    payOpt("cod", ic("cash"), MF.L("ক্যাশ অন ডেলিভারি", "Cash on delivery"), MF.L("পণ্য হাতে পেয়ে নগদ পরিশোধ করুন", "Pay in cash when your order arrives"), false, "") +
    payOpt("wallet", ic("wallet"), MF.L("Meera Wallet", "Meera Wallet"), canWallet ? MF.L("ব্যালেন্স " + MF.money(u.wallet.balance) + " · ২% ক্যাশব্যাক", "Balance " + MF.money(u.wallet.balance) + " · 2% cashback") : MF.L("ব্যালেন্স " + MF.money(u.wallet.balance) + " — এই অর্ডারের জন্য যথেষ্ট নয়", "Balance " + MF.money(u.wallet.balance) + " — not enough for this order"), !canWallet, "") +
    payOpt("bkash", '<span class="pay-ic-txt">bKash</span>', "bKash", MF.L("মোবাইল ওয়ালেট পেমেন্ট", "Mobile wallet payment"), true, MF.L("শীঘ্রই আসছে", "Coming soon")) +
    payOpt("nagad", '<span class="pay-ic-txt">Nagad</span>', "Nagad", MF.L("মোবাইল ওয়ালেট পেমেন্ট", "Mobile wallet payment"), true, MF.L("শীঘ্রই আসছে", "Coming soon")) +
    payOpt("card", ic("card"), MF.L("কার্ড ও ব্যাংক", "Card & bank"), MF.L("SSLCommerz গেটওয়ে", "SSLCommerz gateway"), true, MF.L("শীঘ্রই আসছে", "Coming soon"));
  var eta = MF.L("স্ট্যান্ডার্ড ডেলিভারি", "Standard delivery") + " · " + MF.L("আনুমানিক ", "approx. ") + etaText(b.store);
  var html = head +
    '<div class="pad" style="display:flex;flex-direction:column;gap:12px">' +
      '<div class="card card-pad"><div class="row-between" style="margin-bottom:10px"><div class="h3 row" style="gap:6px">' + ic("pin", "ic-sm") + MF.L("ডেলিভারি ঠিকানা", "Delivery address") + '</div></div>' + addrHtml + '</div>' +
      '<div class="card card-pad"><div class="h3 row" style="gap:6px;margin-bottom:6px">' + ic("clock", "ic-sm") + MF.L("ডেলিভারির সময়", "Delivery time") + '</div><div class="small muted">' + MF.esc(eta) + ' · ' + MF.esc(MF.pick([b.store.bn, b.store.en])) + '</div></div>' +
      '<div class="card card-pad"><div class="h3 row" style="gap:6px;margin-bottom:10px">' + ic("card", "ic-sm") + MF.L("পেমেন্ট পদ্ধতি", "Payment method") + '</div><div style="display:flex;flex-direction:column;gap:8px">' + pays + '</div>' +
        (canWallet ? '<div class="hint mt-2">' + ic("spark", "ic-xs") + ' ' + MF.L("Meera Wallet দিয়ে পেমেন্ট করলে অর্ডার ডেলিভারির পর ২% ক্যাশব্যাক ফেরত পাবেন।", "Pay with Meera Wallet and get 2% cashback after delivery.") + '</div>' : "") + '</div>' +
      '<div class="card card-pad"><div class="h3 row" style="gap:6px;margin-bottom:10px">' + ic("edit", "ic-sm") + MF.L("ডেলিভারি নোট", "Delivery note") + '</div>' +
        '<textarea class="textarea" data-input="co-note" maxlength="200" placeholder="' + MF.L("যেমন: রিং বেল দিন, ফ্ল্যাট ৪বি, দরজায় দিন…", "e.g. Ring the bell, flat 4B, leave at the door…") + '">' + MF.esc(CO.note) + '</textarea></div>' +
      '<div class="card card-pad"><div class="h3 row" style="gap:6px;margin-bottom:10px">' + ic("receipt", "ic-sm") + MF.L("অর্ডারের সারসংক্ষেপ", "Order summary") + '</div>' +
        '<div class="small muted" style="margin-bottom:10px;line-height:1.6">' + b.lines.map(function (l) { return MF.esc(MF.pick([l.product.bn, l.product.en])) + (l.variant ? ' (' + MF.esc(l.variant) + ')' : "") + ' × ' + MF.num(l.qty); }).join("<br>") + '</div>' +
        billHTML(b, CO.payment === "wallet" ? "Meera Wallet" : CO.payment === "cod" ? MF.L("ক্যাশ অন ডেলিভারি", "Cash on delivery") : "bKash") + '</div>' +
      (CO.err ? '<div class="alert alert-err"><span aria-hidden="true">' + ic("alert", "ic-sm") + '</span><div>' + MF.esc(CO.err) + '</div></div>' : "") +
      '<div class="hint" style="text-align:center">' + MF.L("অর্ডার নিশ্চিত করার মাধ্যমে আপনি আমাদের শর্তাবলীতে সম্মত হচ্ছেন।", "By placing the order you agree to our terms of service.") + '</div>' +
    '</div>' +
    '<div class="sticky-cta"><div class="cta-total"><span>' + MF.L("প্রদেয়", "Payable") + '</span><b>' + MF.money(b.total) + '</b></div>' +
      '<button class="btn btn-primary btn-lg" data-act="place-order">' + ic("check", "ic-sm") + MF.L("অর্ডার নিশ্চিত করুন", "Place order") + '</button></div>';
  return { html: html, sticky: true, live: function () { return "co:" + b.total + ":" + (CO.payment) + ":" + (CO.addressId || "") + ":" + MF.isLoggedIn() + ":" + (MF.state.coupon || ""); } };
}
ACTS["co-address"] = function () {
  var u = MF.me(); if (!u) return;
  var html = u.addresses.map(function (a) {
    var ar = MF.areaById(a.areaId);
    return '<button class="addr-card' + (a.id === CO.addressId ? " on" : "") + '" data-act="co-addr-opt" data-id="' + a.id + '" style="margin-bottom:8px"><span class="addr-pin">' + ic("pin", "ic-sm") + '</span><span class="grow" style="text-align:left"><span class="addr-label">' + MF.esc(a.label) + (a.def ? '<span class="pill pill-green">' + MF.L("ডিফল্ট", "Default") + '</span>' : "") + '</span><span class="addr-line">' + MF.esc(a.line) + ', ' + MF.esc(ar ? (MF.isEn() ? ar[1] : ar[2]) : "") + '</span></span>' + (a.id === CO.addressId ? ic("check", "ic-sm") : "") + '</button>';
  }).join("");
  MF.openSheet({
    title: MF.L("ডেলিভারি ঠিকানা বেছে নিন", "Choose delivery address"),
    html: '<div>' + html + '</div><button class="btn btn-green btn-block mt-2" data-act="address-add">' + ic("plus", "ic-sm") + MF.L("নতুন ঠিকানা যোগ করুন", "Add new address") + '</button>'
  });
};
ACTS["co-addr-opt"] = function (el) { CO.addressId = el.getAttribute("data-id"); MF.closeSheet(); window.__meeraRender(); };
ACTS["co-pay"] = function (el) { if (el.hasAttribute("disabled")) return; CO.payment = el.getAttribute("data-v"); CO.err = ""; window.__meeraRender(); };
INPUTS["co-note"] = function (el) { CO.note = el.value; };
ACTS["place-order"] = function () {
  CO.err = "";
  var r = MF.placeOrder({ addressId: CO.addressId, payment: CO.payment, note: CO.note });
  if (r.err) {
    if (r.err === "auth") { MF.navigate("login?next=checkout"); return; }
    CO.err = r.err; MF.toast(r.err, "err"); window.__meeraRender(); return;
  }
  CO.note = ""; CO.payment = "cod"; CO.addressId = null; CO.err = "";
  MF.haptic(25);
  MF.navigate("order/" + r.id, true);
  MF.toast(MF.L("অর্ডার সফলভাবে নিশ্চিত হয়েছে!", "Order placed successfully!"), "ok");
};

/* --------------------------- ORDER TRACKING --------------------------- */
var SHARE = { tmp: null };
function shareText(text) {
  try {
    if (window.MeeraNative && window.MeeraNative.share) { window.MeeraNative.share(text); return; }
  } catch (e) {}
  if (navigator.share) { navigator.share({ title: "Meera Foodi", text: text }).catch(function () {}); return; }
  shareCopy(text);
}
function shareCopy(text) {
  var done = function () { MF.toast(MF.L("কপি হয়েছে", "Copied to clipboard"), "ok"); };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text); done(); }); return; }
  } catch (e) {}
  legacyCopy(text); done();
}
function legacyCopy(text) {
  try {
    var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
  } catch (e) {}
}
function paymentLabel(p) { return p === "wallet" ? "Meera Wallet" : p === "cod" ? MF.L("ক্যাশ অন ডেলিভারি", "Cash on delivery") : p === "cash" ? MF.L("নগদ (হাতে)", "Cash") : p === "bkash" ? "bKash" : p === "nagad" ? "Nagad" : p === "card" ? MF.L("কার্ড", "Card") : String(p); }

function viewOrder(params) {
  var o = MF.orderById(params[0]);
  var backBtn = '<button class="icon-btn" data-act="back" data-to="orders" aria-label="' + MF.L("পেছনে", "Back") + '">' + ic("back") + '</button>';
  if (!o) return { html: '<header class="subbar">' + backBtn + '<div class="subbar-title">' + MF.L("অর্ডার", "Order") + '</div></header>' + emptyHTML("🧾", MF.L("অর্ডার পাওয়া যায়নি", "Order not found"), MF.L("এই অর্ডারটি খুঁজে পাওয়া যায়নি।", "We could not find this order."), { label: MF.L("আমার অর্ডার", "My orders"), to: "orders" }), plain: true };
  var s = MF.storeById(o.storeId) || { emoji: "🧾", bn: "দোকান", en: "Store", c1: "#083D2E", c2: "#1E8A68", areaBn: "ঢাকা", areaEn: "Dhaka" };
  var pr = MF.orderProgress(o), el = MF.elapsedOf(o);
  var active = !pr.cancelled && !pr.done;
  var statusKey = pr.cancelled ? "cancelled" : pr.key;
  var etaTxt = pr.cancelled ? "" : pr.done ? MF.L("পৌঁছে গেছে", "Arrived") : MF.fmtDuration(pr.remaining) + " " + MF.L("বাকি", "left");
  var hero;
  if (pr.cancelled) {
    hero = '<div class="card card-pad center" style="background:var(--red-soft);border-color:transparent"><div style="font-size:38px">😔</div><div class="h2 mt-1">' + MF.L("অর্ডার বাতিল হয়েছে", "Order cancelled") + '</div><p class="small muted mt-1">' + (o.payment === "wallet" ? MF.L(MF.money(o.total) + " ওয়ালেটে ফেরত দেওয়া হয়েছে।", MF.money(o.total) + " has been refunded to your wallet.") : MF.L("এই অর্ডারের জন্য কোনো টাকা কাটা হয়নি।", "No money was charged for this order.")) + '</p></div>';
  } else if (pr.done) {
    var cb = Math.round(o.total * 0.02);
    hero = '<div class="card card-pad center" style="background:var(--green-soft);border-color:transparent"><div class="success-badge" style="width:70px;height:70px;border-radius:24px">' + ic("check", "ic-lg") + '</div><div class="h2">' + MF.L("অর্ডার ডেলিভারি সম্পন্ন!", "Order delivered!") + '</div><p class="small muted mt-1">' + MF.L("স্বাদ উপভোগ করুন। ধন্যবাদ Meera Foodi বেছে নেওয়ার জন্য।", "Enjoy your meal. Thank you for choosing Meera Foodi.") + (cb > 0 ? ' ' + MF.L(MF.money(cb) + " ক্যাশব্যাক ওয়ালেটে যোগ হয়েছে।", MF.money(cb) + " cashback added to wallet.") : "") + '</p></div>';
  } else {
    hero = '<div class="card card-pad" style="background:linear-gradient(135deg,var(--green-2),var(--green));color:#fff;border-color:transparent;box-shadow:0 16px 34px rgba(8,61,46,.26)">' +
      '<div class="row-between"><span class="pill" style="background:rgba(255,255,255,.16);color:#fff">' + ic("clock", "ic-xs") + ' ' + MF.esc(etaTxt) + '</span><span class="pill" style="background:rgba(255,255,255,.16);color:#fff">#' + MF.esc(o.id) + '</span></div>' +
      '<div class="h1" style="color:#fff;margin-top:12px;font-size:21px">' + MF.esc(MF.stepLabel(statusKey, "order")) + '</div>' +
      '<div class="small" style="color:rgba(255,255,255,.8);margin-top:4px">' + MF.esc(MF.pick([s.bn, s.en])) + ' · ' + MF.L("মোট ", "Total ") + MF.money(o.total) + '</div>' +
      '<div class="mini-progress" style="background:rgba(255,255,255,.2);margin-top:12px"><i style="width:' + pr.pct + '%"></i></div></div>';
  }
  var mapT = orderFraction(o, pr);
  var map = pr.cancelled ? "" : trackMapHTML({
    kind: "order", track: MF.trackCodeOf(o), from: s.areaEn || s.areaBn, to: o.address.areaId, fromLabel: MF.pick([s.bn, s.en]), toLabel: MF.areaName(o.address.areaId),
    t: mapT === null ? -9 : mapT, eta: active ? MF.fmtDuration(pr.remaining) : "", status: MF.stepLabel(statusKey, "order"),
    active: active, done: pr.done, emoji: "🛵"
  });
  var otp = "";
  if (active && pr.idx >= 4) {
    otp = '<div class="otp-box"><div><div class="small b">' + MF.L("ডেলিভারি ওটিপি", "Delivery OTP") + '</div><div class="tiny muted">' + MF.L("রাইডার পৌঁছালে এই কোডটি বলবেন", "Share this code with the rider on arrival") + '</div></div><div class="code">' + MF.locDigits(o.otp) + '</div></div>';
  }
  var rider = "";
  if (o.rider && !pr.cancelled) {
    rider = '<div class="driver-card"><div class="driver-avatar">' + ic("bike", "ic-lg") + '</div><div class="grow"><div class="tiny muted">' + MF.L("আপনার ডেলিভারি রাইডার", "Your delivery rider") + '</div><div class="h3">' + MF.esc(MF.isEn() ? o.rider.en : o.rider.bn) + '</div>' +
      '<div class="tiny muted">' + MF.esc((MF.isEn() ? o.rider.modelEn : o.rider.modelBn) + " · " + o.rider.plate) + '</div>' +
      '<div class="tiny" style="margin-top:2px"><span class="rate-inline">' + icf("star", "ic-xs") + ' ' + MF.num(o.rider.rating) + '</span> · ' + MF.L(MF.num(o.rider.trips) + "টি ডেলিভারি", MF.num(o.rider.trips) + " deliveries") + '</div></div>' +
      '<button class="icon-btn" data-act="share-order" data-id="' + o.id + '" aria-label="' + MF.L("শেয়ার", "Share") + '">' + ic("share", "ic-sm") + '</button></div>';
  }
  var items = '<div class="card card-pad"><div class="h3" style="margin-bottom:10px">' + MF.L("অর্ডারের পণ্য", "Items in this order") + '</div>' +
    o.items.map(function (it) {
      var p = MF.prodById(it.pid), nm = p ? MF.pick([p.bn, p.en]) : it.pid, vr = MF.isEn() ? it.variantEn : it.variantBn;
      return '<div class="txn-row"><div class="art art-photo art-sm"><img src="' + (p ? MEDIA.prodImg(p) : MEDIA.storeImg(s)) + '" alt="" loading="lazy" draggable="false"><span class="art-emoji">' + it.emoji + '</span></div><div class="grow"><div class="txn-title">' + MF.esc(nm) + '</div><div class="txn-sub">' + (vr ? MF.esc(vr) + " · " : "") + MF.num(it.qty) + ' × ' + MF.money(it.unit) + '</div></div><span class="price">' + MF.money(it.unit * it.qty) + '</span></div>';
    }).join("") + '</div>';
  var timeline = pr.cancelled
    ? '<div class="card card-pad"><div class="h3" style="margin-bottom:12px">' + MF.L("অর্ডারের ধাপ", "Order progress") + '</div>' + timelineHTML(MF.D.ORDER_STEPS, o.createdAt, el, "order", true) + '</div>'
    : '<div class="card card-pad"><div class="h3" style="margin-bottom:12px">' + MF.L("অর্ডারের ধাপ", "Order progress") + '</div>' + timelineHTML(MF.D.ORDER_STEPS, o.createdAt, el, "order", false) + '</div>';
  var details = '<div class="card card-pad"><div class="h3" style="margin-bottom:10px">' + MF.L("ডেলিভারি ও পেমেন্টের তথ্য", "Delivery & payment details") + '</div><dl class="kv">' +
    '<dt>' + MF.L("অর্ডার আইডি", "Order ID") + '</dt><dd class="num">#' + MF.esc(o.id) + '</dd>' +
    '<dt>' + MF.L("অর্ডারের সময়", "Placed at") + '</dt><dd>' + MF.esc(MF.fmtWhen(o.createdAt)) + '</dd>' +
    '<dt>' + MF.L("গ্রাহক", "Customer") + '</dt><dd>' + MF.esc(o.address.name) + '</dd>' +
    '<dt>' + MF.L("মোবাইল", "Mobile") + '</dt><dd class="num">' + MF.esc(o.address.phone) + '</dd>' +
    '<dt>' + MF.L("ঠিকানা", "Address") + '</dt><dd style="max-width:62%;text-align:right">' + MF.esc(o.address.label + ": " + o.address.line + ", " + MF.areaName(o.address.areaId)) + '</dd>' +
    (o.note ? '<dt>' + MF.L("নোট", "Note") + '</dt><dd style="max-width:62%;text-align:right">' + MF.esc(o.note) + '</dd>' : "") +
    '<dt>' + MF.L("পেমেন্ট", "Payment") + '</dt><dd>' + MF.esc(paymentLabel(o.payment)) + '</dd>' +
    (o.coupon ? '<dt>' + MF.L("কুপন", "Coupon") + '</dt><dd class="num">' + MF.esc(o.coupon) + '</dd>' : "") +
    '</dl></div>';
  var bill = '<div class="card card-pad"><div class="h3" style="margin-bottom:10px">' + MF.L("বিলের বিবরণ", "Bill details") + '</div>' + billHTML({ subtotal: o.subtotal, discount: o.discount, delivery: o.delivery, total: o.total, coupon: o.coupon ? MF.offerByCode(o.coupon) : null, freeDel: o.coupon && o.coupon === "FREEDEL" && o.discount === 0 && !!MF.offerByCode(o.coupon) && (o.subtotal >= MF.offerByCode(o.coupon).min) }, null) + '</div>';
  var rating = "";
  if (!pr.cancelled && pr.done) {
    if (o.rating) rating = '<div class="card card-pad center"><div class="h3">' + MF.L("আপনার রেটিং", "Your rating") + '</div><div class="rating-stars mt-2" style="justify-content:center">' + [1, 2, 3, 4, 5].map(function (n) { return icf("star", "ic-lg") .replace('class="ic', 'style="color:' + (n <= o.rating ? "#F4A300" : "var(--line-2)") + '" class="ic'); }).join("") + '</div>' + (o.review ? '<p class="small muted mt-2">“' + MF.esc(o.review) + '”</p>' : "") + '</div>';
    else rating = ratingPickerHTML(o.id, "order", o.rating, o.review);
  }
  var actions = "";
  if (active && pr.idx <= 2) actions += '<button class="btn btn-danger btn-block" data-act="cancel-order" data-id="' + o.id + '">' + ic("x", "ic-sm") + MF.L("অর্ডার বাতিল করুন", "Cancel order") + '</button>';
  if (pr.done || pr.cancelled) actions += '<button class="btn btn-green btn-block" data-act="reorder" data-id="' + o.id + '">' + ic("refresh", "ic-sm") + MF.L("একই পণ্য আবার অর্ডার করুন", "Reorder these items") + '</button>';
  actions += '<a class="btn btn-outline btn-block" href="#/help">' + ic("help", "ic-sm") + MF.L("সহায়তা দরকার?", "Need help?") + '</a>';

  var html = '<header class="subbar">' + backBtn + '<div class="subbar-title">' + MF.L("অর্ডার ট্র্যাকিং", "Order tracking") + '</div><button class="icon-btn" data-act="share-order" data-id="' + o.id + '" aria-label="' + MF.L("শেয়ার", "Share") + '">' + ic("share", "ic-sm") + '</button></header>' +
    '<div class="pad" style="display:flex;flex-direction:column;gap:12px;padding-top:4px">' + hero + (map ? '<div class="mt-1">' + map + '</div>' + trackCodeCardHTML(MF.trackCodeOf(o), active) : "") + otp + rider + timeline + items + details + bill + rating +
      (actions ? '<div style="display:flex;flex-direction:column;gap:8px;margin-top:4px">' + actions + '</div>' : "") + '</div>';
  return {
    html: html, plain: true,
    live: function () { var p = MF.orderProgress(o); return "order:" + o.id + ":" + (p.cancelled ? "c" : p.key) + ":" + (p.cancelled || p.done ? "x" : Math.floor(MF.elapsedOf(o))) + ":" + (o.rating || 0) + ":" + (o.rider ? "r" : "-"); }
  };
}
ACTS["copy-track"] = function (el) {
  var code = el.getAttribute("data-code") || "";
  if (!code) return;
  shareCopy(code);
  MF.haptic(10);
};
ACTS["share-order"] = function (el) {
  var o = MF.orderById(el.getAttribute("data-id")); if (!o) return;
  var s = MF.storeById(o.storeId);
  shareText(MF.L("Meera Foodi অর্ডার #" + o.id + "\n" + (s ? s.bn : "") + "\n" + MF.orderItemsText(o) + "\nমোট: " + MF.money(o.total) + "\nস্ট্যাটাস: " + MF.stepLabel(MF.orderProgress(o).key, "order"), "Meera Foodi order #" + o.id + "\n" + (s ? s.en : "") + "\n" + MF.orderItemsText(o) + "\nTotal: " + MF.money(o.total) + "\nStatus: " + MF.stepLabel(MF.orderProgress(o).key, "order")));
};
ACTS["cancel-order"] = function (el) {
  var id = el.getAttribute("data-id");
  MF.dialog({
    title: MF.L("অর্ডার বাতিল করবেন?", "Cancel this order?"),
    msg: MF.L("বাতিল করলে অর্ডারটি আর প্রক্রিয়া হবে না। ওয়ালেটে পেমেন্ট করা থাকলে টাকা ওয়ালেটে ফেরত যাবে।", "If you cancel, the order will not be processed. Wallet payments are refunded to your wallet."),
    okText: MF.L("হ্যাঁ, বাতিল করুন", "Yes, cancel"), cancelText: MF.L("না", "No"), danger: true,
    onOk: function () {
      var r = MF.cancelOrder(id);
      if (r.err) { MF.toast(r.err, "err"); return; }
      MF.toast(MF.L("অর্ডার বাতিল হয়েছে", "Order cancelled"), "ok");
      window.__meeraRender();
    }
  });
};
ACTS["reorder"] = function (el) {
  if (!requireLogin("home")) return;
  var r = MF.reorder(el.getAttribute("data-id"));
  if (r.err) { MF.toast(r.err, "err"); return; }
  MF.toast(MF.L("পণ্যগুলো কার্টে যোগ হয়েছে", "Items added to your cart"), "ok");
  MF.navigate("cart");
};

/* ------------------------------- ORDERS ------------------------------- */
var ORDERS_TAB = "active";
function viewOrders() {
  var u = MF.me();
  var right = '<button class="icon-btn" data-act="open-notifications" aria-label="' + MF.L("নোটিফিকেশন", "Notifications") + '">' + ic("bell") + (MF.unreadCount() ? '<span class="badge-dot">' + MF.num(MF.unreadCount()) + '</span>' : "") + '</button>';
  var head = topbarSimple(MF.L("আমার অর্ডার", "My orders"), right);
  if (!u) {
    return { html: head + emptyHTML("🔐", MF.L("অর্ডার দেখতে লগইন করুন", "Log in to see your orders"), MF.L("আপনার সব অর্ডার, ট্র্যাকিং ও ইতিহাস এক জায়গায় পাবেন।", "Track live orders and see your full order history in one place."), { label: MF.L("লগইন / রেজিস্টার", "Log in / Register"), to: "login?next=orders", icon: "user" }), tabs: true };
  }
  var lists = { active: [], completed: [], cancelled: [] };
  u.orders.forEach(function (o) {
    var pr = MF.orderProgress(o);
    if (pr.cancelled) lists.cancelled.push(o);
    else if (pr.done) lists.completed.push(o);
    else lists.active.push(o);
  });
  if (ORDERS_TAB === "active" && !lists.active.length && lists.completed.length) ORDERS_TAB = "completed";
  if (ORDERS_TAB === "completed" && !lists.completed.length && !lists.active.length && lists.cancelled.length) ORDERS_TAB = "cancelled";
  var tabs = [["active", MF.L("চলমান", "Active")], ["completed", MF.L("সম্পন্ন", "Completed")], ["cancelled", MF.L("বাতিল", "Cancelled")]];
  var list = lists[ORDERS_TAB] || [];
  var body;
  if (!u.orders.length) {
    body = emptyHTML("📦", MF.L("এখনো কোনো অর্ডার নেই", "No orders yet"), MF.L("আপনার প্রথম অর্ডার করুন — খাবার, মুদি, ঔষধ বা যেকোনো পণ্য দ্রুত পৌঁছে যাবে আপনার দরজায়।", "Place your first order — food, groceries, medicine or any product delivered fast to your door."), { label: MF.L("কেনাকাটা শুরু করুন", "Start shopping"), to: "home", icon: "bag" });
  } else if (!list.length) {
    body = emptyHTML("🗂️", MF.L("এই তালিকায় কিছু নেই", "Nothing here"), MF.L("অন্য ট্যাব থেকে আপনার অর্ডারগুলো দেখুন।", "Check the other tabs to see your orders."), null);
  } else {
    body = '<div class="vlist pad" style="padding-top:8px">' + list.map(orderCardHTML).join("") + '</div>';
  }
  var html = head +
    '<div class="tabs">' + tabs.map(function (t) { return '<button class="tab' + (ORDERS_TAB === t[0] ? " on" : "") + '" data-act="orders-tab" data-v="' + t[0] + '">' + MF.esc(t[1]) + '<span class="count">' + MF.num(lists[t[0]].length) + '</span></button>'; }).join("") + '</div>' + body;
  return { html: html, tabs: true, live: function () { return "orders:" + ORDERS_TAB + ":" + u.orders.length + ":" + u.orders.map(function (o) { var p = MF.orderProgress(o); return p.cancelled ? "c" : p.key; }).join(","); } };
}
function orderCardHTML(o) {
  var s = MF.storeById(o.storeId) || { emoji: "🧾", bn: "দোকান", en: "Store", c1: "#083D2E", c2: "#1E8A68" };
  var pr = MF.orderProgress(o);
  var pillCls = pr.cancelled ? "pill-danger" : pr.done ? "pill-green" : (pr.idx >= 4 ? "pill-blue" : "pill-amber");
  return '<div class="order-card" role="button" tabindex="0" data-act="go" data-to="order/' + o.id + '">' +
    '<div class="order-top">' + storePhoto(s, "art-sm", "") +
      '<div class="grow" style="min-width:0"><div class="row-between"><span class="order-id">#' + MF.esc(o.id) + '</span><span class="pill ' + pillCls + '">' + MF.esc(MF.stepLabel(pr.cancelled ? "cancelled" : pr.key, "order")) + '</span></div>' +
      '<div class="order-store" style="margin-top:4px">' + MF.esc(MF.pick([s.bn, s.en])) + '</div><div class="order-items">' + MF.esc(MF.orderItemsText(o)) + '</div></div></div>' +
    (!pr.cancelled && !pr.done ? '<div class="mini-progress"><i style="width:' + pr.pct + '%"></i></div>' : "") +
    '<div class="order-foot"><span class="small muted">' + MF.esc(MF.fmtWhen(o.createdAt)) + ' · ' + MF.esc(o.payment === "wallet" ? "Meera Wallet" : MF.L("ক্যাশ অন ডেলিভারি", "Cash on delivery")) + '</span><span class="price">' + MF.money(o.total) + '</span></div></div>';
}
ACTS["orders-tab"] = function (el) { ORDERS_TAB = el.getAttribute("data-v"); window.__meeraRender(); };

/* ------------------------------ FAVOURITES ---------------------------- */
function viewFavorites() {
  var u = MF.me();
  var head = subbarHTML(MF.L("পছন্দের তালিকা", "Favourites"), { back: "profile" });
  if (!u) return { html: head + emptyHTML("🔐", MF.L("লগইন করুন", "Log in"), MF.L("পছন্দের পণ্য সংরক্ষণ করতে লগইন করুন।", "Log in to save your favourite products."), { label: MF.L("লগইন", "Log in"), to: "login?next=favorites", icon: "user" }), plain: true };
  var items = u.favorites.map(MF.prodById).filter(Boolean);
  var html = head + (items.length ? '<div class="vlist pad" style="padding-top:6px">' + items.map(function (p) { return prodRowHTML(p, true); }).join("") + '</div>' : emptyHTML("❤️", MF.L("পছন্দের তালিকা খালি", "No favourites yet"), MF.L("পণ্যের ♥ আইকনে ট্যাপ করে পছন্দের তালিকায় যোগ করুন। পরে এক ট্যাপে অর্ডার করুন।", "Tap the ♥ on any product to save it here for quick ordering later."), { label: MF.L("পণ্য দেখুন", "Browse products"), to: "stores", icon: "store" }));
  return { html: html, plain: true, live: function () { return "fav:" + u.favorites.join(",") + ":" + MF.cartCount(); } };
}

/* -------------------------------- OFFERS ------------------------------ */
function viewOffers() {
  var b = MF.calcBill();
  var cards = MF.D.OFFERS.map(function (o) {
    var ok = b.subtotal >= o.min;
    return '<div class="promo-hero" style="--g1:' + o.c1 + ';--g2:' + o.c2 + '">' +
      '<span class="pe">' + o.emoji + '</span><h2>' + MF.esc(MF.isEn() ? o.titleEn : o.titleBn) + '</h2><p>' + MF.esc(MF.isEn() ? o.descEn : o.descBn) + '</p>' +
      '<div class="code-big">' + o.code + '</div>' +
      '<div class="row mt-2" style="justify-content:center;flex-wrap:wrap"><span class="pill" style="background:rgba(255,255,255,.16);color:#fff">' + MF.L("ন্যূনতম অর্ডার " + MF.money(o.min), "Min order " + MF.money(o.min)) + '</span><span class="pill" style="background:rgba(255,255,255,.16);color:#fff">' + (MF.state.coupon === o.code && b.couponOk ? MF.L("প্রয়োগ করা হয়েছে", "Applied") : ok ? MF.L("আপনার কার্টে প্রযোজ্য", "Eligible for your cart") : MF.L("আরও " + MF.money(o.min - b.subtotal) + " যোগ করুন", "Add " + MF.money(o.min - b.subtotal) + " more")) + '</span></div>' +
      '<div class="row mt-2" style="width:100%"><button class="btn" style="flex:1;margin-top:0" data-act="copy-code" data-code="' + o.code + '">' + ic("copy", "ic-sm") + MF.L("কপি করুন", "Copy code") + '</button>' +
      '<button class="btn" style="flex:1;margin-top:0;background:#fff;color:var(--ink);border-color:transparent" data-act="use-offer" data-code="' + o.code + '">' + ic("tag", "ic-sm") + MF.L("ব্যবহার করুন", "Use offer") + '</button></div>' +
    '</div>';
  }).join("");
  var html = subbarHTML(MF.L("অফার ও কুপন", "Offers & coupons"), { back: "home" }) +
    '<div class="pad" style="display:flex;flex-direction:column;gap:14px;padding-top:4px">' + cards +
    '<div class="alert alert-info"><span aria-hidden="true">' + ic("info", "ic-sm") + '</span><div>' + MF.L("একটি অর্ডারে একটি কুপন ব্যবহার করা যায়। কুপন কার্ট পেজেও প্রয়োগ করতে পারবেন। ওয়ালেটে পেমেন্ট করলে ডেলিভারির পর ২% ক্যাশব্যাক পাবেন।", "One coupon can be used per order. You can also apply coupons on the cart page. Pay with Meera Wallet to earn 2% cashback after delivery.") + '</div></div></div>';
  return { html: html, plain: true };
}
ACTS["copy-code"] = function (el) { shareCopy(el.getAttribute("data-code")); };
ACTS["use-offer"] = function (el) {
  var code = el.getAttribute("data-code");
  if (!MF.state.cart.items.length) {
    MF.state.pendingOffer = code; MF.save();
    MF.toast(MF.L("অফার " + code + " সংরক্ষিত। কার্টে পণ্য যোগ করলেই প্রয়োগ হবে।", "Offer " + code + " saved. It will be applied when you add items to your cart."), "");
    MF.navigate("stores");
    return;
  }
  var r = MF.applyCoupon(code);
  if (r.err) { MF.toast(r.err, "err"); return; }
  MF.toast(MF.L("কুপন " + code + " প্রয়োগ হয়েছে", "Coupon " + code + " applied"), "ok");
  MF.navigate("cart");
};
ACTS["apply-offer"] = function (el) {
  var r = MF.applyCoupon(el.getAttribute("data-code"));
  CART.err = "";
  if (r.err) { CART.err = r.err; MF.toast(r.err, "err"); }
  else MF.toast(MF.L("কুপন প্রয়োগ হয়েছে", "Coupon applied"), "ok");
  window.__meeraRender();
};

/* ----------------------------- NOTIFICATIONS -------------------------- */
function viewNotifications() {
  if (!MF.isLoggedIn()) return { html: subbarHTML(MF.L("নোটিফিকেশন", "Notifications")) + emptyHTML("🔐", MF.L("লগইন করুন", "Log in"), MF.L("নোটিফিকেশন দেখতে লগইন করুন।", "Log in to see your notifications."), { label: MF.L("লগইন", "Log in"), to: "login?next=notifications", icon: "user" }), plain: true };
  var u = MF.me();
  var list = u.notifications.slice();
  var unreadBefore = {};
  list.forEach(function (n) { if (!n.read) unreadBefore[n.id] = true; });
  // mark as read once shown
  MF.markAllRead();
  var body;
  if (!list.length) body = emptyHTML("🔔", MF.L("কোনো নোটিফিকেশন নেই", "No notifications"), MF.L("অর্ডার, রাইড ও অফারের আপডেট এখানে দেখতে পাবেন।", "Order, ride and offer updates will appear here."), null);
  else body = '<div class="vlist pad" style="padding-top:6px">' + list.map(function (n) {
    var icn = (n.route || "").indexOf("order") === 0 ? "bag" : (n.route || "").indexOf("ride") === 0 ? "bike" : (n.route || "").indexOf("parcel") === 0 ? "box" : (n.route || "").indexOf("wallet") === 0 ? "wallet" : "bell";
    return '<button class="notif' + (unreadBefore[n.id] ? " unread" : "") + '" ' + (n.route ? 'data-act="notif-open" data-to="' + MF.esc(n.route) + '"' : 'data-act="noop"') + '>' +
      '<span class="notif-ic">' + ic(icn, "ic-sm") + '</span><span class="grow" style="text-align:left"><span class="notif-title">' + MF.esc(MF.pick(n.title)) + (unreadBefore[n.id] ? '<span class="unread-dot"></span>' : "") + '</span>' +
      '<span class="notif-body">' + MF.esc(MF.pick(n.body)) + '</span><span class="notif-time">' + MF.esc(MF.fmtWhen(n.at)) + '</span></span>' + ic("right", "ic-sm") + '</button>';
  }).join("") + '</div>';
  return { html: subbarHTML(MF.L("নোটিফিকেশন", "Notifications"), { back: "home" }) + body, plain: true };
}
ACTS["notif-open"] = function (el) { MF.navigate(el.getAttribute("data-to")); };
ACTS["open-notifications"] = function () {
  if (!MF.isLoggedIn()) { requireLogin("notifications"); return; }
  MF.navigate("notifications");
};
