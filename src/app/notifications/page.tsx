import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NotificationList, type NotificationRow } from "@/components/client/NotificationList";
import { AppBar, EmptyState } from "@/components/ui";
import { INTL_LOCALE } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { getData } from "@/lib/data";
import { describeNotification } from "@/lib/notifications";
import { currentUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("notifications.title") };
}

export default async function NotificationsPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/notifications")}`);
  const { t, locale } = await getT(me.lang);
  // Heures en fuseau fixe : le serveur formate, le navigateur reçoit du texte (aucun écart d'hydratation possible).
  const dateFmt = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" });
  const { items, unreadCount } = await getData().listNotifications(me.id);
  const rows: NotificationRow[] = items.map((n) => ({ id: n.id, read: n.read, dateLabel: dateFmt.format(n.createdAt), ...describeNotification(n, locale) }));
  return (
    <div className="narrow">
      <AppBar title={t("notifications.title")} back="/me" />
      <div className="pad stack">
        {rows.length === 0 ? (
          <EmptyState icon="bell" title={t("notifications.empty_title")}>
            {t("notifications.empty_body")}
          </EmptyState>
        ) : (
          <NotificationList rows={rows} unreadCount={unreadCount} />
        )}
        <Link className="btn btn-ghost" href="/me/notifications">{t("notifications.sms_settings")}</Link>
      </div>
    </div>
  );
}
