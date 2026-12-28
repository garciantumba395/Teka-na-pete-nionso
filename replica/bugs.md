# Défauts trouvés par les tests

Build testé : `a00bebe` (corrections) ; défauts constatés sur le build précédent (`replica-backend`). Tous **reproduits par un test automatique** (le test reste dans `e2e/`). Seuls les défauts de l'application figurent ici : les erreurs de test corrigées en route (mauvais sélecteurs, noms trop courts, numéros de test invalides, somme du grand livre non limitée à la commande) n'en sont pas.

| ID | Gravité | Titre | Test | État |
| --- | --- | --- | --- | --- |
| BUG-001 | S2 | Le compte à rebours de paiement se fie à l'heure du téléphone | F02-E7 | corrigé `a00bebe` |
| BUG-002 | S3 | Une annonce au texte invalide casse l'hydratation de l'accueil et de la recherche | F01-E8 + garde console | corrigé `a00bebe` |
| BUG-003 | S3 | Octet nul dans la recherche : erreur 500 sur PostgreSQL | SEC-3 (PG) | corrigé `a00bebe` |
| BUG-004 | S3 | Session expirée en cours de page : pas de retour à la connexion | F02-E9, W-E5 | corrigé `a00bebe` |
| BUG-005 | S3 | Débordement horizontal à 320 px (recherche, fiche, profil) | X-3, F01-E10 | corrigé `a00bebe` |
| BUG-006 | S3 | Le lien « Aller au contenu » ne déplace pas le focus | X-2 | corrigé `a00bebe` |
| BUG-007 | S3 | ARIA invalide et noms accessibles incohérents | X-1 | corrigé `a00bebe` |
| BUG-008 | S4 | Page 404 sans titre de niveau 1 ; rôle `banner` en double | X-1 | corrigé `a00bebe` |
| BUG-009 | S3 | Une requête POST en `text/plain` est acceptée (CSRF par formulaire) | SEC-9 | corrigé `a00bebe` |
| BUG-010 | S4 | Un brouillon au titre trop long est accepté en couche factice, refusé par PostgreSQL | F01-E3 (PG) | corrigé `a00bebe` |

| BUG-011 | S3 | Deux commandes avec la même clé d'idempotence en même temps : erreur interne au lieu d'un 409 | pg.idempotency (PG) | corrigé `f2db72c` |
| BUG-012 | S1 latent | Webhook de paiement ou de retrait accepté quel que soit le montant annoncé | contrat « mauvais montant » (deux couches), pg.specific, SEC-6 | corrigé (22 déc.) |
| BUG-013 | S3 | `seed-demo` ne se protégeait que par `NODE_ENV` | pg.specific « données de démonstration » | corrigé (22 déc.) |
| BUG-014 | S3 | Message ou photo de litige enregistré mais invisible tant que la page n'est pas rafraîchie | F03-E7 | corrigé |
| BUG-015 | S4 | Fenêtre de réclamation parfois plus longue de 1 ms (heure lue deux fois) | F10-H2, contrat (deux couches) | corrigé |
| BUG-016 | S2 | Le serveur s'arrête si PostgreSQL coupe une connexion inactive (redémarrage, bascule) | test PG dédié | corrigé |
| BUG-017 | S1 | Remboursement refusé (`ok: false`) ignoré sans trace, ou perdu si le serveur s'arrête avant l'appel : l'acheteur n'est jamais remboursé | RF-H1, RF-E1 | corrigé |

**Aucun S1 ouvert. Aucun défaut ouvert.**

---

### BUG-001 : le compte à rebours de paiement se fie à l'heure du téléphone
- Gravité : **S2** (un acheteur dont l'horloge avance de plus de 15 min ne peut pas payer ; l'argent n'est pas en jeu)
- Flux / cas : F02 / F02-E7 (horloge +2 h et −2 h) · Écran : S08
Étapes : 1. horloge du navigateur avancée de 2 h. 2. acheter un article. 3. ouvrir `/orders/<id>/pay`.
Attendu : « Article réservé encore ~15:00 », formulaire utilisable.
Réel : l'échéance (heure du serveur) est comparée à `Date.now()` du téléphone : compte à rebours à 0:00 et renvoi hors de la page (avance) ; compte à rebours de plus de 2 h (retard).
Cause : `PayForm` calculait `expiresAt - Date.now()` côté client.
Correction : le serveur envoie la **durée restante** (`expiresInMs`) ; le client la décompte avec `performance.now()` (horloge monotone).

### BUG-002 : texte invalide stocké dans une annonce
- Gravité : **S3** · Flux : F01-E8 · Écrans : S01, S03
Étapes : créer une annonce dont la marque contient une demi-paire de substitution (`"Robe\ud800seul"`), la publier, ouvrir l'accueil.
Attendu : aucune erreur. Réel : « Hydration failed because the server rendered text didn't match the client » sur `/` et `/search` pour **tous** les visiteurs tant que l'annonce existe (le HTML serveur écrit U+FFFD, le client garde le caractère).
Même défaut de fond : marques de sens d'écriture (U+202E), caractères de largeur nulle et de contrôle acceptés et affichés (usurpation de texte).
Correction : `src/lib/text.ts` (`cleanLine`, `cleanText`) appliqué par les schémas zod à tous les champs de texte libre et à la recherche ; test unitaire `text.test.ts`.

### BUG-003 : octet nul dans la recherche, 500 sur PostgreSQL
- Gravité : **S3** · Flux : SEC-3 · `GET /api/v1/items?q=%00` → 500 (PostgreSQL refuse `\u0000`, erreur 22021). Invisible en couche factice.
Correction : `q` nettoyé dans l'API et dans la page `/search`.

### BUG-004 : session expirée en cours de page
- Gravité : **S3** · Flux : F02-E9, W-E5 · Écrans : S08, S16
Étapes : ouvrir la page de paiement ou le portefeuille, supprimer le cookie de session, cliquer Payer / Retirer.
Attendu : retour à `/signin?next=<page>`. Réel : message d'erreur générique, l'utilisateur reste bloqué sur la page.
Correction : traitement central du 401 `UNAUTHENTICATED` dans `src/components/client/api.ts`.

### BUG-005 : débordement horizontal à 320 px
- Gravité : **S3** · Flux : X-3, F01-E10 · `/search` : 324 px de contenu pour 320 de fenêtre.
Cause : pistes de grille en `auto` (le contenu impose sa largeur) et colonnes de filtres de 150 px minimum.
Correction : `.page, .stack { grid-template-columns: minmax(0, 1fr) }`, `.page > * { min-width: 0 }`, `minmax(min(150px, 100%), 1fr)`.

### BUG-006 : lien d'évitement sans effet
- Gravité : **S3** · X-2. Au clavier : Tab, Entrée sur « Aller au contenu » : l'URL change mais le focus reste sur `body` ; le Tab suivant repart du haut de page.
Correction : `<main id="main" tabIndex={-1}>`.

### BUG-007 : ARIA invalide
- Gravité : **S3** (axe : 1 critique, 2 sérieux) · X-1
- `aria-pressed` sur un `<span>` (pastille de statut) : critique. `aria-label` sur un `div` sans rôle (grille de chargement). Cartes d'annonce et puce de filtre dont le nom accessible ne contient pas le texte visible (WCAG 2.5.3, commande vocale).
Correction : attributs retirés ; le texte visible fait office de nom ; texte réservé aux lecteurs d'écran pour « retirer ce filtre ».

### BUG-008 : 404 sans titre
- Gravité : **S4** · X-1. La page « Page introuvable » n'avait aucun `h1` ; le rôle `banner` était posé sur chaque barre d'écran. Correction : `EmptyState heading`, rôle retiré.

### BUG-009 : POST en `text/plain` accepté
- Gravité : **S3** (durcissement : le cookie `SameSite=Lax` limite déjà le risque) · SEC-9
Étapes : `POST /api/v1/auth/otp` avec `content-type: text/plain` et un corps JSON. Attendu : refus ; réel : 200. Un formulaire HTML d'un autre site ne peut envoyer que ce type.
Correction : `readJson` exige `application/json` (415 sinon).

### BUG-010 : brouillon au titre hors bornes
- Gravité : **S4** · F01-E3 (PostgreSQL). Titre de 81 caractères : 201 en couche factice, 422 sur PostgreSQL (contrainte 3 à 80). Les deux couches doivent répondre pareil.
Correction : même borne dans le schéma zod à la création.

### BUG-011 : collision de clé d'idempotence de paiement
- Gravité : **S3** · trouvé par la suite fusionnée sur PostgreSQL (échec intermittent « ECONNRESET » en apparence, erreur 500 en réalité).
Étapes : deux membres paient deux commandes différentes avec la même clé `idempotencyKey`, en même temps.
Attendu : un paiement accepté, l'autre refusé en 409 `IDEMPOTENCY_CONFLICT`. Réel : le second recevait `23505` (violation de la contrainte unique) en erreur interne 500. La vérification préalable ne peut pas voir une clé prise par une autre commande dans la même milliseconde (verrous de lignes différents).
Correction : l'INSERT intercepte `23505` et répond 409. Le test répète la course 25 fois et échoue sans la correction (vérifié).
Origine côté test : `apiPay` fabriquait ses clés avec `Date.now()` et un compteur par processus : deux workers produisaient la même clé. Corrigé (UUID).

### BUG-012 : montant du paiement jamais comparé à celui de la commande
- Gravité : **S1 latent** : sans effet avec le fournisseur factice, il aurait permis d'obtenir un article en payant moins avec un vrai PSP.
Étapes : envoyer un événement signé `collection.succeeded` d'un autre montant, d'une autre devise, ou sans montant.
Attendu : commande non payée. Réel : commande « payée » et séquestre crédité du total ; même chose pour un retrait marqué « payé ».
Correction : montant et devise exigés sur tout événement `*.succeeded` (422 sinon) et comparés à l'attendu, y compris au rattrapage. Écart : paiement `failed` / `AMOUNT_MISMATCH`, retrait laissé « en traitement », aucune écriture au grand livre, trace `provider_amount_mismatch` dans `audit_log`. Le bon événement reste accepté ensuite.
Suite : écran d'assistance `/staff/payment-mismatches` (migration 0016). L'argent reçu à tort reste à rembourser à la main chez le PSP, puis à noter sur cet écran.

### BUG-013 : données de démonstration possibles dans une base réelle
- Gravité : **S3**. Lancé sans `NODE_ENV=production` avec l'adresse de la base de production, `seed-demo` y créait de faux membres et des comptes d'assistance connus.
Correction : refus si la base contient un membre qui n'est pas de démonstration. Limite : une base de production encore **vide** n'est protégée que par `NODE_ENV`.

### BUG-014 : message ou photo de litige invisible après l'envoi
- Gravité : **S3** · Écrans : litige (membre et assistance)
Étapes : ouvrir un litige, envoyer un message ou une preuve pendant que le réseau est lent.
Attendu : l'élément s'affiche dès que le serveur l'accepte. Réel : champ vidé et « Aucun message pour l'instant » jusqu'au rafraîchissement ; s'il se perd, la personne croit son message perdu.
Correction : l'écran affiche la liste que l'API renvoyait déjà. Découvert par un échec intermittent de F03-H1 sur PostgreSQL ; pourquoi ce rafraîchissement-là n'a pas abouti n'est pas établi.

### BUG-015 : fenêtre de réclamation de 48 h plus 1 ms
- Gravité : **S4**, sans effet visible. Date de livraison et date de libération étaient calculées sur deux lectures de l'heure ; même correction pour la création de commande.

---

### BUG-016 : arrêt du serveur quand PostgreSQL coupe une connexion inactive

Trouvé par un échec intermittent du nettoyage d'un test de migration. Le groupe de connexions (`src/lib/data/pg/pool.ts`) n'avait aucun écouteur d'erreur : une connexion inactive coupée par la base devient une erreur non gérée, et Node arrête le processus.
Correction : la perte est journalisée (`[pg] connexion inactive perdue`), la requête suivante ouvre une nouvelle connexion. Test : la base coupe la connexion, l'application répond encore.

## À vérifier (non reproduit, pas des défauts)

- **Lots** : un article du panier vendu à quelqu'un d'autre reste dans le panier, signalé « indisponible » (borné à 20 par membre) ; aucune tâche de nettoyage. Après « Ajouter au panier », le bouton est remplacé par un lien « Dans ton panier » : le focus clavier retombe sur le corps de la page (S4 probable, à reproduire).
- **Cœur des favoris** : son nom accessible est le libellé seul, sans le titre de l'annonce : plusieurs boutons portent le même nom sur une page (lecteur d'écran) ; compteur de favoris sans anti-abus au-delà de la limite de débit.
- **Mode des frais de livraison** : réglage global avec cache de 30 s : un autre processus peut garder l'ancien mode jusqu'à 30 s ; appliqué à la libération, pas à la commande. Les commandes déjà libérées en mode plateforme restent dues après un retour au mode vendeur.
- **Instabilité sous charge** : plusieurs tests e2e (B-H2, F03-H1, F03-E1, X-1, F02-E2…) ont échoué par intermittence quand 5 agents faisaient tourner leurs suites en même temps (charge machine de 12 à 24). Sur une machine calme : 0 échec sur deux passages complets. Pas de cause application établie.

- **Route de webhook limitée au fournisseur factice** (`src/app/api/v1/webhooks/psp/[provider]/route.ts`) : à étendre en même temps que l'adaptateur.
- **Suppression de compte** : numéros mobile money (`payments`, `payouts`), messages, photos privées et avis restent en base : à trancher avec le juriste (dossier 3).
- **SMS n° 2** : « d'être payée » contient un caractère hors alphabet GSM standard, le message passe probablement en deux segments (coût) : à confirmer avec le fournisseur.
- **Photos HEIC (iPhone)** : aucune gestion explicite ; à tester sur un vrai iPhone.

- **Réservation sans paiement** (`build-log.md`) : un acheteur peut bloquer un article 15 min. La limite de 10 commandes par 10 min est testée (SEC-10) ; le plafond de réservations **simultanées** ne l'est pas.
- **F02-C3, écran figé après « Retirer ma demande »** : 2 échecs dans des suites complètes (un par couche, 23/12/2026). Le retrait est bien enregistré, mais le bouton reste inactif et la page ne se rafraîchit pas. Non reproduit en 24 répétitions (dont réponses ralenties de 2,5 et 6 s) et 3 passages en première compilation. Piste non prouvée : réponse perdue par le serveur de développement. `api.ts` n'a pas de délai maximal : une réponse perdue laisse un bouton inactif jusqu'au rechargement.
- **Lecteur d'écran réel**, **appareil bas de gamme en 3G**, **appareil photo natif**, **photos HEIC**, **SMS et PSP réels** : voir « À faire à la main » dans `test-plan.md`.
- **Notifications manquantes** entre agents : demande d'annulation, colis remis, colis reçu, libération automatique. Le vendeur ne les voit qu'en ouvrant la commande.
- **Annulation après remise au coursier** : l'acheteur ne peut plus annuler seul ; à valider avec de vrais coursiers.
- **Hydratation sous charge** : plus aucune erreur sur 3 exécutions consécutives après BUG-002 ; à surveiller en production avec le journal du navigateur.
