"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { pick } from "@/lib/hooks";
import type { Locale } from "@/lib/types";
import {
  fetchRoute,
  fetchTrack,
  fmtLL,
  haversineKm,
  readCachedRoute,
  type LatLng,
  type RiderFix,
  type RoadRoute,
} from "@/lib/livemap";
import styles from "./LiveMap.module.css";

/* MapLibre's UMD build exposes a plain global; keeping its handle loosely typed here keeps the bundle free of
 * 800-line type imports. Everything we call is guarded, and any construction error falls back to the bundled map. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ML = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MapInst = any;

/* OpenFreeMap free vector styles (labels for roads, areas, mosques, schools and markets are part
 * of the style). Light uses Liberty; dark uses OpenFreeMap's own dark style, which keeps its label
 * layers instead of inverting raster tiles. */
const STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
const STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const MAP_ATTRIB = "© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors";
const POLL_MS = 5000;
const FIX_TTL = 75000;
const ROUTE_RETRY = 30 * 1000;
const LIVE_ROUTE_MIN_MOVE_KM = 0.04;
const LIVE_ROUTE_MAX_AGE = 10 * 1000;

function isDarkTheme(): boolean {
  try {
    return document.documentElement.dataset.theme === "dark";
  } catch {
    return false;
  }
}
function styleForTheme(dark: boolean): string {
  return dark ? STYLE_DARK : STYLE_LIGHT;
}

let mlPromise: Promise<ML | null> | null = null;

function loadMapLibre(): Promise<ML | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const w = window as unknown as { maplibregl?: ML };
  if (w.maplibregl) return Promise.resolve(w.maplibregl);
  if (!mlPromise) {
    mlPromise = new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "/vendor/maplibre-gl.js";
      s.async = true;
      s.onload = () => resolve((window as unknown as { maplibregl?: ML }).maplibregl ?? null);
      s.onerror = () => {
        mlPromise = null;
        resolve(null);
      };
      document.head.appendChild(s);
    });
  }
  return mlPromise;
}

function hasWebgl2(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGL2RenderingContext && c.getContext("webgl2"));
  } catch {
    return false;
  }
}

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n));
}
function clampT(n: number) {
  return Math.max(-0.28, Math.min(1, n));
}

interface Geo {
  pts: [number, number][];
  cum: number[];
  total: number;
}

function prepGeo(pts: [number, number][]): Geo {
  const cum = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += haversineKm({ lat: pts[i - 1][0], lng: pts[i - 1][1] }, { lat: pts[i][0], lng: pts[i][1] });
    cum.push(total);
  }
  return { pts, cum, total };
}

/** Point on the route for progress t (0 pickup → 1 drop). t < 0 places the rider just behind the pickup. */
function pointAlong(geo: Geo, t: number): LatLng {
  const { pts, cum, total } = geo;
  if (t < 0) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    const f = Math.max(-0.28, Math.min(0, t)) * 0.25;
    return { lat: a[0] + (a[0] - b[0]) * f, lng: a[1] + (a[1] - b[1]) * f };
  }
  const target = clamp01(t) * total;
  for (let i = 1; i < pts.length; i++) {
    if (cum[i] >= target || i === pts.length - 1) {
      const seg = cum[i] - cum[i - 1] || 1;
      const u = clamp01((target - cum[i - 1]) / seg);
      return { lat: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, lng: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u };
    }
  }
  return { lat: pts[pts.length - 1][0], lng: pts[pts.length - 1][1] };
}

function addRouteLayers(map: MapInst) {
  if (!map.getSource("mf-route")) {
    map.addSource("mf-route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } } });
  }
  if (!map.getLayer("mf-route-casing")) {
    map.addLayer({
      id: "mf-route-casing", type: "line", source: "mf-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "rgba(8,30,22,0.5)", "line-width": 9, "line-opacity": 0.5 },
    });
  }
  if (!map.getLayer("mf-route-line")) {
    map.addLayer({
      id: "mf-route-line", type: "line", source: "mf-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#D62839", "line-width": 4.5 },
    });
  }
}

function fitMap(inst: MapInst) {
  if (!inst.ready || !inst.map || inst.destroyed || !inst.geo) return;
  const pts = inst.geo.pts as [number, number][];
  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
  for (const [la, ln] of pts) {
    if (!isFinite(la) || !isFinite(ln)) continue;
    if (la < minLat) minLat = la;
    if (la > maxLat) maxLat = la;
    if (ln < minLng) minLng = ln;
    if (ln > maxLng) maxLng = ln;
  }
  if (minLat > maxLat) return;
  try {
    inst.map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
      padding: { top: 58, bottom: 40, left: 44, right: 44 },
      duration: 0,
      maxZoom: 15,
    });
  } catch {
    // ignore fit errors on zero-size containers
  }
}

function makePin(cls: string) {
  const el = document.createElement("div");
  el.className = `gl-pin ${cls}`;
  const dot = document.createElement("span");
  dot.className = "pin-dot";
  el.appendChild(dot);
  return el;
}
function makeTag(cls: string) {
  const el = document.createElement("div");
  el.className = `gl-tag ${cls}`;
  return el;
}
function makeRider(emoji: string) {
  const el = document.createElement("div");
  el.className = "gl-rider";
  const pulse = document.createElement("span");
  pulse.className = "rider-pulse";
  const ic = document.createElement("span");
  ic.className = "rider-ic";
  ic.textContent = emoji;
  el.appendChild(pulse);
  el.appendChild(ic);
  return el;
}
function setText(el: Element | null | undefined, txt: string) {
  if (el && el.textContent !== txt) el.textContent = txt;
}

export interface LiveMapProps {
  locale: Locale;
  from: LatLng;
  to: LatLng;
  fromLabel?: string;
  toLabel?: string;
  /** Overrides the default "Pickup"/"Drop" tag prefix (e.g. "Store"/"Delivery" for orders). */
  fromTag?: string;
  toTag?: string;
  /** Per-booking tracking code; while active the map polls the Worker every 4s for the rider's GPS fix. */
  trackCode?: string;
  active?: boolean;
  done?: boolean;
  status?: string;
  eta?: string;
  emoji?: string;
  tripKm?: number;
  /** Simulated progress 0..1 when no fresh rider GPS is available; null/undefined hides the rider (not assigned yet). */
  t?: number | null;
  /** Previews (booking forms) hide the LIVE/ETA info bar. */
  hideInfo?: boolean;
}

export function LiveMap(props: LiveMapProps) {
  const { locale, from, to, fromLabel, toLabel, fromTag, toTag, trackCode, active = false, done = false, status, eta, emoji = "🛵", tripKm, hideInfo = false } = props;
  const t = props.t ?? null;
  const tr = (en: string, bn: string) => pick(locale, en, bn);

  const mapElRef = useRef<HTMLDivElement | null>(null);
  const instRef = useRef<MapInst>({
    ML: null, map: null, ready: false, tileOk: false, destroyed: false, markers: null, geo: null, geoTag: "", fitKey: "",
    routeKey: "", routeInFlight: "", failedKey: "", failedAt: 0, route: null, resizeObs: null, retryTimer: 0,
    styleDark: isDarkTheme(), themeObs: null, routeOrigin: null, routeAt: 0,
  });
  const fixRef = useRef<RiderFix | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const applyRef = useRef<() => void>(() => {});

  const [supported, setSupported] = useState<boolean | null>(null);
  const [glReady, setGlReady] = useState(false);
  const [glTimedOut, setGlTimedOut] = useState(false);
  const [fix, setFix] = useState<RiderFix | null>(null);
  const [road, setRoad] = useState<RoadRoute | null>(null);
  const [roadLive, setRoadLive] = useState(false);

  /* create the MapLibre instance once (script + CSS are served from /vendor) */
  useEffect(() => {
    let alive = true;
    let loadTimer = 0;
    const inst = instRef.current;
    if (!hasWebgl2()) {
      setSupported(false);
      return;
    }
    setSupported(true);
    inst.destroyed = false;
    loadMapLibre().then((ML) => {
      if (!alive) return;
      const el = mapElRef.current;
      if (!ML || !el) {
        setSupported(false);
        return;
      }
      inst.ML = ML;
      const p = propsRef.current;
      let map: MapInst;
      const startDark = isDarkTheme();
      inst.styleDark = startDark;
      try {
        map = new ML.Map({
          container: el,
          style: styleForTheme(startDark),
          center: [(p.from.lng + p.to.lng) / 2, (p.from.lat + p.to.lat) / 2],
          zoom: 12,
          minZoom: 9,
          maxZoom: 18,
          interactive: false,
          attributionControl: false,
          fadeDuration: 0,
        });
      } catch {
        setSupported(false);
        return;
      }
      inst.map = map;
      /* Network errors are expected offline — swallow them and keep the bundled fallback. */
      map.on("error", () => {});
      const markReady = () => {
        if (inst.tileOk || inst.destroyed || inst.map !== map) return;
        inst.tileOk = true;
        try {
          map.resize();
        } catch {
          // ignore
        }
        setGlTimedOut(false);
        setGlReady(true);
        applyRef.current();
      };
      /* Reveal the live layer once OpenFreeMap vector tiles/glyphs for the openmaptiles source arrive. */
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      map.on("data", (e: any) => {
        if (!e || inst.tileOk || inst.destroyed || inst.map !== map) return;
        if (e.sourceId !== "openmaptiles" && e.sourceId !== "ne2_shaded") return;
        if (e.tile || e.isSourceLoaded) markReady();
      });
      map.on("idle", () => {
        if (inst.ready) markReady();
      });
      /* If no tile arrives shortly (offline / blocked), stop showing the loading pill and leave the fallback as-is. */
      loadTimer = window.setTimeout(() => {
        if (alive && !inst.tileOk) setGlTimedOut(true);
      }, 8000);
      const onStyleReady = () => {
        if (inst.destroyed || inst.map !== map) return;
        inst.ready = true;
        inst.geoTag = "";
        try {
          addRouteLayers(map);
        } catch {
          // ignore style races
        }
        applyRef.current();
        window.setTimeout(() => {
          if (!inst.destroyed && inst.map === map) {
            try {
              map.resize();
            } catch {
              // ignore
            }
            applyRef.current();
          }
        }, 80);
      };
      map.on("load", onStyleReady);
      map.on("style.load", onStyleReady);
      /* Follow the website light/dark toggle: swap to the OpenFreeMap dark style (labels kept), never a CSS filter. */
      if (typeof MutationObserver !== "undefined") {
        try {
          const obs = new MutationObserver(() => {
            if (inst.destroyed || !inst.map) return;
            const dark = isDarkTheme();
            if (dark === inst.styleDark) return;
            inst.styleDark = dark;
            try {
              inst.map.setStyle(styleForTheme(dark));
            } catch {
              // ignore style races
            }
          });
          obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
          inst.themeObs = obs;
        } catch {
          inst.themeObs = null;
        }
      }
      if (typeof ResizeObserver !== "undefined") {
        try {
          const ro = new ResizeObserver(() => {
            if (inst.destroyed || !inst.map || !inst.ready) return;
            try {
              inst.map.resize();
            } catch {
              // ignore
            }
            fitMap(inst);
          });
          ro.observe(el);
          inst.resizeObs = ro;
        } catch {
          inst.resizeObs = null;
        }
      }
    });
    return () => {
      alive = false;
      window.clearTimeout(loadTimer);
      window.clearTimeout(inst.retryTimer);
      inst.destroyed = true;
      inst.tileOk = false;
      try {
        inst.themeObs?.disconnect();
      } catch {
        // ignore
      }
      inst.themeObs = null;
      try {
        inst.resizeObs?.disconnect();
      } catch {
        // ignore
      }
      inst.resizeObs = null;
      try {
        inst.map?.remove();
      } catch {
        // ignore
      }
      inst.map = null;
      inst.ready = false;
      inst.markers = null;
      inst.geo = null;
      inst.geoTag = "";
      inst.fitKey = "";
      setGlReady(false);
    };
  }, []);

  /* poll the rider's latest GPS fix while the trip is active */
  useEffect(() => {
    fixRef.current = null;
    setFix(null);
    if (!active || done || !trackCode) return;
    let cancelled = false;
    const code = trackCode.toUpperCase();
    const poll = async () => {
      if (document.hidden) return;
      const f = await fetchTrack(code);
      if (cancelled) return;
      if (f) {
        fixRef.current = f;
        setFix(f);
        applyRef.current();
      } else if (fixRef.current && Date.now() - fixRef.current.at > FIX_TTL) {
        fixRef.current = null;
        setFix(null);
        applyRef.current();
      }
    };
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [active, done, trackCode]);

  /* imperative map sync — runs after every render with the latest props/route/fix */
  const apply = () => {
    const inst = instRef.current;
    const map: MapInst = inst.map;
    const ML: ML = inst.ML;
    const d = propsRef.current;
    if (!map || !inst.ready || !ML) return;
    const loc = d.locale;

    /* pins + tags */
    const fromLL: [number, number] = [d.from.lng, d.from.lat];
    const toLL: [number, number] = [d.to.lng, d.to.lat];
    if (!inst.markers) {
      const m: MapInst = {};
      m.from = new ML.Marker({ element: makePin("from"), anchor: "center" }).setLngLat(fromLL).addTo(map);
      m.to = new ML.Marker({ element: makePin("to"), anchor: "center" }).setLngLat(toLL).addTo(map);
      m.fromTag = new ML.Marker({ element: makeTag("from"), anchor: "bottom", offset: [0, -18] }).setLngLat(fromLL).addTo(map);
      m.toTag = new ML.Marker({ element: makeTag("to"), anchor: "top", offset: [0, 18] }).setLngLat(toLL).addTo(map);
      m.rider = new ML.Marker({ element: makeRider(d.emoji || "🛵"), anchor: "center" }).setLngLat(fromLL).addTo(map);
      inst.markers = m;
    } else {
      inst.markers.from.setLngLat(fromLL);
      inst.markers.to.setLngLat(toLL);
      inst.markers.fromTag.setLngLat(fromLL);
      inst.markers.toTag.setLngLat(toLL);
    }
    const m = inst.markers;
    setText(m.fromTag.getElement(), `${d.fromTag || pick(loc, "Pickup", "পিকআপ")}${d.fromLabel ? ` · ${d.fromLabel}` : ""}`);
    setText(m.toTag.getElement(), `${d.toTag || pick(loc, "Drop", "গন্তব্য")}${d.toLabel ? ` · ${d.toLabel}` : ""}`);
    const ic = m.rider.getElement().querySelector(".rider-ic");
    setText(ic, d.emoji || "🛵");

    /* Road route (Worker /v1/route -> OSRM): normally pickup -> drop. While a live rider GPS fix is
     * fresh, recalculate from the rider to the current target (pickup/store before pickup, then drop)
     * as the rider moves, so the drawn line and the distance/eta follow the rider's real position. */
    const liveFix = d.active && !d.done && fixRef.current && Date.now() - fixRef.current.at <= FIX_TTL ? fixRef.current : null;
    const headingPickup = d.t !== null && d.t !== undefined && d.t <= 0.15;
    const liveFrom: LatLng | null = liveFix ? { lat: liveFix.lat, lng: liveFix.lng } : null;
    let routeFrom: LatLng = d.from;
    let routeTo: LatLng = d.to;
    if (liveFrom) {
      if (headingPickup) {
        routeFrom = liveFrom;
        routeTo = d.from;
      } else {
        routeFrom = liveFrom;
        routeTo = d.to;
      }
    }
    const baseKey = `${fmtLL(d.from)}>${fmtLL(d.to)}`;
    let routeKey = liveFrom ? `live:${fmtLL(routeFrom)}>${fmtLL(routeTo)}` : baseKey;
    const keepLive = !!liveFrom && !!inst.routeOrigin && typeof inst.routeKey === "string" && inst.routeKey.startsWith("live:");
    const movedFromLiveOrigin = !inst.routeOrigin || !liveFrom ||
      haversineKm(inst.routeOrigin, liveFrom) >= LIVE_ROUTE_MIN_MOVE_KM;
    const staleLiveRoute = liveFrom && Date.now() - (inst.routeAt || 0) >= LIVE_ROUTE_MAX_AGE;
    if (liveFrom && keepLive && !movedFromLiveOrigin && !staleLiveRoute) routeKey = inst.routeKey;
    if (inst.routeKey !== routeKey || (liveFrom && (movedFromLiveOrigin || staleLiveRoute))) {
      const cached = liveFrom ? null : readCachedRoute(d.from, d.to);
      if (cached) {
        inst.route = cached;
        inst.routeKey = routeKey;
        inst.routeOrigin = null;
        inst.routeAt = Date.now();
        setRoad(cached);
        setRoadLive(false);
      } else if (inst.routeInFlight !== routeKey && !(inst.failedKey === routeKey && Date.now() - inst.failedAt < ROUTE_RETRY)) {
        inst.routeInFlight = routeKey;
        const startedAt = Date.now();
        fetchRoute(routeFrom, routeTo).then((r) => {
          if (inst.routeInFlight === routeKey) inst.routeInFlight = "";
          if (inst.destroyed) return;
          const cur = propsRef.current;
          const curFix = fixRef.current && Date.now() - fixRef.current.at <= FIX_TTL ? fixRef.current : null;
          if (liveFrom) {
            if (!curFix || !cur.active || cur.done) return;
          } else if (`${fmtLL(cur.from)}>${fmtLL(cur.to)}` !== baseKey) {
            return;
          }
          if (!r) {
            inst.failedKey = routeKey;
            inst.failedAt = Date.now();
            /* try the Worker again after the cooldown even if no other re-render happens */
            window.clearTimeout(inst.retryTimer);
            inst.retryTimer = window.setTimeout(() => applyRef.current(), ROUTE_RETRY + 50);
            return;
          }
          inst.route = r;
          inst.routeKey = routeKey;
          inst.routeOrigin = liveFrom ? { lat: routeFrom.lat, lng: routeFrom.lng } : null;
          inst.routeAt = startedAt;
          if (liveFrom) inst.routeAt = Date.now();
          setRoad(r);
          setRoadLive(!!liveFrom);
        });
      }
    }
    const roadNow: RoadRoute | null = inst.route && inst.routeKey === routeKey ? inst.route : null;
    const geoTag = `${routeKey}:${roadNow ? "road" : "approx"}`;
    if (inst.geoTag !== geoTag) {
      const pts: [number, number][] = roadNow ? roadNow.geometry : [[routeFrom.lat, routeFrom.lng], [routeTo.lat, routeTo.lng]];
      inst.geo = prepGeo(pts);
      inst.geoTag = geoTag;
      try {
        addRouteLayers(map);
        const src = map.getSource("mf-route");
        if (src) src.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.map(([la, ln]) => [ln, la]) } });
      } catch {
        // ignore style races
      }
    }
    try {
      map.setPaintProperty("mf-route-line", "line-color", d.done ? "#0E5A44" : "#D62839");
    } catch {
      // ignore style races
    }
    /* Fit once per trip / live stage; live rider route refreshes keep the camera still
     * so the map does not jump every time the rider moves. */
    const fitKey = `${baseKey}:${liveFrom ? (headingPickup ? "toPickup" : "toDrop") : "static"}:${liveFrom ? "" : geoTag}`;
    if (inst.fitKey !== fitKey) {
      inst.fitKey = fitKey;
      fitMap(inst);
    }

    /* rider marker: fresh GPS fix wins, otherwise simulated progress along the route */
    const rel = m.rider.getElement() as HTMLElement;
    if (d.t === null || d.t === undefined) {
      rel.style.display = "none";
    } else {
      rel.style.display = "";
      rel.classList.toggle("arrived", !!d.done);
      const f = fixRef.current;
      const pos: LatLng = !d.done && f && Date.now() - f.at <= FIX_TTL
        ? { lat: f.lat, lng: f.lng }
        : pointAlong(inst.geo as Geo, d.done ? 1 : clampT(d.t));
      m.rider.setLngLat([pos.lng, pos.lat]);
    }
  };
  applyRef.current = apply;
  useEffect(() => {
    applyRef.current();
  });

  /* ------- overlay text (rendered by React so it never goes stale) ------- */
  const geoReady = supported === true && glReady;
  const showRiderRow = t !== null && t <= -0.5 ? false : t !== null;
  const usingGps = !!fix && !done && active && showRiderRow && Date.now() - fix.at <= FIX_TTL;
  const totalKm = tripKm ?? haversineKm(from, to);
  const liveRoad = usingGps && road && roadLive ? road : null;
  const kmLeft = liveRoad && liveRoad.distanceM > 0
    ? liveRoad.distanceM / 1000
    : usingGps && fix ? haversineKm({ lat: fix.lat, lng: fix.lng }, to) : totalKm * (1 - clamp01(t ?? 0));
  const towardsDrop = usingGps || (t ?? 0) > 0.02 || done;
  const kmText = kmLeft < 10 ? kmLeft.toFixed(1) : String(Math.round(kmLeft));
  const roadSecsLeft = liveRoad && liveRoad.durationS > 0
    ? liveRoad.durationS
    : road && road.durationS > 0 ? road.durationS * (1 - clamp01(t ?? 0)) : 0;
  const roadMins = roadSecsLeft > 0 ? Math.max(1, Math.round(roadSecsLeft / 60)) : 0;
  const roadTotalMins = road && road.durationS > 0 ? Math.max(1, Math.round(road.durationS / 60)) : 0;
  const roadTotalKm = road && road.distanceM > 0 ? (road.distanceM / 1000).toFixed(1) : "";
  const etaText = !done && active && roadMins > 0
    ? (locale === "bn" ? `${roadMins} মিনিট বাকি` : `${roadMins} min left`)
    : eta;
  const statusText = done ? tr("Arrived at destination", "গন্তব্যে পৌঁছে গেছে") : (status || (active ? "" : tr("Route overview", "রুটের ওভারভিউ")));
  const routeSummary = !active && !done && road && roadTotalMins > 0
    ? `${roadTotalKm} ${locale === "bn" ? "কিমি" : "km"} · ${roadTotalMins} ${locale === "bn" ? "মিনিট" : "min"}`
    : "";

  return (
    <div
      className={`live-map${active ? " is-live" : ""}${done ? " is-done" : ""}${geoReady ? " gl-on" : ""} ${styles.liveMapRoot}`}
      role="img"
      aria-label={`${tr("Live map", "লাইভ ম্যাপ")} — ${fromLabel || ""} → ${toLabel || ""}`}
    >
      <div ref={mapElRef} className="live-map-canvas" aria-hidden="true" />
      {!glReady ? <img className="live-map-fallback" src="/img/map/dhaka.jpg" alt="" draggable={false} /> : null}
      {supported === true && !glReady && !glTimedOut ? (
        <div className="live-map-loading" aria-hidden="true"><span className="live-map-spin" /> {tr("Loading live map…", "লাইভ ম্যাপ লোড হচ্ছে…")}</div>
      ) : null}
      {!hideInfo ? (
        <div className={`live-map-info${active ? "" : " static"}`}>
          <div className="live-map-info-row">
            {active ? <span className="live-map-badge"><i aria-hidden />{tr("LIVE", "লাইভ")}</span> : null}
            <span className="live-map-status">{statusText}</span>
            {etaText ? <span className="live-map-eta">{etaText}</span> : null}
            {routeSummary ? <span className="live-map-eta">{routeSummary}</span> : null}
          </div>
          {showRiderRow && active && !done ? (
            <div className="live-map-dist">
              {towardsDrop ? tr("To destination: ", "গন্তব্য থেকে ") : tr("Rider ", "রাইডার ")}
              <b>{kmText} {towardsDrop ? tr("km left", "কিমি বাকি") : tr("km away", "কিমি দূরে")}</b>
              {roadMins > 0 ? <> · {roadMins} {tr("min", "মিনিট")}</> : null}
              {usingGps ? <span className="live-map-gps">GPS</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <span className="live-map-credit">{MAP_ATTRIB}</span>
    </div>
  );
}

/** Copyable tracking code row shown under the map (outside the map card body, full-size touch target on mobile). */
export function TrackCodeRow({ code, active = true, locale }: { code: string; active?: boolean; locale: Locale }) {
  const [copied, setCopied] = useState(false);
  const tr = (en: string, bn: string) => pick(locale, en, bn);
  if (!code) return null;
  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(code);
      else {
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
    } catch {
      // clipboard unavailable — the code is still visible to type
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  return (
    <div className="track-code-row">
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="track-code-title">{tr("Live tracking code", "লাইভ ট্র্যাক কোড")}</div>
        <div className="track-code-hint">
          {active
            ? tr("Your rider enters this code on the meerafoodi.xyz/rider portal to share live GPS for this trip.", "রাইডার meerafoodi.xyz/rider পোর্টালে এই কোডটি দিয়ে এই ট্রিপের লাইভ GPS শেয়ার করবেন।")
            : tr("Trip finished — this code is no longer active.", "ট্রিপ শেষ — এই কোডটি আর সক্রিয় নয়।")}
        </div>
        <div className="track-code-value">{code}</div>
      </div>
      <button type="button" className="btn btn-outline track-code-copy" onClick={copy} aria-label={tr("Copy tracking code", "ট্র্যাক কোড কপি করুন")}>
        {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? tr("Copied", "কপি হয়েছে") : tr("Copy", "কপি")}
      </button>
    </div>
  );
}
