"use client";

import Link from "next/link";
import { useState } from "react";
import { Bell, ChevronRight, Heart, LogOut, MapPin, Moon, Plus, ReceiptText, RotateCcw, Store, Sun, Tag, Trash2, Wallet } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { SectionHead } from "@/components/ui";
import { getPartnerSession } from "@/lib/partner";

export default function AccountPage() {
  const { state, hydrated, authed, logout, updateProfile, setLocale, setTheme, saveAddress, removeAddress, resetDeviceData, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [showAddr, setShowAddr] = useState(false);
  const [addr, setAddr] = useState({ label: "Home", line: "", area: "Dhaka", phone: "" });
  const [editing, setEditing] = useState(false);
  const [profile, setProfile] = useState({ name: state.profile.name, phone: state.profile.phone, email: state.profile.email });

  if (!hydrated) {
    return <div className="page"><div className="container container-narrow"><div className="card"><p className="muted">{t("Loading…", "লোড হচ্ছে…")}</p></div></div></div>;
  }

  if (!authed) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card lock-screen" style={{ margin: 0 }}>
            <div className="lock-icon" aria-hidden>👤</div>
            <h1>{t("Your Meera Foodi account", "আপনার মীরা ফুডি অ্যাকাউন্ট")}</h1>
            <p>{t("Log in with your mobile number to manage orders, addresses, wallet and partner portals.", "মোবাইল নম্বর দিয়ে লগইন করে অর্ডার, ঠিকানা, ওয়ালেট ও পার্টনার পোর্টাল সামলান।")}</p>
            <Link href="/login/" className="btn btn-primary btn-lg">{t("Log in / Sign up", "লগইন / সাইন আপ")}</Link>
            <div className="row-wrap" style={{ justifyContent: "center" }}>
              <Link href="/wallet/" className="btn btn-sm"><Wallet size={15} /> {t("Wallet", "ওয়ালেট")}</Link>
              <Link href="/merchant/" className="btn btn-sm"><Store size={15} /> {t("Merchant portal", "মার্চেন্ট পোর্টাল")}</Link>
              <Link href="/rider/" className="btn btn-sm">🏍️ {t("Rider portal", "রাইডার পোর্টাল")}</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const unread = state.notifications.filter((n) => !n.read).length;
  /* Partner portals keep their own session (separate from the customer account). */
  const merchantLinked = !!getPartnerSession("merchant");
  const riderLinked = !!getPartnerSession("rider");

  const startEdit = () => {
    setProfile({ name: state.profile.name, phone: state.profile.phone, email: state.profile.email });
    setEditing(true);
  };
  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (profile.name.trim().length < 2) { notify(t("Name is too short", "নাম খুব ছোট"), "error"); return; }
    updateProfile({ name: profile.name.trim(), phone: profile.phone.trim(), email: profile.email.trim() });
    setEditing(false);
    notify(t("Profile updated", "প্রোফাইল আপডেট হয়েছে"));
  };
  const addAddress = (e: React.FormEvent) => {
    e.preventDefault();
    if (addr.line.trim().length < 6 || addr.phone.replace(/\D/g, "").length < 11) {
      notify(t("Enter a full address and 11-digit phone", "সম্পূর্ণ ঠিকানা ও ১১ ডিজিটের নম্বর দিন"), "error");
      return;
    }
    saveAddress({ label: addr.label, labelBn: addr.label, line: addr.line.trim(), area: addr.area.trim() || "Dhaka", phone: addr.phone, isDefault: state.addresses.length === 0 });
    setAddr({ label: "Home", line: "", area: "Dhaka", phone: "" });
    setShowAddr(false);
    notify(t("Address saved", "ঠিকানা সেভ হয়েছে"));
  };

  const menu = [
    { href: "/orders/", icon: <ReceiptText size={18} />, en: "My orders & trips", bn: "আমার অর্ডার ও ট্রিপ", sub: `${state.orders.length} ${t("orders", "অর্ডার")}` },
    { href: "/wallet/", icon: <Wallet size={18} />, en: "Meera Wallet", bn: "মীরা ওয়ালেট", sub: t("Coming soon", "শীঘ্রই আসছে") },
    { href: "/notifications/", icon: <Bell size={18} />, en: "Notifications", bn: "নোটিফিকেশন", sub: unread ? `${unread} ${t("unread", "অপঠিত")}` : t("All caught up", "সব পড়া হয়েছে") },
    { href: "/offers/", icon: <Tag size={18} />, en: "Offers & coupons", bn: "অফার ও কুপন", sub: "MEERA20 · FREEDEL · FLAT50" },
    { href: "/stores/?service=food", icon: <Heart size={18} />, en: "Order food again", bn: "আবার খাবার অর্ডার", sub: t("Your favourites are waiting", "প্রিয় খাবার অপেক্ষা করছে") },
    { href: "/merchant/", icon: <Store size={18} />, en: "Merchant portal", bn: "মার্চেন্ট পোর্টাল", sub: merchantLinked ? t("Portal open on this device", "পোর্টাল এই ডিভাইসে খোলা আছে") : t("Apply or restore access", "আবেদন করুন বা পোর্টালে ফিরুন") },
    { href: "/rider/", icon: <span style={{ fontSize: 17 }}>🏍️</span>, en: "Rider portal", bn: "রাইডার পোর্টাল", sub: riderLinked ? t("Portal open on this device", "পোর্টাল এই ডিভাইসে খোলা আছে") : t("Apply or restore access", "আবেদন করুন বা পোর্টালে ফিরুন") },
  ];

  return (
    <div className="page">
      <div className="container container-narrow">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Account", "অ্যাকাউন্ট")}</div>
            <h1>{t("Hello", "হ্যালো")}{state.profile.name ? `, ${state.profile.name.split(" ")[0]}` : ""} 👋</h1>
            <p>{t("Manage your profile, addresses and preferences.", "প্রোফাইল, ঠিকানা ও পছন্দ সামলান।")}</p>
          </div>
        </div>

        <div className="stack-lg">
          {/* profile */}
          <section className="card">
            <div className="row-between" style={{ alignItems: "flex-start" }}>
              <div className="profile-head">
                <div className="avatar" aria-hidden>{state.profile.name ? state.profile.name.slice(0, 1).toUpperCase() : "👤"}</div>
                <div>
                  <h3>{state.profile.name || t("Meera Foodi customer", "মীরা ফুডি গ্রাহক")}</h3>
                  <div className="small muted">{state.profile.phone} · {state.profile.email || t("No email", "ইমেইল নেই")}</div>
                </div>
              </div>
              {!editing ? <button type="button" className="btn btn-sm" onClick={startEdit}>{t("Edit profile", "প্রোফাইল এডিট")}</button> : null}
            </div>
            {editing ? (
              <form className="form-grid mt-3" onSubmit={saveProfile}>
                <div className="field"><label htmlFor="p-name">{t("Name", "নাম")}</label><input id="p-name" className="input" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></div>
                <div className="field"><label htmlFor="p-phone">{t("Mobile", "মোবাইল")}</label><input id="p-phone" className="input" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></div>
                <div className="field span-2"><label htmlFor="p-email">{t("Email", "ইমেইল")}</label><input id="p-email" className="input" type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} /></div>
                <div className="row-wrap span-2">
                  <button type="submit" className="btn btn-primary btn-sm">{t("Save changes", "সেভ করুন")}</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(false)}>{t("Cancel", "বাতিল")}</button>
                </div>
              </form>
            ) : null}
          </section>

          {/* menu */}
          <section className="list-card">
            {menu.map((m) => (
              <Link key={m.href} href={m.href} className="list-row">
                <span className="list-icon" aria-hidden>{m.icon}</span>
                <span className="grow"><b>{t(m.en, m.bn)}</b><small>{m.sub}</small></span>
                <ChevronRight size={17} className="muted" aria-hidden />
              </Link>
            ))}
          </section>

          {/* addresses */}
          <section>
            <SectionHead title={t("Saved addresses", "সেভ করা ঠিকানা")} action={<button type="button" className="btn btn-sm" onClick={() => setShowAddr((v) => !v)}><Plus size={15} /> {t("Add address", "ঠিকানা যোগ")}</button>} />
            <div className="stack-sm">
              {showAddr ? (
                <form className="card form-grid" onSubmit={addAddress}>
                  <div className="field"><label htmlFor="a-line">{t("Address line", "ঠিকানার লাইন")}</label><input id="a-line" className="input" value={addr.line} onChange={(e) => setAddr({ ...addr, line: e.target.value })} placeholder="House 12, Road 5, Dhanmondi" /></div>
                  <div className="field"><label htmlFor="a-area">{t("Area / city", "এলাকা / শহর")}</label><input id="a-area" className="input" value={addr.area} onChange={(e) => setAddr({ ...addr, area: e.target.value })} /></div>
                  <div className="field"><label htmlFor="a-phone">{t("Phone", "ফোন")}</label><input id="a-phone" className="input" value={addr.phone} onChange={(e) => setAddr({ ...addr, phone: e.target.value })} placeholder="01712345678" /></div>
                  <div className="field"><label htmlFor="a-label">{t("Label", "লেবেল")}</label><select id="a-label" className="select" value={addr.label} onChange={(e) => setAddr({ ...addr, label: e.target.value })}><option value="Home">{t("Home", "বাসা")}</option><option value="Office">{t("Office", "অফিস")}</option></select></div>
                  <div className="row-wrap span-2"><button type="submit" className="btn btn-primary btn-sm">{t("Save address", "ঠিকানা সেভ")}</button><button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowAddr(false)}>{t("Cancel", "বাতিল")}</button></div>
                </form>
              ) : null}
              {state.addresses.length === 0 && !showAddr ? (
                <div className="card small muted">{t("No saved addresses yet. Add one to check out faster.", "এখনো কোনো ঠিকানা সেভ করা নেই। দ্রুত চেকআউটের জন্য যোগ করুন।")}</div>
              ) : null}
              {state.addresses.map((a) => (
                <div key={a.id} className="card card-pad-sm row-between">
                  <div className="row" style={{ alignItems: "flex-start" }}>
                    <span className="list-icon" aria-hidden><MapPin size={18} /></span>
                    <div>
                      <b className="small">{a.label} {a.isDefault ? <span className="badge badge-green" style={{ marginLeft: 6 }}>{t("Default", "ডিফল্ট")}</span> : null}</b>
                      <div className="small muted">{a.line}, {a.area} · {a.phone}</div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    {!a.isDefault ? <button type="button" className="btn btn-sm" onClick={() => { saveAddress({ ...a, isDefault: true }); notify(t("Default address updated", "ডিফল্ট ঠিকানা বদলেছে")); }}>{t("Make default", "ডিফল্ট করুন")}</button> : null}
                    <button type="button" className="icon-btn" style={{ width: 36, height: 36, borderRadius: 11 }} aria-label={t("Remove address", "ঠিকানা মুছুন")} onClick={() => { removeAddress(a.id); notify(t("Address removed", "ঠিকানা মুছে ফেলা হয়েছে"), "info"); }}><Trash2 size={15} /></button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* preferences */}
          <section>
            <SectionHead title={t("Preferences", "পছন্দসমূহ")} />
            <div className="list-card">
              <div className="list-row">
                <span className="list-icon" aria-hidden>🌐</span>
                <span className="grow"><b>{t("Language", "ভাষা")}</b><small>{locale === "bn" ? "বাংলা (Bangla)" : "English"}</small></span>
                <button type="button" className="btn btn-sm" onClick={() => setLocale(locale === "bn" ? "en" : "bn")}>{locale === "bn" ? "Switch to English" : "বাংলায় বদলান"}</button>
              </div>
              <div className="list-row">
                <span className="list-icon" aria-hidden>{state.theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</span>
                <span className="grow"><b>{t("Appearance", "থিম")}</b><small>{state.theme === "light" ? t("Light", "লাইট") : t("Dark", "ডার্ক")}</small></span>
                <button type="button" className={`switch ${state.theme === "dark" ? "on" : ""}`} aria-label={t("Toggle dark mode", "ডার্ক মোড")} aria-pressed={state.theme === "dark"} onClick={() => setTheme(state.theme === "light" ? "dark" : "light")} />
              </div>
            </div>
          </section>

          <div className="row-wrap">
            <button type="button" className="btn btn-danger" onClick={() => { logout(); notify(t("Logged out", "লগআউট হয়েছে"), "info"); }}><LogOut size={16} /> {t("Log out", "লগআউট")}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { if (window.confirm(t("Reset all app data saved in this browser (profile, cart, saved orders, addresses)?", "এই ব্রাউজারে সেভ থাকা সব অ্যাপ ডেটা (প্রোফাইল, কার্ট, সেভ করা অর্ডার, ঠিকানা) মুছে নতুন করে শুরু করবেন?"))) { resetDeviceData(); notify(t("App data reset", "অ্যাপ ডেটা রিসেট হয়েছে"), "info"); } }}>
              <RotateCcw size={15} /> {t("Reset app data", "অ্যাপ ডেটা রিসেট")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
