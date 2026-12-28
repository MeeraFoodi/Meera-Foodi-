"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { ArrowRight, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick, useQueryParam } from "@/lib/hooks";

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
  const [otp, setOtp] = useState("");
  const [sentCode, setSentCode] = useState("");
  const [error, setError] = useState("");

  const sendCode = () => {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 11) {
      setError(t("Enter a valid 11-digit mobile number first.", "আগে সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।"));
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setSentCode(code);
    setOtp("");
    setError("");
    notify(t("Verification code generated — see it below", "যাচাইকরণ কোড তৈরি হয়েছে — নিচে দেখুন"), "info");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) return setError(t("Please enter your name.", "আপনার নাম লিখুন।"));
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 11) return setError(t("Enter a valid 11-digit mobile number (e.g. 01712345678).", "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন ০১৭১২৩৪৫৬৭৮)।"));
    if (!sentCode) return setError(t("Tap “Send code” to get your verification code first.", "আগে “কোড পাঠান” চেপে যাচাইকরণ কোড নিন।"));
    if (otp.trim() !== sentCode) return setError(t("The verification code does not match. Please check and try again.", "যাচাইকরণ কোড মেলেনি। আবার দেখে চেষ্টা করুন।"));
    login({ name: name.trim(), phone: phone.trim(), email: email.trim() || undefined });
    notify(t("Welcome to Meera Foodi!", "মীরা ফুডিতে স্বাগতম!"));
    router.push(next);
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

  return (
    <div className="page">
      <div className="container">
        <div className="cart-layout" style={{ alignItems: "center" }}>
          <div className="card card-pad-lg">
            <div className="eyebrow">{t("Welcome back", "আবারও স্বাগতম")}</div>
            <h1 style={{ fontSize: "clamp(26px,3.4vw,34px)" }}>{t("Log in to Meera Foodi", "মীরা ফুডিতে লগইন করুন")}</h1>
            <p className="muted mt-1">{t("Use your mobile number to see orders, wallet and saved addresses.", "মোবাইল নম্বর দিয়ে অর্ডার, ওয়ালেট ও সেভ করা ঠিকানা দেখুন।")}</p>

            <form className="stack mt-3" onSubmit={submit} noValidate>
              <div className="field">
                <label htmlFor="login-name">{t("Full name", "পুরো নাম")}</label>
                <input id="login-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. Rahat Hossain", "যেমন: রাহাত হোসেন")} autoComplete="name" />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="login-phone">{t("Mobile number", "মোবাইল নম্বর")}</label>
                  <input id="login-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01712345678" inputMode="tel" autoComplete="tel" />
                </div>
                <div className="field">
                  <label htmlFor="login-otp">{t("OTP", "ওটিপি")}</label>
                  <div className="row" style={{ gap: 8 }}>
                    <input id="login-otp" className="input" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="৬ ডিজিটের কোড" inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
                    <button type="button" className="btn btn-sm" onClick={sendCode}>
                      {sentCode ? t("Resend", "আবার পাঠান") : t("Send code", "কোড পাঠান")}
                    </button>
                  </div>
                </div>
                <div className="field span-2">
                  <label htmlFor="login-email">{t("Email (optional)", "ইমেইল (ঐচ্ছিক)")}</label>
                  <input id="login-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
                </div>
              </div>
              {sentCode ? (
                <div className="alert alert-info" role="status">
                  <span aria-hidden>🔐</span>
                  <div>
                    {t("Your verification code", "আপনার যাচাইকরণ কোড")}: <b style={{ fontSize: 20, letterSpacing: "0.18em" }}>{sentCode}</b>
                    <div className="tiny muted">{t("Enter this code above. It stays on this device and is never sent by SMS in the offline app.", "উপরের ঘরে এই কোডটি লিখুন। কোডটি এই ডিভাইসেই থাকে; অফলাইন অ্যাপে SMS-এ পাঠানো হয় না।")}</div>
                  </div>
                </div>
              ) : null}
              {error ? <p className="error-text" role="alert">{error}</p> : null}
              <button type="submit" className="btn btn-primary btn-lg btn-block">{t("Verify & continue", "যাচাই করে এগিয়ে যান")}</button>
              <p className="hint center">
                {t("We verify your mobile number with a one-time code before creating your account.", "অ্যাকাউন্ট তৈরি করার আগে একবারের কোড দিয়ে মোবাইল নম্বর যাচাই করা হয়।")}
              </p>
            </form>
          </div>

          <div className="stack">
            <div className="card">
              <h3 className="row" style={{ gap: 8, marginBottom: 10 }}><ShieldCheck size={18} /> {t("Why log in?", "কেন লগইন করবেন?")}</h3>
              <ul className="stack-sm small muted">
                <li>✓ {t("Track every order and ride", "প্রতিটি অর্ডার ও রাইড ট্র্যাক করুন")}</li>
                <li>✓ {t("Save addresses for faster checkout", "দ্রুত চেকআউটের জন্য ঠিকানা সেভ করুন")}</li>
                <li>✓ {t("Use Meera Wallet balance", "মীরা ওয়ালেট ব্যালেন্স ব্যবহার করুন")}</li>
                <li>✓ {t("Apply merchant or rider after login", "লগইন করে মার্চেন্ট বা রাইডার আবেদন করুন")}</li>
              </ul>
            </div>
            <div className="alert alert-info small">
              <span aria-hidden>ℹ️</span>
              <div>
                {t("Google sign-in is coming soon.", "Google দিয়ে সাইন-ইন শীঘ্রই আসছে।")}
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
