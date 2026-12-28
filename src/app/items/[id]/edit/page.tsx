import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SellForm } from "@/components/client/SellForm";
import { AppBar, Banner } from "@/components/ui";
import { INTL_LOCALE } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { reportReasonLabel } from "@/lib/copy";
import { getData } from "@/lib/data";
import { seedId } from "@/lib/data/ids";
import { currentUser } from "@/lib/session";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("sell.fix_title") };
}

/** Correction d'une annonce masquée par la modération, réservée à son vendeur et au délai en cours (agent V). */
export default async function FixItemPage({ params }: Props) {
  const { id } = await params;
  const me = await currentUser();
  if (!me) redirect(`/signin?next=${encodeURIComponent(`/items/${id}/edit`)}`);
  const data = getData();
  const item = await data.getItem(id, me.id);
  if (!item || item.sellerId !== me.id) notFound();
  const mod = item.moderation;
  if (!mod?.canFix) redirect(`/items/${id}`); // déjà renvoyée, délai dépassé ou jamais masquée : la fiche l'explique
  const { t, locale } = await getT(me.lang);
  const [categories, areas] = await Promise.all([data.listCategories(), data.listAreas(seedId("area-prov-kinshasa"))]);
  const fmt = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kinshasa" });
  return (
    <div className="narrow">
      <AppBar title={t("sell.fix_title")} back={`/items/${id}`} />
      <div className="pad stack-lg">
        <Banner kind="warn" title={t("catalog.hidden_reason", { reason: reportReasonLabel(t, mod.reason) })}>
          {mod.fixUntil ? t("catalog.hidden_fix_until", { date: fmt.format(mod.fixUntil) }) : t("catalog.hidden_fix_any")}
        </Banner>
        <SellForm
          categories={categories} areas={areas} defaultAreaId={item.areaId}
          edit={{
            itemId: item.id, title: item.title, description: item.description, categoryId: item.categoryId, condition: item.condition,
            sizeLabel: item.sizeLabel ?? "", brand: item.brand ?? "", price: String(item.priceMinor / 100), currency: item.currency, photos: item.photos,
          }}
        />
      </div>
    </div>
  );
}
