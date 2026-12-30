/* Meera Foodi — web media map (photos bundled under /public/img).
   Sources and licences: apps/mobile/web/img (Wikimedia Commons CC/PD) + OpenStreetMap (ODbL). */

const PRODUCT_IMG: Record<string, string> = {
  "mk-1": "kacchi.jpg", "mk-2": "chicken-roast.jpg", "mk-3": "borhani.jpg", "mk-4": "firni.jpg",
  "mk-5": "khichuri.jpg", "mk-6": "polao.jpg", "mk-7": "tehari.jpg", "mk-8": "kabab.jpg",
  "db-1": "chicken-biryani.jpg", "db-2": "tehari.jpg", "db-3": "kabab.jpg", "db-4": "borhani.jpg",
  "bc-1": "burger.jpg", "bc-2": "fries.jpg", "bc-3": "wrap.jpg", "bc-4": "cola.jpg",
  "fb-1": "staples.jpg", "fb-2": "oil.jpg", "fb-3": "dairy.jpg", "fb-4": "dairy.jpg", "fb-5": "vegetables.jpg", "fb-6": "fruits.jpg",
  "ds-1": "juice.jpg", "ds-2": "staples.jpg", "ds-3": "snacks.jpg", "ds-4": "staples.jpg",
  "gh-1": "earbuds.jpg", "gh-2": "charger.jpg", "gh-3": "charger.jpg",
  "df-1": "panjabi.jpg", "df-2": "saree.jpg", "df-3": "panjabi.jpg",
  "pl-1": "medicine.jpg", "pl-2": "medicine.jpg",
};

const STORE_IMG: Record<string, string> = {
  "meera-kitchen": "meera-kitchen.jpg",
  "dhanmondi-biryani": "dhanmondi-biryani.jpg",
  "burger-corner": "burger-corner.jpg",
  "fresh-bazar": "fresh-bazar.jpg",
  "daily-shop": "daily-shop.jpg",
  "gadget-hub": "gadget-hub.jpg",
  "deshi-fashion": "deshi-fashion.jpg",
  "pharma-life": "pharma-life.jpg",
};

export function storeImage(id: string): string {
  return `/img/stores/${STORE_IMG[id] || "meera-kitchen.jpg"}`;
}

export function productImage(id: string, storeId?: string): string {
  if (PRODUCT_IMG[id]) return `/img/products/${PRODUCT_IMG[id]}`;
  return storeImage(storeId || "");
}

export function serviceImage(key: string): string {
  const map: Record<string, string> = {
    food: "food.jpg", grocery: "grocery.jpg", shop: "shop.jpg", ride: "ride.jpg", parcel: "parcel.jpg",
    custom: "offer.jpg", pharmacy: "food.jpg",
  };
  return `/img/banners/${map[key] || "food.jpg"}`;
}

export type PhotoBanner = {
  img: string;
  to: string;
  kicker: [string, string];
  title: [string, string];
  sub: [string, string];
  cta: [string, string];
};

export const PHOTO_BANNERS: PhotoBanner[] = [
  { img: "/img/banners/food.jpg", to: "/stores/?service=food", kicker: ["Today's favourite", "আজকের ফ্যাভারিট"], title: ["Hot kacchi to burgers, at your door", "কাচ্চি থেকে বার্গার — গরম গরম ঘরে"], sub: ["Free delivery on orders ৳500+ · FREEDEL", "৫০০৳+ অর্ডারে ফ্রি ডেলিভারি · FREEDEL"], cta: ["Order food", "খাবার অর্ডার"] },
  { img: "/img/banners/grocery.jpg", to: "/stores/?service=grocery", kicker: ["Fresh bazaar", "তাজা বাজার"], title: ["Veggies, fruits & daily essentials", "সবজি, ফল, মুদি — এক জায়গায়"], sub: ["Pick from Fresh Bazar & Daily Shop", "ফ্রেশ বাজার ও ডেইলি শপ থেকে বেছে নিন"], cta: ["Shop grocery", "গ্রোসারি নিন"] },
  { img: "/img/banners/offer.jpg", to: "/offers/", kicker: ["Limited time offer", "সীমিত সময়ের অফার"], title: ["MEERA20 — 20% off your order", "MEERA20 — সব অর্ডারে ২০% ছাড়"], sub: ["Up to ৳120 off · min order ৳299", "সর্বোচ্চ ৳১২০ ছাড় · ন্যূনতম ৳২৯৯"], cta: ["See offers", "অফার নিন"] },
  { img: "/img/banners/ride.jpg", to: "/ride/", kicker: ["Quick rides", "দ্রুত রাইড"], title: ["Bike, CNG or car — wherever you go", "বাইক, সিএনজি বা কার — যেখানে যাবেন"], sub: ["Fair fares, live tracking & trusted riders", "সঠিক ভাড়া, লাইভ ট্র্যাকিং ও বিশ্বস্ত রাইডার"], cta: ["Book a ride", "রাইড বুক করুন"] },
  { img: "/img/banners/parcel.jpg", to: "/parcel/", kicker: ["Parcel delivery", "পার্সেল ডেলিভারি"], title: ["Documents to gifts — send in a blink", "ডকুমেন্ট থেকে গিফট — পাঠান নিমিষে"], sub: ["Track live on the map, handover secured by OTP", "লাইভ ম্যাপে ট্র্যাক করুন, OTP-তে নিরাপদ হস্তান্তর"], cta: ["Send a parcel", "পার্সেল পাঠান"] },
  { img: "/img/banners/offer.jpg", to: "/custom/", kicker: ["Custom Order", "কাস্টম অর্ডার"], title: ["Anything from any shop — a rider buys it", "যেকোনো দোকান থেকে যা লাগবে — রাইডার কিনে আনবে"], sub: ["Describe it in the Android app · service ৳20 + delivery ৳60", "Android অ্যাপে লিখে দিন · সার্ভিস ৳২০ + ডেলিভারি ৳৬০"], cta: ["Custom Order", "কাস্টম অর্ডার"] },
];

/** Live map of Dhaka built from OpenStreetMap tiles (zoom 13) — bounds of /img/map/dhaka.jpg. */
export const MAP = {
  img: "/img/map/dhaka.jpg",
  latTop: 23.889134,
  latBottom: 23.700493,
  lonLeft: 90.295944,
  lonRight: 90.50211,
};
