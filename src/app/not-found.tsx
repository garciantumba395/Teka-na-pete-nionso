import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { getT } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getT();
  return (
    <div className="page narrow">
      <EmptyState heading icon="search" title={t("misc_k.not_found_title")} action={<Link className="btn btn-primary" href="/">{t("misc_k.back_home")}</Link>}>
        {t("misc_k.not_found_body")}
      </EmptyState>
    </div>
  );
}
