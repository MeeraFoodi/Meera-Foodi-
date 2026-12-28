import { dhakaPlaces } from "./pricing";

/** Road profile used for every trip (bikes use the car road profile too, same as the mobile app). */
export const MAP_PROFILE = "driving-car";

/** Worker base URL. Override locally with localStorage["meera-foodi-api-base"] or NEXT_PUBLIC_API_BASE at build. */
export function apiBase(): string {
  try {
    const b = window.localStorage.getItem("meera-foodi-api-base");
    if (b) return b.replace(/\/$/, "");
  } catch {
    // ignore storage errors
  }
  return (process.env.NEXT_PUBLIC_API_BASE || "https://api.meerafoodi.xyz").replace(/\/$/, "");
}

/** Per-booking tracking code shared between the customer's map and the rider's GPS panel (matches the Worker rules). */
export function makeTrackCode(id: string): string {
  const cs = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suf = "";
  for (let i = 0; i < 4; i++) suf += cs[Math.floor(Math.random() * cs.length)];
  return `${id.toUpperCase()}-${suf}`;
}

export function trackCodeOf(rec: { id?: string; trackCode?: string } | null | undefined): string {
  if (!rec) return "";
  return String(rec.trackCode || rec.id || "").toUpperCase();
}

export function normalizeTrackCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidTrackCode(code: string): boolean {
  return /^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code);
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** Areas that appear in store/address strings but are not in the ride/parcel place list. */
const EXTRA_AREAS: Array<{ names: string[]; lat: number; lng: number }> = [
  { names: ["kalabagan", "কলাবাগান"], lat: 23.7419, lng: 90.3803 },
  { names: ["jigatola", "জিগাতলা"], lat: 23.7385, lng: 90.3711 },
];

/** Best-effort coordinates for a free-text area/address string (English or Bengali place names). */
export function coordsForArea(text: string | undefined | null): LatLng | null {
  const s = String(text || "").toLowerCase();
  if (!s.trim()) return null;
  for (const p of dhakaPlaces) {
    if (s.includes(p.en.toLowerCase()) || s.includes(p.bn.toLowerCase())) return { lat: p.lat, lng: p.lng };
  }
  for (const a of EXTRA_AREAS) {
    if (a.names.some((n) => s.includes(n))) return { lat: a.lat, lng: a.lng };
  }
  return null;
}

/** Coordinates for a place id ("dhanmondi") or a localized label ("ধানমন্ডি"). */
export function coordsForPlace(idOrLabel: string | undefined | null): LatLng | null {
  if (!idOrLabel) return null;
  const p = dhakaPlaces.find((x) => x.id === idOrLabel);
  return p ? { lat: p.lat, lng: p.lng } : coordsForArea(idOrLabel);
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function fmtLL(p: LatLng): string {
  return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
}

export interface RoadRoute {
  at: number;
  geometry: [number, number][];
  distanceM: number;
  durationS: number;
  provider: string;
}

const ROUTE_CACHE = "meerafoodi.route.v2:";
const ROUTE_TTL = 6 * 60 * 60 * 1000;

function routeKey(a: LatLng, b: LatLng): string {
  return `${ROUTE_CACHE}${MAP_PROFILE}:${fmtLL(a)}:${fmtLL(b)}`;
}

export function readCachedRoute(a: LatLng, b: LatLng): RoadRoute | null {
  try {
    const raw = window.localStorage.getItem(routeKey(a, b));
    if (!raw) return null;
    const o = JSON.parse(raw) as RoadRoute;
    if (o && o.at && Date.now() - o.at < ROUTE_TTL && Array.isArray(o.geometry) && o.geometry.length > 1) return o;
  } catch {
    // ignore storage errors
  }
  return null;
}

/** Road route from the Worker: OpenRouteService when configured, public OSRM otherwise. Null when unavailable. */
export async function fetchRoute(a: LatLng, b: LatLng): Promise<RoadRoute | null> {
  try {
    const url = `${apiBase()}/v1/route?from=${fmtLL(a)}&to=${fmtLL(b)}&profile=${encodeURIComponent(MAP_PROFILE)}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const r = await res.json();
    if (!r || r.ok !== true || !Array.isArray(r.geometry) || r.geometry.length < 2) return null;
    const out: RoadRoute = {
      at: Date.now(),
      geometry: r.geometry as [number, number][],
      distanceM: Number(r.distanceM) || 0,
      durationS: Number(r.durationS) || 0,
      provider: String(r.provider || ""),
    };
    try {
      window.localStorage.setItem(routeKey(a, b), JSON.stringify(out));
    } catch {
      // ignore storage errors
    }
    return out;
  } catch {
    return null;
  }
}

export interface RiderFix {
  lat: number;
  lng: number;
  at: number;
  ageMs: number;
  name?: string;
  status?: string;
  kind?: string;
  heading?: number;
  speed?: number;
}

const FIX_TTL = 75 * 1000;

/** Latest fresh GPS fix the rider pushed through the rider portal. Null when missing, stale or unreachable. */
export async function fetchTrack(code: string): Promise<RiderFix | null> {
  try {
    const url = `${apiBase()}/v1/track/get?code=${encodeURIComponent(code)}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const r = await res.json();
    const tr = r && r.ok ? r.track : null;
    if (!tr || typeof tr.lat !== "number" || typeof tr.lng !== "number" || tr.stale) return null;
    const ageMs = Number(tr.ageMs);
    if (!isFinite(ageMs) || ageMs > FIX_TTL) return null;
    return {
      lat: tr.lat,
      lng: tr.lng,
      at: Date.now() - Math.max(0, ageMs),
      ageMs,
      name: typeof tr.name === "string" ? tr.name : undefined,
      status: typeof tr.status === "string" ? tr.status : undefined,
      kind: typeof tr.kind === "string" ? tr.kind : undefined,
      heading: typeof tr.heading === "number" ? tr.heading : undefined,
      speed: typeof tr.speed === "number" ? tr.speed : undefined,
    };
  } catch {
    return null;
  }
}

export interface TrackPushInput {
  code: string;
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  accuracy?: number;
  name?: string;
  kind?: string;
  status?: string;
}

export interface TrackPushResult {
  ok: boolean;
  saved?: boolean;
  throttled?: boolean;
  at?: number;
  error?: string;
}

/** Rider GPS update → Worker KV (throttled to one write per 4s by the Worker). */
export async function pushTrack(payload: TrackPushInput): Promise<TrackPushResult> {
  try {
    const res = await fetch(`${apiBase()}/v1/track/push`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== "object") return { ok: false, error: "server_error" };
    if (!res.ok || data.ok === false) return { ok: false, error: typeof data.error === "string" ? data.error : "server_error" };
    return {
      ok: true,
      saved: data.saved !== false,
      throttled: !!data.throttled,
      at: typeof data.at === "number" ? data.at : undefined,
    };
  } catch {
    return { ok: false, error: "network" };
  }
}
