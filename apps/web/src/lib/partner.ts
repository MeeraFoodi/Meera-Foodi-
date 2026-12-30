/**
 * Rider & merchant partner platform client helpers.
 * Talks to the Cloudflare Worker partner API (see services/cloudflare-worker/src/partners.mjs).
 * Partner sessions are stored separately from the customer account, per partner type,
 * in localStorage["meerafoodi.partner.v1"] = { sessions: { merchant?: {...}, rider?: {...} } }.
 */
import { apiBase } from "./livemap";

export type PartnerKind = "merchant" | "rider";
export type PartnerStatus = "pending_review" | "needs_info" | "approved" | "rejected";

export interface PartnerIssue {
  field: string;
  code: string;
}

export interface PartnerAddress {
  areaId: string;
  line: string;
}

export interface PartnerAccount {
  method: "bkash" | "nagad" | "bank" | string;
  name: string;
  number: string;
  bankName?: string;
}

export interface FeeCategory {
  id: string;
  nameBn: string;
  nameEn: string;
  pct: number;
}

export interface RiderFees {
  rideCommissionPct: number;
  deliveryCommissionPct: number;
  parcelCommissionPct: number;
  payoutFeeBdt: number;
  payoutFeePct: number;
  minPayoutBdt: number;
  payoutScheduleBn: string;
  payoutScheduleEn: string;
  noteBn: string;
  noteEn: string;
}

export interface MerchantFees {
  payoutFeeBdt: number;
  payoutFeePct: number;
  minPayoutBdt: number;
  payoutScheduleBn: string;
  payoutScheduleEn: string;
  noteBn: string;
  noteEn: string;
  categories: FeeCategory[];
}

export interface Fees {
  version: number;
  currency: string;
  updatedAt: number;
  rider: RiderFees;
  merchant: MerchantFees;
}

export interface PartnerApplication {
  id: string;
  type: PartnerKind;
  status: PartnerStatus;
  autoVerified: boolean;
  issues: PartnerIssue[];
  faceCheck: string;
  reviewNote?: string;
  submittedAt: number;
  updatedAt: number;
  reviewDueAt?: number;
  decidedAt?: number;
  approvedAt?: number;
  feesSnapshot?: Fees;
  data: Record<string, unknown>;
}

export interface PartnerProduct {
  id: string;
  merchantId: string;
  storeId?: string;
  shopName: string;
  name: string;
  nameBn?: string;
  category: string;
  price: number;
  unit?: string;
  stock?: number | null;
  description?: string;
  image: string;
  imageUrl: string;
  status: "pending" | "approved" | "rejected";
  rejectReason?: string;
  updatedAt: number;
  createdAt?: number;
  deliveryFee?: number;
  service?: string;
  emoji?: string;
}

export interface LedgerEntry {
  id: string;
  at: number;
  type: "earning" | "payout" | "commission" | "fee" | "adjustment" | string;
  amount: number;
  title?: string;
  note?: string;
  ref?: string;
}

export interface PartnerMe {
  ok: true;
  application: PartnerApplication;
  fees: Fees;
  ledgerBalance: number;
  ledgerCount: number;
  products: PartnerProduct[];
  productsNote?: string;
}

export interface PartnerEarnings {
  ok: true;
  balance: number;
  entries: LedgerEntry[];
  fees: Fees;
}

export interface PartnerSession {
  token: string;
  id: string;
}

export interface ApplyPayload {
  type: PartnerKind;
  data: Record<string, unknown>;
}

/* ------------------------------- areas -------------------------------- */
export const PARTNER_AREAS: { id: string; en: string; bn: string }[] = [
  { id: "dhanmondi", en: "Dhanmondi", bn: "ধানমন্ডি" },
  { id: "mohammadpur", en: "Mohammadpur", bn: "মোহাম্মদপুর" },
  { id: "kalabagan", en: "Kalabagan", bn: "কলাবাগান" },
  { id: "jigatola", en: "Jigatola", bn: "জিগাতলা" },
  { id: "gulshan", en: "Gulshan", bn: "গুলশান" },
  { id: "banani", en: "Banani", bn: "বনানী" },
  { id: "uttara", en: "Uttara", bn: "উত্তরা" },
  { id: "mirpur", en: "Mirpur", bn: "মিরপুর" },
  { id: "badda", en: "Badda", bn: "বাড্ডা" },
  { id: "rampura", en: "Rampura", bn: "রামপুরা" },
  { id: "motijheel", en: "Motijheel", bn: "মতিঝিল" },
  { id: "old-dhaka", en: "Old Dhaka", bn: "পুরান ঢাকা" },
  { id: "khilgaon", en: "Khilgaon", bn: "খিলগাঁও" },
  { id: "shyamoli", en: "Shyamoli", bn: "শ্যামলী" },
  { id: "bashundhara", en: "Bashundhara", bn: "বসুন্ধরা" },
];

export function areaLabel(id: string, locale: "bn" | "en"): string {
  const a = PARTNER_AREAS.find((x) => x.id === id);
  return a ? (locale === "bn" ? a.bn : a.en) : id;
}

/* ----------------------------- fallback fees -------------------------- */
export const FALLBACK_FEES: Fees = {
  version: 0,
  currency: "BDT",
  updatedAt: 0,
  rider: {
    rideCommissionPct: 15,
    deliveryCommissionPct: 15,
    parcelCommissionPct: 15,
    payoutFeeBdt: 10,
    payoutFeePct: 0,
    minPayoutBdt: 100,
    payoutScheduleBn: "সোম ও বৃহস্পতিবার",
    payoutScheduleEn: "Monday & Thursday",
    noteBn: "রাইড/ডেলিভারি/পার্সেলের ভাড়ার উপর কমিশন প্রযোজ্য; নেট আয় পেআউট অ্যাকাউন্টে যায়।",
    noteEn: "Commission applies to the ride/delivery/parcel fare; net earnings go to your payout account.",
  },
  merchant: {
    payoutFeeBdt: 10,
    payoutFeePct: 0,
    minPayoutBdt: 100,
    payoutScheduleBn: "সোম ও বৃহস্পতিবার",
    payoutScheduleEn: "Monday & Thursday",
    noteBn: "পণ্যের বিক্রয়মূল্যের উপর ক্যাটাগরি অনুযায়ী কমিশন প্রযোজ্য।",
    noteEn: "Commission applies to the product sale price according to category.",
    categories: [
      { id: "food", nameBn: "খাবার / রেস্টুরেন্ট", nameEn: "Food / Restaurant", pct: 18 },
      { id: "grocery", nameBn: "গ্রোসারি / বাজার", nameEn: "Grocery / Bazaar", pct: 12 },
      { id: "toy", nameBn: "খেলনা", nameEn: "Toy", pct: 10 },
      { id: "gadget", nameBn: "গ্যাজেট / ইলেকট্রনিক্স", nameEn: "Gadget / Electronics", pct: 10 },
      { id: "fashion", nameBn: "ফ্যাশন / পোশাক", nameEn: "Fashion / Clothing", pct: 12 },
      { id: "pharmacy", nameBn: "ঔষধ / ফার্মেসি", nameEn: "Medicine / Pharmacy", pct: 10 },
      { id: "home", nameBn: "হোম ও লাইফস্টাইল", nameEn: "Home & Lifestyle", pct: 12 },
      { id: "other", nameBn: "অন্যান্য", nameEn: "Other", pct: 12 },
    ],
  },
};

/* ------------------------------ sessions ------------------------------ */
const STORE_KEY = "meerafoodi.partner.v1";

interface SessionMap {
  sessions: Partial<Record<PartnerKind, PartnerSession>>;
}

function readSessions(): SessionMap {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const o = raw ? (JSON.parse(raw) as SessionMap) : null;
    return o && o.sessions ? o : { sessions: {} };
  } catch {
    return { sessions: {} };
  }
}

export function getPartnerSession(kind: PartnerKind): PartnerSession | null {
  if (typeof window === "undefined") return null;
  const s = readSessions().sessions[kind];
  return s && s.token ? s : null;
}

export function setPartnerSession(kind: PartnerKind, session: PartnerSession | null): void {
  try {
    const all = readSessions();
    if (session) all.sessions[kind] = session;
    else delete all.sessions[kind];
    window.localStorage.setItem(STORE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors (private mode etc.)
  }
}

const SESSION_EVENT = "meerafoodi:partner-session";
export function notifyPartnerSession(): void {
  try {
    window.dispatchEvent(new Event(SESSION_EVENT));
  } catch {
    // ignore
  }
}
export function onPartnerSession(cb: () => void): () => void {
  window.addEventListener(SESSION_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SESSION_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/* -------------------------------- API --------------------------------- */
export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  issues?: PartnerIssue[];
}

export async function partnerApi<T = Record<string, unknown>>(
  path: string,
  opts: { method?: string; body?: unknown; token?: string | null; timeoutMs?: number } = {},
): Promise<ApiResult<T>> {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? window.setTimeout(() => ctrl.abort(), opts.timeoutMs || 20000) : 0;
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(apiBase() + path, {
      method: opts.method || "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    });
    let body: Record<string, unknown> = {};
    try {
      body = (await res.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }
    if (res.ok) return { ok: true, status: res.status, data: body as T };
    return {
      ok: false,
      status: res.status,
      error: typeof body.error === "string" ? body.error : `http_${res.status}`,
      issues: Array.isArray(body.issues) ? (body.issues as PartnerIssue[]) : undefined,
    };
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === "AbortError";
    return { ok: false, status: 0, error: aborted ? "timeout" : "network" };
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

export function mediaUrl(id: string): string {
  return `${apiBase()}/v1/media/${id}`;
}

export function productImageUrl(image: string): string {
  const v = String(image || "");
  if (/^https:\/\//.test(v)) return v;
  const m = /^media:([a-f0-9]{24})$/.exec(v) || /^([a-f0-9]{24})$/.exec(v);
  return m ? mediaUrl(m[1]) : "";
}

/* ------------------------------ messages ------------------------------ */
const FIELD_LABELS: Record<string, [string, string]> = {
  phone: ["ফোন নম্বর", "Phone number"],
  fullName: ["পূর্ণ নাম", "Full name"],
  ownerName: ["মালিকের নাম", "Owner name"],
  shopName: ["দোকানের নাম", "Shop name"],
  category: ["ব্যবসার ক্যাটাগরি", "Business category"],
  nidNumber: ["NID নম্বর", "NID number"],
  nidFront: ["NID সামনের ছবি", "NID front photo"],
  nidBack: ["NID পেছনের ছবি", "NID back photo"],
  licenceNumber: ["ড্রাইভিং লাইসেন্স নম্বর", "Driving licence number"],
  licencePhoto: ["লাইসেন্সের ছবি", "Licence photo"],
  vehicleType: ["বাহনের ধরন", "Vehicle type"],
  vehicleModel: ["বাহনের মডেল", "Vehicle model"],
  vehicleReg: ["বাহনের রেজিস্ট্রেশন", "Vehicle registration"],
  vehiclePhoto: ["বাহনের ছবি", "Vehicle photo"],
  shopPhotos: ["দোকানের ছবি", "Shop photos"],
  tradeLicenceNo: ["ট্রেড লাইসেন্স নম্বর", "Trade licence number"],
  tradeLicencePhoto: ["ট্রেড লাইসেন্সের ছবি", "Trade licence photo"],
  selfiePhoto: ["সেলফি (ফেস যাচাই)", "Selfie (face check)"],
  faceReadyAt: ["ফেস যাচাইয়ের প্রস্তুত সময়", "Face verification ready time"],
  email: ["ইমেইল", "Email"],
  notes: ["অতিরিক্ত তথ্য", "Notes"],
  "presentAddress.areaId": ["বর্তমান এলাকা", "Present area"],
  "presentAddress.line": ["বর্তমান ঠিকানা", "Present address"],
  "permanentAddress.areaId": ["স্থায়ী এলাকা", "Permanent area"],
  "permanentAddress.line": ["স্থায়ী ঠিকানা", "Permanent address"],
  "account.method": ["পেআউট পদ্ধতি", "Payout method"],
  "account.name": ["অ্যাকাউন্টের নাম", "Account holder name"],
  "account.number": ["অ্যাকাউন্ট নম্বর", "Account number"],
  "account.bankName": ["ব্যাংকের নাম", "Bank name"],
  agreeTerms: ["শর্তাবলীতে সম্মতি", "Terms agreement"],
  name: ["পণ্যের নাম", "Product name"],
  price: ["দাম", "Price"],
  stock: ["স্টক", "Stock"],
  description: ["বিবরণ", "Description"],
  image: ["পণ্যের ছবি", "Product image"],
  unit: ["ইউনিট", "Unit"],
};

export function issueText(it: PartnerIssue, locale: "bn" | "en"): string {
  const [fen, fbn] = FIELD_LABELS[it.field] || [it.field, it.field];
  const field = locale === "bn" ? fbn : fen;
  const codes: Record<string, [string, string]> = {
    required: ["দেওয়া হয়নি বা সঠিক নয়", "missing or invalid"],
    invalid_phone: ["সঠিক ১১ সংখ্যার নম্বর দিন", "enter a valid 11-digit number"],
    invalid_nid: ["NID ১০–১৭ সংখ্যার হতে হবে", "NID must be 10–17 digits"],
    invalid_mobile: ["মোবাইল নম্বর সঠিক নয়", "invalid mobile number"],
    invalid_account: ["অ্যাকাউন্ট নম্বর সঠিক নয়", "invalid account number"],
    media_missing: ["ছবি পাওয়া যায়নি — আপলোড করুন", "photo missing — upload it"],
    invalid_price: ["১ থেকে ১০,০০,০০০ টাকার মধ্যে হতে হবে", "must be between ৳1 and ৳10,00,000"],
    invalid_stock: ["স্টক ০ থেকে ১০,০০,০০০ এর মধ্যে পূর্ণসংখ্যা হতে হবে", "must be a whole number from 0 to 10,00,000"],
  };
  const c = codes[it.code] || [it.code, it.code];
  return `${field} — ${locale === "bn" ? c[0] : c[1]}`;
}

const ERRORS: Record<string, [string, string]> = {
  network: ["সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।", "Can't reach the server. Check your internet and try again."],
  timeout: ["সার্ভার সময়মতো সাড়া দিচ্ছে না। আবার চেষ্টা করুন।", "The server took too long. Please try again."],
  rate_limited: ["অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।", "Too many attempts. Please try again later."],
  already_applied: ["এই ফোন নম্বরে ইতিমধ্যে একটি আবেদন আছে। আবেদন নম্বর ও ফোন দিয়ে পোর্টালে ফিরে দেখুন।", "An application with this phone already exists. Restore your portal with the application number and phone."],
  nid_already_used: ["এই NID দিয়ে ইতিমধ্যে আবেদন করা হয়েছে।", "This NID has already been used for an application."],
  already_approved: ["আপনার আবেদন ইতিমধ্যে অনুমোদিত।", "Your application is already approved."],
  invalid_token: ["সেশনের মেয়াদ শেষ। আবেদন নম্বর ও ফোন দিয়ে আবার ফিরে পান।", "Session expired. Restore access with your application number and phone."],
  invalid_image: ["ছবিটি পড়া যায়নি। অন্য ছবি বেছে নিন (JPG/PNG/WebP)।", "Couldn't read the image. Pick another (JPG/PNG/WebP)."],
  image_too_large: ["ছবিটি অনেক বড়। ছোট ছবি বেছে নিন।", "The image is too large. Choose a smaller photo."],
  payload_too_large: ["ছবিটি অনেক বড় হয়ে গেছে। আবার চেষ্টা করুন।", "The photo is too large. Please try again."],
  not_approved: ["অ্যাডমিন অনুমোদনের পরেই পণ্য যোগ করা যাবে।", "Products can be added after admin approval."],
  invalid_product: ["পণ্যের তথ্য সঠিক নয় — নাম, ক্যাটাগরি, দাম (১–১০,০০,০০০) ও ছবি দেখুন।", "Product details are invalid — check name, category, price (1–10,00,000) and image."],
  media_missing: ["ছবিটি পাওয়া যায়নি — আবার আপলোড করুন।", "The photo was not found — upload it again."],
  not_found: ["তথ্য পাওয়া যায়নি। আবেদন নম্বর ও ফোন নম্বর দেখে আবার চেষ্টা করুন।", "Not found. Check the application number and phone and try again."],
  not_a_merchant: ["এই সুবিধাটি শুধু দোকানদার অ্যাকাউন্টের জন্য।", "This feature is only for merchant accounts."],
  invalid_account: ["পেআউট অ্যাকাউন্টের তথ্য সঠিক নয়।", "Payout account details are invalid."],
  bad_request: ["অনুরোধটি সঠিক নয়। আবার চেষ্টা করুন।", "Bad request. Please try again."],
  server_not_configured: ["সার্ভার এখনো প্রস্তুত নয়।", "The server is not configured yet."],
  server_error: ["সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।", "Server problem. Please try again shortly."],
  forbidden: ["এই অ্যাকশনটি অনুমোদিত নয়।", "This action is not allowed."],
  payload_invalid: ["তথ্যটি সঠিক নয়। আবার দেখে নিন।", "The data is invalid. Please check again."],
  invalid_type: ["আবেদনের ধরন সঠিক নয়।", "Invalid application type."],
  product_limit: ["দোকানে পণ্যের সর্বোচ্চ সীমা পূর্ণ হয়েছে।", "Your shop has reached the maximum number of products."],
  invalid_action: ["এই কাজটি করা যাচ্ছে না।", "That action is not allowed."],
  invalid_status: ["অবস্থা বদলে গেছে — তালিকা রিফ্রেশ করে আবার চেষ্টা করুন।", "The status changed — refresh the list and try again."],
  reason_required: ["কারণ লিখুন (কমপক্ষে ২ অক্ষর)।", "Write a reason (at least 2 characters)."],
  invalid_amount: ["টাকার পরিমাণ সঠিক নয় (পূর্ণসংখ্যা দিন)।", "That amount is not valid (whole taka only)."],
  below_minimum: ["সর্বনিম্ন উত্তোলনের চেয়ে কম টাকা।", "Less than the minimum payout amount."],
  insufficient_balance: ["পর্যাপ্ত ব্যালেন্স নেই (অপেক্ষমাণ অনুরোধের টাকা বাদে)।", "Not enough available balance (pending requests are reserved)."],
  account_missing: ["আগে পেআউট অ্যাকাউন্ট সেভ করুন।", "Save a payout account first."],
  not_a_rider: ["এই সুবিধাটি শুধু রাইডার অ্যাকাউন্টের জন্য।", "This feature is only for rider accounts."],
  store_paused: ["দোকান এখন অর্ডার নিচ্ছে না।", "The store is not taking orders right now."],
  no_application: ["এই তথ্য দিয়ে কোনো মার্চেন্ট আবেদন পাওয়া যায়নি।", "No merchant application was found for these details."],
  invalid_phone: ["সঠিক ১১ সংখ্যার ফোন নম্বর দিন (01XXXXXXXXX)।", "Enter the valid 11-digit phone number (01XXXXXXXXX)."],
  code_invalid: ["কোডটি সঠিক নয়। আবার দেখে দিন।", "That code is not correct. Please check and try again."],
  code_expired: ["কোডের মেয়াদ শেষ। আবার OTP পাঠান।", "The code has expired. Send a new OTP."],
  too_many_attempts: ["অনেকবার ভুল কোড দেওয়া হয়েছে। আবার OTP পাঠান।", "Too many wrong attempts. Send a new OTP."],
  too_soon: ["কিছুক্ষণ আগেই OTP পাঠানো হয়েছে। একটু পরে আবার চেষ্টা করুন।", "An OTP was sent moments ago. Please wait a little and try again."],
  daily_limit: ["আজকের OTP সীমা শেষ। কাল আবার চেষ্টা করুন।", "Today's OTP limit is reached. Try again tomorrow."],
  sms_not_configured: ["SMS OTP এখনো চালু নেই। ফোন নম্বর দিয়ে আবেদন নম্বর লগইন ব্যবহার করুন।", "SMS OTP is not enabled yet. Use the application-number login instead."],
  google_not_configured: ["Google সাইন-ইন এখনো চালু নেই। ফোন নম্বর দিয়ে লগইন করুন।", "Google sign-in is not enabled yet. Log in with your phone number."],
  invalid_ticket: ["Google সাইন-ইন সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।", "Google sign-in could not be completed. Please try again."],
  ticket_expired: ["Google সাইন-ইন লিংকের মেয়াদ শেষ। আবার চেষ্টা করুন।", "The Google sign-in link has expired. Please try again."],
};

/* ------------------------------ login ------------------------------- */
export interface PartnerLoginResponse {
  ok: true;
  application: PartnerApplication;
  token: string;
  reviewSlaHours: number;
}

export async function partnerOtpRequest(phone: string): Promise<ApiResult<{ ok: true; channel: string; expiresIn: number; resendIn: number }>> {
  return partnerApi("/v1/partner/auth/otp/request", { method: "POST", body: { phone }, timeoutMs: 25000 });
}

export async function partnerOtpVerify(phone: string, code: string): Promise<ApiResult<PartnerLoginResponse>> {
  return partnerApi<PartnerLoginResponse>("/v1/partner/auth/otp/verify", { method: "POST", body: { phone, code } });
}

export async function partnerGoogleLogin(ticket: string): Promise<ApiResult<PartnerLoginResponse>> {
  return partnerApi<PartnerLoginResponse>("/v1/partner/auth/google", { method: "POST", body: { ticket } });
}

export function merchantAppGoogleStartUrl(app: boolean): string {
  return `${apiBase()}/v1/auth/google/start?app=${app ? "merchant" : "merchant_web"}`;
}

/* ------------------------- merchant workspace ------------------------- */
export interface StoreState {
  open: boolean;
  status: "open" | "paused" | "busy" | "closed" | string;
  pausedUntil: number;
  busyUntil: number;
  closed: boolean;
  prepMinutes: number;
  note: string;
  noteBn: string;
  openHours: string;
  updatedAt: number;
}

export interface MerchantOrder {
  id: string;
  kind: string;
  service: string;
  status: string;
  merchantStatus: "new" | "accepted" | "preparing" | "ready" | "rejected" | string;
  merchantRejectReason: string;
  payment: string;
  items: Array<{
    productId?: string;
    nameEn?: string;
    nameBn?: string;
    variantEn?: string;
    variantBn?: string;
    emoji?: string;
    qty: number;
    unitPrice?: number;
    lineTotal?: number;
  }>;
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  couponCode: string;
  total: number;
  note: string;
  customer: { name: string; phone: string };
  drop: { name?: string; label?: string; lat?: number; lng?: number } | null;
  km: number;
  riderId: string;
  rider: { name: string; phone: string; vehicleType: string; vehicleModel: string; vehicleReg: string } | null;
  createdAt: number;
  updatedAt: number;
  acceptedAt: number;
  pickedUpAt: number;
  deliveredAt: number;
  cancelledAt: number;
  cancelBy: string;
  cancelReason: string;
  merchantAcceptedAt: number;
  merchantReadyAt: number;
}

export interface MerchantOrderStats {
  total: number;
  new: number;
  accepted: number;
  preparing: number;
  ready: number;
  rejected: number;
  delivered: number;
  cancelled: number;
  active: number;
}

export interface MerchantOrdersResponse {
  ok: true;
  orders: MerchantOrder[];
  total: number;
  stats: MerchantOrderStats;
  store: StoreState;
  limited: boolean;
}

export interface MerchantInsights {
  ok: true;
  days: number;
  from: number;
  to: number;
  limited: boolean;
  commissionPct: number;
  stats: {
    ordersPlaced: number;
    deliveredOrders: number;
    cancelledOrders: number;
    grossSales: number;
    commissionEstimate: number;
    netEstimate: number;
    avgOrderValue: number;
    itemsSold: number;
    deliveryFees: number;
    discounts: number;
  };
  byDay: Array<{ date: string; orders: number; sales: number }>;
  busyHours: number[];
  topItems: Array<{ productId: string; nameEn: string; nameBn: string; qty: number; sales: number }>;
}

export interface PartnerPayout {
  id: string;
  partnerId: string;
  partnerType: string;
  partnerName: string;
  partnerPhone: string;
  amount: number;
  fee: number;
  netAmount: number;
  method: string;
  accountName: string;
  accountNumber: string;
  bankName: string;
  status: "pending" | "approved" | "paid" | "rejected" | string;
  requestedAt: number;
  decidedAt: number;
  decidedBy: string;
  adminNote: string;
  paidAt: number;
}

export interface PartnerPayoutsResponse {
  ok: true;
  balance: number;
  reserved: number;
  available: number;
  payouts: PartnerPayout[];
  config: {
    payoutFeeBdt: number;
    payoutFeePct: number;
    minPayoutBdt: number;
    scheduleEn: string;
    scheduleBn: string;
  };
  account: PartnerAccount | null;
  feesUpdatedAt: number;
}

type PartnerResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string };

async function partnerCall<T>(path: string, opts: { method?: string; body?: unknown; token: string }): Promise<PartnerResult<T>> {
  const r = await partnerApi<T>(path, opts);
  if (!r.ok || !r.data) return { ok: false, status: r.status, error: r.error || "server_error" };
  return { ok: true, status: r.status, data: r.data };
}

export async function fetchStoreState(token: string): Promise<PartnerResult<StoreState>> {
  const r = await partnerCall<{ store?: StoreState }>("/v1/partner/store", { token });
  if (!r.ok) return r;
  if (!r.data.store) return { ok: false, status: r.status, error: "server_error" };
  return { ok: true, status: r.status, data: r.data.store };
}

export async function updateStoreState(
  token: string,
  body: { action: "open" | "pause" | "busy" | "tomorrow" | "closed" | "update"; minutes?: number; prepMinutes?: number; note?: string; noteBn?: string; openHours?: string },
): Promise<PartnerResult<StoreState>> {
  const r = await partnerCall<{ store?: StoreState }>("/v1/partner/store", { method: "PUT", token, body });
  if (!r.ok) return r;
  if (!r.data.store) return { ok: false, status: r.status, error: "server_error" };
  return { ok: true, status: r.status, data: r.data.store };
}

export async function fetchMerchantOrders(token: string, status = ""): Promise<PartnerResult<MerchantOrdersResponse>> {
  const r = await partnerCall<MerchantOrdersResponse>(`/v1/partner/orders${status ? `?status=${encodeURIComponent(status)}` : ""}`, { token });
  if (!r.ok) return r;
  const orders = Array.isArray(r.data.orders) ? r.data.orders : [];
  return {
    ok: true,
    status: r.status,
    data: {
      ok: true,
      orders,
      total: Number(r.data.total) || orders.length,
      stats: r.data.stats,
      store: r.data.store,
      limited: !!r.data.limited,
    },
  };
}

export async function merchantOrderAction(
  token: string,
  id: string,
  action: "accept" | "reject" | "preparing" | "ready",
  reason = "",
): Promise<PartnerResult<{ order: MerchantOrder }>> {
  const body: Record<string, unknown> = { action };
  if (action === "reject") body.reason = reason;
  return partnerCall<{ order: MerchantOrder }>(`/v1/partner/orders/${encodeURIComponent(id)}/action`, { method: "POST", token, body });
}

export async function fetchMerchantInsights(token: string, days: number): Promise<PartnerResult<MerchantInsights>> {
  const r = await partnerCall<MerchantInsights>(`/v1/partner/insights?days=${encodeURIComponent(String(days))}`, { token });
  if (!r.ok) return r;
  return {
    ok: true,
    status: r.status,
    data: {
      ...r.data,
      stats: r.data.stats,
      byDay: Array.isArray(r.data.byDay) ? r.data.byDay : [],
      busyHours: Array.isArray(r.data.busyHours) ? r.data.busyHours : new Array(24).fill(0),
      topItems: Array.isArray(r.data.topItems) ? r.data.topItems : [],
    },
  };
}

export async function fetchPartnerPayouts(token: string): Promise<PartnerResult<PartnerPayoutsResponse>> {
  return partnerCall<PartnerPayoutsResponse>("/v1/partner/payouts", { token });
}

export async function requestPartnerPayout(token: string, amount: number): Promise<PartnerResult<PartnerPayoutsResponse & { payout: PartnerPayout }>> {
  return partnerCall<PartnerPayoutsResponse & { payout: PartnerPayout }>("/v1/partner/payouts", { method: "POST", token, body: { amount } });
}

export function partnerErrText(code: string | undefined, locale: "bn" | "en"): string {
  const m = ERRORS[code || "server_error"] || ERRORS.server_error;
  return locale === "bn" ? m[0] : m[1];
}

/* ------------------------------ formatting ---------------------------- */
export function partnerPct(n: number, locale: "bn" | "en"): string {
  const v = String(Math.round(Number(n || 0) * 100) / 100);
  const out = locale === "bn" ? v.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : v;
  return `${out}%`;
}

export function partnerMoney(n: number, locale: "bn" | "en"): string {
  const rounded = Math.round(Number(n || 0));
  const s = Math.abs(rounded).toLocaleString("en-US");
  const out = locale === "bn" ? s.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : s;
  return `৳${out}`;
}

export function partnerWhen(ts: number | undefined | null, locale: "bn" | "en"): string {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleString(locale === "bn" ? "bn-BD" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return new Date(ts).toLocaleString();
  }
}

/** Local datetime string for <input type="datetime-local"> min (YYYY-MM-DDTHH:MM). */
export function localDateTimeNow(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function normalizePhoneForApi(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("01")) return "+88" + digits;
  if (digits.length === 13 && digits.startsWith("8801")) return "+" + digits;
  if (digits.length === 14 && digits.startsWith("8801")) return "+" + digits.slice(1);
  return digits;
}

export function isValidBdMobile(raw: string): boolean {
  const digits = String(raw || "").replace(/\D/g, "");
  return /^01[3-9]\d{8}$/.test(digits);
}

/* --------------------------- photo compression ------------------------ */
export const MAX_PHOTO_KB = 450;

export function compressPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type || "")) {
      reject(new Error("invalid_image"));
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      reject(new Error("image_too_large"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("invalid_image"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("invalid_image"));
      img.onload = () => {
        try {
          const w0 = img.naturalWidth || img.width;
          const h0 = img.naturalHeight || img.height;
          if (!w0 || !h0) {
            reject(new Error("invalid_image"));
            return;
          }
          const scale = Math.min(1, 1280 / Math.max(w0, h0));
          let cw = Math.max(1, Math.round(w0 * scale));
          let ch = Math.max(1, Math.round(h0 * scale));
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("invalid_image"));
            return;
          }
          let q = 0.82;
          let out = "";
          let tries = 0;
          const draw = () => {
            canvas.width = cw;
            canvas.height = ch;
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, cw, ch);
            ctx.drawImage(img, 0, 0, cw, ch);
            out = canvas.toDataURL("image/jpeg", q);
          };
          draw();
          while (out.length > 590000 && tries < 10) {
            tries++;
            if (q > 0.48) q -= 0.09;
            else {
              cw = Math.max(320, Math.round(cw * 0.78));
              ch = Math.max(240, Math.round(ch * 0.78));
              q = 0.68;
            }
            draw();
          }
          if (out.length > 620000) {
            reject(new Error("image_too_large"));
            return;
          }
          resolve(out);
        } catch {
          reject(new Error("invalid_image"));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadPartnerPhoto(file: File): Promise<{ ok: true; id: string; dataUrl: string } | { ok: false; error: string }> {
  let dataUrl: string;
  try {
    dataUrl = await compressPhoto(file);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "invalid_image" };
  }
  const r = await partnerApi<{ ok: true; id: string }>("/v1/partner/media", {
    method: "POST",
    body: { dataUrl },
    timeoutMs: 30000,
  });
  if (!r.ok || !r.data?.id) return { ok: false, error: r.error || "server_error" };
  return { ok: true, id: r.data.id, dataUrl };
}

/* ------------------------------ form model ---------------------------- */
export interface PartnerForm {
  name: string;
  phone: string;
  email: string;
  nid: string;
  shopName: string;
  category: string;
  licenceNo: string;
  vehicleType: "bike" | "cng" | "car" | "bicycle";
  vehicleModel: string;
  vehicleReg: string;
  tradeNo: string;
  faceReadyAt: string;
  presentAreaId: string;
  presentLine: string;
  permAreaId: string;
  permLine: string;
  accMethod: "bkash" | "nagad" | "bank";
  accName: string;
  accNumber: string;
  accBank: string;
  notes: string;
  agree: boolean;
}

export function emptyPartnerForm(): PartnerForm {
  return {
    name: "",
    phone: "",
    email: "",
    nid: "",
    shopName: "",
    category: "",
    licenceNo: "",
    vehicleType: "bike",
    vehicleModel: "",
    vehicleReg: "",
    tradeNo: "",
    faceReadyAt: "",
    presentAreaId: "",
    presentLine: "",
    permAreaId: "",
    permLine: "",
    accMethod: "bkash",
    accName: "",
    accNumber: "",
    accBank: "",
    notes: "",
    agree: false,
  };
}

export interface PhotoRef {
  id: string;
  preview?: string;
}

export interface PartnerPhotos {
  nidFront: PhotoRef | null;
  nidBack: PhotoRef | null;
  selfie: PhotoRef | null;
  licencePhoto: PhotoRef | null;
  vehiclePhoto: PhotoRef | null;
  tradeLicencePhoto: PhotoRef | null;
  shop: PhotoRef[];
}

export function emptyPartnerPhotos(): PartnerPhotos {
  return {
    nidFront: null,
    nidBack: null,
    selfie: null,
    licencePhoto: null,
    vehiclePhoto: null,
    tradeLicencePhoto: null,
    shop: [],
  };
}

export function formFromApplication(app: PartnerApplication): { form: PartnerForm; photos: PartnerPhotos } {
  const d = (app.data || {}) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  const addr = (v: unknown) => (v && typeof v === "object" ? (v as Partial<PartnerAddress>) : {});
  const acc = (v: unknown) => (v && typeof v === "object" ? (v as Partial<PartnerAccount>) : {});
  const pres = addr(d.presentAddress);
  const perm = addr(d.permanentAddress);
  const account = acc(d.account);
  const form: PartnerForm = {
    ...emptyPartnerForm(),
    name: app.type === "rider" ? s(d.fullName) : s(d.ownerName),
    phone: s(d.phone).replace(/^\+880/, "0"),
    email: s(d.email),
    nid: s(d.nidNumber),
    shopName: s(d.shopName),
    category: s(d.category),
    licenceNo: s(d.licenceNumber),
    vehicleType: (["bike", "cng", "car", "bicycle"].includes(s(d.vehicleType)) ? s(d.vehicleType) : "bike") as PartnerForm["vehicleType"],
    vehicleModel: s(d.vehicleModel),
    vehicleReg: s(d.vehicleReg),
    tradeNo: s(d.tradeLicenceNo),
    faceReadyAt: s(d.faceReadyAt),
    presentAreaId: s(pres.areaId),
    presentLine: s(pres.line),
    permAreaId: s(perm.areaId),
    permLine: s(perm.line),
    accMethod: (["bkash", "nagad", "bank"].includes(s(account.method)) ? s(account.method) : "bkash") as PartnerForm["accMethod"],
    accName: s(account.name),
    accNumber: s(account.number),
    accBank: s(account.bankName),
    notes: s(d.notes),
    agree: !!d.agreeTerms,
  };
  const ph = (v: unknown): PhotoRef | null => (typeof v === "string" && v ? { id: v } : null);
  const shopRaw = Array.isArray(d.shopPhotos) ? (d.shopPhotos as unknown[]) : [];
  const photos: PartnerPhotos = {
    nidFront: ph(d.nidFront),
    nidBack: ph(d.nidBack),
    selfie: ph(d.selfiePhoto),
    licencePhoto: ph(d.licencePhoto),
    vehiclePhoto: ph(d.vehiclePhoto),
    tradeLicencePhoto: ph(d.tradeLicencePhoto),
    shop: shopRaw.map(ph).filter((x): x is PhotoRef => !!x),
  };
  return { form, photos };
}

export function buildApplicationData(
  kind: PartnerKind,
  form: PartnerForm,
  photos: PartnerPhotos,
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    phone: normalizePhoneForApi(form.phone),
    nidNumber: form.nid,
    email: form.email.trim(),
    nidFront: photos.nidFront?.id || "",
    nidBack: photos.nidBack?.id || "",
    selfiePhoto: photos.selfie?.id || "",
    faceReadyAt: form.faceReadyAt,
    notes: form.notes.trim(),
    agreeTerms: true,
    presentAddress: { areaId: form.presentAreaId, line: form.presentLine.trim() },
    permanentAddress: { areaId: form.permAreaId, line: form.permLine.trim() },
    account: {
      method: form.accMethod,
      name: form.accName.trim(),
      number: form.accNumber.replace(/[\s-]/g, ""),
      bankName: form.accMethod === "bank" ? form.accBank.trim() : "",
    },
  };
  if (kind === "merchant") {
    return {
      ...base,
      ownerName: form.name.trim(),
      shopName: form.shopName.trim(),
      category: form.category,
      shopPhotos: photos.shop.map((p) => p.id),
      tradeLicenceNo: form.tradeNo.trim(),
      tradeLicencePhoto: photos.tradeLicencePhoto?.id || "",
    };
  }
  return {
    ...base,
    fullName: form.name.trim(),
    licenceNumber: form.licenceNo.trim().toUpperCase(),
    licencePhoto: photos.licencePhoto?.id || "",
    vehicleType: form.vehicleType,
    vehicleModel: form.vehicleModel.trim(),
    vehicleReg: form.vehicleReg.trim().toUpperCase(),
    vehiclePhoto: photos.vehiclePhoto?.id || "",
  };
}

/* --------------------------- public catalogue ------------------------- */
export interface CatalogResponse {
  ok: true;
  products: PartnerProduct[];
  total: number;
  categories: FeeCategory[];
}

export async function fetchCatalog(params: { q?: string; category?: string; limit?: number } = {}): Promise<ApiResult<CatalogResponse>> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.category) qs.set("category", params.category);
  if (params.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return partnerApi<CatalogResponse>(`/v1/catalog/products${suffix}`);
}
