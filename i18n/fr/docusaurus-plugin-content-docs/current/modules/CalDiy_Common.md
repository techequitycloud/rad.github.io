---
title: "Cal_Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module CalDiy — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/CalDiy_Common.md @ 2ea88681 sha256:2f18f3cb81c3 -->

# CalDiy_Common — Configuration d'application partagée {#caldiy_common--shared-application-configuration}

`CalDiy_Common` est la **couche application partagée** pour Cal.diy. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à Cal.diy sur laquelle [CalDiy_GKE](CalDiy_GKE.md) et [CalDiy_CloudRun](CalDiy_CloudRun.md) s'appuient, de sorte que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune saisie d'interface de déploiement propre — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Cal.diy, consultez les guides de plateforme ([CalDiy_GKE](CalDiy_GKE.md), [CalDiy_CloudRun](CalDiy_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par CalDiy_Common | Où cela apparaît |
|---|---|---|
| Secrets applicatifs | Génère `NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` et les stocke dans **Secret Manager** | Récupéré via Secret Manager (voir ci-dessous) |
| Image de conteneur | Éingle `calcom/cal.com` comme image de base et fournit un Dockerfile pour construire l'image conteneur wrapper | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Amorçage de la base de données | Définit le job `db-init` (configuration de PostgreSQL), le job `db-migrate` (migrations Prisma) et le job `seed-app-store` (remplissage initial du store d'applications) qui s'exécutent en séquence lors du premier déploiement | Sortie `initialization_jobs` |
| Assemblage `DATABASE_URL` | Construit `DATABASE_URL` et `DATABASE_DIRECT_URL` à partir des variables d'environnement `DB_*` au démarrage du conteneur, rendant la connectivité indépendante de la version de l'image | Point d'entrée (entrypoint) du conteneur d'exécution |
| Valeurs par défaut des sondes de santé | Fournit une généreuse fenêtre de démarrage (`initial_delay=60s`, `failure_threshold=12`, `period=10s` sur GKE ; `initial_delay=180s`, `failure_threshold=18` via le chemin `start.sh` sur Cloud Run) pour accommoder les migrations et le remplissage initial au premier démarrage | §Observabilité dans les guides de plateforme |

---

## 2. Secrets applicatifs dans Secret Manager {#2-application-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair. Récupérez-les après le déploiement :

```bash
# List all secrets for the deployment:
gcloud secrets list --project "$PROJECT" --filter="name~nextauth OR name~encryption-key"

# Read the current value (e.g., for manual NextAuth configuration):
gcloud secrets versions access latest --secret=<nextauth-secret-name> --project "$PROJECT"
gcloud secrets versions access latest --secret=<encryption-key-name> --project "$PROJECT"
```

| Suffixe du secret | Variable d'environnement | Objectif |
|---|---|---|
| `*-nextauth-secret` | `NEXTAUTH_SECRET` | Signature et chiffrement des sessions NextAuth.js |
| `*-encryption-key` | `CALENDSO_ENCRYPTION_KEY` | Chiffrement des données au repos de Cal.diy |
| `*-cron-api-key` | `CRON_API_KEY` | Authentifie les appels vers `/api/cron/*` (rappels). Créé uniquement lorsque `cron_api_key` est défini. |

Une pause de 30 secondes est insérée après la création des secrets pour éviter les conditions de concurrence (race conditions) lorsque le conteneur lit ces secrets pour la première fois au démarrage.

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

Cal.diy nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL n'est pas pris en charge.
Lors du premier déploiement, trois jobs uniques s'exécutent en séquence :

1. **`db-init`** — utilise `postgres:15-alpine` et `CalDiy_Common/scripts/db-init.sh` pour créer de manière idempotente la base de données PostgreSQL, l'utilisateur applicatif et accorder les privilèges.
2. **`db-migrate`** — exécute `prisma migrate deploy` sur le schéma Cal.diy en utilisant l'image de l'application. Garantit que toutes les migrations Prisma sont appliquées avant le démarrage du conteneur principal.
3. **`seed-app-store`** — remplit la table `App` avec les intégrations disponibles en utilisant `seed-app-store.ts`. Dépend de la fin de l'exécution de `db-migrate`.

Ces trois jobs sont idempotents et peuvent être relancés en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et assemblage de DATABASE_URL {#4-container-image-and-database_url-assembly}

`CalDiy_Common` définit toujours `image_source = "custom"` et fournit un `Dockerfile` qui construit une image wrapper par-dessus l'image de base officielle `calcom/cal.com`. L'image wrapper inclut un point d'entrée personnalisé qui :

1. Encode en URL les identifiants de la base de données provenant des variables d'environnement `DB_*` injectées par la plateforme.
2. Assemble `DATABASE_URL` et `DATABASE_DIRECT_URL` (prenant en charge automatiquement les modes de connexion par socket Unix et TCP).
3. Exporte les deux variables, puis exécute `start.sh` pour lancer le serveur Next.js.

Cette conception rend le déploiement robuste quelle que soit la version de l'image présente dans le registre — le `DATABASE_URL` est toujours assemblé à partir des identifiants d'exécution actuels plutôt qu'intégré en dur dans l'image.

Ajustements spécifiques à la plateforme :

- **Cloud Run** exécute également `replace-placeholder.sh` dans `start.sh`, ce qui réécrit `NEXT_PUBLIC_WEBAPP_URL` dans tous les fragments statiques Next.js (~2,5 minutes au premier démarrage). C'est la raison principale de la généreuse fenêtre de la sonde de démarrage de Cloud Run.
- **GKE** dispose de `NEXT_PUBLIC_WEBAPP_URL` et `NEXTAUTH_URL` résolus vers l'adresse IP du LoadBalancer réelle ou vers le domaine personnalisé au moment de l'apply via le marqueur (sentinel) `$(GKE_SERVICE_URL)` ; la séquence de démarrage est par conséquent plus rapide.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les sondes par défaut ciblent `/api/auth/session`, qui ne renvoie un code HTTP 200 qu'une fois que NextAuth.js est entièrement initialisé. Cet endpoint est fiable pour les variantes d'images de base et wrapper.

- **GKE** utilise une sonde HTTP avec un délai initial de 60 secondes et un `failure_threshold` de 12 à des intervalles de 10 secondes (2 minutes de tolérance après le délai initial) pour permettre à `db-migrate` et `seed-app-store` de se terminer avant que le pod ne soit déclaré prêt.
- **Cloud Run** définit un `initial_delay_seconds = 180` plus long pour couvrir `replace-placeholder.sh` (~2,5 min) en plus des étapes de migration et de remplissage initial. La fenêtre de démarrage totale est d'environ 6 minutes.

Une sonde de disponibilité (readiness) (`/api/auth/session`, `initial_delay=30s`) est également codée en dur et n'est pas configurable par l'utilisateur.

---

## 6. Stockage objet {#6-object-storage}

Cette couche ne déclare aucun bucket propre — sa sortie `storage_buckets` est vide. Un bucket Cloud Storage `data` par défaut provient de la valeur par défaut `storage_buckets` des modules de plateforme et est provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Contrairement aux applications avec des téléversements de médias, Cal.diy ne nécessite pas de partage NFS — tout l'état des réservations réside dans PostgreSQL. Des buckets supplémentaires peuvent être déclarés dans la variable `storage_buckets` du module de plateforme. Listez-les avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Cal.diy et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[CalDiy_GKE](CalDiy_GKE.md)** et **[CalDiy_CloudRun](CalDiy_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Cal.diy sur Google Cloud Run](CalDiy_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Cal.diy sur GKE Autopilot](CalDiy_GKE.md) — cette configuration déployée sur GKE.
