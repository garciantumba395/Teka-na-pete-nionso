import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FollowEditor } from "@/components/client/FollowEditor";
import { AppBar } from "@/components/ui";
import { getData } from "@/lib/data";
import { getT } from "@/i18n/server";
import { currentUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("account.prefs_title") };
}

// Marques et tailles suivies : elles alimentent la section « Pour toi » de l'accueil.
export default async function PreferencesPage() {
  const me = await currentUser();
  if (!me) redirect("/signin?next=/me/preferences");
  const { t } = await getT(me.lang);
  const follows = await getData().getFollows(me.id);
  return (
    <div className="narrow">
      <AppBar title={t("account.prefs_title")} back="/me" />
      <div className="pad stack-lg">
        <p className="muted" style={{ margin: 0 }}>
          {t("account.prefs_intro")}
        </p>
        <section aria-labelledby="brands" className="stack">
          <h2 id="brands" className="h2">{t("account.brands_title")}</h2>
          <FollowEditor kind="brand" initial={follows.brands} />
        </section>
        <section aria-labelledby="sizes" className="stack">
          <h2 id="sizes" className="h2">{t("account.sizes_title")}</h2>
          <FollowEditor kind="size" initial={follows.sizes} />
        </section>
      </div>
    </div>
  );
}
