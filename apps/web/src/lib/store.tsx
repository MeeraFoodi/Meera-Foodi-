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
import { BOOKING_ID_RE, ORDER_ID_RE, deviceNotifyKey, fetchPublicCatalog, fetchPublicCoupons, listLiveNotifications, type LiveCoupon } from "./live";
import type {
  Address,
  AppNotification,
  AppState,
  Locale,
  Order,
  Parcel,
  Product,
  Ride,
  Store,
  ThemeMode,
} from "./types";

const STORAGE_KEY = "meera-foodi-state-v1";
const VERSION_KEY = "meera-foodi-version";
const STATE_VERSION = "5";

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
  // live server-backed records (Worker is the source of truth)
  /** Upsert a server-backed order/ride/parcel view. */
  saveLiveOrder: (order: Order) => void;
  saveLiveRide: (ride: Ride) => void;
  saveLiveParcel: (parcel: Parcel) => void;
  /** Pull device notifications filed by the Worker into the local inbox. */
  syncNotifications: () => Promise<void>;
  /** Merge approved merchant storefronts/products from the Worker into the catalogue. */
  syncCatalog: () => Promise<void>;
  /** Active coupons managed by the admin console (bundled defaults until the live list loads). */
  coupons: CouponInfo[];
  /** Re-fetch the live coupon list from the Worker. */
  syncCoupons: () => Promise<void>;
  // profile & saved items
  updateProfile: (patch: { name?: string; phone?: string; email?: string }) => void;
  saveAddress: (address: Omit<Address, "id"> & { id?: string }) => void;
  removeAddress: (id: string) => void;
  markAllRead: () => void;
  /** Clear everything saved in this browser (device-local data reset). */
  resetDeviceData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadState(): AppState {
  const base = createInitialState();
  if (typeof window === "undefined") return base;
  try {
    if (window.localStorage.getItem(VERSION_KEY) !== STATE_VERSION) {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.setItem(VERSION_KEY, STATE_VERSION);
      return base;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      settings: {
        ...base.settings,
        ...(parsed.settings ?? {}),
        enabledServices: { ...base.settings.enabledServices, ...(parsed.settings?.enabledServices ?? {}) },
      },
      orders: (parsed.orders ?? []).filter((o) => o && ORDER_ID_RE.test(o.id)),
      rides: (parsed.rides ?? []).filter((r) => r && BOOKING_ID_RE.test(r.id)),
      parcels: (parsed.parcels ?? []).filter((p) => p && BOOKING_ID_RE.test(p.id)),
      stores: (parsed.stores ?? []).filter((s) => s && s.id.startsWith("M-")),
      products: (parsed.products ?? []).filter((p) => p && p.id.startsWith("P-")),
      addresses: Array.isArray(parsed.addresses) ? parsed.addresses : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      coupon: typeof parsed.coupon === "string" ? parsed.coupon : "",
      cart: Array.isArray(parsed.cart) ? parsed.cart : [],
      locale: parsed.locale === "en" ? "en" : "bn",
      theme: parsed.theme === "dark" ? "dark" : "light",
    };
  } catch {
    return base;
  }
}

export interface CouponInfo {
  code: string;
  kind: "percent" | "flat" | "delivery";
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

/** Bundled defaults matching the Worker's DEFAULT_COUPONS; used until the live list loads or if it fails. */
export const COUPONS: CouponInfo[] = [
  {
    code: "MEERA20", kind: "percent", value: 20, cap: 120, min: 300, c1: "#C8440B", c2: "#F4A300", emoji: "🎉",
    titleEn: "20% off your order", titleBn: "২০% ছাড় সব অর্ডারে",
    descEn: "20% off up to ৳120, min order ৳300", descBn: "২০% ছাড় (সর্বোচ্চ ৳১২০), ন্যূনতম অর্ডার ৳৩০০",
  },
  {
    code: "FREEDEL", kind: "delivery", value: 0, cap: 0, min: 499, c1: "#15803D", c2: "#1E8A68", emoji: "🛵",
    titleEn: "Free delivery", titleBn: "ফ্রি ডেলিভারি",
    descEn: "Free delivery, min order ৳499", descBn: "ফ্রি ডেলিভারি, ন্যূনতম অর্ডার ৳৪৯৯",
  },
  {
    code: "FLAT50", kind: "flat", value: 50, cap: 0, min: 400, c1: "#6D28D9", c2: "#A78BFA", emoji: "💸",
    titleEn: "Flat ৳50 off", titleBn: "সরাসরি ৳৫০ ছাড়",
    descEn: "৳50 off, min order ৳400", descBn: "৳৫০ ছাড়, ন্যূনতম অর্ডার ৳৪০০",
  },
];

function normalizeCoupon(c: LiveCoupon): CouponInfo | null {
  const code = String(c.code || "").trim().toUpperCase();
  const kind = c.kind === "percent" || c.kind === "flat" || c.kind === "delivery" ? c.kind : null;
  if (!code || !kind) return null;
  return {
    code, kind,
    value: Number(c.value) || 0,
    cap: Number(c.cap) || 0,
    min: Number(c.min) || 0,
    c1: /^#[0-9a-fA-F]{6}$/.test(String(c.c1 || "")) ? String(c.c1) : "#C8440B",
    c2: /^#[0-9a-fA-F]{6}$/.test(String(c.c2 || "")) ? String(c.c2) : "#F4A300",
    emoji: String(c.emoji || "🎟️"),
    titleEn: String(c.titleEn || code),
    titleBn: String(c.titleBn || c.titleEn || code),
    descEn: String(c.descEn || ""),
    descBn: String(c.descBn || ""),
  };
}

/** Module-level live list so pure totals helpers (cart/checkout) stay in sync after syncCoupons(). */
let LIVE_COUPONS: CouponInfo[] | null = null;
export function activeCouponList(): CouponInfo[] {
  return LIVE_COUPONS !== null ? LIVE_COUPONS : COUPONS;
}

export function couponDiscount(codeRaw: string | undefined, subtotal: number, deliveryFee: number) {
  const code = (codeRaw ?? "").trim().toUpperCase();
  if (!code) return { discount: 0, label: "" };
  const c = activeCouponList().find((x) => x.code === code);
  if (!c) return { discount: 0, label: "" };
  if (subtotal < c.min) return { discount: 0, label: "" };
  let discount = 0;
  if (c.kind === "percent") {
    discount = Math.round((subtotal * c.value) / 100);
    if (c.cap > 0 && discount > c.cap) discount = c.cap;
  } else if (c.kind === "flat") {
    discount = Math.min(c.value, subtotal);
  } else if (c.kind === "delivery") {
    discount = deliveryFee;
  }
  discount = Math.max(0, Math.min(Math.round(discount), subtotal + deliveryFee));
  return { discount, label: code };
}

export interface CartStoreGroup {
  storeId: string;
  store?: Store;
  lines: { product: Product; qty: number }[];
}

/** Cart lines grouped by store in first-added order. */
export function cartStoreGroups(state: AppState): CartStoreGroup[] {
  const map = new Map<string, CartStoreGroup>();
  for (const line of state.cart) {
    const product = state.products.find((p) => p.id === line.productId);
    if (!product) continue;
    let group = map.get(product.storeId);
    if (!group) {
      group = { storeId: product.storeId, store: state.stores.find((st) => st.id === product.storeId), lines: [] };
      map.set(product.storeId, group);
    }
    group.lines.push({ product, qty: line.qty });
  }
  return Array.from(map.values());
}

/** Totals for one store's portion of the cart; coupons apply per store order. */
export function totalsForStore(state: AppState, storeId: string, couponCode?: string) {
  const store = state.stores.find((st) => st.id === storeId);
  const subtotal = state.cart.reduce((sum, line) => {
    const product = state.products.find((p) => p.id === line.productId);
    if (!product || product.storeId !== storeId) return sum;
    return sum + product.price * line.qty;
  }, 0);
  const deliveryFee = subtotal === 0 ? 0 : store?.deliveryFee ?? 40;
  const { discount } = couponDiscount(couponCode ?? state.coupon, subtotal, deliveryFee);
  return { subtotal, deliveryFee, discount, total: Math.max(0, subtotal + deliveryFee - discount) };
}

/** Combined totals across every store group; each store order gets its own delivery fee and coupon check. */
export function cartTotalsAll(state: AppState, couponCode?: string) {
  const parts = cartStoreGroups(state).map((g) => totalsForStore(state, g.storeId, couponCode));
  return parts.reduce(
    (acc, p) => ({
      subtotal: acc.subtotal + p.subtotal,
      deliveryFee: acc.deliveryFee + p.deliveryFee,
      discount: acc.discount + p.discount,
      total: acc.total + p.total,
    }),
    { subtotal: 0, deliveryFee: 0, discount: 0, total: 0 },
  );
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const [hydrated, setHydrated] = useState(false);
  const [catalogReady, setCatalogReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [coupons, setCoupons] = useState<CouponInfo[]>(COUPONS);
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

  const totalsFor = useCallback(
    (storeId: string, couponCode?: string) => totalsForStore(state, storeId, couponCode),
    [state],
  );

  const addToCart = useCallback(
    (productId: string, qty = 1) => {
      setState((s) => {
        const product = s.products.find((p) => p.id === productId);
        if (!product || !product.active) return s;
        // Multiple stores stay in the cart and are checked out as separate orders.
        let cart = s.cart;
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
      if (!code) return { ok: false, message: "কুপন কোড লিখুন" };
      if (!activeCouponList().some((c) => c.code === code)) {
        return { ok: false, message: "এই কুপনটি আপনার অর্ডারে প্রযোজ্য নয় বা মেয়াদ শেষ" };
      }
      // A multi-store checkout applies the coupon to each eligible store order.
      let discount = 0;
      let eligible = 0;
      for (const group of cartStoreGroups(state)) {
        const t = totalsForStore(state, group.storeId, code);
        if (t.discount > 0) {
          discount += t.discount;
          eligible += 1;
        }
      }
      if (eligible === 0) return { ok: false, message: "এই কুপনের জন্য ন্যূনতম অর্ডার পূরণ হয়নি" };
      setState((s) => ({ ...s, coupon: code }));
      const stores = cartStoreGroups(state).length;
      return {
        ok: true,
        message: stores > 1
          ? `কুপন ${code} ${eligible}টি যোগ্য দোকানের অর্ডারে প্রয়োগ হয়েছে — মোট ৳${discount} ছাড়`
          : `কুপন ${code} প্রয়োগ হয়েছে — ৳${discount} ছাড়`,
      };
    },
    [state],
  );

  const removeCoupon = useCallback(() => setState((s) => ({ ...s, coupon: "" })), []);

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
        rating: Number(st.rating) || 0,
        reviews: Number(st.reviewCount) || 0,
        deliveryMinutes: [25, 40] as [number, number],
        deliveryFee: Number(st.deliveryFee) || 0,
        emoji: st.emoji || "🏪",
        gradient: GRADS[svc] ?? GRADS.shop,
        tags: [cat[0]],
        tagsBn: [cat[1]],
        area: st.area || "Dhaka",
        areaBn: st.areaBn || "ঢাকা",
        open: st.status ? st.status === "open" : st.open !== false,
        notice: st.notice || undefined,
        noticeBn: st.noticeBn || undefined,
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
        rating: Number(p.rating) || 0,
        reviewCount: Number(p.reviewCount) || 0,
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

  const syncCoupons = useCallback(async () => {
    const res = await fetchPublicCoupons();
    if (!res.ok || !res.data) return;
    const list = res.data.coupons.map(normalizeCoupon).filter((c): c is CouponInfo => !!c);
    LIVE_COUPONS = list;
    setCoupons(list);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void syncCatalog();
    void syncCoupons();
  }, [hydrated, syncCatalog, syncCoupons]);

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

  const resetDeviceData = useCallback(() => {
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
      saveLiveOrder,
      saveLiveRide,
      saveLiveParcel,
      syncNotifications,
      syncCatalog,
      coupons,
      syncCoupons,
      updateProfile,
      saveAddress,
      removeAddress,
      markAllRead,
      resetDeviceData,
    }),
    [
      state, hydrated, catalogReady, authed, toast, notify, dismissToast, login, logout, setLocale, setTheme,
      addToCart, setCartQty, clearCart, applyCoupon, removeCoupon, totalsFor,
      saveLiveOrder, saveLiveRide, saveLiveParcel, syncNotifications, syncCatalog, coupons, syncCoupons,
      updateProfile, saveAddress, removeAddress, markAllRead, resetDeviceData,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
