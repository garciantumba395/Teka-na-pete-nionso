import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/client/SignInForm";
import { safeNext } from "@/components/client/api";
import { AppBar } from "@/components/ui";
import { APP_NAME } from "@/lib/copy";
import { getT } from "@/i18n/server";
import { LanguageSwitcher } from "@/components/client/LanguageSwitcher";
import { currentUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("auth.title") };
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const target = safeNext(next);
  if (await currentUser()) redirect(target);
  const { t } = await getT();
  return (
    <div className="narrow">
      <AppBar title={t("auth.title")} back="/" />
      <div className="pad stack-lg">
        <p style={{ margin: 0 }}>
          {t("auth.welcome", { app: APP_NAME })}
        </p>
        <SignInForm next={target} />
        <LanguageSwitcher />
      </div>
    </div>
  );
}
