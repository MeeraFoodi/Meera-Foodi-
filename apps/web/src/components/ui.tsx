"use client";

import { useEffect, type ReactNode } from "react";
import { Star, X } from "lucide-react";
import { cn } from "@/lib/format";
import { pick } from "@/lib/hooks";
import type { ApplicationStatus, Locale, OrderStatus, PaymentMethod, RideStatus } from "@/lib/types";
import { ORDER_STATUS_LABELS, RIDE_STATUS_LABELS } from "@/lib/format";

export function SectionHead({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-head">
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h2>{title}</h2>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Rating({ value, count, locale }: { value: number; count?: number; locale: Locale }) {
  return (
    <span className="rating" aria-label={`Rating ${value}`}>
      <Star size={13} strokeWidth={2.4} aria-hidden />
      {locale === "bn" ? value.toFixed(1).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : value.toFixed(1)}
      {typeof count === "number" ? (
        <span className="muted" style={{ fontWeight: 400 }}>
          {" "}
          ({count})
        </span>
      ) : null}
    </span>
  );
}

export function EmptyState({
  emoji,
  title,
  text,
  action,
}: {
  emoji: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="em" aria-hidden>{emoji}</div>
      <h3>{title}</h3>
      {text ? <p>{text}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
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

  if (!open) return null;
  return (
    <div className="modal-veil" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={cn("modal", wide && "modal-wide")} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row-between" style={{ marginBottom: 14 }}>
          <h3 style={{ fontSize: 19 }}>{title}</h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} style={{ width: 36, height: 36, borderRadius: 11 }}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function OrderStatusBadge({ status, locale }: { status: OrderStatus; locale: Locale }) {
  const label = ORDER_STATUS_LABELS[status];
  const tone =
    status === "delivered" ? "badge-green" : status === "cancelled" ? "badge-red" : status === "placed" ? "badge-amber" : status === "on_the_way" || status === "picked_up" ? "badge-blue" : "badge";
  return (
    <span className={cn("badge", tone)}>
      <span aria-hidden>{label.emoji}</span>
      {pick(locale, label.en, label.bn)}
    </span>
  );
}

export function RideStatusBadge({ status, locale }: { status: RideStatus; locale: Locale }) {
  const label = RIDE_STATUS_LABELS[status];
  const tone = status === "paid" || status === "rated" || status === "completed" ? "badge-green" : status === "cancelled" ? "badge-red" : status === "searching" ? "badge-amber" : "badge-blue";
  return (
    <span className={cn("badge", tone)}>
      <span aria-hidden>{label.emoji}</span>
      {pick(locale, label.en, label.bn)}
    </span>
  );
}

export function ApplicationBadge({ status, locale }: { status: ApplicationStatus; locale: Locale }) {
  const map: Record<ApplicationStatus, { tone: string; en: string; bn: string }> = {
    none: { tone: "badge-gray", en: "Not applied", bn: "আবেদন করেননি" },
    pending: { tone: "badge-amber", en: "Pending review", bn: "পর্যালোচনার অপেক্ষায়" },
    approved: { tone: "badge-green", en: "Approved", bn: "অনুমোদিত" },
    rejected: { tone: "badge-red", en: "Rejected", bn: "প্রত্যাখ্যাত" },
  };
  const item = map[status];
  return <span className={cn("badge", item.tone)}>{pick(locale, item.en, item.bn)}</span>;
}

export function PaymentBadge({ method, locale }: { method: PaymentMethod; locale: Locale }) {
  const map: Record<PaymentMethod, { en: string; bn: string; emoji: string }> = {
    cod: { en: "Cash on delivery", bn: "ক্যাশ অন ডেলিভারি", emoji: "💵" },
    wallet: { en: "Meera Wallet", bn: "মীরা ওয়ালেট", emoji: "👛" },
    bkash: { en: "bKash", bn: "বিকাশ", emoji: "📱" },
    nagad: { en: "Nagad", bn: "নগদ", emoji: "📲" },
    sslcommerz: { en: "Card / Bank", bn: "কার্ড / ব্যাংক", emoji: "💳" },
  };
  const item = map[method];
  return (
    <span className="badge badge-gray">
      <span aria-hidden>{item.emoji}</span>
      {pick(locale, item.en, item.bn)}
    </span>
  );
}

export function MapBox({
  locale,
  pickup,
  dropoff,
  courier,
  height,
}: {
  locale: Locale;
  pickup?: string;
  dropoff?: string;
  courier?: boolean;
  height?: number;
}) {
  return (
    <div className="map-box" style={height ? { height } : undefined} aria-label="Route preview">
      <div className="map-road" style={{ top: "28%", left: "-10%", width: "120%", transform: "rotate(-7deg)" }} />
      <div className="map-road" style={{ top: "62%", left: "-10%", width: "120%", transform: "rotate(5deg)", height: 6, opacity: 0.7 }} />
      <div className="map-road" style={{ top: "-10%", left: "30%", width: 8, height: "130%", transform: "rotate(12deg)", opacity: 0.7 }} />
      {pickup ? (
        <div className="map-pin pickup" style={{ left: "20%", top: "38%" }}>
          <i><span>📍</span></i>
          {pickup}
        </div>
      ) : null}
      {courier ? (
        <div className="map-pin courier" style={{ left: "52%", top: "56%" }}>
          <i><span>🏍️</span></i>
        </div>
      ) : null}
      {dropoff ? (
        <div className="map-pin drop" style={{ left: "78%", top: "72%" }}>
          <i><span>🏁</span></i>
          {dropoff}
        </div>
      ) : null}
      <div className="map-note">
        {pick(locale, "Schematic route preview — live GPS map needs the API server + map tiles", "রুটের স্কিমেটিক প্রিভিউ — লাইভ GPS ম্যাপের জন্য API সার্ভার ও ম্যাপ টাইলস দরকার")}
      </div>
    </div>
  );
}

export function ApplicationSteps({ status, locale }: { status: ApplicationStatus; locale: Locale }) {
  const steps = [
    { en: "Apply", bn: "আবেদন" },
    { en: "Under review", bn: "যাচাই" },
    { en: "Approved", bn: "অনুমোদন" },
  ];
  const idx = status === "none" ? -1 : status === "pending" ? 1 : status === "approved" ? 2 : 1;
  return (
    <div className="status-steps">
      {steps.map((s, i) => (
        <div key={s.en} className={cn("status-step", i <= idx && status !== "rejected" && "done", i === idx && status === "pending" && "current", status === "rejected" && i === 1 && "fail")}>
          <i>{status === "rejected" && i === 1 ? "!" : i < idx || status === "approved" ? "✓" : i + 1}</i>
          {pick(locale, s.en, s.bn)}
        </div>
      ))}
    </div>
  );
}
