"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, ChevronRight, Search, ShieldCheck, Sparkles, Star, Timer, Wallet } from "lucide-react";
import { useApp } from "@/lib/store";
import { serviceCatalog } from "@/lib/seed";
import { pick } from "@/lib/hooks";
import { StoreCard } from "@/components/cards";
import { SectionHead } from "@/components/ui";
import { PHOTO_BANNERS, serviceImage } from "@/lib/media";

const verticals = [
  {
    href: "/ride/",
    service: "ride",
    img: "/img/banners/ride.jpg",
    emoji: "🏍️",
    color: "#F4A300",
    soft: "#FFF3D6",
    en: "Ride",
    bn: "রাইড",
    descEn: "Bike, CNG or car — see the fare before you book and pay cash or from wallet.",
    descBn: "বাইক, সিএনজি বা কার — বুক করার আগেই ভাড়া দেখুন, ক্যাশ বা ওয়ালেটে দিন।",
    ctaEn: "Book a ride",
    ctaBn: "রাইড বুক করুন",
  },
  {
    href: "/parcel/",
    service: "parcel",
    img: "/img/banners/parcel.jpg",
    emoji: "📦",
    color: "#0E7490",
    soft: "#E0F5FA",
    en: "Parcel",
    bn: "পার্সেল",
    descEn: "Send documents, food or gifts across Dhaka with live status updates.",
    descBn: "ঢাকার ভেতর ডকুমেন্ট, খাবার বা গিফট পাঠান — প্রতিটি ধাপের আপডেট পাবেন।",
    ctaEn: "Send a parcel",
    ctaBn: "পার্সেল পাঠান",
  },
  {
    href: "/custom/",
    service: "custom",
    img: "/img/banners/offer.jpg",
    emoji: "✍️",
    color: "#B45309",
    soft: "#FEF1DC",
    en: "Custom request",
    bn: "কাস্টম অর্ডার",
    descEn: "Need something special? Describe it, set a budget and get a quote.",
    descBn: "বিশেষ কিছু দরকার? লিখে জানান, বাজেট দিন — আমরা কোটেশন পাঠাব।",
    ctaEn: "Make a request",
    ctaBn: "রিকোয়েস্ট করুন",
  },
];

const steps = [
  { n: 1, en: "Choose a service", bn: "সেবা বেছে নিন", dEn: "Food, grocery, shopping, ride, parcel or a custom request.", dBn: "খাবার, গ্রোসারি, কেনাকাটা, রাইড, পার্সেল বা কাস্টম অর্ডার।" },
  { n: 2, en: "Order in a few taps", bn: "কয়েক ট্যাপে অর্ডার", dEn: "Add to cart, pick an address, apply a coupon and confirm.", dBn: "কার্টে যোগ করুন, ঠিকানা বাছুন, কুপন দিন — কনফার্ম!" },
  { n: 3, en: "Track every step", bn: "প্রতিটি ধাপ দেখুন", dEn: "Store confirmation, rider pickup and delivery status in real time.", dBn: "দোকানের কনফার্ম, রাইডার পিকআপ আর ডেলিভারি — সব আপডেট।" },
  { n: 4, en: "Pay your way", bn: "সুবিধামতো পেমেন্ট", dEn: "Cash on delivery or Meera Wallet today; mobile banking is coming.", dBn: "এখন ক্যাশ অন ডেলিভারি বা মীরা ওয়ালেট; মোবাইল ব্যাংকিং শিগগিরই।" },
];

export default function HomePage() {
  const { state, hydrated } = useApp();
  const router = useRouter();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [q, setQ] = useState("");

  const enabled = (key: string) => state.settings.enabledServices[key as keyof typeof state.settings.enabledServices] !== false;
  const services = serviceCatalog.filter((s) => enabled(s.key));
  const featured = state.stores.filter((s) => enabled(s.service) && s.id !== "pharma-life").slice(0, 6);
  const activeOrders = hydrated ? state.orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length : 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(q.trim() ? `/search/?q=${encodeURIComponent(q.trim())}` : "/search/");
  };

  return (
    <div>
      {/* ---------- HERO ---------- */}
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy rise">
            <span className="hero-pill">
              <i aria-hidden />
              {t("Now serving Dhanmondi, Mohammadpur, Gulshan & nearby", "এখন ধানমন্ডি, মোহাম্মদপুর, গুলশান ও আশপাশে সেবা করছি")}
            </span>
            <h1>
              {locale === "bn" ? (
                <>
                  সব কিছু <em>এক অ্যাপেই</em>।
                  <br />
                  <span className="hl">মীরা ফুডি</span> সাথে সবসময়।
                </>
              ) : (
                <>
                  Everything you need, <em>one app</em>.
                  <br />
                  <span className="hl">Meera Foodi</span> has you covered.
                </>
              )}
            </h1>
            <p className="hero-sub">
              {t(
                "Hot food, fresh bazar, gadgets, parcels and rides — order in Bangla, pay cash on delivery or from your wallet.",
                "গরম খাবার, তাজা বাজার, গ্যাজেট, পার্সেল আর রাইড — বাংলায় অর্ডার করুন, ক্যাশ অন ডেলিভারি বা ওয়ালেটে পেমেন্ট করুন।",
              )}
            </p>
            <form className="hero-search" onSubmit={submit} role="search">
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
            <div className="hero-stats">
              <div className="hero-stat">
                <b>{featured.length}+</b>
                <span>{t("Shops & kitchens", "দোকান ও কিচেন")}</span>
              </div>
              <div className="hero-stat">
                <b>{t("25–40 min", "২৫–৪০ মিনিট")}</b>
                <span>{t("Typical delivery", "সাধারণ ডেলিভারি সময়")}</span>
              </div>
              <div className="hero-stat">
                <b>{t("COD + Wallet", "ক্যাশ + ওয়ালেট")}</b>
                <span>{t("Ways to pay", "পেমেন্টের উপায়")}</span>
              </div>
            </div>
          </div>

          <div className="hero-visual rise" aria-hidden="true">
            <div className="hero-card hero-card-photo">
              <img className="hero-photo" src="/img/banners/food.jpg" alt="" />
              <div className="hero-photo-shade" />
              <div className="hero-card-top">
                <img src="/brand/logo-full.png" alt="Meera Foodi" />
                <div className="hero-eta">
                  {t("Arriving in", "পৌঁছাবে")}
                  <b>{t("28 min", "২৮ মিনিটে")}</b>
                </div>
              </div>
              <div className="hero-ticket hero-ticket-photo">
                <div className="hero-ticket-row">
                  <img className="hero-thumb" src="/img/products/kacchi.jpg" alt="" />
                  <div>
                    <b>{t("Kacchi Biryani + Borhani", "কাচ্চি বিরিয়ানি + বোরহানি")}</b>
                    <span>{t("Meera Kitchen · Dhanmondi", "মীরা কিচেন · ধানমন্ডি")}</span>
                  </div>
                  <span className="hero-ticket-done">৳440</span>
                </div>
                <div className="hero-ticket-row">
                  <span className="em">🏍️</span>
                  <div>
                    <b>{t("Rider picked up your order", "রাইডার আপনার অর্ডার নিয়েছেন")}</b>
                    <span>{t("Rafiq · 2.4 km away", "রফিক · ২.৪ কিমি দূরে")}</span>
                  </div>
                  <span className="hero-ticket-done">● {t("On the way", "পথে")}</span>
                </div>
              </div>
            </div>
            <div className="hero-float">
              <span className="dot">👛</span>
              <div>
                {t("Wallet balance", "ওয়ালেট ব্যালেন্স")}
                <div style={{ fontSize: 15, fontFamily: "var(--font-display)" }}>৳{state.walletBalance.toLocaleString("en-US")}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container stack-lg" style={{ paddingTop: 10 }}>
        {/* ---------- SERVICES ---------- */}
        <section aria-label={t("Services", "সেবাসমূহ")}>
          <div className="service-grid">
            {services.map((s) => (
              <Link
                key={s.key}
                href={s.key === "ride" ? "/ride/" : s.key === "parcel" ? "/parcel/" : s.key === "custom" ? "/custom/" : `/stores/?service=${s.key}`}
                className="service-tile service-tile-photo"
              >
                <img className="cover-img" src={serviceImage(s.key)} alt="" loading="lazy" />
                <span className="tile-shade" aria-hidden />
                <span className="icon-box tile-chip" style={{ background: "rgba(255,255,255,0.92)" }} aria-hidden>{s.emoji}</span>
                <b>{t(s.en, s.bn)}</b>
                <span className="tile-desc">{t(s.descEn, s.descBn)}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* ---------- ACTIVE ORDER NOTICE ---------- */}
        {activeOrders > 0 ? (
          <Link href="/orders/" className="card card-pad-sm row-between" style={{ borderColor: "var(--red)", background: "color-mix(in srgb, var(--red) 5%, var(--surface))" }}>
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
            subtitle={t("Top-rated kitchens and shops around Dhaka.", "ঢাকার সেরা রেটিং পাওয়া কিচেন ও দোকান।")}
            action={<Link href="/stores/" className="link small row">{t("See all", "সব দেখুন")} <ArrowRight size={15} /></Link>}
          />
          <div className="store-grid">
            {featured.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </div>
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
                  <span className="vertical-cta">{t(v.ctaEn, v.ctaBn)} <ArrowRight size={15} /></span>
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
            <div><b>{t("Pay how you like", "পছন্দমতো পেমেন্ট")}</b><p className="small muted">{t("Cash on delivery or Meera Wallet, with coupons on top.", "ক্যাশ অন ডেলিভারি বা মীরা ওয়ালেট, সাথে কুপন ছাড়।")}</p></div>
          </div>
        </section>

        <section className="partner-band">
          <div className="row">
            <span className="list-icon" style={{ width: 52, height: 52, fontSize: 24, background: "#FFF1D6" }} aria-hidden><Sparkles size={24} /></span>
            <div>
              <b>{t("Have a shop or want to ride with us?", "দোকান আছে বা রাইডার হতে চান?")}</b>
              <span>{t("Apply online, get verified, and manage everything from your own portal.", "অনলাইনে আবেদন করুন, যাচাই শেষে নিজের পোর্টাল থেকেই সব চালান।")}</span>
            </div>
          </div>
          <div className="row-wrap">
            <Link href="/merchant/" className="btn btn-green">{t("Become a merchant", "মার্চেন্ট হোন")}</Link>
            <Link href="/rider/" className="btn">{t("Become a rider", "রাইডার হোন")}</Link>
          </div>
        </section>

        <section className="card card-dark" style={{ display: "flex", gap: 18, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={16} fill="#F4A300" stroke="#F4A300" aria-hidden />)}
            </div>
            <h2 style={{ fontSize: 22 }}>{t("Loved by hungry Dhaka", "ঢাকার ক্ষুধার্ত মানুষের পছন্দ")}</h2>
            <p className="small" style={{ marginTop: 6, maxWidth: 560 }}>
              {t(
                "“Biryani arrived warm in 26 minutes and the rider kept me updated the whole way. Wallet checkout was one tap.”",
                "“২৬ মিনিটেই গরম বিরিয়ানি পেলাম, রাইডার পুরো পথ আপডেট দিয়েছেন। ওয়ালেটে এক ট্যাপেই পেমেন্ট।”",
              )}
            </p>
            <p className="tiny" style={{ marginTop: 8, color: "rgba(255,255,255,0.6)" }}>— {t("Customer review", "ক্রেতার রিভিউ")}</p>
          </div>
          <Link href="/stores/?service=food" className="btn btn-amber btn-lg">
            {t("Order food now", "এখনই খাবার অর্ডার করুন")} <ArrowRight size={18} />
          </Link>
        </section>
      </div>
    </div>
  );
}
