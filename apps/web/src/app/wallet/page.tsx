"use client";

import Link from "next/link";
import { Wallet } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { EmptyState } from "@/components/ui";

/** Meera Wallet is not switched on yet — orders are cash on delivery only. */
export default function WalletPage() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  return (
    <div className="page">
      <div className="container container-narrow">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Meera Wallet", "মীরা ওয়ালেট")}</div>
            <h1>{t("Meera Wallet is coming soon", "মীরা ওয়ালেট শীঘ্রই আসছে")}</h1>
            <p>{t("Wallet top-up and online payment are not switched on yet. All orders are cash on delivery for now.", "ওয়ালেট টপ-আপ ও অনলাইন পেমেন্ট এখনো চালু হয়নি। এখন সব অর্ডার ক্যাশ অন ডেলিভারিতে হয়।")}</p>
          </div>
        </div>

        <div className="stack-lg">
          <section className="wallet-card">
            <div className="row-between" style={{ alignItems: "flex-start" }}>
              <div>
                <div className="small" style={{ color: "rgba(255,255,255,0.72)" }}>{t("Available balance", "বর্তমান ব্যালেন্স")}</div>
                <div className="balance">৳0</div>
              </div>
              <div style={{ width: 48, height: 48, borderRadius: 15, background: "rgba(255,255,255,0.14)", display: "grid", placeItems: "center" }}>
                <Wallet size={24} aria-hidden />
              </div>
            </div>
            <div className="row-wrap">
              <span className="badge" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.22)" }}>
                {t("Coming soon", "শীঘ্রই আসছে")}
              </span>
              <span className="badge" style={{ background: "rgba(255,255,255,0.14)", color: "#fff", borderColor: "rgba(255,255,255,0.22)" }}>
                {t("Cash on delivery is active", "ক্যাশ অন ডেলিভারি চালু আছে")}
              </span>
            </div>
          </section>

          <section className="card">
            <EmptyState
              emoji="👛"
              title={t("No wallet top-up yet", "ওয়ালেট টপ-আপ এখনো নেই")}
              text={t("We do not show a made-up balance. Pay the rider in cash when your order, ride or parcel arrives.", "আমরা বানানো ব্যালেন্স দেখাই না। অর্ডার, রাইড বা পার্সেল পৌঁছালে রাইডারকে ক্যাশ দিন।")}
              action={<Link href="/stores/" className="btn btn-primary">{t("Order with cash on delivery", "ক্যাশ অন ডেলিভারিতে অর্ডার করুন")}</Link>}
            />
          </section>

          <section>
            <h2 style={{ fontSize: 20, marginBottom: 12 }}>{t("Transactions", "লেনদেন")}</h2>
            <div className="card">
              <EmptyState emoji="🧾" title={t("No transactions yet", "এখনো কোনো লেনদেন নেই")} text={t("Wallet transactions will appear here once online payment is live.", "অনলাইন পেমেন্ট চালু হলে ওয়ালেটের লেনদেন এখানে দেখা যাবে।")} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
