import { defineNamespace } from "../define";

// Espace de noms « pay » : formulaire de paiement par mobile money (composant client).
// ln et sw : bêta ; texte lié à l'argent laissé absent (repli sur le français).
export default defineNamespace({
  name: "pay",
  client: true,
  fr: {
    failure_insufficient: "Solde insuffisant sur ton compte mobile money.",
    failure_refused: "Le paiement a été refusé.",
    failure_amount: "Le montant reçu ne correspond pas à la commande. Ne paie pas de nouveau et contacte l'assistance.",
    pending_title: "Valide le paiement sur ton téléphone",
    pending_body: "Entre ton code secret quand le message apparaît. Ne ferme pas cette page, elle se met à jour toute seule.",
    reserved: "Article réservé encore",
    refused_title: "Paiement refusé",
    cannot_pay: "Impossible de payer",
    method: "Moyen de paiement",
    number_label: "Numéro à débiter",
    number_hint: "Tu recevras une demande de validation sur ce numéro.",
    pay_button: "Payer {total}",
    cancel_order: "Annuler la commande",
  },
  en: {
    failure_insufficient: "Not enough balance on your mobile money account.",
    failure_refused: "The payment was declined.",
    failure_amount: "The amount received does not match the order. Don't pay again, contact support.",
    pending_title: "Approve the payment on your phone",
    pending_body: "Enter your secret code when the message appears. Don't close this page, it updates by itself.",
    reserved: "Item held for another",
    refused_title: "Payment declined",
    cannot_pay: "Can't pay",
    method: "Payment method",
    number_label: "Number to charge",
    number_hint: "You will get an approval request on this number.",
    pay_button: "Pay {total}",
    cancel_order: "Cancel the order",
  },
  ln: {},
  sw: {
    method: "Njia ya malipo",
  },
});
