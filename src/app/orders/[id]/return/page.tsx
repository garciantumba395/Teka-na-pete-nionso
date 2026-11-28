import type { Metadata } from "next";
import { StubScreen } from "@/components/ui";
import { getT } from "@/i18n/server";
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("misc_m.stub_return_title") };
}
export default async function Page() {
  const { t } = await getT();
  return <StubScreen id="S12" title={t("misc_m.stub_return_title")} milestone="M3" />;
}
