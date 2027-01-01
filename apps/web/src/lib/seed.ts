import type { AppState } from "./types";

/** Fresh local state. No demo content — live data is fetched from the Worker. */
export function createInitialState(): AppState {
  return {
    profile: { name: "", phone: "", email: "" },
    cart: [],
    coupon: "",
    stores: [],
    products: [],
    orders: [],
    rides: [],
    parcels: [],
    addresses: [],
    notifications: [],
    settings: {
      enabledServices: { food: true, grocery: true, shop: true, pharmacy: false, ride: true, parcel: true, custom: true },
      commissionPct: 15,
      deliveryBaseFee: 40,
      perKmFee: 15,
      riderPerKmFee: 12,
      maintenanceMode: false,
      appVersion: "2.12.2",
      forceUpdate: false,
    },
    locale: "bn",
    theme: "light",
  };
}

export const serviceCatalog = [
  { key: "food", emoji: "🍽️", bn: "খাবার", en: "Food", descBn: "রেস্টুরেন্ট থেকে গরম খাবার", descEn: "Hot meals from restaurants", color: "#C8440B", soft: "#FFE7D6" },
  { key: "grocery", emoji: "🛒", bn: "গ্রোসারি", en: "Grocery", descBn: "বাজার ও নিত্যপ্রয়োজনীয়", descEn: "Bazaar & daily essentials", color: "#15803D", soft: "#D7EAD0" },
  { key: "shop", emoji: "🛍️", bn: "কেনাকাটা", en: "Shop", descBn: "গ্যাজেট থেকে ফ্যাশন", descEn: "Gadgets to fashion", color: "#6D28D9", soft: "#E7DDFB" },
  { key: "ride", emoji: "🏍️", bn: "রাইড", en: "Ride", descBn: "বাইক, সিএনজি, কার", descEn: "Bike, CNG, car", color: "#1D4ED8", soft: "#CFE2F1" },
  { key: "parcel", emoji: "📦", bn: "পার্সেল", en: "Parcel", descBn: "দ্রুত ডেলিভারি", descEn: "Fast local delivery", color: "#B45309", soft: "#FBE7C6" },
  { key: "custom", emoji: "🛍️", bn: "কাস্টম অর্ডার", en: "Custom Order", descBn: "যেকোনো দোকান থেকে যা লাগবে, রাইডার কিনে আনবে", descEn: "Anything from any shop, bought by a rider", color: "#6D28D9", soft: "#E7DDFB" },
  { key: "pharmacy", emoji: "💊", bn: "ফার্মেসি", en: "Pharmacy", descBn: "ঔষধ ও স্বাস্থ্যসেবা", descEn: "Medicine & health", color: "#0369A1", soft: "#E0F2FE" },
] as const;

/** Only coupons that the Worker actually accepts are advertised here. */
export const offerBanners = [
  {
    id: "offer-1",
    titleBn: "কুপন দিয়ে সাশ্রয়",
    titleEn: "Save with coupons",
    subtitleBn: "চালু সব অফার নিচে দেখুন",
    subtitleEn: "See every live offer below",
    gradient: "linear-gradient(120deg,#083D2E 0%,#0E7A5F 100%)",
    emoji: "🎉",
  },
  {
    id: "offer-2",
    titleBn: "ফ্রি ডেলিভারি অফার",
    titleEn: "Free delivery offers",
    subtitleBn: "নির্বাচিত অর্ডারে ডেলিভারি ফ্রি",
    subtitleEn: "Free delivery on selected orders",
    gradient: "linear-gradient(120deg,#C8440B 0%,#F4A300 100%)",
    emoji: "🛵",
  },
  {
    id: "offer-3",
    titleBn: "সরাসরি ছাড়",
    titleEn: "Instant discounts",
    subtitleBn: "অর্ডারের মোট থেকে সরাসরি ছাড়",
    subtitleEn: "Flat discounts on your order total",
    gradient: "linear-gradient(120deg,#1E293B 0%,#475569 100%)",
    emoji: "🎁",
  },
];
