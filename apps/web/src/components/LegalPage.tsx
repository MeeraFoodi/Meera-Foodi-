"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";

export interface LegalSection {
  hEn: string;
  hBn: string;
  items: { en: string; bn: string }[];
}

/** Shared layout for the public information / policy pages (about, contact, privacy, terms, refund, delete account, download). */
export function LegalPage({
  eyebrowEn,
  eyebrowBn,
  titleEn,
  titleBn,
  introEn,
  introBn,
  sections = [],
  children,
}: {
  eyebrowEn: string;
  eyebrowBn: string;
  titleEn: string;
  titleBn: string;
  introEn: string;
  introBn: string;
  sections?: LegalSection[];
  children?: ReactNode;
}) {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const links: [string, string, string][] = [
    ["/about/", "About", "পরিচিতি"],
    ["/contact/", "Contact", "যোগাযোগ"],
    ["/privacy/", "Privacy", "প্রাইভেসি"],
    ["/terms/", "Terms", "শর্তাবলী"],
    ["/refund/", "Refund & cancellation", "রিফান্ড ও বাতিল"],
    ["/account-delete/", "Delete account", "অ্যাকাউন্ট মুছে ফেলা"],
    ["/download/", "Download app", "অ্যাপ ডাউনলোড"],
  ];

  return (
    <div className="page">
      <div className="container container-narrow">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t(eyebrowEn, eyebrowBn)}</div>
            <h1>{t(titleEn, titleBn)}</h1>
            <p>{t(introEn, introBn)}</p>
          </div>
        </div>

        <div className="stack">
          {children}
          {sections.map((sec) => (
            <section key={sec.hEn} className="card">
              <h2 style={{ fontSize: 19, marginBottom: 8 }}>{t(sec.hEn, sec.hBn)}</h2>
              <div className="stack-sm">
                {sec.items.map((p, i) => (
                  <p key={i} className="small muted" style={{ lineHeight: 1.75 }}>{t(p.en, p.bn)}</p>
                ))}
              </div>
            </section>
          ))}

          <div className="card card-pad-sm">
            <div className="row-wrap" style={{ gap: 8 }}>
              {links.map(([href, en, bn]) => (
                <Link key={href} href={href} className="btn btn-sm">{t(en, bn)}</Link>
              ))}
            </div>
            <p className="hint mt-2">
              {t("Last updated: December 2026 · Questions? Write to ", "সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬ · প্রশ্ন থাকলে লিখুন: ")}
              <a href="mailto:support@meerafoodi.xyz" className="link">support@meerafoodi.xyz</a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
