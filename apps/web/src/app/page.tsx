"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  Bike,
  ChevronRight,
  MapPin,
  Package,
  Search,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  ClipboardList,
  Timer,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { StoreCard } from "@/components/cards";
import { EmptyState, SectionHead } from "@/components/ui";
import { PHOTO_BANNERS } from "@/lib/media";

const modules = [
  {
    key: "food",
    href: "/stores/?service=food",
    cls: "food",
    Icon: UtensilsCrossed,
    en: "Food",
    bn: "খাবার",
    subEn: "Kacchi, biryani, burgers & more",
    subBn: "কাচ্চি, বিরিয়ানি, বার্গার আরও অনেক",
    ctaEn: "Order food",
    ctaBn: "খাবার অর্ডার",
  },
  {
    key: "grocery",
    href: "/stores/?service=grocery",
    cls: "grocery",
    Icon: ShoppingBasket,
    en: "Grocery",
    bn: "গ্রোসারি",
    subEn: "Bazar, rice, oil & daily essentials",
    subBn: "বাজার, চাল, তেল ও নিত্যপ্রয়োজনীয়",
    ctaEn: "Shop grocery",
    ctaBn: "গ্রোসারি নিন",
  },
  {
    key: "ride",
    href: "/ride/",
    cls: "ride",
    Icon: Bike,
    en: "Ride",
    bn: "রাইড",
    subEn: "Bike, CNG or car",
    subBn: "বাইক, সিএনজি বা কার",
    ctaEn: "Book a ride",
    ctaBn: "রাইড বুক করুন",
  },
  {
    key: "custom",
    href: "/custom/",
    cls: "custom",
    Icon: ClipboardList,
    en: "Custom Order",
    bn: "কাস্টম অর্ডার",
    subEn: "Anything from any shop — a rider buys it",
    subBn: "যেকোনো দোকান থেকে যা লাগবে — রাইডার কিনে আনবে",
    ctaEn: "Order custom",
    ctaBn: "কাস্টম অর্ডার করুন",
  },
  {
    key: "parcel",
    href: "/parcel/",
    cls: "parcel",
    Icon: Package,
    en: "Parcel",
    bn: "পার্সেল",
    subEn: "Documents, food, gifts — sent fast",
    subBn: "ডকুমেন্ট, খাবার, গিফট — দ্রুত পৌঁছাবে",
    ctaEn: "Send a parcel",
    ctaBn: "পার্সেল পাঠান",
  },
];

const categories: { emoji: string; en: string; bn: string; href: string }[] = [
  { emoji: "🍛", en: "Kacchi", bn: "কাচ্চি", href: "/search/?q=Kacchi" },
  { emoji: "🍗", en: "Biryani", bn: "বিরিয়ানি", href: "/search/?q=Biryani" },
  { emoji: "🍔", en: "Burger", bn: "বার্গার", href: "/search/?q=Burger" },
  { emoji: "🛒", en: "Grocery", bn: "গ্রোসারি", href: "/stores/?service=grocery" },
  { emoji: "📱", en: "Gadgets", bn: "গ্যাজেট", href: "/stores/?service=shop" },
  { emoji: "👕", en: "Fashion", bn: "ফ্যাশন", href: "/search/?q=Panjabi" },
  { emoji: "🎁", en: "Offers", bn: "অফার", href: "/offers/" },
];

const verticals = [
  {
    href: "/ride/",
    service: "ride",
    img: "/img/banners/ride.jpg",
    emoji: "🏍️",
    color: "#1D4ED8",
    soft: "#CFE2F1",
    btn: "btn-blue",
    en: "Ride",
    bn: "রাইড",
    descEn: "Bike, CNG or car — see the distance and fare estimate before you book.",
    descBn: "বাইক, সিএনজি বা কার — বুক করার আগেই দূরত্ব ও ভাড়ার হিসাব দেখুন।",
    ctaEn: "Book a ride",
    ctaBn: "রাইড বুক করুন",
  },
  {
    href: "/parcel/",
    service: "parcel",
    img: "/img/banners/parcel.jpg",
    emoji: "📦",
    color: "#B45309",
    soft: "#FBE7C6",
    btn: "btn-parcel",
    en: "Parcel",
    bn: "পার্সেল",
    descEn: "Send documents, food or gifts across Dhaka and see the fare up front.",
    descBn: "ঢাকার ভেতর ডকুমেন্ট, খাবার বা গিফট পাঠান — আগেই ভাড়া জেনে নিন।",
    ctaEn: "Send a parcel",
    ctaBn: "পার্সেল পাঠান",
  },
  {
    href: "/custom/",
    service: "custom",
    img: "/img/banners/offer.jpg",
    emoji: "✍️",
    color: "#6D28D9",
    soft: "#E7DDFB",
    btn: "btn-purple",
    en: "Custom Order",
    bn: "কাস্টম অর্ডার",
    descEn: "Need something from a shop, factory or home? Describe it in the Android app — a rider buys it and delivers it.",
    descBn: "দোকান, ফ্যাক্টরি বা বাসা থেকে কিছু লাগবে? Android অ্যাপে লিখে দিন — রাইডার কিনে আপনার কাছে পৌঁছে দেবে।",
    ctaEn: "Custom Order",
    ctaBn: "কাস্টম অর্ডার",
  },
];

const steps = [
  { n: 1, en: "Choose a service", bn: "সেবা বেছে নিন", dEn: "Food, grocery, ride, custom order, parcel or pharmacy.", dBn: "খাবার, গ্রোসারি, রাইড, কাস্টম অর্ডার, পার্সেল বা ফার্মেসি।" },
  { n: 2, en: "Order in a few taps", bn: "কয়েক ট্যাপে অর্ডার", dEn: "Add to cart, pick an address, apply a coupon and confirm.", dBn: "কার্টে যোগ করুন, ঠিকানা বাছুন, কুপন দিন — কনফার্ম!" },
  { n: 3, en: "Track every step", bn: "প্রতিটি ধাপ দেখুন", dEn: "Store confirmation, rider pickup and delivery status in real time.", dBn: "দোকানের কনফার্ম, রাইডার পিকআপ আর ডেলিভারি — সব আপডেট।" },
  { n: 4, en: "Pay on delivery", bn: "হাতে পেয়ে পেমেন্ট", dEn: "Cash on delivery only right now; online payment is coming soon.", dBn: "এখন শুধু ক্যাশ অন ডেলিভারি; অনলাইন পেমেন্ট শীঘ্রই আসছে।" },
];

export default function HomePage() {
  const { state, hydrated } = useApp();
  const router = useRouter();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [q, setQ] = useState("");

  const enabled = (key: string) =>
    (state.settings.enabledServices as Record<string, boolean | undefined>)[key] !== false;
  const visibleModules = modules.filter((m) => enabled(m.key));
  const featured = state.stores.filter((s) => enabled(s.service) && s.id !== "pharma-life").slice(0, 6);
  const activeOrders = hydrated ? state.orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length : 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(q.trim() ? `/search/?q=${encodeURIComponent(q.trim())}` : "/search/");
  };

  return (
    <div>
      {/* ---------- HERO BAND (burnt orange) ---------- */}
      <section className="rm-hero">
        <div className="container">
          <div className="rm-hero-top rise">
            <span className="rm-loc">
              <MapPin size={15} aria-hidden />
              {t("Dhanmondi, Mohammadpur, Gulshan & nearby", "ধানমন্ডি, মোহাম্মদপুর, গুলশান ও আশপাশে")}
            </span>
            <span className="rm-loc">
              <Timer size={15} aria-hidden />
              {t("Delivery in 25–40 min", "ডেলিভারি ২৫–৪০ মিনিটে")}
            </span>
          </div>
          <h1 className="rm-hero-title rise">
            {locale === "bn" ? (
              <>
                সব কিছু <em>এক অ্যাপেই</em>।
                <br />
                মীরা ফুডি সাথে সবসময়।
              </>
            ) : (
              <>
                Everything you need, <em>one app</em>.
                <br />
                Meera Foodi has you covered.
              </>
            )}
          </h1>
          <p className="rm-hero-sub rise">
            {t(
              "Hot food, fresh bazar, custom orders, parcels and rides — order in Bangla, pay cash on delivery. Online payment is coming soon.",
              "গরম খাবার, তাজা বাজার, কাস্টম অর্ডার, পার্সেল আর রাইড — বাংলায় অর্ডার করুন, হাতে পেয়ে ক্যাশ দিন। অনলাইন পেমেন্ট শীঘ্রই আসছে।",
            )}
          </p>
          <form className="rm-search rise" onSubmit={submit} role="search">
            <Search size={20} className="muted" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Search kacchi, biryani, rice, earbuds…", "কাচ্চি, বিরিয়ানি, চাল, ইয়ারবাডস খুঁজুন…")}
              aria-label={t("Search shops and products", "দোকান ও পণ্য খুঁজুন")}
            />
            <button type="submit" className="btn btn-primary">
              <Search size={17} aria-hidden />
              <span>{t("Search", "খুঁজুন")}</span>
            </button>
          </form>
        </div>
      </section>

      <div className="container stack-lg" style={{ paddingBottom: 10 }}>
        {/* ---------- MODULE BENTO ---------- */}
        <section aria-label={t("Services", "সেবাসমূহ")}>
          <div className="rm-modules">
            {visibleModules.map((m) => {
              const Icon = m.Icon;
              return (
                <Link key={m.key} href={m.href} className={`rm-mod ${m.cls} rise`} aria-label={t(m.en, m.bn)}>
                  <span className="rm-mod-top">
                    <span className="rm-mod-ic" aria-hidden>
                      <Icon />
                    </span>
                    <b>{t(m.en, m.bn)}</b>
                  </span>
                  <span>
                    <span className="rm-mod-sub">{t(m.subEn, m.subBn)}</span>
                    <span className="rm-mod-go">
                      {t(m.ctaEn, m.ctaBn)} <ArrowRight size={13} aria-hidden />
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* ---------- ACTIVE ORDER NOTICE ---------- */}
        {activeOrders > 0 ? (
          <Link href="/orders/" className="card card-pad-sm row-between" style={{ borderColor: "var(--red)", background: "color-mix(in srgb, var(--red) 6%, var(--surface))" }}>
            <div className="row">
              <span style={{ fontSize: 26 }} aria-hidden>🛵</span>
              <div>
                <b>{t(`You have ${activeOrders} active order${activeOrders > 1 ? "s" : ""}`, `আপনার ${activeOrders}টি অর্ডার চলমান`)}</b>
                <div className="small muted">{t("Tap to see live status and track your rider", "লাইভ স্ট্যাটাস দেখতে ট্যাপ করুন")}</div>
              </div>
            </div>
            <ArrowRight size={18} aria-hidden />
          </Link>
        ) : null}

        {/* ---------- CATEGORIES ---------- */}
        <section aria-label={t("Browse by category", "ক্যাটাগরি অনুযায়ী দেখুন")}>
          <div className="rm-cats">
            {categories.map((c) => (
              <Link key={c.en} href={c.href} className="rm-cat">
                <i aria-hidden>{c.emoji}</i>
                {t(c.en, c.bn)}
              </Link>
            ))}
          </div>
        </section>

        {/* ---------- OFFERS ---------- */}
        <section>
          <SectionHead
            eyebrow={t("This week", "এই সপ্তাহে")}
            title={t("Offers worth grabbing", "মিস করবেন না এমন অফার")}
            subtitle={t("Apply the coupon at checkout — discounts come straight off your total.", "চেকআউটে কুপন বসান — ছাড় সরাসরি বিল থেকে কমবে।")}
            action={<Link href="/offers/" className="link small row">{t("All offers", "সব অফার")} <ArrowRight size={15} /></Link>}
          />
          <div className="photo-rail">
            {PHOTO_BANNERS.map((b) => (
              <Link key={b.img} href={b.to} className="photo-banner">
                <img src={b.img} alt="" loading="lazy" />
                <span className="photo-banner-shade" aria-hidden />
                <span className="photo-banner-body">
                  <span className="photo-banner-kicker">{t(b.kicker[0], b.kicker[1])}</span>
                  <b>{t(b.title[0], b.title[1])}</b>
                  <span className="photo-banner-sub">{t(b.sub[0], b.sub[1])}</span>
                  <span className="photo-banner-cta">{t(b.cta[0], b.cta[1])} <ChevronRight size={14} /></span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* ---------- POPULAR STORES ---------- */}
        <section>
          <SectionHead
            eyebrow={t("Near you", "আপনার কাছে")}
            title={t("Popular right now", "এখন জনপ্রিয়")}
            subtitle={t("Live partner kitchens and shops on Meera Foodi.", "মীরা ফুডির লাইভ পার্টনার কিচেন ও দোকান।")}
            action={<Link href="/stores/" className="link small row">{t("See all", "সব দেখুন")} <ArrowRight size={15} /></Link>}
          />
          {featured.length ? (
            <div className="store-grid">
              {featured.map((store) => (
                <StoreCard key={store.id} store={store} />
              ))}
            </div>
          ) : (
            <div className="card">
              <EmptyState
                emoji="🏪"
                title={t("No shops are live yet", "এখনো কোনো দোকান চালু হয়নি")}
                text={t("Approved partner kitchens and shops will appear here as soon as they go live.", "অনুমোদিত পার্টনার কিচেন ও দোকান চালু হলেই এখানে দেখা যাবে।")}
                action={<Link href="/stores/" className="btn btn-primary">{t("Browse shops", "দোকান দেখুন")}</Link>}
              />
            </div>
          )}
        </section>

        {/* ---------- VERTICALS ---------- */}
        <section>
          <SectionHead
            eyebrow={t("More than food", "খাবারের বাইরেও")}
            title={t("One app, many errands", "এক অ্যাপে অনেক কাজ")}
            subtitle={t("Book a ride, send a parcel or tell us exactly what you need.", "রাইড নিন, পার্সেল পাঠান — 아니면 কী লাগবে লিখে জানান।")}
          />
          <div className="vertical-grid">
            {verticals.filter((v) => enabled(v.service)).map((v) => (
              <Link key={v.href} href={v.href} className="vertical-card vertical-card-photo">
                <span className="vertical-media">
                  <img src={v.img} alt="" loading="lazy" />
                  <span className="vertical-shade" aria-hidden />
                  <span className="vertical-icon" style={{ background: v.soft }} aria-hidden>{v.emoji}</span>
                </span>
                <span className="vertical-copy">
                  <h3>{t(v.en, v.bn)}</h3>
                  <p>{t(v.descEn, v.descBn)}</p>
                  <span className={`btn btn-sm ${v.btn}`} style={{ alignSelf: "flex-start", pointerEvents: "none" }}>
                    {t(v.ctaEn, v.ctaBn)} <ArrowRight size={14} />
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* ---------- HOW IT WORKS ---------- */}
        <section>
          <SectionHead eyebrow={t("Simple by design", "সহজ নকশা")} title={t("How Meera Foodi works", "মীরা ফুডি যেভাবে কাজ করে")} />
          <div className="steps">
            {steps.map((s) => (
              <div key={s.n} className="step">
                <b><i>{s.n}</i>{t(s.en, s.bn)}</b>
                <p>{t(s.dEn, s.dBn)}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- TRUST + PARTNER ---------- */}
        <section className="grid grid-3">
          <div className="card row" style={{ alignItems: "flex-start" }}>
            <span className="list-icon" aria-hidden><ShieldCheck size={20} /></span>
            <div><b>{t("Verified shops", "যাচাইকৃত দোকান")}</b><p className="small muted">{t("Every merchant is reviewed before going live.", "প্রতিটি মার্চেন্ট লাইভ হওয়ার আগে যাচাই করা হয়।")}</p></div>
          </div>
          <div className="card row" style={{ alignItems: "flex-start" }}>
            <span className="list-icon" aria-hidden><Timer size={20} /></span>
            <div><b>{t("Clear delivery time", "স্পষ্ট ডেলিভারি সময়")}</b><p className="small muted">{t("See the ETA and fees before you confirm.", "কনফার্মের আগেই সময় ও ফি দেখে নিন।")}</p></div>
          </div>
          <div className="card row" style={{ alignItems: "flex-start" }}>
            <span className="list-icon" aria-hidden><Wallet size={20} /></span>
            <div><b>{t("Pay on delivery", "হাতে পেয়ে পেমেন্ট")}</b><p className="small muted">{t("Cash on delivery with coupons on top; online payment is coming soon.", "ক্যাশ অন ডেলিভারি, সাথে কুপন ছাড়; অনলাইন পেমেন্ট শীঘ্রই আসছে।")}</p></div>
          </div>
        </section>

        <section className="partner-band">
          <div className="row">
            <span className="list-icon" style={{ width: 52, height: 52, background: "var(--red-soft)", color: "var(--red)" }} aria-hidden><Sparkles size={24} /></span>
            <div>
              <b>{t("Have a shop or want to ride with us?", "দোকান আছে বা রাইডার হতে চান?")}</b>
              <span>{t("Apply online, get verified, and manage everything from your own portal.", "অনলাইনে আবেদন করুন, যাচাই শেষে নিজের পোর্টাল থেকেই সব চালান।")}</span>
            </div>
          </div>
          <div className="row-wrap">
            <Link href="/merchant/" className="btn btn-green">{t("Become a merchant", "মার্চেন্ট হোন")}</Link>
            <Link href="/rider/" className="btn btn-blue">{t("Become a rider", "রাইডার হোন")}</Link>
          </div>
        </section>

        <section className="card card-pad-lg" style={{ display: "flex", gap: 18, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <div className="eyebrow">{t("Meera Foodi app", "মীরা ফুডি অ্যাপ")}</div>
            <h2 style={{ fontSize: 22 }}>{t("Get the new v2.12.2 app for Android", "নতুন v2.12.2 অ্যাপ নিন Android-এর জন্য")}</h2>
            <p className="small muted" style={{ marginTop: 6, maxWidth: 560 }}>
              {t(
                "Food, grocery, ride, custom order, parcel and pharmacy — the redesigned customer app is a free APK download.",
                "খাবার, গ্রোসারি, রাইড, কাস্টম অর্ডার, পার্সেল ও ফার্মেসি — নতুন ডিজাইনের কাস্টমার অ্যাপ বিনামূল্যে APK হিসেবে ডাউনলোড করুন।",
              )}
            </p>
          </div>
          <Link href="/download/" className="btn btn-primary btn-lg">
            {t("Download the app", "অ্যাপ ডাউনলোড করুন")} <ArrowRight size={18} />
          </Link>
        </section>
      </div>
    </div>
  );
}
