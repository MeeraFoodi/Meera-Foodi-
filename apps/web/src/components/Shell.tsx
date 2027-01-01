"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Bell,
  Bike,
  CheckCircle2,
  Download,
  Info,
  Menu,
  Moon,
  ReceiptText,
  Search,
  ShoppingBag,
  Sun,
  UserRound,
  X,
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
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href.replace(/\/$/, "")));

  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <Link href="/" className="logo" aria-label="Meera Foodi home">
            {/* Brand icon is used unmodified from assets/brand */}
            <img src="/brand/icon-original.png?v=2.12.2" alt="" width={36} height={36} style={{ borderRadius: 10 }} />
            <span className="brand-chip" aria-hidden="true">
              Meera <span className="brand-accent">Foodi</span>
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
            <button
              type="button"
              className={cn("icon-btn menu-btn", menuOpen && "is-open")}
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              aria-label={menuOpen ? t("Close menu", "মেনু বন্ধ করুন") : t("Menu", "মেনু")}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>
      <SiteMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}

const menuGroups = [
  {
    en: "Services",
    bn: "সেবা",
    links: [
      { href: "/stores/?service=food", en: "Food delivery", bn: "ফুড ডেলিভারি" },
      { href: "/stores/?service=grocery", en: "Grocery", bn: "গ্রোসারি" },
      { href: "/stores/?service=shop", en: "Shopping", bn: "কেনাকাটা" },
      { href: "/ride/", en: "Ride", bn: "রাইড" },
      { href: "/parcel/", en: "Parcel", bn: "পার্সেল" },
      { href: "/catalogue/", en: "Shop catalogue", bn: "শপ ক্যাটালগ" },
      { href: "/custom/", en: "Custom order", bn: "কাস্টম অর্ডার" },
    ],
  },
  {
    en: "Account",
    bn: "অ্যাকাউন্ট",
    links: [
      { href: "/orders/", en: "My orders", bn: "আমার অর্ডার" },
      { href: "/wallet/", en: "Wallet", bn: "ওয়ালেট" },
      { href: "/offers/", en: "Offers & coupons", bn: "অফার ও কুপন" },
      { href: "/notifications/", en: "Notifications", bn: "নোটিফিকেশন" },
      { href: "/help/", en: "Help & support", bn: "সহায়তা" },
    ],
  },
  {
    en: "Company",
    bn: "কোম্পানি",
    links: [
      { href: "/about/", en: "About", bn: "পরিচিতি" },
      { href: "/contact/", en: "Contact", bn: "যোগাযোগ" },
      { href: "/privacy/", en: "Privacy policy", bn: "প্রাইভেসি পলিসি" },
      { href: "/terms/", en: "Terms of service", bn: "ব্যবহারের শর্তাবলী" },
      { href: "/refund/", en: "Refund & cancellation", bn: "রিফান্ড ও বাতিল" },
      { href: "/account-delete/", en: "Delete account", bn: "অ্যাকাউন্ট মুছে ফেলা" },
    ],
  },
];

/** Right-side site menu: replaces the old footer link columns and the mobile bottom bar. */
export function SiteMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, hydrated, authed, setTheme } = useApp();
  const path = usePathnameSafe();
  const locale = state.locale;
  const t = (en: string, bn: string) => (locale === "bn" ? bn : en);
  const cartCount = state.cart.reduce((n, line) => n + line.qty, 0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  // Close whenever navigation happens.
  useEffect(() => {
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const isActive = (href: string) => {
    const clean = href.split("?")[0].replace(/\/$/, "");
    if (!clean) return path === "/";
    return path.startsWith(clean);
  };

  const quick = [
    { href: "/search/", icon: Search, en: "Search", bn: "খুঁজুন" },
    { href: "/cart/", icon: ShoppingBag, en: "Cart", bn: "কার্ট", badge: hydrated && cartCount ? cartCount : 0 },
    { href: "/orders/", icon: ReceiptText, en: "Orders", bn: "অর্ডার" },
    { href: "/download/", icon: Download, en: "Get the app", bn: "অ্যাপ নিন" },
  ];

  return (
    <div className={cn("site-menu-root", open && "is-open")} aria-hidden={!open}>
      <button type="button" className="site-menu-backdrop" aria-label={t("Close menu", "মেনু বন্ধ করুন")} onClick={onClose} tabIndex={open ? 0 : -1} />
      <aside id="site-menu" className="site-menu" role="dialog" aria-modal="true" aria-label={t("Site menu", "সাইট মেনু")}>
        <div className="site-menu-head">
          <Link href={authed ? "/account/" : "/login/"} className="site-menu-user" onClick={onClose}>
            <span className="site-menu-avatar"><UserRound size={20} /></span>
            <span>
              <strong>{authed ? t("My account", "আমার অ্যাকাউন্ট") : t("Log in or sign up", "লগইন বা সাইন আপ")}</strong>
              <small>{authed ? t("Orders, wallet, addresses", "অর্ডার, ওয়ালেট, ঠিকানা") : t("Save addresses and track orders", "ঠিকানা সেভ করুন, অর্ডার ট্র্যাক করুন")}</small>
            </span>
          </Link>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t("Close", "বন্ধ করুন")}>
            <X size={18} />
          </button>
        </div>

        <div className="site-menu-quick">
          {quick.map((q) => {
            const Icon = q.icon;
            return (
              <Link key={q.href} href={q.href} className={cn("site-menu-quick-item", isActive(q.href) && "active")} onClick={onClose}>
                <span className="site-menu-quick-icon">
                  <Icon size={19} aria-hidden />
                  {"badge" in q && q.badge ? <span className="bnav-badge">{q.badge > 99 ? "99+" : q.badge}</span> : null}
                </span>
                {t(q.en, q.bn)}
              </Link>
            );
          })}
          <button
            type="button"
            className="site-menu-quick-item"
            onClick={() => setTheme(state.theme === "light" ? "dark" : "light")}
          >
            <span className="site-menu-quick-icon">{state.theme === "light" ? <Moon size={19} /> : <Sun size={19} />}</span>
            {state.theme === "light" ? t("Dark mode", "ডার্ক মোড") : t("Light mode", "লাইট মোড")}
          </button>
        </div>

        <div className="site-menu-groups">
          {menuGroups.map((g) => (
            <section key={g.en} className="site-menu-group">
              <h4>{t(g.en, g.bn)}</h4>
              {g.links.map((l) => (
                <Link key={l.href} href={l.href} className={cn(isActive(l.href) && "active")} onClick={onClose}>
                  {t(l.en, l.bn)}
                </Link>
              ))}
            </section>
          ))}
          <section className="site-menu-group">
            <h4>{t("Partners", "পার্টনার")}</h4>
            <Link href="/merchant/" className={cn("partner", isActive("/merchant/") && "active")} onClick={onClose}>
              <ShoppingBag size={16} aria-hidden /> {t("Merchant portal", "মার্চেন্ট পোর্টাল")}
            </Link>
            <Link href="/rider/" className={cn("partner", isActive("/rider/") && "active")} onClick={onClose}>
              <Bike size={16} aria-hidden /> {t("Rider portal", "রাইডার পোর্টাল")}
            </Link>
            <a href="mailto:support@meerafoodi.xyz">support@meerafoodi.xyz</a>
            <a href="tel:+8801700000000">+880 1700-000000</a>
          </section>
        </div>
      </aside>
    </div>
  );
}

export function Footer() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => (locale === "bn" ? bn : en);
  return (
    <footer className="footer footer-slim">
      <div className="container footer-bottom">
        <Link href="/" className="logo">
          <img src="/brand/icon-original.png?v=2.12.2" alt="" width={28} height={28} style={{ borderRadius: 8 }} />
          <span className="brand-chip">Meera <span className="brand-accent">Foodi</span></span>
        </Link>
        <span className="footer-copy">
          © {new Date().getFullYear()} Meera Foodi · {t("Made for Bangladesh", "বাংলাদেশের জন্য তৈরি")} · {t("All links are in the menu (☰) at the top right.", "সব লিংক উপরের ডানদিকের মেনুতে (☰)।")}
        </span>
        <div className="pay-badges">
          <span className="badge badge-green">💵 {t("Cash on delivery", "ক্যাশ অন ডেলিভারি")}</span>
          <span className="badge badge-gray">👛 {t("Meera Wallet", "মীরা ওয়ালেট")}</span>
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
