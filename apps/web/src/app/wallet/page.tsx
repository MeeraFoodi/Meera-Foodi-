"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Plus, Wallet } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate, formatTaka } from "@/lib/format";
import { EmptyState } from "@/components/ui";

export default function WalletPage() {
  const { state, hydrated, authed, topUpWallet, notify } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const [amount, setAmount] = useState("500");

  const doTopUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!authed) {
      notify(t("Please log in first to top up", "টপ-আপ করতে আগে লগইন করুন"), "info");
      return;
    }
    const res = topUpWallet(Number(amount));
    notify(res.message, res.ok ? "success" : "error");
  };

  return (
    <div className="page">
      <div className="container container-narrow">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Meera Wallet", "মীরা ওয়ালেট")}</div>
            <h1>{t("Your wallet", "আপনার ওয়ালেট")}</h1>
            <p>{t("Pay for orders and rides in one tap.", "এক ট্যাপেই অর্ডার ও রাইডের পেমেন্ট করুন।")}</p>
          </div>
        </div>

        <div className="stack-lg">
          <section className="wallet-card">
            <div className="row-between" style={{ alignItems: "flex-start" }}>
              <div>
                <div className="small" style={{ color: "rgba(255,255,255,0.72)" }}>{t("Available balance", "বর্তমান ব্যালেন্স")}</div>
                <div className="balance">{formatTaka(hydrated ? state.walletBalance : 0)}</div>
              </div>
              <div style={{ width: 48, height: 48, borderRadius: 15, background: "rgba(255,255,255,0.14)", display: "grid", placeItems: "center" }}>
                <Wallet size={24} aria-hidden />
              </div>
            </div>
            <div className="row-wrap">
              <span className="badge" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.22)" }}>
                {state.profile.name || t("Guest", "অতিথি")} · {state.profile.phone}
              </span>
              <span className="badge" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.22)" }}>
                {t("Meera Wallet · stored on device", "মীরা ওয়ালেট · ডিভাইসে সংরক্ষিত")}
              </span>
            </div>
          </section>

          <section className="card">
            <h3 style={{ marginBottom: 10 }}>{t("Add money to wallet", "ওয়ালেটে টাকা যোগ করুন")}</h3>
            <p className="small muted" style={{ marginBottom: 12 }}>
              {t("Top-up is added to your wallet right away. Direct bKash, Nagad and card top-up are coming soon.", "টপ-আপ করা টাকা সঙ্গে সঙ্গে আপনার ওয়ালেটে যোগ হবে। বিকাশ, নগদ ও কার্ড দিয়ে সরাসরি টপ-আপ শীঘ্রই আসছে।")}
            </p>
            <div className="chips" style={{ marginBottom: 12 }}>
              {[200, 500, 1000, 2000].map((v) => (
                <button key={v} type="button" className={`chip ${amount === String(v) ? "active" : ""}`} onClick={() => setAmount(String(v))}>{formatTaka(v)}</button>
              ))}
            </div>
            <form className="row-wrap" onSubmit={doTopUp}>
              <input className="input" style={{ flex: 1, minWidth: 140 }} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} aria-label={t("Top-up amount", "টপ-আপের পরিমাণ")} />
              {authed ? (
                <button type="submit" className="btn btn-primary"><Plus size={17} /> {t("Add money", "টাকা যোগ করুন")}</button>
              ) : (
                <Link href="/login/?next=/wallet/" className="btn btn-primary">{t("Log in to top up", "টপ-আপ করতে লগইন")}</Link>
              )}
            </form>
          </section>

          <section>
            <h2 style={{ fontSize: 20, marginBottom: 12 }}>{t("Transactions", "লেনদেন")}</h2>
            {state.walletTxns.length === 0 ? (
              <div className="card"><EmptyState emoji="👛" title={t("No transactions yet", "এখনো কোনো লেনদেন নেই")} text={t("Top up or pay for an order to see it here.", "টপ-আপ করুন বা অর্ডার করুন — এখানে দেখা যাবে।")} /></div>
            ) : (
              <div className="list-card">
                {state.walletTxns.map((txn) => (
                  <div key={txn.id} className="list-row">
                    <span className="list-icon" aria-hidden>{txn.type === "credit" ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span>
                    <span className="grow">
                      <b>{pick(locale, txn.title, txn.titleBn)}</b>
                      <small>{formatDate(txn.at, locale)}</small>
                    </span>
                    <span className={`txn-amount ${txn.type}`}>{txn.type === "credit" ? "+" : "−"}{formatTaka(txn.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
