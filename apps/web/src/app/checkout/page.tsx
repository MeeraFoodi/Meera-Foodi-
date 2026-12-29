"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, LockKeyhole, MapPin, ShieldCheck } from "lucide-react";
import { cartStoreGroups, cartTotalsAll, useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatTaka } from "@/lib/format";
import { coordsForArea } from "@/lib/livemap";
import { createLiveOrdersBatch, createLiveOrder, deviceNotifyKey, liveErrorText, liveOrderToLocal } from "@/lib/live";
import type { Order, PaymentMethod } from "@/lib/types";

const methods: { key: PaymentMethod; emoji: string; en: string; bn: string; descEn: string; descBn: string; available: boolean }[] = [
  { key: "cod", emoji: "💵", en: "Cash on delivery", bn: "ক্যাশ অন ডেলিভারি", descEn: "Pay the rider when your order arrives.", descBn: "অর্ডার হাতে পেয়ে রাইডারকে টাকা দিন।", available: true },
  { key: "wallet", emoji: "👛", en: "Meera Wallet", bn: "মীরা ওয়ালেট", descEn: "Coming soon — cash on delivery only for now.", descBn: "শীঘ্রই আসছে — এখন শুধু ক্যাশ অন ডেলিভারি।", available: false },
  { key: "bkash", emoji: "📱", en: "bKash", bn: "বিকাশ", descEn: "Coming soon — needs live payment gateway keys.", descBn: "শীঘ্রই আসছে — লাইভ পেমেন্ট গেটওয়ে কী দরকার।", available: false },
  { key: "nagad", emoji: "📲", en: "Nagad", bn: "নগদ", descEn: "Coming soon — needs merchant credentials.", descBn: "শীঘ্রই আসছে — মার্চেন্ট ক্রেডেনশিয়াল দরকার।", available: false },
];

export default function CheckoutPage() {
  const { state, hydrated, authed, totalsFor, saveLiveOrder, clearCart, notify, saveAddress } = useApp();
  const router = useRouter();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const defaultAddr = state.addresses.find((a) => a.isDefault) ?? state.addresses[0];
  const [addressChoice, setAddressChoice] = useState<string>(defaultAddr?.id ?? "new");
  const [newAddr, setNewAddr] = useState({ label: "Home", line: "", area: "Dhaka", phone: state.profile.phone });
  const [saveNew, setSaveNew] = useState(true);
  const [phone, setPhone] = useState(defaultAddr?.phone ?? state.profile.phone);
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cod");
  const [error, setError] = useState("");
  const [placing, setPlacing] = useState(false);
  const addressSettled = useRef(false);

  // Direct visits to /checkout hydrate addresses after first render; once the
  // saved default address is available, select it instead of the blank "new" form.
  useEffect(() => {
    if (!hydrated || addressSettled.current) return;
    addressSettled.current = true;
    if (defaultAddr) setAddressChoice((cur) => (cur === "new" ? defaultAddr.id : cur));
  }, [hydrated, defaultAddr]);

  const groups = cartStoreGroups(state);
  const multi = groups.length > 1;
  const anyClosed = groups.some((g) => !g.store || !g.store.open);
  const totals = cartTotalsAll(state);

  if (!hydrated) {
    return <div className="page"><div className="container container-narrow"><div className="card"><p className="muted">{t("Loading checkout…", "চেকআউট লোড হচ্ছে…")}</p></div></div></div>;
  }

  if (!authed) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card lock-screen" style={{ margin: 0 }}>
            <div className="lock-icon" aria-hidden>🔐</div>
            <h1>{t("Log in to place your order", "অর্ডার করতে লগইন করুন")}</h1>
            <p>{t("We use your phone number to send order updates from the shop and rider.", "অর্ডারের আপডেট পেতে আপনার ফোন নম্বর দরকার।")}</p>
            <div className="row-wrap" style={{ justifyContent: "center" }}>
              <Link href="/login/?next=/checkout/" className="btn btn-primary btn-lg">{t("Log in / Sign up", "লগইন / সাইন আপ")}</Link>
              <Link href="/cart/" className="btn btn-ghost">{t("Back to cart", "কার্টে ফিরুন")}</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!groups.length) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card lock-screen" style={{ margin: 0 }}>
            <div className="lock-icon" aria-hidden>🛒</div>
            <h1>{t("Nothing to check out", "চেকআউট করার মতো কিছু নেই")}</h1>
            <p>{t("Your cart is empty — add something from a shop first.", "আপনার কার্ট খালি — আগে দোকান থেকে কিছু যোগ করুন।")}</p>
            <Link href="/stores/" className="btn btn-primary">{t("Browse shops", "দোকান দেখুন")}</Link>
          </div>
        </div>
      </div>
    );
  }

  const onPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (placing) return;
    setError("");
    if (state.settings.maintenanceMode) {
      setError(t("Ordering is paused for maintenance. Please try again shortly.", "রক্ষণাবেক্ষণের কারণে অর্ডার সাময়িক বন্ধ। একটু পরে আবার চেষ্টা করুন।"));
      return;
    }
    if (method !== "cod") {
      setError(t("Only cash on delivery is available right now.", "এখন শুধু ক্যাশ অন ডেলিভারি চালু আছে।"));
      return;
    }
    const chosen = state.addresses.find((a) => a.id === addressChoice);
    let address = "";
    let finalPhone = phone;
    let chosenArea = "";
    if (chosen) {
      address = `${chosen.line}, ${chosen.area}`;
      chosenArea = chosen.area;
      finalPhone = chosen.phone || phone;
    } else {
      if (newAddr.line.trim().length < 8) {
        setError(t("Please enter a full delivery address (house, road, area).", "সম্পূর্ণ ডেলিভারি ঠিকানা লিখুন (বাসা, রোড, এলাকা)।"));
        return;
      }
      if (newAddr.phone.replace(/\D/g, "").length < 11) {
        setError(t("Enter a valid 11-digit mobile number.", "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।"));
        return;
      }
      chosenArea = newAddr.area.trim();
      address = `${newAddr.line.trim()}, ${chosenArea || "Dhaka"}`;
      finalPhone = newAddr.phone;
    }
    const digits = finalPhone.replace(/\D/g, "");
    if (!/^(?:880|0)?1[3-9]\d{8}$/.test(digits)) {
      setError(t("Enter a valid 11-digit mobile number (e.g. 017XXXXXXXX).", "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন ০১৭XXXXXXXX)।"));
      return;
    }
    if (!groups.length) {
      setError(t("Your cart is empty.", "আপনার কার্ট খালি।"));
      return;
    }
    if (anyClosed) {
      setError(t("One of these shops is closed right now. Please remove its items or try again when it reopens.", "দোকানগুলোর একটি এখন বন্ধ। এর পণ্য সরান বা খোলা হলে আবার চেষ্টা করুন।"));
      return;
    }
    setPlacing(true);
    try {
      const DHAKA = { lat: 23.7461, lng: 90.3742 };
      const ll = coordsForArea(address) ?? coordsForArea(chosenArea) ?? DHAKA;
      const shared = {
        delivery: { name: (state.profile.name.trim() || "Customer").slice(0, 60), label: address.slice(0, 180), lat: ll.lat, lng: ll.lng },
        customer: { name: (state.profile.name.trim() || "Meera Customer").slice(0, 60), phone: finalPhone },
        note: note.trim() || undefined,
        couponCode: state.coupon || undefined,
        notifyKey: deviceNotifyKey(),
      };
      let placed: Order[] = [];
      if (groups.length === 1) {
        const res = await createLiveOrder({
          storeId: groups[0].storeId,
          items: groups[0].lines.map(({ product, qty }) => ({ productId: product.id, qty, variant: 0 })),
          ...shared,
        });
        if (!res.ok || !res.data) {
          setError(liveErrorText(res.error, locale));
          return;
        }
        placed = [liveOrderToLocal(res.data)];
      } else {
        const res = await createLiveOrdersBatch({
          stores: groups.map((g) => ({
            storeId: g.storeId,
            items: g.lines.map(({ product, qty }) => ({ productId: product.id, qty, variant: 0 })),
          })),
          ...shared,
        });
        if (!res.ok || !res.data) {
          setError(liveErrorText(res.error, locale));
          return;
        }
        placed = res.data.orders;
      }
      if (!chosen && saveNew && newAddr.line.trim().length >= 8) {
        saveAddress({ label: newAddr.label || "Home", labelBn: newAddr.label || "বাসা", line: newAddr.line.trim(), area: newAddr.area.trim() || "Dhaka", phone: newAddr.phone, isDefault: state.addresses.length === 0 });
      }
      for (const local of placed) saveLiveOrder(local);
      clearCart();
      if (placed.length > 1) {
        notify(t(`${placed.length} orders placed — one per store. Track each one from My orders.`, `${placed.length}টি অর্ডার দেওয়া হয়েছে — প্রতিটি দোকানের জন্য আলাদা। আমার অর্ডার থেকে আলাদাভাবে ট্র্যাক করুন।`));
        router.push("/orders/");
      } else {
        notify(t("Order placed successfully!", "অর্ডার সফলভাবে দেওয়া হয়েছে!"));
        router.push(`/orders/track/?id=${placed[0].id}`);
      }
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="page">
      <div className="container">
        <Link href="/cart/" className="back-link"><ArrowLeft size={15} /> {t("Back to cart", "কার্টে ফিরুন")}</Link>
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Almost there", "প্রায় শেষ")}</div>
            <h1>{t("Checkout", "চেকআউট")}</h1>
            <p>{t("Confirm your address and payment method.", "ঠিকানা ও পেমেন্ট পদ্ধতি নিশ্চিত করুন।")}</p>
          </div>
        </div>

        <form className="cart-layout" onSubmit={onPlace} noValidate>
          <div className="stack">
            {/* Address */}
            <section className="card">
              <h3 className="row" style={{ gap: 8, marginBottom: 14 }}><MapPin size={18} /> {t("Delivery address", "ডেলিভারি ঠিকানা")}</h3>
              <div className="stack-sm">
                {state.addresses.map((a) => (
                  <button key={a.id} type="button" className={`choice ${addressChoice === a.id ? "active" : ""}`} onClick={() => { setAddressChoice(a.id); setPhone(a.phone); }}>
                    <span className="em" aria-hidden>🏠</span>
                    <span className="grow">
                      <b>{a.label} {a.isDefault ? <span className="badge badge-green" style={{ marginLeft: 6 }}>{t("Default", "ডিফল্ট")}</span> : null}</b>
                      <span>{a.line}, {a.area} · {a.phone}</span>
                    </span>
                  </button>
                ))}
                <button type="button" className={`choice ${addressChoice === "new" ? "active" : ""}`} onClick={() => setAddressChoice("new")}>
                  <span className="em" aria-hidden>➕</span>
                  <span className="grow">
                    <b>{t("Deliver to a new address", "নতুন ঠিকানায় ডেলিভারি")}</b>
                    <span>{t("Enter house, road and area", "বাসা, রোড ও এলাকা লিখুন")}</span>
                  </span>
                </button>
              </div>

              {addressChoice === "new" ? (
                <div className="form-grid mt-2">
                  <div className="field">
                    <label htmlFor="addr-line">{t("Full address", "সম্পূর্ণ ঠিকানা")}</label>
                    <input id="addr-line" className="input" value={newAddr.line} onChange={(e) => setNewAddr({ ...newAddr, line: e.target.value })} placeholder={t("House 12, Road 5, Dhanmondi", "বাসা ১২, রোড ৫, ধানমন্ডি")} />
                  </div>
                  <div className="field">
                    <label htmlFor="addr-area">{t("Area / city", "এলাকা / শহর")}</label>
                    <input id="addr-area" className="input" value={newAddr.area} onChange={(e) => setNewAddr({ ...newAddr, area: e.target.value })} placeholder="Dhaka 1205" />
                  </div>
                  <div className="field">
                    <label htmlFor="addr-phone">{t("Mobile number", "মোবাইল নম্বর")}</label>
                    <input id="addr-phone" className="input" inputMode="tel" value={newAddr.phone} onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })} placeholder="01XXXXXXXXX" />
                  </div>
                  <div className="field">
                    <label htmlFor="addr-label">{t("Label", "লেবেল")}</label>
                    <select id="addr-label" className="select" value={newAddr.label} onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })}>
                      <option value="Home">{t("Home", "বাসা")}</option>
                      <option value="Office">{t("Office", "অফিস")}</option>
                      <option value="Other">{t("Other", "অন্য")}</option>
                    </select>
                  </div>
                  <label className="row small span-2" style={{ gap: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={saveNew} onChange={(e) => setSaveNew(e.target.checked)} style={{ width: 18, height: 18, accentColor: "var(--red)" }} />
                    {t("Save this address to my account", "এই ঠিকানাটি অ্যাকাউন্টে সেভ করুন")}
                  </label>
                </div>
              ) : (
                <div className="field mt-2">
                  <label htmlFor="contact-phone">{t("Contact number for the rider", "রাইডারের জন্য যোগাযোগ নম্বর")}</label>
                  <input id="contact-phone" className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
              )}
            </section>

            {/* Payment */}
            <section className="card">
              <h3 className="row" style={{ gap: 8, marginBottom: 14 }}><ShieldCheck size={18} /> {t("Payment method", "পেমেন্ট পদ্ধতি")}</h3>
              <div className="choice-grid">
                {methods.map((m) => {
                  const disabled = !m.available;
                  return (
                    <button key={m.key} type="button" disabled={disabled} className={`choice ${method === m.key ? "active" : ""}`} onClick={() => setMethod(m.key)} aria-pressed={method === m.key}>
                      <span className="em" aria-hidden>{m.emoji}</span>
                      <span className="grow">
                        <b>{pick(locale, m.en, m.bn)} {!m.available ? <span className="badge badge-gray" style={{ marginLeft: 5 }}>{t("Soon", "শীঘ্রই")}</span> : null}</b>
                        <span>{pick(locale, m.descEn, m.descBn)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="hint mt-2">{t("Cash on delivery only for now. Wallet, mobile banking and cards will appear here once they are switched on.", "এখন শুধু ক্যাশ অন ডেলিভারি। ওয়ালেট, মোবাইল ব্যাংকিং ও কার্ড চালু হলে এখানে দেখাবে।")}</p>
            </section>

            {/* Note */}
            <section className="card">
              <div className="field">
                <label htmlFor="order-note">{t("Note for the shop or rider (optional)", "দোকান বা রাইডারের জন্য নোট (ঐচ্ছিক)")}</label>
                <textarea id="order-note" className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("e.g. Less spicy, call before arrival", "যেমন: কম ঝাল দিন, আসার আগে ফোন দেবেন")} maxLength={240} />
              </div>
            </section>
          </div>

          {/* Summary */}
          <aside className="sticky-card">
            <div className="card">
              <h3 style={{ marginBottom: 12 }}>{t("Your order", "আপনার অর্ডার")}</h3>
              {multi ? (
                <div className="alert alert-warn small" style={{ marginBottom: 8 }}>
                  {t(`${groups.length} stores — each store becomes a separate order with its own delivery fee, rider and 4-digit delivery PIN.`, `${groups.length}টি দোকান — প্রতিটি দোকান আলাদা অর্ডার হবে, নিজস্ব ডেলিভারি ফি, রাইডার ও ৪ সংখ্যার ডেলিভারি পিনসহ।`)}
                </div>
              ) : null}
              <div style={{ maxHeight: 260, overflowY: "auto" }}>
                {groups.map((group) => (
                  <div key={group.storeId} style={{ marginBottom: multi ? 10 : 0 }}>
                    <div className="row-between small" style={{ marginBottom: 2 }}>
                      <span className="bold">{group.store?.emoji} {group.store ? pick(locale, group.store.name, group.store.nameBn) : group.storeId}</span>
                      {multi ? <span className="tiny muted">{t("Delivery", "ডেলিভারি")} {formatTaka(totalsFor(group.storeId).deliveryFee)}</span> : null}
                    </div>
                    {group.lines.map(({ product: p, qty }) => (
                      <div key={p.id} className="row-between small" style={{ padding: "5px 0" }}>
                        <span>{p.emoji} {pick(locale, p.name, p.nameBn)} × {qty}</span>
                        <span className="bold">{formatTaka(p.price * qty)}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <div className="divider" style={{ margin: "10px 0" }} />
              <div className="summary-row"><span>{t("Subtotal", "সাবটোটাল")}</span><span>{formatTaka(totals.subtotal)}</span></div>
              <div className="summary-row"><span>{multi ? t(`Delivery fees (${groups.length} stores)`, `ডেলিভারি ফি (${groups.length}টি দোকান)`) : t("Delivery fee", "ডেলিভারি ফি")}</span><span>{totals.deliveryFee === 0 ? t("Free", "ফ্রি") : formatTaka(totals.deliveryFee)}</span></div>
              {totals.discount > 0 ? <div className="summary-row discount"><span>{t("Coupon", "কুপন")} {state.coupon}</span><span>−{formatTaka(totals.discount)}</span></div> : null}
              {multi && state.coupon ? <p className="tiny muted" style={{ marginTop: 4 }}>{t("The coupon applies only to store orders that meet its minimum.", "কুপন শুধু ন্যূনতম শর্ত পূরণ করা দোকানের অর্ডারে প্রযোজ্য হবে।")}</p> : null}
              {anyClosed ? <p className="error-text mt-2" role="alert">{t("One of these shops is closed right now.", "দোকানগুলোর একটি এখন বন্ধ।")}</p> : null}
              <div className="summary-row total"><span>{t("Total", "মোট")}</span><span>{formatTaka(totals.total)}</span></div>
              {error ? <p className="error-text mt-2" role="alert">{error}</p> : null}
              <button type="submit" className="btn btn-primary btn-block btn-lg mt-2" disabled={placing || anyClosed}>
                {placing
                  ? t("Placing order…", "অর্ডার হচ্ছে…")
                  : multi
                    ? `${t(`Place ${groups.length} orders`, `${groups.length}টি অর্ডার করুন`)} · ${formatTaka(totals.total)}`
                    : `${t("Place order", "অর্ডার করুন")} · ${formatTaka(totals.total)}`}
              </button>
              <p className="tiny muted center mt-2 row" style={{ justifyContent: "center", gap: 5 }}>
                <LockKeyhole size={12} /> {t("Cash on delivery only. Online payments are coming soon.", "এখন শুধু ক্যাশ অন ডেলিভারি। অনলাইন পেমেন্ট শীঘ্রই আসছে।")}
              </p>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}
