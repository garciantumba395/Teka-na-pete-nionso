import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppBar, Banner } from "@/components/ui";
import { getT } from "@/i18n/server";
import { getData } from "@/lib/data";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("staff.rules_meta") };
}

export default async function StaffRulesPage() {
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent("/staff/rules")}`);
  if (!["moderator", "support", "admin"].includes(me.role ?? "member")) notFound();
  const { t } = await getT(me.lang);
  const rules = await getData().listProhibitedRules();
  // Libellés traduits par règle (clés prohibited.rule_<id>_label / _message, agent O) ; à défaut, le texte de la règle.
  const tr = (key: string, fallback: string) => { const v = t(key); return v === key ? fallback : v; };
  return (
    <div className="narrow-wide" style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("staff.rules_title")} back="/staff" />
      <div className="page stack">
        <Banner kind="warn" title={t("staff.rules_banner_title")}>
          {t("staff.rules_banner_body")}
        </Banner>
        <p className="muted" style={{ margin: 0 }}>
          {t("staff.rules_count", { n: rules.length })}
        </p>
        <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {rules.map((r) => (
            <li key={r.id} style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
              <strong>{tr(`prohibited.rule_${r.id}_label`, r.label)}</strong> <span className="hint">({r.id})</span>
              <p className="muted" style={{ margin: "var(--space-8) 0 0" }}>{tr(`prohibited.rule_${r.id}_message`, r.message)}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
