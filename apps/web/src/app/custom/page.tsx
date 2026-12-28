"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate, formatTaka } from "@/lib/format";
import { EmptyState } from "@/components/ui";

const statusMap: Record<string, { en: string; bn: string; tone: string; emoji: string }> = {
  submitted: { en: "Submitted", bn: "জমা হয়েছে", tone: "badge-amber", emoji: "📨" },
  quoted: { en: "Quote ready", bn: "কোটেশন এসেছে", tone: "badge-blue", emoji: "💬" },
  accepted: { en: "Accepted", bn: "গ্রহণ করা হয়েছে", tone: "badge-green", emoji: "✅" },
  completed: { en: "Completed", bn: "সম্পন্ন", tone: "badge-green", emoji: "🎉" },
  cancelled: { en: "Cancelled", bn: "বাতিল", tone: "badge-red", emoji: "❌" },
};

export default function CustomPage() {
  const { state, createCustomRequest, updateCustomRequest, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [budget, setBudget] = useState("");
  const [address, setAddress] = useState(state.addresses[0] ? `${state.addresses[0].line}, ${state.addresses[0].area}` : "");
  const [phone, setPhone] = useState(state.profile.phone);
  const [error, setError] = useState("");

  if (state.settings.enabledServices.custom === false) {
    return (
      <div className="page"><div className="container container-narrow"><div className="card">
        <EmptyState emoji="✍️" title={t("Custom requests are paused", "কাস্টম অর্ডার এখন বন্ধ")} text={t("The admin has temporarily disabled custom requests.", "অ্যাডমিন কাস্টম অর্ডার সাময়িকভাবে বন্ধ রেখেছেন।")} action={<Link href="/" className="btn btn-primary">{t("Back to home", "হোমে ফিরুন")}</Link>} />
      </div></div></div>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (title.trim().length < 3) return setError(t("Give your request a short title.", "রিকোয়েস্টের একটি ছোট শিরোনাম দিন।"));
    if (details.trim().length < 10) return setError(t("Please describe what you need (at least 10 characters).", "কী দরকার অন্তত ১০ অক্ষরে লিখুন।"));
    const b = Number(budget);
    if (!Number.isFinite(b) || b < 50) return setError(t("Enter a budget of at least ৳50.", "সর্বনিম্ন ৳৫০ বাজেট লিখুন।"));
    if (address.trim().length < 8) return setError(t("Enter your full delivery address.", "সম্পূর্ণ ডেলিভারি ঠিকানা লিখুন।"));
    if (phone.replace(/\D/g, "").length < 11) return setError(t("Enter a valid 11-digit phone number.", "সঠিক ১১ ডিজিটের ফোন নম্বর দিন।"));
    const res = createCustomRequest({ title: title.trim(), details: details.trim(), budget: Math.round(b), address: address.trim(), phone: phone.trim() });
    if (!res.ok) return setError(res.message);
    notify(res.message);
    setTitle(""); setDetails(""); setBudget("");
  };

  return (
    <div className="page">
      <div className="container">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {t("Back to home", "হোমে ফিরুন")}</Link>
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Meera Custom", "মীরা কাস্টম")}</div>
            <h1>{t("Need something special? Just ask.", "বিশেষ কিছু দরকার? শুধু বলুন।")}</h1>
            <p>{t("Tell us what you need and your budget — our team reviews it and sends a quote.", "কী দরকার আর বাজেট কত লিখে দিন — টিম দেখে কোটেশন পাঠাবে।")}</p>
          </div>
        </div>

        <div className="cart-layout">
          <form className="card stack" onSubmit={submit} noValidate>
            <h3>{t("New custom request", "নতুন কাস্টম রিকোয়েস্ট")}</h3>
            <div className="field">
              <label htmlFor="cr-title">{t("What do you need?", "কী প্রয়োজন?")}</label>
              <input id="cr-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("e.g. Birthday cake with photo print", "যেমন: ছবি দেওয়া জন্মদিনের কেক")} maxLength={80} />
            </div>
            <div className="field">
              <label htmlFor="cr-details">{t("Details", "বিস্তারিত")}</label>
              <textarea id="cr-details" className="textarea" value={details} onChange={(e) => setDetails(e.target.value)} placeholder={t("Quantity, preferences, date needed, any special instructions…", "পরিমাণ, পছন্দ, কবে দরকার, বিশেষ নির্দেশনা…")} maxLength={600} />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="cr-budget">{t("Your budget (৳)", "আপনার বাজেট (৳)")}</label>
                <input id="cr-budget" className="input" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ""))} placeholder="1500" />
              </div>
              <div className="field">
                <label htmlFor="cr-phone">{t("Mobile number", "মোবাইল নম্বর")}</label>
                <input id="cr-phone" className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01712345678" />
              </div>
              <div className="field span-2">
                <label htmlFor="cr-address">{t("Delivery address", "ডেলিভারি ঠিকানা")}</label>
                <input id="cr-address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("House, road, area", "বাসা, রোড, এলাকা")} />
              </div>
            </div>
            {error ? <p className="error-text" role="alert">{error}</p> : null}
            <button type="submit" className="btn btn-primary btn-lg"><Send size={17} /> {t("Submit request", "রিকোয়েস্ট জমা দিন")}</button>
            <p className="hint">{t("Requests are saved on this device. Our team replies with a quote from the admin panel.", "রিকোয়েস্ট এই ডিভাইসে সেভ হয়। আমাদের টিম অ্যাডমিন প্যানেল থেকে কোটেশন পাঠায়।")}</p>
          </form>

          <aside className="stack">
            <div className="card card-dark">
              <h3 style={{ marginBottom: 8 }}>{t("How custom orders work", "কাস্টম অর্ডার যেভাবে কাজ করে")}</h3>
              <ol className="stack-sm small" style={{ color: "rgba(255,255,255,0.82)", paddingLeft: 18, listStyle: "decimal" }}>
                <li>{t("You describe the item or task and your budget.", "আপনি পণ্য বা কাজ ও বাজেট লিখে জানান।")}</li>
                <li>{t("Our team checks availability and sends a quote.", "টিম দেখে কোটেশন পাঠায়।")}</li>
                <li>{t("Accept the quote and we get it delivered.", "কোটেশন গ্রহণ করলে আমরা ডেলিভারির ব্যবস্থা করি।")}</li>
              </ol>
            </div>
            <div className="card">
              <h3 style={{ marginBottom: 10 }}>{t("Your requests", "আপনার রিকোয়েস্ট")}</h3>
              {state.customRequests.length === 0 ? (
                <p className="small muted">{t("No requests yet. Submit the form and it will appear here.", "এখনো কোনো রিকোয়েস্ট নেই। ফর্ম জমা দিলে এখানে দেখা যাবে।")}</p>
              ) : (
                <div className="stack-sm">
                  {state.customRequests.map((r) => {
                    const st = statusMap[r.status] ?? statusMap.submitted;
                    return (
                      <div key={r.id} className="card card-pad-sm card-flat" style={{ borderRadius: 15 }}>
                        <div className="row-between" style={{ alignItems: "flex-start" }}>
                          <div>
                            <b className="small">{r.title}</b>
                            <div className="tiny muted">{r.id} · {formatDate(r.createdAt, locale)}</div>
                          </div>
                          <span className={`badge ${st.tone}`}>{st.emoji} {pick(locale, st.en, st.bn)}</span>
                        </div>
                        <p className="small muted mt-1">{r.details}</p>
                        <div className="row-between mt-1">
                          <span className="small">{t("Budget", "বাজেট")}: <b>{formatTaka(r.budget)}</b></span>
                          {typeof r.quote === "number" ? <span className="small">{t("Quote", "কোটেশন")}: <b style={{ color: "var(--red)" }}>{formatTaka(r.quote)}</b></span> : null}
                        </div>
                        {r.status === "quoted" && typeof r.quote === "number" ? (
                          <div className="row-wrap mt-2">
                            <button type="button" className="btn btn-sm btn-primary" onClick={() => { updateCustomRequest(r.id, { status: "accepted" }); notify(t("Quote accepted — we will contact you soon", "কোটেশন গ্রহণ করা হয়েছে — শিগগিরই যোগাযোগ করব")); }}>{t("Accept quote", "কোটেশন গ্রহণ")}</button>
                            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { updateCustomRequest(r.id, { status: "cancelled" }); notify(t("Request cancelled", "রিকোয়েস্ট বাতিল হয়েছে"), "info"); }}>{t("Decline", "প্রত্যাখ্যান")}</button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
