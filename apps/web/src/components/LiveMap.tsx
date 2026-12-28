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

/* MapLibre's UMD build exposes a plain global; keeping its handle loosely typed here keeps the bundle free of
 * 800-line type imports. Everything we call is guarded, and any construction error falls back to the bundled map. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ML = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MapInst = any;

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIB = "© OpenStreetMap contributors";
const POLL_MS = 4000;
const FIX_TTL = 75000;
const ROUTE_RETRY = 30 * 1000;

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
      try {
        map = new ML.Map({
          container: el,
          style: {
            version: 8,
            name: "Meera Foodi — OpenStreetMap",
            sources: { osm: { type: "raster", tiles: [TILE_URL], tileSize: 256, maxzoom: 19, attribution: TILE_ATTRIB } },
            layers: [{ id: "osm", type: "raster", source: "osm" }],
          },
          center: [(p.from.lng + p.to.lng) / 2, (p.from.lat + p.to.lat) / 2],
          zoom: 12,
          minZoom: 9,
          maxZoom: 17,
          interactive: false,
          attributionControl: false,
          fadeDuration: 0,
          refreshExpiredTiles: false,
        });
      } catch {
        setSupported(false);
        return;
      }
      inst.map = map;
      /* Tile/network errors are expected offline — swallow them and keep the bundled fallback. */
      map.on("error", () => {});
      /* Reveal the live layer only once one OSM tile actually loaded; offline the bundled mosaic stays visible. */
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      map.on("data", (e: any) => {
        if (!e || e.sourceId !== "osm" || !e.tile || inst.tileOk || inst.destroyed || inst.map !== map) return;
        inst.tileOk = true;
        try {
          map.resize();
        } catch {
          // ignore
        }
        setGlTimedOut(false);
        setGlReady(true);
        applyRef.current();
      });
      /* If no tile arrives shortly (offline / blocked), stop showing the loading pill and leave the fallback as-is. */
      loadTimer = window.setTimeout(() => {
        if (alive && !inst.tileOk) setGlTimedOut(true);
      }, 6000);
      map.on("load", () => {
        if (inst.destroyed || inst.map !== map) return;
        inst.ready = true;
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
      });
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

    /* road route (Worker /v1/route; straight line until it arrives) */
    const key = `${fmtLL(d.from)}>${fmtLL(d.to)}`;
    if (inst.routeKey !== key) {
      const cached = readCachedRoute(d.from, d.to);
      if (cached) {
        inst.route = cached;
        inst.routeKey = key;
        setRoad(cached);
      } else if (inst.routeInFlight !== key && !(inst.failedKey === key && Date.now() - inst.failedAt < ROUTE_RETRY)) {
        inst.routeInFlight = key;
        fetchRoute(d.from, d.to).then((r) => {
          if (inst.routeInFlight === key) inst.routeInFlight = "";
          if (inst.destroyed) return;
          const cur = propsRef.current;
          if (`${fmtLL(cur.from)}>${fmtLL(cur.to)}` !== key) return;
          if (!r) {
            inst.failedKey = key;
            inst.failedAt = Date.now();
            /* try the Worker again after the cooldown even if no other re-render happens */
            window.clearTimeout(inst.retryTimer);
            inst.retryTimer = window.setTimeout(() => applyRef.current(), ROUTE_RETRY + 50);
            return;
          }
          inst.route = r;
          inst.routeKey = key;
          setRoad(r);
        });
      }
    }
    const roadNow: RoadRoute | null = inst.route && inst.routeKey === key ? inst.route : null;
    const geoTag = `${key}:${roadNow ? "road" : "approx"}`;
    if (inst.geoTag !== geoTag) {
      const pts: [number, number][] = roadNow ? roadNow.geometry : [[d.from.lat, d.from.lng], [d.to.lat, d.to.lng]];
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
    if (inst.fitKey !== geoTag) {
      inst.fitKey = geoTag;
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
  const kmLeft = usingGps && fix ? haversineKm({ lat: fix.lat, lng: fix.lng }, to) : totalKm * (1 - clamp01(t ?? 0));
  const towardsDrop = usingGps || (t ?? 0) > 0.02 || done;
  const kmText = kmLeft < 10 ? kmLeft.toFixed(1) : String(Math.round(kmLeft));
  const roadMins = road && road.durationS > 0 ? Math.max(1, Math.round((road.durationS * (1 - clamp01(t ?? 0))) / 60)) : 0;
  const etaText = !done && active && t !== null && roadMins > 0
    ? (locale === "bn" ? `${roadMins} মিনিট বাকি` : `${roadMins} min left`)
    : eta;
  const statusText = done ? tr("Arrived at destination", "গন্তব্যে পৌঁছে গেছে") : (status || (active ? "" : tr("Route overview", "রুটের ওভারভিউ")));

  return (
    <div
      className={`live-map${active ? " is-live" : ""}${done ? " is-done" : ""}${geoReady ? " gl-on" : ""}`}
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
          </div>
          {showRiderRow && active && !done ? (
            <div className="live-map-dist">
              {towardsDrop ? tr("To destination: ", "গন্তব্য থেকে ") : tr("Rider ", "রাইডার ")}
              <b>{kmText} {towardsDrop ? tr("km left", "কিমি বাকি") : tr("km away", "কিমি দূরে")}</b>
              {usingGps ? <span className="live-map-gps">GPS</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <span className="live-map-credit">© OpenStreetMap contributors</span>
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
