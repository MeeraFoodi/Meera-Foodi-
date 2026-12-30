/* Meera Foodi — merchant store availability (KV `storestate:<merchantId>`).
 *
 * Stores are open by default. A merchant can pause new orders for 30 minutes,
 * pause until 06:00 Dhaka time tomorrow, mark busy for 15 minutes, or close
 * until reopened. Checkout (`prepareStoreOrder`) and the public catalogue read
 * the same derived state so customers never see an order accepted while the
 * shop is not taking orders.
 */

import { kvGetJson, cleanStr } from "./bookings.mjs";

const KEY_PREFIX = "storestate:";

function clampInt(v, lo, hi, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/** Derived, effective store state at `now`. */
export function deriveStoreState(raw, now = Date.now()) {
  const s = raw && typeof raw === "object" ? raw : {};
  const pausedUntil = Number(s.pausedUntil) || 0;
  const busyUntil = Number(s.busyUntil) || 0;
  const closed = s.closed === true;
  let status = "open";
  if (closed) status = "closed";
  else if (pausedUntil > now) status = "paused";
  else if (busyUntil > now) status = "busy";
  return {
    open: status === "open",
    status,
    pausedUntil: pausedUntil > now ? pausedUntil : 0,
    busyUntil: busyUntil > now ? busyUntil : 0,
    closed,
    prepMinutes: clampInt(s.prepMinutes, 5, 180, 20),
    note: cleanStr(s.note, 120),
    noteBn: cleanStr(s.noteBn, 120),
    openHours: cleanStr(s.openHours, 80),
    updatedAt: Number(s.updatedAt) || 0
  };
}

export async function getStoreState(env, merchantId) {
  const raw = await kvGetJson(env, KEY_PREFIX + merchantId);
  return deriveStoreState(raw, Date.now());
}

export async function readStoreStateRaw(env, merchantId) {
  const raw = await kvGetJson(env, KEY_PREFIX + merchantId);
  return raw && typeof raw === "object" ? raw : {};
}

/** Applies a merchant action and persists the raw record; returns derived state. */
export async function applyStoreAction(env, merchantId, body, now = Date.now()) {
  const raw = await readStoreStateRaw(env, merchantId);
  const b = body && typeof body === "object" ? body : {};
  const action = String(b.action || "");
  if (action === "open") {
    raw.pausedUntil = 0;
    raw.busyUntil = 0;
    raw.closed = false;
  } else if (action === "pause") {
    const minutes = clampInt(b.minutes, 5, 240, 30);
    raw.closed = false;
    raw.busyUntil = 0;
    raw.pausedUntil = now + minutes * 60000;
  } else if (action === "busy") {
    const minutes = clampInt(b.minutes, 5, 60, 15);
    raw.closed = false;
    raw.pausedUntil = 0;
    raw.busyUntil = now + minutes * 60000;
  } else if (action === "tomorrow") {
    // "Until tomorrow" = reopen at 06:00 Dhaka (UTC+6) = next UTC midnight.
    raw.closed = false;
    raw.busyUntil = 0;
    raw.pausedUntil = (Math.floor(now / 86400000) + 1) * 86400000;
  } else if (action === "closed") {
    raw.closed = true;
    raw.pausedUntil = 0;
    raw.busyUntil = 0;
  } else if (action !== "update") {
    return { error: "invalid_action" };
  }
  if (b.prepMinutes !== undefined) raw.prepMinutes = clampInt(b.prepMinutes, 5, 180, 20);
  if (b.note !== undefined) raw.note = cleanStr(b.note, 120);
  if (b.noteBn !== undefined) raw.noteBn = cleanStr(b.noteBn, 120);
  if (b.openHours !== undefined) raw.openHours = cleanStr(b.openHours, 80);
  raw.updatedAt = now;
  await env.KV.put(KEY_PREFIX + merchantId, JSON.stringify(raw));
  return { state: deriveStoreState(raw, now) };
}
