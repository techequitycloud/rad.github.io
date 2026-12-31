---
title: "N8N Common — Configuration de l'application partagée"
description: "Référence de configuration partagée pour le module n8n — paramètres de la couche applicative consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/N8N_Common.md @ 2ea88681 sha256:941a1e334a39 -->

# N8N Common — Configuration de l'application partagée {#n8n-common--shared-application-configuration}

`N8N_Common` est la **couche applicative partagée** pour n8n. Elle n'est pas déployée de
manière isolée ; elle fournit à la place la configuration spécifique à n8n sur laquelle
s'appuient à la fois [N8N_GKE](N8N_GKE.md) et [N8N_CloudRun](N8N_CloudRun.md), afin que
les deux variantes de la plateforme se comportent de manière identique là où cela compte.
Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède
pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit permet
d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement n8n, consultez les guides
de plateforme ([N8N_GKE](N8N_GKE.md), [N8N_CloudRun](N8N_CloudRun.md)) et les guides
de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par N8N_Common | Où cela apparaît |
|---|---|---|
| Clé de chiffrement | Génère `N8N_ENCRYPTION_KEY` (32 caractères) et la stocke dans **Secret Manager** | Récupération via Secret Manager (voir ci-dessous) |
| Paramètre fictif SMTP | Génère un faux `N8N_SMTP_PASS` (16 caractères) pour amorcer l'emplacement du secret | Mise à jour dans Secret Manager avec le vrai mot de passe avant l'envoi d'e-mails |
| Image de conteneur | Construit une image à partir de `node:24-alpine3.22` avec la version n8n choisie depuis npm | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit `db-init` (base de données, utilisateur, privilèges) et `n8n-prepare` (premier propriétaire) | Sortie `initialization_jobs` |
| Stockage objet | Déclare le compartiment (bucket) de données **Cloud Storage** | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement n8n de base (port, protocole, mode des données binaires, URL de webhook, adresse Redis) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit le comportement par défaut de la sonde de démarrage / vivacité | § Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager — aucun
n'est jamais défini en clair.

**Clé de chiffrement** (`N8N_ENCRYPTION_KEY`) : une clé aléatoire de 32 caractères qui chiffre
tous les identifiants de workflow (clés API, mots de passe, jetons OAuth) stockés
dans la base de données. Récupérez-la après le déploiement :

```bash
# The secret name follows the deployment's resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~encryption-key"
gcloud secrets versions access latest --secret=<encryption-key-secret> --project "$PROJECT"
```

**Mot de passe du premier propriétaire** : un mot de passe aléatoire de 24 caractères pour le compte dans `admin_email`.
`n8n-prepare` l'utilise une seule fois, tant que le site n'a pas de propriétaire. Les guides de plateforme indiquent le nom du
secret sous la forme `admin_password_secret`.

**Mot de passe SMTP** (`N8N_SMTP_PASS`) : initialisé avec une valeur fictive de 16 caractères lors
du provisionnement. Remplacez-le par le véritable identifiant avant de configurer n8n pour
envoyer des e-mails :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~smtp-password"
echo -n "my-real-smtp-password" | \
  gcloud secrets versions add <smtp-secret-name> --data-file=- --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de
son secret est indiqué dans les sorties de déploiement de la plateforme
(`database_password_secret`). Consultez [App_Common](App_Common.md) pour connaître le secret partagé
et le modèle Workload Identity.

> **Important :** `N8N_ENCRYPTION_KEY` ne doit jamais être permuté (rotation) ni modifié après le
> premier déploiement. Tous les identifiants de workflow sont chiffrés avec cette clé — la modifier
> détruit l'accès à l'ensemble des identifiants enregistrés.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

n8n requiert **PostgreSQL 15** ; le moteur est figé et aucun autre type de base de données
n'est pris en charge. Lors du premier déploiement, un job unique (`db-init`) se connecte à Cloud SQL
via le proxy d'authentification et effectue de manière idempotente les actions suivantes :

1. crée la base de données n8n (si elle est absente),
2. crée l'utilisateur applicatif avec le mot de passe généré,
3. octroie à l'utilisateur les privilèges complets sur cette base de données.

Le job peut être relancé en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`N8N_Common` établit l'environnement n8n de base afin que l'application démarre
correctement lors du premier lancement :

- **Port et protocole** — n8n écoute sur le port `5678` ; `N8N_PROTOCOL` est défini sur
  `https` pour correspondre au frontal équilibré en charge (load-balanced).
- **Mode des données binaires** — `N8N_DEFAULT_BINARY_DATA_MODE=filesystem` stocke les fichiers
  binaires (pièces jointes, sortie de workflow) sur le système de fichiers monté via NFS plutôt que
  dans la base de données, ce qui est requis pour les déploiements à réplicas multiples.
- **URL de webhook** — `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont définis sur
  l'URL de service prédite au moment du déploiement. Les webhooks enregistrés dans n8n utilisent cette URL
  comme base ; si l'URL change (ajout d'un domaine personnalisé, recréation du service), la
  charge de travail doit être redéployée pour mettre à jour ces valeurs.
- **Routage de la file d'attente Redis** — lorsque Redis est activé, `QUEUE_BULL_REDIS_HOST` est défini
  sur le `redis_host` explicite s'il est fourni, ou sur le paramètre fictif d'exécution
  `$(NFS_SERVER_IP)`. Le script `entrypoint.sh` développe ce paramètre fictif en l'adresse
  IP réelle du serveur NFS au démarrage du conteneur.

Ajustements spécifiques à la plateforme traités ici :

- **GKE** définit `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sur l'URL de service GKE
  connue au moment du plan ; `entrypoint.sh` les remplace par `GKE_SERVICE_URL` à
  l'exécution si cette variable est présente.
- **Cloud Run** définit ces valeurs à partir de l'URL de service `run.app` prédite et calculée
  avant l'apply.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les propres variables `startup_probe`/`liveness_probe` de `N8N_Common` utilisent par défaut
l'endpoint de contrôle de santé non authentifié de n8n, `/healthz`, avec un
délai initial de démarrage de 10 secondes et un délai initial de vivacité de 15 secondes (voir le tableau "Health Probe
Defaults" dans `N8N_Common/README.md`).

Les modules variants `N8N_CloudRun` et `N8N_GKE` remplacent ces valeurs par défaut dans
leur propre `variables.tf`, en ciblant plutôt le chemin racine de n8n (`/`), avec un
délai initial de démarrage de 120 secondes et un délai initial de vivacité de 30 secondes — soit
suffisamment de temps pour que la configuration de la base de données au premier démarrage et la migration du schéma se terminent avant
que la sonde ne soit évaluée. `/` renvoie le code HTTP 200 uniquement une fois que l'application est
totalement initialisée et que la connexion à la base de données est établie.

n8n n'émet pas de redirections HTTP→HTTPS sur l'un ou l'autre des chemins de sonde de santé.

---

## 6. Stockage objet {#6-object-storage}

Un compartiment de données **Cloud Storage** dédié est déclaré ici et provisionné par le
socle, qui octroie également l'accès au compte de service de la charge de travail. Combiné avec
le volume Filestore (NFS) (lorsque `enable_nfs = true`), cela offre à n8n un
stockage durable pour les données de workflow qui reste cohérent sur l'ensemble des réplicas. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à n8n et destinée à l'utilisateur (variables par groupe, sorties et
méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[N8N_GKE](N8N_GKE.md)** et **[N8N_CloudRun](N8N_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [n8n sur Google Cloud Run](N8N_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [n8n sur GKE Autopilot](N8N_GKE.md) — cette configuration déployée sur GKE.
