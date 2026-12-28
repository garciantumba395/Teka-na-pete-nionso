# Règles métier validées

Validées par le porteur du projet le 23/12/2026, pour le pilote.

| Sujet | Règle | Où la changer |
| --- | --- | --- |
| Offres de prix | minimum 50 % du prix ; 24 h pour répondre ; 24 h pour payer | `src/lib/fees.ts` (`offers`) |
| Annonce masquée | 24 h pour corriger, puis retrait automatique | `src/lib/fees.ts` (`hiddenFixMs`) |
| Vendeur bloqué | commandes impayées annulées ; payées non remises remboursées ; en route ou livrées : litige | code de modération |
| Acheteur bloqué | ses commandes payées passent en litige | code de modération |
| Frais du coursier | le vendeur les reçoit et paie le coursier (`courier_fee_mode` = vendeur) | réglage administrateur |
| Double validation (retrait bloqué, remboursement noté à la main) | à partir de 100 $ par opération : une personne propose, une autre confirme | table `settings` (`mismatch_review_usd_minor`, en cents), défaut dans `src/lib/fees.ts` |
| Taux de change | 1 $ = 2 350 FC, taux fixe ; sert au plafond par article, au tri et au filtre de prix, et au seuil de double validation (235 000 FC) | `USD_CDF_RATE` dans `src/lib/money.ts` |
| Tarifs en francs | alignés sur le taux : protection minimum 1 175 FC, retrait minimum 11 750 FC, livraison 4 700 / 9 400 / 28 200 FC. Les montants en dollars restent provisoires | `src/lib/fees.ts`, puis table `settings` (qui fait foi en base) |

## Points restés ouverts

- **Solde d'un membre bloqué** : il reste dû, sans outil de versement dans l'application. Les modalités de versement (délai, retenue, justificatifs) sont posées au juriste : question B.10 de `03-dossier-avis-juridique.md`.
- **Risque accepté sur le coursier** : le vendeur peut retirer les frais sans payer le coursier. À surveiller pendant le pilote ; le mode `platform` le supprime, contre un règlement manuel.

Les autres valeurs de `src/lib/fees.ts` (commission de protection de 5 %, frais de retrait de 1 %, plafond de 1 000 USD par article, délais de remise, d'annulation et de colis perdu, tarifs de livraison) ne sont pas couvertes par cette validation.
