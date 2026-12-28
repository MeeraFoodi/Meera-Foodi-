/** Shared domain types for Meera Foodi. Amounts are integer BDT paisa in the API. */
export type Locale = "bn" | "en";
export type ThemeMode = "light" | "dark";

export type ServiceKey =
  | "food"
  | "grocery"
  | "shop"
  | "pharmacy"
  | "ride"
  | "parcel"
  | "custom";

export type OrderStatus =
  | "placed"
  | "store_confirmed"
  | "preparing"
  | "ready"
  | "rider_assigned"
  | "rider_at_store"
  | "picked_up"
  | "on_the_way"
  | "arrived"
  | "delivered"
  | "cancelled";

export type RideStatus =
  | "requested"
  | "searching"
  | "accepted"
  | "arriving"
  | "arrived"
  | "started"
  | "completed"
  | "paid"
  | "rated"
  | "cancelled";

export type ApplicationStatus = "none" | "pending" | "approved" | "rejected";
export type PaymentMethod = "cod" | "wallet" | "bkash" | "nagad" | "sslcommerz";

export interface GeoPoint {
  lat: number;
  lng: number;
  label?: string;
}
