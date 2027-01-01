/* Meera Foodi — delivery pricing engine and district rate card.
 *
 * Standalone module (no imports from other Worker modules) shared by platform
 * settings, order pricing and parcel bookings.
 *
 * Pricing lives under `settings.pricing.delivery` (and parcel base/per-km under
 * `settings.pricing.parcel` / `parcelPerKm` for backwards compatibility):
 *   food     { mode: "flat"|"distance", base, perKm, minFee, maxFee, freeOver }
 *   parcel   { minFee, maxFee }  (base fares + per-km live on pricing.parcel / parcelPerKm)
 *   districts { <id>: { pickup, drop, perKm } }  (perKm 0 = use the global rate)
 *   districtPricing (bool), interDistrictFee
 *
 * District add-ons only apply when `districtPricing` is true, so existing
 * deployments keep their flat fees until an admin switches them on.
 */

export const BD_DISTRICTS = [
  {"id": "comilla", "en": "Comilla", "bn": "কুমিল্লা", "division": "Chattagram", "lat": 23.46827, "lng": 91.17881},
  {"id": "feni", "en": "Feni", "bn": "ফেনী", "division": "Chattagram", "lat": 23.02323, "lng": 91.38408},
  {"id": "brahmanbaria", "en": "Brahmanbaria", "bn": "ব্রাহ্মণবাড়িয়া", "division": "Chattagram", "lat": 23.95709, "lng": 91.11193},
  {"id": "rangamati", "en": "Rangamati", "bn": "রাঙ্গামাটি", "division": "Chattagram", "lat": 22.65561, "lng": 92.17541},
  {"id": "noakhali", "en": "Noakhali", "bn": "নোয়াখালী", "division": "Chattagram", "lat": 22.86956, "lng": 91.0994},
  {"id": "chandpur", "en": "Chandpur", "bn": "চাঁদপুর", "division": "Chattagram", "lat": 23.23326, "lng": 90.67129},
  {"id": "lakshmipur", "en": "Lakshmipur", "bn": "লক্ষ্মীপুর", "division": "Chattagram", "lat": 22.94248, "lng": 90.84118},
  {"id": "chattogram", "en": "Chattogram", "bn": "চট্টগ্রাম", "division": "Chattagram", "lat": 22.33511, "lng": 91.83407},
  {"id": "coxsbazar", "en": "Coxsbazar", "bn": "কক্সবাজার", "division": "Chattagram", "lat": 21.44316, "lng": 91.97382},
  {"id": "khagrachhari", "en": "Khagrachhari", "bn": "খাগড়াছড়ি", "division": "Chattagram", "lat": 23.11929, "lng": 91.98466},
  {"id": "bandarban", "en": "Bandarban", "bn": "বান্দরবান", "division": "Chattagram", "lat": 22.19533, "lng": 92.21838},
  {"id": "sirajganj", "en": "Sirajganj", "bn": "সিরাজগঞ্জ", "division": "Rajshahi", "lat": 24.4534, "lng": 89.70068},
  {"id": "pabna", "en": "Pabna", "bn": "পাবনা", "division": "Rajshahi", "lat": 23.99852, "lng": 89.23364},
  {"id": "bogura", "en": "Bogura", "bn": "বগুড়া", "division": "Rajshahi", "lat": 24.84652, "lng": 89.37775},
  {"id": "rajshahi", "en": "Rajshahi", "bn": "রাজশাহী", "division": "Rajshahi", "lat": 24.3723, "lng": 88.56308},
  {"id": "natore", "en": "Natore", "bn": "নাটোর", "division": "Rajshahi", "lat": 24.42056, "lng": 89.00028},
  {"id": "joypurhat", "en": "Joypurhat", "bn": "জয়পুরহাট", "division": "Rajshahi", "lat": 25.09637, "lng": 89.04004},
  {"id": "chapainawabganj", "en": "Chapainawabganj", "bn": "চাঁপাইনবাবগঞ্জ", "division": "Rajshahi", "lat": 24.5965, "lng": 88.27751},
  {"id": "naogaon", "en": "Naogaon", "bn": "নওগাঁ", "division": "Rajshahi", "lat": 24.83256, "lng": 88.92485},
  {"id": "jashore", "en": "Jashore", "bn": "যশোর", "division": "Khulna", "lat": 23.16643, "lng": 89.20811},
  {"id": "satkhira", "en": "Satkhira", "bn": "সাতক্ষীরা", "division": "Khulna", "lat": 22.71809, "lng": 89.0687},
  {"id": "meherpur", "en": "Meherpur", "bn": "মেহেরপুর", "division": "Khulna", "lat": 23.76221, "lng": 88.63182},
  {"id": "narail", "en": "Narail", "bn": "নড়াইল", "division": "Khulna", "lat": 23.17253, "lng": 89.51267},
  {"id": "chuadanga", "en": "Chuadanga", "bn": "চুয়াডাঙ্গা", "division": "Khulna", "lat": 23.6402, "lng": 88.84184},
  {"id": "kushtia", "en": "Kushtia", "bn": "কুষ্টিয়া", "division": "Khulna", "lat": 23.90126, "lng": 89.12048},
  {"id": "magura", "en": "Magura", "bn": "মাগুরা", "division": "Khulna", "lat": 23.48734, "lng": 89.41996},
  {"id": "khulna", "en": "Khulna", "bn": "খুলনা", "division": "Khulna", "lat": 22.81577, "lng": 89.56868},
  {"id": "bagerhat", "en": "Bagerhat", "bn": "বাগেরহাট", "division": "Khulna", "lat": 22.65157, "lng": 89.78594},
  {"id": "jhenaidah", "en": "Jhenaidah", "bn": "ঝিনাইদহ", "division": "Khulna", "lat": 23.54482, "lng": 89.15392},
  {"id": "jhalakathi", "en": "Jhalakathi", "bn": "ঝালকাঠি", "division": "Barisal", "lat": 22.64227, "lng": 90.20039},
  {"id": "patuakhali", "en": "Patuakhali", "bn": "পটুয়াখালী", "division": "Barisal", "lat": 22.35963, "lng": 90.32987},
  {"id": "pirojpur", "en": "Pirojpur", "bn": "পিরোজপুর", "division": "Barisal", "lat": 22.57814, "lng": 89.99839},
  {"id": "barisal", "en": "Barisal", "bn": "বরিশাল", "division": "Barisal", "lat": 22.70042, "lng": 90.37316},
  {"id": "bhola", "en": "Bhola", "bn": "ভোলা", "division": "Barisal", "lat": 22.68592, "lng": 90.64818},
  {"id": "barguna", "en": "Barguna", "bn": "বরগুনা", "division": "Barisal", "lat": 22.15918, "lng": 90.12558},
  {"id": "habiganj", "en": "Habiganj", "bn": "হবিগঞ্জ", "division": "Sylhet", "lat": 24.37495, "lng": 91.41553},
  {"id": "moulvibazar", "en": "Moulvibazar", "bn": "মৌলভীবাজার", "division": "Sylhet", "lat": 24.48293, "lng": 91.77742},
  {"id": "sunamganj", "en": "Sunamganj", "bn": "সুনামগঞ্জ", "division": "Sylhet", "lat": 25.0658, "lng": 91.39501},
  {"id": "sylhet", "en": "Sylhet", "bn": "সিলেট", "division": "Sylhet", "lat": 24.8898, "lng": 91.86979},
  {"id": "narsingdi", "en": "Narsingdi", "bn": "নরসিংদী", "division": "Dhaka", "lat": 23.93223, "lng": 90.71541},
  {"id": "gazipur", "en": "Gazipur", "bn": "গাজীপুর", "division": "Dhaka", "lat": 24.00229, "lng": 90.42643},
  {"id": "shariatpur", "en": "Shariatpur", "bn": "শরীয়তপুর", "division": "Dhaka", "lat": 23.20602, "lng": 90.34777},
  {"id": "narayanganj", "en": "Narayanganj", "bn": "নারায়ণগঞ্জ", "division": "Dhaka", "lat": 23.63366, "lng": 90.49648},
  {"id": "tangail", "en": "Tangail", "bn": "টাঙ্গাইল", "division": "Dhaka", "lat": 24.26414, "lng": 89.91803},
  {"id": "kishoreganj", "en": "Kishoreganj", "bn": "কিশোরগঞ্জ", "division": "Dhaka", "lat": 24.44494, "lng": 90.77657},
  {"id": "manikganj", "en": "Manikganj", "bn": "মানিকগঞ্জ", "division": "Dhaka", "lat": 23.86023, "lng": 90.00183},
  {"id": "dhaka", "en": "Dhaka", "bn": "ঢাকা", "division": "Dhaka", "lat": 23.71153, "lng": 90.41115},
  {"id": "munshiganj", "en": "Munshiganj", "bn": "মুন্সিগঞ্জ", "division": "Dhaka", "lat": 23.54357, "lng": 90.53543},
  {"id": "rajbari", "en": "Rajbari", "bn": "রাজবাড়ী", "division": "Dhaka", "lat": 23.75743, "lng": 89.64447},
  {"id": "madaripur", "en": "Madaripur", "bn": "মাদারীপুর", "division": "Dhaka", "lat": 23.1641, "lng": 90.18968},
  {"id": "gopalganj", "en": "Gopalganj", "bn": "গোপালগঞ্জ", "division": "Dhaka", "lat": 23.00509, "lng": 89.82661},
  {"id": "faridpur", "en": "Faridpur", "bn": "ফরিদপুর", "division": "Dhaka", "lat": 23.60708, "lng": 89.84294},
  {"id": "panchagarh", "en": "Panchagarh", "bn": "পঞ্চগড়", "division": "Rangpur", "lat": 26.3411, "lng": 88.55416},
  {"id": "dinajpur", "en": "Dinajpur", "bn": "দিনাজপুর", "division": "Rangpur", "lat": 25.62171, "lng": 88.63545},
  {"id": "lalmonirhat", "en": "Lalmonirhat", "bn": "লালমনিরহাট", "division": "Rangpur", "lat": 25.91655, "lng": 89.45324},
  {"id": "nilphamari", "en": "Nilphamari", "bn": "নীলফামারী", "division": "Rangpur", "lat": 25.93179, "lng": 88.85601},
  {"id": "gaibandha", "en": "Gaibandha", "bn": "গাইবান্ধা", "division": "Rangpur", "lat": 25.32875, "lng": 89.52809},
  {"id": "thakurgaon", "en": "Thakurgaon", "bn": "ঠাকুরগাঁও", "division": "Rangpur", "lat": 26.03369, "lng": 88.46168},
  {"id": "rangpur", "en": "Rangpur", "bn": "রংপুর", "division": "Rangpur", "lat": 25.75581, "lng": 89.24446},
  {"id": "kurigram", "en": "Kurigram", "bn": "কুড়িগ্রাম", "division": "Rangpur", "lat": 25.80544, "lng": 89.63617},
  {"id": "sherpur", "en": "Sherpur", "bn": "শেরপুর", "division": "Mymensingh", "lat": 25.02049, "lng": 90.0153},
  {"id": "mymensingh", "en": "Mymensingh", "bn": "ময়মনসিংহ", "division": "Mymensingh", "lat": 24.74657, "lng": 90.40721},
  {"id": "jamalpur", "en": "Jamalpur", "bn": "জামালপুর", "division": "Mymensingh", "lat": 24.93753, "lng": 89.93778},
  {"id": "netrokona", "en": "Netrokona", "bn": "নেত্রকোণা", "division": "Mymensingh", "lat": 24.87095, "lng": 90.72789},
];

const DISTRICT_BY_ID = {};
for (const d of BD_DISTRICTS) DISTRICT_BY_ID[d.id] = d;
export const DISTRICT_IDS = BD_DISTRICTS.map((d) => d.id);

const DHAKA_DIVISION_DISTRICTS = new Set(BD_DISTRICTS.filter((d) => d.division === "Dhaka" && d.id !== "dhaka").map((d) => d.id));
/** Suggested, editable district rate card (used as UI prefill; 0 = no add-on). */
export function defaultDistrictRates() {
  const out = {};
  for (const d of BD_DISTRICTS) {
    const addon = d.id === "dhaka" ? 0 : (DHAKA_DIVISION_DISTRICTS.has(d.id) ? 20 : 40);
    out[d.id] = { pickup: addon, drop: addon, perKm: 0 };
  }
  return out;
}

export function defaultDeliveryPricing() {
  return {
    food: { mode: "flat", base: 30, perKm: 12, minFee: 30, maxFee: 0, freeOver: 0 },
    parcel: { minFee: 0, maxFee: 0 },
    districtPricing: false,
    interDistrictFee: 20,
    districts: defaultDistrictRates()
  };
}

function toNum(v, fallback) {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) ? n : fallback;
}
function round1(v) { return Math.round(v * 10) / 10; }
function round5(v) { return Math.round(v / 5) * 5; }

/** Nearest district centre for a `{lat, lng}` point; empty when outside Bangladesh. */
export function nearestDistrict(point) {
  const lat = toNum(point && point.lat, NaN), lng = toNum(point && point.lng, NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
  if (lat < 20.5 || lat > 26.7 || lng < 88.0 || lng > 92.7) return "";
  let best = "", bestD = Infinity;
  const rad = (x) => (x * Math.PI) / 180;
  const cosLat = Math.cos(rad(lat));
  for (const d of BD_DISTRICTS) {
    const dLat = rad(d.lat - lat);
    const dLng = rad(d.lng - lng) * cosLat;
    const dist = dLat * dLat + dLng * dLng; // squared angular distance is enough for nearest
    if (dist < bestD) { bestD = dist; best = d.id; }
  }
  return best;
}

/** District context from pickup/drop points and the district flag + rate card. */
export function districtContext(pricing, pickup, drop) {
  const dl = pricing && pricing.delivery && typeof pricing.delivery === "object" ? pricing.delivery : {};
  const enabled = dl.districtPricing === true;
  const pickupKey = nearestDistrict(pickup);
  const dropKey = nearestDistrict(drop);
  if (!enabled) {
    return { enabled: false, pickupKey, dropKey, pickupExtra: 0, dropExtra: 0, interFee: 0, perKmOverride: 0 };
  }
  const rows = dl.districts && typeof dl.districts === "object" ? dl.districts : {};
  const pRow = rows[pickupKey] && typeof rows[pickupKey] === "object" ? rows[pickupKey] : {};
  const qRow = rows[dropKey] && typeof rows[dropKey] === "object" ? rows[dropKey] : {};
  const pickupExtra = Math.max(0, toNum(pRow.pickup, 0));
  const dropExtra = Math.max(0, toNum(qRow.drop, 0));
  const interFee = pickupKey && dropKey && pickupKey !== dropKey ? Math.max(0, toNum(dl.interDistrictFee, 0)) : 0;
  const qPerKm = Math.max(0, toNum(qRow.perKm, 0));
  const pPerKm = Math.max(0, toNum(pRow.perKm, 0));
  return {
    enabled: true, pickupKey, dropKey, pickupExtra, dropExtra, interFee,
    perKmOverride: qPerKm || pPerKm || 0
  };
}

/** Food / grocery / shop / pharmacy delivery fee for a store order. */
export function storeDeliveryQuote(pricing, opts) {
  const o = opts || {};
  const p = pricing && typeof pricing === "object" ? pricing : {};
  const dl = p.delivery && typeof p.delivery === "object" ? p.delivery : {};
  const food = dl.food && typeof dl.food === "object" ? dl.food : {};
  const mode = food.mode === "distance" ? "distance" : "flat";
  const km = round1(Math.max(0, toNum(o.distanceM, 0)) / 1000);
  const subtotal = Math.max(0, toNum(o.itemsSubtotal, 0));
  let base = mode === "distance" ? Math.max(0, toNum(food.base, 30)) : Math.max(0, toNum(o.storeFee, 0));
  let perKm = mode === "distance" ? Math.max(0, toNum(food.perKm, 12)) : 0;
  const ctx = districtContext(p, o.pickup, o.drop);
  if (ctx.enabled) {
    base += ctx.pickupExtra + ctx.dropExtra + ctx.interFee;
    if (mode === "distance" && ctx.perKmOverride > 0) perKm = ctx.perKmOverride;
  }
  const freeOver = Math.max(0, toNum(food.freeOver, 0));
  let fee = freeOver > 0 && subtotal >= freeOver ? 0 : Math.round(base + perKm * km);
  const minFee = Math.max(0, toNum(food.minFee, 0));
  const maxFee = Math.max(0, toNum(food.maxFee, 0));
  if (!(freeOver > 0 && subtotal >= freeOver)) {
    if (minFee > 0 && fee < minFee) fee = minFee;
    if (maxFee > 0 && fee > maxFee) fee = maxFee;
  }
  return {
    fee: Math.max(0, Math.round(fee)), km, mode, base: Math.round(base * 100) / 100, perKm,
    pickupDistrict: ctx.pickupKey, dropDistrict: ctx.dropKey
  };
}

/** Parcel fare with optional district add-ons and per-km override. */
export function parcelQuote(pricing, service, distanceM, opts) {
  const o = opts || {};
  const p = pricing && typeof pricing === "object" ? pricing : {};
  const bases = o.bases && typeof o.bases === "object" ? o.bases : {};
  const rawBase = p.parcel && typeof p.parcel === "object" ? Number(p.parcel[service]) : NaN;
  const base = Number.isFinite(rawBase) ? rawBase : Number(bases[service]);
  if (!Number.isFinite(base)) return null;
  const defaultPerKm = Number.isFinite(Number(o.defaultPerKm)) ? Number(o.defaultPerKm) : 14;
  let perKm = p.parcelPerKm !== undefined && p.parcelPerKm !== null && Number.isFinite(Number(p.parcelPerKm)) ? Number(p.parcelPerKm) : defaultPerKm;
  const km = round1(Math.max(0, toNum(distanceM, 0)) / 1000);
  const ctx = districtContext(p, o.pickup, o.drop);
  let addons = 0;
  if (ctx.enabled) {
    addons = ctx.pickupExtra + ctx.dropExtra + ctx.interFee;
    if (ctx.perKmOverride > 0) perKm = ctx.perKmOverride;
  }
  let fare = round5(base + perKm * km) + Math.round(addons);
  const dl = p.delivery && typeof p.delivery === "object" ? p.delivery : {};
  const pc = dl.parcel && typeof dl.parcel === "object" ? dl.parcel : {};
  const minFee = Math.max(0, toNum(pc.minFee, 0));
  const maxFee = Math.max(0, toNum(pc.maxFee, 0));
  if (minFee > 0 && fare < minFee) fare = minFee;
  if (maxFee > 0 && fare > maxFee) fare = maxFee;
  return {
    km, fare: Math.max(0, Math.round(fare)), base, perKm, addons,
    pickupDistrict: ctx.pickupKey, dropDistrict: ctx.dropKey
  };
}
