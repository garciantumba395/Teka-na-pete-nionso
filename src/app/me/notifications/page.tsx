import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NotificationPrefs } from "@/components/client/NotificationPrefs";
import { AppBar, Banner } from "@/components/ui";
import { getData } from "@/lib/data";
import { getT } from "@/i18n/server";
import { currentUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("account.notif_settings_title") };
}

export default async function NotificationSettingsPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/me/notifications")}`);
  const { t } = await getT(me.lang);
  const prefs = await getData().getNotificationPreferences(me.id);
  return (
    <div className="narrow">
      <AppBar title={t("account.notif_settings_title")} back="/notifications" />
      <div className="pad stack-lg">
        <Banner kind="info" title={t("account.notif_banner_title")}>
          {t("account.notif_banner_body")}
        </Banner>
        <NotificationPrefs initial={prefs} />
      </div>
    </div>
  );
}
