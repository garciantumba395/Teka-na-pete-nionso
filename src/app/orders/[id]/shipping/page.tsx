import type { Metadata } from "next";
import { StubScreen } from "@/components/ui";
import { getT } from "@/i18n/server";
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("misc_m.stub_shipping_title") };
}
export default async function Page() {
  const { t } = await getT();
  return <StubScreen id="S10" title={t("misc_m.stub_shipping_title")} milestone="M2">{t("misc_m.stub_shipping_body")}</StubScreen>;
}
