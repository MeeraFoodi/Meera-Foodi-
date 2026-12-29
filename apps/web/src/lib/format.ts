import type { Locale, OrderStatus, RideStatus, VehicleType } from "./types";

export const formatTaka = (amount: number) =>
  `৳${Math.round(amount).toLocaleString("en-US")}`;

export const formatDate = (iso: string, locale: Locale = "en") =>
  new Date(iso).toLocaleString(locale === "bn" ? "bn-BD" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export const formatTime = (iso: string, locale: Locale = "en") =>
  new Date(iso).toLocaleTimeString(locale === "bn" ? "bn-BD" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

export const ORDER_FLOW: OrderStatus[] = [
  "placed",
  "store_confirmed",
  "preparing",
  "ready",
  "rider_assigned",
  "rider_at_store",
  "picked_up",
  "on_the_way",
  "arrived",
  "delivered",
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, { bn: string; en: string; emoji: string }> = {
  placed: { bn: "অর্ডার গৃহীত", en: "Order placed", emoji: "🧾" },
  store_confirmed: { bn: "দোকান নিশ্চিত করেছে", en: "Store confirmed", emoji: "✅" },
  preparing: { bn: "প্রস্তুত হচ্ছে", en: "Preparing", emoji: "👨‍🍳" },
  ready: { bn: "রেডি — রাইডারের অপেক্ষায়", en: "Ready for pickup", emoji: "📦" },
  rider_assigned: { bn: "রাইডার নির্ধারিত", en: "Rider assigned", emoji: "🏍️" },
  rider_at_store: { bn: "রাইডার দোকানে পৌঁছেছে", en: "Rider at store", emoji: "📍" },
  picked_up: { bn: "পিকআপ সম্পন্ন", en: "Picked up", emoji: "🛍️" },
  on_the_way: { bn: "পথে আছে", en: "On the way", emoji: "🚀" },
  arrived: { bn: "পৌঁছেছে", en: "Arrived", emoji: "🔔" },
  delivered: { bn: "ডেলিভারি সম্পন্ন", en: "Delivered", emoji: "🎉" },
  cancelled: { bn: "বাতিল হয়েছে", en: "Cancelled", emoji: "❌" },
};

export const RIDE_FLOW: RideStatus[] = [
  "searching",
  "accepted",
  "arriving",
  "arrived",
  "started",
  "completed",
  "paid",
];

export const RIDE_STATUS_LABELS: Record<RideStatus, { bn: string; en: string; emoji: string }> = {
  requested: { bn: "রিকোয়েস্ট পাঠানো হয়েছে", en: "Requested", emoji: "📝" },
  searching: { bn: "রাইডার খোঁজা হচ্ছে", en: "Finding a rider", emoji: "🔎" },
  accepted: { bn: "রাইডার গ্রহণ করেছে", en: "Rider accepted", emoji: "✅" },
  arriving: { bn: "রাইডার আসছেন", en: "Rider arriving", emoji: "🏍️" },
  arrived: { bn: "রাইডার পৌঁছেছেন", en: "Rider arrived", emoji: "📍" },
  started: { bn: "যাত্রা শুরু", en: "Trip started", emoji: "🚀" },
  completed: { bn: "যাত্রা শেষ", en: "Trip completed", emoji: "🏁" },
  paid: { bn: "পেমেন্ট সম্পন্ন", en: "Paid", emoji: "💳" },
  rated: { bn: "রেটিং দেওয়া হয়েছে", en: "Rated", emoji: "⭐" },
  cancelled: { bn: "বাতিল হয়েছে", en: "Cancelled", emoji: "❌" },
};

export const VEHICLE_INFO: Record<
  VehicleType,
  { bn: string; en: string; emoji: string; base: number; perKm: number; seats: string }
> = {
  bike: { bn: "বাইক", en: "Bike", emoji: "🏍️", base: 40, perKm: 14, seats: "1" },
  cng: { bn: "সিএনজি", en: "CNG", emoji: "🛺", base: 70, perKm: 22, seats: "2" },
  car: { bn: "কার", en: "Car", emoji: "🚗", base: 120, perKm: 32, seats: "4" },
};

export const PAYMENT_LABELS: Record<string, { bn: string; en: string; emoji: string }> = {
  cod: { bn: "ক্যাশ অন ডেলিভারি", en: "Cash on delivery", emoji: "💵" },
  wallet: { bn: "মীরা ওয়ালেট", en: "Meera Wallet", emoji: "👛" },
  bkash: { bn: "বিকাশ", en: "bKash", emoji: "📱" },
  nagad: { bn: "নগদ", en: "Nagad", emoji: "📲" },
  sslcommerz: { bn: "কার্ড / ব্যাংক", en: "Card / Bank", emoji: "💳" },
};

export function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 900 + 100)}`;
}

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}
