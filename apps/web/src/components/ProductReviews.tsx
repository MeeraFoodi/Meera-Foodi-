"use client";

import { useState } from "react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate } from "@/lib/format";
import { fetchProductReviews, liveErrorText } from "@/lib/live";
import type { LiveReviewsResult } from "@/lib/live";

function starText(stars: number) {
  const k = Math.max(0, Math.min(5, Math.round(stars || 0)));
  return "★".repeat(k) + "☆".repeat(5 - k);
}

/** Approved customer reviews for one product, loaded on demand from the Worker. */
export function ProductReviews({ productId, locale, count }: { productId: string; locale: "bn" | "en"; count?: number }) {
  const { state } = useApp();
  const loc = state.locale || locale;
  const t = (en: string, bn: string) => pick(loc, en, bn);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<LiveReviewsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    setErr("");
    const res = await fetchProductReviews(productId);
    setLoading(false);
    if (res.ok && res.data) setData(res.data);
    else setErr(liveErrorText(res.error, loc));
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !data && !loading) void load();
  };

  const total = data?.total ?? count ?? 0;

  return (
    <div className="product-reviews">
      <button type="button" className="text-btn small" aria-expanded={open} onClick={toggle}>
        {open ? t("Hide reviews", "রিভিউ লুকান") : t("See reviews", "রিভিউ দেখুন")}
        {total > 0 ? ` (${total})` : ""}
      </button>
      {open ? (
        <div className="product-reviews-body mt-1">
          {loading && !data ? (
            <p className="tiny muted">{t("Loading reviews…", "রিভিউ লোড হচ্ছে…")}</p>
          ) : err && !data ? (
            <div className="tiny" style={{ color: "var(--red)" }}>
              {err}{" "}
              <button type="button" className="text-btn small" onClick={() => { void load(); }}>{t("Retry", "আবার চেষ্টা করুন")}</button>
            </div>
          ) : data ? (
            <>
              {data.rating.count > 0 ? (
                <div className="tiny muted" style={{ fontWeight: 600 }}>
                  <span className="rating"><span aria-hidden>★</span> {data.rating.average.toFixed(1)}</span>{" "}
                  · {data.rating.count} {t("reviews", "রিভিউ")}
                </div>
              ) : null}
              {data.reviews.length === 0 ? (
                <p className="tiny muted" style={{ lineHeight: 1.55 }}>
                  {t(
                    "No reviews yet. Customers can review items after delivery; reviews appear here once approved.",
                    "এখনো কোনো রিভিউ নেই। ডেলিভারির পর গ্রাহকরা পণ্যের রিভিউ দিতে পারেন; অনুমোদনের পর এখানে দেখা যাবে।",
                  )}
                </p>
              ) : (
                <ul className="review-list">
                  {data.reviews.slice(0, 8).map((r) => (
                    <li key={r.id} className="review-row">
                      <div className="tiny">
                        <b>{r.customerName}</b>{" "}
                        <span className="rating" aria-label={t(`${r.stars} stars`, `${r.stars} তারা`)}>{starText(r.stars)}</span>
                        {r.variantEn || r.variantBn ? <span className="muted"> · {loc === "bn" ? (r.variantBn || r.variantEn) : (r.variantEn || r.variantBn)}</span> : null}
                      </div>
                      <div className="small" style={{ lineHeight: 1.55 }}>{r.text}</div>
                      {r.createdAt ? <div className="tiny muted">{formatDate(new Date(r.createdAt).toISOString(), loc)}</div> : null}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
