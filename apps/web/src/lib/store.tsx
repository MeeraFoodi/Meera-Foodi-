"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createInitialState } from "./seed";
import { makeId } from "./format";
import { makeTrackCode } from "./livemap";
import { deviceNotifyKey, fetchPublicCatalog, listLiveNotifications } from "./live";
import type {
  Address,
  AppNotification,
  AppSettings,
  AppState,
  CheckoutDetails,
  CustomRequest,
  Locale,
  MerchantApplication,
  Order,
  OrderStatus,
  Parcel,
  PaymentMethod,
  Product,
  Ride,
  RideStatus,
  RiderApplication,
  ServiceKey,
  Store,
  ThemeMode,
  VehicleType,
} from "./types";

const STORAGE_KEY = "meera-foodi-state-v1";
const VERSION_KEY = "meera-foodi-version";
const STATE_VERSION = "4";

export interface Toast {
  id: number;
  message: string;
  tone: "success" | "error" | "info";
}

interface Result {
  ok: boolean;
  message: string;
  id?: string;
}

interface PlaceInput {
  label: string;
  bn?: string;
}

interface AppContextValue {
  state: AppState;
  hydrated: boolean;
  /** True once the first public merchant catalogue sync attempt finished (success or failure). */
  catalogReady: boolean;
  authed: boolean;
  toast: Toast | null;
  notify: (message: string, tone?: Toast["tone"]) => void;
  dismissToast: () => void;
  // auth
  login: (profile: { name: string; phone: string; email?: string }) => void;
  logout: () => void;
  // preferences
  setLocale: (locale: Locale) => void;
  setTheme: (theme: ThemeMode) => void;
  // cart
  addToCart: (productId: string, qty?: number) => void;
  setCartQty: (productId: string, qty: number) => void;
  clearCart: () => void;
  applyCoupon: (code: string) => Result;
  removeCoupon: () => void;
  totalsFor: (storeId: string, couponCode?: string) => { subtotal: number; deliveryFee: number; discount: number; total: number };
  // orders
  placeOrder: (details: CheckoutDetails) => Result;
  advanceOrder: (orderId: string, status: OrderStatus, opts?: { riderName?: string; note?: string }) => Result;
  cancelOrder: (orderId: string) => Result;
  /** Upsert a server-backed order/ride/parcel view (Worker is the source of truth). */
  saveLiveOrder: (order: Order) => void;
  saveLiveRide: (ride: Ride) => void;
  saveLiveParcel: (parcel: Parcel) => void;
  /** Pull device notifications filed by the Worker into the local inbox. */
  syncNotifications: () => Promise<void>;
  /** Merge approved merchant storefronts/products from the Worker into the catalogue. */
  syncCatalog: () => Promise<void>;
  // rides
  requestRide: (input: {
    pickup: PlaceInput;
    dropoff: PlaceInput;
    vehicle: VehicleType;
    distanceKm: number;
    durationMin: number;
    paymentMethod: PaymentMethod;
  }) => Result;
  advanceRide: (rideId: string, status: RideStatus, opts?: { riderName?: string; note?: string }) => Result;
  rateRide: (rideId: string, rating: number) => void;
  // parcels
  createParcel: (input: {
    pickup: string;
    dropoff: string;
    weightKg: number;
    parcelType: string;
    note?: string;
    fee: number;
    paymentMethod: PaymentMethod;
  }) => Result;
  advanceParcel: (parcelId: string, status: OrderStatus, opts?: { riderName?: string; note?: string }) => Result;
  // custom
  createCustomRequest: (input: { title: string; details: string; budget: number; address: string; phone: string }) => Result;
  updateCustomRequest: (id: string, patch: Partial<Pick<CustomRequest, "status" | "quote">>) => void;
  // wallet & profile
  topUpWallet: (amount: number) => Result;
  updateProfile: (patch: { name?: string; phone?: string; email?: string }) => void;
  saveAddress: (address: Omit<Address, "id"> & { id?: string }) => void;
  removeAddress: (id: string) => void;
  markAllRead: () => void;
  pushNotification: (input: Omit<AppNotification, "id" | "at" | "read">) => void;
  // applications
  submitMerchantApplication: (input: Omit<MerchantApplication, "id" | "status" | "submittedAt">) => Result;
  reviewMerchantApplication: (id: string, decision: "approved" | "rejected", reason?: string) => Result;
  submitRiderApplication: (input: Omit<RiderApplication, "id" | "status" | "submittedAt">) => Result;
  reviewRiderApplication: (id: string, decision: "approved" | "rejected", reason?: string) => Result;
  // merchant tools
  merchantUpsertProduct: (product: Omit<Product, "id" | "storeId"> & { id?: string }) => Result;
  merchantDeleteProduct: (productId: string) => void;
  merchantToggleStore: (storeId: string) => void;
  // rider tools
  setRiderOnline: (online: boolean) => void;
  // admin
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadState(): AppState {
  if (typeof window === "undefined") return createInitialState();
  try {
    if (window.localStorage.getItem(VERSION_KEY) !== STATE_VERSION) {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.setItem(VERSION_KEY, STATE_VERSION);
      return createInitialState();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const base = createInitialState();
    return {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      settings: { ...base.settings, ...(parsed.settings ?? {}), enabledServices: { ...base.settings.enabledServices, ...(parsed.settings?.enabledServices ?? {}) } },
      stores: parsed.stores?.length ? parsed.stores : base.stores,
      products: parsed.products?.length ? parsed.products : base.products,
    };
  } catch {
    return createInitialState();
  }
}

export function couponDiscount(codeRaw: string | undefined, subtotal: number, deliveryFee: number) {
  const code = (codeRaw ?? "").trim().toUpperCase();
  if (!code) return { discount: 0, label: "" };
  if (code === "MEERA20") {
    if (subtotal < 300) return { discount: 0, label: "" };
    return { discount: Math.min(120, Math.round(subtotal * 0.2)), label: "MEERA20" };
  }
  if (code === "FREEDEL") {
    if (subtotal < 499) return { discount: 0, label: "" };
    return { discount: deliveryFee, label: "FREEDEL" };
  }
  if (code === "FLAT50") {
    if (subtotal < 400) return { discount: 0, label: "" };
    return { discount: 50, label: "FLAT50" };
  }
  return { discount: 0, label: "" };
}

export const COUPONS = [
  { code: "MEERA20", descBn: "২০% ছাড় (সর্বোচ্চ ৳120), ন্যূনতম অর্ডার ৳300", descEn: "20% off up to ৳120, min order ৳300" },
  { code: "FREEDEL", descBn: "ফ্রি ডেলিভারি, ন্যূনতম অর্ডার ৳499", descEn: "Free delivery, min order ৳499" },
  { code: "FLAT50", descBn: "৳50 ছাড়, ন্যূনতম অর্ডার ৳400", descEn: "৳50 off, min order ৳400" },
];

/** Next sequential business id (e.g. MF-1002), based on the highest existing number so ids never collide. */
function nextSerialId(prefix: string, base: number, ids: string[]): string {
  let max = base - 1;
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  for (const id of ids) {
    const m = re.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${max + 1}`;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const [hydrated, setHydrated] = useState(false);
  const [catalogReady, setCatalogReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const loaded = loadState();
    setState(loaded);
    let isAuthed = false;
    try {
      isAuthed = window.localStorage.getItem("meera-foodi-authed") === "1";
    } catch {
      isAuthed = false;
    }
    setAuthed(isAuthed);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // storage full or unavailable — app still works in memory
    }
  }, [state, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.lang = state.locale === "bn" ? "bn" : "en";
  }, [state.theme, state.locale, hydrated]);

  const notify = useCallback((message: string, tone: Toast["tone"] = "success") => {
    const id = Date.now();
    setToast({ id, message, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const pushNotification = useCallback((input: Omit<AppNotification, "id" | "at" | "read">) => {
    setState((s) => ({
      ...s,
      notifications: [
        { ...input, id: makeId("nt"), at: new Date().toISOString(), read: false },
        ...s.notifications,
      ].slice(0, 40),
    }));
  }, []);

  const totalsFor = useCallback(
    (storeId: string, couponCode?: string) => {
      const store = state.stores.find((st) => st.id === storeId);
      const subtotal = state.cart.reduce((sum, line) => {
        const product = state.products.find((p) => p.id === line.productId);
        if (!product || product.storeId !== storeId) return sum;
        return sum + product.price * line.qty;
      }, 0);
      const deliveryFee = subtotal === 0 ? 0 : store?.deliveryFee ?? 40;
      const { discount } = couponDiscount(couponCode ?? state.coupon, subtotal, deliveryFee);
      return { subtotal, deliveryFee, discount, total: Math.max(0, subtotal + deliveryFee - discount) };
    },
    [state.cart, state.products, state.stores, state.coupon],
  );

  const addToCart = useCallback(
    (productId: string, qty = 1) => {
      setState((s) => {
        const product = s.products.find((p) => p.id === productId);
        if (!product || !product.active) return s;
        const existingStoreId = s.cart[0]
          ? s.products.find((p) => p.id === s.cart[0].productId)?.storeId
          : null;
        let cart = s.cart;
        if (existingStoreId && existingStoreId !== product.storeId) {
          cart = [];
        }
        const item = cart.find((line) => line.productId === productId);
        const nextQty = Math.min(product.stock, (item?.qty ?? 0) + qty);
        if (item) {
          cart = cart.map((line) => (line.productId === productId ? { ...line, qty: nextQty } : line));
        } else {
          cart = [...cart, { productId, qty: Math.min(qty, product.stock) }];
        }
        return { ...s, cart };
      });
    },
    [],
  );

  const setCartQty = useCallback((productId: string, qty: number) => {
    setState((s) => {
      const product = s.products.find((p) => p.id === productId);
      const max = product?.stock ?? 99;
      const safe = Math.max(0, Math.min(max, Math.floor(qty)));
      const cart =
        safe === 0
          ? s.cart.filter((line) => line.productId !== productId)
          : s.cart.map((line) => (line.productId === productId ? { ...line, qty: safe } : line));
      return { ...s, cart: cart.length ? cart : [], coupon: cart.length ? s.coupon : "" };
    });
  }, []);

  const clearCart = useCallback(() => setState((s) => ({ ...s, cart: [], coupon: "" })), []);

  const applyCoupon = useCallback(
    (codeRaw: string): Result => {
      const code = codeRaw.trim().toUpperCase();
      const storeId = state.cart[0]
        ? state.products.find((p) => p.id === state.cart[0].productId)?.storeId
        : undefined;
      if (!code) return { ok: false, message: "কুপন কোড লিখুন" };
      const subtotal = storeId ? totalsFor(storeId, "").subtotal : 0;
      const deliveryFee = storeId ? totalsFor(storeId, "").deliveryFee : 0;
      const { discount, label } = couponDiscount(code, subtotal, deliveryFee);
      if (!label) return { ok: false, message: "এই কুপনটি আপনার অর্ডারে প্রযোজ্য নয় বা মেয়াদ শেষ" };
      if (discount <= 0) return { ok: false, message: "এই কুপনের জন্য ন্যূনতম অর্ডার পূরণ হয়নি" };
      setState((s) => ({ ...s, coupon: code }));
      return { ok: true, message: `কুপন ${code} প্রয়োগ হয়েছে — ৳${discount} ছাড়` };
    },
    [state.cart, state.products, totalsFor],
  );

  const removeCoupon = useCallback(() => setState((s) => ({ ...s, coupon: "" })), []);

  const advanceOrder = useCallback(
    (orderId: string, status: OrderStatus, opts?: { riderName?: string; note?: string }): Result => {
      let ok = false;
      setState((s) => {
        const order = s.orders.find((o) => o.id === orderId);
        if (!order || order.status === "delivered" || order.status === "cancelled") return s;
        ok = true;
        const updated: Order = {
          ...order,
          status,
          riderName: opts?.riderName ?? order.riderName ?? (status === "rider_assigned" ? "Rafiq Hasan" : undefined),
          events: [...order.events, { status, at: new Date().toISOString(), note: opts?.note }],
        };
        return { ...s, orders: s.orders.map((o) => (o.id === orderId ? updated : o)) };
      });
      return ok
        ? { ok: true, message: "অর্ডার স্ট্যাটাস আপডেট হয়েছে" }
        : { ok: false, message: "অর্ডারটি এখন আর পরিবর্তন করা যাবে না" };
    },
    [],
  );

  const cancelOrder = useCallback(
    (orderId: string): Result => {
      let ok = false;
      let refund = 0;
      setState((s) => {
        const order = s.orders.find((o) => o.id === orderId);
        if (!order || ["delivered", "cancelled", "picked_up", "on_the_way", "arrived"].includes(order.status)) return s;
        ok = true;
        if (order.paymentMethod === "wallet") refund = order.total;
        const updated: Order = {
          ...order,
          status: "cancelled",
          events: [...order.events, { status: "cancelled", at: new Date().toISOString() }],
        };
        return {
          ...s,
          orders: s.orders.map((o) => (o.id === orderId ? updated : o)),
          walletBalance: s.walletBalance + refund,
          walletTxns: refund
            ? [{ id: makeId("wt"), type: "credit", amount: refund, title: "Order refund", titleBn: "অর্ডার রিফান্ড", at: new Date().toISOString() }, ...s.walletTxns]
            : s.walletTxns,
        };
      });
      return ok ? { ok: true, message: refund ? `অর্ডার বাতিল — ৳${refund} ওয়ালেটে ফেরত` : "অর্ডার বাতিল হয়েছে" } : { ok: false, message: "এই ধাপের পর অর্ডার বাতিল করা যায় না" };
    },
    [],
  );

  const placeOrder = useCallback(
    (details: CheckoutDetails): Result => {
      if (!state.cart.length) return { ok: false, message: "কার্ট খালি" };
      const storeId = state.products.find((p) => p.id === state.cart[0].productId)?.storeId;
      const store = state.stores.find((st) => st.id === storeId);
      if (!store) return { ok: false, message: "দোকান পাওয়া যায়নি" };
      if (!store.open) return { ok: false, message: "দোকানটি এখন বন্ধ" };
      if (details.paymentMethod === "bkash" || details.paymentMethod === "nagad" || details.paymentMethod === "sslcommerz") {
        return { ok: false, message: "মোবাইল ব্যাংকিং/কার্ড পেমেন্ট এখনো চালু হয়নি — ক্যাশ অন ডেলিভারি বা ওয়ালেট ব্যবহার করুন" };
      }
      const totals = totalsFor(store.id, details.couponCode);
      if (details.paymentMethod === "wallet" && state.walletBalance < totals.total) {
        return { ok: false, message: "ওয়ালেট ব্যালেন্স যথেষ্ট নয়" };
      }
      const items = state.cart.flatMap((line) => {
        const p = state.products.find((x) => x.id === line.productId && x.storeId === store.id);
        if (!p) return [];
        if (line.qty > p.stock) return [];
        return [{ productId: p.id, name: p.name, nameBn: p.nameBn, price: p.price, qty: line.qty, emoji: p.emoji }];
      });
      if (!items.length) return { ok: false, message: "কার্টে থাকা পণ্যগুলো এখন পাওয়া যাচ্ছে না" };
      const id = nextSerialId("MF", 1001, state.orders.map((o) => o.id));
      const now = new Date().toISOString();
      const order: Order = {
        id,
        storeId: store.id,
        storeName: store.name,
        storeNameBn: store.nameBn,
        items,
        subtotal: totals.subtotal,
        deliveryFee: totals.deliveryFee,
        discount: totals.discount,
        total: totals.total,
        status: "placed",
        paymentMethod: details.paymentMethod,
        address: details.address,
        phone: details.phone,
        note: details.note,
        couponCode: totals.discount > 0 ? details.couponCode?.toUpperCase() : undefined,
        events: [{ status: "placed", at: now }],
        createdAt: now,
        trackCode: makeTrackCode(id),
      };
      setState((s) => ({
        ...s,
        orders: [order, ...s.orders],
        cart: [],
        coupon: "",
        products: s.products.map((p) => {
          const line = items.find((it) => it.productId === p.id);
          return line ? { ...p, stock: Math.max(0, p.stock - line.qty) } : p;
        }),
        walletBalance: details.paymentMethod === "wallet" ? s.walletBalance - totals.total : s.walletBalance,
        walletTxns:
          details.paymentMethod === "wallet"
            ? [{ id: makeId("wt"), type: "debit", amount: totals.total, title: `Order ${id}`, titleBn: `অর্ডার ${id}`, at: now }, ...s.walletTxns]
            : s.walletTxns,
        notifications: [
          {
            id: makeId("nt"),
            title: `Order ${id} placed`,
            titleBn: `অর্ডার ${id} নিশ্চিত হয়েছে`,
            body: `${store.name} will confirm your order shortly.`,
            bodyBn: `${store.nameBn} খুব শিগগিরই অর্ডারটি নিশ্চিত করবে।`,
            at: now,
            read: false,
          },
          ...s.notifications,
        ],
      }));
      return { ok: true, message: "অর্ডার সফলভাবে দেওয়া হয়েছে", id };
    },
    [state.cart, state.products, state.stores, state.orders, state.walletBalance, totalsFor],
  );

  const saveLiveOrder = useCallback(
    (order: Order) => {
      setState((s) => ({
        ...s,
        orders: [order, ...s.orders.filter((o) => o.id !== order.id)].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)),
      }));
    },
    [],
  );

  const saveLiveRide = useCallback(
    (ride: Ride) => {
      setState((s) => ({
        ...s,
        rides: [ride, ...s.rides.filter((r) => r.id !== ride.id)].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)),
      }));
    },
    [],
  );

  const saveLiveParcel = useCallback(
    (parcel: Parcel) => {
      setState((s) => ({
        ...s,
        parcels: [parcel, ...s.parcels.filter((p) => p.id !== parcel.id)].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)),
      }));
    },
    [],
  );

  const syncNotifications = useCallback(async () => {
    const key = deviceNotifyKey();
    const res = await listLiveNotifications(key);
    if (!res.ok || !res.data) return;
    const remote: AppNotification[] = res.data.notifications.map((n) => ({
      id: "live-" + n.id,
      title: n.title,
      titleBn: n.titleBn || n.title,
      body: n.body,
      bodyBn: n.bodyBn || n.body,
      at: new Date(n.at || Date.now()).toISOString(),
      read: false,
    }));
    if (!remote.length) return;
    setState((s) => {
      const existing = new Map(s.notifications.map((n) => [n.id, n]));
      for (const n of remote) {
        const old = existing.get(n.id);
        existing.set(n.id, old ? { ...n, read: old.read } : n);
      }
      const merged = Array.from(existing.values()).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 60);
      return { ...s, notifications: merged };
    });
  }, []);

  const syncCatalog = useCallback(async () => {
    const res = await fetchPublicCatalog();
    if (!res.ok || !res.data) {
      setCatalogReady(true);
      return;
    }
    const CATS: Record<string, [string, string]> = {
      food: ["Food", "খাবার"],
      grocery: ["Grocery", "মুদি বাজার"],
      toy: ["Toy", "খেলনা"],
      gadget: ["Gadget", "গ্যাজেট"],
      fashion: ["Fashion", "ফ্যাশন"],
      pharmacy: ["Pharmacy", "ফার্মেসি"],
      home: ["Home", "হোম"],
      other: ["Shopping", "কেনাকাটা"],
    };
    const GRADS: Record<string, string> = {
      food: "linear-gradient(135deg,#C8440B,#F4A300)",
      grocery: "linear-gradient(135deg,#15803D,#22C55E)",
      shop: "linear-gradient(135deg,#6D28D9,#A78BFA)",
      pharmacy: "linear-gradient(135deg,#15803D,#34D399)",
    };
    const liveStores: Store[] = res.data.stores.flatMap((st) => {
      const svc = ["food", "grocery", "shop", "pharmacy"].includes(st.service) ? st.service : "shop";
      const cat = CATS[st.category] ?? CATS.other;
      return [{
        id: st.id,
        name: st.name || st.nameBn || "Meera Partner Shop",
        nameBn: st.nameBn || st.name || "মীরা পার্টনার শপ",
        service: svc as Store["service"],
        rating: 0,
        reviews: 0,
        deliveryMinutes: [25, 40] as [number, number],
        deliveryFee: Number(st.deliveryFee) || 0,
        emoji: st.emoji || "🏪",
        gradient: GRADS[svc] ?? GRADS.shop,
        tags: [cat[0]],
        tagsBn: [cat[1]],
        area: st.area || "Dhaka",
        areaBn: st.areaBn || "ঢাকা",
        open: true,
        ownerApplicationId: st.id,
      }];
    });
    const liveProducts: Product[] = res.data.products.flatMap((p) => {
      const storeId = p.storeId || p.merchantId || "";
      if (!storeId) return [];
      const cat = CATS[p.category] ?? CATS.other;
      return [{
        id: p.id,
        storeId,
        name: p.name || p.nameBn || "Product",
        nameBn: p.nameBn || p.name || "পণ্য",
        description: p.description || "",
        descriptionBn: "",
        price: Number(p.price) || 0,
        emoji: p.emoji || "🛍️",
        unit: p.unit || "",
        unitBn: p.unit || "",
        category: cat[1],
        stock: p.stock === null || p.stock === undefined ? 99 : Math.max(0, Number(p.stock) || 0),
        active: (p.status ?? "approved") === "approved",
        imageUrl: p.imageUrl || undefined,
      }];
    });
    setState((s) => {
      const stores = [...s.stores.filter((st) => !st.id.startsWith("M-")), ...liveStores];
      const products = [...s.products.filter((p) => !p.id.startsWith("P-")), ...liveProducts];
      const ids = new Set(products.map((p) => p.id));
      const cart = s.cart.filter((line) => ids.has(line.productId));
      return { ...s, stores, products, cart, coupon: cart.length ? s.coupon : "" };
    });
    setCatalogReady(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void syncCatalog();
  }, [hydrated, syncCatalog]);

  const requestRide = useCallback(
    (input: {
      pickup: PlaceInput;
      dropoff: PlaceInput;
      vehicle: VehicleType;
      distanceKm: number;
      durationMin: number;
      paymentMethod: PaymentMethod;
    }): Result => {
      if (input.paymentMethod === "bkash" || input.paymentMethod === "nagad" || input.paymentMethod === "sslcommerz") {
        return { ok: false, message: "মোবাইল ব্যাংকিং/কার্ড পেমেন্ট এখনো চালু হয়নি — ক্যাশ বা ওয়ালেট ব্যবহার করুন" };
      }
      const fare = Math.round((input.distanceKm * (input.vehicle === "car" ? 30 : input.vehicle === "cng" ? 18 : 12) + (input.vehicle === "car" ? 100 : input.vehicle === "cng" ? 60 : 40)) / 5) * 5;
      if (input.paymentMethod === "wallet" && state.walletBalance < fare) {
        return { ok: false, message: "ওয়ালেট ব্যালেন্স যথেষ্ট নয়" };
      }
      const id = nextSerialId("RD", 2001, state.rides.map((r) => r.id));
      const now = new Date().toISOString();
      const ride: Ride = {
        id,
        pickup: input.pickup.label,
        dropoff: input.dropoff.label,
        vehicle: input.vehicle,
        distanceKm: input.distanceKm,
        durationMin: input.durationMin,
        fare,
        status: "searching",
        paymentMethod: input.paymentMethod,
        events: [{ status: "requested", at: now }, { status: "searching", at: now }],
        createdAt: now,
        otp: String(Math.floor(1000 + Math.random() * 9000)),
        trackCode: makeTrackCode(id),
      };
      setState((s) => ({
        ...s,
        rides: [ride, ...s.rides],
        walletBalance: input.paymentMethod === "wallet" ? s.walletBalance - fare : s.walletBalance,
        walletTxns:
          input.paymentMethod === "wallet"
            ? [{ id: makeId("wt"), type: "debit", amount: fare, title: `Ride ${id}`, titleBn: `রাইড ${id}`, at: now }, ...s.walletTxns]
            : s.walletTxns,
      }));
      return { ok: true, message: "রাইডের অনুরোধ পাঠানো হয়েছে", id };
    },
    [state.rides, state.walletBalance],
  );

  const advanceRide = useCallback(
    (rideId: string, status: RideStatus, opts?: { riderName?: string; note?: string }): Result => {
      let ok = false;
      setState((s) => {
        const ride = s.rides.find((r) => r.id === rideId);
        if (!ride || ["paid", "rated", "cancelled"].includes(ride.status)) return s;
        ok = true;
        const updated: Ride = {
          ...ride,
          status,
          riderName: opts?.riderName ?? ride.riderName ?? (["accepted", "arriving", "arrived", "started", "completed"].includes(status) ? "Karim Sheikh" : undefined),
          events: [...ride.events, { status, at: new Date().toISOString(), note: opts?.note }],
        };
        return { ...s, rides: s.rides.map((r) => (r.id === rideId ? updated : r)) };
      });
      return ok ? { ok: true, message: "রাইড স্ট্যাটাস আপডেট হয়েছে" } : { ok: false, message: "রাইডটি এখন পরিবর্তন করা যাবে না" };
    },
    [],
  );

  const rateRide = useCallback((rideId: string, rating: number) => {
    setState((s) => ({
      ...s,
      rides: s.rides.map((r) => (r.id === rideId ? { ...r, rating, status: "rated" } : r)),
    }));
  }, []);

  const createParcel = useCallback(
    (input: {
      pickup: string;
      dropoff: string;
      weightKg: number;
      parcelType: string;
      note?: string;
      fee: number;
      paymentMethod: PaymentMethod;
    }): Result => {
      if (input.paymentMethod === "bkash" || input.paymentMethod === "nagad" || input.paymentMethod === "sslcommerz") {
        return { ok: false, message: "মোবাইল ব্যাংকিং/কার্ড পেমেন্ট এখনো চালু হয়নি — ক্যাশ বা ওয়ালেট ব্যবহার করুন" };
      }
      if (input.paymentMethod === "wallet" && state.walletBalance < input.fee) {
        return { ok: false, message: "ওয়ালেট ব্যালেন্স যথেষ্ট নয়" };
      }
      const id = nextSerialId("PR", 3001, state.parcels.map((p) => p.id));
      const now = new Date().toISOString();
      const parcel: Parcel = {
        id,
        pickup: input.pickup,
        dropoff: input.dropoff,
        weightKg: input.weightKg,
        parcelType: input.parcelType,
        note: input.note,
        fee: input.fee,
        status: "placed",
        paymentMethod: input.paymentMethod,
        events: [{ status: "placed", at: now }],
        createdAt: now,
        trackCode: makeTrackCode(id),
      };
      setState((s) => ({
        ...s,
        parcels: [parcel, ...s.parcels],
        walletBalance: input.paymentMethod === "wallet" ? s.walletBalance - input.fee : s.walletBalance,
        walletTxns:
          input.paymentMethod === "wallet"
            ? [{ id: makeId("wt"), type: "debit", amount: input.fee, title: `Parcel ${id}`, titleBn: `পার্সেল ${id}`, at: now }, ...s.walletTxns]
            : s.walletTxns,
      }));
      return { ok: true, message: "পার্সেল রিকোয়েস্ট তৈরি হয়েছে", id };
    },
    [state.parcels, state.walletBalance],
  );

  const advanceParcel = useCallback(
    (parcelId: string, status: OrderStatus, opts?: { riderName?: string; note?: string }): Result => {
      let ok = false;
      setState((s) => {
        const parcel = s.parcels.find((p) => p.id === parcelId);
        if (!parcel || parcel.status === "delivered" || parcel.status === "cancelled") return s;
        ok = true;
        const updated: Parcel = {
          ...parcel,
          status,
          riderName: opts?.riderName ?? parcel.riderName ?? (status === "rider_assigned" ? "Sabbir Ahmed" : undefined),
          events: [...parcel.events, { status, at: new Date().toISOString(), note: opts?.note }],
        };
        return { ...s, parcels: s.parcels.map((p) => (p.id === parcelId ? updated : p)) };
      });
      return ok ? { ok: true, message: "পার্সেল স্ট্যাটাস আপডেট হয়েছে" } : { ok: false, message: "পার্সেলটি এখন পরিবর্তন করা যাবে না" };
    },
    [],
  );

  const createCustomRequest = useCallback(
    (input: { title: string; details: string; budget: number; address: string; phone: string }): Result => {
      const id = nextSerialId("CR", 4001, state.customRequests.map((r) => r.id));
      const now = new Date().toISOString();
      const request: CustomRequest = {
        id,
        title: input.title,
        details: input.details,
        budget: input.budget,
        address: input.address,
        phone: input.phone,
        status: "submitted",
        createdAt: now,
      };
      setState((s) => ({
        ...s,
        customRequests: [request, ...s.customRequests],
        notifications: [
          {
            id: makeId("nt"),
            title: `Custom request ${id} received`,
            titleBn: `কাস্টম রিকোয়েস্ট ${id} পেয়েছি`,
            body: "Our team will review and send a quote soon.",
            bodyBn: "আমাদের টিম রিকোয়েস্টটি দেখে শিগগিরই কোটেশন পাঠাবে।",
            at: now,
            read: false,
          },
          ...s.notifications,
        ],
      }));
      return { ok: true, message: "আপনার কাস্টম রিকোয়েস্ট জমা হয়েছে", id };
    },
    [state.customRequests],
  );

  const updateCustomRequest = useCallback((id: string, patch: Partial<Pick<CustomRequest, "status" | "quote">>) => {
    setState((s) => ({
      ...s,
      customRequests: s.customRequests.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  }, []);

  const topUpWallet = useCallback((amount: number): Result => {
    if (!Number.isFinite(amount) || amount < 50) return { ok: false, message: "সর্বনিম্ন ৳50 টপ-আপ করুন" };
    const safe = Math.min(50000, Math.round(amount));
    const now = new Date().toISOString();
    setState((s) => ({
      ...s,
      walletBalance: s.walletBalance + safe,
      walletTxns: [{ id: makeId("wt"), type: "credit", amount: safe, title: "Wallet top-up", titleBn: "ওয়ালেট টপ-আপ", at: now }, ...s.walletTxns],
    }));
    return { ok: true, message: `৳${safe} ওয়ালেটে যোগ হয়েছে` };
  }, []);

  const updateProfile = useCallback((patch: { name?: string; phone?: string; email?: string }) => {
    setState((s) => ({ ...s, profile: { ...s.profile, ...patch } }));
  }, []);

  const saveAddress = useCallback((address: Omit<Address, "id"> & { id?: string }) => {
    setState((s) => {
      const id = address.id ?? makeId("addr");
      const entry: Address = { ...address, id };
      const exists = s.addresses.some((a) => a.id === id);
      let addresses = exists ? s.addresses.map((a) => (a.id === id ? entry : a)) : [...s.addresses, entry];
      if (entry.isDefault) addresses = addresses.map((a) => ({ ...a, isDefault: a.id === id }));
      if (!addresses.some((a) => a.isDefault) && addresses[0]) addresses[0] = { ...addresses[0], isDefault: true };
      return { ...s, addresses };
    });
  }, []);

  const removeAddress = useCallback((id: string) => {
    setState((s) => {
      const remaining = s.addresses.filter((a) => a.id !== id);
      if (remaining.length && !remaining.some((a) => a.isDefault)) remaining[0] = { ...remaining[0], isDefault: true };
      return { ...s, addresses: remaining };
    });
  }, []);

  const markAllRead = useCallback(() => {
    setState((s) => ({ ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) }));
  }, []);

  const submitMerchantApplication = useCallback(
    (input: Omit<MerchantApplication, "id" | "status" | "submittedAt">): Result => {
      if (state.merchantApplication && state.merchantApplication.status !== "rejected") {
        return { ok: false, message: "আপনার আবেদন ইতিমধ্যে জমা আছে" };
      }
      const app: MerchantApplication = {
        ...input,
        id: makeId("ma"),
        status: "pending",
        submittedAt: new Date().toISOString(),
      };
      setState((s) => ({
        ...s,
        merchantApplication: app,
        notifications: [
          {
            id: makeId("nt"),
            title: "Merchant application submitted",
            titleBn: "মার্চেন্ট আবেদন জমা হয়েছে",
            body: "Admin will review your shop documents.",
            bodyBn: "অ্যাডমিন আপনার দোকানের ডকুমেন্ট যাচাই করবে।",
            at: new Date().toISOString(),
            read: false,
          },
          ...s.notifications,
        ],
      }));
      return { ok: true, message: "মার্চেন্ট আবেদন জমা হয়েছে — অনুমোদনের অপেক্ষায়" };
    },
    [state.merchantApplication],
  );

  const reviewMerchantApplication = useCallback((id: string, decision: "approved" | "rejected", reason?: string): Result => {
    let ok = false;
    setState((s) => {
      const app = s.merchantApplication;
      if (!app || app.id !== id) return s;
      ok = true;
      if (decision === "rejected") {
        return { ...s, merchantApplication: { ...app, status: "rejected", reason: reason || "ডকুমেন্ট যাচাইয়ে সমস্যা পাওয়া গেছে" } };
      }
      const storeId = `store-${app.type}-${s.stores.length + 1}`;
      const palette: Record<string, [string, string]> = {
        food: ["#E8590C", "#C8440B"],
        grocery: ["#1E9A4E", "#15803D"],
        shop: ["#7C3AED", "#6D28D9"],
        pharmacy: ["#0369A1", "#38BDF8"],
        ride: ["#2F63E8", "#1D4ED8"],
        parcel: ["#D97706", "#B45309"],
        custom: ["#B45309", "#F4A300"],
      };
      const [c1, c2] = palette[app.type] ?? palette.food;
      const emoji: Record<string, string> = { food: "🍽️", grocery: "🛒", shop: "🛍️", pharmacy: "💊", ride: "🏍️", parcel: "📦", custom: "✍️" };
      const store: Store = {
        id: storeId,
        name: app.storeName,
        nameBn: app.storeName,
        service: app.type,
        rating: 5,
        reviews: 0,
        deliveryMinutes: [25, 40],
        deliveryFee: 40,
        emoji: emoji[app.type] ?? "🏪",
        gradient: `linear-gradient(135deg,${c1} 0%,${c2} 100%)`,
        tags: [app.type],
        tagsBn: [app.type],
        area: app.address,
        areaBn: app.address,
        open: true,
        ownerApplicationId: app.id,
      };
      return {
        ...s,
        stores: [...s.stores, store],
        merchantApplication: { ...app, status: "approved", storeId },
        notifications: [
          {
            id: makeId("nt"),
            title: "Merchant application approved",
            titleBn: "মার্চেন্ট আবেদন অনুমোদিত",
            body: "Your merchant portal is now unlocked. Add your products and start selling.",
            bodyBn: "আপনার মার্চেন্ট পোর্টাল চালু হয়েছে। পণ্য যোগ করে বিক্রি শুরু করুন।",
            at: new Date().toISOString(),
            read: false,
          },
          ...s.notifications,
        ],
      };
    });
    return ok ? { ok: true, message: decision === "approved" ? "আবেদন অনুমোদিত — দোকান চালু হয়েছে" : "আবেদন প্রত্যাখ্যান করা হয়েছে" } : { ok: false, message: "আবেদন পাওয়া যায়নি" };
  }, []);

  const submitRiderApplication = useCallback(
    (input: Omit<RiderApplication, "id" | "status" | "submittedAt">): Result => {
      if (state.riderApplication && state.riderApplication.status !== "rejected") {
        return { ok: false, message: "আপনার আবেদন ইতিমধ্যে জমা আছে" };
      }
      const app: RiderApplication = {
        ...input,
        id: makeId("ra"),
        status: "pending",
        submittedAt: new Date().toISOString(),
      };
      setState((s) => ({
        ...s,
        riderApplication: app,
        notifications: [
          {
            id: makeId("nt"),
            title: "Rider application submitted",
            titleBn: "রাইডার আবেদন জমা হয়েছে",
            body: "Admin will verify your documents.",
            bodyBn: "অ্যাডমিন আপনার ডকুমেন্ট যাচাই করবে।",
            at: new Date().toISOString(),
            read: false,
          },
          ...s.notifications,
        ],
      }));
      return { ok: true, message: "রাইডার আবেদন জমা হয়েছে — অনুমোদনের অপেক্ষায়" };
    },
    [state.riderApplication],
  );

  const reviewRiderApplication = useCallback((id: string, decision: "approved" | "rejected", reason?: string): Result => {
    let ok = false;
    setState((s) => {
      const app = s.riderApplication;
      if (!app || app.id !== id) return s;
      ok = true;
      if (decision === "rejected") {
        return { ...s, riderApplication: { ...app, status: "rejected", reason: reason || "ডকুমেন্ট যাচাইয়ে সমস্যা পাওয়া গেছে" } };
      }
      return {
        ...s,
        riderApplication: { ...app, status: "approved" },
        notifications: [
          {
            id: makeId("nt"),
            title: "Rider application approved",
            titleBn: "রাইডার আবেদন অনুমোদিত",
            body: "Your rider portal is unlocked. Go online to receive orders.",
            bodyBn: "আপনার রাইডার পোর্টাল চালু হয়েছে। অনলাইনে গিয়ে অর্ডার নিন।",
            at: new Date().toISOString(),
            read: false,
          },
          ...s.notifications,
        ],
      };
    });
    return ok ? { ok: true, message: decision === "approved" ? "রাইডার আবেদন অনুমোদিত" : "আবেদন প্রত্যাখ্যান করা হয়েছে" } : { ok: false, message: "আবেদন পাওয়া যায়নি" };
  }, []);

  const merchantUpsertProduct = useCallback(
    (product: Omit<Product, "id" | "storeId"> & { id?: string }): Result => {
      const app = state.merchantApplication;
      if (!app || app.status !== "approved" || !app.storeId) return { ok: false, message: "মার্চেন্ট পোর্টাল লক আছে" };
      const storeId = app.storeId;
      if (!product.name.trim() || !product.nameBn.trim()) return { ok: false, message: "পণ্যের নাম (ইংরেজি ও বাংলা) দিন" };
      if (!Number.isFinite(product.price) || product.price <= 0) return { ok: false, message: "সঠিক দাম দিন" };
      setState((s) => {
        if (product.id) {
          return { ...s, products: s.products.map((p) => (p.id === product.id && p.storeId === storeId ? { ...p, ...product, id: p.id, storeId } : p)) };
        }
        const newProduct: Product = { ...product, id: makeId("prd"), storeId, stock: Math.max(0, Math.floor(product.stock)) };
        return { ...s, products: [newProduct, ...s.products] };
      });
      return { ok: true, message: product.id ? "পণ্য আপডেট হয়েছে" : "নতুন পণ্য যোগ হয়েছে" };
    },
    [state.merchantApplication],
  );

  const merchantDeleteProduct = useCallback((productId: string) => {
    setState((s) => {
      const app = s.merchantApplication;
      if (!app?.storeId) return s;
      return {
        ...s,
        products: s.products.filter((p) => !(p.id === productId && p.storeId === app.storeId)),
        cart: s.cart.filter((line) => line.productId !== productId),
      };
    });
  }, []);

  const merchantToggleStore = useCallback((storeId: string) => {
    setState((s) => ({ ...s, stores: s.stores.map((st) => (st.id === storeId ? { ...st, open: !st.open } : st)) }));
  }, []);

  const setRiderOnline = useCallback((online: boolean) => {
    setState((s) => ({ ...s, riderOnline: online }));
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  }, []);

  const login = useCallback((profile: { name: string; phone: string; email?: string }) => {
    setState((s) => ({ ...s, profile: { name: profile.name || s.profile.name, phone: profile.phone || s.profile.phone, email: profile.email ?? s.profile.email } }));
    setAuthed(true);
    try {
      window.localStorage.setItem("meera-foodi-authed", "1");
    } catch {
      // ignore
    }
  }, []);

  const logout = useCallback(() => {
    setAuthed(false);
    try {
      window.localStorage.removeItem("meera-foodi-authed");
    } catch {
      // ignore
    }
  }, []);

  const setLocale = useCallback((locale: Locale) => setState((s) => ({ ...s, locale })), []);
  const setTheme = useCallback((theme: ThemeMode) => setState((s) => ({ ...s, theme })), []);

  const resetDemoData = useCallback(() => {
    const fresh = createInitialState();
    setState(fresh);
    setAuthed(false);
    try {
      window.localStorage.removeItem("meera-foodi-authed");
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      hydrated,
      catalogReady,
      authed,
      toast,
      notify,
      dismissToast,
      login,
      logout,
      setLocale,
      setTheme,
      addToCart,
      setCartQty,
      clearCart,
      applyCoupon,
      removeCoupon,
      totalsFor,
      placeOrder,
      advanceOrder,
      cancelOrder,
      saveLiveOrder,
      saveLiveRide,
      saveLiveParcel,
      syncNotifications,
      syncCatalog,
      requestRide,
      advanceRide,
      rateRide,
      createParcel,
      advanceParcel,
      createCustomRequest,
      updateCustomRequest,
      topUpWallet,
      updateProfile,
      saveAddress,
      removeAddress,
      markAllRead,
      pushNotification,
      submitMerchantApplication,
      reviewMerchantApplication,
      submitRiderApplication,
      reviewRiderApplication,
      merchantUpsertProduct,
      merchantDeleteProduct,
      merchantToggleStore,
      setRiderOnline,
      updateSettings,
      resetDemoData,
    }),
    [
      state, hydrated, catalogReady, authed, toast, notify, dismissToast, login, logout, setLocale, setTheme,
      addToCart, setCartQty, clearCart, applyCoupon, removeCoupon, totalsFor, placeOrder,
      advanceOrder, cancelOrder, saveLiveOrder, saveLiveRide, saveLiveParcel, syncNotifications, syncCatalog, requestRide, advanceRide, rateRide, createParcel, advanceParcel,
      createCustomRequest, updateCustomRequest, topUpWallet, updateProfile, saveAddress, removeAddress,
      markAllRead, pushNotification, submitMerchantApplication, reviewMerchantApplication,
      submitRiderApplication, reviewRiderApplication, merchantUpsertProduct, merchantDeleteProduct,
      merchantToggleStore, setRiderOnline, updateSettings, resetDemoData,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export function serviceEnabled(state: AppState, key: ServiceKey) {
  return state.settings.enabledServices[key] !== false;
}
