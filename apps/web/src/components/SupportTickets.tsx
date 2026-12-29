"use client";

import { useEffect, useState } from "react";
import { MessageSquareText, Send } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate } from "@/lib/format";
import {
  TICKET_ID_RE,
  createSupportTicket,
  deviceNotifyKey,
  getSupportTicket,
  liveErrorText,
  replySupportTicket,
  type LiveTicket,
} from "@/lib/live";

const STORE_KEY = "meera-foodi-support-tickets";

function loadIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && TICKET_ID_RE.test(x)).slice(0, 10) : [];
  } catch {
    return [];
  }
}

function saveIds(ids: string[]) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(ids.slice(0, 10)));
  } catch {
    // ignore storage errors
  }
}

/** Customer support tickets backed by the Worker (/v1/support/tickets). */
export function SupportTickets() {
  const { state, notify, syncNotifications } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  const [ids, setIds] = useState<string[]>([]);
  const [ticket, setTicket] = useState<LiveTicket | null>(null);
  const [lookup, setLookup] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("");
  const [orderId, setOrderId] = useState("");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(state.profile.name || "");
    setPhone(state.profile.phone || "");
    const saved = loadIds();
    setIds(saved);
    if (saved.length) {
      getSupportTicket(saved[0]).then((res) => {
        if (res.ok && res.data) setTicket(res.data);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openTicket = async (idRaw: string) => {
    const id = idRaw.trim().toUpperCase();
    if (!TICKET_ID_RE.test(id)) {
      setError(t("Enter a valid ticket ID (ST-XXXXXXXXXX).", "সঠিক টিকেট আইডি দিন (ST-XXXXXXXXXX)।"));
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await getSupportTicket(id);
      if (res.ok && res.data) {
        setTicket(res.data);
        if (!ids.includes(id)) {
          const next = [id, ...ids];
          setIds(next);
          saveIds(next);
        }
      } else {
        setError(liveErrorText(res.error, locale));
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const res = await createSupportTicket({
        name: name.trim(),
        phone: phone.trim(),
        subject: subject.trim(),
        message: message.trim(),
        orderId: orderId.trim() || undefined,
        notifyKey: deviceNotifyKey(),
      });
      if (!res.ok || !res.data) {
        setError(liveErrorText(res.error, locale));
        return;
      }
      const created = res.data;
      setTicket(created);
      const next = [created.id, ...ids.filter((x) => x !== created.id)];
      setIds(next);
      saveIds(next);
      setSubject("");
      setMessage("");
      setOrderId("");
      notify(t(`Ticket ${created.id} created`, `টিকেট ${created.id} তৈরি হয়েছে`));
      void syncNotifications();
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || busy) return;
    setError("");
    setBusy(true);
    try {
      const res = await replySupportTicket(ticket.id, reply.trim());
      if (res.ok && res.data) {
        setTicket(res.data);
        setReply("");
        notify(t("Reply sent", "উত্তর পাঠানো হয়েছে"));
      } else {
        setError(liveErrorText(res.error, locale));
      }
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    if (!ticket || busy) return;
    setBusy(true);
    try {
      const res = await getSupportTicket(ticket.id);
      if (res.ok && res.data) setTicket(res.data);
      void syncNotifications();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" id="support-ticket">
      <h3 className="row" style={{ gap: 8, marginBottom: 10 }}><MessageSquareText size={18} /> {t("Send a support ticket", "সাপোর্ট টিকেট পাঠান")}</h3>
      <p className="small muted" style={{ marginBottom: 14 }}>
        {t("Write to our team from here. Replies appear in this thread and in your Notifications.", "এখান থেকেই আমাদের টিমকে লিখুন। উত্তর এই থ্রেডে ও নোটিফিকেশনে দেখাবে।")}
      </p>

      {ids.length ? (
        <div className="row-wrap" style={{ marginBottom: 12 }}>
          {ids.map((id) => (
            <button key={id} type="button" className={`chip ${ticket?.id === id ? "active" : ""}`} onClick={() => { void openTicket(id); }}>
              {id}
            </button>
          ))}
        </div>
      ) : null}

      {ticket ? (
        <div className="stack-sm" style={{ marginBottom: 16 }}>
          <div className="row-between">
            <div className="row-wrap">
              <b>{ticket.id}</b>
              <span className={`badge ${ticket.status === "resolved" ? "badge-green" : "badge-amber"}`}>
                {ticket.status === "resolved" ? t("Resolved", "সমাধান হয়েছে") : t("Open", "চলমান")}
              </span>
            </div>
            <button type="button" className="text-btn small" onClick={() => { void refresh(); }} disabled={busy}>
              {t("Refresh", "রিফ্রেশ")}
            </button>
          </div>
          <div className="small"><b>{ticket.subject}</b>{ticket.orderId ? ` · ${ticket.orderId}` : ""}</div>
          <div className="stack-sm">
            {ticket.history.map((h, i) => (
              <div key={i} className="small" style={{ padding: "8px 10px", borderRadius: 10, background: h.by === "customer" ? "var(--surface-2, rgba(0,0,0,0.04))" : "color-mix(in srgb, var(--green) 10%, transparent)" }}>
                <div className="tiny muted" style={{ marginBottom: 2 }}>
                  {h.by === "customer" ? t("You", "আপনি") : t("Meera Foodi support", "মীরা ফুডি সাপোর্ট")} · {formatDate(new Date(h.at).toISOString(), locale)}
                </div>
                <div>{h.message}</div>
              </div>
            ))}
          </div>
          {ticket.status === "open" ? (
            <form className="row" style={{ gap: 8, alignItems: "stretch" }} onSubmit={sendReply}>
              <input className="input grow" value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t("Write a reply…", "উত্তর লিখুন…")} maxLength={1000} />
              <button type="submit" className="btn btn-primary" disabled={busy || reply.trim().length < 2}>
                <Send size={15} /> {t("Send", "পাঠান")}
              </button>
            </form>
          ) : (
            <p className="hint">{t("This ticket is resolved. Create a new ticket if you need more help.", "এই টিকেটটি সমাধান হয়েছে। আরও সাহায্য দরকার হলে নতুন টিকেট খুলুন।")}</p>
          )}
        </div>
      ) : null}

      <form className="form-grid" onSubmit={submit}>
        <div className="field">
          <label htmlFor="st-name">{t("Your name", "আপনার নাম")}</label>
          <input id="st-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </div>
        <div className="field">
          <label htmlFor="st-phone">{t("Mobile number", "মোবাইল নম্বর")}</label>
          <input id="st-phone" className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" />
        </div>
        <div className="field">
          <label htmlFor="st-subject">{t("Subject", "বিষয়")}</label>
          <input id="st-subject" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t("e.g. Order was late", "যেমন: অর্ডার দেরিতে এসেছে")} maxLength={80} />
        </div>
        <div className="field">
          <label htmlFor="st-order">{t("Order / ride / parcel ID (optional)", "অর্ডার / রাইড / পার্সেল আইডি (ঐচ্ছিক)")}</label>
          <input id="st-order" className="input" value={orderId} onChange={(e) => setOrderId(e.target.value.toUpperCase())} placeholder="OD-XXXXXXXXXX" maxLength={14} />
        </div>
        <div className="field span-2">
          <label htmlFor="st-msg">{t("How can we help?", "কীভাবে সাহায্য করতে পারি?")}</label>
          <textarea id="st-msg" className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
        </div>
        {error ? <p className="error-text span-2" role="alert">{error}</p> : null}
        <div className="span-2">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Send size={15} /> {busy ? t("Sending…", "পাঠানো হচ্ছে…") : t("Send ticket", "টিকেট পাঠান")}
          </button>
        </div>
      </form>

      <div className="row-wrap" style={{ marginTop: 14, gap: 8 }}>
        <input className="input" style={{ maxWidth: 220 }} value={lookup} onChange={(e) => setLookup(e.target.value.toUpperCase())} placeholder={t("Open ticket by ID", "আইডি দিয়ে টিকেট খুলুন")} maxLength={14} />
        <button type="button" className="btn btn-sm" disabled={busy || !lookup.trim()} onClick={() => { void openTicket(lookup); }}>
          {t("Open ticket", "টিকেট খুলুন")}
        </button>
      </div>
    </section>
  );
}
