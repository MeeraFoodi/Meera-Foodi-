"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { EmptyState } from "@/components/ui";

/** Custom requests are not connected to a backend yet — show an honest coming-soon state. */
export default function CustomPage() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  return (
    <div className="page">
      <div className="container container-narrow">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {t("Back to home", "হোমে ফিরুন")}</Link>
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Meera Custom", "মীরা কাস্টম")}</div>
            <h1>{t("Custom requests are coming soon", "কাস্টম অর্ডার শীঘ্রই আসছে")}</h1>
            <p>{t("We are still building custom requests. You cannot submit a custom request yet.", "কাস্টম রিকোয়েস্ট এখনো তৈরি হচ্ছে। এখনই কাস্টম রিকোয়েস্ট জমা দেওয়া যাবে না।")}</p>
          </div>
        </div>
        <div className="card">
          <EmptyState
            emoji="✍️"
            title={t("Not switched on yet", "এখনো চালু হয়নি")}
            text={t("For now, order from a shop or send a parcel for something special.", "এই মুহূর্তে দোকান থেকে অর্ডার করুন অথবা বিশেষ কিছু পাঠাতে পার্সেল ব্যবহার করুন।")}
            action={
              <div className="row-wrap" style={{ justifyContent: "center" }}>
                <Link href="/stores/" className="btn btn-primary">{t("Browse shops", "দোকান দেখুন")}</Link>
                <Link href="/parcel/" className="btn btn-parcel">{t("Send a parcel", "পার্সেল পাঠান")}</Link>
              </div>
            }
          />
        </div>
      </div>
    </div>
  );
}
