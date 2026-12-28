import { redirect } from "next/navigation";
import { SellForm } from "@/components/client/SellForm";
import { AppBar } from "@/components/ui";
import { getData } from "@/lib/data";
import { seedId } from "@/lib/data/ids";
import { currentUser } from "@/lib/session";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("sell.title") };
}

export default async function SellPage() {
  const me = await currentUser();
  if (!me) redirect("/signin?next=/sell");
  const { t } = await getT(me.lang);
  const data = getData();
  const [categories, areas] = await Promise.all([data.listCategories(), data.listAreas(seedId("area-prov-kinshasa"))]);
  return (
    <div className="narrow">
      <AppBar title={t("sell.title")} back="/" />
      <div className="pad">
        <SellForm categories={categories} areas={areas} defaultAreaId={me.areaId} />
      </div>
    </div>
  );
}
