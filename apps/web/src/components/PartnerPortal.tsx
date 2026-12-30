"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bike,
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  FileText,
  Info,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  MapPin,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Store,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import * as PA from "@/lib/partner";
import { MerchantDownload } from "@/components/MerchantDownload";
import { RiderDownload } from "@/components/RiderDownload";
import MerchantWorkspace from "@/components/MerchantWorkspace";
import PartnerPayoutsCard from "@/components/PartnerPayouts";

type Locale = "bn" | "en";
type PhotoField = "nidFront" | "nidBack" | "selfie" | "licencePhoto" | "vehiclePhoto" | "tradeLicencePhoto";
type MerchantSection = "dashboard" | "orders" | "products" | "earnings" | "insights" | "application";

const MERCHANT_SECTIONS: { id: MerchantSection; en: string; bn: string; needsApproved?: boolean }[] = [
  { id: "dashboard", en: "Dashboard", bn: "ড্যাশবোর্ড" },
  { id: "orders", en: "Orders", bn: "অর্ডার", needsApproved: true },
  { id: "products", en: "Products", bn: "পণ্য" },
  { id: "earnings", en: "Earnings", bn: "আয় ও পেআউট" },
  { id: "insights", en: "Insights", bn: "বিক্রির হিসাব", needsApproved: true },
  { id: "application", en: "Application", bn: "আবেদন" },
];

const SECTION_TITLE: Record<MerchantSection, { en: string; bn: string }> = {
  dashboard: { en: "Dashboard", bn: "ড্যাশবোর্ড" },
  orders: { en: "Orders", bn: "অর্ডার" },
  products: { en: "Products", bn: "পণ্য" },
  earnings: { en: "Earnings & payouts", bn: "আয় ও পেআউট" },
  insights: { en: "Sales insights", bn: "বিক্রির হিসাব" },
  application: { en: "Application", bn: "আবেদন" },
};

const VEHICLES: { id: PA.PartnerForm["vehicleType"]; emoji: string; en: string; bn: string }[] = [
  { id: "bike", emoji: "🏍️", en: "Motorcycle", bn: "মোটরসাইকেল" },
  { id: "bicycle", emoji: "🚲", en: "Bicycle", bn: "সাইকেল" },
  { id: "cng", emoji: "🛺", en: "CNG / Auto", bn: "সিএনজি / অটো" },
  { id: "car", emoji: "🚗", en: "Car", bn: "কার" },
];

const ACCOUNTS: { id: PA.PartnerForm["accMethod"]; en: string; bn: string }[] = [
  { id: "bkash", en: "bKash", bn: "বিকাশ" },
  { id: "nagad", en: "Nagad", bn: "নগদ" },
  { id: "bank", en: "Bank", bn: "ব্যাংক" },
];

const STATUS_META: Record<PA.PartnerStatus, { en: string; bn: string; cls: string }> = {
  pending_review: { en: "Pending review", bn: "পর্যালোচনার অপেক্ষায়", cls: "badge-amber" },
  needs_info: { en: "Needs info", bn: "তথ্য বাকি", cls: "badge-red" },
  approved: { en: "Approved", bn: "অনুমোদিত", cls: "badge-green" },
  rejected: { en: "Rejected", bn: "প্রত্যাখ্যাত", cls: "badge-red" },
};

const IMG_LIB_PREFIX = "https://meerafoodi.xyz/img/";
const VALID_IMG = /^(https:\/\/meerafoodi\.xyz\/img\/|[a-f0-9]{24}$|media:[a-f0-9]{24}$)/;

function isLibraryUrl(v: string): boolean {
  return /^https:\/\/meerafoodi\.xyz\/img\/[A-Za-z0-9_\-./]+$/.test(v) && !v.includes("..");
}

/* ------------------------------- atoms -------------------------------- */

function StatusBadge({ status, locale }: { status: PA.PartnerStatus; locale: Locale }) {
  const m = STATUS_META[status] || STATUS_META.pending_review;
  return (
    <span className={`badge ${m.cls}`}>
      <Clock size={13} aria-hidden /> {pick(locale, m.en, m.bn)}
    </span>
  );
}

function FeeRows({
  kind,
  fees,
  locale,
  selectedCategory,
}: {
  kind: PA.PartnerKind;
  fees: PA.Fees;
  locale: Locale;
  selectedCategory?: string;
}) {
  const t = (en: string, bn: string) => pick(locale, en, bn);
  if (kind === "rider") {
    const cur = fees.rider;
    const rows: [string, string][] = [
      [t("Ride commission", "রাইড কমিশন"), PA.partnerPct(cur.rideCommissionPct, locale)],
      [t("Delivery commission", "ডেলিভারি কমিশন"), PA.partnerPct(cur.deliveryCommissionPct, locale)],
      [t("Parcel commission", "পার্সেল কমিশন"), PA.partnerPct(cur.parcelCommissionPct, locale)],
      [t("Payout fee", "পেআউট ফি"), PA.partnerMoney(cur.payoutFeeBdt, locale) + (cur.payoutFeePct ? ` + ${PA.partnerPct(cur.payoutFeePct, locale)}` : "")],
      [t("Minimum payout", "ন্যূনতম পেআউট"), PA.partnerMoney(cur.minPayoutBdt, locale)],
      [t("Payout schedule", "পেআউটের দিন"), locale === "bn" ? cur.payoutScheduleBn : cur.payoutScheduleEn],
    ];
    return (
      <>
        <div className="pp-fee-rows">
          {rows.map(([k, v]) => (
            <div className="pp-fee-row" key={k}>
              <span>{k}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
        <p className="hint mt-1">{locale === "bn" ? cur.noteBn : cur.noteEn}</p>
      </>
    );
  }
  const cur = fees.merchant;
  const cats = cur.categories && cur.categories.length ? cur.categories : PA.FALLBACK_FEES.merchant.categories;
  return (
    <>
      <div className="pp-fee-rows">
        {cats.map((c) => (
          <div className="pp-fee-row" key={c.id}>
            <span>
              {locale === "bn" ? c.nameBn : c.nameEn}
              {selectedCategory === c.id ? <span className="badge badge-amber pp-fee-sel">{t("selected", "নির্বাচিত")}</span> : null}
            </span>
            <b>{PA.partnerPct(c.pct, locale)}</b>
          </div>
        ))}
        <div className="pp-fee-row">
          <span>{t("Payout fee", "পেআউট ফি")}</span>
          <b>
            {PA.partnerMoney(cur.payoutFeeBdt, locale)}
            {cur.payoutFeePct ? ` + ${PA.partnerPct(cur.payoutFeePct, locale)}` : ""}
          </b>
        </div>
        <div className="pp-fee-row">
          <span>{t("Minimum payout", "ন্যূনতম পেআউট")}</span>
          <b>{PA.partnerMoney(cur.minPayoutBdt, locale)}</b>
        </div>
        <div className="pp-fee-row">
          <span>{t("Payout schedule", "পেআউটের দিন")}</span>
          <b>{locale === "bn" ? cur.payoutScheduleBn : cur.payoutScheduleEn}</b>
        </div>
      </div>
      <p className="hint mt-1">{locale === "bn" ? cur.noteBn : cur.noteEn}</p>
    </>
  );
}

function FeeCard({
  kind,
  fees,
  locale,
  loading,
  error,
  onRetry,
  selectedCategory,
}: {
  kind: PA.PartnerKind;
  fees: PA.Fees | null;
  locale: Locale;
  loading: boolean;
  error: string;
  onRetry: () => void;
  selectedCategory?: string;
}) {
  const t = (en: string, bn: string) => pick(locale, en, bn);
  return (
    <div className="card pp-fee-card">
      <div className="row-between" style={{ alignItems: "flex-start" }}>
        <div>
          <h3>{t("Transparent earnings, commission & fees", "স্বচ্ছ আয়, কমিশন ও চার্জ")}</h3>
          <p className="hint">{t("Live rates from Meera Foodi — the same schedule is shown before you submit.", "Meera Foodi-র লাইভ হার — জমা দেওয়ার আগেই এই তালিকা দেখা যায়।")}</p>
        </div>
        {fees ? <span className="badge badge-green">● {t("Live rates", "লাইভ হার")}</span> : null}
      </div>
      <div className="mt-2">
        {fees ? (
          <FeeRows kind={kind} fees={fees} locale={locale} selectedCategory={selectedCategory} />
        ) : error ? (
          <>
            <div className="alert alert-danger">
              <AlertTriangle size={16} aria-hidden />
              <span>{PA.partnerErrText(error, locale)}</span>
            </div>
            <button type="button" className="btn btn-sm mt-2" onClick={onRetry}>
              <RefreshCw size={15} aria-hidden /> {t("Try again", "আবার চেষ্টা করুন")}
            </button>
          </>
        ) : (
          <p className="muted small">{loading ? t("Loading the fee schedule…", "চার্জের তালিকা আনা হচ্ছে…") : "—"}</p>
        )}
      </div>
    </div>
  );
}

function PhotoBox({
  label,
  optionalLabel,
  entry,
  busy,
  uploadingText,
  pickText,
  removeText,
  onPick,
  onRemove,
}: {
  label: string;
  /** When set, the field is optional and this localized word is shown after the label. */
  optionalLabel?: string;
  entry: PA.PhotoRef | null;
  busy: boolean;
  uploadingText: string;
  pickText: string;
  removeText: string;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  return (
    <div className="pp-up">
      <div className="pp-up-label">
        {label}
        {optionalLabel ? <span className="muted"> ({optionalLabel})</span> : <span className="pp-req"> *</span>}
      </div>
      <label className={`pp-up-box${entry ? " has" : ""}`}>
        {busy ? (
          <span className="pp-up-busy">
            <LoaderCircle size={18} className="pp-spin" aria-hidden /> {uploadingText}
          </span>
        ) : entry ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={entry.preview || PA.mediaUrl(entry.id)} alt={label} />
            <span className="pp-up-ok">
              <CheckCircle2 size={14} aria-hidden />
            </span>
          </>
        ) : (
          <>
            <span className="pp-up-ic">
              <Camera size={20} aria-hidden />
            </span>
            <span>{pickText}</span>
          </>
        )}
        <input
          className="pp-file"
          type="file"
          accept="image/*"
          disabled={busy}
          aria-label={label}
          onChange={(e) => {
            const f = e.target.files && e.target.files[0];
            const input = e.target;
            if (f) onPick(f);
            input.value = "";
          }}
        />
      </label>
      {entry && !busy ? (
        <button type="button" className="pp-up-rm" onClick={onRemove}>
          {removeText}
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------ main -------------------------------- */

export default function PartnerPortal({ kind }: { kind: PA.PartnerKind }) {
  const { state } = useApp();
  const locale: Locale = state.locale === "bn" ? "bn" : "en";
  const t = useCallback((en: string, bn: string) => pick(locale, en, bn), [locale]);
  const isMerchant = kind === "merchant";

  /* session + remote data */
  const [sessionReady, setSessionReady] = useState(false);
  const [session, setSession] = useState<PA.PartnerSession | null>(null);
  const [fees, setFees] = useState<PA.Fees | null>(null);
  const [feesLoading, setFeesLoading] = useState(false);
  const [feesErr, setFeesErr] = useState("");
  const [me, setMe] = useState<PA.PartnerMe | null>(null);
  const [meLoading, setMeLoading] = useState(false);
  const [meErr, setMeErr] = useState("");
  const [earnings, setEarnings] = useState<PA.PartnerEarnings | null>(null);
  const [earnLoading, setEarnLoading] = useState(false);
  const [earnErr, setEarnErr] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  /* navigation inside the portal */
  const [view, setView] = useState<"intro" | "restore" | "form">("intro");
  const [editing, setEditing] = useState(false);
  /* active section of the merchant app shell */
  const [mSection, setMSection] = useState<MerchantSection>("dashboard");

  /* application form */
  const [form, setForm] = useState<PA.PartnerForm>(PA.emptyPartnerForm);
  const [photos, setPhotos] = useState<PA.PartnerPhotos>(PA.emptyPartnerPhotos);
  const [uploading, setUploading] = useState<Partial<Record<string, boolean>>>({});
  const [formErr, setFormErr] = useState("");
  const [formBusy, setFormBusy] = useState(false);

  /* restore */
  const [restore, setRestore] = useState({ id: "", phone: "", busy: false, err: "" });

  /* merchant login (phone OTP + Google) */
  const [otp, setOtp] = useState<{ phone: string; code: string; step: "phone" | "code"; busy: boolean; err: string; msg: string }>({
    phone: "",
    code: "",
    step: "phone",
    busy: false,
    err: "",
    msg: "",
  });
  const [googleBusy, setGoogleBusy] = useState(false);
  const [nativeBridge, setNativeBridge] = useState(false);

  /* Merchant Android app: expose the native JS bridge + app-mode layout. */
  useEffect(() => {
    if (kind !== "merchant" || typeof window === "undefined") return;
    const bridge = (window as unknown as { AndroidMerchant?: { openGoogleAuth?: unknown; checkForUpdate?: unknown } }).AndroidMerchant;
    setNativeBridge(typeof bridge?.openGoogleAuth === "function" || typeof bridge?.checkForUpdate === "function");
    if (typeof navigator === "undefined" || !/MeeraFoodiMerchant/i.test(navigator.userAgent)) return;
    document.documentElement.classList.add("m-app-native");
    document.body.classList.add("m-app-native");
    return () => {
      document.documentElement.classList.remove("m-app-native");
      document.body.classList.remove("m-app-native");
    };
  }, [kind]);

  /* submitted confirmation */
  const [submitted, setSubmitted] = useState<PA.PartnerApplication | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  /* payout account editor */
  const [acc, setAcc] = useState<{ method: PA.PartnerForm["accMethod"]; name: string; number: string; bankName: string }>({
    method: "bkash",
    name: "",
    number: "",
    bankName: "",
  });
  const [accBusy, setAccBusy] = useState(false);
  const [accErr, setAccErr] = useState("");
  const [accMsg, setAccMsg] = useState("");

  /* product editor (merchant) */
  const [prodOpen, setProdOpen] = useState(false);
  const [prod, setProd] = useState({
    id: null as string | null,
    name: "",
    nameBn: "",
    category: "",
    price: "",
    unit: "",
    stock: "",
    description: "",
    image: "",
    preview: "",
  });
  const [prodBusy, setProdBusy] = useState(false);
  const [prodUploading, setProdUploading] = useState(false);
  const [prodErr, setProdErr] = useState("");
  const [prodMsg, setProdMsg] = useState("");
  const [delId, setDelId] = useState("");
  const prodFileRef = useRef<HTMLInputElement>(null);

  /* ----------------------------- loaders ---------------------------- */
  const loadFees = useCallback(async () => {
    setFeesLoading(true);
    setFeesErr("");
    const r = await PA.partnerApi<{ ok: true; fees: PA.Fees }>("/v1/partner/fees");
    setFeesLoading(false);
    if (r.ok && r.data && r.data.fees) setFees(r.data.fees);
    else setFeesErr(r.error || "network");
  }, []);

  const loadMe = useCallback(
    async (token: string) => {
      setMeLoading(true);
      setMeErr("");
      const r = await PA.partnerApi<PA.PartnerMe>("/v1/partner/me", { token });
      setMeLoading(false);
      if (r.ok && r.data) {
        setMe(r.data);
        if (r.data.fees) setFees(r.data.fees);
        const d = (r.data.application.data || {}) as Record<string, unknown>;
        const a = (d.account || {}) as Partial<PA.PartnerAccount>;
        const method = String(a.method || "bkash") as PA.PartnerForm["accMethod"];
        setAcc({
          method: method === "nagad" || method === "bank" ? method : "bkash",
          name: String(a.name || ""),
          number: String(a.number || ""),
          bankName: String(a.bankName || ""),
        });
      } else if (r.error === "invalid_token" || r.status === 401) {
        PA.setPartnerSession(kind, null);
        PA.notifyPartnerSession();
        setSession(null);
        setMe(null);
        setView("restore");
        setRestore((prev) => ({
          ...prev,
          busy: false,
          err: PA.partnerErrText("invalid_token", locale),
        }));
      } else {
        setMeErr(r.error || "network");
      }
    },
    [kind, locale],
  );

  const loadEarnings = useCallback(async (token: string) => {
    setEarnLoading(true);
    setEarnErr("");
    const r = await PA.partnerApi<PA.PartnerEarnings>("/v1/partner/earnings", { token });
    setEarnLoading(false);
    if (r.ok && r.data) setEarnings(r.data);
    else setEarnErr(r.error || "network");
  }, []);

  /* initial: session from storage + fees + session events */
  useEffect(() => {
    setSession(PA.getPartnerSession(kind));
    setSessionReady(true);
    void loadFees();
    return PA.onPartnerSession(() => {
      setSession(PA.getPartnerSession(kind));
    });
  }, [kind, loadFees]);

  /* merchant Android app Google sign-in returns to /merchant/?google_ticket=... */
  const googleTicketDone = useRef(false);
  useEffect(() => {
    if (kind !== "merchant" || typeof window === "undefined" || googleTicketDone.current) return;
    const sp = new URLSearchParams(window.location.search);
    const ticket = sp.get("google_ticket") || "";
    const gerr = sp.get("google_error") || "";
    if (!ticket && !gerr) return;
    googleTicketDone.current = true;
    try {
      sp.delete("google_ticket");
      sp.delete("google_error");
      const qs = sp.toString();
      window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
    } catch {
      // ignore history errors
    }
    if (gerr) {
      setOtp((o) => ({ ...o, step: "phone", err: t("Google সাইন-ইন বাতিল হয়েছে। আবার চেষ্টা করুন।", "Google sign-in was cancelled. Please try again.") }));
      return;
    }
    setGoogleBusy(true);
    void (async () => {
      const r = await PA.partnerGoogleLogin(ticket);
      setGoogleBusy(false);
      if (!r.ok || !r.data) {
        const code = r.error || "server_error";
        setOtp((o) => ({
          ...o,
          step: "phone",
          err:
            code === "no_application"
              ? t(
                  "এই Gmail দিয়ে কোনো মার্চেন্ট আবেদন পাওয়া যায়নি। আবেদনে দেওয়া ইমেইল দিয়ে Google সাইন-ইন করুন, অথবা ফোন নম্বর দিয়ে OTP লগইন করুন।",
                  "No merchant application uses this Gmail. Use the email on your application for Google sign-in, or log in with your phone number OTP.",
                )
              : PA.partnerErrText(code, locale),
        }));
        return;
      }
      const nextSession: PA.PartnerSession = { token: r.data.token, id: r.data.application.id };
      PA.setPartnerSession("merchant", nextSession);
      PA.notifyPartnerSession();
      setSignedOut(false);
      setSubmitted(null);
      setSession(nextSession);
      setMe(null);
      setEarnings(null);
      setView("intro");
      setRefreshKey((k) => k + 1);
    })();
  }, [kind, locale, t]);

  /* re-enable the Google button when the browser tab returns to the page */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onFocus = () => setGoogleBusy(false);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  /* when token changes / refresh requested: load /me */
  const token = session && session.token ? session.token : "";
  useEffect(() => {
    if (!sessionReady) return;
    if (!token) {
      setMe(null);
      setMeErr("");
      setMeLoading(false);
      return;
    }
    void loadMe(token);
  }, [sessionReady, token, refreshKey, loadMe]);

  /* earnings follow the loaded application */
  const appId = me && me.application ? me.application.id : "";
  const appUpdatedAt = me && me.application ? me.application.updatedAt : 0;
  useEffect(() => {
    if (!token || !appId) return;
    void loadEarnings(token);
  }, [token, appId, appUpdatedAt, refreshKey, loadEarnings]);

  /* --------------------------- derived state ------------------------ */
  const feesSafe = fees || (me && me.fees) || null;
  const cats = (feesSafe ? feesSafe.merchant.categories : null) && feesSafe!.merchant.categories.length ? feesSafe!.merchant.categories : PA.FALLBACK_FEES.merchant.categories;
  const catName = (id: string) => {
    const c = cats.find((x) => x.id === id);
    return c ? pick(locale, c.nameEn, c.nameBn) : id;
  };

  /* --------------------------- form helpers ------------------------- */
  const update = <K extends keyof PA.PartnerForm>(key: K, value: PA.PartnerForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFormErr("");
  };

  const resetForm = () => {
    setForm(PA.emptyPartnerForm());
    setPhotos(PA.emptyPartnerPhotos());
    setUploading({});
    setFormErr("");
    setProdOpen(false);
    setProdErr("");
  };

  const startNew = () => {
    resetForm();
    setEditing(false);
    setSubmitted(null);
    setSignedOut(false);
    setView("form");
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const startEdit = () => {
    if (!me) return;
    const next = PA.formFromApplication(me.application);
    setForm(next.form);
    setPhotos(next.photos);
    setUploading({});
    setFormErr("");
    setEditing(true);
    setView("form");
    setSubmitted(null);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelForm = () => {
    setFormErr("");
    setEditing(false);
    setView("intro");
  };

  const pickPhoto = async (field: PhotoField | "shop", file: File) => {
    setFormErr("");
    setUploading((u) => ({ ...u, [field]: true }));
    const res = await PA.uploadPartnerPhoto(file);
    setUploading((u) => {
      const next = { ...u };
      delete next[field];
      return next;
    });
    if (!res.ok) {
      setFormErr(PA.partnerErrText(res.error, locale));
      return;
    }
    const ref: PA.PhotoRef = { id: res.id, preview: res.dataUrl };
    setPhotos((prev) => {
      if (field === "shop") return { ...prev, shop: [...prev.shop.slice(-3), ref] };
      return { ...prev, [field]: ref };
    });
  };

  const removePhoto = (field: PhotoField | "shop", index?: number) => {
    setPhotos((prev) => {
      if (field === "shop") return { ...prev, shop: prev.shop.filter((_, i) => i !== index) };
      return { ...prev, [field]: null };
    });
  };

  const anyUploading = Object.keys(uploading).some((k) => uploading[k]);

  const validateForm = (): string | null => {
    const f = form;
    const ph = photos;
    if (anyUploading) return t("Wait until the photos finish uploading.", "ছবি আপলোড শেষ হওয়া পর্যন্ত অপেক্ষা করুন।");
    if (f.name.trim().length < 2) return t("Enter your full name.", isMerchant ? "মালিকের পূর্ণ নাম লিখুন।" : "আপনার পূর্ণ নাম লিখুন।");
    if (!PA.isValidBdMobile(f.phone)) return t("Enter a valid 11-digit mobile number (e.g. 017XXXXXXXX).", "সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন ০১৭XXXXXXXX)।");
    if (!/^\d{10,17}$/.test(f.nid)) return t("NID number must be 10–17 digits.", "NID নম্বর ১০–১৭ সংখ্যার হতে হবে।");
    if (f.email.trim() && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(f.email.trim())) return t("Enter a valid email address or leave it empty.", "সঠিক ইমেইল দিন অথবা খালি রাখুন।");
    if (isMerchant) {
      if (f.shopName.trim().length < 2) return t("Enter your shop name.", "দোকানের নাম লিখুন।");
      if (!f.category) return t("Choose your shop category.", "দোকানের ক্যাটাগরি বেছে নিন।");
    } else {
      if (f.licenceNo.trim().length < 5) return t("Enter the driving licence number.", "ড্রাইভিং লাইসেন্স নম্বর লিখুন।");
      if (f.vehicleModel.trim().length < 2) return t("Enter the vehicle model.", "বাহনের মডেল লিখুন।");
      if (f.vehicleReg.trim().length < 4) return t("Enter the vehicle registration number.", "বাহনের রেজিস্ট্রেশন নম্বর লিখুন।");
    }
    if (!ph.nidFront) return t("Upload the NID front photo.", "NID সামনের দিকের ছবি আপলোড করুন।");
    if (!ph.nidBack) return t("Upload the NID back photo.", "NID পেছনের দিকের ছবি আপলোড করুন।");
    if (isMerchant) {
      if (!ph.shop.length) return t("Upload at least one shop photo.", "দোকানের কমপক্ষে ১টি ছবি আপলোড করুন।");
      if (f.tradeNo.trim() && !ph.tradeLicencePhoto) return t("You entered a trade licence number — upload the licence photo too.", "ট্রেড লাইসেন্স নম্বর দিয়েছেন — লাইসেন্সের ছবিও আপলোড করুন।");
    } else {
      if (!ph.licencePhoto) return t("Upload the driving licence photo.", "ড্রাইভিং লাইসেন্সের ছবি আপলোড করুন।");
      if (!ph.vehiclePhoto) return t("Upload the vehicle photo.", "বাহনের ছবি আপলোড করুন।");
    }
    if (!ph.selfie) return t("Upload your selfie (face check).", "সেলফি (ফেস যাচাই) আপলোড করুন।");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(f.faceReadyAt)) return t("Choose when you will be ready for the face check.", "ফেস যাচাইয়ের প্রস্তুত সময় বেছে নিন।");
    if (new Date(f.faceReadyAt).getTime() < Date.now() - 60 * 1000) return t("Choose a face-check time in the future.", "ভবিষ্যতের একটি সময় বেছে নিন।");
    if (!f.presentAreaId || f.presentLine.trim().length < 6) return t("Choose the present area and enter the full address.", "বর্তমান এলাকা ও সম্পূর্ণ ঠিকানা দিন।");
    if (!f.permAreaId || f.permLine.trim().length < 6) return t("Choose the permanent area and enter the full address.", "স্থায়ী এলাকা ও সম্পূর্ণ ঠিকানা দিন।");
    if (f.accName.trim().length < 2) return t("Enter the payout account holder name.", "পেআউট অ্যাকাউন্টের নাম লিখুন।");
    const accNum = f.accNumber.replace(/[\s-]/g, "");
    if (f.accMethod === "bank" ? !/^\d{8,20}$/.test(accNum) : !PA.isValidBdMobile(accNum)) {
      return f.accMethod === "bank"
        ? t("Enter a valid bank account number (8–20 digits).", "সঠিক ব্যাংক অ্যাকাউন্ট নম্বর দিন (৮–২০ সংখ্যা)।")
        : t("Enter a valid mobile banking number.", "সঠিক মোবাইল ব্যাংকিং নম্বর দিন।");
    }
    if (f.accMethod === "bank" && f.accBank.trim().length < 2) return t("Enter the bank name.", "ব্যাংকের নাম লিখুন।");
    if (!f.agree) return t("Tick the consent checkbox for the terms and fee schedule.", "শর্তাবলী ও চার্জ তালিকায় সম্মতি টিক দিন।");
    return null;
  };

  const submitForm = async (e: FormEvent) => {
    e.preventDefault();
    if (formBusy) return;
    const err = validateForm();
    if (err) {
      setFormErr(err);
      return;
    }
    setFormBusy(true);
    setFormErr("");
    const data = PA.buildApplicationData(kind, form, photos);
    const editToken = editing && session ? session.token : null;
    const r = await PA.partnerApi<{ ok: true; application: PA.PartnerApplication; token: string; reviewSlaHours: number }>(
      "/v1/partner/apply",
      { method: "POST", body: { type: kind, data }, token: editToken, timeoutMs: 25000 },
    );
    setFormBusy(false);
    if (!r.ok || !r.data) {
      setFormErr(PA.partnerErrText(r.error, locale));
      return;
    }
    const nextSession: PA.PartnerSession = { token: r.data.token, id: r.data.application.id };
    PA.setPartnerSession(kind, nextSession);
    PA.notifyPartnerSession();
    setSession(nextSession);
    setMe(null);
    setEarnings(null);
    setSubmitted(r.data.application);
    setEditing(false);
    setSignedOut(false);
    setView("intro");
    resetForm();
    setRefreshKey((k) => k + 1);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const restoreSession = async (e: FormEvent) => {
    e.preventDefault();
    if (restore.busy) return;
    const id = restore.id.trim().toUpperCase();
    const phone = restore.phone.trim();
    if (!/^[RM]-[A-F0-9]{6}$/.test(id)) {
      setRestore((r) => ({ ...r, err: t("Enter a valid application number (e.g. R-AB12CD or M-AB12CD).", "সঠিক আবেদন নম্বর লিখুন (যেমন R-AB12CD বা M-AB12CD)।") }));
      return;
    }
    if (!PA.isValidBdMobile(phone)) {
      setRestore((r) => ({ ...r, err: t("Enter the valid 11-digit phone number you applied with.", "আবেদনের সময়ের সঠিক ১১ সংখ্যার ফোন নম্বর দিন।") }));
      return;
    }
    setRestore((r) => ({ ...r, busy: true, err: "" }));
    const r = await PA.partnerApi<{ ok: true; application: PA.PartnerApplication; token: string; restored: boolean }>("/v1/partner/restore", {
      method: "POST",
      body: { id, phone },
      timeoutMs: 20000,
    });
    if (!r.ok || !r.data) {
      setRestore((prev) => ({ ...prev, busy: false, err: PA.partnerErrText(r.error || "not_found", locale) }));
      return;
    }
    const typ: PA.PartnerKind = r.data.application.type === "rider" ? "rider" : "merchant";
    const nextSession: PA.PartnerSession = { token: r.data.token, id: r.data.application.id };
    PA.setPartnerSession(typ, nextSession);
    PA.notifyPartnerSession();
    setRestore({ id: "", phone: "", busy: false, err: "" });
    setSignedOut(false);
    setSubmitted(null);
    if (typ !== kind) {
      window.location.href = typ === "merchant" ? "/merchant/" : "/rider/";
      return;
    }
    setSession(nextSession);
    setMe(null);
    setEarnings(null);
    setView("intro");
    setRefreshKey((k) => k + 1);
  };

  const finishPartnerLogin = (loginToken: string, id: string) => {
    const nextSession: PA.PartnerSession = { token: loginToken, id };
    PA.setPartnerSession(kind, nextSession);
    PA.notifyPartnerSession();
    setRestore({ id: "", phone: "", busy: false, err: "" });
    setSignedOut(false);
    setSubmitted(null);
    setSession(nextSession);
    setMe(null);
    setEarnings(null);
    setOtp({ phone: "", code: "", step: "phone", busy: false, err: "", msg: "" });
    setView("intro");
    setRefreshKey((k) => k + 1);
  };

  const requestPartnerOtp = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (otp.busy) return;
    const digits = otp.phone.replace(/\D/g, "");
    if (!PA.isValidBdMobile(digits)) {
      setOtp((o) => ({ ...o, err: t("সঠিক ১১ সংখ্যার ফোন নম্বর দিন (01XXXXXXXXX)।", "Enter the valid 11-digit phone number (01XXXXXXXXX).") }));
      return;
    }
    setOtp((o) => ({ ...o, busy: true, err: "", msg: "" }));
    const r = await PA.partnerOtpRequest(digits);
    if (!r.ok || !r.data) {
      const code = r.error || "server_error";
      setOtp((o) => ({
        ...o,
        busy: false,
        err:
          code === "not_found"
            ? t(
                "এই নম্বরে কোনো মার্চেন্ট আবেদন পাওয়া যায়নি। আগে আবেদন করুন, অথবা আবেদন নম্বর দিয়ে লগইন করুন।",
                "No merchant application was found for this number. Apply first, or log in with your application number.",
              )
            : PA.partnerErrText(code, locale),
      }));
      return;
    }
    setOtp((o) => ({
      ...o,
      busy: false,
      step: "code",
      code: "",
      msg: t("OTP পাঠানো হয়েছে। আপনার ফোনে আসা ৬ সংখ্যার কোডটি দিন।", "OTP sent. Enter the 6-digit code sent to your phone."),
    }));
  };

  const verifyPartnerOtp = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (otp.busy) return;
    if (!/^\d{6}$/.test(otp.code.trim())) {
      setOtp((o) => ({ ...o, err: t("৬ সংখ্যার কোড লিখুন।", "Enter the 6-digit code.") }));
      return;
    }
    setOtp((o) => ({ ...o, busy: true, err: "" }));
    const r = await PA.partnerOtpVerify(otp.phone.replace(/\D/g, ""), otp.code.trim());
    if (!r.ok || !r.data) {
      setOtp((o) => ({ ...o, busy: false, err: PA.partnerErrText(r.error || "server_error", locale) }));
      return;
    }
    finishPartnerLogin(r.data.token, r.data.application.id);
  };

  const startPartnerGoogle = () => {
    if (googleBusy) return;
    setOtp((o) => ({ ...o, err: "" }));
    const bridge = (window as unknown as { AndroidMerchant?: { openGoogleAuth?: (url: string) => void } }).AndroidMerchant;
    const inApp = typeof bridge?.openGoogleAuth === "function";
    const url = PA.merchantAppGoogleStartUrl(inApp);
    if (inApp && bridge?.openGoogleAuth) {
      setGoogleBusy(true);
      bridge.openGoogleAuth(url);
      return;
    }
    window.location.href = url;
  };

  const exitPortal = () => {
    PA.setPartnerSession(kind, null);
    PA.notifyPartnerSession();
    setSession(null);
    setMe(null);
    setEarnings(null);
    setEditing(false);
    setSubmitted(null);
    setProdOpen(false);
    setDelId("");
    setSignedOut(true);
    setView("intro");
  };

  const refreshAll = () => {
    setAccMsg("");
    setAccErr("");
    setRefreshKey((k) => k + 1);
  };

  /* ------------------------- payout account ------------------------- */
  const saveAccount = async () => {
    if (accBusy || !session) return;
    setAccErr("");
    setAccMsg("");
    const cleanAcc = {
      method: acc.method,
      name: acc.name.trim(),
      number: acc.number.replace(/[\s-]/g, ""),
      bankName: acc.method === "bank" ? acc.bankName.trim() : "",
    };
    if (cleanAcc.name.length < 2) {
      setAccErr(t("Enter the account holder name.", "অ্যাকাউন্টের নাম লিখুন।"));
      return;
    }
    if (cleanAcc.method === "bank" ? !/^\d{8,20}$/.test(cleanAcc.number) : !PA.isValidBdMobile(cleanAcc.number)) {
      setAccErr(
        cleanAcc.method === "bank"
          ? t("Enter a valid bank account number (8–20 digits).", "সঠিক ব্যাংক অ্যাকাউন্ট নম্বর দিন (৮–২০ সংখ্যা)।")
          : t("Enter a valid mobile banking number.", "সঠিক মোবাইল ব্যাংকিং নম্বর দিন।"),
      );
      return;
    }
    if (cleanAcc.method === "bank" && cleanAcc.bankName.length < 2) {
      setAccErr(t("Enter the bank name.", "ব্যাংকের নাম লিখুন।"));
      return;
    }
    setAccBusy(true);
    const r = await PA.partnerApi<{ ok: true; application: PA.PartnerApplication }>("/v1/partner/account", {
      method: "PUT",
      body: { account: cleanAcc },
      token: session.token,
    });
    setAccBusy(false);
    if (!r.ok || !r.data) {
      setAccErr(
        r.error === "invalid_account" && r.issues && r.issues.length
          ? r.issues.map((it) => PA.issueText(it, locale)).join(" · ")
          : PA.partnerErrText(r.error, locale),
      );
      return;
    }
    const updated = r.data.application;
    setMe((prev) => (prev ? { ...prev, application: updated } : prev));
    setAccMsg(t("Payout account updated.", "পেআউট অ্যাকাউন্ট আপডেট হয়েছে।"));
  };

  /* ----------------------------- products --------------------------- */
  const openNewProduct = () => {
    setProd({ id: null, name: "", nameBn: "", category: "", price: "", unit: "", stock: "", description: "", image: "", preview: "" });
    setProdErr("");
    setProdMsg("");
    setDelId("");
    setProdOpen(true);
  };

  const openEditProduct = (p: PA.PartnerProduct) => {
    setProd({
      id: p.id,
      name: p.name || "",
      nameBn: p.nameBn || "",
      category: p.category || "",
      price: String(p.price ?? ""),
      unit: p.unit || "",
      stock: p.stock === null || p.stock === undefined ? "" : String(p.stock),
      description: p.description || "",
      image: p.image || "",
      preview: "",
    });
    setProdErr("");
    setProdMsg("");
    setDelId("");
    setProdOpen(true);
  };

  const onPickProductImage = async (file: File) => {
    if (prodUploading) return;
    setProdErr("");
    setProdUploading(true);
    const res = await PA.uploadPartnerPhoto(file);
    setProdUploading(false);
    if (!res.ok) {
      setProdErr(PA.partnerErrText(res.error, locale));
      return;
    }
    setProd((prev) => ({ ...prev, image: res.id, preview: res.dataUrl }));
  };

  const saveProduct = async () => {
    if (prodBusy || !session) return;
    if (prodUploading) {
      setProdErr(t("Wait until the photo finishes uploading.", "ছবি আপলোড শেষ হওয়া পর্যন্ত অপেক্ষা করুন।"));
      return;
    }
    if (prod.name.trim().length < 2) {
      setProdErr(t("Enter the product name.", "পণ্যের নাম লিখুন।"));
      return;
    }
    if (!prod.category) {
      setProdErr(t("Choose a category.", "ক্যাটাগরি বেছে নিন।"));
      return;
    }
    const priceNum = Number(prod.price);
    if (!Number.isInteger(priceNum) || priceNum < 1 || priceNum > 1000000) {
      setProdErr(t("Enter a valid price (whole number, ৳1–৳10,00,000).", "সঠিক দাম লিখুন (পূর্ণসংখ্যা, ১–১০,০০,০০০ টাকা)।"));
      return;
    }
    const stockNum = prod.stock.trim() === "" ? null : Number(prod.stock);
    if (stockNum !== null && (!Number.isInteger(stockNum) || stockNum < 0 || stockNum > 1000000)) {
      setProdErr(t("Stock must be a whole number from 0 to 10,00,000 or left empty.", "স্টক ০ থেকে ১০,০০,০০০ এর মধ্যে পূর্ণসংখ্যা দিন অথবা খালি রাখুন।"));
      return;
    }
    const image = prod.image.trim();
    if (!image || !VALID_IMG.test(image)) {
      setProdErr(t("Upload a product photo or paste a meerafoodi.xyz/img/... library URL.", "পণ্যের ছবি আপলোড করুন অথবা meerafoodi.xyz/img/... লাইব্রেরি URL দিন।"));
      return;
    }
    setProdBusy(true);
    setProdErr("");
    const body = {
      name: prod.name.trim(),
      nameBn: prod.nameBn.trim(),
      category: prod.category,
      price: priceNum,
      unit: prod.unit.trim(),
      stock: stockNum,
      description: prod.description.trim(),
      image,
    };
    const path = prod.id ? `/v1/partner/products/${encodeURIComponent(prod.id)}` : "/v1/partner/products";
    const r = await PA.partnerApi<{ ok: true; product: PA.PartnerProduct }>(path, {
      method: prod.id ? "PUT" : "POST",
      body,
      token: session.token,
      timeoutMs: 20000,
    });
    setProdBusy(false);
    if (!r.ok || !r.data) {
      setProdErr(
        r.error === "invalid_product" && r.issues && r.issues.length
          ? r.issues.map((it) => PA.issueText(it, locale)).join(" · ")
          : PA.partnerErrText(r.error, locale),
      );
      return;
    }
    setProdOpen(false);
    setProdErr("");
    setProdMsg(t("Product saved and sent to admin moderation.", "পণ্য সেভ হয়েছে — অ্যাডমিন মডারেশনে গেছে।"));
    setRefreshKey((k) => k + 1);
  };

  const deleteProduct = async (id: string) => {
    if (delId !== id) {
      setDelId(id);
      setProdErr("");
      setProdMsg("");
      return;
    }
    if (!session) return;
    setDelId("");
    const r = await PA.partnerApi<{ ok: true; deleted: string }>(`/v1/partner/products/${encodeURIComponent(id)}`, {
      method: "DELETE",
      token: session.token,
    });
    if (!r.ok) {
      setProdErr(PA.partnerErrText(r.error, locale));
      return;
    }
    setProdErr("");
    setProdMsg(t("Product deleted.", "পণ্য মুছে ফেলা হয়েছে।"));
    setRefreshKey((k) => k + 1);
  };

  /* ------------------------------ render ---------------------------- */
  const head = (
    <div className="page-head">
      <div>
        <div className="eyebrow">{t("Partner platform", "পার্টনার প্ল্যাটফর্ম")}</div>
        <h1>{isMerchant ? t("Merchant portal", "মার্চেন্ট পোর্টাল") : t("Rider portal", "রাইডার পোর্টাল")}</h1>
        <p>
          {isMerchant
            ? t("Apply to bring your shop online, add products with photos and track approval, payout account and earnings.", "নিজের দোকান অনলাইনে আনতে আবেদন করুন, ছবিসহ পণ্য যোগ করুন এবং অনুমোদন, পেআউট অ্যাকাউন্ট ও আয়ের হিসাব দেখুন।")
            : t("Apply to ride and deliver with Meera Foodi — see commission upfront, track approval, payout account and earnings.", "Meera Foodi-র সঙ্গে রাইড ও ডেলিভারির জন্য আবেদন করুন — আগেই কমিশন দেখুন, অনুমোদন, পেআউট অ্যাকাউন্ট ও আয়ের হিসাব দেখুন।")}
        </p>
      </div>
      <div className="row-wrap">
        <Link href={isMerchant ? "/rider/" : "/merchant/"} className="btn btn-sm">
          {isMerchant ? "🏍️ " + t("Rider portal", "রাইডার পোর্টাল") : "🏪 " + t("Merchant portal", "মার্চেন্ট পোর্টাল")}
        </Link>
        <Link href="/catalogue/" className="btn btn-sm">
          🛍️ {t("Product catalogue", "পণ্যের ক্যাটালগ")}
        </Link>
      </div>
    </div>
  );

  let body: React.ReactNode = null;

  if (!sessionReady) {
    body = (
      <div className="card">
        <p className="muted">{t("Loading partner portal…", "পার্টনার পোর্টাল লোড হচ্ছে…")}</p>
      </div>
    );
  } else if (session && editing && view === "form") {
    /* ----------------------------- EDIT FORM ------------------------ */
    body = (
      <form className="stack" onSubmit={submitForm} noValidate>
        <div className="card">
          <div className="row-between" style={{ alignItems: "flex-start" }}>
            <div>
              <h2>{t("Correct and resubmit your application", "তথ্য ঠিক করে আবার জমা দিন")}</h2>
              {me ? <p className="hint">#{me.application.id}</p> : null}
            </div>
            {me ? <StatusBadge status={me.application.status} locale={locale} /> : null}
          </div>
          {me && me.application.reviewNote ? (
            <div className="alert alert-info mt-2">
              <Info size={16} aria-hidden />
              <span>
                <b>{t("Review note: ", "রিভিউ নোট: ")}</b>
                {me.application.reviewNote}
              </span>
            </div>
          ) : null}
          {me && me.application.issues.length ? (
            <div className="alert alert-danger mt-2">
              <AlertTriangle size={16} aria-hidden />
              <div>
                <b>{t("What to fix:", "যা ঠিক করতে হবে:")}</b>
                <ul className="pp-issue-list">
                  {me.application.issues.map((it, i) => (
                    <li key={`${it.field}-${i}`}>{PA.issueText(it, locale)}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
          <button type="button" className="btn btn-sm mt-2" onClick={cancelForm}>
            ← {t("Back to portal", "পোর্টালে ফিরুন")}
          </button>
        </div>
        {formSections()}
      </form>
    );
  } else if (session && me) {
    /* ----------------------------- PORTAL --------------------------- */
    const app = me.application;
    const d = (app.data || {}) as Record<string, unknown>;
    const appAcc = (d.account || {}) as Partial<PA.PartnerAccount>;
    const snap = app.feesSnapshot || feesSafe || PA.FALLBACK_FEES;
    const products = me.products || [];
    const canResubmit = app.status === "needs_info" || app.status === "rejected";

    const notices = (
      <>
        {signedOut ? (
          <div className="alert alert-info">
            <CheckCircle2 size={16} aria-hidden />
            <span>{t("You exited the partner portal on this device. Restore it any time with your application number and phone.", "এই ডিভাইসে পার্টনার পোর্টাল বন্ধ করা হয়েছে। আবেদন নম্বর ও ফোন দিয়ে যেকোনো সময় আবার খুলতে পারবেন।")}</span>
          </div>
        ) : null}
        {submitted ? (
          <div className={`alert ${submitted.status === "pending_review" ? "alert-info" : "alert-warn"}`}>
            {submitted.status === "pending_review" ? <CheckCircle2 size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />}
            <div>
              <b>
                {submitted.status === "pending_review"
                  ? t(`Application #${submitted.id} submitted!`, `আবেদন #${submitted.id} জমা হয়েছে!`)
                  : t(`Application #${submitted.id} needs more information`, `আবেদন #${submitted.id} — আরও তথ্য দরকার`)}
              </b>
              <div className="small mt-1" style={{ lineHeight: 1.6 }}>
                {submitted.status === "pending_review"
                  ? t("Automatic checks passed. The Meera Foodi team will approve or decide within 24 hours. The selfie face check is done manually by our team.", "স্বয়ংক্রিয় যাচাই পাস হয়েছে। Meera Foodi টিম ২৪ ঘণ্টার মধ্যে অনুমোদন বা সিদ্ধান্ত জানাবে। সেলফি ফেস যাচাই আমাদের টিম ম্যানুয়ালি করবে।")
                  : t("See the issues below, correct them and resubmit.", "নিচের তালিকা দেখে ঠিক করে আবার জমা দিন।")}
              </div>
            </div>
          </div>
        ) : null}
      </>
    );

    /* ----------------------------- status card --------------------------- */
    const statusCard = (
      <div className="card">
          <div className="row-between" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
            <div>
              <div className="eyebrow">{isMerchant ? t("Merchant partner", "দোকানদার পার্টনার") : t("Rider partner", "রাইডার পার্টনার")}</div>
              <h2 style={{ fontFamily: "var(--font-display)" }}>#{app.id}</h2>
            </div>
            <StatusBadge status={app.status} locale={locale} />
          </div>
          <div className="pp-kv mt-2">
            <div>
              <span>{t("Submitted", "জমা দেওয়ার সময়")}</span>
              <b>{PA.partnerWhen(app.submittedAt, locale)}</b>
            </div>
            {app.status === "pending_review" && app.reviewDueAt ? (
              <div>
                <span>{t("24-hour review deadline", "২৪ ঘণ্টার সময়সীমা")}</span>
                <b>{PA.partnerWhen(app.reviewDueAt, locale)}</b>
              </div>
            ) : null}
            <div>
              <span>{t("Automatic check", "স্বয়ংক্রিয় যাচাই")}</span>
              <b>{app.autoVerified ? t("Passed", "পাস") : t("Issues need fixing", "তথ্য ঠিক করতে হবে")}</b>
            </div>
            <div>
              <span>{t("Face verification", "ফেস যাচাই")}</span>
              <b>
                {t("Manual review", "ম্যানুয়াল রিভিউ")}
                {typeof d.faceReadyAt === "string" && d.faceReadyAt ? ` · ${d.faceReadyAt.replace("T", " ")}` : ""}
              </b>
            </div>
          </div>
          {app.status === "pending_review" ? (
            <div className="alert alert-info mt-2">
              <Clock size={16} aria-hidden />
              <span className="small">{t("Your automatic checks passed — the Meera Foodi team will approve or decide within 24 hours.", "আপনার স্বয়ংক্রিয় যাচাই পাস হয়েছে — Meera Foodi টিম ২৪ ঘণ্টার মধ্যে অনুমোদন বা সিদ্ধান্ত জানাবে।")}</span>
            </div>
          ) : null}
          {app.status === "approved" ? (
            <div className="alert mt-2 pp-alert-ok">
              <CheckCircle2 size={16} aria-hidden />
              <span className="small">
                {isMerchant
                  ? t("Congratulations! Your shop is approved. Manage your payout account, earnings and products from the app sections — new or edited products go to admin moderation before appearing in the public catalogue.", "অভিনন্দন! আপনার দোকান অনুমোদিত হয়েছে। অ্যাপের সেকশন থেকে পেআউট অ্যাকাউন্ট, আয় ও পণ্য সামলান — নতুন বা সম্পাদিত পণ্য অ্যাডমিন মডারেশনের পর পাবলিক ক্যাটালগে দেখা যায়।")
                  : t("Congratulations! You are approved. Manage your payout account, earnings and products below.", "অভিনন্দন! আপনি অনুমোদিত হয়েছেন। নিচে পেআউট অ্যাকাউন্ট, আয়ের হিসাব ও পণ্য দেখুন।")}
              </span>
            </div>
          ) : null}
          {app.reviewNote ? (
            <div className="alert alert-info mt-2">
              <Info size={16} aria-hidden />
              <span className="small">
                <b>{t("Team note: ", "টিমের নোট: ")}</b>
                {app.reviewNote}
              </span>
            </div>
          ) : null}
          {app.issues.length ? (
            <div className="alert alert-danger mt-2">
              <AlertTriangle size={16} aria-hidden />
              <div className="small">
                <b>{t("To fix:", "যা ঠিক করতে হবে:")}</b>
                <ul className="pp-issue-list">
                  {app.issues.map((it, i) => (
                    <li key={`${it.field}-${i}`}>{PA.issueText(it, locale)}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
          {canResubmit ? (
            <button type="button" className="btn btn-primary btn-block mt-2" onClick={startEdit}>
              <Pencil size={16} aria-hidden /> {t("Correct & resubmit", "তথ্য ঠিক করে আবার জমা দিন")}
            </button>
          ) : null}
          <div className="row-wrap mt-2">
            <button type="button" className="btn btn-sm" onClick={refreshAll} disabled={meLoading || earnLoading}>
              <RefreshCw size={15} aria-hidden /> {meLoading || earnLoading ? t("Refreshing…", "রিফ্রেশ হচ্ছে…") : t("Refresh", "রিফ্রেশ")}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={exitPortal}>
              <LogOut size={15} aria-hidden /> {t("Exit portal", "পোর্টাল থেকে বেরোন")}
            </button>
          </div>
        </div>
    );

    /* --------------------------- payout account -------------------------- */
    const payoutAccountCard = (
      <div className="card">
          <h3>
            <Wallet size={18} aria-hidden style={{ display: "inline", verticalAlign: "-3px", marginRight: 6 }} />
            {t("Payout account", "পেআউট অ্যাকাউন্ট")}
          </h3>
          <div className="pp-kv mt-2">
            <div>
              <span>{t("Current method", "বর্তমান পদ্ধতি")}</span>
              <b>{String(appAcc.method || "").toUpperCase()}</b>
            </div>
            <div>
              <span>{t("Name", "নাম")}</span>
              <b>{String(appAcc.name || "")}</b>
            </div>
            <div>
              <span>{t("Number", "নম্বর")}</span>
              <b>{String(appAcc.number || "")}</b>
            </div>
            {appAcc.bankName ? (
              <div>
                <span>{t("Bank", "ব্যাংক")}</span>
                <b>{appAcc.bankName}</b>
              </div>
            ) : null}
          </div>
          <div className="pp-divider" />
          <div className="label">{t("Change payout account", "পেআউট অ্যাকাউন্ট বদলান")}</div>
          <div className="chips mt-1">
            {ACCOUNTS.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`chip${acc.method === a.id ? " active" : ""}`}
                aria-pressed={acc.method === a.id}
                onClick={() => {
                  setAcc((prev) => ({ ...prev, method: a.id }));
                  setAccErr("");
                  setAccMsg("");
                }}
              >
                {pick(locale, a.en, a.bn)}
              </button>
            ))}
          </div>
          <div className="form-grid mt-2">
            <div className="field">
              <label htmlFor="pp-acc-name">{t("Account holder name", "অ্যাকাউন্টের নাম")}</label>
              <input
                id="pp-acc-name"
                className="input"
                value={acc.name}
                maxLength={60}
                onChange={(e) => {
                  setAcc((prev) => ({ ...prev, name: e.target.value }));
                  setAccErr("");
                  setAccMsg("");
                }}
              />
            </div>
            {acc.method === "bank" ? (
              <div className="field">
                <label htmlFor="pp-acc-bank">{t("Bank name", "ব্যাংকের নাম")}</label>
                <input
                  id="pp-acc-bank"
                  className="input"
                  value={acc.bankName}
                  maxLength={60}
                  onChange={(e) => {
                    setAcc((prev) => ({ ...prev, bankName: e.target.value }));
                    setAccErr("");
                    setAccMsg("");
                  }}
                />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="pp-acc-number">{acc.method === "bank" ? t("Bank account number", "ব্যাংক অ্যাকাউন্ট নম্বর") : t("Mobile banking number", "মোবাইল ব্যাংকিং নম্বর")}</label>
              <input
                id="pp-acc-number"
                className="input"
                inputMode="numeric"
                value={acc.number}
                maxLength={20}
                onChange={(e) => {
                  setAcc((prev) => ({ ...prev, number: e.target.value.replace(/[^\d\s-]/g, "") }));
                  setAccErr("");
                  setAccMsg("");
                }}
              />
            </div>
          </div>
          {accErr ? (
            <div className="alert alert-danger mt-2" role="alert">
              <AlertTriangle size={16} aria-hidden />
              <span>{accErr}</span>
            </div>
          ) : null}
          {accMsg ? (
            <div className="alert mt-2 pp-alert-ok" role="status">
              <CheckCircle2 size={16} aria-hidden />
              <span>{accMsg}</span>
            </div>
          ) : null}
          <button type="button" className="btn btn-primary mt-2" onClick={saveAccount} disabled={accBusy}>
            {accBusy ? <LoaderCircle size={16} className="pp-spin" aria-hidden /> : <CheckCircle2 size={16} aria-hidden />} {accBusy ? t("Saving…", "সেভ হচ্ছে…") : t("Save payout account", "পেআউট অ্যাকাউন্ট সেভ করুন")}
          </button>
        </div>
    );

    /* ---------------------------- fee snapshot --------------------------- */
    const feeSnapCard = (
      <div className="card">
          <h3>
            <ShieldCheck size={18} aria-hidden style={{ display: "inline", verticalAlign: "-3px", marginRight: 6 }} />
            {t("Commission & fees at the time of your application", "আপনার আবেদনের সময়ের কমিশন ও চার্জ")}
          </h3>
          <div className="mt-2">
            <FeeRows kind={kind} fees={snap} locale={locale} />
          </div>
        </div>
    );

    /* ------------------------------ earnings ----------------------------- */
    const earningsCard = (
      <div className="card">
          <div className="row-between" style={{ alignItems: "flex-start" }}>
            <div>
              <h3>
                <Wallet size={18} aria-hidden style={{ display: "inline", verticalAlign: "-3px", marginRight: 6 }} />
                {t("Earnings & ledger", "আয় ও লেজার")}
              </h3>
              <p className="hint">{t("Every earning, commission, fee and payout recorded by the Meera Foodi team appears here.", "Meera Foodi টিমের লিপিবদ্ধ প্রতিটি আয়, কমিশন, ফি ও পেআউট এখানে দেখা যায়।")}</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => (token ? void loadEarnings(token) : undefined)} disabled={earnLoading}>
              <RefreshCw size={15} aria-hidden /> {earnLoading ? t("Loading…", "আনা হচ্ছে…") : t("Refresh", "রিফ্রেশ")}
            </button>
          </div>
          {earnErr ? (
            <div className="alert alert-danger mt-2">
              <AlertTriangle size={16} aria-hidden />
              <span>{PA.partnerErrText(earnErr, locale)}</span>
            </div>
          ) : null}
          <div className="pp-bal mt-2">
            <span>{t("Current balance", "বর্তমান ব্যালেন্স")}</span>
            <b>{PA.partnerMoney(earnings ? earnings.balance : me.ledgerBalance, locale)}</b>
          </div>
          {!earnings || (earnLoading && !earnings) ? (
            <p className="muted small mt-2">{t("Loading earnings…", "আরের হিসাব আনা হচ্ছে…")}</p>
          ) : earnings.entries.length === 0 ? (
            <p className="hint mt-2" style={{ lineHeight: 1.6 }}>
              {t("No transactions yet. Order/ride earnings and payouts will appear here once recorded by our team.", "এখনো কোনো লেনদেন নেই। অর্ডার/রাইডের আয় ও পেআউট আমাদের টিম লিপিবদ্ধ করলে এখানে দেখা যাবে।")}
            </p>
          ) : (
            <div className="pp-led">
              {earnings.entries.map((e) => {
                const pos = Number(e.amount) >= 0;
                return (
                  <div className="pp-led-row" key={e.id}>
                    <div className="grow">
                      <div className="pp-led-title">{e.title || e.type}</div>
                      <div className="hint">{[PA.partnerWhen(e.at, locale), e.type, e.ref].filter(Boolean).join(" · ")}</div>
                    </div>
                    <b className={pos ? "pp-pos" : "pp-neg"}>
                      {pos ? "+" : "−"}
                      {PA.partnerMoney(Math.abs(Number(e.amount) || 0), locale)}
                    </b>
                  </div>
                );
              })}
            </div>
          )}
        </div>
    );

    const riderPayoutsCard = !isMerchant && app.status === "approved" && token ? (
      <PartnerPayoutsCard
        token={token}
        locale={locale}
        t={t}
        onRequested={() => {
          if (token) void loadEarnings(token);
          setRefreshKey((k) => k + 1);
        }}
      />
    ) : null;

    /* --------------------------- products (merchant) --------------------- */
    const productsCard = (
      <div className="card">
            <div className="row-between" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
              <div>
                <h3>
                  <Store size={18} aria-hidden style={{ display: "inline", verticalAlign: "-3px", marginRight: 6 }} />
                  {t(`My shop products (${products.length})`, `আমার দোকানের পণ্য (${products.length})`)}
                </h3>
                <p className="hint">
                  {t(
                    "Add or edit products with your own uploaded photo or a library image URL (https://meerafoodi.xyz/img/...). Saved products go to admin moderation; approved ones appear in the public catalogue at meerafoodi.xyz/catalogue.",
                    "নিজের তোলা ছবি অথবা লাইব্রেরি ছবির URL (https://meerafoodi.xyz/img/...) দিয়ে পণ্য যোগ বা সম্পাদনা করুন। সেভ করা পণ্য অ্যাডমিন মডারেশনে যায়; অনুমোদিত পণ্য meerafoodi.xyz/catalogue পাবলিক ক্যাটালগে দেখা যায়।",
                  )}
                </p>
              </div>
              {app.status === "approved" && !prodOpen ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={openNewProduct}>
                  <Plus size={15} aria-hidden /> {t("New product", "নতুন পণ্য")}
                </button>
              ) : null}
            </div>

            {app.status !== "approved" ? (
              <div className="alert alert-info mt-2">
                <Info size={16} aria-hidden />
                <span>{t("Products can be added here once the admin approves your shop.", "অ্যাডমিন আপনার দোকান অনুমোদন করলে এখানে পণ্য যোগ করা যাবে।")}</span>
              </div>
            ) : null}

            {prodMsg && !prodOpen ? (
              <div className="alert mt-2 pp-alert-ok" role="status">
                <CheckCircle2 size={16} aria-hidden />
                <span>{prodMsg}</span>
              </div>
            ) : null}
            {prodErr && !prodOpen ? (
              <div className="alert alert-danger mt-2" role="alert">
                <AlertTriangle size={16} aria-hidden />
                <span>{prodErr}</span>
              </div>
            ) : null}

            {prodOpen ? (
              <div className="pp-prod-form mt-2">
                <div className="row-between">
                  <h4>{prod.id ? t("Edit product", "পণ্য সম্পাদনা") : t("New product", "নতুন পণ্য")}</h4>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    aria-label={t("Close editor", "এডিটর বন্ধ করুন")}
                    onClick={() => {
                      setProdOpen(false);
                      setProdErr("");
                    }}
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
                <div className="form-grid mt-2">
                  <div className="field">
                    <label htmlFor="pp-prod-name">{t("Product name (English/Bangla)", "পণ্যের নাম (বাংলা/ইংরেজি)")} *</label>
                    <input
                      id="pp-prod-name"
                      className="input"
                      value={prod.name}
                      maxLength={80}
                      placeholder={t("e.g. Remote control car", "যেমন: রিমোট কন্ট্রোল কার")}
                      onChange={(e) => {
                        setProd((p) => ({ ...p, name: e.target.value }));
                        setProdErr("");
                      }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="pp-prod-namebn">{t("Bangla name (optional)", "বাংলা নাম (ঐচ্ছিক)")}</label>
                    <input
                      id="pp-prod-namebn"
                      className="input"
                      value={prod.nameBn}
                      maxLength={80}
                      placeholder="খেলনা গাড়ি"
                      onChange={(e) => setProd((p) => ({ ...p, nameBn: e.target.value }))}
                    />
                  </div>
                  <div className="field span-2">
                    <span className="label">{t("Category", "ক্যাটাগরি")} *</span>
                    <div className="chips">
                      {cats.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`chip${prod.category === c.id ? " active" : ""}`}
                          aria-pressed={prod.category === c.id}
                          onClick={() => {
                            setProd((p) => ({ ...p, category: c.id }));
                            setProdErr("");
                          }}
                        >
                          {pick(locale, c.nameEn, c.nameBn)} ({PA.partnerPct(c.pct, locale)})
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="pp-prod-price">{t("Price (৳)", "দাম (৳)")} *</label>
                    <input
                      id="pp-prod-price"
                      className="input"
                      inputMode="numeric"
                      value={prod.price}
                      maxLength={8}
                      placeholder="450"
                      onChange={(e) => {
                        setProd((p) => ({ ...p, price: e.target.value.replace(/[^\d]/g, "") }));
                        setProdErr("");
                      }}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="pp-prod-unit">{t("Unit (optional)", "ইউনিট (ঐচ্ছিক)")}</label>
                    <input
                      id="pp-prod-unit"
                      className="input"
                      value={prod.unit}
                      maxLength={20}
                      placeholder={t("pcs / kg", "পিস / কেজি")}
                      onChange={(e) => setProd((p) => ({ ...p, unit: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="pp-prod-stock">{t("Stock (optional)", "স্টক (ঐচ্ছিক)")}</label>
                    <input
                      id="pp-prod-stock"
                      className="input"
                      inputMode="numeric"
                      value={prod.stock}
                      maxLength={7}
                      placeholder="10"
                      onChange={(e) => {
                        setProd((p) => ({ ...p, stock: e.target.value.replace(/[^\d]/g, "") }));
                        setProdErr("");
                      }}
                    />
                  </div>
                  <div className="field span-2">
                    <label htmlFor="pp-prod-desc">{t("Description (optional)", "বিবরণ (ঐচ্ছিক)")}</label>
                    <textarea
                      id="pp-prod-desc"
                      className="textarea"
                      value={prod.description}
                      maxLength={500}
                      placeholder={t("Features, size, warranty…", "পণ্যের বৈশিষ্ট্য, সাইজ, ওয়ারেন্টি…")}
                      onChange={(e) => setProd((p) => ({ ...p, description: e.target.value }))}
                    />
                  </div>
                  <div className="field span-2">
                    <span className="label">{t("Product image", "পণ্যের ছবি")} *</span>
                    <div className="pp-prod-img-row">
                      <div className="pp-up pp-prod-img">
                        <label className={`pp-up-box${prod.image ? " has" : ""}`}>
                          {prodUploading ? (
                            <span className="pp-up-busy">
                              <LoaderCircle size={18} className="pp-spin" aria-hidden /> {t("Uploading…", "আপলোড হচ্ছে…")}
                            </span>
                          ) : prod.preview || PA.productImageUrl(prod.image) ? (
                            <>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={prod.preview || PA.productImageUrl(prod.image)} alt={t("Product image", "পণ্যের ছবি")} />
                              <span className="pp-up-ok">
                                <CheckCircle2 size={14} aria-hidden />
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="pp-up-ic">
                                <Camera size={20} aria-hidden />
                              </span>
                              <span>{t("Upload photo", "ছবি আপলোড করুন")}</span>
                            </>
                          )}
                          <input
                            ref={prodFileRef}
                            className="pp-file"
                            type="file"
                            accept="image/*"
                            disabled={prodUploading}
                            aria-label={t("Upload product image", "পণ্যের ছবি আপলোড")}
                            onChange={(e) => {
                              const f = e.target.files && e.target.files[0];
                              const input = e.target;
                              if (f) void onPickProductImage(f);
                              input.value = "";
                            }}
                          />
                        </label>
                        {prod.image ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setProd((p) => ({ ...p, image: "", preview: "" }));
                              setProdErr("");
                            }}
                          >
                            {t("Remove image", "ছবি সরান")}
                          </button>
                        ) : null}
                      </div>
                      <div className="grow">
                        <p className="hint" style={{ marginBottom: 6, lineHeight: 1.55 }}>
                          {t("Or paste an internet library image URL starting with https://meerafoodi.xyz/img/ — e.g.", "অথবা ইন্টারনেট লাইব্রেরির ছবি URL দিন (https://meerafoodi.xyz/img/...) — যেমন:")}{" "}
                          <code>https://meerafoodi.xyz/img/products/baby.jpg</code>
                        </p>
                        <input
                          className="input"
                          value={/^https:\/\//.test(prod.image) ? prod.image : ""}
                          maxLength={300}
                          inputMode="url"
                          aria-label={t("Image library URL", "ছবির লাইব্রেরি URL")}
                          placeholder={IMG_LIB_PREFIX + "products/…"}
                          onChange={(e) => {
                            const v = e.target.value.trim();
                            setProd((p) => ({ ...p, image: v, preview: isLibraryUrl(v) ? v : "" }));
                            setProdErr("");
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                {prodErr ? (
                  <div className="alert alert-danger mt-2" role="alert">
                    <AlertTriangle size={16} aria-hidden />
                    <span>{prodErr}</span>
                  </div>
                ) : null}
                <div className="row-wrap mt-2">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setProdOpen(false);
                      setProdErr("");
                    }}
                    disabled={prodBusy}
                  >
                    {t("Cancel", "বাতিল")}
                  </button>
                  <button type="button" className="btn btn-primary" onClick={saveProduct} disabled={prodBusy || prodUploading}>
                    {prodBusy ? <LoaderCircle size={16} className="pp-spin" aria-hidden /> : <CheckCircle2 size={16} aria-hidden />}{" "}
                    {prodBusy ? t("Saving…", "সেভ হচ্ছে…") : t("Save product", "সেভ করুন")}
                  </button>
                </div>
              </div>
            ) : null}

            {app.status === "approved" && products.length === 0 && !prodOpen ? (
              <p className="hint mt-2" style={{ lineHeight: 1.6 }}>
                {t("No products yet. Tap “New product” to add your first item.", "এখনো কোনো পণ্য নেই। “নতুন পণ্য” চেপে প্রথম পণ্য যোগ করুন।")}
              </p>
            ) : null}

            {products.length ? (
              <div className="pp-pgrid">
                {products.map((p) => {
                  const badgeCls = p.status === "approved" ? "badge-green" : p.status === "rejected" ? "badge-red" : "badge-amber";
                  const badgeText = p.status === "approved" ? t("Approved", "অনুমোদিত") : p.status === "rejected" ? t("Rejected", "প্রত্যাখ্যাত") : t("In moderation", "মডারেশনে");
                  const outOfStock = p.stock !== null && p.stock !== undefined && Number(p.stock) <= 0;
                  return (
                    <article className="pp-pcard" key={p.id}>
                      <div className="pp-pcard-media">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.imageUrl} alt={p.name} loading="lazy" />
                        <span className={`badge pp-pcard-badge ${badgeCls}`}>{badgeText}</span>
                      </div>
                      <div className="pp-pcard-body">
                        <div className="pp-pcard-price">
                          {PA.partnerMoney(p.price, locale)}
                          {p.unit ? <small> / {p.unit}</small> : null}
                        </div>
                        <h4 className="pp-pcard-name">{p.name}</h4>
                        {p.nameBn ? <div className="pp-pcard-bn">{p.nameBn}</div> : null}
                        <div className="pp-pcard-meta">
                          <span>{catName(p.category)}</span>
                          {p.stock !== null && p.stock !== undefined ? (
                            <span className={outOfStock ? "pp-pcard-out" : ""}>
                              {t("Stock", "স্টক")}: {p.stock}
                            </span>
                          ) : null}
                        </div>
                        {p.status === "rejected" && p.rejectReason ? (
                          <div className="error-text pp-pcard-err">
                            {t("Reason: ", "কারণ: ")}
                            {p.rejectReason}
                          </div>
                        ) : null}
                        <div className="pp-pcard-actions">
                          <button type="button" className="btn btn-sm" onClick={() => openEditProduct(p)}>
                            <Pencil size={14} aria-hidden /> {t("Edit", "সম্পাদনা")}
                          </button>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => void deleteProduct(p.id)}>
                            <Trash2 size={14} aria-hidden /> {delId === p.id ? t("Tap again to confirm", "নিশ্চিত করতে আবার চাপুন") : t("Delete", "মুছুন")}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : null}
          </div>
    );

    /* -------------------- merchant app shell (sections) ------------------ */
    if (isMerchant) {
      const visible = MERCHANT_SECTIONS.filter((s) => !s.needsApproved || app.status === "approved");
      const active: MerchantSection = visible.some((s) => s.id === mSection) ? mSection : "dashboard";
      const shopName = typeof d.shopName === "string" ? d.shopName : "";

      const statusAlert =
        app.status === "pending_review" ? (
          <div className="alert alert-info mt-2">
            <Clock size={16} aria-hidden />
            <span className="small">{t("Automatic checks passed — the Meera Foodi team will approve or decide within 24 hours.", "স্বয়ংক্রিয় যাচাই পাস হয়েছে — Meera Foodi টিম ২৪ ঘণ্টার মধ্যে অনুমোদন বা সিদ্ধান্ত জানাবে।")}</span>
          </div>
        ) : app.status === "approved" ? (
          <div className="alert mt-2 pp-alert-ok">
            <CheckCircle2 size={16} aria-hidden />
            <span className="small">{t("Your shop is live. Take orders, manage products and watch your earnings from the menu.", "আপনার দোকান চালু আছে। মেনু থেকে অর্ডার নিন, পণ্য সামলান ও আয় দেখুন।")}</span>
          </div>
        ) : app.status === "needs_info" ? (
          <div className="alert alert-danger mt-2">
            <AlertTriangle size={16} aria-hidden />
            <span className="small">{t("Some information needs fixing — open the Application section, review the issues and resubmit.", "কিছু তথ্য ঠিক করতে হবে — আবেদন সেকশনে গিয়ে সমস্যাগুলো দেখে আবার জমা দিন।")}</span>
          </div>
        ) : (
          <div className="alert alert-danger mt-2">
            <AlertTriangle size={16} aria-hidden />
            <span className="small">{t("Application rejected — check the reason in the Application section, then correct and resubmit.", "আবেদন প্রত্যাখ্যাত — আবেদন সেকশনে কারণ দেখুন, ঠিক করে আবার জমা দিন।")}</span>
          </div>
        );

      const dashboardStatus = (
        <div className="card">
          <div className="row-between" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
            <div>
              <div className="eyebrow">{t("Merchant partner", "দোকানদার পার্টনার")}</div>
              <h2 style={{ fontFamily: "var(--font-display)" }}>#{app.id}</h2>
              {shopName ? <p className="hint">{shopName}</p> : null}
            </div>
            <StatusBadge status={app.status} locale={locale} />
          </div>
          {statusAlert}
          <div className="row-wrap mt-2">
            <button type="button" className="btn btn-sm" onClick={() => setMSection("application")}>
              <FileText size={15} aria-hidden /> {t("Application details", "আবেদনের বিস্তারিত")}
            </button>
            {canResubmit ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={startEdit}>
                <Pencil size={15} aria-hidden /> {t("Correct & resubmit", "তথ্য ঠিক করে আবার জমা দিন")}
              </button>
            ) : null}
          </div>
        </div>
      );

      const balanceCard = (
        <div className="card">
          <div className="row-between" style={{ alignItems: "flex-start" }}>
            <div>
              <div className="eyebrow">{t("Current balance", "বর্তমান ব্যালেন্স")}</div>
              <h2 style={{ fontFamily: "var(--font-display)" }}>{PA.partnerMoney(earnings ? earnings.balance : me.ledgerBalance, locale)}</h2>
              <p className="hint">{t("Every order earning, fee and payout is recorded by the Meera Foodi team.", "প্রতিটি অর্ডারের আয়, ফি ও পেআউট Meera Foodi টিম লিপিবদ্ধ করে।")}</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => setMSection("earnings")}>
              <Wallet size={15} aria-hidden /> {t("Earnings & payouts", "আয় ও পেআউট")} <ChevronRight size={15} aria-hidden />
            </button>
          </div>
        </div>
      );

      body = (
        <div className="mp-app">
          <aside className="mp-side">
            <div className="mp-brand">
              <span className="mp-brand-mark" aria-hidden>
                MF
              </span>
              <span>
                <b>Meera Foodi</b>
                <small>{t("Merchant app", "মার্চেন্ট অ্যাপ")}</small>
              </span>
            </div>
            <nav className="mp-nav" aria-label={t("Sections", "সেকশন")}>
              {visible.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`mp-nav-btn${active === s.id ? " on" : ""}`}
                  aria-current={active === s.id ? "page" : undefined}
                  onClick={() => setMSection(s.id)}
                >
                  {s.id === "dashboard" ? (
                    <LayoutDashboard size={18} aria-hidden />
                  ) : s.id === "orders" ? (
                    <ClipboardList size={18} aria-hidden />
                  ) : s.id === "products" ? (
                    <Package size={18} aria-hidden />
                  ) : s.id === "earnings" ? (
                    <Wallet size={18} aria-hidden />
                  ) : s.id === "insights" ? (
                    <BarChart3 size={18} aria-hidden />
                  ) : (
                    <FileText size={18} aria-hidden />
                  )}
                  <span>{t(s.en, s.bn)}</span>
                </button>
              ))}
            </nav>
            <div className="mp-side-foot">
              {nativeBridge ? (
                <button
                  type="button"
                  className="btn btn-sm mp-exit"
                  onClick={() => {
                    const bridge = (window as unknown as { AndroidMerchant?: { checkForUpdate?: () => void } }).AndroidMerchant;
                    bridge?.checkForUpdate?.();
                  }}
                >
                  <Smartphone size={15} aria-hidden /> {t("App update", "অ্যাপ আপডেট")}
                </button>
              ) : null}
              <button type="button" className="btn btn-sm mp-exit" onClick={exitPortal}>
                <LogOut size={15} aria-hidden /> {t("Exit", "বেরোন")}
              </button>
            </div>
          </aside>
          <div className="mp-main">
            <header className="mp-top">
              <div className="mp-top-title">
                <div className="eyebrow">{shopName || `#${app.id}`}</div>
                <h1>{t(SECTION_TITLE[active].en, SECTION_TITLE[active].bn)}</h1>
              </div>
              <div className="row-wrap">
                <StatusBadge status={app.status} locale={locale} />
                <button type="button" className="btn btn-sm" onClick={refreshAll} disabled={meLoading || earnLoading}>
                  <RefreshCw size={15} aria-hidden /> {meLoading || earnLoading ? t("Refreshing…", "রিফ্রেশ হচ্ছে…") : t("Refresh", "রিফ্রেশ")}
                </button>
                {nativeBridge ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const bridge = (window as unknown as { AndroidMerchant?: { checkForUpdate?: () => void } }).AndroidMerchant;
                      bridge?.checkForUpdate?.();
                    }}
                  >
                    <Smartphone size={15} aria-hidden /> {t("App update", "অ্যাপ আপডেট")}
                  </button>
                ) : null}
                <button type="button" className="btn btn-sm mp-exit-mobile" onClick={exitPortal}>
                  <LogOut size={15} aria-hidden /> {t("Exit", "বেরোন")}
                </button>
              </div>
            </header>
            <div className="mp-content">
              {active === "dashboard" || active === "application" ? notices : null}
              {active === "dashboard" ? dashboardStatus : null}
              {app.status === "approved" ? (
                <MerchantWorkspace
                  token={token}
                  locale={locale}
                  t={t}
                  show={active === "dashboard" ? "store" : active === "orders" ? "orders" : active === "insights" ? "insights" : "none"}
                />
              ) : null}
              {active === "dashboard" ? balanceCard : null}
              {active === "products" ? productsCard : null}
              {active === "earnings" ? (
                <>
                  {payoutAccountCard}
                  {earningsCard}
                  {app.status === "approved" ? (
                    <PartnerPayoutsCard
                      token={token}
                      locale={locale}
                      t={t}
                      onRequested={() => {
                        if (token) void loadEarnings(token);
                        setRefreshKey((k) => k + 1);
                      }}
                    />
                  ) : null}
                </>
              ) : null}
              {active === "application" ? (
                <>
                  {statusCard}
                  {feeSnapCard}
                </>
              ) : null}
            </div>
          </div>
        </div>
      );
    } else {
      /* ------------------------- rider stacked portal -------------------- */
      body = (
        <div className="stack">
          {notices}
          {statusCard}
          {app.status === "approved" ? <RiderDownload locale={locale} /> : null}
          {payoutAccountCard}
          {feeSnapCard}
          {earningsCard}
          {riderPayoutsCard}
        </div>
      );
    }
  } else if (session) {
    /* session exists but /me is loading or failed */
    if (meErr) {
      body = (
        <div className="card">
          <div className="alert alert-danger">
            <AlertTriangle size={16} aria-hidden />
            <span>{PA.partnerErrText(meErr, locale)}</span>
          </div>
          <div className="row-wrap mt-2">
            <button type="button" className="btn btn-primary" onClick={refreshAll}>
              <RefreshCw size={16} aria-hidden /> {t("Try again", "আবার চেষ্টা করুন")}
            </button>
            <button type="button" className="btn btn-ghost" onClick={exitPortal}>
              <LogOut size={16} aria-hidden /> {t("Exit portal", "পোর্টাল থেকে বেরোন")}
            </button>
          </div>
        </div>
      );
    } else {
      body = (
        <div className="card">
          <p className="muted">
            <LoaderCircle size={16} className="pp-spin" aria-hidden style={{ display: "inline", verticalAlign: "-3px", marginRight: 6 }} />
            {t("Loading your partner account…", "পার্টনার তথ্য আনা হচ্ছে…")}
          </p>
        </div>
      );
    }
  } else if (view === "restore") {
    /* ----------------------------- RESTORE -------------------------- */
    body = (
      <div className="card pp-narrow">
        <h2>{t("Restore your portal", "পোর্টালে ফিরে আসুন")}</h2>
        <p className="muted small mt-1" style={{ lineHeight: 1.65 }}>
          {t(
            "Enter the application number from your submission (e.g. R-AB12CD or M-AB12CD) and the phone number you applied with. If they match, the partner portal opens on this device.",
            "আগের আবেদনের নম্বর (যেমন R-AB12CD বা M-AB12CD) এবং সেই সময়ের ফোন নম্বর দিন। তথ্য মিললে এই ডিভাইসে পার্টনার পোর্টাল খুলে যাবে।",
          )}
        </p>
        <form className="mt-2 stack-sm" onSubmit={restoreSession} noValidate>
          <div className="field">
            <label htmlFor="pp-restore-id">{t("Application number", "আবেদন নম্বর")}</label>
            <input
              id="pp-restore-id"
              className="input"
              value={restore.id}
              maxLength={10}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="R-AB12CD"
              onChange={(e) => setRestore((r) => ({ ...r, id: e.target.value.toUpperCase(), err: "" }))}
            />
          </div>
          <div className="field">
            <label htmlFor="pp-restore-phone">{t("Registered phone number", "রেজিস্টার্ড ফোন নম্বর")}</label>
            <input
              id="pp-restore-phone"
              className="input"
              inputMode="tel"
              value={restore.phone}
              maxLength={16}
              autoComplete="tel"
              placeholder="01XXXXXXXXX"
              onChange={(e) => setRestore((r) => ({ ...r, phone: e.target.value.replace(/[^\d+]/g, ""), err: "" }))}
            />
          </div>
          {restore.err ? (
            <div className="alert alert-danger" role="alert">
              <AlertTriangle size={16} aria-hidden />
              <span>{restore.err}</span>
            </div>
          ) : null}
          <div className="row-wrap mt-1">
            <button type="submit" className="btn btn-primary btn-lg" disabled={restore.busy}>
              {restore.busy ? <LoaderCircle size={16} className="pp-spin" aria-hidden /> : <ArrowRight size={16} aria-hidden />}{" "}
              {restore.busy ? t("Please wait…", "অপেক্ষা করুন…") : t("Open portal", "পোর্টাল খুলুন")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setRestore({ id: "", phone: "", busy: false, err: "" });
                setView("intro");
              }}
            >
              ← {t("Back to new application", "নতুন আবেদনে ফিরুন")}
            </button>
          </div>
        </form>
      </div>
    );
  } else if (view === "form") {
    /* ---------------------------- NEW FORM -------------------------- */
    body = (
      <form className="stack" onSubmit={submitForm} noValidate>
        {formSections()}
      </form>
    );
  } else {
    /* ------------------------------ INTRO --------------------------- */
    const hero = (
        <section className={`pp-hero ${isMerchant ? "merchant" : "rider"}`}>
          <div className="pp-hero-top">
            <span className="pp-hero-badge" aria-hidden>
              {isMerchant ? <Store size={26} /> : <Bike size={26} />}
            </span>
            <span className="badge pp-hero-pill">● {isMerchant ? t("Merchant partner", "দোকানদার পার্টনার") : t("Rider partner", "রাইডার পার্টনার")}</span>
          </div>
          <h2>
            {isMerchant
              ? t("Bring your shop online — see every fee before you apply", "নিজের দোকান অনলাইনে আনুন — আবেদনের আগেই সব চার্জ দেখুন")
              : t("Earn with Meera Foodi — ride, deliver, send parcels", "Meera Foodi-র সঙ্গে আয় করুন — রাইড, ডেলিভারি ও পার্সেল")}
          </h2>
          <p>
            {isMerchant
              ? t(
                  "Food, grocery, toys, gadgets, fashion, pharmacy — open your shop on Meera Foodi, add products with your own photos or library images, and get orders from customers.",
                  "খাবার, মুদি, খেলনা, গ্যাজেট, ফ্যাশন, ফার্মেসি — যেকোনো দোকান Meera Foodi-তে যুক্ত করুন, নিজের ছবি বা লাইব্রেরি ছবি দিয়ে পণ্য যোগ করুন এবং গ্রাহকের অর্ডার পান।",
                )
              : t(
                  "Ride, deliver and send parcels with your motorcycle, bicycle, CNG or car. Fill in your documents once, see exactly what you earn, and get approval within 24 hours.",
                  "মোটরসাইকেল, সাইকেল, সিএনজি বা কার দিয়ে রাইড, ডেলিভারি ও পার্সেল করুন। একবার কাগজপত্র দিন, ঠিক কত আয় হবে আগেই দেখুন, ২৪ ঘণ্টার মধ্যে অনুমোদন পান।",
                )}
          </p>
          <div className="row-wrap mt-3">
            {!isMerchant ? (
              <>
                <button type="button" className="btn btn-amber btn-lg" onClick={startNew}>
                  <Pencil size={17} aria-hidden /> {t("Start new application", "নতুন আবেদন শুরু করুন")}
                </button>
                <button
                  type="button"
                  className="btn pp-btn-ghost btn-lg"
                  onClick={() => {
                    setView("restore");
                    setRestore({ id: "", phone: "", busy: false, err: "" });
                  }}
                >
                  <RotateCcw size={17} aria-hidden /> {t("Restore my application", "আগের আবেদন ফিরে পান")}
                </button>
              </>
            ) : null}
          </div>
        </section>
    );

    const howCard = (
          <div className="card">
            <h3>{t("How it works", "কীভাবে কাজ করে")}</h3>
            <ol className="pp-steps mt-2">
              <li>
                <b>1</b>
                <span>
                  {isMerchant
                    ? t("Submit your details, owner NID, shop photos, addresses and payout account.", "তথ্য, মালিকের NID, দোকানের ছবি, ঠিকানা ও পেআউট অ্যাকাউন্ট দিয়ে আবেদন জমা দিন।")
                    : t("Submit your details, NID & driving licence, vehicle and photos, addresses and payout account.", "তথ্য, NID ও ড্রাইভিং লাইসেন্স, বাহন ও ছবি, ঠিকানা এবং পেআউট অ্যাকাউন্ট দিয়ে আবেদন জমা দিন।")}
                </span>
              </li>
              <li>
                <b>2</b>
                <span>
                  {t(
                    "Automatic checks run instantly: formats, photo uploads and duplicate phone/NID. Selfie face matching is reviewed manually by our team (no automatic face-match provider is connected yet).",
                    "স্বয়ংক্রিয় যাচাই সঙ্গে সঙ্গে চলে: ফরম্যাট, ছবি আপলোড ও ডুপ্লিকেট ফোন/NID। সেলফি ফেস ম্যাচিং আমাদের টিম ম্যানুয়ালি যাচাই করে (স্বয়ংক্রিয় ফেস-ম্যাচিং সেবা এখনো যুক্ত হয়নি)।",
                  )}
                </span>
              </li>
              <li>
                <b>3</b>
                <span>{t("Meera Foodi approves or decides within 24 hours. Track the live status on this page.", "Meera Foodi ২৪ ঘণ্টার মধ্যে অনুমোদন বা সিদ্ধান্ত জানায়। এই পেজেই লাইভ অবস্থা দেখুন।")}</span>
              </li>
              <li>
                <b>4</b>
                <span>
                  {isMerchant
                    ? t("After approval, add your products with photos; approved products appear in the public catalogue.", "অনুমোদনের পর ছবিসহ পণ্য যোগ করুন; অনুমোদিত পণ্য পাবলিক ক্যাটালগে দেখা যায়।")
                    : t("After approval, manage your payout account, watch your earnings ledger and products.", "অনুমোদনের পর পেআউট অ্যাকাউন্ট সামলান, আয়ের লেজার ও পণ্য দেখুন।")}
                </span>
              </li>
            </ol>
          </div>
    );

    const readyCard = (
          <div className="card">
            <h3>{t("What to keep ready", "যা প্রস্তুত রাখবেন")}</h3>
            <ul className="pp-checks mt-2">
              {(isMerchant
                ? [
                    t("Owner's NID number and clear photos of both sides", "মালিকের NID নম্বর ও দুই দিকের স্পষ্ট ছবি"),
                    t("Shop name and business category", "দোকানের নাম ও ব্যবসার ক্যাটাগরি"),
                    t("1–4 clear photos of your shop", "দোকানের ১–৪টি স্পষ্ট ছবি"),
                    t("Trade licence number & photo (optional; photo needed if number given)", "ট্রেড লাইসেন্স নম্বর ও ছবি (ঐচ্ছিক; নম্বর দিলে ছবি লাগবে)"),
                    t("A clear selfie and a time you are ready for the face check", "একটি স্পষ্ট সেলফি ও ফেস যাচাইয়ের প্রস্তুত সময়"),
                    t("Present & permanent address and payout account (bKash/Nagad/Bank)", "বর্তমান ও স্থায়ী ঠিকানা এবং পেআউট অ্যাকাউন্ট (বিকাশ/নগদ/ব্যাংক)"),
                  ]
                : [
                    t("NID number and clear photos of both sides", "NID নম্বর ও দুই দিকের স্পষ্ট ছবি"),
                    t("Driving licence number and photo", "ড্রাইভিং লাইসেন্স নম্বর ও ছবি"),
                    t("Vehicle type, model, registration number and photo", "বাহনের ধরন, মডেল, রেজিস্ট্রেশন নম্বর ও ছবি"),
                    t("A clear selfie and a time you are ready for the face check", "একটি স্পষ্ট সেলফি ও ফেস যাচাইয়ের প্রস্তুত সময়"),
                    t("Present & permanent address", "বর্তমান ও স্থায়ী ঠিকানা"),
                    t("Payout account (bKash/Nagad/Bank)", "পেআউট অ্যাকাউন্ট (বিকাশ/নগদ/ব্যাংক)"),
                  ]
              ).map((line) => (
                <li key={line}>
                  <CheckCircle2 size={15} aria-hidden /> <span>{line}</span>
                </li>
              ))}
            </ul>
            <p className="hint mt-2" style={{ lineHeight: 1.6 }}>
              {t(
                "Photos are compressed on your device (max 450 KB each) before upload. There is no application fee. Products or work start only after approval.",
                "ছবি আপলোডের আগে আপনার ডিভাইসেই ছোট (প্রতিটি সর্বোচ্চ ৪৫০ KB) করা হয়। আবেদনের কোনো ফি নেই। অনুমোদনের আগে পণ্য যোগ বা কাজ শুরু করা যাবে না।",
              )}
            </p>
          </div>
    );

    const feeCard = (
        <FeeCard kind={kind} fees={feesSafe} locale={locale} loading={feesLoading} error={feesErr} onRetry={() => void loadFees()} />
    );

    body = isMerchant ? (
      <div className="stack-lg">
        {hero}
        <div className="grid pp-two">
          <div className="card pp-entry-login">
            <div className="pp-entry-ic" aria-hidden>
              <Store size={22} />
            </div>
            <h3>{t("Log in to your merchant portal", "মার্চেন্ট পোর্টালে লগইন করুন")}</h3>
            <p className="hint">
              {t(
                "Log in the same way as the Meera Foodi app — with your phone number OTP or Google account. Application status, orders, products and earnings are all inside.",
                "Meera Foodi অ্যাপের মতোই লগইন করুন — ফোন নম্বরের OTP অথবা Google অ্যাকাউন্ট দিয়ে। আবেদনের অবস্থা, অর্ডার, পণ্য ও আয় সব ভেতরে।",
              )}
            </p>
            {otp.step === "phone" ? (
              <form className="stack-sm mt-2" onSubmit={requestPartnerOtp} noValidate>
                <div className="field">
                  <label htmlFor="pp-otp-phone">{t("Mobile number", "মোবাইল নম্বর")}</label>
                  <input
                    id="pp-otp-phone"
                    className="input"
                    inputMode="tel"
                    autoComplete="tel"
                    value={otp.phone}
                    maxLength={16}
                    placeholder="01XXXXXXXXX"
                    onChange={(e) => setOtp((o) => ({ ...o, phone: e.target.value.replace(/[^\d+]/g, ""), err: "", msg: "" }))}
                  />
                </div>
                {otp.err ? (
                  <div className="alert alert-danger" role="alert">
                    <AlertTriangle size={16} aria-hidden />
                    <span>{otp.err}</span>
                  </div>
                ) : null}
                <button type="submit" className="btn btn-primary btn-block" disabled={otp.busy}>
                  {otp.busy ? <LoaderCircle size={16} className="pp-spin" aria-hidden /> : <Smartphone size={16} aria-hidden />}{" "}
                  {otp.busy ? t("Sending OTP…", "OTP পাঠানো হচ্ছে…") : t("Send OTP", "OTP পাঠান")}
                </button>
              </form>
            ) : (
              <form className="stack-sm mt-2" onSubmit={verifyPartnerOtp} noValidate>
                <div className="hint">
                  {otp.phone} ·{" "}
                  <button
                    type="button"
                    className="pp-link-btn"
                    onClick={() => setOtp((o) => ({ ...o, step: "phone", code: "", err: "", msg: "" }))}
                  >
                    {t("Change number", "নম্বর বদলান")}
                  </button>
                </div>
                {otp.msg ? <div className="alert alert-info">{otp.msg}</div> : null}
                <div className="field">
                  <label htmlFor="pp-otp-code">{t("6-digit OTP code", "৬ সংখ্যার OTP কোড")}</label>
                  <input
                    id="pp-otp-code"
                    className="input pp-otp-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={otp.code}
                    maxLength={6}
                    placeholder="••••••"
                    onChange={(e) => setOtp((o) => ({ ...o, code: e.target.value.replace(/\D/g, "").slice(0, 6), err: "" }))}
                  />
                </div>
                {otp.err ? (
                  <div className="alert alert-danger" role="alert">
                    <AlertTriangle size={16} aria-hidden />
                    <span>{otp.err}</span>
                  </div>
                ) : null}
                <button type="submit" className="btn btn-primary btn-block" disabled={otp.busy}>
                  {otp.busy ? <LoaderCircle size={16} className="pp-spin" aria-hidden /> : <ArrowRight size={16} aria-hidden />}{" "}
                  {otp.busy ? t("Verifying…", "যাচাই হচ্ছে…") : t("Verify & log in", "যাচাই করে লগইন")}
                </button>
                <button type="button" className="btn btn-ghost btn-block" onClick={() => void requestPartnerOtp()} disabled={otp.busy}>
                  <RefreshCw size={15} aria-hidden /> {t("Resend OTP", "আবার OTP পাঠান")}
                </button>
              </form>
            )}
            {otp.step === "phone" && otp.msg ? <div className="alert alert-info mt-2">{otp.msg}</div> : null}
            <div className="pp-entry-sep">
              <span>{t("or continue with", "অথবা")}</span>
            </div>
            <button type="button" className="btn btn-block pp-google-btn" onClick={startPartnerGoogle} disabled={googleBusy}>
              <span className="pp-google-g" aria-hidden>
                G
              </span>{" "}
              {googleBusy ? t("Opening Google…", "Google খুলছে…") : t("Continue with Google", "Google দিয়ে সাইন ইন করুন")}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-block mt-1 pp-link-row"
              onClick={() => {
                setView("restore");
                setRestore({ id: "", phone: "", busy: false, err: "" });
              }}
            >
              <FileText size={15} aria-hidden /> {t("Log in with application number", "আবেদন নম্বর দিয়ে লগইন")}
            </button>
            <div className="pp-entry-sep">
              <span>{t("New to Meera Foodi?", "Meera Foodi-তে নতুন দোকানদার?")}</span>
            </div>
            <button type="button" className="btn btn-block" onClick={startNew}>
              <Pencil size={16} aria-hidden /> {t("Start new application", "নতুন আবেদন শুরু করুন")}
            </button>
            <p className="hint">
              {t(
                "Use the phone number or email (or Google account) from your merchant application. No application fee — your shop goes live only after admin approval.",
                "আপনার মার্চেন্ট আবেদনে দেওয়া ফোন নম্বর বা ইমেইল (অথবা Google অ্যাকাউন্ট) ব্যবহার করুন। আবেদনের কোনো ফি নেই — অ্যাডমিন অনুমোদনের পরই দোকান চালু হবে।",
              )}
            </p>
          </div>
          {howCard}
        </div>
        <div className="grid pp-two">
          {readyCard}
          {feeCard}
        </div>
        <MerchantDownload locale={locale} />
      </div>
    ) : (
      <div className="stack-lg">
        {hero}
        <div className="grid pp-two">
          {howCard}
          {readyCard}
        </div>
        {feeCard}
      </div>
    );
  }

  /* ----------------------- application form sections ---------------- */
  function formSections() {
    const f = form;
    const ph = photos;
    const upText = t("Uploading…", "আপলোড হচ্ছে…");
    const removeTxt = t("Remove", "মুছুন");
    const optTxt = t("optional", "ঐচ্ছিক");
    return (
      <>
        {/* 1. personal */}
        <div className="card">
          <h3>
            <span className="pp-sec-num">1</span>
            {t("Personal details", "ব্যক্তিগত তথ্য")}
          </h3>
          <div className="form-grid mt-2">
            <div className="field">
              <label htmlFor="pp-name">{isMerchant ? t("Owner's full name", "মালিকের পূর্ণ নাম") : t("Full name", "পূর্ণ নাম")} *</label>
              <input id="pp-name" className="input" value={f.name} maxLength={60} placeholder={t("Your name", "আপনার নাম")} onChange={(e) => update("name", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pp-phone">{t("Mobile number", "মোবাইল নম্বর")} *</label>
              <input
                id="pp-phone"
                className="input"
                inputMode="numeric"
                value={f.phone}
                maxLength={16}
                placeholder="01XXXXXXXXX"
                onChange={(e) => update("phone", e.target.value.replace(/[^\d+]/g, ""))}
              />
            </div>
            <div className="field">
              <label htmlFor="pp-nid">{t("NID number (10–17 digits)", "NID নম্বর (১০–১৭ সংখ্যা)")} *</label>
              <input
                id="pp-nid"
                className="input"
                inputMode="numeric"
                value={f.nid}
                maxLength={17}
                placeholder="1990123456789"
                onChange={(e) => update("nid", e.target.value.replace(/[^\d]/g, ""))}
              />
            </div>
            <div className="field">
              <label htmlFor="pp-email">{t("Email (optional)", "ইমেইল (ঐচ্ছিক)")}</label>
              <input id="pp-email" className="input" type="email" value={f.email} maxLength={120} placeholder="name@gmail.com" onChange={(e) => update("email", e.target.value)} />
            </div>

            {isMerchant ? (
              <>
                <div className="field">
                  <label htmlFor="pp-shop">{t("Shop name", "দোকানের নাম")} *</label>
                  <input id="pp-shop" className="input" value={f.shopName} maxLength={60} placeholder={t("e.g. Rahima Store", "যেমন: রহিমা স্টোর")} onChange={(e) => update("shopName", e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="pp-trade">{t("Trade licence number (optional)", "ট্রেড লাইসেন্স নম্বর (ঐচ্ছিক)")}</label>
                  <input id="pp-trade" className="input" value={f.tradeNo} maxLength={40} placeholder="TR-123456" onChange={(e) => update("tradeNo", e.target.value)} />
                </div>
                <div className="field span-2">
                  <span className="label">{t("Shop category", "দোকানের ক্যাটাগরি")} *</span>
                  <div className="chips">
                    {cats.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`chip${f.category === c.id ? " active" : ""}`}
                        aria-pressed={f.category === c.id}
                        onClick={() => update("category", c.id)}
                      >
                        {pick(locale, c.nameEn, c.nameBn)} · {PA.partnerPct(c.pct, locale)}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="field span-2">
                  <span className="label">{t("Vehicle type", "বাহনের ধরন")} *</span>
                  <div className="chips">
                    {VEHICLES.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        className={`chip${f.vehicleType === v.id ? " active" : ""}`}
                        aria-pressed={f.vehicleType === v.id}
                        onClick={() => update("vehicleType", v.id)}
                      >
                        {v.emoji} {pick(locale, v.en, v.bn)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="pp-lic">{t("Driving licence number", "ড্রাইভিং লাইসেন্স নম্বর")} *</label>
                  <input id="pp-lic" className="input" value={f.licenceNo} maxLength={30} placeholder="DK-123456" onChange={(e) => update("licenceNo", e.target.value.toUpperCase())} />
                </div>
                <div className="field">
                  <label htmlFor="pp-model">{t("Vehicle model", "বাহনের মডেল")} *</label>
                  <input id="pp-model" className="input" value={f.vehicleModel} maxLength={40} placeholder={t("e.g. Bajaj Pulsar 150", "যেমন: বাজাজ পালসার ১৫০")} onChange={(e) => update("vehicleModel", e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="pp-reg">{t("Registration number", "রেজিস্ট্রেশন নম্বর")} *</label>
                  <input id="pp-reg" className="input" value={f.vehicleReg} maxLength={24} placeholder={t("e.g. DHAKA-HA-12-3456", "যেমন: ঢাকা-মেট্রো-হ-১২-৩৪৫৬")} onChange={(e) => update("vehicleReg", e.target.value.toUpperCase())} />
                </div>
              </>
            )}
          </div>
        </div>

        {/* 2. documents & photos */}
        <div className="card">
          <h3>
            <span className="pp-sec-num">2</span>
            {t("Documents & photos", "ডকুমেন্ট ও ছবি")}
          </h3>
          <p className="hint mt-1" style={{ lineHeight: 1.6 }}>
            {t(
              "Photos are compressed on your device (max 450 KB) and uploaded to the server. Take clear, well-lit photos of the original documents/vehicle/shop.",
              "ছবি আপনার ডিভাইসেই ছোট (সর্বোচ্চ ৪৫০ KB) করে সার্ভারে আপলোড হয়। স্পষ্ট আলোতে মূল কাগজ/বাহন/দোকানের ছবি তুলুন।",
            )}
          </p>
          <div className="pp-up-grid mt-2">
            <PhotoBox
              label={t("NID front", "NID সামনের দিক")}
              entry={ph.nidFront}
              busy={!!uploading.nidFront}
              uploadingText={upText}
              pickText={t("Take / choose photo", "ছবি তুলুন / বাছুন")}
              removeText={removeTxt}
              onPick={(file) => void pickPhoto("nidFront", file)}
              onRemove={() => removePhoto("nidFront")}
            />
            <PhotoBox
              label={t("NID back", "NID পেছনের দিক")}
              entry={ph.nidBack}
              busy={!!uploading.nidBack}
              uploadingText={upText}
              pickText={t("Take / choose photo", "ছবি তুলুন / বাছুন")}
              removeText={removeTxt}
              onPick={(file) => void pickPhoto("nidBack", file)}
              onRemove={() => removePhoto("nidBack")}
            />
            {isMerchant ? (
              <PhotoBox
                label={t("Trade licence photo", "ট্রেড লাইসেন্সের ছবি")}
                optionalLabel={optTxt}
                entry={ph.tradeLicencePhoto}
                busy={!!uploading.tradeLicencePhoto}
                uploadingText={upText}
                pickText={t("Take / choose photo", "ছবি তুলুন / বাছুন")}
                removeText={removeTxt}
                onPick={(file) => void pickPhoto("tradeLicencePhoto", file)}
                onRemove={() => removePhoto("tradeLicencePhoto")}
              />
            ) : (
              <>
                <PhotoBox
                  label={t("Driving licence photo", "ড্রাইভিং লাইসেন্সের ছবি")}
                  entry={ph.licencePhoto}
                  busy={!!uploading.licencePhoto}
                  uploadingText={upText}
                  pickText={t("Take / choose photo", "ছবি তুলুন / বাছুন")}
                  removeText={removeTxt}
                  onPick={(file) => void pickPhoto("licencePhoto", file)}
                  onRemove={() => removePhoto("licencePhoto")}
                />
                <PhotoBox
                  label={t("Vehicle photo", "বাহনের ছবি")}
                  entry={ph.vehiclePhoto}
                  busy={!!uploading.vehiclePhoto}
                  uploadingText={upText}
                  pickText={t("Take / choose photo", "ছবি তুলুন / বাছুন")}
                  removeText={removeTxt}
                  onPick={(file) => void pickPhoto("vehiclePhoto", file)}
                  onRemove={() => removePhoto("vehiclePhoto")}
                />
              </>
            )}
            <PhotoBox
              label={t("Selfie (face check)", "সেলফি (ফেস যাচাই)")}
              entry={ph.selfie}
              busy={!!uploading.selfie}
              uploadingText={upText}
              pickText={t("Take a clear selfie", "স্পষ্ট সেলফি তুলুন")}
              removeText={removeTxt}
              onPick={(file) => void pickPhoto("selfie", file)}
              onRemove={() => removePhoto("selfie")}
            />
          </div>

          {isMerchant ? (
            <>
              <div className="label mt-2">
                {t("Shop photos (at least 1, up to 4)", "দোকানের ছবি (কমপক্ষে ১, সর্বোচ্চ ৪)")} *
              </div>
              <div className="pp-shop-grid mt-1">
                {ph.shop.map((s, i) => (
                  <div className="pp-shop-item" key={`${s.id}-${i}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.preview || PA.mediaUrl(s.id)} alt={`${t("Shop photo", "দোকানের ছবি")} ${i + 1}`} />
                    <button type="button" aria-label={t("Remove photo", "ছবি মুছুন")} onClick={() => removePhoto("shop", i)}>
                      ×
                    </button>
                  </div>
                ))}
                {ph.shop.length < 4 ? (
                  <div className="pp-shop-add">
                    <PhotoBox
                      label={t("Add shop photo", "দোকানের ছবি যোগ করুন")}
                      entry={null}
                      busy={!!uploading.shop}
                      uploadingText={upText}
                      pickText={t("Add photo", "ছবি যোগ করুন")}
                      removeText={removeTxt}
                      onPick={(file) => void pickPhoto("shop", file)}
                      onRemove={() => undefined}
                    />
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          <div className="pp-face mt-2">
            <div className="pp-face-ic" aria-hidden>
              <ShieldCheck size={18} />
            </div>
            <div className="grow">
              <label htmlFor="pp-face" className="label">
                {t("Face verification ready time", "ফেস যাচাইয়ের প্রস্তুত সময়")} *
              </label>
              <p className="hint" style={{ lineHeight: 1.55, margin: "2px 0 6px" }}>
                {t(
                  "Tell us when you will be ready for the selfie check and a face-match video call. Face matching is not automatic — our team reviews it manually.",
                  "সেলফি যাচাই ও ভিডিও কলে ফেস মিলানোর জন্য আপনি কখন প্রস্তুত থাকবেন সেই সময় দিন। ফেস ম্যাচিং স্বয়ংক্রিয় নয় — আমাদের টিম ম্যানুয়ালি যাচাই করবে।",
                )}
              </p>
              <input
                id="pp-face"
                className="input"
                type="datetime-local"
                value={f.faceReadyAt}
                min={PA.localDateTimeNow()}
                onChange={(e) => update("faceReadyAt", e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* 3. addresses */}
        <div className="card">
          <h3>
            <span className="pp-sec-num">3</span>
            {t("Present & permanent address", "বর্তমান ও স্থায়ী ঠিকানা")}
          </h3>
          <div className="form-grid mt-2">
            <div className="field">
              <label htmlFor="pp-pres-area">{t("Present area", "বর্তমান এলাকা")} *</label>
              <div className="pp-select-wrap">
                <MapPin size={16} aria-hidden />
                <select id="pp-pres-area" className="select" value={f.presentAreaId} onChange={(e) => update("presentAreaId", e.target.value)}>
                  <option value="">{t("Choose area", "এলাকা বেছে নিন")}</option>
                  {PA.PARTNER_AREAS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {pick(locale, a.en, a.bn)}, {t("Dhaka", "ঢাকা")}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="pp-pres-line">{t("Full present address", "বর্তমান সম্পূর্ণ ঠিকানা")} *</label>
              <textarea
                id="pp-pres-line"
                className="textarea"
                style={{ minHeight: 84 }}
                value={f.presentLine}
                maxLength={180}
                placeholder={t("House/shop no., road, floor…", "বাসা/দোকান নম্বর, রোড, ফ্ল্যাট/ফ্লোর…")}
                onChange={(e) => update("presentLine", e.target.value)}
              />
            </div>
            <div className="span-2">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setForm((prev) => ({ ...prev, permAreaId: prev.presentAreaId, permLine: prev.presentLine }));
                  setFormErr("");
                }}
              >
                <ChevronRight size={15} aria-hidden style={{ transform: "rotate(90deg)" }} /> {t("Permanent address = present address", "স্থায়ী ঠিকানা = বর্তমান ঠিকানা")}
              </button>
            </div>
            <div className="field">
              <label htmlFor="pp-perm-area">{t("Permanent area", "স্থায়ী এলাকা")} *</label>
              <div className="pp-select-wrap">
                <MapPin size={16} aria-hidden />
                <select id="pp-perm-area" className="select" value={f.permAreaId} onChange={(e) => update("permAreaId", e.target.value)}>
                  <option value="">{t("Choose area", "এলাকা বেছে নিন")}</option>
                  {PA.PARTNER_AREAS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {pick(locale, a.en, a.bn)}, {t("Dhaka", "ঢাকা")}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="pp-perm-line">{t("Full permanent address", "স্থায়ী সম্পূর্ণ ঠিকানা")} *</label>
              <textarea
                id="pp-perm-line"
                className="textarea"
                style={{ minHeight: 84 }}
                value={f.permLine}
                maxLength={180}
                placeholder={t("Village/house, post office, upazila, district…", "গ্রাম/বাসা, ডাকঘর, উপজেলা, জেলা…")}
                onChange={(e) => update("permLine", e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* 4. payout account */}
        <div className="card">
          <h3>
            <span className="pp-sec-num">4</span>
            {t("Payout account (where we send your money)", "পেআউট অ্যাকাউন্ট (টাকা পাঠানোর ঠিকানা)")}
          </h3>
          <div className="chips mt-2">
            {ACCOUNTS.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`chip${f.accMethod === a.id ? " active" : ""}`}
                aria-pressed={f.accMethod === a.id}
                onClick={() => update("accMethod", a.id)}
              >
                {pick(locale, a.en, a.bn)}
              </button>
            ))}
          </div>
          <div className="form-grid mt-2">
            <div className="field">
              <label htmlFor="pp-accname">{t("Account holder name", "অ্যাকাউন্টের নাম")} *</label>
              <input
                id="pp-accname"
                className="input"
                value={f.accName}
                maxLength={60}
                placeholder={t("Name as on the account", "নাম যেভাবে অ্যাকাউন্টে আছে")}
                onChange={(e) => update("accName", e.target.value)}
              />
            </div>
            {f.accMethod === "bank" ? (
              <div className="field">
                <label htmlFor="pp-accbank">{t("Bank name", "ব্যাংকের নাম")} *</label>
                <input id="pp-accbank" className="input" value={f.accBank} maxLength={60} placeholder={t("e.g. Sonali Bank", "যেমন: সোনালী ব্যাংক")} onChange={(e) => update("accBank", e.target.value)} />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="pp-accnum">
                {f.accMethod === "bank" ? t("Bank account number (8–20 digits)", "ব্যাংক অ্যাকাউন্ট নম্বর (৮–২০ সংখ্যা)") : `${pick(locale, f.accMethod === "nagad" ? "Nagad" : "bKash", f.accMethod === "nagad" ? "নগদ" : "বিকাশ")} ${t("number", "নম্বর")}`} *
              </label>
              <input
                id="pp-accnum"
                className="input"
                inputMode="numeric"
                value={f.accNumber}
                maxLength={20}
                placeholder={f.accMethod === "bank" ? "1234567890123" : "01XXXXXXXXX"}
                onChange={(e) => update("accNumber", e.target.value.replace(/[^\d\s-]/g, ""))}
              />
            </div>
          </div>
          <p className="hint mt-2" style={{ lineHeight: 1.6 }}>
            {t(
              "Payout days, fees and minimum limits are shown in the fee schedule above. The account holder name should match your name.",
              "পেআউটের দিন, ফি ও ন্যূনতম সীমা উপরের চার্জ তালিকায় দেখা যায়। অ্যাকাউন্টের মালিকের নাম আপনার নামের সঙ্গে মিল থাকা উচিত।",
            )}
          </p>
        </div>

        {/* 5. notes & consent */}
        <div className="card">
          <h3>
            <span className="pp-sec-num">5</span>
            {t("Extra details & consent", "অতিরিক্ত তথ্য ও সম্মতি")}
          </h3>
          <div className="field mt-2">
            <label htmlFor="pp-notes">{t("Additional details (optional)", "অতিরিক্ত তথ্য (ঐচ্ছিক)")}</label>
            <textarea
              id="pp-notes"
              className="textarea"
              value={f.notes}
              maxLength={300}
              placeholder={
                isMerchant
                  ? t("e.g. opening hours, what you sell…", "যেমন: খোলা থাকার সময়, কোন কোন পণ্য বিক্রি করেন…")
                  : t("e.g. experience, working hours…", "যেমন: অভিজ্ঞতা, কাজের সময়…")
              }
              onChange={(e) => update("notes", e.target.value)}
            />
          </div>
          <label className="pp-check mt-2">
            <input type="checkbox" checked={f.agree} onChange={(e) => update("agree", e.target.checked)} />
            <span>
              {t(
                "I confirm the details and photos are true and I accept the commission/fee schedule shown above. False information may lead to rejection.",
                "আমি নিশ্চিত করছি উপরের তথ্য ও ছবি সত্য এবং উপরের কমিশন/চার্জের তালিকা মেনে নিচ্ছি। মিথ্যা তথ্য দিলে আবেদন বাতিল হতে পারে।",
              )}
            </span>
          </label>
        </div>

        {/* live fee schedule */}
        <FeeCard
          kind={kind}
          fees={feesSafe}
          locale={locale}
          loading={feesLoading}
          error={feesErr}
          onRetry={() => void loadFees()}
          selectedCategory={f.category}
        />

        {formErr ? (
          <div className="alert alert-danger" role="alert">
            <AlertTriangle size={16} aria-hidden />
            <span>{formErr}</span>
          </div>
        ) : null}

        <div className="row-wrap">
          <button type="submit" className="btn btn-primary btn-lg grow" disabled={formBusy || anyUploading}>
            {formBusy ? <LoaderCircle size={18} className="pp-spin" aria-hidden /> : <CheckCircle2 size={18} aria-hidden />}{" "}
            {formBusy
              ? t("Checking & submitting…", "যাচাই ও জমা হচ্ছে…")
              : editing
                ? t("Submit corrected application", "সংশোধিত আবেদন জমা দিন")
                : t("Submit application", "আবেদন জমা দিন")}
          </button>
          <button type="button" className="btn btn-ghost btn-lg" onClick={cancelForm} disabled={formBusy}>
            {t("Cancel", "বাতিল")}
          </button>
        </div>
        <p className="hint" style={{ lineHeight: 1.65 }}>
          {t(
            "On submit, automatic checks run; if all is well Meera Foodi approves or decides within 24 hours. Products or work start only after approval.",
            "জমা দিলে স্বয়ংক্রিয় যাচাই হবে; সব ঠিক থাকলে Meera Foodi ২৪ ঘণ্টার মধ্যে অনুমোদন/সিদ্ধান্ত জানাবে। অনুমোদনের আগে পণ্য যোগ বা কাজ শুরু করা যাবে না।",
          )}
        </p>
      </>
    );
  }

  const inAppShell = !!(sessionReady && session && me && isMerchant && !(editing && view === "form"));

  return (
    <div className="page pp-page">
      <div className="container">
        {inAppShell ? (
          body
        ) : (
          <div className={session && me && !(editing && view === "form") ? "pp-wrap-wide" : "pp-wrap"}>
            {head}
            {body}
          </div>
        )}
      </div>
    </div>
  );
}
