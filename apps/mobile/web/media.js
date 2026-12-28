/* Meera Foodi — bundled media map + live map renderer.
 *
 * Every image below ships inside the APK under img/ (see img/CREDITS.md for sources and licences).
 * The Dhaka map is a mosaic of OpenStreetMap standard tiles (zoom 13) cropped to the city
 * (© OpenStreetMap contributors, ODbL). Rider / parcel positions are projected onto it with
 * the Web-Mercator bounds stored in img/map/dhaka.json.
 */
var MEDIA = (function () {
  var P = "img/products/";
  var PRODUCT_IMG = {
    "mk-1": P + "kacchi.jpg", "mk-2": P + "chicken-roast.jpg", "mk-3": P + "borhani.jpg", "mk-4": P + "firni.jpg",
    "mk-5": P + "khichuri.jpg", "mk-6": P + "polao.jpg", "mk-7": P + "tehari.jpg", "mk-8": P + "kabab.jpg",
    "mk-9": P + "kabab.jpg", "mk-10": P + "chicken-roast.jpg",
    "db-1": P + "chicken-biryani.jpg", "db-2": P + "kacchi.jpg", "db-3": P + "tehari.jpg", "db-4": P + "kabab.jpg",
    "db-5": P + "borhani.jpg", "db-6": P + "firni.jpg", "db-7": P + "chicken-roast.jpg",
    "bc-1": P + "burger.jpg", "bc-2": P + "burger.jpg", "bc-3": P + "fries.jpg", "bc-4": P + "wrap.jpg",
    "bc-5": P + "cola.jpg", "bc-6": P + "fries.jpg", "bc-7": P + "fries.jpg", "bc-8": P + "fries.jpg",
    "pp-1": P + "pizza.jpg", "pp-2": P + "pizza.jpg", "pp-3": P + "pasta.jpg", "pp-4": P + "pasta.jpg",
    "pp-5": P + "cake.jpg", "pp-6": P + "pasta.jpg",
    "ms-1": P + "sweets.jpg", "ms-2": P + "sweets.jpg", "ms-3": P + "sweets.jpg", "ms-4": P + "cake.jpg",
    "ms-5": P + "cake.jpg", "ms-6": P + "cake.jpg", "ms-7": P + "cake.jpg", "ms-8": P + "cake.jpg",
    "fb-1": P + "staples.jpg", "fb-2": P + "oil.jpg", "fb-3": P + "dairy.jpg", "fb-4": P + "dairy.jpg",
    "fb-5": P + "vegetables.jpg", "fb-6": P + "vegetables.jpg", "fb-7": P + "fruits.jpg", "fb-8": P + "vegetables.jpg",
    "fb-9": P + "mutton.jpg", "fb-10": P + "fish.jpg", "fb-11": P + "staples.jpg", "fb-12": P + "staples.jpg",
    "fb-13": P + "staples.jpg", "fb-14": P + "vegetables.jpg", "fb-15": P + "vegetables.jpg",
    "ds-2": P + "staples.jpg", "ds-3": P + "snacks.jpg", "ds-9": P + "snacks.jpg",
    "gh-1": P + "earbuds.jpg", "gh-2": P + "charger.jpg", "gh-3": P + "charger.jpg", "gh-4": P + "earbuds.jpg",
    "gh-7": P + "charger.jpg",
    "df-1": P + "panjabi.jpg", "df-2": P + "saree.jpg", "df-6": P + "saree.jpg", "df-7": P + "shoes.jpg", "df-8": P + "panjabi.jpg",
    "pl-1": P + "medicine.jpg", "pl-2": P + "medicine.jpg", "pl-3": P + "medicine.jpg", "pl-4": P + "medicine.jpg",
    "pl-5": P + "medicine.jpg", "pl-6": P + "baby.jpg", "pl-8": P + "medicine.jpg", "pl-9": P + "medicine.jpg"
  };
  var STORE_IMG = {
    "meera-kitchen": "img/stores/meera-kitchen.jpg",
    "dhanmondi-biryani": "img/stores/dhanmondi-biryani.jpg",
    "burger-corner": "img/stores/burger-corner.jpg",
    "pizza-pasta": "img/stores/pizza-pasta.jpg",
    "meera-sweets": "img/stores/meera-sweets.jpg",
    "fresh-bazar": "img/stores/fresh-bazar.jpg",
    "daily-shop": "img/stores/daily-shop.jpg",
    "gadget-hub": "img/stores/gadget-hub.jpg",
    "deshi-fashion": "img/stores/deshi-fashion.jpg",
    "pharma-life": "img/stores/pharma-life.jpg"
  };
  var BANNERS = [
    { img: "img/banners/food.jpg", kicker: ["আজকের ফ্যাভারিট", "Today's favourite"], title: ["কাচ্চি থেকে বার্গার — গরম গরম ঘরে", "Hot kacchi to burgers, at your door"], sub: ["৫০০৳+ অর্ডারে ফ্রি ডেলিভারি · FREEDEL", "Free delivery on orders ৳500+ · FREEDEL"], cta: ["অর্ডার করুন", "Order now"], to: "stores?service=food", tone: "#083D2E" },
    { img: "img/banners/grocery.jpg", kicker: ["তাজা বাজার", "Fresh bazaar"], title: ["সবজি, ফল, মুদি — এক জায়গায়", "Veggies, fruits & daily essentials"], sub: ["ফ্রেশ বাজার ও ডেইলি শপ থেকে বেছে নিন", "Pick from Fresh Bazar & Daily Shop"], cta: ["গ্রোসারি দেখুন", "Shop grocery"], to: "stores?service=grocery", tone: "#0B5A3C" },
    { img: "img/banners/offer.jpg", kicker: ["সীমিত সময়ের অফার", "Limited time offer"], title: ["MEERA20 — সব অর্ডারে ২০% ছাড়", "MEERA20 — 20% off your order"], sub: ["সর্বোচ্চ ৳১২০ ছাড় · ন্যূনতম ৳২৯৯", "Up to ৳120 off · min order ৳299"], cta: ["অফার নিন", "Grab offer"], to: "offers", tone: "#D62839" },
    { img: "img/banners/ride.jpg", kicker: ["দ্রুত রাইড", "Quick rides"], title: ["বাইক, সিএনজি বা কার — যেখানে যাবেন", "Bike, CNG or car — wherever you go"], sub: ["সঠিক ভাড়া, লাইভ ট্র্যাকিং ও বিশ্বস্ত রাইডার", "Fair fares, live tracking & trusted riders"], cta: ["রাইড নিন", "Book a ride"], to: "ride", tone: "#1F2937" },
    { img: "img/banners/parcel.jpg", kicker: ["পার্সেল ডেলিভারি", "Parcel delivery"], title: ["ডকুমেন্ট থেকে গিফট — পাঠান নিমিষে", "Documents to gifts — send in a blink"], sub: ["লাইভ ম্যাপে ট্র্যাক করুন, OTP-তে নিরাপদ হস্তান্তর", "Track live on the map, hand over safely with OTP"], cta: ["পার্সেল পাঠান", "Send parcel"], to: "parcel", tone: "#0B3B66" },
    { img: "img/banners/shop.jpg", kicker: ["শপিং", "Shopping"], title: ["গ্যাজেট থেকে ফ্যাশন — নতুন কালেকশন", "Gadgets to fashion — new collection"], sub: ["গ্যাজেট হাব ও দেশি ফ্যাশনের সেরা দাম", "Best prices at Gadget Hub & Deshi Fashion"], cta: ["শপিং করুন", "Start shopping"], to: "stores?service=shop", tone: "#3B1E6E" }
  ];
  var SERVICE_IMG = { food: "img/banners/food.jpg", grocery: "img/banners/grocery.jpg", shop: "img/banners/shop.jpg", ride: "img/banners/ride.jpg", parcel: "img/banners/parcel.jpg", custom: "img/banners/offer.jpg" };
  var ONBOARDING = [
    { img: "img/banners/food.jpg", title: ["আপনার দিন, এক অ্যাপে সহজ", "Your whole day, one easy app"], text: ["খাবার, গ্রোসারি, শপিং, রাইড, পার্সেল আর কাস্টম অর্ডার — সব একসাথে।", "Food, grocery, shopping, rides, parcels and custom requests — all together."] },
    { img: "img/onboarding/1.jpg", title: ["লাইভ ম্যাপে ট্র্যাক করুন", "Track every trip live"], text: ["রাইডার কোথায় আছে, কত দূর, কত সময় বাকি — সব লাইভ ম্যাপে দেখুন।", "See where your rider is, how far and how long is left — live on the map."] },
    { img: "img/onboarding/3.jpg", title: ["নিরাপদ লগইন ও ওয়ালেট", "Secure login & wallet"], text: ["মোবাইল বা Google দিয়ে সাইন-ইন করুন, ওয়ালেটে ক্যাশব্যাক জমিয়ে রাখুন।", "Sign in with mobile or Google and collect cashback in your wallet."] },
    { img: "img/onboarding/4.jpg", title: ["হাজারো পণ্য, এক ট্যাপ দূরে", "Thousands of picks, one tap away"], text: ["বাছাই করা দোকান, তাজা বাজার আর প্রতিদিনের অফার — সব আপনার এলাকায়।", "Curated stores, fresh bazar and daily offers — all in your area."] }
  ];
  /* OpenStreetMap Dhaka mosaic: lat/lon bounds of the 900x900 image (offline fallback). */
  var MAP_OSM = { img: "img/map/dhaka.jpg", w: 900, h: 900, latTop: 23.889134, latBottom: 23.700493, lonLeft: 90.295944, lonRight: 90.50211 };
  var MAP = { img: MAP_OSM.img, w: MAP_OSM.w, h: MAP_OSM.h, latTop: MAP_OSM.latTop, latBottom: MAP_OSM.latBottom, lonLeft: MAP_OSM.lonLeft, lonRight: MAP_OSM.lonRight };
  var DEFAULT_LL = { lat: 23.7461, lng: 90.3742 }; // Dhanmondi

  /* Google Maps Static API base layer (when the Worker config supplies GOOGLE_MAPS_API_KEY).
   * Fixed 640x640 logical (scale=2 -> 1280px) view at zoom 12 centred on Dhaka; MAP bounds are
   * recomputed for that exact window so our SVG route, pins and rider line up with the tiles. */
  var GMAP = { centerLat: 23.7948, centerLng: 90.3990, zoom: 12, size: 640 };
  var googleKey = "";
  function gLatToY(lat, world) {
    var r = lat * Math.PI / 180;
    return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * world;
  }
  function gYToLat(y, world) {
    var n = Math.PI - 2 * Math.PI * y / world;
    return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }
  function setGoogleMaps(key) {
    key = String(key || "").trim();
    if (key === googleKey) return false;
    googleKey = key;
    if (key) {
      var world = 256 * Math.pow(2, GMAP.zoom);
      var span = 360 * GMAP.size / world;
      var cy = gLatToY(GMAP.centerLat, world);
      MAP.lonLeft = GMAP.centerLng - span / 2;
      MAP.lonRight = GMAP.centerLng + span / 2;
      MAP.latTop = gYToLat(cy - GMAP.size / 2, world);
      MAP.latBottom = gYToLat(cy + GMAP.size / 2, world);
    } else {
      MAP.latTop = MAP_OSM.latTop; MAP.latBottom = MAP_OSM.latBottom;
      MAP.lonLeft = MAP_OSM.lonLeft; MAP.lonRight = MAP_OSM.lonRight;
    }
    return true;
  }
  function googleMapUrl(lang) {
    return "https://maps.googleapis.com/maps/api/staticmap?center=" + GMAP.centerLat + "," + GMAP.centerLng +
      "&zoom=" + GMAP.zoom + "&size=" + GMAP.size + "x" + GMAP.size + "&scale=2&maptype=roadmap&region=BD&language=" +
      (lang === "en" ? "en" : "bn") + "&key=" + encodeURIComponent(googleKey);
  }

  function storeCover(id) { return STORE_IMG[id] || "img/stores/meera-kitchen.jpg"; }
  function svcImg(id) { return SERVICE_IMG[id] || "img/banners/food.jpg"; }
  function storeImg(s) { return s && STORE_IMG[s.id] ? STORE_IMG[s.id] : "img/stores/meera-kitchen.jpg"; }
  function prodImg(p) {
    if (!p) return "img/products/kacchi.jpg";
    if (PRODUCT_IMG[p.id]) return PRODUCT_IMG[p.id];
    return storeCover(p.storeId);
  }
  function areaByName(name) {
    name = String(name || "").trim().toLowerCase();
    var A = (window.MF && MF.D && MF.D.AREAS) || [];
    for (var i = 0; i < A.length; i++) {
      if (A[i][0].toLowerCase() === name || A[i][1].toLowerCase() === name || A[i][2] === name) return A[i];
    }
    return null;
  }
  function llOf(x) {
    if (x && typeof x === "object" && x.lat !== undefined) return { lat: +x.lat, lng: +x.lng };
    var a = areaByName(x);
    return a ? { lat: a[3], lng: a[4] } : DEFAULT_LL;
  }
  function project(ll) {
    var x = ((ll.lng - MAP.lonLeft) / (MAP.lonRight - MAP.lonLeft)) * MAP.w;
    var y = ((MAP.latTop - ll.lat) / (MAP.latTop - MAP.latBottom)) * MAP.h;
    /* keep markers inside the visible frame */
    x = Math.max(22, Math.min(MAP.w - 22, x));
    y = Math.max(26, Math.min(MAP.h - 34, y));
    return { x: x, y: y };
  }
  function kmBetween(a, b) {
    var R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
    var la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /* Quadratic bezier route with a gentle curve; t in [0,1], t<0 extends behind the start (approach). */
  function routeGeometry(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var bend = Math.min(90, Math.max(26, len * 0.22));
    var c = { x: (a.x + b.x) / 2 + nx * bend, y: (a.y + b.y) / 2 + ny * bend };
    function at(t) {
      if (t < 0) { return { x: a.x + (a.x - c.x) * (-t) * 0.9, y: a.y + (a.y - c.y) * (-t) * 0.9 }; }
      var u = 1 - t;
      return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
    }
    var d = "M " + a.x.toFixed(1) + " " + a.y.toFixed(1) + " Q " + c.x.toFixed(1) + " " + c.y.toFixed(1) + " " + b.x.toFixed(1) + " " + b.y.toFixed(1);
    return { at: at, d: d, a: a, b: b };
  }
  /* Builds the live map card. opts: from, to (area name/id or {lat,lng}), t (0..1 rider progress; <0 approaching),
   * eta, status, done, active, emoji, tripKm, pulse */
  /* Keeps a place label fully inside the map frame: flips below/above and left/right near edges. */
  function tagStyle(p) {
    var tx = p.x < 190 ? "0%" : p.x > 710 ? "-100%" : "-50%";
    var ty = p.y < 180 ? "18px" : "calc(-100% - 16px)";
    return "left:" + (p.x / MAP.w * 100).toFixed(2) + "%;top:" + (p.y / MAP.h * 100).toFixed(2) + "%;transform:translate(" + tx + "," + ty + ")";
  }
  function mapHTML(opts) {
    opts = opts || {};
    var A = project(llOf(opts.from)), B = project(llOf(opts.to));
    if (A.x === B.x && A.y === B.y) { B = { x: Math.min(MAP.w - 40, A.x + 140), y: Math.max(40, A.y - 90) }; }
    var geo = routeGeometry(A, B);
    var t = opts.t === undefined || opts.t === null ? 0.5 : +opts.t;
    if (opts.done) t = 1;
    if (!isFinite(t)) t = 0.5;
    var waiting = t < -0.5;                 // still preparing / searching — rider not on the map yet
    if (!waiting) t = Math.max(-0.28, Math.min(1, t));
    var rp = geo.at(waiting ? 0 : t);
    var emoji = opts.emoji || "🛵";
    var totalKm = kmBetween(llOf(opts.from), llOf(opts.to));
    var remKm = Math.max(0, totalKm * (1 - Math.max(0, Math.min(1, waiting ? 0 : t))));
    var eta = opts.eta || "";
    var status = opts.status || "";
    var live = !!opts.active && !opts.done;
    var km = opts.tripKm ? +opts.tripKm * (1 - Math.max(0, Math.min(1, waiting ? 0 : t))) : remKm;
    var showRider = !waiting && (opts.active || opts.done);
    var distTxt = window.MF ? (MF.L(t > 0.02 ? "গন্তব্য থেকে " : "রাইডার ", t > 0.02 ? "To destination: " : "Rider ") +
      '<b>' + MF.num(km < 10 ? km.toFixed(1) : Math.round(km)) + ' ' + MF.L("কিমি বাকি", "km left") + '</b>') : "";
    var info = live
      ? '<div class="map-info"><div class="map-info-row"><span class="map-live"><i></i>' + (window.MF ? MF.L("লাইভ", "LIVE") : "LIVE") + '</span>' +
          '<span class="map-status">' + (window.MF ? MF.esc(status) : "") + '</span>' +
          (eta ? '<span class="map-eta-chip">' + (window.MF ? MF.esc(eta) : "") + '</span>' : '') + '</div>' +
          (showRider ? '<div class="map-dist">' + distTxt + '</div>' : "") + '</div>'
      : '<div class="map-info static"><div class="map-info-row"><span class="map-status">' + (window.MF ? MF.esc(opts.done ? MF.L("গন্তব্যে পৌঁছে গেছে", "Arrived at destination") : (status || MF.L("সম্পন্ন", "Complete"))) : "") + '</span>' +
          (eta ? '<span class="map-eta-chip">' + (window.MF ? MF.esc(eta) : "") + '</span>' : '') + '</div></div>';
    var labelFrom = window.MF ? MF.L("পিকআপ", "Pickup") : "Pickup";
    var labelTo = window.MF ? MF.L("গন্তব্য", "Drop") : "Drop";
    if (opts.kind === "order") { labelFrom = window.MF ? MF.L("দোকান", "Store") : "Store"; labelTo = window.MF ? MF.L("ডেলিভারি", "Delivery") : "Delivery"; }
    var lang = window.MF && MF.state && MF.state.lang === "en" ? "en" : "bn";
    var imgUrl = googleKey ? googleMapUrl(lang) : MAP.img;
    /* data-keep lets app.js keep the same <img> node across 1-second live re-renders,
     * so the (billed) Google Static Maps image is fetched once per view, not every tick. */
    var keepKey = "mapimg:" + (googleKey ? "g" : "o") + ":" + MAP.latTop.toFixed(3) + ":" + MAP.lonLeft.toFixed(3) + ":" + lang;
    var fallbackOnError = googleKey ? ' onerror="this.onerror=null;this.setAttribute(\'data-gmap-failed\',\'1\');this.src=\'img/map/dhaka.jpg\';var c=this.parentNode&&this.parentNode.querySelector(\'.map-credit\');if(c)c.textContent=\'© OpenStreetMap contributors\';"' : "";
    return '<div class="live-map' + (live ? " is-live" : "") + (opts.done ? " is-done" : "") + '" role="img" aria-label="' + (window.MF ? MF.esc(MF.L("লাইভ ম্যাপ — ", "Live map — ") + (opts.fromLabel || "") + " → " + (opts.toLabel || "")) : "Live map") + '">' +
      '<img class="map-img' + (googleKey ? " gmap" : "") + '" data-keep="' + MF.esc(keepKey) + '" src="' + MF.esc(imgUrl) + '" alt="" draggable="false"' + fallbackOnError + '>' +
      '<div class="map-shade"></div>' +
      '<svg class="map-svg" viewBox="0 0 ' + MAP.w + ' ' + MAP.h + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<path class="map-route-shadow" d="' + geo.d + '"/>' +
        '<path class="map-route" d="' + geo.d + '"/>' +
      '</svg>' +
      '<div class="map-pin from" style="left:' + (A.x / MAP.w * 100).toFixed(2) + '%;top:' + (A.y / MAP.h * 100).toFixed(2) + '%"><span class="pin-dot"></span></div>' +
      '<div class="map-pin to" style="left:' + (B.x / MAP.w * 100).toFixed(2) + '%;top:' + (B.y / MAP.h * 100).toFixed(2) + '%"><span class="pin-dot"></span></div>' +
      '<div class="map-tag from" style="' + tagStyle(A) + '">' + MF.esc(labelFrom) + (opts.fromLabel ? ' · ' + MF.esc(opts.fromLabel) : "") + '</div>' +
      '<div class="map-tag to" style="' + tagStyle(B) + '">' + MF.esc(labelTo) + (opts.toLabel ? ' · ' + MF.esc(opts.toLabel) : "") + '</div>' +
      (showRider ? '<div class="map-rider' + (live ? " moving" : " arrived") + '" id="mapRider" style="left:' + (rp.x / MAP.w * 100).toFixed(2) + '%;top:' + (rp.y / MAP.h * 100).toFixed(2) + '%">' +
        '<span class="rider-pulse"></span><span class="rider-ic">' + emoji + '</span></div>' : '<div class="map-wait">' + (window.MF ? MF.L("রাইডার নিয়োগ হলেই ম্যাপে দেখা যাবে", "Rider appears here once assigned") : "") + '</div>') +
      info +
      '<span class="map-credit">' + (googleKey ? "© Google" : "© OpenStreetMap contributors") + '</span>' +
    '</div>';
  }
  return { PRODUCT_IMG: PRODUCT_IMG, STORE_IMG: STORE_IMG, BANNERS: BANNERS, ONBOARDING: ONBOARDING, MAP: MAP, setGoogleMaps: setGoogleMaps, googleMapsOn: function () { return !!googleKey; }, storeCover: storeCover, storeImg: storeImg, svcImg: svcImg, prodImg: prodImg, llOf: llOf, project: project, kmBetween: kmBetween, mapHTML: mapHTML };
})();
