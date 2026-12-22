import type { Metadata } from "next";
import Link from "next/link";
import { AppBar, EmptyState } from "@/components/ui";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("legal.terms_title") };
}

// Écran S20 : encore à venir (jalon M1). Même rendu que `StubScreen`, avec les textes traduits.
export default async function Page() {
  const { t } = await getT();
  return (
    <div className="narrow">
      <AppBar title={t("legal.terms_title")} back="/" />
      <div className="pad">
        <EmptyState icon="info" title={t("legal.soon_title")} action={<Link className="btn btn-secondary" href="/">{t("legal.back_home")}</Link>}>
          {t("legal.stub_body", { id: "S20", milestone: "M1" })} {t("legal.terms_note")}
        </EmptyState>
      </div>
    </div>
  );
}
