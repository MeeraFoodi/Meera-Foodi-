"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ArrowRight, LogOut, Mail, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick, useQueryParam } from "@/lib/hooks";
import { apiBase } from "@/lib/livemap";

type Method = "sms" | "email";
type Caps = { sms?: boolean; email?: boolean; google?: boolean };

const ERROR_TEXT: Record<string, [string, string]> = {
  network: ["Can't reach the server. Check your internet connection and try again.", "সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।"],
  sms_not_configured: ["The SMS gateway is not configured on the server yet.", "সার্ভারে SMS গেটওয়ে এখনো চালু করা হয়নি।"],
  email_not_configured: ["The email service is not configured on the server yet.", "সার্ভারে ইমেইল সার্ভিস এখনো চালু করা হয়নি।"],
  too_soon: ["A code was just sent. Please wait a little before asking again.", "একটু আগেই কোড পাঠানো হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।"],
  daily_limit: ["Today's limit for codes to this number/email is reached. Try again tomorrow.", "আজকের জন্য কোড পাঠানোর সীমা শেষ। কাল আবার চেষ্টা করুন।"],
  rate_limited: ["Too many attempts. Please try again a little later.", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।"],
  code_invalid: ["The verification code is not right. Please check and try again.", "যাচাইকরণ কোড মেলেনি। আবার দেখে চেষ্টা করুন।"],
  code_expired: ["The code expired or was already used. Request a new one.", "কোডের মেয়াদ শেষ বা ভুল হয়ে গেছে। নতুন কোড নিন।"],
  too_many_attempts: ["Too many wrong codes. Request a new one.", "অনেকবার ভুল কোড দেওয়া হয়েছে। নতুন কোড নিন।"],
  invalid_phone: ["Enter a valid 11-digit mobile number (e.g. 01712345678).", "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন ০১৭১২৩৪৫৬৭৮)।"],
  invalid_email: ["Enter a valid email address (e.g. name@gmail.com).", "সঠিক ইমেইল ঠিকানা লিখুন (যেমন name@gmail.com)।"],
  sms_send_failed: ["The SMS could not be sent. Check the SMS gateway connection on the server.", "SMS পাঠানো যায়নি। সার্ভারের SMS গেটওয়ে সংযোগ দেখুন।"],
  sms_permission_missing: ["The SMS could not be sent because the SMSGate app on the gateway phone does not have SMS permission. Allow SMS for SMSGate in Android Settings, then try again.", "SMS পাঠানো যায়নি — গেটওয়ে ফোনের SMSGate অ্যাপে SMS পাঠানোর অনুমতি দেওয়া নেই। ফোনের Settings → Apps → SMSGate → Permissions → SMS → Allow করুন, তারপর আবার চেষ্টা করুন।"],
  email_send_failed: ["The email could not be sent. Check the server's email configuration.", "ইমেইল পাঠানো যায়নি। সার্ভারের ইমেইল সেটআপ দেখুন।"],
  server_error: ["The server had a problem. Please try again shortly.", "সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।"],
};

function LoginPageInner() {
  const { state, hydrated, authed, login, logout, notify } = useApp();
  const router = useRouter();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const nextParam = useQueryParam("next");
  const next = nextParam && nextParam.startsWith("/") ? nextParam : "/account/";

  const [name, setName] = useState("");
  const [phone, setPhone] = useState(state.profile.phone || "");
  const [email, setEmail] = useState("");
  const [method, setMethod] = useState<Method>("sms");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<"send" | "verify" | "">("");
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [caps, setCaps] = useState<Caps>({});
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch(`${apiBase()}/v1/config`)
      .then((r) => r.json())
      .then((d) => { if (alive && d && d.capabilities) setCaps(d.capabilities); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!sent) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [sent]);

  const errText = (code: string | undefined) => {
    const row = ERROR_TEXT[code || "server_error"] || ERROR_TEXT.server_error;
    return t(row[0], row[1]);
  };
  const digits = phone.replace(/\D/g, "");
  const waitLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const sendCode = async () => {
    setError("");
    const cleanedPhone = digits.length === 13 && digits.startsWith("880") ? "0" + digits.slice(3) : digits;
    if (!/^01[3-9]\d{8}$/.test(cleanedPhone)) return setError(errText("invalid_phone"));
    const cleanEmail = email.trim().toLowerCase();
    if (method === "email" && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanEmail)) return setError(errText("invalid_email"));
    setBusy("send");
    try {
      const url = `${apiBase()}/v1/${method === "email" ? "email" : "otp"}/send`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(method === "email" ? { email: cleanEmail, purpose: "login" } : { phone: cleanedPhone, purpose: "login" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(errText(data.error || (res.status === 429 ? "too_soon" : "server_error")));
        return;
      }
      setOtp("");
      setSent(true);
      setResendAt(Date.now() + (Number(data.resendIn) || 60) * 1000);
      setNow(Date.now());
      notify(t("Verification code sent", "যাচাইকরণ কোড পাঠানো হয়েছে"), "info");
    } catch {
      setError(errText("network"));
    } finally {
      setBusy("");
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) return setError(t("Please enter your name.", "আপনার নাম লিখুন।"));
    const cleanedPhone = digits.length === 13 && digits.startsWith("880") ? "0" + digits.slice(3) : digits;
    if (!/^01[3-9]\d{8}$/.test(cleanedPhone)) return setError(errText("invalid_phone"));
    const cleanEmail = email.trim().toLowerCase();
    if (method === "email" && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanEmail)) return setError(errText("invalid_email"));
    if (!sent) return setError(t("Tap “Send OTP” first to get your verification code.", "আগে “OTP পাঠান” চেপে যাচাইকরণ কোড নিন।"));
    if (!/^\d{6}$/.test(otp.trim())) return setError(errText("code_invalid"));
    setBusy("verify");
    try {
      const url = `${apiBase()}/v1/${method === "email" ? "email" : "otp"}/verify`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(method === "email" ? { email: cleanEmail, code: otp.trim() } : { phone: cleanedPhone, code: otp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(errText(data.error || "code_invalid"));
        return;
      }
      login({ name: name.trim(), phone: cleanedPhone, email: cleanEmail || undefined });
      notify(t("Welcome to Meera Foodi!", "মীরা ফুডিতে স্বাগতম!"));
      router.push(next);
    } catch {
      setError(errText("network"));
    } finally {
      setBusy("");
    }
  };

  if (hydrated && authed) {
    return (
      <div className="page">
        <div className="container container-narrow">
          <div className="card lock-screen" style={{ margin: 0 }}>
            <div className="avatar" style={{ width: 76, height: 76, fontSize: 30, borderRadius: 24 }} aria-hidden>
              {state.profile.name ? state.profile.name.slice(0, 1).toUpperCase() : <UserRound size={30} />}
            </div>
            <h1>{t("You are logged in", "আপনি লগইন করা আছেন")}</h1>
            <p>{state.profile.name} · {state.profile.phone}</p>
            <div className="row-wrap" style={{ justifyContent: "center" }}>
              <Link href={next} className="btn btn-primary btn-lg">{t("Continue", "এগিয়ে যান")} <ArrowRight size={18} /></Link>
              <Link href="/account/" className="btn">{t("My account", "আমার অ্যাকাউন্ট")}</Link>
              <button type="button" className="btn btn-danger" onClick={() => { logout(); notify(t("Logged out", "লগআউট হয়েছে"), "info"); }}>
                <LogOut size={16} /> {t("Log out", "লগআউট")}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const emailCap = caps.email !== false;
  const smsCap = caps.sms !== false;

  return (
    <div className="page">
      <div className="container">
        <div className="cart-layout" style={{ alignItems: "center" }}>
          <div className="card card-pad-lg">
            <div className="eyebrow">{t("Welcome", "স্বাগতম")}</div>
            <h1 style={{ fontSize: "clamp(26px,3.4vw,34px)" }}>{t("Log in or register", "লগইন বা রেজিস্টার করুন")}</h1>
            <p className="muted mt-1">{t("Enter your details, choose where you want the OTP — SMS or email — and verify the 6-digit code.", "আপনার তথ্য দিন, OTP কোথায় চান বেছে নিন — SMS অথবা ইমেইল — আর ৬ সংখ্যার কোড দিয়ে যাচাই করুন।")}</p>

            <form className="stack mt-3" onSubmit={submit} noValidate>
              <div className="field">
                <label htmlFor="login-name">{t("Full name", "পুরো নাম")}</label>
                <input id="login-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. your full name", "যেমন: আপনার পূর্ণ নাম")} autoComplete="name" />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="login-phone">{t("Mobile number", "মোবাইল নম্বর")}</label>
                  <input id="login-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01712345678" inputMode="tel" autoComplete="tel" />
                </div>
                <div className="field">
                  <label htmlFor="login-email">{t("Email (Gmail)", "ইমেইল (Gmail)")}</label>
                  <input id="login-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" autoComplete="email" />
                </div>
              </div>

              <div className="field">
                <label>{t("Where do you want the OTP?", "OTP কোথায় পাবেন?")}</label>
                <div className="otp-pick" role="radiogroup" aria-label={t("OTP method", "OTP মাধ্যম")}>
                  <button type="button" role="radio" aria-checked={method === "sms"} className={`otp-pick-opt${method === "sms" ? " on" : ""}`} onClick={() => { setMethod("sms"); setSent(false); setError(""); }}>
                    <Smartphone size={18} />
                    <span><b>{t("Mobile SMS", "মোবাইল SMS")}</b><small>{smsCap ? t("6-digit code to your number", "নম্বরে ৬ সংখ্যার কোড") : t("Not configured yet", "এখনো চালু হয়নি")}</small></span>
                  </button>
                  <button type="button" role="radio" aria-checked={method === "email"} className={`otp-pick-opt${method === "email" ? " on" : ""}`} onClick={() => { setMethod("email"); setSent(false); setError(""); }}>
                    <Mail size={18} />
                    <span><b>{t("Email (Gmail)", "ইমেইল (Gmail)")}</b><small>{emailCap ? t("6-digit code to your email", "ইমেইলে ৬ সংখ্যার কোড") : t("Not configured yet", "এখনো চালু হয়নি")}</small></span>
                  </button>
                </div>
              </div>

              <div className="field">
                <label htmlFor="login-otp">{t("6-digit OTP", "৬ সংখ্যার OTP")}</label>
                <div className="row" style={{ gap: 8 }}>
                  <input id="login-otp" className="input" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="• • • • • •" inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
                  <button type="button" className="btn btn-sm" onClick={sendCode} disabled={busy !== "" || waitLeft > 0}>
                    {busy === "send" ? t("Sending…", "পাঠানো হচ্ছে…") : waitLeft > 0 ? t(`Resend in ${waitLeft}s`, `${waitLeft} সেকেন্ড পরে`) : sent ? t("Resend OTP", "আবার পাঠান") : t("Send OTP", "OTP পাঠান")}
                  </button>
                </div>
              </div>

              {sent ? (
                <div className="alert alert-info" role="status">
                  <span aria-hidden>🔐</span>
                  <div>
                    {method === "email"
                      ? t(`OTP sent to ${email.trim().toLowerCase()} — check your inbox and spam folder.`, `${email.trim().toLowerCase()}-এ OTP পাঠানো হয়েছে — ইনবক্স ও স্প্যাম ফোল্ডার দেখুন।`)
                      : t(`OTP sent by SMS to ${phone} — it may take a minute to arrive.`, `${phone} নম্বরে SMS-এ OTP পাঠানো হয়েছে — পৌঁছাতে একটু সময় লাগতে পারে।`)}
                  </div>
                </div>
              ) : null}
              {error ? <p className="error-text" role="alert">{error}</p> : null}
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy !== ""}>
                {busy === "verify" ? t("Verifying…", "যাচাই হচ্ছে…") : t("Verify & continue", "যাচাই করে এগিয়ে যান")}
              </button>
              <p className="hint center">
                {t("Your account is verified with a real one-time code before you continue. By continuing you agree to our ", "এগিয়ে যাওয়ার আগে সত্যিকারের একবারের কোড দিয়ে আপনার অ্যাকাউন্ট যাচাই করা হয়। এগিয়ে গেলে আপনি আমাদের ")}
                <Link href="/terms/" className="link">{t("Terms of Service", "ব্যবহারের শর্তাবলী")}</Link>
                {t(" and ", " ও ")}
                <Link href="/privacy/" className="link">{t("Privacy Policy", "প্রাইভেসি পলিসি")}</Link>
                {t(" and consent to them.", "-তে সম্মত হচ্ছেন।")}
              </p>
            </form>
          </div>

          <div className="stack">
            <div className="card">
              <h3 className="row" style={{ gap: 8, marginBottom: 10 }}><ShieldCheck size={18} /> {t("Why log in?", "কেন লগইন করবেন?")}</h3>
              <ul className="stack-sm small muted">
                <li>✓ {t("Track every order and ride", "প্রতিটি অর্ডার ও রাইড ট্র্যাক করুন")}</li>
                <li>✓ {t("Save addresses for faster checkout", "দ্রুত চেকআউটের জন্য ঠিকানা সেভ করুন")}</li>
                <li>✓ {t("Get order, ride and parcel updates", "অর্ডার, রাইড ও পার্সেলের আপডেট পান")}</li>
                <li>✓ {t("Apply merchant or rider after login", "লগইন করে মার্চেন্ট বা রাইডার আবেদন করুন")}</li>
              </ul>
            </div>
            <div className="alert alert-info small">
              <span aria-hidden>ℹ️</span>
              <div>
                {t("OTP is delivered by SMSGate (SMS) or Resend (email). Google sign-in is available in the Android app.", "OTP পাঠানো হয় SMSGate (SMS) বা Resend (ইমেইল) দিয়ে। Google সাইন-ইন Android অ্যাপে পাওয়া যাবে।")}
              </div>
            </div>
            <p className="small muted center">
              {t("New here?", "নতুন এসেছেন?")} <Link href="/help/" className="link">{t("Learn how it works", "জেনে নিন যেভাবে কাজ করে")}</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="page"><div className="container"><div className="card"><p className="muted">Loading… · লোড হচ্ছে…</p></div></div></div>}>
      <LoginPageInner />
    </Suspense>
  );
}
