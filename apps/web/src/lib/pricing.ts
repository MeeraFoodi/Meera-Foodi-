import type { VehicleType } from "./types";
import { VEHICLE_INFO } from "./format";

export interface Place {
  id: string;
  bn: string;
  en: string;
  lat: number;
  lng: number;
}

export const dhakaPlaces: Place[] = [
  { id: "dhanmondi", bn: "ধানমন্ডি", en: "Dhanmondi", lat: 23.7461, lng: 90.3742 },
  { id: "mohammadpur", bn: "মোহাম্মদপুর", en: "Mohammadpur", lat: 23.7583, lng: 90.3586 },
  { id: "new-market", bn: "নিউ মার্কেট", en: "New Market", lat: 23.7337, lng: 90.3854 },
  { id: "shahbagh", bn: "শাহবাগ", en: "Shahbagh", lat: 23.7389, lng: 90.3953 },
  { id: "motijheel", bn: "মতিঝিল", en: "Motijheel", lat: 23.733, lng: 90.4172 },
  { id: "gulshan", bn: "গুলশান", en: "Gulshan", lat: 23.7925, lng: 90.4078 },
  { id: "banani", bn: "বনানী", en: "Banani", lat: 23.7936, lng: 90.4043 },
  { id: "badda", bn: "বাড্ডা", en: "Badda", lat: 23.7806, lng: 90.4264 },
  { id: "mirpur", bn: "মিরপুর", en: "Mirpur", lat: 23.8223, lng: 90.3654 },
  { id: "uttara", bn: "উত্তরা", en: "Uttara", lat: 23.8759, lng: 90.3795 },
  { id: "jatrabari", bn: "যাত্রাবাড়ী", en: "Jatrabari", lat: 23.7104, lng: 90.4348 },
  { id: "bashundhara", bn: "বসুন্ধরা", en: "Bashundhara", lat: 23.822, lng: 90.426 },
];

export function placeLabel(place: Place, locale: "bn" | "en") {
  return locale === "bn" ? place.bn : place.en;
}

export function haversineKm(a: Place, b: Place) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Road factor ~1.35 for Dhaka; rounded to 0.1 km. */
export function roadDistanceKm(a: Place, b: Place) {
  if (a.id === b.id) return 1;
  return Math.max(1, Math.round(haversineKm(a, b) * 1.35 * 10) / 10);
}

export function estimateEtaMin(km: number) {
  return Math.max(6, Math.round((km / 18) * 60 + 5));
}

export function estimateRideFare(vehicle: VehicleType, km: number) {
  const info = VEHICLE_INFO[vehicle];
  return Math.max(info.base, Math.round((info.base + km * info.perKm) / 5) * 5);
}

/** Server parcel bases (must match services/cloudflare-worker/src/bookings.mjs). */
export const PARCEL_BASE_FEES: Record<string, number> = { document: 70, food: 90, gift: 100, other: 85 };
export function estimateParcelFee(km: number, parcelType = "document") {
  const base = PARCEL_BASE_FEES[parcelType] ?? PARCEL_BASE_FEES.other;
  return Math.round((base + km * 14) / 5) * 5;
}
