"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./api";
import { useI18n } from "@/i18n/client";

export function LogoutButton() {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn btn-secondary"
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={async () => {
        setBusy(true);
        try {
          await api("/auth/logout", { body: {} });
        } finally {
          router.push("/");
          router.refresh();
        }
      }}
    >
      {t("account.logout")}
    </button>
  );
}
