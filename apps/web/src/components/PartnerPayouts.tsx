"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle, RefreshCw, Wallet } from "lucide-react";
import * as PA from "@/lib/partner";

type Locale = "bn" | "en";

const STATUS_BN: Record<string, string> = {
  pending: "অপেক্ষমাণ",
  approved: "অনুমোদিত",
  paid: "পরিশোধিত",
  rejected: "প্রত্যাখ্যাত",
};
const STATUS_EN: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  paid: "Paid",
  rejected: "Rejected",
};
const STATUS_CLS: Record<string, string> = {
  pending: "badge-amber",
  approved: "badge-blue",
  paid: "badge-green",
  rejected: "badge-red",
};

/** Payout request + history card shared by the merchant and rider portals. */
export default function PartnerPayoutsCard({
  token,
  locale,
  t,
  onRequested,
}: {
  token: string;
  locale: Locale;
  t: (en: string, bn: string) => string;
  onRequested?: () => void;
}) {
  const [data, setData] = useState<PA.PartnerPayoutsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [formErr, setFormErr] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    const r = await PA.fetchPartnerPayouts(token);
    setLoading(false);
    if (r.ok) setData(r.data);
    else setErr(r.error);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    setFormErr("");
    setMsg("");
    const n = Number(String(amount).replace(/[^\d]/g, ""));
    if (!amount.trim() || !Number.isInteger(n) || n < 1) {
      setFormErr(PA.partnerErrText("invalid_amount", locale));
      return;
    }
    if (!data) return;
    if (n < data.config.minPayoutBdt) {
      setFormErr(`${t("Minimum payout is ", "সর্বনিম্ন উত্তোলন ")}${PA.partnerMoney(data.config.minPayoutBdt, locale)}.`);
      return;
    }
    if (n > data.available) {
      setFormErr(PA.partnerErrText("insufficient_balance", locale));
      return;
    }
    setBusy(true);
    const r = await PA.requestPartnerPayout(token, n);
    setBusy(false);
    if (r.ok) {
      setData(r.data);
      setAmount("");
      setMsg(t("Payout request submitted — the Meera Foodi team will review it and send the money to your account.", "পেআউট অনুরোধ জমা হয়েছে — Meera Foodi টিম যাচাই করে আপনার অ্যাকাউন্টে টাকা পাঠাবে।"));
      onRequested?.();
    } else {
      setFormErr(PA.partnerErrText(r.error, locale));
      if (r.error === "insufficient_balance" || r.error === "below_minimum") void load();
    }
  };

  const hasAccount = !!data?.account && !!(data.account.method && data.account.name && data.account.number);
  const cfg = data?.config;
  const feePreview = (() => {
    const n = Number(String(amount).replace(/[^\d]/g, ""));
    if (!cfg || !n) return null;
    const fee = Math.round(cfg.payoutFeeBdt + (n * cfg.payoutFeePct) / 100);
    return { fee, net: n - fee };
  })();

  return (
    <div className="card" id="pp-payouts">
      <div className="row-between pp-head-row">
        <div>
          <h3>
            <Wallet size={18} aria-hidden className="pp-h-ic" />
            {t("Payouts", "পেআউট")}
          </h3>
          <p className="hint">
            {t(
              "Request a payout from your available balance. The amount stays reserved while the team reviews it and leaves your ledger only when the money is sent.",
              "আপনার উত্তোলনযোগ্য ব্যালেন্স থেকে পেআউট চাইতে পারেন। টিম যাচাই করার সময় টাকাটি রিজার্ভ থাকে এবং টাকা পাঠানোর পরেই লেজার থেকে কাটা হয়।",
            )}
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={15} aria-hidden /> {loading ? t("Loading…", "আনা হচ্ছে…") : t("Refresh", "রিফ্রেশ")}
        </button>
      </div>

      {err ? (
        <div className="alert alert-danger mt-2" role="alert">
          <AlertTriangle size={16} aria-hidden />
          <span>{PA.partnerErrText(err, locale)}</span>
        </div>
      ) : null}

      {!data ? (
        !err ? <p className="muted small mt-2">{t("Loading payouts…", "পেআউট তথ্য আনা হচ্ছে…")}</p> : null
      ) : (
        <>
          <div className="pp-kv mt-2">
            <div>
              <span>{t("Available to request", "উত্তোলনযোগ্য")}</span>
              <b>{PA.partnerMoney(data.available, locale)}</b>
            </div>
            <div>
              <span>{t("Ledger balance", "লেজার ব্যালেন্স")}</span>
              <b>{PA.partnerMoney(data.balance, locale)}</b>
            </div>
            <div>
              <span>{t("Reserved (pending/approved)", "রিজার্ভ (অপেক্ষমাণ/অনুমোদিত)")}</span>
              <b>{PA.partnerMoney(data.reserved, locale)}</b>
            </div>
            {cfg ? (
              <div>
                <span>{t("Payout fee", "পেআউট ফি")}</span>
                <b>
                  {PA.partnerMoney(cfg.payoutFeeBdt, locale)}
                  {cfg.payoutFeePct ? ` + ${PA.partnerPct(cfg.payoutFeePct, locale)}` : ""}
                </b>
              </div>
            ) : null}
            {cfg ? (
              <div>
                <span>{t("Minimum payout", "সর্বনিম্ন উত্তোলন")}</span>
                <b>{PA.partnerMoney(cfg.minPayoutBdt, locale)}</b>
              </div>
            ) : null}
            {cfg && (cfg.scheduleBn || cfg.scheduleEn) ? (
              <div>
                <span>{t("Payout days", "পেআউটের দিন")}</span>
                <b>{locale === "bn" ? cfg.scheduleBn || cfg.scheduleEn : cfg.scheduleEn || cfg.scheduleBn}</b>
              </div>
            ) : null}
          </div>

          {!hasAccount ? (
            <div className="alert alert-info mt-2">
              <AlertTriangle size={16} aria-hidden />
              <span>{t("Save your payout account above first — payouts can only be sent to a saved bKash, Nagad or bank account.", "আগে উপরে পেআউট অ্যাকাউন্ট সেভ করুন — সেভ করা বিকাশ, নগদ বা ব্যাংক অ্যাকাউন্টেই টাকা পাঠানো হয়।")}</span>
            </div>
          ) : null}

          {msg ? (
            <div className="alert mt-2 pp-alert-ok" role="status">
              <CheckCircle2 size={16} aria-hidden />
              <span>{msg}</span>
            </div>
          ) : null}
          {formErr ? (
            <div className="alert alert-danger mt-2" role="alert">
              <AlertTriangle size={16} aria-hidden />
              <span>{formErr}</span>
            </div>
          ) : null}

          <div className="pp-payout-form mt-2">
            <div className="field">
              <label htmlFor="pp-payout-amount">{t("Amount to request (৳)", "যত টাকা চাইবেন (৳)")}</label>
              <input
                id="pp-payout-amount"
                className="input"
                inputMode="numeric"
                value={amount}
                maxLength={7}
                placeholder={cfg ? String(cfg.minPayoutBdt) : "100"}
                disabled={busy || !hasAccount}
                onChange={(e) => {
                  setAmount(e.target.value.replace(/[^\d]/g, ""));
                  setFormErr("");
                  setMsg("");
                }}
              />
              {feePreview ? (
                <span className="hint">
                  {t("Fee ", "ফি ")}
                  {PA.partnerMoney(feePreview.fee, locale)} · {t("you receive ", "আপনি পাবেন ")}
                  {PA.partnerMoney(feePreview.net, locale)}
                </span>
              ) : null}
            </div>
            <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={busy || !hasAccount || data.available <= 0}>
              {busy ? <LoaderCircle size={16} className="pp-spin" aria-hidden /> : <Wallet size={16} aria-hidden />}{" "}
              {busy ? t("Submitting…", "জমা হচ্ছে…") : t("Request payout", "পেআউট চাই")}
            </button>
          </div>
          {data.available <= 0 ? (
            <p className="hint mt-1">{t("No available balance right now — delivered order earnings and completed rides appear here after commission.", "এখন উত্তোলনযোগ্য ব্যালেন্স নেই — ডেলিভারি সম্পন্ন অর্ডার ও রাইডের আয় কমিশন বাদে এখানে যোগ হয়।")}</p>
          ) : null}

          <h4 className="mt-3">{t("Payout history", "পেআউটের ইতিহাস")}</h4>
          {data.payouts.length === 0 ? (
            <p className="hint mt-1">{t("No payout requests yet.", "এখনো কোনো পেআউট অনুরোধ নেই।")}</p>
          ) : (
            <div className="pp-led">
              {data.payouts.map((p) => (
                <div className="pp-led-row" key={p.id}>
                  <div className="grow">
                    <div className="pp-led-title">
                      {PA.partnerMoney(p.amount, locale)}{" "}
                      <span className={`badge ${STATUS_CLS[p.status] || "badge-gray"}`}>
                        {locale === "bn" ? STATUS_BN[p.status] || p.status : STATUS_EN[p.status] || p.status}
                      </span>
                    </div>
                    <div className="hint">
                      {[
                        p.id,
                        t("fee ", "ফি ") + PA.partnerMoney(p.fee, locale),
                        t("net ", "নেট ") + PA.partnerMoney(p.netAmount, locale),
                        PA.partnerWhen(p.requestedAt, locale),
                      ].join(" · ")}
                    </div>
                    {p.paidAt ? (
                      <div className="hint">{t("Paid ", "পরিশোধ ") + PA.partnerWhen(p.paidAt, locale)}</div>
                    ) : null}
                    {p.adminNote ? (
                      <div className="hint">{t("Team note: ", "টিমের নোট: ") + p.adminNote}</div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
