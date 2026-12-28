/* Meera Foodi — app shell: router, rendering, tab bar, cart bar, event delegation, live ticking. */
(function () {
  "use strict";

  var VIEW = null;          // current view result { html, tabs, plain, sticky, live, onMount }
  var LIVE_SIG = "";        // last live() signature
  var TAB_SIG = "";         // last tabbar signature
  var CART_SIG = "";        // last cartbar signature
  var CART_ROUTES = { home: 1, search: 1, stores: 1, store: 1, favorites: 1, offers: 1 };
  var TAB_ROUTES = ["home", "orders", "wallet", "profile"];

  function $(id) { return document.getElementById(id); }

  /* ------------------------------ auth guard ---------------------------- */
  window.requireLogin = function (next) {
    if (MF.isLoggedIn()) return true;
    MF.navigate("login?next=" + encodeURIComponent(next || "home"));
    return false;
  };

  /* ------------------------------ theme / lang --------------------------- */
  function applyTheme() {
    var t = MF.state.theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t === "dark" ? "#08110E" : "#083D2E");
    try { if (window.MeeraNative && window.MeeraNative.setTheme) window.MeeraNative.setTheme(t); } catch (e) {}
  }
  function applyLang() {
    document.documentElement.setAttribute("lang", MF.state.lang === "en" ? "en" : "bn");
  }

  /* ------------------------------ tab bar -------------------------------- */
  function tabbarHTML(name, activeOrders) {
    var items = [
      ["home", "home", MF.L("হোম", "Home")],
      ["orders", "bag", MF.L("অর্ডার", "Orders")],
      ["wallet", "wallet", MF.L("ওয়ালেট", "Wallet")],
      ["profile", "user", MF.L("প্রোফাইল", "Profile")]
    ];
    return items.map(function (it) {
      var on = it[0] === name;
      return '<button class="tab-btn' + (on ? " on" : "") + '" data-act="tab" data-to="' + it[0] + '"' + (on ? ' aria-current="page"' : "") + '>' +
        ic(it[1]) + (it[0] === "orders" && activeOrders ? '<span class="tb-badge">' + MF.num(activeOrders) + '</span>' : "") +
        '<span>' + it[2] + '</span></button>';
    }).join("");
  }

  /* ------------------------------ cart bar ------------------------------- */
  function cartbarHTML() {
    var b = MF.calcBill();
    if (!b.lines.length || !b.store) return "";
    var n = MF.cartCount();
    return '<button class="cartbar-in" data-act="go-cart" aria-label="' + MF.L("কার্ট দেখুন", "View cart") + '">' +
      '<span class="cartbar-count">' + MF.num(n) + '</span>' +
      '<span class="cartbar-info"><b>' + MF.L("কার্টে " + MF.num(n) + "টি পণ্য", MF.num(n) + " item" + (n === 1 ? "" : "s") + " in cart") + '</b>' +
        '<span>' + MF.esc(MF.pick([b.store.bn, b.store.en])) + ' · ' + MF.money(b.total) + '</span></span>' +
      '<span class="cartbar-go">' + MF.L("কার্ট দেখুন", "View cart") + ic("right", "ic-xs") + '</span></button>';
  }

  function updateChrome() {
    var name = MF.current().name;
    var res = VIEW || {};
    var showTabs = !!res.tabs;
    var u = MF.me();
    var activeOrders = 0;
    if (u) u.orders.forEach(function (o) { var p = MF.orderProgress(o); if (!p.cancelled && !p.done) activeOrders++; });

    var tabbar = $("tabbar");
    if (tabbar) {
      tabbar.classList.toggle("hide", !showTabs);
      tabbar.setAttribute("aria-hidden", showTabs ? "false" : "true");
      var ts = name + ":" + (showTabs ? 1 : 0) + ":" + activeOrders + ":" + MF.state.lang;
      if (ts !== TAB_SIG) { TAB_SIG = ts; tabbar.innerHTML = tabbarHTML(name, activeOrders); }
    }

    var cb = $("cartbar");
    if (cb) {
      var showCart = !!CART_ROUTES[name] && !res.sticky && MF.cartCount() > 0 && !!(MF.calcBill().store);
      var b = showCart ? MF.calcBill() : null;
      var cs = showCart ? (MF.cartCount() + ":" + b.total + ":" + b.store.id + ":" + (showTabs ? "t" : "f") + ":" + MF.state.lang) : "";
      if (cs !== CART_SIG) {
        CART_SIG = cs;
        cb.innerHTML = showCart ? cartbarHTML() : "";
        cb.classList.toggle("float", !showTabs);
        cb.classList.toggle("on", showCart);
      }
    }
  }

  /* ------------------------------ render --------------------------------- */
  function notFoundView() {
    return {
      html: subbarHTML(MF.L("পাতা পাওয়া যায়নি", "Page not found")) +
        emptyHTML("🧭", MF.L("এই পাতাটি নেই", "This page doesn't exist"), MF.L("লিংকটি ভুল হতে পারে অথবা পাতাটি সরানো হয়েছে।", "The link may be wrong or the page may have moved."), { label: MF.L("হোমে ফিরুন", "Back to home"), to: "home", icon: "home" }),
      plain: true
    };
  }
  function errorView(err) {
    return {
      html: subbarHTML(MF.L("কিছু একটা ভুল হয়েছে", "Something went wrong")) +
        emptyHTML("⚠️", MF.L("পাতাটি দেখানো যাচ্ছে না", "We couldn't show this page"), MF.L("অ্যাপটি রিফ্রেশ করে আবার চেষ্টা করুন। সমস্যা থেকে গেলে সহায়তা নিন।", "Refresh the app and try again. If the problem persists, contact support."), { label: MF.L("আবার চেষ্টা করুন", "Try again"), to: "home", icon: "refresh" }),
      plain: true
    };
  }

  function render(opts) {
    opts = opts || {};
    var routeChange = !!opts.route;
    var parsed = MF.parseHash(location.hash);
    var hit = MF.resolve(parsed);
    var def, params = parsed.params || [];
    if (hit) { def = hit.def; params = hit.params; }

    /* Mandatory auth gate (customer only): first launch shows onboarding, then every route
       except the login screen requires a signed-in customer. There is no guest mode. */
    var gateName = parsed.name || "home";
    if (!MF.isLoggedIn()) {
      if (!MF.state.onboardingSeen) {
        if (gateName !== "onboarding") { MF.navigate("onboarding", true); return; }
      } else if (gateName !== "login" && gateName !== "onboarding") {
        MF.navigate("login?next=" + encodeURIComponent(currentNext()), true);
        return;
      }
    } else if (gateName === "onboarding") {
      MF.navigate("home", true);
      return;
    }

    MF.setCurrent({ name: parsed.name, params: params, query: parsed.query || {}, path: parsed.path });

    var res;
    try {
      res = def ? def(params, parsed.query || {}) : notFoundView();
    } catch (err) {
      if (window.console && console.error) console.error("Meera Foodi render error:", err);
      res = errorView(err);
    }
    if (!res) res = { html: "", plain: true };
    if (res.redirect) { MF.navigate(res.redirect, true); return; }

    if (routeChange) { RATE.tmp = 0; RATE.text = ""; }

    VIEW = res;
    try { LIVE_SIG = res.live ? String(res.live()) : ""; } catch (e) { LIVE_SIG = ""; }

    var view = $("view");
    if (!view) return;
    var name = MF.current().name;
    var showCart = !!CART_ROUTES[name] && !res.sticky && MF.cartCount() > 0;
    var cls = "screen";
    if (res.plain) cls += " plain" + (showCart ? " has-cart" : "");
    else if (res.tabs) cls += "";
    else cls += " no-tabs";
    if (res.sticky) cls += " sticky";
    if (!routeChange) cls += " soft";

    /* Keep expensive nodes (e.g. the Google Static Maps <img>) alive across soft re-renders. */
    var kept = {};
    view.querySelectorAll("[data-keep]").forEach(function (n) { kept[n.getAttribute("data-keep")] = n; });
    view.innerHTML = '<div class="' + cls + '">' + (res.html || "") + '</div>';
    if (Object.keys(kept).length) {
      view.querySelectorAll("[data-keep]").forEach(function (n) {
        var old = kept[n.getAttribute("data-keep")];
        if (old && old !== n && n.parentNode) {
          n.parentNode.replaceChild(old, n);
          /* a Google Maps image that failed to load stays on the bundled OSM fallback + credit */
          if (old.hasAttribute && old.hasAttribute("data-gmap-failed")) {
            var cr = view.querySelector(".map-credit");
            if (cr) cr.textContent = "© OpenStreetMap contributors";
          }
        }
      });
    }
    updateChrome();

    if (routeChange) { try { window.scrollTo(0, 0); } catch (e) {} }
    if (typeof res.onMount === "function") { try { res.onMount(view); } catch (err2) { if (window.console && console.error) console.error(err2); } }
  }

  window.__meeraRender = function (opts) {
    if (opts && typeof opts === "object") render(opts); else render({ soft: true });
  };

  /* ------------------------------ hardware back -------------------------- */
  window.__meeraBack = function () {
    if (MF.sheetOpen()) { MF.closeSheet(); afterLayerClose(); return "handled"; }
    if (MF.dialogOpen()) { MF.closeDialog(); return "handled"; }
    var cur = MF.current();
    if (!MF.isLoggedIn()) {
      if (cur && cur.name === "onboarding" && typeof window.__meeraOnbBack === "function") return window.__meeraOnbBack();
      if (cur && cur.name === "login" && typeof window.__meeraAuthBack === "function" && window.__meeraAuthBack()) return "handled";
      return "exit";
    }
    if (cur && cur.name === "login" && typeof AUTH !== "undefined" && AUTH.mode === "done") {
      MF.toast(MF.L("রিকভারি কোডটি কপি করে “এগিয়ে যান” চাপুন।", "Copy your recovery code and tap Continue."), "info");
      return "handled";
    }
    if (MF.back()) return "handled";
    if (cur && cur.name !== "home") { MF.navigate("home", true); return "handled"; }
    return "exit";
  };

  /* ------------------------------ helpers -------------------------------- */
  function currentNext() {
    var h = String(location.hash || "#/home").replace(/^#\/?/, "");
    return h || "home";
  }
  function findItemIdx(pid, vi) {
    var items = MF.state.cart.items;
    for (var i = 0; i < items.length; i++) if (items[i].pid === pid && (items[i].vi || 0) === (vi || 0)) return i;
    return -1;
  }
  function applyPendingOffer() {
    var code = MF.state.pendingOffer;
    if (!code) return;
    var offer = MF.offerByCode(code);
    MF.state.pendingOffer = null;
    if (!offer) { MF.save(); return; }
    MF.state.coupon = code;
    MF.save();
    var b = MF.calcBill();
    if (b.couponOk) MF.toast(MF.L("কুপন " + code + " প্রয়োগ হয়েছে", "Coupon " + code + " applied"), "ok");
    else MF.toast(MF.L("কুপন " + code + " কার্টে যোগ হয়েছে — ন্যূনতম " + MF.money(offer.min) + " হলে ছাড় পাবেন", "Coupon " + code + " added to your cart — discount unlocks at " + MF.money(offer.min)), "info");
  }
  function afterLayerClose() {
    // state may have changed while a sheet covered a live view — sync it quietly
    if (!VIEW || typeof VIEW.live !== "function") return;
    var sig = ""; try { sig = String(VIEW.live()); } catch (e) {}
    if (sig !== LIVE_SIG && !MF.sheetOpen() && !MF.dialogOpen()) render({ soft: true });
  }
  function changeLine(pid, vi, d) {
    var idx = findItemIdx(pid, vi || 0);
    if (idx < 0) return;
    MF.setQty(idx, MF.state.cart.items[idx].qty + d);
    if (d > 0) MF.haptic(8); else MF.haptic(6);
    render({ soft: true });
  }
  function updateRateCard() {
    var card = $("rateCard"); if (!card) return;
    card.querySelectorAll(".rating-stars button").forEach(function (b) { b.classList.toggle("on", (+b.getAttribute("data-n") || 0) <= RATE.tmp); });
    var btn = card.querySelector('[data-act="rate-submit"]');
    if (btn) btn.disabled = RATE.tmp === 0;
  }
  /* ------------------------------ actions -------------------------------- */
  ACTS["noop"] = function () {};
  ACTS["go"] = function (el) { var to = el.getAttribute("data-to"); if (to) MF.navigate(to); };
  ACTS["tab"] = function (el) {
    var to = el.getAttribute("data-to"); if (!to) return;
    if (MF.current().name === to && !(location.hash || "").match(/[?]/)) {
      try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (e) { window.scrollTo(0, 0); }
      return;
    }
    MF.navigate(to, true);
  };
  ACTS["back"] = function (el) {
    var fb = el.getAttribute("data-to");
    if (!MF.back(fb || null)) MF.navigate(fb || "home", true);
  };
  ACTS["toggle-theme"] = function () {
    MF.state.theme = MF.state.theme === "dark" ? "light" : "dark";
    MF.save(); applyTheme(); MF.haptic(12);
    render({ soft: true });
  };
  ACTS["close-sheet"] = function () { MF.closeSheet(); afterLayerClose(); };
  ACTS["dialog-cancel"] = function () { MF.closeDialog(); };
  ACTS["dialog-ok"] = function () {
    var hadSheet = MF.sheetOpen();
    MF.dialogOk();
    if (!hadSheet) afterLayerClose();
  };
  ACTS["reload-app"] = function () { try { location.reload(); } catch (e) {} };

  /* area picker */
  ACTS["area-pick-home"] = function () {
    openAreaPicker(MF.state.areaId, MF.L("আপনার এলাকা বেছে নিন", "Choose your area"), function (id) {
      MF.state.areaId = id; MF.save();
      MF.toast(MF.L(MF.areaName(id) + " নির্বাচন করা হয়েছে", "Area set to " + MF.areaName(id)), "ok");
      render({ soft: true });
    });
  };
  ACTS["area-opt"] = function (el) {
    var id = el.getAttribute("data-id"), cb = AREA_CB;
    AREA_CB = null;
    MF.closeSheet();
    if (cb) cb(id);
  };

  /* products + cart */
  ACTS["open-product"] = function (el) { openProductSheet(el.getAttribute("data-id")); };
  ACTS["quick-add"] = function (el) {
    var pid = el.getAttribute("data-id");
    if (addWithConflict(pid, 0, 1)) applyPendingOffer();
  };
  ACTS["line-inc"] = function (el) { changeLine(el.getAttribute("data-pid"), +(el.getAttribute("data-vi") || 0), 1); };
  ACTS["line-dec"] = function (el) { changeLine(el.getAttribute("data-pid"), +(el.getAttribute("data-vi") || 0), -1); };
  ACTS["cart-remove"] = function (el) {
    var idx = findItemIdx(el.getAttribute("data-pid"), +(el.getAttribute("data-vi") || 0));
    if (idx < 0) return;
    CART.err = ""; CART.code = "";
    MF.setQty(idx, 0);
    MF.haptic(10);
    render({ soft: true });
  };
  ACTS["ps-variant"] = function (el) { PSHEET.vi = +(el.getAttribute("data-i") || 0); psUpdate(); };
  ACTS["ps-qty"] = function (el) {
    var d = +(el.getAttribute("data-d") || 0);
    PSHEET.qty = Math.max(1, Math.min(30, PSHEET.qty + d));
    if (d > 0) MF.haptic(6);
    psUpdate();
  };
  ACTS["ps-add"] = function () {
    if (!PSHEET.p) return;
    addWithConflict(PSHEET.pid, PSHEET.vi, PSHEET.qty, function () { MF.closeSheet(); applyPendingOffer(); });
  };
  ACTS["toggle-fav"] = function (el) {
    var pid = el.getAttribute("data-id");
    if (!MF.isLoggedIn()) { requireLogin(currentNext()); return; }
    var added = MF.toggleFav(pid);
    MF.haptic(10);
    el.classList.toggle("on", added);
    MF.toast(added ? MF.L("পছন্দের তালিকায় যোগ হয়েছে", "Added to favourites") : MF.L("পছন্দের তালিকা থেকে সরানো হয়েছে", "Removed from favourites"), "ok");
    render({ soft: true });
  };
  ACTS["share-store"] = function (el) {
    var s = MF.storeById(el.getAttribute("data-id")); if (!s) return;
    shareText(MF.L("Meera Foodi-তে " + s.bn + " দেখুন — রেটিং " + s.rating + ", " + s.eta[0] + "–" + s.eta[1] + " মিনিটে ডেলিভারি। meerafoodi.xyz", "Check out " + s.en + " on Meera Foodi — rated " + s.rating + ", delivery in " + s.eta[0] + "–" + s.eta[1] + " min. meerafoodi.xyz"));
  };
  ACTS["store-cat"] = function (el) {
    STORE_CAT.cat = el.getAttribute("data-cat") || "all";
    render({ soft: true });
    var target = el.getAttribute("data-target");
    setTimeout(function () {
      var t = target ? $(target) : null;
      if (t && t.scrollIntoView) { try { t.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { t.scrollIntoView(); } }
    }, 70);
  };
  ACTS["stores-service"] = function (el) { STORES_FILTER.service = el.getAttribute("data-v") || "all"; render({ soft: true }); };
  ACTS["stores-sort"] = function (el) { STORES_FILTER.sort = el.getAttribute("data-v") || "rating"; render({ soft: true }); };

  /* search */
  ACTS["search-chip"] = function (el) {
    setSearchQuery(el.getAttribute("data-q") || "", false);
    var box = $("searchResults");
    if (box && box.firstElementChild) {/* results already swapped in place */}
    var inp = $("searchInput"); if (inp) inp.blur();
  };
  ACTS["clear-recent"] = function () {
    MF.state.recent = []; MF.save();
    var box = $("searchResults");
    if (box) box.innerHTML = searchResultsHTML(SEARCH.q || "");
  };

  /* cart + coupons */
  ACTS["go-cart"] = function () { MF.navigate("cart"); };
  ACTS["go-checkout"] = function () {
    if (!MF.state.cart.items.length) { MF.toast(MF.L("কার্ট খালি।", "Your cart is empty."), "err"); return; }
    MF.navigate("checkout");
  };
  ACTS["remove-coupon"] = function () {
    MF.removeCoupon(); CART.err = ""; CART.code = "";
    MF.toast(MF.L("কুপন সরানো হয়েছে", "Coupon removed"), "ok");
    render({ soft: true });
  };
  ACTS["clear-cart"] = function () {
    MF.dialog({
      title: MF.L("কার্ট খালি করবেন?", "Clear your cart?"),
      msg: MF.L("কার্টের সব পণ্য ও প্রয়োগ করা কুপন মুছে যাবে।", "All items in your cart and any applied coupon will be removed."),
      okText: MF.L("হ্যাঁ, খালি করুন", "Yes, clear"), cancelText: MF.L("না", "No"), danger: true,
      onOk: function () {
        MF.clearCart(); CART.err = ""; CART.code = "";
        MF.toast(MF.L("কার্ট খালি করা হয়েছে", "Cart cleared"), "ok");
        render({ soft: true });
      }
    });
  };

  /* ratings */
  ACTS["rate-star"] = function (el) { RATE.tmp = +el.getAttribute("data-n") || 0; MF.haptic(8); updateRateCard(); };
  ACTS["rate-submit"] = function () {
    var card = $("rateCard"); if (!card) return;
    if (RATE.tmp < 1) { MF.toast(MF.L("আগে স্টার বেছে নিন।", "Choose a star rating first."), "err"); return; }
    var kind = card.getAttribute("data-kind"), id = card.getAttribute("data-id"), r;
    if (kind === "order") r = MF.rateOrder(id, RATE.tmp, RATE.text);
    else if (kind === "ride") r = MF.rateRide(id, RATE.tmp);
    else r = MF.rateParcel(id, RATE.tmp);
    if (!r || r.err) { MF.toast(MF.L("রেটিং পাঠানো যায়নি।", "Could not submit the rating."), "err"); return; }
    MF.haptic(20);
    MF.toast(MF.L("রেটিং পাঠানোর জন্য ধন্যবাদ!", "Thanks for your rating!"), "ok");
    render({ soft: true });
  };

  /* ------------------------------ forms / inputs ------------------------- */
  FORMS["search"] = function () {
    setSearchQuery(SEARCH.q, false);
    var inp = $("searchInput"); if (inp) inp.blur();
  };
  INPUTS["search"] = function (el) { setSearchQuery(el.value, true); };
  INPUTS["area-filter"] = function (el) { setAreaFilter(el.value); };
  INPUTS["coupon"] = function (el) {
    var up = String(el.value || "").toUpperCase();
    if (up !== el.value) el.value = up;
    CART.code = up;
  };
  FORMS["coupon"] = function () {
    var code = String(CART.code || "").trim().toUpperCase();
    if (!code) {
      CART.err = MF.L("কুপন কোড লিখুন।", "Enter a coupon code.");
      MF.haptic(25); render({ soft: true }); return;
    }
    var r = MF.applyCoupon(code);
    if (r.err) { CART.err = r.err; MF.haptic(30); MF.toast(r.err, "err"); }
    else { CART.err = ""; CART.code = ""; MF.haptic(12); MF.toast(MF.L("কুপন " + code + " প্রয়োগ হয়েছে", "Coupon " + code + " applied"), "ok"); }
    render({ soft: true });
  };
  INPUTS["rate-text"] = function (el) { RATE.text = el.value; };

  /* ------------------------------ event delegation ----------------------- */
  function onClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var el = t.closest("[data-act]");
    if (!el) {
      var a = t.closest('a[href^="#/"]');
      if (a) { e.preventDefault(); MF.navigate(a.getAttribute("href").slice(2)); }
      return;
    }
    var act = el.getAttribute("data-act");
    var fn = ACTS[act];
    if (!fn) { if (window.console && console.warn) console.warn("Unhandled action:", act); return; }
    if (el.tagName === "A" || el.tagName === "BUTTON") e.preventDefault();
    if (el.hasAttribute("disabled")) return;
    try { fn(el, e); } catch (err) { if (window.console && console.error) console.error("Action failed:", act, err); }
  }
  function onSubmit(e) {
    var f = e.target;
    if (!f || !f.closest) return;
    var form = f.closest("form[data-form]");
    if (!form) return;
    e.preventDefault();
    var fn = FORMS[form.getAttribute("data-form")];
    if (fn) { try { fn(form, e); } catch (err) { if (window.console && console.error) console.error("Form failed:", err); } }
  }
  function onInput(e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    var kind = el.getAttribute("data-input");
    if (!kind) return;
    var fn = INPUTS[kind];
    if (fn) { try { fn(el, e); } catch (err) { if (window.console && console.error) console.error("Input failed:", kind, err); } }
  }
  function onChange(e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    var kind = el.getAttribute("data-change");
    if (!kind) return;
    var fn = CHANGES[kind];
    if (fn) { try { fn(el, e); } catch (err) { if (window.console && console.error) console.error("Change failed:", kind, err); } }
  }

  /* ------------------------------ live tick ------------------------------ */
  function onTick() {
    try { MF.tick(); } catch (e) {}
    if (VIEW && typeof VIEW.live === "function" && !MF.sheetOpen() && !MF.dialogOpen()) {
      var sig = ""; try { sig = String(VIEW.live()); } catch (e) {}
      if (sig !== LIVE_SIG) { render({ soft: true }); return; }
    }
    updateChrome();
  }

  /* ------------------------------ routes --------------------------------- */
  var ROUTES = {
    "onboarding": viewOnboarding,
    "home": viewHome,
    "search": viewSearch,
    "stores": viewStores,
    "store/:id": viewStore,
    "cart": viewCart,
    "checkout": viewCheckout,
    "order/:id": viewOrder,
    "orders": viewOrders,
    "favorites": viewFavorites,
    "offers": viewOffers,
    "notifications": viewNotifications,
    "ride": viewRide,
    "ride/:id": viewRideTrack,
    "rides": viewRides,
    "parcel": viewParcel,
    "parcel/:id": viewParcelTrack,
    "parcels": viewParcels,
    "custom": viewCustom,
    "requests": viewRequests,
    "profile": viewProfile,
    "verify-email": viewVerifyEmail,
    "verify-phone": viewVerifyPhone,
    "wallet": viewWallet,
    "addresses": viewAddresses,
    "settings": viewSettings,
    "help": viewHelp,
    "about": viewAbout,
    "policies": viewPolicies,
    "partner": viewPartner,
    "login": viewLogin
  };

  /* ------------------------------ boot ----------------------------------- */
  function dismissSplash() {
    var sp = $("splash");
    if (!sp) return;
    sp.classList.add("out");
    setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 650);
  }

  function boot() {
    applyTheme(); applyLang();
    MF.registerRoutes(ROUTES);
    document.addEventListener("click", onClick, false);
    document.addEventListener("submit", onSubmit, false);
    document.addEventListener("input", onInput, false);
    document.addEventListener("change", onChange, false);
    window.addEventListener("hashchange", function () {
      if (!MF.sheetOpen() && !MF.dialogOpen()) { /* sheets belong to the old page */ }
      render({ route: true });
    });
    // cross-tab / Android WebView resume: keep state in sync with storage only when tabbing away is irrelevant (single device)
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) { try { MF.tick(); } catch (e) {} onTick(); }
    });
    window.addEventListener("keydown", function (e) { if (e.key === "Escape") { if (MF.sheetOpen()) { MF.closeSheet(); afterLayerClose(); } else if (MF.dialogOpen()) MF.closeDialog(); } });
    render({ route: true });
    /* Refresh /v1/config once at boot so the live map picks up the Google Maps key when configured. */
    if (window.MFAuth && typeof MFAuth.config === "function") {
      MFAuth.config(false).then(function (cfg) {
        if (window.MEDIA && MEDIA.setGoogleMaps) {
          var key = cfg && cfg.maps && cfg.maps.enabled ? cfg.maps.key : "";
          if (MEDIA.setGoogleMaps(key) && VIEW && typeof VIEW.live === "function" && !MF.dialogOpen()) render({ soft: true });
        }
      });
    }
    setInterval(onTick, 1000);
    setTimeout(dismissSplash, 1150);
    window.__meeraBooted = true;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
