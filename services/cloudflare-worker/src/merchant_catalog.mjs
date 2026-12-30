/* Shared helpers that turn an approved merchant application into an
 * orderable storefront. Used by order pricing (orders.mjs) and the public
 * partner catalogue (partners.mjs) so both always agree on fees and service
 * mapping.
 *
 * Honest limits: partner applications do not carry GPS coordinates, so the
 * store pickup point is the centre of the merchant's declared area. Delivery
 * fee is a flat per-category amount (same for every merchant in a category).
 */

export const MERCHANT_AREA_INFO = {
  dhanmondi: { en: "Dhanmondi, Dhaka", bn: "ধানমন্ডি, ঢাকা", lat: 23.7461, lng: 90.3742 },
  mohammadpur: { en: "Mohammadpur, Dhaka", bn: "মোহাম্মদপুর, ঢাকা", lat: 23.7583, lng: 90.3586 },
  kalabagan: { en: "Kalabagan, Dhaka", bn: "কলাবাগান, ঢাকা", lat: 23.7481, lng: 90.3817 },
  jigatola: { en: "Jigatola, Dhaka", bn: "জিগাতলা, ঢাকা", lat: 23.7419, lng: 90.3712 },
  gulshan: { en: "Gulshan, Dhaka", bn: "গুলশান, ঢাকা", lat: 23.7925, lng: 90.4078 },
  banani: { en: "Banani, Dhaka", bn: "বনানী, ঢাকা", lat: 23.7936, lng: 90.4043 },
  uttara: { en: "Uttara, Dhaka", bn: "উত্তরা, ঢাকা", lat: 23.8759, lng: 90.3795 },
  mirpur: { en: "Mirpur, Dhaka", bn: "মিরপুর, ঢাকা", lat: 23.8223, lng: 90.3654 },
  badda: { en: "Badda, Dhaka", bn: "বাড্ডা, ঢাকা", lat: 23.7806, lng: 90.4264 },
  rampura: { en: "Rampura, Dhaka", bn: "রামপুরা, ঢাকা", lat: 23.7622, lng: 90.4212 },
  motijheel: { en: "Motijheel, Dhaka", bn: "মতিঝিল, ঢাকা", lat: 23.733, lng: 90.4172 },
  "old-dhaka": { en: "Old Dhaka", bn: "পুরান ঢাকা", lat: 23.7104, lng: 90.4074 },
  khilgaon: { en: "Khilgaon, Dhaka", bn: "খিলগাঁও, ঢাকা", lat: 23.7516, lng: 90.4258 },
  shyamoli: { en: "Shyamoli, Dhaka", bn: "শ্যামলী, ঢাকা", lat: 23.7749, lng: 90.3654 },
  bashundhara: { en: "Bashundhara, Dhaka", bn: "বসুন্ধরা, ঢাকা", lat: 23.822, lng: 90.426 }
};

export const MERCHANT_CATEGORY_INFO = {
  food: { service: "food", emoji: "🍽️", fee: 50 },
  grocery: { service: "grocery", emoji: "🛒", fee: 40 },
  toy: { service: "shop", emoji: "🧸", fee: 60 },
  gadget: { service: "shop", emoji: "📱", fee: 60 },
  fashion: { service: "shop", emoji: "👗", fee: 60 },
  pharmacy: { service: "pharmacy", emoji: "💊", fee: 40 },
  home: { service: "shop", emoji: "🏠", fee: 60 },
  other: { service: "shop", emoji: "🛍️", fee: 60 }
};

export function merchantCategoryInfo(category) {
  return MERCHANT_CATEGORY_INFO[String(category || "").toLowerCase()] || MERCHANT_CATEGORY_INFO.other;
}

export function merchantDeliveryFee(category) {
  return merchantCategoryInfo(category).fee;
}

/* Category commission % used for partner-store item sales. The live schedule
 * is admin-managed (`fees:v1`); these defaults mirror DEFAULT_FEES in
 * partners.mjs so pricing works before an admin ever saves the fees form. */
const DEFAULT_MERCHANT_PCT = {
  food: 18, grocery: 12, toy: 10, gadget: 10, fashion: 12, pharmacy: 10, home: 12, other: 12
};
export function merchantCommissionPctFor(feesRaw, category) {
  const id = String(category || "other").toLowerCase();
  const cats = feesRaw && feesRaw.merchant && Array.isArray(feesRaw.merchant.categories)
    ? feesRaw.merchant.categories : [];
  const found = cats.find((c) => c && c.id === id);
  if (found && Number.isFinite(Number(found.pct))) return Number(found.pct);
  return Object.prototype.hasOwnProperty.call(DEFAULT_MERCHANT_PCT, id) ? DEFAULT_MERCHANT_PCT[id] : 12;
}

/** Stable storefront record for an approved merchant application. */
export function merchantStoreFromApp(app) {
  if (!app || app.type !== "merchant" || app.status !== "approved" || !app.data) return null;
  const d = app.data;
  const info = merchantCategoryInfo(d.category);
  const areaId = (d.presentAddress && d.presentAddress.areaId) || "";
  const area = MERCHANT_AREA_INFO[areaId] || MERCHANT_AREA_INFO.dhanmondi;
  const shopName = String(d.shopName || "").trim() || "Meera Partner Shop";
  return {
    id: app.id,
    service: info.service,
    en: shopName,
    bn: shopName,
    emoji: info.emoji,
    fee: info.fee,
    areaEn: area.en,
    areaBn: area.bn,
    lat: area.lat,
    lng: area.lng,
    category: String(d.category || "other"),
    address: String((d.presentAddress && d.presentAddress.line) || "").trim(),
    ownerName: String(d.ownerName || "").trim()
  };
}
