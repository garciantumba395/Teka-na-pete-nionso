# Parité avec l'original

Date : 2026-12-23 · après la tranche 5 (multilingue, offres de prix, modération) · tests : 272 réussis (factice), 274 (PostgreSQL), 3 échecs réussis à la relance (`test-plan.md`), 663 unitaires et contrat, aucun S1 ni S2 ouvert (`bugs.md`).

## Verdict : **pas livrable** (mais proche)

3 des 24 fonctions indispensables ne sont pas faites (score fonctionnel **77,3 / 100**, contre 73,1 avant cette tranche et 39,9 au début) : l'étiquette d'expédition prépayée (remplacée ici par la livraison par coursier local, donc à reclasser ou à écarter), le suivi de colis en temps réel (manuel seulement) et l'application mobile native (seule la version installable existe). Les trois dépendent d'une décision métier ou d'un prestataire, pas de code. Ce qui sépare réellement du pilote est ailleurs : fournisseur de paiement, fournisseur SMS, avis juridique (voir `replica/decisions/`).

## Note sur le score de mise en page (19,9)

**Ne pas le lire comme une mesure.** Une seule comparaison est valable : le premier écran du fil (clone 390 px recadré à 844 px de haut, contre `ref-03-feed-fr.png`). Les autres références sont des planches composites (1 488 à 1 920 px de large, plusieurs écrans par image), sans équivalent d'état ou de taille dans le clone ; leurs scores (24 à 27) ont été écartés. De plus, la référence est un écran de démonstration avec d'autres annonces et d'autres proportions, et le clone ne s'est pas voulu fidèle au pixel (charte propre, `replica-brand` change les couleurs). Pour une vraie mesure : captures de l'original et du clone **au même viewport, dans le même état** (fil connecté, mêmes types d'annonces). Les captures de l'original ne sont pas versionnées (`replica/screens/` est ignoré) ; les images de diff non plus.

## Écarts de comportement (ce que les scores ne voient pas)

| Flux | L'original | Le clone | Décision |
| --- | --- | --- | --- |
| Inscription | e-mail / réseaux sociaux | téléphone + code SMS, aucun mot de passe | **garder** (adapté RDC) |
| Paiement | carte | mobile money asynchrone (attente, refus, paiement tardif remboursé) | **garder** |
| Remise | colis expédié, libération 2 jours après livraison | main propre (code, libération immédiate) **ou** coursier local (libération à 48 h après réception) | **garder** |
| Annulation | libre jusqu'à l'expédition | libre avant paiement ; après paiement, demande que le vendeur accepte, sinon litige | **garder** (protège le vendeur) |
| Problème | litige guidé après livraison | litige guidé avant remise, ou pendant 48 h après réception ; preuves en photos privées ; arbitrage par l'assistance | **garder** |
| Contact | messagerie intégrée | messagerie texte et photo par annonce, rappel de sécurité sur numéro ou lien | **garder** |
| Offres de prix | non confirmé dans les sources (inféré) | offre de l'acheteur, acceptation, refus ou contre-offre ; plancher à 50 % et délais de 24 h | **garder** (validé le 23/12/2026) |
| Confiance | avis après commande | avis des deux parties, note moyenne | **garder** |
| Modération | signalement, masquage, suspension, blocage | idem, blocage permanent compris ; 24 h pour corriger une annonce masquée, retrait automatique ensuite ; catalogue d'articles interdits | **garder** (validé le 23/12/2026) |
| Prévenir les membres | notifications | centre + pastille + SMS critiques ; annulation et étapes du coursier couvertes depuis la tranche 4 | **garder** |
| Langues | langues européennes | français et anglais complets ; swahili à 89 %, lingala à 30 %, repli sur le français | **corriger** : traduire le reste, relecture par des locuteurs natifs |
| Application | iOS et Android natifs | web installable, page hors-ligne | **garder** pour le pilote |

## Les cinq prochaines choses à construire ou à décider

1. **Choisir le fournisseur de paiement mobile money et le fournisseur SMS** : `replica/decisions/01` et `02`. Tout fonctionne avec des factices ; c'est le vrai bloc avant tout lancement. **À faire par vous** (comptes, clés).
2. **Avis juridique** : `replica/decisions/03`, en premier la question du séquestre (agrément ou licence du fournisseur de paiement), avant de signer.
3. **Test sur un vrai téléphone** (service worker, installation, appareil photo, photos HEIC, 3G lente) : `replica/decisions/04`. **À faire par vous.**
4. **Relecture du swahili et du lingala** par des locuteurs natifs, en priorité : code de remise, remboursements, retraits, SMS. Puis traduire les écrans récents, encore en français et en anglais seulement.
5. **Informer l'acheteur quand son remboursement tarde** : l'application lui annonce le remboursement dès l'annulation, même si le fournisseur ne l'a pas encore exécuté.

Fait depuis la version précédente : écran et relance des remboursements refusés, écran d'assistance pour les écarts de paiement, contrôle du montant et de la devise des paiements (BUG-012), multilingue, offres de prix.

Ensuite : carte de recherche, retours, compte Pro. Puis `/replica-entrepreneur` pour le positionnement : la parité fonctionnelle du cœur est atteinte.

---

## Parity: 77.3 / 100

features 77.3  (51 counted, must-haves 21 of 24 done)

Not shippable yet: 3 must-have features are not done.

By area, weakest first
- pro                            0.0  (2 features)
- monétisation                   0.0  (1 features)
- livraison                     18.8  (3 features)
- engagement                    50.0  (1 features)
- plateforme                    50.0  (1 features)
- vente                         70.6  (9 features)
- découverte                    78.9  (9 features)
- compte                        85.7  (3 features)
- messagerie                    85.7  (3 features)
- litiges                       85.7  (8 features)
- modération                   100.0  (3 features)
- catalogue                    100.0  (1 features)
- paiement                     100.0  (6 features)
- confiance                    100.0  (1 features)

Missing, in build order
- [must] livraison: Étiquette d'expédition prépayée, no  ([SRC] how_it_works; à remplacer par logistique locale)
- [must] livraison: Suivi de colis en temps réel, partial  ([SRC] how_it_works | Frise et historique horodaté renseignés à la main par le vendeur (coursier indépendant) ; pas de suivi en temps réel ni d'intégration à un transporteur)
- [must] plateforme: Application mobile iOS et Android, partial  ([SRC] /app | Application web installable (PWA) ; aucune application native ni publication sur les boutiques)
- [should] litiges: Retour sous 5 jours ouvrés (retour payé par l'acheteur), no  ([SRC] refund policy)
- [should] livraison: Dépôt en point relais ou collecte à domicile, no  ([SRC] how_it_works)
- [should] monétisation: Mise en avant payante d'annonce (bump), no  ([SRC] catalog-rules (existence); prix et mécanique non lus)
- [should] vente: Taille de colis choisie par le vendeur, no  ([IMG?] capture 6 « Package size »)
- [should] compte: Vérification de compte, partial  ([SRC] safety (existence confirmée) | Numéro vérifié seulement ; pièce d'identité non construite)
- [should] découverte: Recherche par rayon de distance avec carte, partial  ([IMG?] capture 7. Exige des coordonnées sur les annonces (schéma à compléter) | Rayon autour d'une commune (3 à 25 km), tri par distance. Pas de carte)
- [should] découverte: Retrait en personne (option et filtre), partial  ([IMG?] captures 6 et 7 (maquettes possibles). Mode par défaut en RDC | Seul mode de remise du MVP. Pas d'option ni de filtre)
- [should] engagement: Notifications (push / email), partial  ([INF] | Notifications internes (22 types) + pastille ; SMS pour 5 événements (commande payée, litige ouvert et résolu, demande d'annulation, colis remis) avec préférences et plafond de 5 par jour et par numéro (fournisseur console factice) ; rappels et expirations par tâche planifiée. Pas de push ni d'e-mail)
- [should] litiges: Colis perdu : enquête après 25 jours ouvrés, partial  ([SRC] refund policy; adapter aux délais locaux | « Colis non reçu » ouvre un litige ; remboursement automatique après 10 jours (PLACEHOLDER) sans livraison. Pas d'enquête transporteur)
- [should] messagerie: Filtre anti-spam dans les messages, partial  ([SRC] safety | Détection de numéro et de lien : message remis avec un rappel (pas de blocage ni de modération))
- [could] découverte: Marques récentes dans la recherche de marque, no  ([IMG?] capture 6)
- [could] découverte: Recherche enregistrée (marque-page), no  ([IMG?] capture 7)
- [could] pro: Compte Pro avec vérification société, no  ([SRC] vinted.fr/pro)
- [could] pro: Retour 14 jours obligatoire pour vendeurs Pro, no  ([SRC] pro; dépend du droit local)
- [could] vente: Choix des matières (max 3), no  ([SRC] catalog-rules)
- [could] vente: Couleurs de l'article (jusqu'à 2), no  ([IMG?] capture 6)
- [could] vente: Intérêt pour l'échange (swap), no  ([IMG?] capture 6)

Left out on purpose (not scored)
- Scoring de risque prédictif (fraude): [SRC] safety; basé sur les données de l'original; version simple à la place
- Rapports de transparence DSA: [SRC] safety; obligation UE sans équivalent direct
- Vinted Go (casiers automatiques): [SRC] newsroom; matériel et partenariats hors périmètre
- Régie publicitaire B2B: [SRC] /advertising; hors périmètre initial
- Réseau de membres et catalogue existant: l'audience n'est pas clonable
- Connexion avec Facebook, Google ou Apple: [IMG] capture 4. Remplacée par téléphone + OTP (identité = numéro)

Yours, not in the original (not scored)
- Paiement mobile money (M-Pesa / MTN MoMo / Orange Money / Airtel / Wave)
- Paiement à la livraison (option)
- Remise en main propre avec code de confirmation
- Livreurs et coursiers locaux (motos) intégrés
- Localisation par repère / partage de position
- Mode léger : PWA et images compressées
- Multilingue (FR / EN + langues locales)
- Multi-devises locales et plafonds adaptés
- Partage d'annonce et notifications WhatsApp
- Vérification par numéro de téléphone (puis pièce d'identité)
