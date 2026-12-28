import { describe, expect, it } from "vitest";
import { translatorFor } from "../catalog";
import { LOCALES } from "../config";
import { courierProblem } from "@/components/client/DeliveryChoice";
import { ORDER_STATUSES, orderStatusLabel } from "@/lib/copy";
import { COURIER_ORDER_STATUSES, courierOrderStatusLabel, SHIPMENT_EVENT_KINDS, shipmentEventLabel, shipmentStatusLabel } from "@/lib/copy-courier";
import { formatDateTime, formatDateTimeShort } from "@/lib/datetime";
import { formatMoney } from "@/lib/money";

// Zone M : commande, paiement, portefeuille, coursier. Le français est la référence et ne bouge pas.
describe("zone M : libellés de statut", () => {
  it("la table française est identique au texte d'origine", () => {
    const fr = translatorFor("fr");
    expect(Object.fromEntries(ORDER_STATUSES.map((s) => [s, orderStatusLabel(fr, s)]))).toEqual({
      pending_payment: "En attente de paiement",
      paid: "Payée, remise à organiser",
      in_delivery: "En cours de remise",
      delivered: "Livrée",
      completed: "Terminée",
      disputed: "Litige en cours",
      refunded: "Remboursée",
      cancelled: "Annulée",
      expired: "Expirée",
    });
    expect(Object.fromEntries(COURIER_ORDER_STATUSES.map((s) => [s, courierOrderStatusLabel(fr, s)]))).toEqual({
      paid: "Payée, colis à remettre au coursier",
      in_delivery: "Colis en route",
      delivered: "Livrée, délai de réclamation en cours",
    });
    expect(shipmentEventLabel(fr, "auto_refunded")).toBe("Remboursement automatique : colis jamais livré dans le délai");
  });
  it("chaque statut a un libellé dans chaque langue (repli sur le français pour ln et sw), jamais la clé brute", () => {
    for (const l of LOCALES) {
      const t = translatorFor(l);
      for (const s of ORDER_STATUSES) expect(orderStatusLabel(t, s), `${l}/${s}`).not.toContain("orders.status_");
      for (const k of SHIPMENT_EVENT_KINDS) expect(shipmentEventLabel(t, k), `${l}/${k}`).not.toContain("courier.");
    }
    expect(orderStatusLabel(translatorFor("en"), "paid")).toBe("Paid, hand-over to arrange");
    expect(orderStatusLabel(translatorFor("sw"), "completed")).toBe("Imekamilika");
    expect(orderStatusLabel(translatorFor("ln"), "completed")).toBe("Terminée");
    expect(orderStatusLabel(translatorFor("en"), "inconnu")).toBe("inconnu");
    expect(courierOrderStatusLabel(translatorFor("en"), "completed")).toBeNull();
    expect(courierOrderStatusLabel(translatorFor("en"), "delivered")).toBe("Delivered, claim period running");
    expect(shipmentStatusLabel(translatorFor("en"), "lost_suspected")).toBe("Parcel lost (suspected)");
  });
});

describe("zone M : pluriel, erreurs de saisie, montants, dates", () => {
  it("le nombre d'essais restants s'accorde dans chaque langue", () => {
    expect(translatorFor("fr")("orders.attempts_left", { count: 1 })).toBe("Il te reste 1 essai.");
    expect(translatorFor("fr")("orders.attempts_left", { count: 3 })).toBe("Il te reste 3 essais.");
    expect(translatorFor("en")("orders.attempts_left", { count: 1 })).toBe("You have 1 attempt left.");
    expect(translatorFor("en")("orders.attempts_left", { count: 4 })).toBe("You have 4 attempts left.");
    expect(translatorFor("sw")("orders.attempts_left", { count: 1 })).toBe("Umebakiwa na jaribio 1.");
    expect(translatorFor("sw")("orders.attempts_left", { count: 2 })).toBe("Umebakiwa na majaribio 2.");
    expect(translatorFor("ln")("orders.attempts_left", { count: 2 })).toBe("Il te reste 2 essais."); // repli français : absent en ln volontairement
    expect(translatorFor("fr")("misc_m.order_detail_lot", { count: 3 })).toBe("Détail du lot (3 articles)");
    expect(translatorFor("en")("misc_m.order_detail_lot", { count: 3 })).toBe("Bundle details (3 items)");
  });
  it("courierProblem : dans la langue du traducteur, rien en main propre", () => {
    const base = { method: "courier" as const, areaId: "", landmark: "" };
    expect(courierProblem({ ...base, method: "hand_delivery" }, translatorFor("fr"))).toBeNull();
    expect(courierProblem(base, translatorFor("fr"))).toBe("Choisis ta commune pour la livraison.");
    expect(courierProblem({ ...base, areaId: "a", landmark: "ab" }, translatorFor("fr"))).toBe("Décris un repère pour le coursier (3 caractères au moins).");
    expect(courierProblem(base, translatorFor("en"))).toBe("Choose your commune for the delivery.");
    expect(courierProblem({ ...base, areaId: "a", landmark: "abc" }, translatorFor("en"))).toBeNull();
  });
  it("les montants suivent la langue (séparateurs) et la devise reste celle de la commande", () => {
    expect(formatMoney(123456, "USD", "fr")).not.toBe(formatMoney(123456, "USD", "en"));
    expect(formatMoney(123456, "USD", "en")).toContain("1,234.56");
    expect(formatMoney(5000000, "CDF", "en")).toBe("FC\u00a050,000");
  });
  it("les dates sont toujours en fuseau Africa/Kinshasa, quelle que soit la langue", () => {
    const ms = Date.UTC(2026, 10, 28, 12, 30); // 12:30 UTC = 13:30 à Kinshasa
    for (const l of LOCALES) expect(formatDateTime(ms, l), l).toContain("13:30");
    expect(formatDateTime(ms)).toBe("28 novembre à 13:30");
    expect(formatDateTime(ms, "en")).toMatch(/^28 November/);
    expect(formatDateTimeShort(ms)).toBe("28 nov., 13:30");
    expect(formatDateTimeShort(ms, "en")).toMatch(/^28 Nov/);
  });
});
