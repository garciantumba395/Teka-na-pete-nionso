import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LanguageSwitcher } from "@/components/client/LanguageSwitcher";
import { LogoutButton } from "@/components/client/LogoutButton";
import { Icon } from "@/components/icons";
import { AppBar, Avatar, EmptyState, Stars } from "@/components/ui";
import { getData } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { getT } from "@/i18n/server";
import { currentUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("account.profile_title") };
}

export default async function MePage() {
  const me = await currentUser();
  if (!me) redirect("/signin?next=/me");
  const { t, locale } = await getT(me.lang);
  const orders = await getData().listMyOrders(me.id);
  const unread = await getData().countUnreadNotifications(me.id);
  const cartCount = (await getData().getCart(me.id)).count; // ---- agent J
  return (
    <div className="narrow">
      <AppBar title={t("account.profile_title")} />
      <div className="pad stack-lg">
        <div className="seller" style={{ padding: 0 }}>
          <Avatar name={me.displayName} size={56} />
          <div className="who"><strong style={{ fontSize: "var(--text-lg-size)" }}>{me.displayName}</strong><Stars value={me.ratingAvg} count={me.ratingCount} /></div>
        </div>

        <nav aria-label={t("account.nav_aria")}>
          <Link href="/notifications" className="row row-link">
            <span className="lead"><Icon name="bell" /> {t("account.notifications")}</span>
            {unread > 0 ? <><span className="pastille" aria-hidden="true">{unread}</span><span className="sr-only">{t("account.unread", { count: unread })}</span></> : <Icon name="chev" />}
          </Link>
          <Link href="/cart" className="row row-link"><span className="lead"><Icon name="cart" /> {cartCount > 0 ? t("account.cart_count", { n: cartCount }) : t("account.cart")}</span><Icon name="chev" /></Link>
          <Link href="/wallet" className="row row-link"><span className="lead"><Icon name="wallet" /> {t("account.wallet")}</span><Icon name="chev" /></Link>
          <Link href="/sell" className="row row-link"><span className="lead"><Icon name="plus" /> {t("account.sell")}</span><Icon name="chev" /></Link>
          <Link href="/favourites" className="row row-link"><span className="lead"><Icon name="heart" /> {t("account.favourites")}</span><Icon name="chev" /></Link>
          <Link href="/me/preferences" className="row row-link"><span className="lead"><Icon name="search" /> {t("account.preferences_link")}</span><Icon name="chev" /></Link>
          {["moderator", "support", "admin"].includes(me.role ?? "member") && <Link href="/staff" className="row row-link"><span className="lead"><Icon name="shield" /> {t("account.support")}</span><Icon name="chev" /></Link>}
          <Link href={`/members/${me.id}`} className="row row-link"><span className="lead"><Icon name="user" /> {t("account.public_profile")}</span><Icon name="chev" /></Link>
        </nav>

        <section aria-labelledby="orders" className="stack">
          <h2 id="orders" className="h2">{t("account.orders_title")}</h2>
          {orders.length === 0 ? (
            <EmptyState icon="info" title={t("account.orders_empty_title")} action={<Link className="btn btn-secondary" href="/">{t("account.browse_listings")}</Link>}>
              {t("account.orders_empty_body")}
            </EmptyState>
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {orders.map((o) => (
                <li key={o.id}>
                  <Link href={`/orders/${o.id}`} className="row row-link">
                    <span style={{ minWidth: 0 }}>
                      <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.items.length > 1 ? t("account.order_more", { title: o.items[0]?.title ?? t("account.order_fallback"), count: o.items.length - 1 }) : (o.items[0]?.title ?? t("account.order_fallback"))}</strong>
                      <span className="hint">{o.viewerRole === "buyer" ? t("account.role_buyer") : t("account.role_seller")} · {t(`account.status_${o.status}`)}</span>
                    </span>
                    <span className="price tnum">{formatMoney(o.viewerRole === "buyer" ? o.totalMinor : o.itemsMinor, o.currency, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <LanguageSwitcher />

        <LogoutButton />
      </div>
    </div>
  );
}
