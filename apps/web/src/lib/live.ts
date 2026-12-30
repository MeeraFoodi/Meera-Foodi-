/**
 * Live Worker API client for customer orders, rides and parcels.
 * Replaces the old on-device fake order / auto-progress flows with real
 * `/v1/orders` and `/v1/bookings` calls (cash on delivery only).
 */
import { apiBase } from "./livemap";
import type { Order, OrderReview, OrderStatus, Parcel, Ride, RideStatus, VehicleType } from "./types";

export interface LiveResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  field?: string;
  status?: number;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<LiveResult<T>> {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? window.setTimeout(() => ctrl.abort(), 20000) : 0;
  try {
    const res = await fetch(apiBase() + path, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    });
    let json: Record<string, unknown> = {};
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      json = {};
    }
    if (res.ok && json.ok !== false) return { ok: true, status: res.status, data: json as T };
    return {
      ok: false,
      status: res.status,
      error: typeof json.error === "string" ? json.error : `http_${res.status}`,
      field: typeof json.field === "string" ? json.field : undefined,
    };
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === "AbortError";
    return { ok: false, status: 0, error: aborted ? "timeout" : "network" };
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

/* ------------------------------- wire types ------------------------------ */
export interface LivePoint {
  name: string;
  label: string;
  lat: number;
  lng: number;
}
export interface LiveRider {
  id?: string;
  name: string;
  phone?: string;
  vehicleType?: string;
  vehicleModel?: string;
  rating?: number;
}
export interface LiveOrderItem {
  productId: string;
  variantIndex?: number;
  nameEn: string;
  nameBn: string;
  variantEn?: string;
  variantBn?: string;
  emoji: string;
  unitPrice: number;
  qty: number;
  lineTotal: number;
  imageUrl?: string;
}
export interface LiveOrderReview {
  id?: string;
  productId: string;
  variantIndex?: number;
  stars: number;
  text: string;
  createdAt?: number;
  status?: string;
}
export interface LiveOrder {
  id: string;
  kind: "order";
  batchId?: string;
  service: string;
  status: "searching" | "accepted" | "arrived" | "picked_up" | "delivered" | "cancelled" | "expired";
  payment: "cash";
  store: { id: string; service: string; en: string; bn: string; emoji: string; fee: number; areaEn?: string; areaBn?: string; lat?: number; lng?: number };
  pickup: LivePoint;
  drop: LivePoint;
  items: LiveOrderItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  discount?: number;
  couponCode?: string;
  couponSkipped?: string;
  total: number;
  km?: number;
  durationS?: number;
  deliveryOtp?: string;
  customer: { name: string; phone: string };
  note?: string;
  createdAt: number;
  acceptedAt?: number;
  arrivedAt?: number;
  pickedUpAt?: number;
  deliveredAt?: number;
  cancelledAt?: number;
  rider?: LiveRider | null;
  riderLocation?: { lat: number; lng: number; at?: number; stale?: boolean } | null;
  rating?: { stars: number; at?: number } | null;
  reviews?: LiveOrderReview[];
}
export interface LiveBooking {
  id: string;
  kind: "ride" | "parcel";
  service: string;
  status: "searching" | "accepted" | "arrived" | "in_progress" | "completed" | "cancelled" | "expired";
  payment: "cash";
  pickup: LivePoint;
  drop: LivePoint;
  km: number;
  durationS: number;
  fare: number;
  pickupOtp?: string;
  customer: { name: string; phone: string };
  note?: string;
  createdAt: number;
  acceptedAt?: number;
  arrivedAt?: number;
  startedAt?: number;
  completedAt?: number;
  cancelledAt?: number;
  rider?: LiveRider | null;
  riderLocation?: { lat: number; lng: number; at?: number; stale?: boolean } | null;
  rating?: { stars: number; at?: number } | null;
}

export interface LiveNotification {
  id: string;
  kind: string;
  ref: string;
  title: string;
  titleBn: string;
  body: string;
  bodyBn: string;
  at: number;
}
export interface LiveTicket {
  id: string;
  status: "open" | "resolved";
  subject: string;
  orderId?: string;
  createdAt: number;
  updatedAt: number;
  history: { at: number; by: string; message: string; status?: string }[];
}

export const ORDER_ID_RE = /^OD-[A-F0-9]{10}$/;
export const BOOKING_ID_RE = /^(RD|PL)-[A-F0-9]{10}$/;
export const TICKET_ID_RE = /^ST-[A-F0-9]{10}$/;

const NOTIFY_KEY_STORAGE = "meera-foodi-notify-key";
const cs = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
/** Random per-browser device key so the Worker can file in-app notifications without a phone number. */
export function deviceNotifyKey(): string {
  try {
    const saved = window.localStorage.getItem(NOTIFY_KEY_STORAGE);
    if (saved && /^[A-Za-z0-9_-]{16,64}$/.test(saved)) return saved;
    const bytes = new Uint8Array(24);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    let key = "";
    for (let i = 0; i < bytes.length; i++) key += cs[bytes[i] % cs.length];
    window.localStorage.setItem(NOTIFY_KEY_STORAGE, key);
    return key;
  } catch {
    return "813742690137426901374269";
  }
}

const iso = (ms?: number) => (ms && ms > 0 ? new Date(ms).toISOString() : "");

function pushEvent<T extends { status: string; at: string }>(list: T[], status: T["status"], ms?: number, note?: string) {
  if (ms && ms > 0) list.push({ status, at: iso(ms), ...(note ? { note } : {}) } as T);
}

/* ------------------------------- mapping --------------------------------- */
export function liveOrderToLocal(o: LiveOrder): Order {
  const statusMap: Record<LiveOrder["status"], OrderStatus> = {
    searching: "placed",
    accepted: "rider_assigned",
    arrived: "rider_at_store",
    picked_up: "picked_up",
    delivered: "delivered",
    cancelled: "cancelled",
    expired: "cancelled",
  };
  const status = statusMap[o.status] || "placed";
  const events: Order["events"] = [{ status: "placed", at: iso(o.createdAt) }];
  pushEvent(events, "rider_assigned", o.acceptedAt);
  pushEvent(events, "rider_at_store", o.arrivedAt);
  pushEvent(events, "picked_up", o.pickedUpAt);
  pushEvent(events, "delivered", o.deliveredAt);
  pushEvent(events, "cancelled", o.cancelledAt || (o.status === "expired" ? o.createdAt : undefined));
  return {
    id: o.id,
    batchId: o.batchId || undefined,
    storeId: o.store.id,
    storeName: o.store.en,
    storeNameBn: o.store.bn || o.store.en,
    items: (o.items || []).map((it) => ({
      productId: it.productId,
      variantIndex: Number(it.variantIndex) || 0,
      name: it.nameEn,
      nameBn: it.nameBn || it.nameEn,
      price: it.unitPrice,
      qty: it.qty,
      emoji: it.emoji || "🍽️",
    })),
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    discount: o.discount || 0,
    total: o.total,
    status,
    paymentMethod: "cod",
    address: o.drop?.label || o.drop?.name || "",
    phone: o.customer?.phone || "",
    note: o.note || undefined,
    couponCode: o.couponCode || undefined,
    couponSkipped: o.couponSkipped || undefined,
    events,
    createdAt: iso(o.createdAt),
    riderId: o.rider?.id,
    riderName: o.rider?.name,
    riderPhone: o.rider?.phone,
    riderRating: o.rider?.rating,
    deliveryOtp: o.deliveryOtp,
    etaMin: o.durationS ? Math.max(1, Math.round(o.durationS / 60)) : undefined,
    storeArea: o.store?.areaEn || o.store?.areaBn,
    pickupCoords: o.pickup ? { lat: o.pickup.lat, lng: o.pickup.lng } : undefined,
    dropCoords: o.drop ? { lat: o.drop.lat, lng: o.drop.lng } : undefined,
    trackCode: o.id,
    reviews: (o.reviews || []).map((r): OrderReview => ({
      productId: r.productId,
      variantIndex: Number(r.variantIndex) || 0,
      stars: Number(r.stars) || 0,
      text: r.text || "",
      createdAt: iso(r.createdAt),
    })),
  };
}

export function liveBookingToRide(b: LiveBooking): Ride {
  const statusMap: Record<LiveBooking["status"], RideStatus> = {
    searching: "searching",
    accepted: "accepted",
    arrived: "arrived",
    in_progress: "started",
    completed: b.rating ? "rated" : "paid",
    cancelled: "cancelled",
    expired: "cancelled",
  };
  const status = statusMap[b.status] || "searching";
  const events: Ride["events"] = [{ status: "searching", at: iso(b.createdAt) }];
  pushEvent(events, "accepted", b.acceptedAt);
  pushEvent(events, "arrived", b.arrivedAt);
  pushEvent(events, "started", b.startedAt);
  pushEvent(events, "completed", b.completedAt);
  pushEvent(events, "paid", b.status === "completed" && !b.rating ? b.completedAt : undefined);
  pushEvent(events, "rated", b.rating ? b.rating.at : undefined);
  pushEvent(events, "cancelled", b.cancelledAt);
  const v = (["bike", "cng", "car"] as VehicleType[]).includes(b.service as VehicleType) ? (b.service as VehicleType) : "bike";
  return {
    id: b.id,
    pickup: b.pickup?.label || b.pickup?.name || "",
    dropoff: b.drop?.label || b.drop?.name || "",
    vehicle: v,
    distanceKm: b.km,
    durationMin: Math.max(1, Math.round((b.durationS || 0) / 60)),
    fare: b.fare,
    status,
    paymentMethod: "cod",
    events,
    createdAt: iso(b.createdAt),
    riderId: b.rider?.id,
    riderName: b.rider?.name,
    riderPhone: b.rider?.phone,
    riderRating: b.rider?.rating,
    riderVehicle: b.rider?.vehicleModel || b.rider?.vehicleType || "",
    otp: b.pickupOtp || "••••",
    rating: b.rating?.stars,
    pickupCoords: b.pickup ? { lat: b.pickup.lat, lng: b.pickup.lng } : undefined,
    dropCoords: b.drop ? { lat: b.drop.lat, lng: b.drop.lng } : undefined,
    trackCode: b.id,
  };
}

export function liveBookingToParcel(b: LiveBooking, prev?: Pick<Parcel, "weightKg" | "parcelType" | "note">): Parcel {
  const statusMap: Record<LiveBooking["status"], OrderStatus> = {
    searching: "placed",
    accepted: "rider_assigned",
    arrived: "rider_assigned",
    in_progress: "on_the_way",
    completed: "delivered",
    cancelled: "cancelled",
    expired: "cancelled",
  };
  const status = statusMap[b.status] || "placed";
  const events: Parcel["events"] = [{ status: "placed", at: iso(b.createdAt) }];
  pushEvent(events, "rider_assigned", b.acceptedAt);
  pushEvent(events, "on_the_way", b.startedAt);
  pushEvent(events, "delivered", b.completedAt);
  pushEvent(events, "cancelled", b.cancelledAt);
  return {
    id: b.id,
    pickup: b.pickup?.label || b.pickup?.name || "",
    dropoff: b.drop?.label || b.drop?.name || "",
    weightKg: prev?.weightKg ?? 1,
    parcelType: prev?.parcelType ?? (b.service || "parcel"),
    note: b.note || prev?.note,
    fee: b.fare,
    status,
    paymentMethod: "cod",
    events,
    createdAt: iso(b.createdAt),
    riderId: b.rider?.id,
    riderName: b.rider?.name,
    riderPhone: b.rider?.phone,
    riderRating: b.rider?.rating,
    rating: b.rating?.stars,
    otp: b.pickupOtp || "",
    pickupCoords: b.pickup ? { lat: b.pickup.lat, lng: b.pickup.lng } : undefined,
    dropCoords: b.drop ? { lat: b.drop.lat, lng: b.drop.lng } : undefined,
    trackCode: b.id,
  };
}

/* --------------------------------- API ----------------------------------- */
type Json = Record<string, unknown>;

export async function createLiveOrder(body: Json): Promise<LiveResult<LiveOrder>> {
  const r = await request<Json>("POST", "/v1/orders", body);
  if (!r.ok) return { ...r, data: undefined };
  const order = r.data?.order as LiveOrder | undefined;
  if (!order || !order.id) return { ok: false, error: "order_failed" };
  return { ok: true, data: order, status: r.status };
}

export interface LiveOrderBatch {
  id: string;
  count: number;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  couponApplied: number;
  couponSkipped: number;
}

/** Places a multi-store checkout; each store becomes its own order with its own fee, rider and PIN. */
export async function createLiveOrdersBatch(body: Json): Promise<LiveResult<{ orders: Order[]; batch: LiveOrderBatch }>> {
  const r = await request<Json>("POST", "/v1/orders/multi", body);
  if (!r.ok) return { ...r, data: undefined };
  const raw = Array.isArray(r.data?.orders) ? (r.data!.orders as LiveOrder[]) : [];
  const orders = raw.map(liveOrderToLocal).filter((o) => o.id);
  if (!orders.length) return { ok: false, error: "order_failed" };
  const batchRaw = (r.data?.batch ?? {}) as Partial<LiveOrderBatch>;
  const batch: LiveOrderBatch = {
    id: String(batchRaw.id ?? ""),
    count: Number(batchRaw.count) || orders.length,
    subtotal: Number(batchRaw.subtotal) || orders.reduce((s, o) => s + o.subtotal, 0),
    deliveryFee: Number(batchRaw.deliveryFee) || orders.reduce((s, o) => s + o.deliveryFee, 0),
    discount: Number(batchRaw.discount) || orders.reduce((s, o) => s + o.discount, 0),
    total: Number(batchRaw.total) || orders.reduce((s, o) => s + o.total, 0),
    couponApplied: Number(batchRaw.couponApplied) || 0,
    couponSkipped: Number(batchRaw.couponSkipped) || 0,
  };
  return { ok: true, data: { orders, batch }, status: r.status };
}

export async function getLiveOrder(id: string): Promise<LiveResult<Order>> {
  const r = await request<Json>("GET", `/v1/orders/${encodeURIComponent(id)}`);
  const order = r.data?.order as LiveOrder | undefined;
  if (!r.ok || !order) return { ok: false, error: r.error || "not_found", status: r.status };
  return { ok: true, data: liveOrderToLocal(order) };
}

export async function cancelLiveOrder(id: string, reason = "customer_cancelled"): Promise<LiveResult<Order>> {
  const r = await request<Json>("POST", `/v1/orders/${encodeURIComponent(id)}/cancel`, { reason });
  const order = r.data?.order as LiveOrder | undefined;
  if (!r.ok || !order) return { ok: false, error: r.error || "cancel_failed", status: r.status };
  return { ok: true, data: liveOrderToLocal(order) };
}

export async function rateLiveOrder(id: string, stars: number): Promise<LiveResult<Order>> {
  const r = await request<Json>("POST", `/v1/orders/${encodeURIComponent(id)}/rate`, { stars });
  const order = r.data?.order as LiveOrder | undefined;
  if (!r.ok || !order) return { ok: false, error: r.error || "rate_failed", status: r.status };
  return { ok: true, data: liveOrderToLocal(order) };
}

export async function submitLiveOrderReview(
  orderId: string,
  body: { productId: string; variant?: number; stars: number; text: string },
): Promise<LiveResult<Order>> {
  const r = await request<Json>("POST", `/v1/orders/${encodeURIComponent(orderId)}/reviews`, body);
  const order = r.data?.order as LiveOrder | undefined;
  if (!r.ok || !order) return { ok: false, error: r.error || "review_failed", status: r.status };
  return { ok: true, data: liveOrderToLocal(order), status: r.status };
}

export async function createLiveBooking(body: Json): Promise<LiveResult<LiveBooking>> {
  const r = await request<Json>("POST", "/v1/bookings", body);
  const booking = r.data?.booking as LiveBooking | undefined;
  if (!r.ok || !booking || !booking.id) return { ok: false, error: r.error || "booking_failed", status: r.status };
  return { ok: true, data: booking };
}

export async function getLiveBooking(id: string): Promise<LiveResult<LiveBooking>> {
  const r = await request<Json>("GET", `/v1/bookings/${encodeURIComponent(id)}`);
  const booking = r.data?.booking as LiveBooking | undefined;
  if (!r.ok || !booking) return { ok: false, error: r.error || "not_found", status: r.status };
  return { ok: true, data: booking };
}

export async function cancelLiveBooking(id: string, reason = "customer_cancelled"): Promise<LiveResult<LiveBooking>> {
  const r = await request<Json>("POST", `/v1/bookings/${encodeURIComponent(id)}/cancel`, { reason });
  const booking = r.data?.booking as LiveBooking | undefined;
  if (!r.ok || !booking) return { ok: false, error: r.error || "cancel_failed", status: r.status };
  return { ok: true, data: booking };
}

export async function rateLiveBooking(id: string, stars: number): Promise<LiveResult<LiveBooking>> {
  const r = await request<Json>("POST", `/v1/bookings/${encodeURIComponent(id)}/rate`, { stars });
  const booking = r.data?.booking as LiveBooking | undefined;
  if (!r.ok || !booking) return { ok: false, error: r.error || "rate_failed", status: r.status };
  return { ok: true, data: booking };
}

/* --------------------- notifications + support tickets ------------------- */
export async function listLiveNotifications(key: string): Promise<LiveResult<{ notifications: LiveNotification[] }>> {
  const r = await request<{ notifications?: LiveNotification[] }>("POST", "/v1/notifications/list", { key });
  if (!r.ok || !r.data) return { ok: false, error: r.error, status: r.status };
  return { ok: true, data: { notifications: Array.isArray(r.data.notifications) ? r.data.notifications : [] }, status: r.status };
}

export async function createSupportTicket(body: {
  name: string;
  phone: string;
  subject: string;
  message: string;
  orderId?: string;
  notifyKey?: string;
}): Promise<LiveResult<LiveTicket>> {
  const r = await request<{ ticket?: LiveTicket }>("POST", "/v1/support/tickets", body);
  if (!r.ok || !r.data?.ticket) return { ok: false, error: r.error || "ticket_failed", status: r.status };
  return { ok: true, data: r.data.ticket, status: r.status };
}

export async function getSupportTicket(id: string): Promise<LiveResult<LiveTicket>> {
  const r = await request<{ ticket?: LiveTicket }>("GET", `/v1/support/tickets/${encodeURIComponent(id)}`);
  if (!r.ok || !r.data?.ticket) return { ok: false, error: r.error || "not_found", status: r.status };
  return { ok: true, data: r.data.ticket, status: r.status };
}

export async function replySupportTicket(id: string, message: string): Promise<LiveResult<LiveTicket>> {
  const r = await request<{ ticket?: LiveTicket }>("POST", `/v1/support/tickets/${encodeURIComponent(id)}/reply`, { message });
  if (!r.ok || !r.data?.ticket) return { ok: false, error: r.error || "reply_failed", status: r.status };
  return { ok: true, data: r.data.ticket, status: r.status };
}


/* ------------------------ public merchant catalogue ---------------------- */
export interface LiveCatalogProduct {
  id: string;
  merchantId?: string;
  storeId?: string;
  shopName: string;
  name: string;
  nameBn?: string;
  category: string;
  price: number;
  unit?: string;
  stock?: number | null;
  description?: string;
  imageUrl?: string;
  emoji?: string;
  service?: string;
  deliveryFee?: number;
  status?: string;
  rating?: number;
  reviewCount?: number;
}
export interface LiveCatalogStore {
  id: string;
  service: string;
  category: string;
  emoji: string;
  name: string;
  nameBn: string;
  area: string;
  areaBn: string;
  lat: number;
  lng: number;
  deliveryFee: number;
  address?: string;
  productCount?: number;
  rating?: number;
  reviewCount?: number;
  open?: boolean;
  status?: "open" | "paused" | "busy" | "closed" | string;
  acceptingOrders?: boolean;
  pausedUntil?: number;
  busyUntil?: number;
  prepMinutes?: number;
  notice?: string;
  noticeBn?: string;
  openHours?: string;
}
export interface LiveCoupon {
  code: string;
  kind: "percent" | "flat" | "delivery" | string;
  value: number;
  cap: number;
  min: number;
  c1: string;
  c2: string;
  emoji: string;
  titleEn: string;
  titleBn: string;
  descEn: string;
  descBn: string;
}
export interface LiveCatalog {
  products: LiveCatalogProduct[];
  stores: LiveCatalogStore[];
}
/** Live active coupons managed from the admin console (falls back to bundled defaults on failure). */
export async function fetchPublicCoupons(): Promise<LiveResult<{ coupons: LiveCoupon[]; total: number }>> {
  const r = await request<Json>("GET", "/v1/coupons");
  if (!r.ok || !r.data) return { ok: false, error: r.error, status: r.status };
  const raw = (r.data as unknown as { coupons?: unknown }).coupons;
  const list = Array.isArray(raw) ? (raw as LiveCoupon[]).filter((c) => c && typeof c.code === "string" && c.code) : [];
  return { ok: true, status: r.status, data: { coupons: list, total: list.length } };
}
export async function fetchPublicCatalog(): Promise<LiveResult<LiveCatalog>> {
  const r = await request<{ products?: LiveCatalogProduct[]; stores?: LiveCatalogStore[] }>("GET", "/v1/catalog/products?limit=120");
  if (!r.ok || !r.data) return { ok: false, error: r.error, status: r.status };
  return {
    ok: true,
    status: r.status,
    data: {
      products: Array.isArray(r.data.products) ? r.data.products : [],
      stores: Array.isArray(r.data.stores) ? r.data.stores : [],
    },
  };
}

/* --------------------------- product reviews ----------------------------- */
export interface LiveReview {
  id: string;
  productId: string;
  variantIndex?: number;
  storeId?: string;
  storeNameEn?: string;
  storeNameBn?: string;
  productNameEn?: string;
  productNameBn?: string;
  variantEn?: string;
  variantBn?: string;
  emoji?: string;
  customerName: string;
  stars: number;
  text: string;
  createdAt: number;
}
export interface LiveReviewsResult {
  reviews: LiveReview[];
  total: number;
  rating: { average: number; count: number };
  breakdown: Record<string, number>;
}
export async function fetchProductReviews(productId: string): Promise<LiveResult<LiveReviewsResult>> {
  const r = await request<Json>("GET", `/v1/reviews?productId=${encodeURIComponent(productId)}`);
  if (!r.ok || !r.data) return { ok: false, error: r.error || "not_found", status: r.status };
  const d = r.data as unknown as LiveReviewsResult;
  return {
    ok: true,
    status: r.status,
    data: {
      reviews: Array.isArray(d.reviews) ? d.reviews : [],
      total: Number(d.total) || 0,
      rating: { average: Number(d.rating?.average) || 0, count: Number(d.rating?.count) || 0 },
      breakdown: d.breakdown || {},
    },
  };
}

export const LIVE_ERROR_TEXT: Record<string, { bn: string; en: string }> = {
  network: { bn: "নেটওয়ার্ক সমস্যা — ইন্টারনেট দেখে আবার চেষ্টা করুন।", en: "Network problem — check your connection and try again." },
  timeout: { bn: "সার্ভার সাড়া দিতে দেরি করছে — আবার চেষ্টা করুন।", en: "The server took too long — please try again." },
  rate_limited: { bn: "একটু পরেই আবার চেষ্টা করুন (অনেক বেশি রিকোয়েস্ট)।", en: "Please try again shortly (too many requests)." },
  invalid_store: { bn: "দোকানটি এখন পাওয়া যাচ্ছে না।", en: "This store is not available right now." },
  invalid_item: { bn: "কার্টে থাকা একটি পণ্য এখন পাওয়া যাচ্ছে না।", en: "One of the items in your cart is no longer available." },
  invalid_items: { bn: "কার্টে পণ্য নেই বা সঠিক নয়।", en: "Your cart is empty or invalid." },
  out_of_stock: { bn: "পর্যাপ্ত স্টক নেই।", en: "Not enough stock available." },
  invalid_qty: { bn: "পরিমাণ সঠিক নয় (সর্বোচ্চ ২০টি)।", en: "Invalid quantity (maximum 20)." },
  invalid_variant: { bn: "পণ্যের অপশনটি সঠিক নয়।", en: "The selected product option is invalid." },
  invalid_customer_name: { bn: "আপনার নাম লিখুন।", en: "Please enter your name." },
  invalid_phone: { bn: "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।", en: "Enter a valid 11-digit mobile number." },
  outside_bd: { bn: "ঠিকানাটি বাংলাদেশের বাইরে মনে হচ্ছে — এলাকা ঠিক করুন।", en: "That address looks outside Bangladesh — check the area." },
  invalid_delivery: { bn: "ডেলিভারি ঠিকানার অবস্থান সঠিক নয়।", en: "Delivery address location is invalid." },
  store_paused: { bn: "দোকানটি এখন অর্ডার নিচ্ছে না — একটু পরে আবার চেষ্টা করুন।", en: "This store is not taking orders right now — please try again later." },
  invalid_coupon: { bn: "কুপন কোডটি সঠিক নয়।", en: "This coupon code is invalid." },
  coupon_min_order: { bn: "এই কুপনের জন্য ন্যূনতম অর্ডার পূরণ হয়নি।", en: "Your order does not meet this coupon's minimum." },
  invalid_kind: { bn: "বুকিংয়ের ধরন সঠিক নয়।", en: "Invalid booking type." },
  invalid_service: { bn: "সেবাটি সঠিক নয়।", en: "Invalid service." },
  invalid_pickup: { bn: "পিকআপ লোকেশন সঠিক নয়।", en: "Pickup location is invalid." },
  invalid_drop: { bn: "গন্তব্য লোকেশন সঠিক নয়।", en: "Drop-off location is invalid." },
  invalid_distance: { bn: "দূরত্ব সঠিক নয় — রুট আবার হিসাব করুন।", en: "Invalid distance — recalculate the route." },
  invalid_duration: { bn: "সময় সঠিক নয় — রুট আবার হিসাব করুন।", en: "Invalid duration — recalculate the route." },
  parcel_note_required: { bn: "পার্সেলের নোট লিখুন।", en: "Please add a note about the parcel." },
  not_found: { bn: "রেকর্ডটি পাওয়া যায়নি।", en: "Record not found." },
  already_finished: { bn: "এটি আগেই শেষ হয়ে গেছে।", en: "This has already finished." },
  order_picked_up: { bn: "পিকআপের পর অর্ডার বাতিল করা যায় না।", en: "An order cannot be cancelled after pickup." },
  trip_started: { bn: "ট্রিপ শুরু হয়ে গেছে — বাতিল করা যায় না।", en: "The trip has already started." },
  already_rated: { bn: "আগেই রেটিং দেওয়া হয়েছে।", en: "Already rated." },
  already_reviewed: { bn: "এই পণ্যটির রিভিউ আগেই দেওয়া হয়েছে।", en: "You already reviewed this item." },
  not_completed: { bn: "ডেলিভারি সম্পন্ন হলেই রেটিং বা রিভিউ দেওয়া যায়।", en: "You can rate or review after delivery." },
  invalid_rating: { bn: "রেটিং ১ থেকে ৫ তারার মধ্যে দিন।", en: "Rating must be between 1 and 5 stars." },
  invalid_review_text: { bn: "রিভিউতে কমপক্ষে ২টি অক্ষর লিখুন (সর্বোচ্চ ৬০০)।", en: "Write at least 2 characters (maximum 600)." },
  ticket_resolved: { bn: "টিকেটটি সমাধান হিসেবে বন্ধ করা হয়েছে।", en: "This ticket has been marked resolved." },
  invalid_name: { bn: "নাম লিখুন (কমপক্ষে ২ অক্ষর)।", en: "Enter your name (at least 2 characters)." },
  invalid_subject: { bn: "বিষয় লিখুন।", en: "Enter a subject." },
  invalid_message: { bn: "বার্তাটি একটু বিস্তারিত লিখুন।", en: "Please write a little more detail." },
  invalid_key: { bn: "ডিভাইস কী সঠিক নয়।", en: "Invalid device key." },
};

export function liveErrorText(code: string | undefined, locale: "bn" | "en"): string {
  const item = LIVE_ERROR_TEXT[code || ""];
  if (item) return locale === "bn" ? item.bn : item.en;
  return locale === "bn" ? "কিছু ভুল হয়েছে — আবার চেষ্টা করুন।" : "Something went wrong — please try again.";
}
