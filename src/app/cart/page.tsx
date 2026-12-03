import Link from "next/link";
import { redirect } from "next/navigation";
import { CartLots } from "@/components/client/CartLots";
import { AppBar, EmptyState } from "@/components/ui";
import { getData } from "@/lib/data";
import { currentUser } from "@/lib/session";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("cart.title") };
}

// ---- agent J : lots (panier d'un même vendeur)
export default async function CartPage() {
  const me = await currentUser();
  if (!me) redirect("/signin?next=/cart");
  const { t } = await getT(me.lang);
  const cart = await getData().getCart(me.id);
  return (
    <div className="narrow">
      <AppBar title={t("cart.title")} back="/me" />
      <div className="pad stack-lg">
        {cart.lots.length === 0 ? (
          <EmptyState icon="info" title={t("cart.empty")} action={<Link className="btn btn-secondary" href="/">{t("cart.see_listings")}</Link>}>
            {t("cart.empty_hint")}
          </EmptyState>
        ) : (
          <>
            <p className="hint" style={{ margin: 0 }}>
              {t("cart.intro", { count: cart.count })}
            </p>
            <CartLots lots={cart.lots} />
          </>
        )}
      </div>
    </div>
  );
}
