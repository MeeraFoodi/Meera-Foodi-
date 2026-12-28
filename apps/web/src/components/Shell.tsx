"use client";

import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  Home,
  Info,
  Moon,
  ReceiptText,
  Search,
  ShoppingBag,
  Sun,
  UserRound,
  XCircle,
} from "lucide-react";
import { usePathnameSafe } from "@/lib/hooks";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/format";

const desktopNav = [
  { href: "/", en: "Home", bn: "হোম" },
  { href: "/stores/", en: "Food & more", bn: "খাবার ও আরও" },
  { href: "/catalogue/", en: "Catalogue", bn: "ক্যাটালগ" },
  { href: "/offers/", en: "Offers", bn: "অফার" },
  { href: "/orders/", en: "My orders", bn: "আমার অর্ডার" },
  { href: "/help/", en: "Help", bn: "সহায়তা" },
];

export function Header() {
  const { state, hydrated, authed, setLocale, setTheme } = useApp();
  const path = usePathnameSafe();
  const locale = state.locale;
  const t = (en: string, bn: string) => (locale === "bn" ? bn : en);
  const cartCount = state.cart.reduce((n, line) => n + line.qty, 0);
  const unread = state.notifications.filter((n) => !n.read).length;

  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href.replace(/\/$/, "")));

  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <Link href="/" className="logo" aria-label="Meera Foodi home">
            {/* Brand icon is used unmodified from assets/brand */}
            <img src="/brand/icon-original.png" alt="" width={36} height={36} style={{ borderRadius: 10 }} />
            <span className="brand-chip" aria-hidden="true">
              Meera <span style={{ color: "var(--red)" }}>Foodi</span>
            </span>
          </Link>
          <nav className="nav-desktop" aria-label="Primary">
            {desktopNav.map((item) => (
              <Link key={item.href} href={item.href} className={cn("nav-link", isActive(item.href) && "active")}>
                {t(item.en, item.bn)}
              </Link>
            ))}
          </nav>
          <div className="header-actions">
            <button
              type="button"
              className="locale-btn"
              onClick={() => setLocale(locale === "bn" ? "en" : "bn")}
              aria-label={t("Switch language to Bangla", "Switch language to English")}
            >
              {locale === "bn" ? "EN" : "বাংলা"}
            </button>
            <button
              type="button"
              className="icon-btn desktop-only"
              onClick={() => setTheme(state.theme === "light" ? "dark" : "light")}
              aria-label={t("Toggle dark mode", "ডার্ক মোড বদলান")}
            >
              {state.theme === "light" ? <Moon size={19} /> : <Sun size={19} />}
            </button>
            <Link href="/search/" className="icon-btn desktop-only" aria-label={t("Search", "খুঁজুন")}>
              <Search size={19} />
            </Link>
            <Link href="/notifications/" className="icon-btn" aria-label={t("Notifications", "নোটিফিকেশন")}>
              <Bell size={19} />
              {hydrated && unread > 0 ? <span className="icon-badge">{unread > 9 ? "9+" : unread}</span> : null}
            </Link>
            <Link href="/cart/" className="icon-btn" aria-label={t("Cart", "কার্ট")}>
              <ShoppingBag size={19} />
              {hydrated && cartCount > 0 ? <span className="icon-badge">{cartCount > 99 ? "99+" : cartCount}</span> : null}
            </Link>
            <Link href={authed ? "/account/" : "/login/"} className="icon-btn desktop-only" aria-label={authed ? t("Account", "অ্যাকাউন্ট") : t("Log in", "লগইন")}>
              <UserRound size={19} />
            </Link>
          </div>
        </div>
      </header>
    </>
  );
}

export function BottomNav() {
  const { state, hydrated } = useApp();
  const path = usePathnameSafe();
  const locale = state.locale;
  const t = (en: string, bn: string) => (locale === "bn" ? bn : en);
  const cartCount = state.cart.reduce((n, line) => n + line.qty, 0);
  const items = [
    { href: "/", icon: Home, en: "Home", bn: "হোম" },
    { href: "/search/", icon: Search, en: "Search", bn: "খুঁজুন" },
    { href: "/cart/", icon: ShoppingBag, en: "Cart", bn: "কার্ট", badge: hydrated && cartCount ? cartCount : 0 },
    { href: "/orders/", icon: ReceiptText, en: "Orders", bn: "অর্ডার" },
    { href: "/account/", icon: UserRound, en: "Account", bn: "অ্যাকাউন্ট" },
  ];
  const active = (href: string) => {
    if (href === "/") return path === "/";
    if (href === "/orders/") return path.startsWith("/orders");
    if (href === "/account/") return ["/account", "/wallet", "/login", "/notifications", "/offers"].some((p) => path.startsWith(p));
    return path.startsWith(href.replace(/\/$/, ""));
  };
  return (
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Link key={item.href} href={item.href} className={cn("bnav-item", active(item.href) && "active")}>
            <Icon aria-hidden />
            {"badge" in item && item.badge ? <span className="bnav-badge">{item.badge > 99 ? "99+" : item.badge}</span> : null}
            {t(item.en, item.bn)}
          </Link>
        );
      })}
    </nav>
  );
}

export function Footer() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => (locale === "bn" ? bn : en);
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link href="/" className="logo">
              <img src="/brand/icon-original.png" alt="" width={32} height={32} style={{ borderRadius: 9 }} />
              <span className="brand-chip">Meera <span style={{ color: "var(--red)" }}>Foodi</span></span>
            </Link>
            <p>
              {t(
                "Food, grocery, shopping, parcel, rides and custom requests — one super app for Bangladesh.",
                "খাবার, গ্রোসারি, কেনাকাটা, পার্সেল, রাইড আর কাস্টম অর্ডার — বাংলাদেশের জন্য এক সুপার অ্যাপ।",
              )}
            </p>
          </div>
          <div>
            <h4>{t("Services", "সেবা")}</h4>
            <Link href="/stores/?service=food">{t("Food delivery", "ফুড ডেলিভারি")}</Link>
            <Link href="/stores/?service=grocery">{t("Grocery", "গ্রোসারি")}</Link>
            <Link href="/stores/?service=shop">{t("Shopping", "কেনাকাটা")}</Link>
            <Link href="/ride/">{t("Ride", "রাইড")}</Link>
            <Link href="/parcel/">{t("Parcel", "পার্সেল")}</Link>
            <Link href="/catalogue/">{t("Shop catalogue", "শপ ক্যাটালগ")}</Link>
            <Link href="/custom/">{t("Custom order", "কাস্টম অর্ডার")}</Link>
          </div>
          <div>
            <h4>{t("Account", "অ্যাকাউন্ট")}</h4>
            <Link href="/orders/">{t("My orders", "আমার অর্ডার")}</Link>
            <Link href="/wallet/">{t("Wallet", "ওয়ালেট")}</Link>
            <Link href="/offers/">{t("Offers & coupons", "অফার ও কুপন")}</Link>
            <Link href="/notifications/">{t("Notifications", "নোটিফিকেশন")}</Link>
            <Link href="/help/">{t("Help & support", "সহায়তা")}</Link>
          </div>
          <div>
            <h4>{t("Partners", "পার্টনার")}</h4>
            <Link href="/merchant/">{t("Merchant portal", "মার্চেন্ট পোর্টাল")}</Link>
            <Link href="/rider/">{t("Rider portal", "রাইডার পোর্টাল")}</Link>
            <a href="mailto:support@meerafoodi.xyz">support@meerafoodi.xyz</a>
            <a href="tel:+8801700000000">+880 1700-000000</a>
          </div>
        </div>
        <div className="footer-legal">
          <Link href="/about/">{t("About", "পরিচিতি")}</Link>
          <Link href="/contact/">{t("Contact", "যোগাযোগ")}</Link>
          <Link href="/privacy/">{t("Privacy policy", "প্রাইভেসি পলিসি")}</Link>
          <Link href="/terms/">{t("Terms of service", "ব্যবহারের শর্তাবলী")}</Link>
          <Link href="/refund/">{t("Refund & cancellation", "রিফান্ড ও বাতিল")}</Link>
          <Link href="/account-delete/">{t("Delete account", "অ্যাকাউন্ট মুছে ফেলা")}</Link>
          <Link href="/download/">{t("Download app", "অ্যাপ ডাউনলোড")}</Link>
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} Meera Foodi · {t("Made for Bangladesh", "বাংলাদেশের জন্য তৈরি")} · meerafoodi.xyz
          </span>
          <div className="pay-badges">
            <span className="badge badge-green">💵 {t("Cash on delivery", "ক্যাশ অন ডেলিভারি")}</span>
            <span className="badge badge-gray">👛 {t("Meera Wallet", "মীরা ওয়ালেট")}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function ToastHost() {
  const { toast, dismissToast } = useApp();
  if (!toast) return null;
  return (
    <div className="toast-wrap" aria-live="polite">
      <div className={cn("toast", toast.tone)} role="status">
        {toast.tone === "success" ? <CheckCircle2 size={18} /> : toast.tone === "error" ? <XCircle size={18} /> : <Info size={18} />}
        <span>{toast.message}</span>
      </div>
    </div>
  );
}
