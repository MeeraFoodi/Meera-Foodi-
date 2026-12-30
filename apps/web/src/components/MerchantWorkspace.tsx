"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  LoaderCircle,
  Power,
  RefreshCw,
  Store,
  XCircle,
} from "lucide-react";
import * as PA from "@/lib/partner";

type Locale = "bn" | "en";

const STORE_STATUS: Record<string, [string, string, string]> = {
  open: ["খোলা", "Open", "badge-green"],
  paused: ["সাময়িক বন্ধ", "Paused", "badge-amber"],
  busy: ["ব্যস্ত", "Busy", "badge-amber"],
  closed: ["বন্ধ", "Closed", "badge-red"],
};

const ORDER_STATUS: Record<string, [string, string]> = {
  searching: ["রাইডার খোঁজা হচ্ছে", "Searching rider"],
  accepted: ["রাইডার গ্রহণ করেছে", "Rider accepted"],
  arrived: ["রাইডার পৌঁছেছে", "Rider arrived"],
  picked_up: ["পিকআপ হয়েছে", "Picked up"],
  delivered: ["ডেলিভারি হয়েছে", "Delivered"],
  cancelled: ["বাতিল", "Cancelled"],
  expired: ["মেয়াদ শেষ", "Expired"],
};

const MERCHANT_STATUS: Record<string, [string, string, string]> = {
  new: ["নতুন অর্ডার", "New order", "badge-amber"],
  accepted: ["গৃহীত", "Accepted", "badge-blue"],
  preparing: ["তৈরি হচ্ছে", "Preparing", "badge-blue"],
  ready: ["প্যাক করা হয়েছে", "Ready", "badge-green"],
  rejected: ["প্রত্যাখ্যাত", "Rejected", "badge-red"],
};

const ORDER_FILTERS: Array<[string, string, string]> = [
  ["new", "নতুন", "New"],
  ["active", "চলমান", "Active"],
  ["preparing", "তৈরি হচ্ছে", "Preparing"],
  ["ready", "রেডি", "Ready"],
  ["delivered", "ডেলিভারি", "Delivered"],
  ["cancelled", "বাতিল", "Cancelled"],
  ["", "সব", "All"],
];

const INSIGHT_RANGES: Array<[number, string, string]> = [
  [1, "আজ", "Today"],
  [7, "৭ দিন", "7 days"],
  [30, "৩০ দিন", "30 days"],
];

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export default function MerchantWorkspace({
  token,
  locale,
  t,
  show,
}: {
  token: string;
  locale: Locale;
  t: (en: string, bn: string) => string;
  /** Which workspace card to render for the active app section. The component stays mounted so state (orders, filters, insights) survives section switches. */
  show: "store" | "orders" | "insights" | "none";
}) {
  /* ------------------------------ store state ---------------------------- */
  const [store, setStore] = useState<PA.StoreState | null>(null);
  const [storeErr, setStoreErr] = useState("");
  const [storeBusy, setStoreBusy] = useState("");
  const [storeMsg, setStoreMsg] = useState("");
  const [prep, setPrep] = useState("20");
  const [noteBn, setNoteBn] = useState("");
  const [noteEn, setNoteEn] = useState("");
  const [openHours, setOpenHours] = useState("");

  const loadStore = useCallback(async () => {
    setStoreErr("");
    const r = await PA.fetchStoreState(token);
    if (r.ok) {
      setStore(r.data);
      setPrep(String(r.data.prepMinutes));
      setNoteBn(r.data.noteBn || "");
      setNoteEn(r.data.note || "");
      setOpenHours(r.data.openHours || "");
    } else {
      setStoreErr(r.error);
    }
  }, [token]);

  useEffect(() => {
    void loadStore();
  }, [loadStore]);

  const storeAction = async (
    action: "open" | "pause" | "busy" | "tomorrow" | "closed" | "update",
    extra: Record<string, unknown> = {},
    okMsg?: string,
  ) => {
    if (storeBusy) return;
    setStoreBusy(action);
    setStoreErr("");
    setStoreMsg("");
    const r = await PA.updateStoreState(token, { action, ...extra });
    setStoreBusy("");
    if (r.ok) {
      setStore(r.data);
      setPrep(String(r.data.prepMinutes));
      setNoteBn(r.data.noteBn || "");
      setNoteEn(r.data.note || "");
      setOpenHours(r.data.openHours || "");
      setStoreMsg(
        okMsg ||
          (action === "open"
            ? t("Store reopened — customers can order again.", "দোকান আবার খোলা হয়েছে — গ্রাহকরা আবার অর্ডার করতে পারবেন।")
            : action === "pause"
              ? t("New orders are paused for the chosen time. Existing orders are not affected.", "নির্বাচিত সময়ের জন্য নতুন অর্ডার বন্ধ। আগের অর্ডারগুলো স্বাভাবিক চলবে।")
              : action === "busy"
                ? t("Store marked busy — customers see longer preparation time.", "দোকান ব্যস্ত চিহ্নিত — গ্রাহকরা বেশি প্রস্তুতির সময় দেখবেন।")
                : action === "tomorrow"
                  ? t("Store paused until 6:00 AM tomorrow.", "দোকান আগামীকাল সকাল ৬টা পর্যন্ত বন্ধ।")
                  : action === "closed"
                    ? t("Store closed until you reopen it.", "আপনি আবার না খোলা পর্যন্ত দোকান বন্ধ।")
                    : t("Store settings saved.", "দোকানের সেটিংস সেভ হয়েছে।")),
      );
    } else {
      setStoreErr(r.error);
    }
  };

  const saveSettings = () => {
    const p = Number(prep);
    if (!Number.isInteger(p) || p < 5 || p > 180) {
      setStoreErr(t("Preparation time must be a whole number from 5 to 180 minutes.", "প্রস্তুতির সময় ৫ থেকে ১৮০ মিনিটের পূর্ণসংখ্যা হতে হবে।"));
      return;
    }
    void storeAction("update", { prepMinutes: p, note: noteEn, noteBn, openHours }, t("Store settings saved.", "দোকানের সেটিংস সেভ হয়েছে।"));
  };

  /* ------------------------------- orders ------------------------------- */
  const [orderFilter, setOrderFilter] = useState("new");
  const [orders, setOrders] = useState<PA.MerchantOrder[] | null>(null);
  const [orderStats, setOrderStats] = useState<PA.MerchantOrderStats | null>(null);
  const [ordersErr, setOrdersErr] = useState("");
  const [ordersLimited, setOrdersLimited] = useState(false);
  const [ordersBusy, setOrdersBusy] = useState(false);
  const [actBusy, setActBusy] = useState("");
  const [actErr, setActErr] = useState<Record<string, string>>({});
  const [actMsg, setActMsg] = useState("");
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [rejectOpen, setRejectOpen] = useState<Record<string, boolean>>({});
  const filterRef = useRef(orderFilter);
  filterRef.current = orderFilter;

  const loadOrders = useCallback(
    async (f: string, silent = false) => {
      if (!silent) {
        setOrdersBusy(true);
        setOrdersErr("");
      }
      const r = await PA.fetchMerchantOrders(token, f);
      if (!silent) setOrdersBusy(false);
      if (filterRef.current !== f) return;
      if (r.ok) {
        setOrders(r.data.orders);
        setOrderStats(r.data.stats);
        setOrdersLimited(r.data.limited);
        setOrdersErr("");
        if (r.data.store) {
          setStore((prev) => {
            if (!prev) {
              setPrep(String(r.data.store.prepMinutes));
              setNoteBn(r.data.store.noteBn || "");
              setNoteEn(r.data.store.note || "");
              setOpenHours(r.data.store.openHours || "");
            }
            return r.data.store;
          });
        }
      } else {
        setOrdersErr(r.error);
      }
    },
    [token],
  );

  useEffect(() => {
    setOrders(null);
    void loadOrders(orderFilter);
  }, [orderFilter, loadOrders]);

  useEffect(() => {
    const id = window.setInterval(() => {
      void loadOrders(filterRef.current, true);
      void loadStore();
    }, 30000);
    return () => window.clearInterval(id);
  }, [loadOrders, loadStore]);

  const orderAction = async (o: PA.MerchantOrder, action: "accept" | "reject" | "preparing" | "ready") => {
    if (actBusy) return;
    const reason = (rejectReason[o.id] || "").trim();
    if (action === "reject" && reason.length < 2) {
      setActErr((m) => ({ ...m, [o.id]: t("Write a reason for rejecting the order (at least 2 characters). The customer sees it.", "অর্ডার প্রত্যাখ্যানের কারণ লিখুন (কমপক্ষে ২ অক্ষর)। গ্রাহক এটি দেখবেন।") }));
      return;
    }
    setActBusy(o.id + ":" + action);
    setActErr((m) => ({ ...m, [o.id]: "" }));
    setActMsg("");
    const r = await PA.merchantOrderAction(token, o.id, action, reason);
    setActBusy("");
    if (r.ok) {
      setActMsg(
        action === "accept"
          ? t("Order accepted — the customer was notified. Start preparing it now.", "অর্ডার গৃহীত — গ্রাহককে জানানো হয়েছে। এখন তৈরি শুরু করুন।")
          : action === "preparing"
            ? t("Marked as preparing — the customer can see progress.", "তৈরি হচ্ছে চিহ্নিত — গ্রাহক অগ্রগতি দেখতে পাবেন।")
            : action === "ready"
              ? t("Marked ready — the rider and customer were notified.", "রেডি চিহ্নিত — রাইডার ও গ্রাহককে জানানো হয়েছে।")
              : t("Order rejected and cancelled — the customer was notified with your reason.", "অর্ডার প্রত্যাখ্যান ও বাতিল — কারণসহ গ্রাহককে জানানো হয়েছে।"),
      );
      setRejectOpen((m) => ({ ...m, [o.id]: false }));
      setRejectReason((m) => ({ ...m, [o.id]: "" }));
      await loadOrders(filterRef.current, true);
    } else {
      setActErr((m) => ({ ...m, [o.id]: PA.partnerErrText(r.error, locale) }));
      if (r.error === "invalid_status" || r.error === "not_found") await loadOrders(filterRef.current, true);
    }
  };

  /* ------------------------------ insights ------------------------------ */
  const [days, setDays] = useState(7);
  const [insights, setInsights] = useState<PA.MerchantInsights | null>(null);
  const [insightsErr, setInsightsErr] = useState("");
  const [insightsBusy, setInsightsBusy] = useState(false);

  const loadInsights = useCallback(
    async (d: number) => {
      setInsightsBusy(true);
      setInsightsErr("");
      const r = await PA.fetchMerchantInsights(token, d);
      setInsightsBusy(false);
      if (r.ok) setInsights(r.data);
      else setInsightsErr(r.error);
    },
    [token],
  );

  useEffect(() => {
    void loadInsights(days);
  }, [days, loadInsights]);

  const st = store ? STORE_STATUS[store.status] || [store.status, store.status, "badge-gray"] : null;
  const untilText = (ts: number) => (ts ? PA.partnerWhen(ts, locale) : "");
  const maxDay = insights ? Math.max(1, ...insights.byDay.map((d) => d.sales)) : 1;
  const maxHour = insights ? Math.max(1, ...insights.busyHours) : 1;

  return (
    <div className="stack">
      {/* ---------------------------- store status --------------------------- */}
      {show === "store" ? (
      <div className="card" id="mw-store">
        <div className="row-between pp-head-row">
          <div>
            <h3>
              <Store size={18} aria-hidden className="pp-h-ic" />
              {t("Store status & availability", "দোকানের অবস্থা ও খোলা-বন্ধ")}
            </h3>
            <p className="hint">
              {t(
                "When you pause, mark busy or close, customers see it immediately and cannot place new orders. Orders already placed continue normally.",
                "সাময়িক বন্ধ, ব্যস্ত বা বন্ধ করলে গ্রাহকরা সঙ্গে সঙ্গে দেখতে পান ও নতুন অর্ডার দিতে পারেন না। আগের অর্ডারগুলো স্বাভাবিক চলতে থাকে।",
              )}
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void loadStore()} disabled={!!storeBusy}>
            <RefreshCw size={15} aria-hidden /> {t("Refresh", "রিফ্রেশ")}
          </button>
        </div>

        {storeErr ? (
          <div className="alert alert-danger mt-2" role="alert">
            <AlertTriangle size={16} aria-hidden />
            <span>{PA.partnerErrText(storeErr, locale)}</span>
          </div>
        ) : null}
        {storeMsg ? (
          <div className="alert mt-2 pp-alert-ok" role="status">
            <CheckCircle2 size={16} aria-hidden />
            <span>{storeMsg}</span>
          </div>
        ) : null}

        {!store ? (
          !storeErr ? <p className="muted small mt-2">{t("Loading store status…", "দোকানের অবস্থা আনা হচ্ছে…")}</p> : null
        ) : (
          <>
            <div className="mw-status-row mt-2">
              <span className={`badge ${st ? st[2] : "badge-gray"} mw-status-pill`}>
                ● {st ? (locale === "bn" ? st[0] : st[1]) : store.status}
              </span>
              <span className="small muted">
                {store.status === "paused" && store.pausedUntil
                  ? `${t("Paused until ", "বন্ধ ") }${untilText(store.pausedUntil)}`
                  : store.status === "busy" && store.busyUntil
                    ? `${t("Busy until ", "ব্যস্ত ") }${untilText(store.busyUntil)}`
                    : store.status === "open"
                      ? t("Customers can place orders now.", "গ্রাহকরা এখন অর্ডার করতে পারবেন।")
                      : t("Customers cannot place new orders.", "গ্রাহকরা নতুন অর্ডার করতে পারবেন না।")}
                {" · "}
                {t("Prep time ", "প্রস্তুতির সময় ") }
                {store.prepMinutes} {t("min", "মিনিট")}
              </span>
            </div>

            <div className="mw-actions mt-2">
              {store.status !== "open" ? (
                <button type="button" className="btn btn-green btn-sm" disabled={!!storeBusy} onClick={() => void storeAction("open")}>
                  {storeBusy === "open" ? <LoaderCircle size={15} className="pp-spin" aria-hidden /> : <Power size={15} aria-hidden />}{" "}
                  {t("Reopen now", "এখনই খুলুন")}
                </button>
              ) : null}
              <button type="button" className="btn btn-sm" disabled={!!storeBusy || store.status === "paused"} onClick={() => void storeAction("pause", { minutes: 30 })}>
                <Clock size={15} aria-hidden /> {t("Pause 30 min", "৩০ মিনিট বন্ধ")}
              </button>
              <button type="button" className="btn btn-sm" disabled={!!storeBusy || store.status === "paused"} onClick={() => void storeAction("pause", { minutes: 60 })}>
                <Clock size={15} aria-hidden /> {t("Pause 1 hour", "১ ঘণ্টা বন্ধ")}
              </button>
              <button type="button" className="btn btn-sm" disabled={!!storeBusy || store.status === "paused"} onClick={() => void storeAction("tomorrow")}>
                <Clock size={15} aria-hidden /> {t("Closed until tomorrow 6 AM", "আগামীকাল সকাল ৬টা পর্যন্ত বন্ধ")}
              </button>
              <button type="button" className="btn btn-sm" disabled={!!storeBusy || store.status === "busy"} onClick={() => void storeAction("busy", { minutes: 15 })}>
                <Clock size={15} aria-hidden /> {t("Busy 15 min", "১৫ মিনিট ব্যস্ত")}
              </button>
              <button type="button" className="btn btn-sm btn-danger" disabled={!!storeBusy || store.status === "closed"} onClick={() => void storeAction("closed")}>
                <XCircle size={15} aria-hidden /> {t("Close store", "দোকান বন্ধ করুন")}
              </button>
            </div>

            <div className="pp-divider" />
            <div className="form-grid">
              <div className="field">
                <label htmlFor="mw-prep">{t("Preparation time (5–180 min)", "প্রস্তুতির সময় (৫–১৮০ মিনিট)")}</label>
                <input
                  id="mw-prep"
                  className="input"
                  inputMode="numeric"
                  value={prep}
                  maxLength={3}
                  onChange={(e) => setPrep(e.target.value.replace(/[^\d]/g, ""))}
                />
              </div>
              <div className="field">
                <label htmlFor="mw-hours">{t("Opening hours (optional)", "খোলার সময় (ঐচ্ছিক)")}</label>
                <input
                  id="mw-hours"
                  className="input"
                  value={openHours}
                  maxLength={80}
                  placeholder={t("e.g. 10:00 AM – 10:00 PM", "যেমন: সকাল ১০টা – রাত ১০টা")}
                  onChange={(e) => setOpenHours(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="mw-note-bn">{t("Notice for customers (Bangla, optional)", "গ্রাহকদের জন্য নোটিশ (বাংলা, ঐচ্ছিক)")}</label>
                <input
                  id="mw-note-bn"
                  className="input"
                  value={noteBn}
                  maxLength={120}
                  placeholder="যেমন: আজ রাত ১০টা পর্যন্ত খোলা"
                  onChange={(e) => setNoteBn(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="mw-note-en">{t("Notice for customers (English, optional)", "গ্রাহকদের জন্য নোটিশ (ইংরেজি, ঐচ্ছিক)")}</label>
                <input
                  id="mw-note-en"
                  className="input"
                  value={noteEn}
                  maxLength={120}
                  placeholder="e.g. Open until 10 PM today"
                  onChange={(e) => setNoteEn(e.target.value)}
                />
              </div>
            </div>
            <button type="button" className="btn btn-primary mt-2" disabled={!!storeBusy} onClick={saveSettings}>
              {storeBusy === "update" ? <LoaderCircle size={16} className="pp-spin" aria-hidden /> : <CheckCircle2 size={16} aria-hidden />}{" "}
              {storeBusy === "update" ? t("Saving…", "সেভ হচ্ছে…") : t("Save store settings", "দোকানের সেটিংস সেভ করুন")}
            </button>
          </>
        )}
      </div>
      ) : null}

      {/* ------------------------------- orders ------------------------------ */}
      {show === "orders" ? (
      <div className="card" id="mw-orders">
        <div className="row-between pp-head-row">
          <div>
            <h3>
              <Store size={18} aria-hidden className="pp-h-ic" />
              {t("Orders", "অর্ডার")}
            </h3>
            <p className="hint">
              {t(
                "Accept a new order, mark it preparing, then ready for pickup. Rejecting cancels the order and tells the customer why.",
                "নতুন অর্ডার গ্রহণ করুন, “তৈরি হচ্ছে” চিহ্নিত করুন, প্যাক হলে “রেডি” দিন। প্রত্যাখ্যান করলে অর্ডার বাতিল হয় ও গ্রাহক কারণ জানতে পারেন।",
              )}
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void loadOrders(orderFilter)} disabled={ordersBusy}>
            <RefreshCw size={15} aria-hidden /> {ordersBusy ? t("Loading…", "আনা হচ্ছে…") : t("Refresh", "রিফ্রেশ")}
          </button>
        </div>

        <div className="chips mt-2">
          {ORDER_FILTERS.map(([id, bn, en]) => (
            <button
              key={id || "all"}
              type="button"
              className={`chip${orderFilter === id ? " active" : ""}`}
              aria-pressed={orderFilter === id}
              onClick={() => setOrderFilter(id)}
            >
              {locale === "bn" ? bn : en}
              {id && orderStats ? ` (${num((orderStats as unknown as Record<string, unknown>)[id])})` : ""}
            </button>
          ))}
        </div>

        {actMsg ? (
          <div className="alert mt-2 pp-alert-ok" role="status">
            <CheckCircle2 size={16} aria-hidden />
            <span>{actMsg}</span>
          </div>
        ) : null}
        {ordersErr ? (
          <div className="alert alert-danger mt-2" role="alert">
            <AlertTriangle size={16} aria-hidden />
            <span>{PA.partnerErrText(ordersErr, locale)}</span>
          </div>
        ) : null}

        {!orders ? (
          !ordersErr ? <p className="muted small mt-2">{t("Loading orders…", "অর্ডার আনা হচ্ছে…")}</p> : null
        ) : orders.length === 0 ? (
          <p className="hint mt-2">
            {t("No orders in this filter yet. New orders appear here automatically and refresh every 30 seconds.", "এই ফিল্টারে এখনো কোনো অর্ডার নেই। নতুন অর্ডার এখানে নিজে থেকে আসবে এবং প্রতি ৩০ সেকেন্ডে রিফ্রেশ হবে।")}
          </p>
        ) : (
          <div className="pp-prod-list">
            {ordersLimited ? (
              <p className="hint">{t("Too many orders to scan right now — the list may be incomplete.", "একবারে সব অর্ডার দেখা যাচ্ছে না — তালিকা অসম্পূর্ণ হতে পারে।")}</p>
            ) : null}
            {orders.map((o) => {
              const ms = MERCHANT_STATUS[o.merchantStatus] || [o.merchantStatus, o.merchantStatus, "badge-gray"];
              const os = ORDER_STATUS[o.status] || [o.status, o.status];
              const terminal = o.status === "delivered" || o.status === "cancelled" || o.status === "expired";
              const busy = actBusy.startsWith(o.id + ":");
              const ro = !!rejectOpen[o.id];
              return (
                <div className="mw-order" key={o.id}>
                  <div className="row-between mw-order-head">
                    <div>
                      <b>#{o.id}</b>{" "}
                      <span className={`badge ${ms[2]}`}>{locale === "bn" ? ms[0] : ms[1]}</span>{" "}
                      <span className="badge badge-gray">{locale === "bn" ? os[0] : os[1]}</span>
                    </div>
                    <span className="small muted">{PA.partnerWhen(o.createdAt, locale)}</span>
                  </div>
                  <div className="mw-order-grid">
                    <div>
                      <div className="small"><b>{t("Customer", "গ্রাহক")}:</b> {o.customer?.name || "—"} · {o.customer?.phone || "—"}</div>
                      {o.drop?.label ? <div className="small"><b>{t("Address", "ঠিকানা")}:</b> {o.drop.label}</div> : null}
                      {o.note ? <div className="small"><b>{t("Note", "নোট")}:</b> {o.note}</div> : null}
                      {o.rider ? (
                        <div className="small">
                          <b>{t("Rider", "রাইডার")}:</b> {[o.rider.name, o.rider.phone, o.rider.vehicleType, o.rider.vehicleModel, o.rider.vehicleReg].filter(Boolean).join(" · ")}
                        </div>
                      ) : null}
                      {o.merchantStatus === "rejected" && o.merchantRejectReason ? (
                        <div className="small error-text">{t("Reject reason: ", "প্রত্যাখ্যানের কারণ: ")}{o.merchantRejectReason}</div>
                      ) : null}
                      {o.status === "cancelled" && o.cancelReason && o.cancelReason !== "merchant_rejected" ? (
                        <div className="small error-text">{t("Cancelled: ", "বাতিল: ")}{o.cancelReason}</div>
                      ) : null}
                    </div>
                    <div>
                      <ul className="mw-items">
                        {(o.items || []).map((it, idx) => (
                          <li key={idx}>
                            <span className="grow">
                              {it.qty} × {locale === "bn" ? it.nameBn || it.nameEn : it.nameEn || it.nameBn}
                              {it.variantEn || it.variantBn ? ` (${locale === "bn" ? it.variantBn || it.variantEn : it.variantEn || it.variantBn})` : ""}
                            </span>
                            <b>{PA.partnerMoney(num(it.lineTotal), locale)}</b>
                          </li>
                        ))}
                      </ul>
                      <div className="small muted">
                        {t("Items ", "পণ্য ") }{PA.partnerMoney(o.subtotal, locale)}
                        {" · "}{t("Delivery ", "ডেলিভারি ") }{PA.partnerMoney(o.deliveryFee, locale)}
                        {o.discount ? ` · ${t("Discount ", "ছাড় ") }${PA.partnerMoney(o.discount, locale)}${o.couponCode ? ` (${o.couponCode})` : ""}` : ""}
                      </div>
                      <div className="mw-total">
                        {t("Collect cash on delivery: ", "ক্যাশ অন ডেলিভারিতে নিবেন: ")}
                        <b>{PA.partnerMoney(o.total, locale)}</b>
                      </div>
                      <div className="hint">
                        {t("Your sale (items) ", "আপনার বিক্রি (পণ্য) ") }{PA.partnerMoney(o.subtotal, locale)}
                        {" · "}{t("commission at delivery as per category", "কমিশন ডেলিভারির সময় ক্যাটাগরি অনুযায়ী কাটা হবে")}
                      </div>
                    </div>
                  </div>

                  {actErr[o.id] ? (
                    <div className="alert alert-danger mt-1" role="alert">
                      <AlertTriangle size={16} aria-hidden />
                      <span>{actErr[o.id]}</span>
                    </div>
                  ) : null}

                  {!terminal && o.merchantStatus === "new" ? (
                    <div className="mw-order-actions mt-2">
                      <button type="button" className="btn btn-green btn-sm" disabled={busy} onClick={() => void orderAction(o, "accept")}>
                        {actBusy === o.id + ":accept" ? <LoaderCircle size={15} className="pp-spin" aria-hidden /> : <CheckCircle2 size={15} aria-hidden />}{" "}
                        {t("Accept order", "অর্ডার গ্রহণ করুন")}
                      </button>
                      {!ro ? (
                        <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setRejectOpen((m) => ({ ...m, [o.id]: true }))}>
                          <XCircle size={15} aria-hidden /> {t("Reject", "প্রত্যাখ্যান")}
                        </button>
                      ) : (
                        <>
                          <input
                            id={`mw-reject-${o.id}`}
                            className="input mw-reject-input"
                            type="text"
                            maxLength={120}
                            placeholder={t("Reason (shown to customer)", "কারণ (গ্রাহক দেখবেন)")}
                            value={rejectReason[o.id] || ""}
                            onChange={(e) => {
                              const v = e.target.value;
                              setRejectReason((m) => ({ ...m, [o.id]: v }));
                              setActErr((m) => ({ ...m, [o.id]: "" }));
                            }}
                          />
                          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => void orderAction(o, "reject")}>
                            {actBusy === o.id + ":reject" ? <LoaderCircle size={15} className="pp-spin" aria-hidden /> : <XCircle size={15} aria-hidden />}{" "}
                            {t("Confirm reject", "প্রত্যাখ্যান নিশ্চিত করুন")}
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setRejectOpen((m) => ({ ...m, [o.id]: false }))}>
                            {t("Cancel", "বাতিল")}
                          </button>
                        </>
                      )}
                    </div>
                  ) : null}

                  {!terminal && o.merchantStatus === "accepted" ? (
                    <div className="mw-order-actions mt-2">
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void orderAction(o, "preparing")}>
                        {actBusy === o.id + ":preparing" ? <LoaderCircle size={15} className="pp-spin" aria-hidden /> : <Clock size={15} aria-hidden />}{" "}
                        {t("Start preparing", "তৈরি শুরু করুন")}
                      </button>
                    </div>
                  ) : null}

                  {!terminal && o.merchantStatus === "preparing" ? (
                    <div className="mw-order-actions mt-2">
                      <button type="button" className="btn btn-green btn-sm" disabled={busy} onClick={() => void orderAction(o, "ready")}>
                        {actBusy === o.id + ":ready" ? <LoaderCircle size={15} className="pp-spin" aria-hidden /> : <CheckCircle2 size={15} aria-hidden />}{" "}
                        {t("Mark ready for pickup", "পিকআপের জন্য রেডি করুন")}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
      ) : null}

      {/* ------------------------------ insights ----------------------------- */}
      {show === "insights" ? (
      <div className="card" id="mw-insights">
        <div className="row-between pp-head-row">
          <div>
            <h3>
              <BarChart3 size={18} aria-hidden className="pp-h-ic" />
              {t("Sales insights", "বিক্রির হিসাব")}
            </h3>
            <p className="hint">
              {t(
                "Real numbers from delivered orders in your shop — sales, commission estimate, busy hours and best-selling items.",
                "আপনার দোকানের ডেলিভারি হওয়া অর্ডারের আসল হিসাব — বিক্রি, আনুমানিক কমিশন, ব্যস্ত সময় ও সবচেয়ে বেশি বিক্রি হওয়া পণ্য।",
              )}
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void loadInsights(days)} disabled={insightsBusy}>
            <RefreshCw size={15} aria-hidden /> {insightsBusy ? t("Loading…", "আনা হচ্ছে…") : t("Refresh", "রিফ্রেশ")}
          </button>
        </div>

        <div className="chips mt-2">
          {INSIGHT_RANGES.map(([d, bn, en]) => (
            <button
              key={d}
              type="button"
              className={`chip${days === d ? " active" : ""}`}
              aria-pressed={days === d}
              onClick={() => setDays(d)}
            >
              {locale === "bn" ? bn : en}
            </button>
          ))}
        </div>

        {insightsErr ? (
          <div className="alert alert-danger mt-2" role="alert">
            <AlertTriangle size={16} aria-hidden />
            <span>{PA.partnerErrText(insightsErr, locale)}</span>
          </div>
        ) : null}

        {!insights ? (
          !insightsErr ? <p className="muted small mt-2">{t("Loading insights…", "হিসাব আনা হচ্ছে…")}</p> : null
        ) : (
          <>
            {insights.limited ? (
              <p className="hint mt-1">{t("Some older orders could not be scanned for this report.", "পুরোনো কিছু অর্ডার এই রিপোর্টে দেখা যায়নি।")}</p>
            ) : null}
            <div className="pp-kv mt-2">
              <div><span>{t("Orders placed", "মোট অর্ডার")}</span><b>{insights.stats.ordersPlaced}</b></div>
              <div><span>{t("Delivered", "ডেলিভারি হয়েছে")}</span><b>{insights.stats.deliveredOrders}</b></div>
              <div><span>{t("Cancelled", "বাতিল")}</span><b>{insights.stats.cancelledOrders}</b></div>
              <div><span>{t("Gross sales (items)", "মোট বিক্রি (পণ্য)")}</span><b>{PA.partnerMoney(insights.stats.grossSales, locale)}</b></div>
              <div><span>{t("Commission estimate", "আনুমানিক কমিশন")} ({PA.partnerPct(insights.commissionPct, locale)})</span><b>{PA.partnerMoney(insights.stats.commissionEstimate, locale)}</b></div>
              <div><span>{t("Net estimate", "আনুমানিক নিট আয়")}</span><b>{PA.partnerMoney(insights.stats.netEstimate, locale)}</b></div>
              <div><span>{t("Average order", "গড় অর্ডার")}</span><b>{PA.partnerMoney(insights.stats.avgOrderValue, locale)}</b></div>
              <div><span>{t("Items sold", "বিক্রি হওয়া পণ্য")}</span><b>{insights.stats.itemsSold}</b></div>
              <div><span>{t("Delivery fees collected", "সংগৃহীত ডেলিভারি ফি")}</span><b>{PA.partnerMoney(insights.stats.deliveryFees, locale)}</b></div>
              <div><span>{t("Coupon discounts", "কুপন ছাড়")}</span><b>{PA.partnerMoney(insights.stats.discounts, locale)}</b></div>
            </div>

            <h4 className="mt-3">{t("Sales by day", "দিন অনুযায়ী বিক্রি")}</h4>
            <div className="mw-bars mt-1">
              {insights.byDay.map((d) => (
                <div className="mw-bar-row" key={d.date}>
                  <span className="mw-bar-label small muted">{d.date.slice(5)}</span>
                  <span className="mw-bar-track">
                    <span className="mw-bar-fill" style={{ width: `${Math.round((d.sales / maxDay) * 100)}%` }} />
                  </span>
                  <span className="small mw-bar-val">{PA.partnerMoney(d.sales, locale)} · {d.orders}</span>
                </div>
              ))}
            </div>

            <h4 className="mt-3">{t("Busy hours (delivered orders)", "ব্যস্ত সময় (ডেলিভারি অর্ডার)")}</h4>
            <div className="mw-hours mt-1" aria-label={t("Busy hours", "ব্যস্ত সময়")}>
              {insights.busyHours.map((n, h) => (
                <span className="mw-hour" key={h} title={`${h}:00 — ${n}`}>
                  <span className="mw-hour-bar" style={{ height: `${Math.round((n / maxHour) * 100)}%` }} />
                  <span className="mw-hour-lb">{h % 6 === 0 ? h : ""}</span>
                </span>
              ))}
            </div>

            <h4 className="mt-3">{t("Best-selling items", "সবচেয়ে বেশি বিক্রি হওয়া পণ্য")}</h4>
            {insights.topItems.length === 0 ? (
              <p className="hint mt-1">{t("No delivered items in this period yet.", "এই সময়ে এখনো ডেলিভারি হওয়া পণ্য নেই।")}</p>
            ) : (
              <ul className="mw-items mt-1">
                {insights.topItems.map((it, i) => (
                  <li key={it.productId || i}>
                    <span className="grow">{i + 1}. {locale === "bn" ? it.nameBn || it.nameEn : it.nameEn || it.nameBn}</span>
                    <span className="small muted">{it.qty} {t("sold", "বিক্রি")} · </span>
                    <b>{PA.partnerMoney(it.sales, locale)}</b>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      ) : null}
    </div>
  );
}
