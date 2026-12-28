import Link from "next/link";
import { redirect } from "next/navigation";
import { AppBar, EmptyState, ListingCard } from "@/components/ui";
import { getData } from "@/lib/data";
import { currentUser } from "@/lib/session";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("catalog.favourites_title") };
}

// S17 : les annonces que le membre a mises en favori. Il ne voit que les siennes ; une annonce masquée ou retirée n'y figure plus.
export default async function FavouritesPage() {
  const me = await currentUser();
  if (!me) redirect("/signin?next=/favourites");
  const { t } = await getT(me.lang);
  const items = await getData().listFavourites(me.id);
  return (
    <div style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("catalog.favourites_title")} back="/me" />
      <div className="page stack">
        <p role="status" aria-live="polite" className="muted" style={{ margin: 0 }}>
          {t("catalog.favourites_summary", { count: items.length })}
        </p>
        {items.length === 0 ? (
          <EmptyState icon="heart" title={t("catalog.favourites_empty")} action={<Link className="btn btn-primary" href="/">{t("catalog.see_listings")}</Link>}>
            {t("catalog.favourites_empty_hint")}
          </EmptyState>
        ) : (
          <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {items.map((it) => (
              <li key={it.id}><ListingCard item={it} favouriteVariant="list" /></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
