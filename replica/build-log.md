# Journal de construction

Jalon : **M0, tranche verticale** (voir `replica/architecture.md`). Date : 2026-11-27.
Couche de données : **PostgreSQL** disponible (`DATA_LAYER=pg`, voir `replica/backend.md`) ; la couche factice reste la valeur par défaut en développement.
Paiement mobile money et SMS : **toujours factices** (aucun PSP ni fournisseur SMS choisi).

## Écrans

| ID | Écran | État | Ce qui manque | Plus dur que prévu |
| --- | --- | --- | --- | --- |
| S01 | Accueil / fil | **fait** | Cœur et compteur de favoris, ligne vendeur, carrousels personnalisés | Rien |
| S02 | Connexion par téléphone | **fait** | Vrai envoi SMS (le code est affiché en mode démonstration) | Gestion du focus au clavier après un code faux : le focus se perdait quand les cases se désactivaient |
| S03 | Catalogue et recherche | partiel | Filtres taille, marque, état ; carte ; tri | Rayon par commune plutôt que par position GPS : pas de permission de géolocalisation à demander |
| S04 | Fiche article | **fait** | Favoris, signalement, offre de prix | Rien |
| S05 | Création d'annonce | partiel | Écran de prise de photo dédié, enregistrement de brouillon, modification d'une annonce publiée, matières, couleurs | Compression côté client à écrire soi-même (taille et GPS) ; validation partagée entre client et serveur |
| S06 | Lot d'articles | non construit | Aucune interface (le serveur accepte déjà plusieurs articles du même vendeur) | |
| S07 | Messagerie | stub | Tout (M1) | |
| S08 | Paiement | **fait** | Vrai PSP | Paiement asynchrone : attente de validation sur le téléphone, refus, paiement tardif |
| S09 | Suivi de commande | **fait** (remise en main propre) | Étapes coursier, litige, avis | Code de remise : voir « Écarts » ci-dessous |
| S10 | Étiquette et dépôt | stub | Tout (M2) | |
| S11 | Litige | stub | Tout (M1) | |
| S12 | Retour | stub | Tout (M3) | |
| S13 | Avis | stub | Tout (M1) | |
| S14 | Profil public | **fait** (basique) | Avis reçus, abonnés | Rien |
| S15 | Mon profil | partiel | Modifier le profil, paramètres, mode économie de données | Rien |
| S16 | Portefeuille et retrait | **fait** | Vrai PSP ; retraits échoués : seulement le recrédit | Rien |
| S17 | Favoris | stub | Tout (M3) | |
| S18 | Compte Pro | stub | Tout (M4) | |
| S19 | Signalement | stub | Tout (M1) | |
| S20 | Pages légales | stub | Texte à faire écrire après avis juridique | |

**10 écrans sur 20 construits ou partiels, 9 en stub, 1 non construit.** Toutes les routes répondent, y compris les stubs.

## Fonctionnalités

Voir `replica/features.csv`. Parité : **39,9 / 100**, **10 des 24 must-haves faits**, 14 oui et 14 partiels sur 51 lignes comptées. L'outil dit lui-même : « pas livrable » (14 must-haves restants : messagerie, litiges, avis, signalement, livraison par coursier…).

## Vérifications

- **55 tests unitaires** (Vitest) : domaine, grand livre, machine d'états, code de remise, couche de données, sécurité.
- **Parcours E2E** (Playwright, `npm run e2e`) : **59 vérifications** sur un vrai serveur de production, à 390 et 1440 px : inscription au clavier, vente avec photos, réservation concurrente, paiement mobile money factice, refus de paiement, code de remise (mauvais code, bon code), libération, retrait, annulation avec remboursement, codes HTTP 404 et 307, aucune erreur console, aucun défilement horizontal.
- Captures : `replica/clone-screens/` (18 fichiers), prises à la hauteur réelle de la page.
- Schéma SQL : `replica/db/` (inchangé depuis la correction des coordonnées).

## Défauts trouvés par l'E2E et corrigés

1. **Toute erreur métier devenait un 500.** Next.js empaquette la couche de données et les routes dans des bundles séparés : la classe d'erreur existait en deux exemplaires et `instanceof` échouait. Correction : `isAppError()` reconnaît l'erreur par ses propriétés, avec un test dédié. Aucun test unitaire ne pouvait le voir.
2. **Codes HTTP faux** : `/items/inexistant` répondait 200 et les pages protégées redirigeaient côté client au lieu d'un 307. Cause : un `loading.tsx` à la racine force le flux, donc le code HTTP part avant la décision. Correction : le squelette de chargement ne couvre plus que l'accueil et la recherche (groupe de routes `(browse)`).
3. **Focus perdu au clavier** après un code faux (cases désactivées pendant l'envoi). Correction : les cases restent actives, le focus revient sur la première.
4. **Visuels** : puces soulignées, pastille de statut étirée, trait du total coupé, « Marie K.. », étiquettes de photos tronquées. Corrigés.
5. **Capture pendant le chargement** et barres fixes au milieu des captures : script de capture corrigé.

## Écarts avec l'architecture (à relire)

- **Code de remise** : la base ne stocke que son empreinte, mais l'acheteur doit pouvoir le revoir. Le code est donc **dérivé** de l'identifiant de commande par HMAC avec un secret serveur (`src/lib/handover.ts`). Conséquence : ce secret doit être fixé et protégé en production ; le changer invalide les codes en cours.
- **Paiement tardif** : `architecture.md` disait « on rouvre la commande si l'article est libre ». Le trigger de la base interdit `expired → paid`, donc la version construite **rembourse automatiquement** et n'empoche jamais l'argent. Réouverture possible plus tard si on autorise cette transition.
- **Route ajoutée** : `GET /orders/{id}/handover-code` (acheteur seulement), absente du tableau d'API initial.
- **Réservation à la création de la commande** : un acheteur peut bloquer un article 15 minutes sans payer. Risque d'abus (blocage répété). À traiter avant la mise en production : limitation de débit, plafond de réservations simultanées par membre.

## Dette et points ouverts

- **Valeurs PLACEHOLDER** (non décidées, ne viennent pas de Vinted) : frais de protection 5 % (minimum 0,50 $), frais de retrait 1 %, plafond 1 000 USD, taux 1 USD = 2 800 FC, délai de paiement 15 min, minimum de retrait. Toutes dans `src/lib/fees.ts`.
- **Couche factice** : état en mémoire, perdu au redémarrage ; session par cookie signé (HMAC), à remplacer par Supabase Auth ; SMS non envoyés ; fournisseur de paiement factice (un numéro finissant par `00` simule un refus).
- **Photos de démonstration** : illustrations SVG générées dans le code, aucune image d'un tiers.
- **Tailwind** est configuré avec les jetons mais les pages utilisent surtout `primitives.css` et des styles en ligne basés sur les variables : à homogénéiser.
- **Valeurs en pixels en dur** dans quelques composants (miniatures 56×72, avatars, icônes). Aucune couleur brute : la couleur de la barre du navigateur est lue dans `tokens.json`.
- **PWA** : pas de manifeste ni de service worker ; budget de performance non mesuré sur appareil réel.
- **Accessibilité** : parcours d'inscription et de remise faits au clavier seul ; pas encore d'audit avec un lecteur d'écran.
- **Coordonnées des communes** : centres approximatifs, à vérifier.

## Mise à jour : `/replica-backend` (2026-11-27)

- Couche PostgreSQL complète derrière `DataLayer`, 3 migrations, 131 tests dont **le même contrat de 38 scénarios sur la couche factice et sur PostgreSQL**, parcours E2E de **75 vérifications sur PostgreSQL** (71 sur la couche factice). Détail, décisions et risques : `replica/backend.md`.
- **Défauts trouvés uniquement par la base réelle, corrigés** : retraits jamais terminés et événement du PSP consommé sans effet ; webhook arrivé avant l'écriture de notre référence ; formulaire soumis avant la fin du chargement (saisie perdue : le bouton d'envoi reste inactif jusqu'à l'hydratation).
- **Identifiants** : les données de référence et de démonstration utilisent maintenant des UUID déterministes (`seedId`). Les anciens liens `area-com-gombe` etc. n'existent plus.
- **Écarts avec l'architecture** : authentification maison (OTP SMS + sessions en base) au lieu de Supabase Auth ; accès à la base par le serveur seulement, RLS activée sans politique ; photos en base ; frais lus depuis `settings`. Raisons dans `backend.md`.
- **Reste à la charge de l'équipe** : PSP, fournisseur SMS, projet de base de données, secrets, avis juridique. Le serveur **refuse de servir** en production tant que ce n'est pas branché.

## Mise à jour : `/replica-test` (2026-11-27)

- Suite Playwright de **95 tests** (`e2e/`), plan dans `replica/test-plan.md`, défauts dans `replica/bugs.md` : **10 trouvés et corrigés, aucun S1 ouvert**. Réussie à 100 % sur la couche factice (92 + 3 ignorés) et sur PostgreSQL (93 + 2 ignorés).
- Les plus utiles : horloge du téléphone fausse (impossible de payer), texte invalide stocké (erreur d'hydratation pour tous les visiteurs, 500 sur PostgreSQL), POST en `text/plain` accepté, lien d'évitement sans effet, débordement à 320 px.

## Mise à jour : `/replica-build`, tranche 1 (2026-11-27)

| ID | Écran | État | Ce qui manque | Plus dur que prévu |
| --- | --- | --- | --- | --- |
| S07 | Messagerie | **fait** (texte) | Photos dans les messages, offres de prix, notification de nouveau message, temps réel (interrogation toutes les 4 s) | Rien de technique ; la détection de numéros sans bloquer demande des règles prudentes (une date ou un prix ne doivent pas être signalés) |

- Conversation rattachée à une annonce, une par couple (annonce, acheteur) ; ouverture idempotente (index unique en base), 404 pour tout tiers, 409 si c'est sa propre annonce ou si l'interlocuteur a supprimé son compte.
- Limites : 30 ouvertures par heure et 40 messages par 10 minutes et par membre.
- Heure des messages affichée dans un fuseau fixe (Africa/Kinshasa), sinon le serveur et le navigateur ne s'accordent pas (erreur d'hydratation).
- Tests : 6 scénarios de contrat sur les deux couches, 3 tests unitaires de détection, 10 cas e2e (`f05-messages.spec.ts`), 3 écrans dans l'audit d'accessibilité.

## Mise à jour : `/replica-build`, tranche 2 (2026-11-27)

| ID | Écran | État | Ce qui manque | Plus dur que prévu |
| --- | --- | --- | --- | --- |
| S11 | Litige | **fait** | Photos en preuve, décision partielle, délai de réponse automatique, notification | Le code de remise libère l'argent tout de suite : le litige ne peut donc exister qu'AVANT la remise (voir ci-dessous) |
| S13 | Avis | **fait** | Réponse à un avis, signalement d'un avis, moyenne pondérée | Rien |
| S19 | Signalement | **fait** | Notification de l'auteur, blocage permanent, délai de 24 h pour corriger une annonce masquée | La suspension doit couper les sessions ET refuser les actions à la reconnexion |
| S03 | Recherche | **fait** (sauf tri, matière, couleur, carte) | Tri, carte | Comparaison sans accent ni casse identique entre les deux couches |
| `/staff` | Espace assistance | **fait** (minimal) | Historique, recherche, statistiques | Rôles : un membre ordinaire reçoit 404, pas 403, pour ne pas révéler l'existence de l'écran |

**Décisions à relire**
- **« Libération après 48 h » n'existe pas telle quelle.** Chez l'original, l'argent est libéré 2 jours après la livraison d'un colis. Ici la remise se fait en main propre avec un code : le code vaut acceptation et libère l'argent immédiatement. La fenêtre de 48 h n'a donc rien à protéger. À la place : (1) litige possible tant que la commande n'est pas remise, (2) **remboursement automatique** d'une commande payée jamais remise au bout de 7 jours (PLACEHOLDER, `settings.unhanded_order_days`), via la tâche `refund_unhanded_orders`.
- **Risque ouvert** : un acheteur peut recevoir l'article, ne pas donner le code et annuler pour être remboursé (l'annulation avant remise reste unilatérale). Le vendeur peut ouvrir un litige et l'assistance tranche, mais rien n'empêche l'annulation avant. À arbitrer : retirer l'annulation unilatérale de l'acheteur après paiement au profit du litige ?
- **Comptes d'assistance de démonstration** : 4 numéros (`089 999 9991` à `…994`, code `123456`), créés seulement par le seed de démonstration, interdit en production. En production, l'attribution d'un rôle se fait en base (`update profiles set role = 'support' where id = …`) : aucun écran ni route ne le permet.
- **Migration 0004** : colonne `seq` sur les messages et les échanges de litige. Deux écritures dans la même milliseconde avaient un ordre d'affichage aléatoire (UUID).
- Tests : 24 scénarios de contrat de plus (sur les deux couches), 31 tests e2e, 4 écrans de plus dans l'audit d'accessibilité.

## Mise à jour : `/replica-build`, tranche 3 — cinq agents en parallèle (2026-11-27)

Cinq agents ont travaillé dans des copies de travail isolées (une branche, des ports de test et une migration chacun), puis leurs branches ont été fusionnées. Aucun n'a poussé : le chef de projet a fusionné, résolu les conflits et relancé TOUTE la suite sur le résultat.

| Agent | Livré | Migration |
| --- | --- | --- |
| A | **Annulation encadrée** : après paiement, l'acheteur ne peut plus annuler seul ; il demande, le vendeur accepte ou refuse (3 jours, PLACEHOLDER), litige en cas de refus. Le vendeur annule toujours seul. Ferme le vecteur « article reçu, code non donné, annulation » | 0005 `order_cancel_requests` |
| B | **Photos privées** dans les messages (une par message) et en preuve de litige (6 par membre) : table dédiée, route `/api/v1/private-photos/[id]` réservée aux participants (tiers 404, sans session 401, `Cache-Control: private`), type vérifié sur les octets, agrandissement au clavier | 0006 `private_photos` |
| C | **Notifications** : centre `/notifications`, pastille calculée côté serveur, 10 événements, SMS pour 3 événements critiques (console factice), préférences `/me/notifications`, plafond de 5 SMS par jour et par numéro, purge à 90 jours. Idempotence par clé d'événement, messages regroupés | 0007 `notifications`, `notification_preferences` |
| D | **Livraison par coursier local** : frais par grille PLACEHOLDER, le vendeur saisit le coursier, frise de 5 étapes, historique horodaté, « j'ai reçu », **libération automatique 48 h après réception** sans litige, litige possible pendant la fenêtre, « colis non reçu », remboursement automatique après 10 jours (PLACEHOLDER) | 0008 `shipment_events` |
| E | **Application installable** (manifeste, icônes originales, page hors-ligne, service worker prudent : jamais d'API ni de page privée en cache) et **catalogue des articles interdits** (12 règles, refus 422 à la publication sans fuite des mots-clés, page publique, administration `/staff/rules`) | 0009 `prohibited_rules` |

**Fusion** : 5 branches, une quarantaine de zones de conflit, toutes dans des fichiers partagés où chaque agent ajoutait à la fin (`types.ts`, `fake.ts`, `pg/data.ts`, `contract.ts`, `globals.css`, `jobs.ts`, `a11y-screens.ts`). Une seule vraie fusion de logique : les « actions » d'une commande, où la règle d'annulation encadrée (A) et la livraison par coursier (D) se croisent. Règle retenue : pour un colis par coursier, l'acheteur peut demander l'annulation tant que le colis n'est pas remis ; une fois remis, il ne peut plus annuler (colis non reçu ou litige).

**Défauts trouvés par la suite fusionnée, corrigés**
- **Course sur la clé d'idempotence** : deux commandes de membres différents qui prenaient la même clé en même temps donnaient une erreur interne (23505, HTTP 500) au lieu d'un 409. Test de non-régression qui échoue sans la correction.
- **Capacité des données de test** : la limite de 3 codes SMS par numéro et par 10 minutes était dépassée par les tests qui se connectent comme assistance. 20 comptes d'assistance de démonstration au lieu de 4.
- **Clés de paiement de test** non uniques entre deux processus (mêmes `Date.now()` et compteur) : UUID.
- `auth.spec.ts` et `SEC-2` : port 3100 en dur et délai de 45 s trop court ; `scripts/e2e-server.sh` tuait tous les serveurs de la machine (rendu inoffensif pour les tests parallèles).

**Nouvelles tâches planifiées à programmer** (`/api/internal/jobs/<nom>`, secret `CRON_SECRET`) : `refund_unhanded_orders`, `release_delivered_orders`, `refund_stale_courier_orders`, `purge_old_notifications`. La tâche `all` les exécute toutes.

**Risques et décisions ouvertes**
- Personne ne verse la livraison au coursier : `shipping_payable` s'accumule dans le grand livre sans flux de paiement.
- Un acheteur qui reçoit son colis sans cliquer « J'ai reçu » est remboursé au bout de 10 jours alors que le vendeur a expédié (délai PLACEHOLDER).
- **Trou entre deux agents** : aucune notification n'est envoyée au vendeur quand l'acheteur demande l'annulation (A et C travaillaient en parallèle ; l'événement n'est câblé nulle part). Il ne la voit qu'en ouvrant la commande. Même chose pour la livraison par coursier : « remis au coursier », « reçu » et « libération automatique » ne notifient personne. À câbler : c'est le prochain petit chantier.
- La liste des articles interdits et les textes de SMS doivent être validés par un juriste local.
- Photos stockées en base (bytea), cache `private, max-age=3600` : sur un appareil partagé, une photo peut rester lisible après déconnexion.
- La pastille ne se met pas à jour en direct (à la navigation seulement).
- Service worker non testé sur un vrai téléphone ; `beforeinstallprompt` n'existe pas sur Safari (explication iOS à la place).

## Mise à jour : `/replica-build`, tranche 4 — cinq agents en parallèle (2026-11-28)

Même méthode que la tranche 3 : copies de travail isolées, un brief commun (`replica/agent-brief.md`), un port et une migration par agent, fusion par le chef de projet puis suite complète sur le résultat. Les quatre agents de code ont été coupés une fois par la limite d'utilisation de 5 heures, puis relancés ; leur travail a été conservé.

| Agent | Livré | Migration |
| --- | --- | --- |
| F | **Notifications manquantes** (comble le trou de la tranche 3) : demande d'annulation, retrait, acceptation, refus, expiration ; coursier remis, en route, reçu, libération automatique, colis perdu, remboursement automatique ; photo reçue ; preuve de litige ; annonce masquée. 14 types de plus (22 au total), SMS ajoutés pour « demande d'annulation » et « colis remis » | aucune |
| G | **Règlement des frais de livraison** : par défaut le vendeur reçoit les frais et règle le coursier ; mode `platform` configurable (administrateur) avec écran `/staff/courier-fees` pour régler le coursier une seule fois par commande. Remboursements intégraux dans tous les cas, grand livre équilibré par devise | 0010 `courier_settlements`, comptes `courier_paid` |
| H | **Favoris** (cœur sur les cartes et la fiche, page `/favourites`), **tri** de la recherche (récent, prix croissant et décroissant, favoris ; USD et CDF comparés sans arrondi), **fil « Pour toi »** (10 marques et 10 tailles suivies) | 0011 `member_follows` |
| J | **Lots d'articles** : panier côté serveur (20 articles), page `/cart`, une commande = un paiement, un code, un litige, un avis ; réservation tout ou rien sous concurrence ; lot mixte USD/CDF refusé | 0012 `cart_items` |
| I | **Dossiers de décision** (`replica/decisions/`) : fournisseur de paiement, fournisseur SMS, avis juridique, liste de passage en production. Aucun code | aucune |

**Fusion** : zones de conflit encore une fois toutes dans des fichiers partagés où chaque agent ajoutait à la fin. Aucune fusion de logique nécessaire cette fois.

**Défauts trouvés par les agents ou la fusion, corrigés**
- **Nombre de favoris dans le bouton cœur** : violation axe grave `label-content-name-mismatch` ; le nombre est dessiné en CSS (`data-count`).
- **Frais lus pendant une transaction** (agent J) : demandait une seconde connexion du pool et bloquait 21 ajouts simultanés au panier ; lus avant la transaction.
- **B-H2** (photo jointe au clavier) : le test donnait le focus à un bouton encore inactif ; attend maintenant qu'il soit actif. Il échoue encore sous forte charge mais passe sur une machine calme.

**Nouvelles tâches planifiées à programmer** : `send_order_reminders` (rappels et expirations notifiés). Liste complète à jour dans `replica/decisions/04-liste-mise-en-production.md`.

**Décisions à relire**
- **Qui règle le coursier** : défaut « le vendeur règle » (simple), au prix d'un risque : il peut retirer les frais de livraison avant d'avoir payé le coursier. Le mode `platform` supprime ce risque mais ajoute une opération manuelle.
- **Rappel à l'acheteur** avant la libération automatique : planifié à mi-fenêtre (24 h avant), car l'acheteur est l'auteur de « reçu » et n'est jamais notifié de sa propre action.
- Le « colis perdu » ne déclenche plus de SMS « litige » côté couche factice, pour s'aligner sur PostgreSQL.
- **Frais de livraison d'un lot** : calculés une fois, d'après l'article de plus petit identifiant.

## Mise à jour : multilingue et tranche 5 (2026-12-23)

| Agents | Livré | Migration |
| --- | --- | --- |
| K à P | **Multilingue** : tous les écrans extraits vers `src/i18n/ns/`, langue du membre, notifications et SMS traduits | 0013 |
| T | Compléments swahili et lingala (« bêta », non relus) | aucune |
| U | **Offres de prix** : offre, contre-offre, acceptation, expiration, achat au prix négocié | 0014 |
| V | **Modération** : blocage permanent, 24 h pour corriger une annonce masquée, photo obligatoire pour un article abîmé | 0015 |

**Après fusion, corrigé par le chef de projet**
- **Montant des paiements non vérifié** (BUG-012) et **données de démonstration en base réelle** (BUG-013) : voir `bugs.md`.
- **Catalogues dans le JavaScript du navigateur** : `lib/copy.ts`, `lib/copy-courier.ts`, `lib/notifications.ts` et `DeliveryChoice.tsx` embarquaient des textes en quatre langues. Retirés : 10 à 13 Ko gzip de moins par page (accueil 158,6 → 148,9 Ko ; fiche article 168,2 → 155,3 Ko ; 141 et 144,6 Ko avant le multilingue). `src/i18n/__tests__/client-weight.test.ts` interdit ces imports.
- **« Acheter » et « Commander le lot »** affichaient l'erreur de commune ou de repère en français dans toutes les langues.

**Défauts des tests, pas du produit**
- `ECONNRESET` intermittents : Node fermait les connexions inactives après 5 s ; délai porté à 120 s dans le serveur de test (`scripts/e2e-keepalive.cjs`). Même réglage à prévoir derrière un répartiteur de charge (`decisions/04`).
- Un test de litige pouvait ouvrir celui d'un autre test lancé en parallèle : la liste est maintenant filtrée par article.
- `getByText` trouve un message encore dans son champ de saisie (React recopie la valeur) : utiliser `posted()` de `e2e/support.ts`.
- Répéter la suite (`--repeat-each`) épuise la limite de SMS des comptes d'assistance de démonstration (429) : c'est la limite qui fonctionne.

**Décisions validées par le porteur du projet le 23/12/2026** (voir `decisions/05-regles-validees.md`)
- Offres : plancher 50 % du prix, 24 h pour répondre, 24 h pour payer.
- Blocage : commandes impayées annulées ; payées non remises remboursées ; en route, livrées, ou acheteur bloqué : litige. Le solde reste dû, sans outil de versement dans l'application.
- 24 h pour corriger une annonce masquée, puis retrait par `remove_expired_hidden_listings` (**à programmer**).

## Écran d'assistance pour les écarts de paiement (2026-12-23)

- **Écran** `/staff/payment-mismatches` (support et administration), avec le nombre à traiter sur `/staff`. API : `GET /api/v1/staff/payment-mismatches`, `POST …/{id}/resolve`.
- **Migration 0016** : table `payment_mismatches`, une ligne ouverte par paiement ou retrait. Les écarts déjà présents dans `audit_log` sont repris.
- **Paiement** : « remboursé » ou « rien reçu ». Aucun effet sur le grand livre ni sur la commande.
- **Retrait bloqué « en traitement »** : « versé en entier » le solde ; « non versé » rend le montant et les frais au membre. Auparavant, rien ne permettait de le débloquer.
- Décision unique (409 ensuite), justification de 5 à 500 caractères, auteur et date conservés. Même ordre de verrous que le webhook.
- **Fournisseur factice** : un numéro finissant par `9099` annonce 1 unité de moins, pour essayer l'écran.
- Textes en français, anglais et swahili (non relu) ; le lingala se replie sur le français.

### Double validation des retraits bloqués (2026-12-23)

- À partir de **100 $** (ou l'équivalent en francs), une personne propose la clôture et une **autre** la confirme. L'argent ne bouge qu'à la confirmation.
- L'auteur ne peut que retirer sa proposition. Refus et retrait demandent un motif, affiché sur l'écart.
- Si le fournisseur règle le retrait pendant l'attente, la proposition tombe et l'écart se clôt en « réglé depuis ».
- **Migration 0017** : colonnes de proposition, et contrainte de base qui interdit la même personne aux deux étapes. API : `POST …/{id}/review`.
- Seuil modifiable sans redéployer : `settings.mismatch_review_usd_minor`. Il faut au moins deux comptes support ou administration.

### Taux de change (2026-12-23)

- **1 $ = 2 350 FC**, fixé par le porteur du projet (2 800 FC auparavant, provisoire). Une seule constante : `USD_CDF_RATE` ; la couche factice avait encore une copie en dur, retirée.
- Le taux ne convertit aucun paiement : une commande se paie dans la devise de l'annonce.
- **Tarifs en francs alignés** sur ce taux : ils se calculent depuis le montant en dollars (`atRate`, `src/lib/fees.ts`). **Migration 0018** : met à jour les anciennes valeurs en base, garde celles que l'équipe a changées. Si le taux change, `settings` est à mettre à jour aussi.

### Remboursements refusés : écran et relance (2026-12-23)

- **Migration 0019**, table `refunds` : chaque remboursement y est écrit dans la même transaction que la compta, puis envoyé. Un arrêt du serveur ne le perd plus.
- **Relance automatique** (`retry_refunds`) après 5 min, 30 min, 2 h, 12 h et 24 h, puis l'assistance décide.
- **Pas de double versement** : même clé à chaque envoi, réservation atomique avant l'appel. Sans garantie anti-doublon du fournisseur (`refundIdempotent = false`), un envoi sans réponse attend une vérification humaine.
- **Écran `/staff/refunds`** (support, admin) : relancer, ou noter un remboursement fait à la main avec justification.
- Limites : l'acheteur n'est pas prévenu du retard ; un remboursement accepté puis annulé plus tard par le fournisseur n'est pas détecté (dépend de ses notifications).
- Fournisseur factice : un numéro en `8099` paie, puis son remboursement est refusé deux fois avant d'être accepté.

### Double validation des remboursements notés à la main (2026-12-28)

- À partir de **100 $** (235 000 FC), une personne propose « remboursé à la main » et une **autre** le confirme. Même réglage que les retraits bloqués : `settings.mismatch_review_usd_minor`.
- **Aucune relance pendant l'attente**, automatique ou manuelle : l'acheteur a peut-être déjà reçu l'argent.
- Après un refus ou un retrait (motif obligatoire), la relance automatique ne reprend pas. L'écran demande de vérifier chez le fournisseur, puis une personne relance ou propose à nouveau.
- L'auteur ne peut que retirer sa proposition. La confirmation porte sur la proposition affichée : si elle a changé entre-temps, elle est refusée.
- **Migration 0020** : colonnes de proposition sur `refunds`, et contrainte de base qui interdit la même personne aux deux étapes. API : `POST /api/v1/staff/refunds/{id}/review`. Audit : `refund_manual_proposed`, `refund_manual`, `refund_manual_rejected`.
- Limites : le seuil vaut par remboursement, pas en cumul ; personne n'est prévenu qu'une proposition attend, il faut ouvrir l'écran ; en dessous du seuil, une seule personne suffit.
