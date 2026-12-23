import { describe, expect, it } from "vitest";
import { translatorFor } from "../catalog";
import { LOCALES } from "../config";

// Agent K : clés construites dynamiquement (par type de suivi, par état de commande, par catégorie de SMS) et pluriels.
describe("espaces account / auth / legal / misc_k", () => {
  const fr = translatorFor("fr");
  const en = translatorFor("en");

  it("chaque clé dynamique existe en français et en anglais", () => {
    const keys = [
      ...["brand", "size"].flatMap((k) => ["follow_empty", "follow_list", "follow_add", "follow_placeholder", "follow_max", "follow_need", "follow_added"].map((p) => `account.${p}_${k}`)),
      ...["pending_payment", "paid", "in_delivery", "delivered", "completed", "disputed", "refunded", "cancelled", "expired"].map((s) => `account.status_${s}`),
      ...["orders", "disputes"].flatMap((c) => [`account.sms_${c}_label`, `account.sms_${c}_hint`]),
    ];
    for (const k of keys) {
      expect(fr(k), k).not.toBe(k);
      expect(en(k), k).not.toBe(k);
    }
  });

  it("le français reste inchangé (non lues, autres, libellés)", () => {
    expect(fr("account.unread", { count: 1 })).toBe("1 non lue");
    expect(fr("account.unread", { count: 3 })).toBe("3 non lues");
    expect(fr("account.order_more", { title: "Robe", count: 1 })).toBe("Robe + 1 autre");
    expect(fr("account.order_more", { title: "Robe", count: 2 })).toBe("Robe + 2 autres");
    expect(fr("account.cart_count", { n: 3 })).toBe("Mon panier (3)");
    expect(fr("auth.resend_in", { n: 12 })).toBe("Renvoyer dans 12 s");
    expect(fr("auth.otp_digit", { label: "Code à 6 chiffres", i: 2, n: 6 })).toBe("Code à 6 chiffres, chiffre 2 sur 6");
    expect(fr("account.follow_added_brand", { value: "Zara" })).toBe("Marque ajoutée : Zara.");
    expect(fr("account.follow_max_size", { max: 10 })).toBe("Tu suis déjà 10 tailles. Retires-en une pour en ajouter.");
  });

  it("pluriels anglais et repli du lingala sur le français quand la clé est absente", () => {
    expect(en("account.order_more", { title: "Dress", count: 1 })).toBe("Dress + 1 other");
    expect(en("account.order_more", { title: "Dress", count: 4 })).toBe("Dress + 4 others");
    expect(translatorFor("ln")("account.sms_orders_hint")).toBe(fr("account.sms_orders_hint"));
  });

  it("le texte « mode démonstration » se découpe autour du code dans toutes les langues", () => {
    for (const l of LOCALES) {
      const parts = translatorFor(l)("auth.demo_body", { code: "{code}" }).split("{code}");
      expect(parts, l).toHaveLength(2);
    }
  });
});
