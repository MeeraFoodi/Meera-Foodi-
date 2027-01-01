import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleRequest } from "../src/app.mjs";
import { BD_DISTRICTS, DISTRICT_IDS, nearestDistrict, storeDeliveryQuote, parcelQuote } from "../src/delivery.mjs";

function makeKV() {
  const m = new Map();
  return {
    async get(k) { const v = m.get(k); if (!v) return null; if (v.exp && v.exp < Date.now()) { m.delete(k); return null; } return v.val; },
    async put(k, v, opts) { m.set(k, { val: String(v), exp: opts && opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : 0 }); },
    async delete(k) { m.delete(k); },
    async list(opts) {
      const prefix = (opts && opts.prefix) || "";
      const keys = [];
      for (const [k, v] of m) {
        if (v.exp && v.exp < Date.now()) continue;
        if (k.startsWith(prefix)) keys.push({ name: k });
      }
      keys.sort((a, b) => a.name.localeCompare(b.name));
      return { keys, list_complete: true };
    }
  };
}

const ADMIN_HOST = "mfc-test-7k2q.meerafoodi.xyz";
const ADMIN_ORIGIN = "https://" + ADMIN_HOST;
const WEB_ORIGIN = "https://meerafoodi.xyz";
const SECRET = "test-token-secret-0123456789";

function b64url(x) { return Buffer.from(x).toString("base64url"); }

async function adminToken(env) {
  const now = Math.floor(Date.now() / 1000);
  const admin = { id: "adm_test", role: "super_admin", passkeys: [], totp: { secret: "JBSWY3DPEHPK3PXP" }, createdAt: now * 1000 };
  await env.KV.put("adm:user", JSON.stringify(admin));
  const jti = crypto.randomBytes(12).toString("hex");
  await env.KV.put("adm:sess:" + jti, JSON.stringify({ adminId: "adm_test", role: "super_admin", method: "passkey", iat: now, exp: now + 3600, trustedUntil: 0 }), { expirationTtl: 3600 });
  const payload = { typ: "admin_session", jti, sub: "adm_test", role: "super_admin", amr: ["passkey"], iat: now, exp: now + 3600, trustedUntil: 0 };
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  return body + "." + sig;
}

function makeEnv() {
  return { KV: makeKV(), TOKEN_SECRET: SECRET, ADMIN_HOST, ADMIN_BOOTSTRAP_TOKEN: "bootstrap-secret-for-tests" };
}

async function call(env, method, path, body, opts = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": opts.ip || "203.0.113.9" };
  if (opts.origin !== null) headers.Origin = opts.origin || WEB_ORIGIN;
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  if (path.startsWith("/v1/admin/")) headers.Origin = ADMIN_ORIGIN;
  const res = await handleRequest(new Request("https://api.meerafoodi.xyz" + path, {
    method, headers,
    body: body === undefined || body === null ? undefined : JSON.stringify(body)
  }), env);
  return res;
}
async function j(env, method, path, body, opts) { return (await call(env, method, path, body, opts)).json(); }

function orderBody(over = {}) {
  return Object.assign({
    storeId: "meera-kitchen",
    items: [{ productId: "mk-1", variant: 1, qty: 2 }],
    delivery: { name: "Home", label: "House 12, Road 5, Dhanmondi", lat: 23.7461, lng: 90.3742 },
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    note: "No onion"
  }, over);
}

function bookingBody(over = {}) {
  return Object.assign({
    kind: "parcel", service: "document",
    pickup: { name: "Dhanmondi 27", label: "Dhanmondi 27, Dhaka", lat: 23.7461, lng: 90.3742 },
    drop: { name: "Comilla", label: "Comilla town", lat: 23.4607, lng: 91.1809 },
    distanceM: 8200, durationS: 900,
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    note: "Important papers"
  }, over);
}

function customBody(over = {}) {
  return Object.assign({
    items: [{ name: "Korean face wash", details: "Green tea, 150ml bottle", qty: 2, unitPrice: 650 }],
    delivery: { name: "Home", label: "Comilla town", lat: 23.4607, lng: 91.1809 },
    customer: { name: "Rahim Uddin", phone: "01812345678" },
    note: "Ground floor, call before coming"
  }, over);
}

test("delivery engine: 64 districts, nearest lookup and suggested rate card", () => {
  assert.equal(BD_DISTRICTS.length, 64);
  assert.equal(DISTRICT_IDS.length, 64);
  assert.equal(new Set(DISTRICT_IDS).size, 64);
  assert.equal(nearestDistrict({ lat: 23.7461, lng: 90.3742 }), "dhaka");
  assert.equal(nearestDistrict({ lat: 23.4607, lng: 91.1809 }), "comilla");
  assert.equal(nearestDistrict({ lat: 22.3569, lng: 91.7832 }), "chattogram");
  assert.equal(nearestDistrict({ lat: 51.5, lng: -0.12 }), "");
  assert.equal(nearestDistrict(null), "");
});

test("delivery engine: food and parcel quotes respect mode, min/max, free-over and districts", () => {
  const base = {
    parcel: { document: 70, food: 90, gift: 100, other: 85 },
    parcelPerKm: 14,
    delivery: {
      food: { mode: "flat", base: 30, perKm: 12, minFee: 30, maxFee: 0, freeOver: 0 },
      parcel: { minFee: 0, maxFee: 0 },
      districtPricing: false,
      interDistrictFee: 20,
      districts: { dhaka: { pickup: 0, drop: 0, perKm: 0 }, comilla: { pickup: 10, drop: 25, perKm: 16 } }
    }
  };
  const dhaka = { lat: 23.7461, lng: 90.3742 };
  const comilla = { lat: 23.4607, lng: 91.1809 };
  // Flat mode keeps the store's own fee unchanged.
  assert.equal(storeDeliveryQuote(base, { storeFee: 40, distanceM: 5000, itemsSubtotal: 500, pickup: dhaka, drop: dhaka }).fee, 40);
  // Distance mode ignores store fee and applies base + per-km.
  const dist = JSON.parse(JSON.stringify(base));
  dist.delivery.food.mode = "distance";
  const q1 = storeDeliveryQuote(dist, { storeFee: 40, distanceM: 5000, itemsSubtotal: 500, pickup: dhaka, drop: dhaka });
  assert.equal(q1.fee, 90); // 30 + 12 * 5
  // Minimum, maximum and free-over thresholds.
  const minCase = storeDeliveryQuote(dist, { storeFee: 40, distanceM: 0, itemsSubtotal: 100, pickup: dhaka, drop: dhaka });
  assert.equal(minCase.fee, 30);
  const freeCase = storeDeliveryQuote(dist, { storeFee: 40, distanceM: 5000, itemsSubtotal: 600, pickup: dhaka, drop: dhaka });
  dist.delivery.food.freeOver = 500;
  assert.equal(storeDeliveryQuote(dist, { storeFee: 40, distanceM: 5000, itemsSubtotal: 600, pickup: dhaka, drop: dhaka }).fee, 0);
  dist.delivery.food.freeOver = 0;
  dist.delivery.food.maxFee = 60;
  assert.equal(storeDeliveryQuote(dist, { storeFee: 40, distanceM: 5000, itemsSubtotal: 500, pickup: dhaka, drop: dhaka }).fee, 60);
  // District add-ons stay inactive until districtPricing is enabled.
  assert.equal(parcelQuote(base, "document", 8200, { bases: { document: 70 }, pickup: dhaka, drop: comilla }).fare, 185); // 70 + 14*8.2 = 184.8 -> 185
  const withDistricts = JSON.parse(JSON.stringify(base));
  withDistricts.delivery.districtPricing = true;
  const q2 = parcelQuote(withDistricts, "document", 8200, { bases: { document: 70 }, pickup: dhaka, drop: comilla });
  // base 70 + override perKm 16 * 8.2 = 201.2 -> 200, plus drop 25 + inter-district 20 = 245.
  assert.equal(q2.fare, 245);
  assert.equal(q2.pickupDistrict, "dhaka");
  assert.equal(q2.dropDistrict, "comilla");
  assert.equal(q2.perKm, 16);
  // Parcel minimum/maximum bounds.
  const bounded = JSON.parse(JSON.stringify(base));
  bounded.delivery.parcel.minFee = 250;
  assert.equal(parcelQuote(bounded, "document", 1000, { bases: { document: 70 }, pickup: dhaka, drop: dhaka }).fare, 250);
  bounded.delivery.parcel.minFee = 0;
  bounded.delivery.parcel.maxFee = 120;
  assert.equal(parcelQuote(bounded, "document", 5000, { bases: { document: 70 }, pickup: dhaka, drop: dhaka }).fare, 120);
});

test("delivery settings: defaults exposed, admin updates sanitised and preserved on partial saves", async () => {
  const env = makeEnv();
  const token = await adminToken(env);
  let res = await call(env, "GET", "/v1/admin/ops/settings", null, { token });
  let b = await res.json();
  assert.equal(b.ok, true);
  const dl = b.settings.pricing.delivery;
  assert.equal(dl.food.mode, "flat");
  assert.equal(dl.food.base, 30);
  assert.equal(dl.districtPricing, false);
  assert.equal(Object.keys(dl.districts).length, 64);
  assert.ok(dl.districts.dhaka && dl.districts.comilla && dl.districts.sylhet);

  // Invalid values fall back safely, unknown districts are dropped.
  res = await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: {
      pricing: {
        delivery: {
          food: { mode: "teleport", base: -5, perKm: 18, minFee: 9000000, maxFee: 0, freeOver: 800 },
          parcel: { minFee: 20, maxFee: 500 },
          districtPricing: true,
          interDistrictFee: 35,
          districts: {
            dhaka: { pickup: 0, drop: 15, perKm: 0 },
            comilla: { pickup: "abc", drop: 40, perKm: 99999 },
            nowhere: { pickup: 50 }
          }
        }
      }
    }
  }, { token });
  assert.equal(res.status, 200);
  b = await res.json();
  const d2 = b.settings.pricing.delivery;
  assert.equal(d2.food.mode, "flat"); // invalid mode rejected -> default
  assert.equal(d2.food.base, 30); // negative -> default
  assert.equal(d2.food.perKm, 18);
  assert.equal(d2.food.minFee, 30); // above max -> default
  assert.equal(d2.food.freeOver, 800);
  assert.equal(d2.parcel.minFee, 20);
  assert.equal(d2.parcel.maxFee, 500);
  assert.equal(d2.districtPricing, true);
  assert.equal(d2.interDistrictFee, 35);
  assert.equal(d2.districts.dhaka.drop, 15);
  assert.equal(d2.districts.comilla.drop, 40);
  assert.equal(d2.districts.comilla.pickup, 40); // invalid -> default suggestion fallback
  assert.equal(d2.districts.comilla.perKm, 0); // out of range -> default
  assert.equal(d2.districts.nowhere, undefined);
  assert.equal(Object.keys(d2.districts).length, 64);

  // Public config exposes delivery pricing but no admin secrets.
  res = await call(env, "GET", "/v1/config");
  b = await res.json();
  assert.equal(b.settings.pricing.delivery.parcel.minFee, 20);
  assert.equal(b.settings.pricing.delivery.districts.dhaka.drop, 15);

  // Saving ride/custom pricing without the delivery key keeps delivery settings.
  res = await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: { pricing: { ride: { bike: { base: 45, perKm: 16 } }, custom: { serviceCharge: 25, deliveryFee: 70 } } }
  }, { token });
  b = await res.json();
  assert.equal(b.settings.pricing.delivery.districtPricing, true);
  assert.equal(b.settings.pricing.delivery.districts.dhaka.drop, 15);
  assert.equal(b.settings.pricing.delivery.food.perKm, 18);

  // Partial delivery update keeps untouched district rows.
  res = await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: { pricing: { delivery: { food: { mode: "distance", base: 35, perKm: 15 } } } }
  }, { token });
  b = await res.json();
  assert.equal(b.settings.pricing.delivery.food.mode, "distance");
  assert.equal(b.settings.pricing.delivery.food.base, 35);
  assert.equal(b.settings.pricing.delivery.food.perKm, 15);
  assert.equal(b.settings.pricing.delivery.districts.comilla.drop, 40);
  assert.equal(b.settings.pricing.delivery.parcel.minFee, 20);
});

test("food delivery pricing is applied to store orders (distance, free-over and district add-ons)", async () => {
  const env = makeEnv();
  const token = await adminToken(env);
  // Default flat mode keeps the store fee unchanged (2 x 480 + 40 = 1000).
  let r = await j(env, "POST", "/v1/orders", orderBody());
  assert.equal(r.ok, true);
  assert.equal(r.order.deliveryFee, 40);
  assert.equal(r.order.total, 1000);

  // Distance mode: base 30 + 20/km, minimum 35. The drop is ~5.3 km from the store.
  const drop = { name: "Banani", label: "Banani, Dhaka", lat: 23.7936, lng: 90.4043 };
  await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: { pricing: { delivery: { food: { mode: "distance", base: 30, perKm: 20, minFee: 35, maxFee: 0, freeOver: 0 } } } }
  }, { token });
  r = await j(env, "POST", "/v1/orders", orderBody({ delivery: drop }));
  assert.equal(r.ok, true);
  // Compute expected with the same straight-line distance the worker stores.
  const kmActual = r.order.km;
  const expected = Math.max(35, Math.round(30 + 20 * kmActual));
  assert.equal(r.order.deliveryFee, expected);
  assert.equal(r.order.total, r.order.subtotal + r.order.deliveryFee);
  assert.ok(r.order.deliveryFee > 40);

  // Free delivery over subtotal threshold.
  await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: { pricing: { delivery: { food: { mode: "distance", base: 30, perKm: 20, minFee: 35, maxFee: 0, freeOver: 500 } } } }
  }, { token });
  r = await j(env, "POST", "/v1/orders", orderBody({ delivery: drop }));
  assert.equal(r.order.deliveryFee, 0);
  assert.equal(r.order.total, r.order.subtotal);

  // District surcharges apply in flat mode too once enabled.
  await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: { pricing: { delivery: {
      food: { mode: "flat", base: 30, perKm: 20, minFee: 0, maxFee: 0, freeOver: 0 },
      districtPricing: true, interDistrictFee: 30,
      districts: { comilla: { pickup: 0, drop: 45, perKm: 0 } }
    } } }
  }, { token });
  r = await j(env, "POST", "/v1/orders", orderBody({
    delivery: { name: "Comilla", label: "Comilla town", lat: 23.4607, lng: 91.1809 }
  }));
  assert.equal(r.order.deliveryFee, 40 + 45 + 30); // store fee + Comilla drop + inter-district
});

test("parcel booking and custom order pricing follow delivery settings", async () => {
  const env = makeEnv();
  const token = await adminToken(env);
  // Defaults: document base 70 + 14/km for 8.2 km = 185.
  let r = await j(env, "POST", "/v1/bookings", bookingBody());
  assert.equal(r.ok, true);
  assert.equal(r.booking.fare, 185);

  // Minimum fare and district add-ons.
  await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: { pricing: { delivery: {
      parcel: { minFee: 100, maxFee: 900 },
      districtPricing: true, interDistrictFee: 25,
      districts: { comilla: { pickup: 0, drop: 30, perKm: 0 } }
    } } }
  }, { token });
  r = await j(env, "POST", "/v1/bookings", bookingBody({ distanceM: 500 }));
  assert.equal(r.ok, true);
  // 70 + 14*0.5 = 77 -> rounded 75, plus Comilla drop 30 + inter-district 25 = 130.
  assert.equal(r.booking.fare, 130);

  // Custom order: fixed delivery charge + district drop surcharge while enabled.
  let c = await j(env, "POST", "/v1/custom-orders", customBody());
  assert.equal(c.ok, true);
  assert.equal(c.order.deliveryFee, 60 + 30);
  assert.equal(c.order.total, c.order.subtotal + c.order.serviceCharge + c.order.deliveryFee);

  // Turning district pricing off restores the plain fee.
  await call(env, "PUT", "/v1/admin/ops/settings", {
    settings: { pricing: { delivery: { districtPricing: false } } }
  }, { token });
  c = await j(env, "POST", "/v1/custom-orders", customBody());
  assert.equal(c.order.deliveryFee, 60);
  r = await j(env, "POST", "/v1/bookings", bookingBody());
  assert.equal(r.booking.fare, 185);
});
