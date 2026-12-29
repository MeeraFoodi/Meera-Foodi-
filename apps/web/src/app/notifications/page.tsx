"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { formatDate } from "@/lib/format";
import { EmptyState } from "@/components/ui";

export default function NotificationsPage() {
  const { state, markAllRead, notify, syncNotifications } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);
  const unread = state.notifications.filter((n) => !n.read).length;

  // Pull real order / ride / support notifications filed by the Worker for this device.
  useEffect(() => {
    let alive = true;
    const tick = () => { if (alive) void syncNotifications(); };
    tick();
    const timer = window.setInterval(tick, 20000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [syncNotifications]);

  return (
    <div className="page">
      <div className="container container-narrow">
        <div className="page-head">
          <div>
            <div className="eyebrow">{t("Inbox", "ইনবক্স")}</div>
            <h1>{t("Notifications", "নোটিফিকেশন")}</h1>
            <p>{unread ? t(`${unread} unread update${unread > 1 ? "s" : ""}`, `${unread}টি অপঠিত আপডেট`) : t("You are all caught up.", "সব পড়া হয়ে গেছে।")}</p>
          </div>
          <button type="button" className="btn btn-sm" disabled={unread === 0} onClick={() => { markAllRead(); notify(t("All marked as read", "সব পড়া হিসেবে চিহ্নিত")); }}>
            <CheckCheck size={16} /> {t("Mark all read", "সব পড়া হয়েছে")}
          </button>
        </div>

        {state.notifications.length === 0 ? (
          <div className="card">
            <EmptyState emoji="🔔" title={t("No notifications yet", "এখনো কোনো নোটিফিকেশন নেই")} text={t("Order, ride, parcel and support updates for this device will show up here.", "এই ডিভাইসের অর্ডার, রাইড, পার্সেল ও সাপোর্টের আপডেট এখানে দেখাবে।")} action={<Link href="/stores/" className="btn btn-primary">{t("Start ordering", "অর্ডার শুরু করুন")}</Link>} />
          </div>
        ) : (
          <div className="list-card">
            {state.notifications.map((n) => (
              <div key={n.id} className="list-row" style={{ background: n.read ? undefined : "color-mix(in srgb, var(--amber) 9%, transparent)" }}>
                <span className="list-icon" aria-hidden>{n.title.toLowerCase().includes("order") ? "🧾" : n.title.toLowerCase().includes("merchant") ? "🏪" : n.title.toLowerCase().includes("rider") ? "🏍️" : n.title.toLowerCase().includes("custom") ? "✍️" : <Bell size={18} />}</span>
                <span className="grow">
                  <b>{pick(locale, n.titleBn, n.title)}</b>
                  <div className="small muted">{pick(locale, n.bodyBn, n.body)}</div>
                  <small className="tiny muted">{formatDate(n.at, locale)}</small>
                </span>
                {!n.read ? <span className="badge badge-amber">{t("New", "নতুন")}</span> : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
