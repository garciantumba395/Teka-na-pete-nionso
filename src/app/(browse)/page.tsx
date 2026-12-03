import Link from "next/link";
import { EmptyState, ListingCard } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getData } from "@/lib/data";
import { seedId } from "@/lib/data/ids";
import { APP_NAME } from "@/lib/copy";
import { currentUser } from "@/lib/session";
import { getT } from "@/i18n/server";
import { categoryLabel } from "@/lib/categories";

export default async function HomePage() {
  const data = getData();
  const me = await currentUser();
  const { t, locale } = await getT(me?.lang);
  // agent H : « Pour toi » (membre connecté seulement, l'accueil du visiteur est inchangé) ; la liste générale n'en répète aucune annonce.
  const [cats, general, follows, forYou] = await Promise.all([
    data.listCategories(),
    data.listItems({ limit: 36, viewerId: me?.id ?? null }),
    me ? data.getFollows(me.id) : null,
    me ? data.listForYou(me.id) : [],
  ]);
  const seen = new Set(forYou.map((i) => i.id));
  const items = general.filter((i) => !seen.has(i.id)).slice(0, 24);
  const followsNothing = !!follows && follows.brands.length + follows.sizes.length === 0;
  const top = cats.filter((c) => c.parentId === null);
  return (
    <div className="page">
      <form action="/search" role="search" className="search" aria-label={t("catalog.search_on", { app: APP_NAME })}>
        <Icon name="search" />
        <input name="q" type="search" aria-label={t("catalog.search_item_label")} placeholder={t("catalog.search_item_placeholder")} enterKeyHint="search" />
      </form>

      <nav aria-label={t("catalog.categories_nav")} className="chips">
        {top.map((c) => (
          <Link key={c.id} className="chip" href={`/search?category=${c.id}`}>{categoryLabel(c, locale)}</Link>
        ))}
        <Link className="chip" href={`/search?area=${seedId("area-com-gombe")}&radius=10`}>{t("catalog.near_me")}</Link>
      </nav>

      {me && (
        <section aria-labelledby="for-you" className="for-you">
          <h2 id="for-you" className="h2">{t("catalog.for_you")}</h2>
          {followsNothing ? (
            <div className="for-you-invite">
              <span>{t("catalog.for_you_follow_hint")}</span>
              <Link className="btn btn-secondary" href="/me/preferences">{t("catalog.for_you_personalise")}</Link>
            </div>
          ) : forYou.length === 0 ? (
            <div className="for-you-invite">
              <span>{t("catalog.for_you_none")}</span>
              <Link className="btn btn-secondary" href="/me/preferences">{t("catalog.for_you_edit")}</Link>
            </div>
          ) : (
            <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {forYou.map((it) => (
                <li key={it.id}><ListingCard item={it} /></li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="latest">
        <h1 id="latest" className="h2" style={{ marginBottom: "var(--space-12)" }}>{t("catalog.latest")}</h1>
        {items.length === 0 ? (
          <EmptyState title={t("catalog.none_yet")} action={<Link className="btn btn-primary" href="/sell">{t("catalog.sell_item")}</Link>}>
            {t("catalog.be_first")}
          </EmptyState>
        ) : (
          <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {items.map((it) => (
              <li key={it.id}><ListingCard item={it} /></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
