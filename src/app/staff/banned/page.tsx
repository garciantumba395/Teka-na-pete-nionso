import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { UnbanButton } from "@/components/client/ModerationForms";
import { AppBar, Banner, EmptyState } from "@/components/ui";
import { INTL_LOCALE } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { reportReasonLabel } from "@/lib/copy";
import { getData } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("staff.banned_title") };
}

/** Membres bloqués et argent qui leur reste dû ; déblocage réservé à l'administration (agent V). */
export default async function StaffBannedPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/staff/banned")}`);
  if (!["support", "admin"].includes(me.role ?? "member")) notFound();
  const { t, locale } = await getT(me.lang);
  const members = await getData().listBannedMembers(me.id);
  const fmt = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kinshasa" });
  return (
    <div className="narrow-wide" style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("staff.banned_title")} back="/staff" />
      <div className="page stack">
        <Banner kind="info" title={t("staff.banned_money_title")}>{t("staff.banned_money_body")}</Banner>
        {members.length === 0 ? <EmptyState icon="check" title={t("staff.no_banned")} /> : (
          <ul className="mod-list">
            {members.map((m) => (
              <li key={m.userId} className="stack mod-card">
                <strong style={{ overflowWrap: "anywhere" }}>{m.displayName}</strong>
                <span className="hint">{t("staff.banned_line", { reason: reportReasonLabel(t, m.reason), date: fmt.format(m.bannedAt) })}</span>
                {m.balances.length === 0 ? <span>{t("staff.banned_no_balance")}</span> : m.balances.map((b) => (
                  <span key={b.currency} className="tnum">
                    {t("staff.banned_balance", { amount: formatMoney(b.availableMinor, b.currency, locale) })}
                    {b.pendingMinor > 0 && <> · {t("staff.banned_pending", { amount: formatMoney(b.pendingMinor, b.currency, locale) })}</>}
                  </span>
                ))}
                {m.openDisputes > 0 && <span className="hint">{t("staff.banned_disputes", { n: m.openDisputes })}</span>}
                {me.role === "admin" && <UnbanButton userId={m.userId} name={m.displayName} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
