import type {
  ApplicationStatus,
  Locale,
  OrderStatus,
  PaymentMethod,
  RideStatus,
  ServiceKey,
  ThemeMode,
} from "@meerafoodi/shared";

export type { ApplicationStatus, Locale, OrderStatus, PaymentMethod, RideStatus, ServiceKey, ThemeMode };

export interface Product {
  id: string;
  storeId: string;
  name: string;
  nameBn: string;
  description: string;
  descriptionBn: string;
  price: number;
  emoji: string;
  unit?: string;
  unitBn?: string;
  category: string;
  stock: number;
  active: boolean;
  popular?: boolean;
  imageUrl?: string;
  rating?: number;
  reviewCount?: number;
}

export interface Store {
  id: string;
  name: string;
  nameBn: string;
  service: ServiceKey;
  rating: number;
  reviews: number;
  deliveryMinutes: [number, number];
  deliveryFee: number;
  emoji: string;
  gradient: string;
  tags: string[];
  tagsBn: string[];
  area: string;
  areaBn: string;
  promo?: string;
  promoBn?: string;
  open: boolean;
  /** Merchant notice shown when the shop is paused/busy/closed (from the live catalogue). */
  notice?: string;
  noticeBn?: string;
  ownerApplicationId?: string;
}

export interface CartItem {
  productId: string;
  qty: number;
}

export interface OrderItem {
  productId: string;
  variantIndex?: number;
  name: string;
  nameBn: string;
  price: number;
  qty: number;
  emoji: string;
}

export interface OrderEvent {
  status: OrderStatus;
  at: string;
  note?: string;
}

export interface OrderReview {
  productId: string;
  variantIndex?: number;
  stars: number;
  text: string;
  createdAt?: string;
}

export interface Order {
  id: string;
  /** Shared checkout batch for multi-store orders (`POST /v1/orders/multi`). */
  batchId?: string;
  storeId: string;
  storeName: string;
  storeNameBn: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  address: string;
  phone: string;
  note?: string;
  couponCode?: string;
  couponSkipped?: string;
  events: OrderEvent[];
  createdAt: string;
  riderId?: string;
  riderName?: string;
  riderPhone?: string;
  riderRating?: number;
  deliveryOtp?: string;
  etaMin?: number;
  storeArea?: string;
  pickupCoords?: { lat: number; lng: number };
  dropCoords?: { lat: number; lng: number };
  /** Per-booking code used for live rider GPS tracking (Worker /v1/track). */
  trackCode?: string;
  /** Product reviews the customer submitted for delivered items (pending/approved snapshots). */
  reviews?: OrderReview[];
}

export type VehicleType = "bike" | "cng" | "car";

export interface RideEvent {
  status: RideStatus;
  at: string;
  note?: string;
}

export interface Ride {
  id: string;
  pickup: string;
  dropoff: string;
  vehicle: VehicleType;
  distanceKm: number;
  durationMin: number;
  fare: number;
  status: RideStatus;
  paymentMethod: PaymentMethod;
  events: RideEvent[];
  createdAt: string;
  riderId?: string;
  riderName?: string;
  otp: string;
  rating?: number;
  riderPhone?: string;
  riderRating?: number;
  riderVehicle?: string;
  pickupCoords?: { lat: number; lng: number };
  dropCoords?: { lat: number; lng: number };
  trackCode?: string;
}

export interface Parcel {
  id: string;
  pickup: string;
  dropoff: string;
  weightKg: number;
  parcelType: string;
  note?: string;
  fee: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  events: OrderEvent[];
  createdAt: string;
  riderId?: string;
  riderName?: string;
  riderPhone?: string;
  riderRating?: number;
  rating?: number;
  otp?: string;
  pickupCoords?: { lat: number; lng: number };
  dropCoords?: { lat: number; lng: number };
  trackCode?: string;
}

export interface Address {
  id: string;
  label: string;
  labelBn: string;
  line: string;
  area: string;
  phone: string;
  isDefault: boolean;
}

export interface AppNotification {
  id: string;
  title: string;
  titleBn: string;
  body: string;
  bodyBn: string;
  at: string;
  read: boolean;
}

export interface UserProfile {
  name: string;
  phone: string;
  email: string;
}

export interface AppSettings {
  enabledServices: Record<ServiceKey, boolean>;
  commissionPct: number;
  deliveryBaseFee: number;
  perKmFee: number;
  riderPerKmFee: number;
  maintenanceMode: boolean;
  appVersion: string;
  forceUpdate: boolean;
}

export interface AppState {
  profile: UserProfile;
  cart: CartItem[];
  coupon: string;
  orders: Order[];
  rides: Ride[];
  parcels: Parcel[];
  stores: Store[];
  products: Product[];
  addresses: Address[];
  notifications: AppNotification[];
  settings: AppSettings;
  locale: Locale;
  theme: ThemeMode;
}

