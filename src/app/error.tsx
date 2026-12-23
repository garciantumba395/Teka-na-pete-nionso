"use client";

import { EmptyState } from "@/components/ui";
import { useI18n } from "@/i18n/client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <div className="page narrow">
      <EmptyState
        icon="info"
        title={t("misc_k.error_title")}
        action={<button className="btn btn-primary" onClick={() => reset()}>{t("common.retry")}</button>}
      >
        {t("misc_k.error_body")}
      </EmptyState>
    </div>
  );
}
