/* Meera Foodi — live map (MapLibre GL JS + OpenFreeMap vector styles, road routes and rider GPS via the Worker).
 *
 * - Map: OpenFreeMap free vector styles (https://openfreemap.org): Liberty in light mode, OpenFreeMap's own
 *   dark style in dark mode (both keep road, area, mosque, school and market label layers; no CSS inversion).
 * - Route: Worker GET /v1/route (public OSRM road routing, optional ORS fallback) gives the real road line,
 *   distance and duration. While a rider GPS fix is fresh the route is recalculated from the rider to the
 *   current target (pickup/store before pickup, then drop) as the rider moves. While it loads (or offline) a
 *   straight line is drawn instead.
 * - Rider: Worker GET /v1/track/get?code=<trackCode> is polled every 5s while the trip is active. A fresh GPS
 *   fix from the rider portal wins; otherwise the rider is shown moving along the road at the view's progress.
 * - Fallback: MapLibre needs WebGL2. When it is missing (old WebView / GPU off) supported() returns false and
 *   the bundled map mosaic in media.js stays visible — nothing here runs.
 *
 * media.js renders the .live-map card and embeds an empty kept <div class="map-gl" data-keep="mfgl:…">.
 * app.js preserves that node across its 1-second soft re-renders and calls MFMap.sync(view) afterwards.
 */
var MFMap = (function () {
  "use strict";

  var STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
  var STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
  var MAP_ATTR = "© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors";
  var ROUTE_CACHE = "meerafoodi.route.v3:";
  var FIX_CACHE = "meerafoodi.track.v1:";
  var ROUTE_PROFILE = "driving-car";     // Worker maps this to OSRM driving / ORS driving-car
  var ROUTE_TTL = 6 * 60 * 60 * 1000;    // browser-side route cache; the Worker keeps its own 7-day KV cache
  var ROUTE_RETRY = 30 * 1000;           // wait before asking the Worker again after a failed route lookup
  var POLL_MS = 5000;                    // rider position poll (matches tracking.minIntervalMs on the Worker)
  var FIX_TTL = 75 * 1000;               // a GPS fix older than this is ignored (the Worker flags stale after 60s)
  var LIVE_ROUTE_MIN_MOVE_KM = 0.04;     // recalc the rider route after ~40 m of movement
  var LIVE_ROUTE_MAX_AGE = 10 * 1000;    // ...or every 10s while the rider fix is fresh
  var instances = {};                    // key -> instance (one per tracked booking map on screen)
  var support;                           // cached result of supported()

  function fmtLL(p) { return p.lat.toFixed(5) + "," + p.lng.toFixed(5); }
  function kmBetween(a, b) {
    var R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
    var la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function parseLL(s) {
    var p = String(s || "").split(",");
    if (p.length !== 2) return null;
    var lat = +p[0], lng = +p[1];
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat: lat, lng: lng };
  }
  function setText(el, txt) { if (el && el.textContent !== txt) el.textContent = txt; }
  function isDark() {
    try { return document.documentElement.getAttribute("data-theme") === "dark"; } catch (e) { return false; }
  }
  function styleFor(dark) { return dark ? STYLE_DARK : STYLE_LIGHT; }

  /* ------------------------------ capability ---------------------------- */
  function supported() {
    if (support !== undefined) return support;
    support = false;
    try {
      if (!window.maplibregl || typeof window.maplibregl.Map !== "function") return support;
      var c = document.createElement("canvas");
      support = !!(window.WebGL2RenderingContext && c.getContext("webgl2"));
    } catch (e) { support = false; }
    return support;
  }

  /* ------------------------------ route cache --------------------------- */
  function routeCacheKey(a, b) { return ROUTE_CACHE + ROUTE_PROFILE + ":" + fmtLL(a) + ":" + fmtLL(b); }
  function readRoute(a, b) {
    try {
      var raw = window.localStorage.getItem(routeCacheKey(a, b));
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (o && o.at && Date.now() - o.at < ROUTE_TTL && o.geometry && o.geometry.length > 1) return o;
    } catch (e) {}
    return null;
  }
  function fetchRoute(a, b, cache) {
    if (!window.MFAuth || typeof MFAuth.api !== "function") return Promise.resolve(null);
    var path = "/v1/route?from=" + fmtLL(a) + "&to=" + fmtLL(b) + "&profile=" + encodeURIComponent(ROUTE_PROFILE);
    return MFAuth.api(path, "GET", null, 10000).then(function (r) {
      if (!r || !r.ok || !r.geometry || r.geometry.length < 2) return null;
      var out = { at: Date.now(), geometry: r.geometry, distanceM: r.distanceM || 0, durationS: r.durationS || 0, provider: r.provider || "" };
      if (cache !== false) { try { window.localStorage.setItem(routeCacheKey(a, b), JSON.stringify(out)); } catch (e) {} }
      return out;
    }).catch(function () { return null; });
  }

  /* ------------------------------ GPS fix cache ------------------------- */
  function readFix(code) {
    if (!code) return null;
    try {
      var raw = window.localStorage.getItem(FIX_CACHE + code);
      if (!raw) return null;
      var f = JSON.parse(raw);
      if (f && isFinite(f.lat) && isFinite(f.lng) && f.at && Date.now() - f.at <= FIX_TTL) return f;
    } catch (e) {}
    return null;
  }
  function writeFix(code, fix) {
    if (!code) return;
    try { window.localStorage.setItem(FIX_CACHE + code, JSON.stringify(fix)); } catch (e) {}
  }
  function freshFix(inst) {
    return !!(inst.fix && inst.fix.at && Date.now() - inst.fix.at <= FIX_TTL);
  }

  /* ------------------------------ geometry ------------------------------ */
  function prepGeo(pts, road) {
    var cum = [0], total = 0;
    for (var i = 1; i < pts.length; i++) {
      total += kmBetween({ lat: pts[i - 1][0], lng: pts[i - 1][1] }, { lat: pts[i][0], lng: pts[i][1] });
      cum.push(total);
    }
    return { pts: pts, cum: cum, total: total, road: road };
  }
  function liveTarget(inst) {
    var d = inst.data;
    var fresh = freshFix(inst) && !d.done && d.active && d.t > -0.5;
    if (!fresh) return null;
    var pickupPhase = d.t <= 0.15;        // rider is still heading to the pickup / store
    return {
      from: { lat: +inst.fix.lat, lng: +inst.fix.lng },
      to: pickupPhase ? d.from : d.to
    };
  }
  function currentGeo(inst) {
    var d = inst.data;
    var live = liveTarget(inst);
    var from = live ? live.from : d.from, to = live ? live.to : d.to;
    if (inst.route && inst.route.geometry && inst.route.geometry.length > 1) {
      return { pts: inst.route.geometry, road: true, from: from, to: to };
    }
    return { pts: [[from.lat, from.lng], [to.lat, to.lng]], road: false, from: from, to: to };
  }
  /* Position on the line for progress t (0 pickup → 1 drop). t < 0 puts the rider just behind the pickup. */
  function pointAlong(geo, t) {
    var pts = geo.pts, cum = geo.cum, total = geo.total;
    if (!pts || !pts.length) return null;
    if (t < 0) {
      var a = pts[0], b = pts[pts.length - 1];
      var dLat = a[0] - b[0], dLng = a[1] - b[1];
      var f = Math.max(-0.28, Math.min(0, t)) * 0.25;
      return { lat: a[0] + dLat * f, lng: a[1] + dLng * f };
    }
    var target = Math.max(0, Math.min(1, t)) * total;
    for (var i = 1; i < pts.length; i++) {
      if (cum[i] >= target || i === pts.length - 1) {
        var seg = cum[i] - cum[i - 1] || 1;
        var u = Math.max(0, Math.min(1, (target - cum[i - 1]) / seg));
        return { lat: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, lng: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u };
      }
    }
    return { lat: pts[pts.length - 1][0], lng: pts[pts.length - 1][1] };
  }
  function toLine(pts) {
    var out = [];
    for (var i = 0; i < pts.length; i++) out.push([pts[i][1], pts[i][0]]);
    return out;
  }

  /* ------------------------------ markers ------------------------------- */
  function makePin(cls) {
    var el = document.createElement("div");
    el.className = "mf-gl-pin " + cls;
    var dot = document.createElement("span"); dot.className = "pin-dot";
    el.appendChild(dot);
    return el;
  }
  function makeTag(cls) {
    var el = document.createElement("div");
    el.className = "mf-gl-tag " + cls;
    return el;
  }
  function makeRider(emoji) {
    var el = document.createElement("div");
    el.className = "mf-gl-rider";
    var pulse = document.createElement("span"); pulse.className = "rider-pulse";
    var ic = document.createElement("span"); ic.className = "rider-ic"; ic.textContent = emoji || "🛵";
    el.appendChild(pulse); el.appendChild(ic);
    return el;
  }
  function tagText(kind, side, label) {
    var isOrder = kind === "order";
    var pre = side === "from"
      ? (window.MF ? MF.L(isOrder ? "দোকান" : "পিকআপ", isOrder ? "Store" : "Pickup") : (isOrder ? "Store" : "Pickup"))
      : (window.MF ? MF.L(isOrder ? "ডেলিভারি" : "গন্তব্য", isOrder ? "Delivery" : "Drop") : (isOrder ? "Delivery" : "Drop"));
    return pre + (label ? " · " + label : "");
  }
  function syncMarkers(inst) {
    var d = inst.data, m = inst.markers, map = inst.map, ML = window.maplibregl;
    if (!ML) return;
    var fromLL = [d.from.lng, d.from.lat], toLL = [d.to.lng, d.to.lat];
    if (!m) {
      m = inst.markers = {};
      m.from = new ML.Marker({ element: makePin("from"), anchor: "center" }).setLngLat(fromLL).addTo(map);
      m.to = new ML.Marker({ element: makePin("to"), anchor: "center" }).setLngLat(toLL).addTo(map);
      m.fromTag = new ML.Marker({ element: makeTag("from"), anchor: "bottom", offset: [0, -18] }).setLngLat(fromLL).addTo(map);
      m.toTag = new ML.Marker({ element: makeTag("to"), anchor: "top", offset: [0, 18] }).setLngLat(toLL).addTo(map);
      m.rider = new ML.Marker({ element: makeRider(d.emoji), anchor: "center" }).setLngLat(fromLL).addTo(map);
    } else {
      m.from.setLngLat(fromLL); m.to.setLngLat(toLL);
    }
    setText(m.fromTag.getElement(), tagText(d.kind, "from", d.fromLabel));
    setText(m.toTag.getElement(), tagText(d.kind, "to", d.toLabel));
    var ric = m.rider.getElement().querySelector(".rider-ic");
    setText(ric, d.emoji);
  }

  /* ------------------------------ layers -------------------------------- */
  function addLayers(inst) {
    var map = inst.map;
    if (!map.getSource("mf-route")) {
      map.addSource("mf-route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } } });
    }
    if (!map.getLayer("mf-route-casing")) {
      map.addLayer({
        id: "mf-route-casing", type: "line", source: "mf-route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "rgba(8,30,22,0.5)", "line-width": 8, "line-opacity": 0.5 }
      });
    }
    if (!map.getLayer("mf-route-line")) {
      map.addLayer({
        id: "mf-route-line", type: "line", source: "mf-route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#D62839", "line-width": 4.5 }
      });
    }
    inst.layersAdded = true;
  }
  function fit(inst) {
    if (!inst.ready || !inst.map || inst.destroyed) return;
    var pts = inst.geo ? inst.geo.pts : [[inst.data.from.lat, inst.data.from.lng], [inst.data.to.lat, inst.data.to.lng]];
    var minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    for (var i = 0; i < pts.length; i++) {
      var la = pts[i][0], ln = pts[i][1];
      if (!isFinite(la) || !isFinite(ln)) continue;
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (ln < minLng) minLng = ln;
      if (ln > maxLng) maxLng = ln;
    }
    if (minLat > maxLat) return;
    try {
      inst.map.fitBounds([[minLng, minLat], [maxLng, maxLat]], { padding: { top: 62, bottom: 34, left: 42, right: 42 }, duration: 0, maxZoom: 15 });
    } catch (e) {}
  }
  function drawRoute(inst) {
    if (!inst.ready || !inst.map) return;
    var geo = currentGeo(inst);
    if (!inst.geo || inst.geo.pts !== geo.pts || inst.geo.road !== geo.road) {
      inst.geo = prepGeo(geo.pts, geo.road);
      inst.geoFrom = geo.from; inst.geoTo = geo.to;
      if (!inst.layersAdded) { try { addLayers(inst); } catch (e) {} }
      try {
        var src = inst.map.getSource("mf-route");
        if (src) src.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: toLine(inst.geo.pts) } });
        inst.map.setPaintProperty("mf-route-line", "line-color", inst.data.done ? "#0E5A44" : "#D62839");
      } catch (e) {}
    }
    /* Only auto-fit for the static pickup/drop overview; while a rider live route refreshes keep the camera still. */
    var fk = fmtLL(inst.data.from) + ">" + fmtLL(inst.data.to);
    if (!geo.road || !liveTarget(inst)) {
      if (inst.fitKey !== fk) { inst.fitKey = fk; fit(inst); }
    }
  }

  /* ------------------------------ route lookup -------------------------- */
  function ensureRoute(inst) {
    var d = inst.data, baseKey = fmtLL(d.from) + ">" + fmtLL(d.to);
    var live = liveTarget(inst);
    var from = live ? live.from : d.from, to = live ? live.to : d.to;
    var k = live ? "live:" + fmtLL(from) + ">" + fmtLL(to) : baseKey;
    var keepLive = !!live && typeof inst.routeKey === "string" && inst.routeKey.indexOf("live:") === 0 && inst.routeKey === k;
    var moved = !inst.routeOrigin || !live || kmBetween(inst.routeOrigin, from) >= LIVE_ROUTE_MIN_MOVE_KM;
    var stale = live && Date.now() - (inst.routeAt || 0) >= LIVE_ROUTE_MAX_AGE;
    if (keepLive && !moved && !stale) return;
    if (inst.routeInFlight) return;   // one road-route request at a time per map
    if (!live && inst.routeKey === baseKey) return;
    if (!live && inst.routeFailedKey === baseKey && Date.now() - inst.routeFailedAt < ROUTE_RETRY) return;
    if (!live) {
      var cached = readRoute(d.from, d.to);
      if (cached) { inst.routeKey = baseKey; inst.route = cached; inst.routeOrigin = null; inst.routeAt = Date.now(); inst.routeLive = false; return; }
    }
    if (!window.MFAuth || typeof MFAuth.api !== "function") return;
    var seq = ++inst.routeSeq;
    inst.routeInFlight = k;
    fetchRoute(from, to, !live).then(function (r) {
      if (inst.routeInFlight === k) inst.routeInFlight = "";
      if (inst.destroyed || inst.routeSeq !== seq) return;
      var curLive = liveTarget(inst);
      if (live) {
        if (!curLive || kmBetween(curLive.from, from) >= LIVE_ROUTE_MIN_MOVE_KM || !inst.data.active || inst.data.done) return;
      } else if (fmtLL(inst.data.from) + ">" + fmtLL(inst.data.to) !== baseKey) {
        return;  // view moved on; sync() will ask again
      }
      if (!r) {
        if (!live) { inst.routeFailedKey = baseKey; inst.routeFailedAt = Date.now(); }
        else { inst.routeAt = Date.now() - LIVE_ROUTE_MAX_AGE + 5000; } // retry live route on next tick
        return;
      }
      if (inst.routeKey === k && inst.route && !moved && !stale && live) return;
      inst.routeKey = k; inst.route = r;
      inst.routeOrigin = live ? { lat: from.lat, lng: from.lng } : null;
      inst.routeAt = Date.now();
      inst.routeLive = !!live;
      apply(inst);
    });
  }

  /* ------------------------------ rider position ------------------------ */
  function positionRider(inst) {
    if (!inst.ready || !inst.markers || !inst.geo) return;
    var d = inst.data;
    var rel = inst.markers.rider.getElement();
    if (d.t <= -0.5) { rel.style.display = "none"; inst.riderPos = null; return; }
    rel.style.display = "";
    rel.classList.toggle("arrived", !!d.done);
    var pos;
    if (!d.done && freshFix(inst)) pos = { lat: +inst.fix.lat, lng: +inst.fix.lng };
    else pos = pointAlong(inst.geo, d.done ? 1 : d.t);
    if (!pos) return;
    inst.riderPos = pos;
    inst.markers.rider.setLngLat([pos.lng, pos.lat]);
  }

  /* Keeps the distance chip (inside .map-info, outside the kept map node) and ETA chip in step with live data. */
  function updateOverlays(inst) {
    var d = inst.data, wrap = inst.el.parentNode;
    if (!wrap || !window.MF) return;
    if (!d.active || d.done || d.t <= -0.5) return;          // static / waiting views keep the server-rendered text
    var distEl = wrap.querySelector(".map-dist");
    var usingGps = freshFix(inst);
    var live = liveTarget(inst);
    var liveRoute = live && inst.route && inst.routeLive && inst.geo && inst.geo.road ? inst.route : null;
    var kmLeft;
    if (liveRoute && liveRoute.distanceM > 0) {
      kmLeft = liveRoute.distanceM / 1000;
    } else if (usingGps) {
      kmLeft = live && kmBetween({ lat: +inst.fix.lat, lng: +inst.fix.lng }, live.to) || kmBetween({ lat: +inst.fix.lat, lng: +inst.fix.lng }, d.to);
    } else {
      var u = Math.max(0, Math.min(1, d.t));
      var totalKm = d.tripKm || (inst.geo ? inst.geo.total : kmBetween(d.from, d.to));
      kmLeft = totalKm * (1 - u);
    }
    var liveMins = liveRoute && liveRoute.durationS > 0 ? Math.max(1, Math.round(liveRoute.durationS / 60)) : 0;
    if (distEl) {
      var num = kmLeft < 10 ? kmLeft.toFixed(1) : String(Math.round(kmLeft));
      var txt = (usingGps || d.t > 0.02)
        ? MF.L("গন্তব্য থেকে ", "To destination: ") + "<b>" + MF.num(num) + " " + MF.L("কিমি বাকি", "km left") + "</b>"
        : MF.L("রাইডার ", "Rider ") + "<b>" + MF.num(num) + " " + MF.L("কিমি দূরে", "km away") + "</b>";
      if (liveMins > 0) txt += " · " + MF.num(String(liveMins)) + " " + MF.L("মিনিট", "min");
      if (usingGps) txt += ' <span class="map-gps-tag">GPS</span>';
      if (distEl.getAttribute("data-gl") !== txt) { distEl.innerHTML = txt; distEl.setAttribute("data-gl", txt); }
    }
    /* Road-route ETA when the Worker returned one: live route duration, else total × remaining fraction. */
    var etaEl = wrap.querySelector(".map-eta-chip");
    if (etaEl) {
      if (liveRoute && liveRoute.durationS > 0) {
        setText(etaEl, MF.fmtDuration(Math.max(20, liveRoute.durationS)));
      } else if (inst.geo && inst.geo.road && inst.route && inst.route.durationS > 0 && !inst.routeLive) {
        var frac = Math.max(0, Math.min(1, d.t));
        setText(etaEl, MF.fmtDuration(Math.max(20, inst.route.durationS * (1 - frac))));
      }
    }
  }

  /* ------------------------------ tracking poll ------------------------- */
  function ensurePolling(inst) {
    var on = !!(inst.data.active && inst.data.track && !inst.data.done && inst.map && window.MFAuth && typeof MFAuth.api === "function");
    if (on && !inst.pollTimer) {
      inst.pollTimer = setInterval(function () { pollTrack(inst); }, POLL_MS);
      pollTrack(inst);
    } else if (!on && inst.pollTimer) {
      clearInterval(inst.pollTimer); inst.pollTimer = null;
    }
  }
  function pollTrack(inst) {
    if (inst.destroyed || inst.pollBusy || !inst.data.active || !inst.data.track) return;
    if (document.hidden) return;
    inst.pollBusy = true;
    var code = inst.data.track;
    MFAuth.api("/v1/track/get?code=" + encodeURIComponent(code), "GET", null, 8000).then(function (r) {
      inst.pollBusy = false;
      if (inst.destroyed || inst.data.track !== code) return;
      var tr = r && r.ok ? r.track : null;
      if (tr && isFinite(tr.lat) && isFinite(tr.lng) && typeof tr.ageMs === "number" && tr.ageMs <= FIX_TTL && !tr.stale) {
        var fix = { lat: +tr.lat, lng: +tr.lng, at: Date.now() - Math.max(0, tr.ageMs), heading: tr.heading, speed: tr.speed, name: tr.name || "" };
        var changed = !inst.fix || inst.fix.lat !== fix.lat || inst.fix.lng !== fix.lng || (Date.now() - inst.fix.at > 30000);
        inst.fix = fix;
        if (changed) writeFix(code, { lat: fix.lat, lng: fix.lng, at: fix.at });
      } else if (inst.fix && Date.now() - inst.fix.at > FIX_TTL) {
        inst.fix = null;
      }
      positionRider(inst);
      ensureRoute(inst);
      drawRoute(inst);
      updateOverlays(inst);
    });
  }

  /* ------------------------------ lifecycle ----------------------------- */
  function apply(inst) {
    if (inst.destroyed) return;
    var el = inst.el, wrap = el.parentNode;
    if (!wrap) return;
    if (!inst.map) return;
    /* Only reveal the MapLibre layer once at least one OSM tile really arrived; offline the bundled mosaic stays. */
    if (inst.ready && inst.tileOk) wrap.classList.add("has-gl");
    syncMarkers(inst);
    ensureRoute(inst);
    drawRoute(inst);
    positionRider(inst);
    updateOverlays(inst);
    ensurePolling(inst);
  }

  function destroy(inst) {
    inst.destroyed = true;
    if (inst.pollTimer) { clearInterval(inst.pollTimer); inst.pollTimer = null; }
    try { if (inst.themeObs) inst.themeObs.disconnect(); } catch (e) {}
    inst.themeObs = null;
    try { if (inst.resizeObs) inst.resizeObs.disconnect(); } catch (e) {}
    inst.resizeObs = null;
    inst.markers = null;
    try { if (inst.map) inst.map.remove(); } catch (e) {}
    inst.map = null;
  }

  function create(el, key, d) {
    var inst = {
      key: key, el: el, data: d, map: null, ready: false, tileOk: false, destroyed: false,
      markers: null, geo: null, layersAdded: false, fitKey: "", riderPos: null,
      routeKey: "", routeInFlight: "", routeFailedKey: "", routeFailedAt: 0, route: null, routeLive: false,
      routeOrigin: null, routeAt: 0, routeSeq: 0, styleDark: isDark(), themeObs: null, geoTarget: null,
      fix: readFix(d.track), pollTimer: null, pollBusy: false, resizeObs: null
    };
    try {
      inst.map = new window.maplibregl.Map({
        container: el,
        style: styleFor(inst.styleDark),
        center: [(d.from.lng + d.to.lng) / 2, (d.from.lat + d.to.lat) / 2],
        zoom: 12, minZoom: 9, maxZoom: 18,
        interactive: false, attributionControl: false, fadeDuration: 0
      });
    } catch (err) {
      if (window.console && console.warn) console.warn("Meera map: MapLibre could not start; using the bundled map.", err);
      inst.map = null;
      el.style.display = "none";
      return inst;
    }
    var map = inst.map;
    /* Offline or blocked tiles fire 'error' events; swallow them so the bundled fallback simply stays. */
    map.on("error", function () {});
    var reveal = function () {
      if (inst.tileOk || inst.destroyed || !inst.map) return;
      inst.tileOk = true;
      try { inst.map.resize(); } catch (err) {}
      try { apply(inst); } catch (err) {}
    };
    /* Reveal the live map once OpenFreeMap vector tiles / glyphs really arrive; offline the bundled mosaic stays. */
    map.on("data", function (e) {
      if (!e || inst.tileOk || inst.destroyed || !inst.map) return;
      if (e.sourceId !== "openmaptiles" && e.sourceId !== "ne2_shaded") return;
      if (e.tile || e.isSourceLoaded) reveal();
    });
    map.on("idle", function () { if (inst.ready) reveal(); });
    var styleReady = function () {
      if (inst.destroyed || !inst.map) return;
      inst.ready = true;
      inst.geo = null;
      inst.layersAdded = false;
      try { addLayers(inst); } catch (e) {}
      apply(inst);
      setTimeout(function () { if (!inst.destroyed && inst.map) { try { inst.map.resize(); } catch (e) {} apply(inst); } }, 80);
    };
    map.on("load", styleReady);
    map.on("style.load", styleReady);
    /* Follow the app light/dark toggle: swap to OpenFreeMap's dark style (labels kept), never CSS inversion. */
    try {
      if (window.MutationObserver) {
        inst.themeObs = new MutationObserver(function () {
          if (inst.destroyed || !inst.map) return;
          var dark = isDark();
          if (dark === inst.styleDark) return;
          inst.styleDark = dark;
          inst.tileOk = false;
          try { inst.map.setStyle(styleFor(dark)); } catch (e) {}
        });
        inst.themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      }
    } catch (e) { inst.themeObs = null; }
    if (window.ResizeObserver) {
      try {
        inst.resizeObs = new ResizeObserver(function () {
          if (inst.destroyed || !inst.map || !inst.ready) return;
          try { inst.map.resize(); } catch (e) {}
          fit(inst);
        });
        inst.resizeObs.observe(el);
      } catch (e) { inst.resizeObs = null; }
    }
    return inst;
  }

  function readData(el) {
    var from = parseLL(el.getAttribute("data-from")), to = parseLL(el.getAttribute("data-to"));
    if (!from || !to) return null;
    var t = parseFloat(el.getAttribute("data-t"));
    if (!isFinite(t)) t = 0.5;
    return {
      kind: el.getAttribute("data-kind") || "map",
      track: (el.getAttribute("data-track") || "").toUpperCase(),
      from: from, to: to,
      fromLabel: el.getAttribute("data-from-label") || "",
      toLabel: el.getAttribute("data-to-label") || "",
      active: el.getAttribute("data-active") === "1",
      done: el.getAttribute("data-done") === "1",
      t: t,
      emoji: el.getAttribute("data-emoji") || "🛵",
      tripKm: parseFloat(el.getAttribute("data-tripkm")) || 0
    };
  }

  /* Called by app.js right after every render. view = #view element. */
  function sync(view) {
    if (!view || !supported()) return;
    var nodes = view.querySelectorAll(".map-gl");
    var seen = {};
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var key = el.getAttribute("data-key");
      if (!key) continue;
      seen[key] = true;
      var d = readData(el);
      if (!d) continue;
      var inst = instances[key];
      if (inst && inst.el !== el) { destroy(inst); inst = null; }
      if (!inst) { inst = create(el, key, d); instances[key] = inst; }
      else inst.data = d;
      try { apply(inst); } catch (err) { if (window.console && console.error) console.error("Meera map update failed:", err); }
    }
    for (var k in instances) {
      if (!Object.prototype.hasOwnProperty.call(instances, k)) continue;
      var it = instances[k];
      if (!seen[k] || !it.el.isConnected) { destroy(it); delete instances[k]; }
    }
  }

  return { supported: supported, sync: sync };
})();
