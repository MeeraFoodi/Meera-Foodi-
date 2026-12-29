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
  ownerApplicationId?: string;
}

export interface CartItem {
  productId: string;
  qty: number;
}

export interface OrderItem {
  productId: string;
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

export interface Order {
  id: string;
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

export interface CustomRequest {
  id: string;
  title: string;
  details: string;
  budget: number;
  address: string;
  phone: string;
  status: "submitted" | "quoted" | "accepted" | "completed" | "cancelled";
  quote?: number;
  createdAt: string;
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

export interface WalletTxn {
  id: string;
  type: "credit" | "debit";
  amount: number;
  title: string;
  titleBn: string;
  at: string;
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

export interface MerchantApplication {
  id: string;
  storeName: string;
  ownerName: string;
  phone: string;
  type: ServiceKey;
  address: string;
  nid: string;
  tradeLicense: string;
  payoutNumber: string;
  status: ApplicationStatus;
  submittedAt: string;
  reason?: string;
  storeId?: string;
}

export interface RiderApplication {
  id: string;
  fullName: string;
  phone: string;
  vehicleType: VehicleType;
  vehicleNumber: string;
  nid: string;
  license: string;
  status: ApplicationStatus;
  submittedAt: string;
  reason?: string;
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
  customRequests: CustomRequest[];
  stores: Store[];
  products: Product[];
  walletBalance: number;
  walletTxns: WalletTxn[];
  addresses: Address[];
  merchantApplication: MerchantApplication | null;
  riderApplication: RiderApplication | null;
  notifications: AppNotification[];
  settings: AppSettings;
  riderOnline: boolean;
  riderRating: number;
  riderCompleted: number;
  locale: Locale;
  theme: ThemeMode;
}

export interface CheckoutDetails {
  address: string;
  phone: string;
  note?: string;
  paymentMethod: PaymentMethod;
  couponCode?: string;
}
