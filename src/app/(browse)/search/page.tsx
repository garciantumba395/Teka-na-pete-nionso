import { cleanLine } from "@/lib/text";
import Link from "next/link";
import { AppBar, EmptyState, ListingCard } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getData } from "@/lib/data";
import { ITEM_SORTS, parseItemSort } from "@/lib/discovery";
import { getT } from "@/i18n/server";
import { categoryLabel } from "@/lib/categories";
import { currentUser } from "@/lib/session";
import { seedId } from "@/lib/data/ids";
import { CONDITIONS } from "@/lib/validation";
import type { Condition } from "@/lib/types";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("catalog.search_title") };
}

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function SearchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = cleanLine(one(sp.q)).trim();
  const category = one(sp.category);
  const area = one(sp.area);
  const radius = Number(one(sp.radius)) || 0;
  const maxUsd = Number(one(sp.max)) || 0;
  const brand = cleanLine(one(sp.brand)).trim().slice(0, 40);
  const size = cleanLine(one(sp.size)).trim().slice(0, 20);
  const rawCond = ([] as (string | undefined)[]).concat(sp.condition ?? []);
  const conditions = CONDITIONS.map((c) => c.value).filter((v): v is Condition => rawCond.includes(v));

  const sort = parseItemSort(sp.sort); // agent H : valeur inconnue ignorée
  const me = await currentUser();
  const { t, locale } = await getT(me?.lang);
  const sortLabel = (s: (typeof ITEM_SORTS)[number]) => t(`catalog.sort_${s}`);
  const data = getData();
  const [cats, communes, items] = await Promise.all([
    data.listCategories(),
    data.listAreas(seedId("area-prov-kinshasa")),
    data.listItems({
      q: q || undefined,
      categoryId: category || undefined,
      areaId: area || undefined,
      radiusKm: area && radius ? radius : undefined,
      maxPriceUsdMinor: maxUsd ? Math.round(maxUsd * 100) : undefined,
      brand: brand || undefined,
      sizeLabel: size || undefined,
      conditions: conditions.length ? conditions : undefined,
      sort,
      viewerId: me?.id ?? null,
      limit: 60,
    }),
  ]);
  const parents = cats.filter((c) => c.parentId === null);
  const hasFilters = !!(q || category || area || maxUsd || brand || size || conditions.length);
  // Puce du tri actif : seulement si le tri choisi change quelque chose (« plus récent » est déjà le tri par défaut hors recherche par rayon).
  const sortChip = !!sort && !(sort === "recent" && !(area && radius));
  const activeCat = cats.find((c) => c.id === category);
  const activeArea = communes.find((c) => c.id === area);

  const without = (key: string) => {
    const p = new URLSearchParams();
    const cur: Record<string, string> = { q, category, area, radius: radius ? String(radius) : "", max: maxUsd ? String(maxUsd) : "", brand, size, sort: sort ?? "" };
    for (const [k, v] of Object.entries(cur)) if (v && k !== key && !(key === "area" && k === "radius")) p.set(k, v);
    if (key !== "condition") for (const c of conditions) p.append("condition", c);
    return `/search?${p.toString()}`;
  };

  return (
    <div className="narrow-wide" style={{ maxWidth: "var(--layout-content-max)", margin: "0 auto" }}>
      <AppBar title={t("catalog.search_title")} back="/" />
      <div className="page">
        <form action="/search" className="stack" aria-label={t("catalog.search_filters")}>
          <label className="search">
            <Icon name="search" />
            <input name="q" type="search" defaultValue={q} aria-label={t("catalog.keyword")} placeholder={t("catalog.search_item_placeholder")} enterKeyHint="search" />
          </label>
          <div style={{ display: "grid", gap: "var(--space-8)", gridTemplateColumns: "repeat(auto-fit, minmax(min(150px, 100%), 1fr))" }}>
            <div className="field">
              <label htmlFor="category">{t("catalog.category")}</label>
              <select id="category" name="category" className="input" defaultValue={category}>
                <option value="">{t("catalog.all_f")}</option>
                {parents.map((p) => (
                  <optgroup key={p.id} label={categoryLabel(p, locale)}>
                    <option value={p.id}>{t("catalog.all_in_category", { name: categoryLabel(p, locale) })}</option>
                    {cats.filter((c) => c.parentId === p.id).map((c) => <option key={c.id} value={c.id}>{categoryLabel(c, locale)}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="area">{t("catalog.around")}</label>
              <select id="area" name="area" className="input" defaultValue={area}>
                <option value="">{t("catalog.everywhere")}</option>
                {communes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="radius">{t("catalog.radius")}</label>
              <select id="radius" name="radius" className="input" defaultValue={String(radius || 10)}>
                {[3, 5, 10, 25].map((r) => <option key={r} value={r}>{t("ui.km", { km: r })}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="max">{t("catalog.max_price")}</label>
              <input id="max" name="max" className="input tnum" inputMode="decimal" defaultValue={maxUsd || ""} placeholder={t("catalog.no_limit")} />
            </div>
            <div className="field">
              <label htmlFor="brand">{t("catalog.brand")}</label>
              <input id="brand" name="brand" className="input" maxLength={40} defaultValue={brand} placeholder={t("catalog.all_f")} />
            </div>
            <div className="field">
              <label htmlFor="size">{t("catalog.size")}</label>
              <input id="size" name="size" className="input" maxLength={20} defaultValue={size} placeholder={t("catalog.all_f")} />
            </div>
            <div className="field">
              <label htmlFor="sort">{t("catalog.sort_by")}</label>
              <select id="sort" name="sort" className="input" defaultValue={sort ?? ""}>
                <option value="">{area && radius ? t("catalog.sort_nearest") : t("catalog.sort_recent")}</option>
                {area && radius ? <option value="recent">{t("catalog.sort_recent")}</option> : null}
                {ITEM_SORTS.filter((s) => s !== "recent").map((s) => <option key={s} value={s}>{sortLabel(s)}</option>)}
              </select>
            </div>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexWrap: "wrap", gap: "var(--space-8) var(--space-16)" }}>
            <legend style={{ font: "600 var(--text-sm-size)/var(--text-sm-line) var(--font-sans)", marginBottom: "var(--space-4)" }}>{t("catalog.condition")}</legend>
            {CONDITIONS.map((c) => (
              <label key={c.value} style={{ display: "inline-flex", gap: "var(--space-8)", alignItems: "center", minHeight: "var(--size-touch-min)" }}>
                <input type="checkbox" name="condition" value={c.value} defaultChecked={conditions.includes(c.value)} />
                {t(`catalog.condition_${c.value}`)}
              </label>
            ))}
          </fieldset>
          <button className="btn btn-primary" type="submit">{t("catalog.search_button")}</button>
        </form>

        {(hasFilters || sortChip) && (
          <div className="chips" aria-label={t("catalog.active_filters")}>
            {sort && sortChip && <Link className="chip" href={without("sort")}>{t("catalog.chip_sort", { label: sortLabel(sort) })} <Icon name="x" size={16} /><span className="sr-only">{t("catalog.chip_sort_reset")}</span></Link>}
            {q && <Link className="chip" href={without("q")} aria-label={t("catalog.chip_remove_keyword", { q })}>{t("catalog.chip_keyword", { q })} <Icon name="x" size={16} /></Link>}
            {activeCat && <Link className="chip" href={without("category")} aria-label={t("catalog.chip_remove_category", { name: categoryLabel(activeCat, locale) })}>{categoryLabel(activeCat, locale)} <Icon name="x" size={16} /></Link>}
            {activeArea && <Link className="chip" href={without("area")} aria-label={t("catalog.chip_remove_area", { name: activeArea.name })}>{activeArea.name}{radius ? `, ${t("ui.km", { km: radius })}` : ""} <Icon name="x" size={16} /></Link>}
            {brand && <Link className="chip" href={without("brand")}>{t("catalog.chip_brand", { brand })} <Icon name="x" size={16} /><span className="sr-only">{t("catalog.chip_remove_filter")}</span></Link>}
            {size && <Link className="chip" href={without("size")}>{t("catalog.chip_size", { size })} <Icon name="x" size={16} /><span className="sr-only">{t("catalog.chip_remove_filter")}</span></Link>}
            {conditions.length > 0 && <Link className="chip" href={without("condition")}>{t("catalog.chip_condition", { list: conditions.map((c) => t(`catalog.condition_${c}`)).join(", ") })} <Icon name="x" size={16} /><span className="sr-only">{t("catalog.chip_remove_filter")}</span></Link>}
            {maxUsd > 0 && <Link className="chip" href={without("max")}>{t("catalog.chip_max", { max: maxUsd })} <Icon name="x" size={16} /><span className="sr-only">{t("catalog.chip_remove_filter")}</span></Link>}
          </div>
        )}

        <p role="status" aria-live="polite" className="muted" style={{ margin: 0 }}>
          {t("catalog.results", { count: items.length })}
        </p>

        {items.length === 0 ? (
          <EmptyState title={t("catalog.no_results")} action={hasFilters ? <Link className="btn btn-secondary" href="/search">{t("catalog.clear_filters")}</Link> : undefined}>
            {t("catalog.no_results_hint")}
          </EmptyState>
        ) : (
          <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {items.map((it) => (
              <li key={it.id}><ListingCard item={it} showDistance={!!(area && radius)} /></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
