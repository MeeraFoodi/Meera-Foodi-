"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { Locale } from "./types";

/**
 * Reads a query-string param reactively (works with static export).
 * Pages that call this hook must wrap their content in <Suspense>.
 */
export function useQueryParam(name: string) {
  const params = useSearchParams();
  return params?.get(name) ?? "";
}

/** Returns the current pathname without a trailing slash ("/" for home). */
export function usePathnameSafe() {
  const pathname = usePathname();
  const clean = (pathname || "/").replace(/\/+$/, "");
  return clean || "/";
}

export function pick(locale: Locale, en: string, bn: string) {
  return locale === "bn" ? bn : en;
}

export function bnDigits(input: string | number) {
  const map = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  return String(input).replace(/\d/g, (d) => map[Number(d)]);
}

export const bn = (s: string) => s.replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
