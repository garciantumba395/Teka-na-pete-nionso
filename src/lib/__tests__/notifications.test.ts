import { describe, expect, it } from "vitest";
import { describeNotification, NOTIFICATION_KINDS, SMS_KIND_CATEGORY, smsText } from "../notifications";

describe("notifications : textes et liens", () => {
  const payload = { conversationId: "c1", orderId: "o1", disputeId: "d1", itemTitle: "Robe", senderName: "Marie", count: 3, role: "buyer" as const, rating: 5, until: 1_700_000_000_000 };

  it("chaque type a un titre et un détail en français, et un lien relatif au site ou aucun", () => {
    for (const kind of NOTIFICATION_KINDS) {
      const d = describeNotification({ kind, payload });
      expect(d.title.length, kind).toBeGreaterThan(3);
      expect(d.body.length, kind).toBeGreaterThan(10);
      if (d.href !== null) expect(d.href, kind).toMatch(/^\/[a-z]/);
    }
  });

  it("le message regroupé indique le nombre de messages non lus ; le lien mène à la conversation", () => {
    const d = describeNotification({ kind: "message_received", payload });
    expect(d.body).toContain("3 messages non lus");
    expect(d.href).toBe("/inbox/c1");
    expect(describeNotification({ kind: "message_received", payload: { ...payload, count: 1 } }).body).not.toContain("non lus");
  });

  it("le signalement traité ne révèle aucune décision", () => {
    expect(describeNotification({ kind: "report_handled", payload: {} }).body).toBe("Merci pour ton signalement : notre équipe l'a traité.");
  });

  it("la fin de suspension s'affiche en fuseau fixe Africa/Kinshasa", () => {
    // 2023-11-14 22:13 UTC = 23:13 à Kinshasa (UTC+1) : même jour, quel que soit le fuseau du serveur
    expect(describeNotification({ kind: "suspension", payload: { until: Date.UTC(2023, 10, 14, 23, 30) } }).body).toContain("15 novembre 2023");
  });

  it("SMS : seulement le sous-ensemble critique, texte court sans chiffre ni donnée sensible", () => {
    // agent F : « demande d'annulation reçue » et « colis remis au coursier » rejoignent les SMS critiques, dans la catégorie « commandes »
    expect(Object.keys(SMS_KIND_CATEGORY).sort()).toEqual(["cancel_requested", "dispute_opened", "dispute_resolved", "order_paid", "parcel_handed"]);
    expect(SMS_KIND_CATEGORY.cancel_requested).toBe("orders");
    expect(SMS_KIND_CATEGORY.parcel_handed).toBe("orders");
    for (const kind of NOTIFICATION_KINDS) {
      const t = smsText(kind);
      if (!(kind in SMS_KIND_CATEGORY)) expect(t, kind).toBeNull();
      else {
        expect(t!.length, kind).toBeLessThanOrEqual(160);
        expect(t, kind).not.toMatch(/\d/);
      }
    }
  });
});

// ---- agent N : langues
describe("notifications : langues", () => {
  const payload = { conversationId: "c1", orderId: "o1", disputeId: "d1", itemTitle: "Robe", senderName: "Marie", count: 3, role: "buyer" as const, rating: 5, until: Date.UTC(2023, 10, 14, 23, 30) };
  const LOCALES = ["fr", "en", "ln", "sw"] as const;

  it("chaque type se décrit dans chaque langue, sans clé brute ni variable non remplacée", () => {
    for (const locale of LOCALES) {
      for (const kind of NOTIFICATION_KINDS) {
        for (const role of ["buyer", "seller"] as const) {
          const d = describeNotification({ kind, payload: { ...payload, role } }, locale);
          for (const txt of [d.title, d.body]) {
            expect(txt, `${locale}/${kind}`).not.toMatch(/notifytexts\.|\{[a-z_]+\}/);
            expect(txt.length, `${locale}/${kind}`).toBeGreaterThan(3);
          }
        }
      }
    }
  });

  it("l'anglais est écrit en anglais, avec la date de suspension en fuseau fixe", () => {
    const d = describeNotification({ kind: "suspension", payload }, "en");
    expect(d.title).toBe("Account suspended");
    expect(d.body).toContain("15 November 2023");
    expect(describeNotification({ kind: "message_received", payload }, "en").body).toBe("3 unread messages about “Robe”.");
    expect(describeNotification({ kind: "review_received", payload }, "en").body).toContain("(5 out of 5)");
    expect(describeNotification({ kind: "parcel_received", payload }, "en").body).toMatch(/in \d+ hours/);
  });

  it("la langue absente retombe sur le français, jamais sur une clé", () => {
    expect(describeNotification({ kind: "order_paid", payload }, "ln").title).toBe("Commande payée");
    expect(describeNotification({ kind: "order_paid", payload }).title).toBe("Commande payée");
  });

  it("SMS : chaque langue, 160 caractères au plus, sans chiffre ; ln retombe sur le français ; les types non critiques n'ont pas de SMS", () => {
    for (const locale of LOCALES) {
      for (const kind of NOTIFICATION_KINDS) {
        const t = smsText(kind, locale);
        if (!(kind in SMS_KIND_CATEGORY)) { expect(t, `${locale}/${kind}`).toBeNull(); continue; }
        expect(t!.length, `${locale}/${kind}`).toBeLessThanOrEqual(160);
        expect(t, `${locale}/${kind}`).not.toMatch(/\d|\{|notifytexts/);
      }
    }
    expect(smsText("order_paid", "en")).toMatch(/has just been paid/);
    expect(smsText("order_paid", "ln")).toBe(smsText("order_paid", "fr"));
    expect(smsText("order_paid")).toBe(smsText("order_paid", "fr"));
  });

  it("SMS en swahili : alphabet GSM seulement (pas d'accent qui double le coût)", () => {
    for (const kind of Object.keys(SMS_KIND_CATEGORY) as (keyof typeof SMS_KIND_CATEGORY)[]) {
      const sw = smsText(kind, "sw")!;
      if (sw !== smsText(kind, "fr")) expect(sw).toMatch(/^[\x20-\x7E]+$/); // traduit ; sinon repli français (accents, inchangé)
    }
  });
});
