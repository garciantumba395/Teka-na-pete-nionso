import type { Metadata } from "next";
import Link from "next/link";
import { AppBar } from "@/components/ui";
import { getData } from "@/lib/data";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("legal.prohibited_title"), description: t("legal.prohibited_description") };
}
export const dynamic = "force-dynamic"; // les règles se modifient en base, sans redéployer

export default async function Page() {
  const { t, locale } = await getT();
  const rules = await getData().listProhibitedRules();
  // Libellé et message d'une règle : traduits par identifiant (espace « prohibited », agent O) ; sinon le texte enregistré en base.
  // Le français reste toujours celui de la base (les règles s'y modifient sans redéployer).
  const ruleText = (id: string, part: "label" | "message", stored: string) => {
    if (locale === "fr") return stored;
    const key = `prohibited.rule_${id}_${part}`;
    const text = t(key);
    return text === key ? stored : text;
  };
  return (
    <div className="narrow">
      <AppBar title={t("legal.prohibited_title")} back="/sell" />
      <div className="pad stack">
        <p style={{ margin: 0 }}>
          {t("legal.prohibited_intro")}
        </p>
        <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }} aria-label={t("legal.prohibited_list_aria")}>
          {rules.map((r) => (
            <li key={r.id} id={r.id} style={{ background: "var(--color-surface)", borderRadius: "var(--radius-md)", padding: "var(--space-16)" }}>
              <h2 className="h2" style={{ margin: 0 }}>{ruleText(r.id, "label", r.label)}</h2>
              <p className="muted" style={{ margin: "var(--space-8) 0 0" }}>{ruleText(r.id, "message", r.message)}</p>
            </li>
          ))}
        </ul>
        <p className="hint" style={{ margin: 0 }}>
          {t("legal.prohibited_hint")}
        </p>
        <Link className="btn btn-secondary" href="/sell">{t("legal.prohibited_back")}</Link>
      </div>
    </div>
  );
}
