"use client";

import { useState } from "react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate } from "@/lib/format";
import { submitLiveOrderReview, liveErrorText } from "@/lib/live";
import type { Order, OrderReview } from "@/lib/types";

function starText(stars: number) {
  const k = Math.max(0, Math.min(5, Math.round(stars || 0)));
  return "★".repeat(k) + "☆".repeat(5 - k);
}

function findReview(order: Order, productId: string, variantIndex: number): OrderReview | undefined {
  return (order.reviews || []).find((r) => r.productId === productId && (Number(r.variantIndex) || 0) === variantIndex);
}

/**
 * Per-item product review form for a delivered order. One review per item
 * (product + variant); reviews are sent to the Worker as pending and appear
 * publicly after admin approval.
 */
export function OrderReviews({ order }: { order: Order }) {
  const { state, saveLiveOrder, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [forms, setForms] = useState<Record<string, { stars: number; text: string }>>({});
  const [busy, setBusy] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});

  if (order.status !== "delivered") return null;

  const setForm = (key: string, patch: Partial<{ stars: number; text: string }>) => {
    setForms((prev) => ({ ...prev, [key]: { stars: prev[key]?.stars ?? 0, text: prev[key]?.text ?? "", ...patch } }));
    setErrs((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const submit = async (key: string, productId: string, variantIndex: number) => {
    if (busy) return;
    const f = forms[key] || { stars: 0, text: "" };
    if (f.stars < 1) {
      setErrs((prev) => ({ ...prev, [key]: t("Choose 1–5 stars first.", "আগে ১–৫ তারা বাছুন।") }));
      return;
    }
    if (f.text.trim().length < 2) {
      setErrs((prev) => ({ ...prev, [key]: t("Write at least 2 characters about the product.", "পণ্য নিয়ে কমপক্ষে ২টি অক্ষর লিখুন।") }));
      return;
    }
    setBusy(key);
    const res = await submitLiveOrderReview(order.id, {
      productId,
      variant: variantIndex,
      stars: f.stars,
      text: f.text.trim(),
    });
    setBusy("");
    if (res.ok && res.data) {
      saveLiveOrder(res.data);
      notify(t("Review submitted — it will appear after moderation.", "রিভিউ জমা হয়েছে — অনুমোদনের পর দেখা যাবে।"));
    } else {
      const msg = res.error === "invalid_item" ? t("That item is not part of this order.", "অর্ডারের পণ্যটি মেলেনি।") : liveErrorText(res.error, locale);
      setErrs((prev) => ({ ...prev, [key]: msg }));
      notify(msg, "error");
    }
  };

  return (
    <section className="card">
      <h3 style={{ marginBottom: 6 }}>{t("Review your items", "পণ্যের রিভিউ দিন")}</h3>
      <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>
        {t(
          "Rate each delivered item from 1 to 5 stars and share a short note. One review per item; reviews appear publicly after moderation.",
          "প্রতিটি ডেলিভারি হওয়া পণ্যকে ১ থেকে ৫ তারা দিন ও সংক্ষিপ্ত মন্তব্য লিখুন। প্রতি পণ্যে একবার রিভিউ; অনুমোদনের পর সবার জন্য দেখা যাবে।",
        )}
      </p>
      <div className="stack">
        {order.items.map((item, idx) => {
          const variantIndex = Number(item.variantIndex) || 0;
          const key = `${item.productId}:${variantIndex}:${idx}`;
          const existing = findReview(order, item.productId, variantIndex);
          const f = forms[key] || { stars: 0, text: "" };
          return (
            <div key={key} className="review-item">
              <div className="row-between" style={{ alignItems: "flex-start", gap: 8 }}>
                <div>
                  <b>{item.emoji} {pick(locale, item.name, item.nameBn)}</b>
                  <div className="tiny muted">{t("Qty", "পরিমাণ")}: {item.qty}</div>
                </div>
                {existing ? (
                  <span className="badge badge-amber">{t("Submitted · awaiting approval", "জমা হয়েছে · অনুমোদনের অপেক্ষায়")}</span>
                ) : null}
              </div>
              {existing ? (
                <div className="mt-2">
                  <div className="rating" aria-label={t(`${existing.stars} stars`, `${existing.stars} তারা`)}>{starText(existing.stars)}</div>
                  <p className="small" style={{ margin: "4px 0 0", lineHeight: 1.55 }}>{existing.text}</p>
                  {existing.createdAt ? <div className="tiny muted">{formatDate(existing.createdAt, locale)}</div> : null}
                </div>
              ) : (
                <div className="mt-2">
                  <div className="rating-stars" role="group" aria-label={t("Rating out of 5 stars", "৫ তারার মধ্যে রেটিং")}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={n <= f.stars ? "on" : ""}
                        aria-label={t(`${n} star${n === 1 ? "" : "s"}`, `${n} তারা`)}
                        aria-pressed={n <= f.stars}
                        onClick={() => setForm(key, { stars: n })}
                      >
                        ★
                      </button>
                    ))}
                    <span className="small muted" style={{ alignSelf: "center", marginLeft: 6 }}>
                      {f.stars > 0 ? `${f.stars}/5` : t("Tap a star", "তারা বাছুন")}
                    </span>
                  </div>
                  <textarea
                    className="textarea mt-1"
                    style={{ minHeight: 70 }}
                    maxLength={600}
                    value={f.text}
                    placeholder={t("How was the product? (required, 2–600 characters)", "পণ্যটি কেমন ছিল? (আবশ্যক, ২–৬০০ অক্ষর)")}
                    aria-label={t("Review text", "রিভিউয়ের লেখা")}
                    onChange={(e) => setForm(key, { text: e.target.value })}
                  />
                  {errs[key] ? <div className="tiny mt-1" style={{ color: "var(--red)", fontWeight: 600 }}>{errs[key]}</div> : null}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm mt-2"
                    disabled={busy === key}
                    onClick={() => { void submit(key, item.productId, variantIndex); }}
                  >
                    {busy === key ? t("Submitting…", "পাঠানো হচ্ছে…") : t("Submit review", "রিভিউ পাঠান")}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
