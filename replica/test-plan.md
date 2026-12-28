# Plan de test : marketplace RDC (reconstruction de Vinted, jalon M0)

Build : voir `git log`. Date : 2026-11-27. Environnement : local, serveur de développement, données de démonstration.
Deux exécutions : **couche factice** (`npm run test:e2e`) et **PostgreSQL** (`npm run test:e2e:pg`). Paiement et SMS factices dans les deux.

**Règle** : on teste *notre* clone. Aucune requête n'est envoyée au service d'origine.

## Légende

- **type** : H = chemin nominal, E = cas limite, N = cas négatif, G = « écart connu » (fonction non construite, on vérifie seulement que l'écran répond proprement).
- **auto** : `e2e` = automatisé (Playwright, `e2e/specs/`), `manuel` = à faire à la main (voir fin du document), `—` = sans objet.
- **résultats** : voir « Couverture » en bas de page (le rapport brut est `test-results/report.json`, régénéré à chaque exécution).
- Les fonctions **non construites** (F03 à F08, sauf routes) ne sont **pas comptées comme réussies** : voir « Couverture ».

## Flux de la carte de reconnaissance

| flux | écrans | état de construction |
| --- | --- | --- |
| F01 Vendre un article | S05, S04 | construit (partiel : pas de brouillon, pas d'édition) |
| F02 Acheter (Buy now) | S04, S08, S09 | construit (remise en main propre seulement) |
| F03 Litige et remboursement | S09, S11 | **non construit** (écran en attente) ; remboursement par annulation construit |
| F04 Acheter un lot | S06 | **non construit** (aucune interface) |
| F05 Négocier / poser une question | S07 | **non construit** |
| F06 Laisser un avis | S13, S14 | **non construit** |
| F07 Devenir vendeur Pro | S18 | **non construit** |
| F08 Modération | S19 | **non construit** |
| Transversaux : connexion (A), recherche (R), portefeuille (W), sécurité (SEC), accessibilité (X), réseau (N) | S02, S03, S14–S16 | construits |

## F01 : Vendre un article

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| F01-H1 | H | /sell, 2 photos, titre, description, catégorie, état, prix 25, Publier | fiche affichée, annonce visible sur l'accueil pour un autre membre | e2e |
| F01-E1 | E | Publier avec le formulaire vide | message global, une erreur par champ requis, focus sur le premier champ en erreur, rien créé | e2e |
| F01-E2 | E | double-clic sur Publier | une seule annonce créée | e2e |
| F01-E3 | E | titre de 81 caractères (interface puis API) | interface : limité à 80 ; API : refus 422 | e2e |
| F01-E4 | E | titre avec emoji, accents, `%`, `<b>`, guillemets | affiché tel quel (pas de HTML interprété), retrouvé par la recherche | e2e |
| F01-E5 | E | prix : « 12,5 », « 1 250 », « 0 », « -5 », « abc », « 1000,01 », CDF « 35 000 », CDF « 35 000,5 » | valides acceptés avec le bon affichage ; invalides refusés avec un message | e2e |
| F01-E6 | E | 21 photos ; un fichier texte ; une image 4000×3000 | 20 maximum + message ; message clair ; image compressée sous le seuil | e2e |
| F01-E7 | E | session expirée pendant la saisie, puis Publier | retour à la connexion avec retour prévu vers /sell | e2e |
| F01-E8 | E | octet nul et caractères de contrôle dans titre, description, marque (API) | refus propre (4xx) ou accepté nettoyé, **jamais 5xx** | e2e |
| F01-E9 | E | charges XSS dans titre, description, marque | aucune boîte de dialogue, aucun élément injecté | e2e |
| F01-E10 | E | largeur 320 px sur /sell et sur la fiche | pas de défilement horizontal | e2e |
| F01-E11 | E | tout remplir et publier au clavier seul | annonce publiée | e2e |
| F01-N1 | N | /sell sans être connecté | vrai 307 vers /signin?next=/sell | e2e |
| F01-N2 | N | publier dans une catégorie non vendable (API) | 422 | e2e |
| F01-N3 | N | un second membre lit, publie, ou modifie le brouillon d'un autre | 404, rien ne change | e2e |

## F02 : Acheter un article

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| F02-H1 | H | fiche → Acheter → Payer → code → le vendeur saisit le code | vente terminée, acheteur voit « Article reçu », portefeuille du vendeur crédité du prix | e2e |
| F02-E1 | E | double-clic sur Acheter | une seule commande | e2e |
| F02-E2 | E | double-clic sur Payer | un seul paiement, commande payée | e2e |
| F02-E3 | E | rafraîchir la page pendant l'attente du paiement | l'attente reprend, puis commande payée | e2e |
| F02-E4 | E | Retour puis Avancer du navigateur depuis la page de paiement | pas de plantage, état cohérent | e2e |
| F02-E5 | E | deux acheteurs ouvrent la même annonce, l'un achète | l'autre reçoit un message clair, puis voit « Réservé » | e2e |
| F02-E6 | E | numéro refusé puis numéro accepté | « Paiement refusé », puis commande payée | e2e |
| F02-E7 | E | horloge du téléphone en avance de 2 h, puis en retard de 2 h | le compte à rebours reste cohérent, on ne quitte pas la page de paiement | e2e |
| F02-E8 | E | perdre le réseau au moment de Payer, puis le retrouver | message clair, bouton de nouveau actif, paiement possible ensuite | e2e |
| F02-E9 | E | session expirée sur la page de paiement, puis Payer | retour à la connexion, pas de blocage | e2e |
| F02-E10 | E | l'acheteur annule avant de payer | commande annulée, article de nouveau achetable | e2e |
| F02-E11 | E | le vendeur annule après paiement | acheteur remboursé, article remis en vente | e2e |
| F02-E12 | E | l'acheteur annule après paiement, avant la remise | remboursement intégral, article remis en vente | e2e |
| F02-E13 | E | 5 mauvais codes de remise | verrouillage, même le bon code refusé, l'acheteur peut encore annuler | e2e |
| F02-E14 | E | le vendeur cherche à lire le code de remise | refusé (404), le code n'apparaît pas sur sa page | e2e |
| F02-E15 | E | le vendeur achète sa propre annonce | pas de bouton ; l'API refuse (409) | e2e |
| F02-E16 | E | acheter un article déjà vendu | pas de bouton, l'API refuse (409) | e2e |
| F02-E17 | E | totaux : 25 $, 100 $, 1 $, 35 000 FC | total = prix + protection (5 %, minimum), calculé par le serveur | e2e |
| F02-N1 | N | un tiers ouvre la commande (page et API) | 404 | e2e |
| F02-N2 | N | le vendeur ouvre /orders/…/pay | redirigé vers la commande | e2e |
| F02-N3 | N | numéro de paiement invalide | message clair, rien débité | e2e |

## F03 : litige guidé et arbitrage

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| F03-H1 | H | l'acheteur ouvre un litige, le vendeur répond, l'assistance rembourse | séquestre gelé puis acheteur remboursé, article remis en vente | e2e |
| F03-E1 | E | l'assistance paie le vendeur | argent au portefeuille, vente terminée | e2e |
| F03-E2 | E | formulaire vide, description trop courte | erreurs claires, rien créé | e2e |
| F03-E3 | E | pendant le litige : annuler, remettre, second litige | 409 partout, plus de bouton Annuler | e2e |
| F03-E4 | E | double-clic sur Ouvrir le litige | un seul litige | e2e |
| F03-E5 | E | HTML et script dans le texte | affiché tel quel | e2e |
| F03-E6 | E | tâche de remboursement des commandes jamais remises | 401 sans secret, 200 avec | e2e |
| F03-N1 | N | tiers, membre ordinaire, sans session, sur l'espace et l'API d'assistance | 404 / 307 / 401 | e2e |
| (contrat) | E | gel du séquestre, remboursement, paiement, droits, validations, remboursement automatique après 7 jours, litige ouvert protégé | grand livre toujours équilibré | contrat ×2 couches |

## F04 : lots d'articles

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| F04-G1 | G | acheter plusieurs articles du même vendeur | **aucune interface** (le serveur sait le faire) | — |

## F05 : messagerie

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| F05-H1 | H | poser une question, recevoir la réponse, non lus puis lus | messages reçus sans recharger | e2e |
| F05-E1 | E | message vide ou d'espaces | bouton inactif, 422 | e2e |
| F05-E2 | E | numéro ou lien dans un message | remis avec rappel de sécurité | e2e |
| F05-E3 | E | 2 001 caractères | champ limité, 422 | e2e |
| F05-E4 | E | double-clic sur Écrire | une seule conversation | e2e |
| F05-E5 | E | sa propre annonce | pas de bouton, 409 | e2e |
| F05-E6 | E | HTML et script | affiché tel quel | e2e |
| F05-E7 | E | 44 messages en 10 minutes | 429 au-delà de 40 | e2e |
| F05-E8 | E | liste et conversation vides | invitation claire | e2e |
| F05-N1 | N | tiers, sans session, identifiant invalide | 404 / 307 / 401 | e2e |

## F06 : avis

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| F06-H1 | H | l'acheteur note, l'avis apparaît sur le profil, la note suit | « Avis (1) » et moyenne mise à jour | e2e |
| F06-E1 | E | sans note ; le vendeur note à son tour | message clair ; 201 | e2e |
| F06-E2 | E | second avis, notes et textes invalides | 409 / 422 | e2e |
| F06-E3 | E | avant la fin de la vente | 409, la page renvoie à la commande | e2e |
| F06-E4 | E | avis hostile | texte inerte | e2e |
| F06-N1 | N | tiers | 404 | e2e |

## F07 : compte Pro

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| F07-G1 | G | /pro | écran « Bientôt disponible » | e2e |

## F08 : signalement et modération

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| F08-H1 | H | signaler une annonce, la modération la masque | annonce introuvable ensuite | e2e |
| F08-E1 | E | sans motif, doublon, sa propre annonce, cible invalide | message clair, 200 idempotent, 409, 422 | e2e |
| F08-E2 | E | suspension de 7 jours | sessions coupées, reconnexion possible, actions refusées (403) | e2e |
| F08-E3 | E | signaler un membre | possible, pas sur son propre profil | e2e |
| F08-N1 | N | membre ordinaire sur l'espace de modération | 404 | e2e |
| F08-G2 | G | blocage permanent, délai de 24 h pour corriger | **non construit** | — |

## R-H2 : filtres de recherche

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| R-H2 | H | marque (sans accent), taille exacte, états multiples, puces retirables, jokers | résultats exacts, texte traité comme du texte | e2e |

## A : connexion et compte

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| A-H1 | H | numéro, Entrée, code, nom, Entrée (clavier seul) | compte créé, connecté | e2e |
| A-E1 | E | formats : « +243 81 000 0001 », « 0810000001 », « 810000001 », avec tirets et parenthèses ; invalides : lettres, trop court, « 07… », « +33… » | valides normalisés au même numéro ; invalides refusés (422) | e2e |
| A-E2 | E | 5 mauvais codes, puis le bon | verrouillé ; un nouveau code débloque | e2e |
| A-E3 | E | coller « 123456 » dans la première case | les 6 cases se remplissent | e2e |
| A-E4 | E | taper des lettres dans les cases du code | ignorées | e2e |
| A-E5 | E | demander 4 codes pour le même numéro | 4e refusé (429), compte à rebours de renvoi affiché | e2e |
| A-E6 | E | 25 demandes depuis la même adresse | 429 avec Retry-After | e2e |
| A-E7 | E | `?next=` malveillant : `//evil.com`, `https://evil.com`, `/\evil.com`, `javascript:alert(1)` | on reste sur notre site, jamais de redirection externe | e2e |
| A-E8 | E | pages protégées sans session | vrai 307 vers /signin?next=… | e2e |
| A-E9 | E | se déconnecter puis bouton Retour | aucune donnée privée visible, session invalide côté serveur | e2e |
| A-E10 | E | « se déconnecter partout » | la session d'un second appareil est révoquée | e2e |
| A-E11 | E | supprimer le compte avec une commande ouverte, puis sans | refusé, puis accepté ; ancien cookie sans effet ; numéro libéré | e2e |
| A-E12 | E | cookie de session | HttpOnly, SameSite=Lax, jeton opaque | e2e |
| A-E13 | E | nom : emoji, 1 caractère, 41 caractères, espaces, balise HTML | emoji accepté ; invalides refusés ; HTML jamais interprété | e2e |
| A-N1 | N | nouveau code demandé pour un numéro jamais vu, code faux | message identique (pas d'énumération des comptes) | e2e |

## R : recherche

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| R-H1 | H | mot-clé, catégorie, prix max, rayon, combinés ; effacer un filtre | résultats cohérents, puces de filtres actives | e2e |
| R-E1 | E | mot-clé de 10 000 caractères, emoji, accents | pas d'erreur, résultat vide ou borné | e2e |
| R-E2 | E | prix max : « abc », négatif, énorme | ignoré ou borné, pas d'erreur | e2e |
| R-E3 | E | zone ou catégorie invalide dans l'URL | pas de 5xx | e2e |
| R-E4 | E | recherche par rayon | trié par distance croissante | e2e |

## W : portefeuille et retrait

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| W-H1 | H | après une vente : solde, retrait de 10 $, historique | solde = prix − retrait − frais ; statut « Reçu » | e2e |
| W-E1 | E | double-clic sur Retirer | un seul retrait | e2e |
| W-E2 | E | retrait vers un numéro refusé | statut « Échoué », solde recrédité en totalité | e2e |
| W-E3 | E | sous le minimum ; supérieur au solde ; « 1,234 » ; CDF avec décimales | refusés avec un message clair | e2e |
| W-E4 | E | deux retraits simultanés de la moitié du solde + 1 | un seul passe | e2e |
| W-E5 | E | retrait avec session expirée | retour à la connexion | e2e |
| W-N1 | N | portefeuille et retraits d'un autre membre | invisibles | e2e |

## SEC : sécurité

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| SEC-1 | N | un tiers appelle toutes les routes /orders/{id}/* | 404 partout, commande intacte | e2e |
| SEC-2 | N | identifiants invalides (`x`, `1; drop table`, uuid inexistant) sur toutes les routes à identifiant | 404, jamais 5xx | e2e |
| SEC-3 | N | octet nul et caractères de contrôle dans recherche et champs | jamais 5xx | e2e |
| SEC-4 | N | méta-caractères de recherche : `'`, `%`, `_`, `\`, `"; drop table--` | 200 ; « 100% » ne correspond pas à tout | e2e |
| SEC-5 | N | XSS stockée : titre, description, marque, nom, bio | aucun dialogue, rien d'injecté | e2e |
| SEC-6 | N | webhook : sans signature, signature fausse, corps modifié, événement inconnu | 401, 401, 401, 409 | e2e |
| SEC-7 | N | tâches planifiées : sans secret, mauvais secret, bon secret | 401, 401, 200 | e2e |
| SEC-8 | E | en-têtes de sécurité sur les pages | nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy | e2e |
| SEC-9 | N | JSON invalide, corps énorme, mauvais type de contenu | 400/413/422, jamais 5xx | e2e |
| SEC-10 | N | 12 commandes en 10 minutes par le même membre | 429 au-delà de 10 | e2e |
| SEC-11 | N | le client impose `totalMinor`, `status`, `role` dans les corps | ignorés par le serveur | e2e |
| SEC-12 | N | photos : mauvais identifiant, en-têtes | 404 ; nosniff + CSP sandbox + cache immuable | e2e |

## X : accessibilité

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| X-1 | E | analyse axe (WCAG 2.1 A et AA + bonnes pratiques) sur chaque écran, mobile et bureau | aucune violation grave ou critique | e2e |
| X-2 | E | clavier seul : lien d'évitement, ordre de tabulation, focus visible | atteignable et visible | e2e |
| X-3 | E | 320 px, texte agrandi | pas de défilement horizontal, rien de coupé | e2e |
| X-4 | E | `prefers-reduced-motion` | animations coupées | e2e |
| X-5 | E | lecteur d'écran réel (NVDA, TalkBack, VoiceOver) | annonces et libellés corrects | **manuel** |

## N : réseau

| cas | type | étapes | attendu | auto |
| --- | --- | --- | --- | --- |
| N-1 | E | latence ajoutée de 3 s sur les appels d'API pendant Acheter et Payer | boutons inactifs pendant l'attente, aucun double envoi | e2e |
| N-2 | E | hors ligne puis retour en ligne sur la fiche et la vente | message clair, reprise possible | e2e |
| N-3 | E | téléphone bas de gamme, 3G lente, vrai appareil | utilisable, budget de performance tenu | **manuel** |

## À faire à la main (non automatisable ici)

1. **Lecteur d'écran réel** (X-5) : parcours inscription, achat, remise avec TalkBack sur Android.
2. **Appareil réel, réseau lent** (N-3) : mesurer le chargement de l'accueil et de la fiche sur un téléphone d'entrée de gamme, en 3G.
3. **Appareil photo** : prise de photo depuis le sélecteur natif sur Android (le test automatique envoie des fichiers).
4. **Photos HEIC (iPhone)** : le navigateur peut ne pas savoir les lire ; vérifier le message.
5. **SMS réels, PSP réel** : impossibles tant qu'aucun fournisseur n'est branché.
6. **Fuseaux et horloge du téléphone** sur de vrais appareils de la région.

## Cas ajoutés par la tranche 3 (agents A à E)

| cas | type | attendu | auto |
| --- | --- | --- | --- |
| F02-C1 à C8 | H/E/N | annulation encadrée : demande, acceptation, refus puis litige, retrait, double-clic, tiers, sans session | e2e |
| B-H1 à B-N1 | H/E/N | photos privées dans messages et litiges : participants seulement, tiers 404, sans session 401, types et tailles refusés, limites | e2e |
| N-1 à N-10 (notifications) | H/E/N | centre, pastille sans erreur d'hydratation, SMS, préférences, isolation entre membres | e2e |
| F10 (coursier) | H/E/N | parcours complet, libération automatique à 48 h (horloge simulée de test), litige pendant la fenêtre, colis perdu, droits | e2e |
| E-PWA, E-articles interdits | H/E | manifeste et icônes, page hors-ligne, service worker sans cache d'API ; refus à la publication, faux positifs acceptés, contournements refusés | e2e + unitaires |
| contrat ×2 couches | E | annulation encadrée (12), photos (7), notifications (15), coursier (8), articles interdits (7) | contrat |
| pg.idempotency | E | course sur la clé d'idempotence : 409, jamais 500 | PostgreSQL |

## Cas ajoutés par la tranche 4 (agents F à J)

| cas | type | attendu | auto |
| --- | --- | --- | --- |
| F11 (notifications manquantes) | H/E | demande d'annulation → pastille vendeur → page → lien ; coursier remis → acheteur ; préférences SMS ; aucune erreur d'hydratation | e2e + contrat ×2 |
| G (frais de livraison) | H/E | le vendeur voit articles + frais dans son portefeuille ; mode plateforme : écran assistance, règlement unique ; remboursements intégraux ; grand livre équilibré par devise | e2e + contrat ×2 + PG |
| H (découverte) | H/E | cœur au clavier sans naviguer, page favoris, tri USD/CDF mélangés stable, « Pour toi » sans doublon, limites des suivis sous concurrence | e2e + contrat ×2 + PG |
| lots (J) | H/E/N | 3 articles → total → paiement → code → 3 « Vendu » ; lot mixte refusé ; article devenu indisponible ; 6 tours d'acheteurs concurrents ; 320 px | e2e + contrat ×2 + PG (courses répétées, vérifiées échouantes sans verrou) |

## Cas ajoutés par le multilingue et la tranche 5

| cas | type | attendu | auto |
| --- | --- | --- | --- |
| I18N (K à P) | H/E | chaque écran en anglais sans reste de français, repli sur le français, langue du membre conservée, erreurs du serveur traduites | e2e + unitaires |
| Offres (U) | H/E/N | offre, contre-offre, refus, expiration ; achat au prix négocié ; remboursement au prix négocié ; concurrence | e2e + contrat ×2 + PG |
| Modération (V) | H/E/N | blocage permanent et sort des commandes ; correction sous 24 h ; retrait automatique ; photo obligatoire | e2e + contrat ×2 + PG |
| Paiement | N | montant ou devise différents ou absents : commande non payée, retrait non soldé, écart journalisé | contrat ×2 + unitaires |
| PM-H1, H2, N1 | H/N | écran des écarts de paiement : liste, saisie contrôlée, décision unique ; retrait non versé rendu au membre ; membre et modération refusés ; décisions et webhook simultanés | e2e + contrat ×2 + PG |
| PM-H3 | H/N | retrait de 100 $ ou plus : proposition sans effet, auteur empêché de confirmer, refus motivé, confirmation par une autre personne ; confirmations, refus et webhook simultanés | e2e + contrat ×2 + PG |
| RF-H1 | H | remboursement refusé : visible par l'assistance, relancé, encore refusé, puis accepté | e2e + contrat ×2 |
| RF-H2 | H | remboursé à la main : justification et confirmation obligatoires, une seule fois, aucun versement | e2e + contrat ×2 |
| RF-H3 | H | dès 100 $ : proposition, auteur bloqué (écran et API), relance impossible, refus motivé, puis confirmation par une autre personne | e2e + contrat ×2 + PG |
| RF-N1 | N | membre et modération : page et API introuvables ; saisie invalide | e2e + contrat ×2 |
| RF-E1 | E | réponse perdue, relances simultanées, fournisseur sans anti-doublon, arrêt du serveur avant ou pendant l'envoi : jamais deux versements | contrat ×2 + PG |
| F03-E7 | E | réseau lent : message et preuve de litige affichés dès l'accord du serveur, une seule fois | e2e |
| Poids | N | aucun composant du navigateur n'importe un catalogue de textes | unitaire |

## Couverture

Exécution du 2026-12-28 sur la branche `claude/upbeat-noether-vq7x7j`, avec la double validation des remboursements manuels : 278 tests Playwright par couche, les deux couches en même temps. Aucun échec, aucune erreur 500. F02-C3, instable lors de passages précédents, est passé ; sa cause reste inconnue (voir `bugs.md`).

| Cible | Réussis | Échoués | Ignorés |
| --- | --- | --- | --- |
| Couche factice (`npm run test:e2e`) | 275 | 0 | 3 |
| PostgreSQL (`npm run test:e2e:pg`) | 276 | 0 | 2 |
| Unitaires + contrat des deux couches (`npm run test:pg`) | 668 | 0 | 0 |

- **Ignorés** : par construction (contrôle fait une seule fois sur mobile ; vérifications de base seulement sur PostgreSQL).
- **Instabilité** : sous forte charge (plusieurs agents en parallèle), quelques tests échouent par intermittence (voir `bugs.md`) ; sur machine calme, deux passages complets consécutifs sans échec. À savoir pour l'intégration continue : ne pas lancer plusieurs suites sur la même machine.
- **Audit d'accessibilité** : 64 écrans et 12 écrans coursier, en mobile et en bureau, 0 violation grave ou critique.
- **Défauts** : tous corrigés, aucun S1 ni S2 ouvert (voir `bugs.md`).
- **Non construits** : compte Pro, retours, étiquette prépayée, point relais, carte.
- **Manuels, non exécutés** : les 6 points ci-dessus, plus service worker et bandeau d'installation sur un vrai téléphone, SMS et paiement réels, coursier réel.
- **Pas couvert** : décision de litige partielle, performance sur appareil.
