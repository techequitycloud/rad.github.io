---
title: "GoAlert Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module GoAlert — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/GoAlert_Common.md @ 2ea88681 sha256:aee0782c162e -->

# GoAlert Common — Configuration partagée de l'application {#goalert-common--shared-application-configuration}

`GoAlert_Common` est la **couche application partagée** pour GoAlert. Elle n'est pas
déployée seule ; à la place, elle fournit la configuration spécifique à GoAlert sur
laquelle s'appuient [GoAlert_GKE](GoAlert_GKE.md) et
[GoAlert_CloudRun](GoAlert_CloudRun.md), afin que les deux variantes de
plateforme se comportent de manière identique là où c'est important. Les
utilisateurs finaux ne configurent jamais cette couche directement — elle ne
comporte aucune entrée d'UI de déploiement qui lui soit propre —, mais comprendre
ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans
la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement GoAlert, consultez les
guides de plateforme ([GoAlert_GKE](GoAlert_GKE.md),
[GoAlert_CloudRun](GoAlert_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par GoAlert_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule l'image officielle `goalert/goalert` avec un point d'entrée personnalisé `entrypoint.sh` ; compile via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL** (`POSTGRES_17`) comme le seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit une chaîne de jobs d'initialisation en 3 étapes — `db-init` → `db-migrate` → `admin-bootstrap` | Sortie `initialization_jobs` |
| Extension Postgres | Installe `pgcrypto` de manière inconditionnelle (`enable_postgres_extensions = true`, `postgres_extensions = ["pgcrypto"]`), requis par le schéma de GoAlert | Objet `config` |
| Secrets | Génère et stocke le mot de passe administrateur initial et une clé de chiffrement des données dans **Secret Manager** | Sorties `secret_ids`, `secret_values`, `admin_password_secret_id` |
| Stockage objet | Aucun — GoAlert ne dispose d'aucune fonctionnalité de téléchargement de fichiers | La sortie `storage_buckets` est toujours `[]` |
| Tests de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/health` | § Observability dans les guides de plateforme |

---

## 2. Image de conteneur et point d'entrée {#2-container-image-and-entrypoint}

L'image propre à GoAlert (`goalert/goalert`) est livrée sous forme de binaire statique unique
sans prise en charge intégrée de l'assemblage d'une chaîne de connexion Postgres à
partir de composants hôte/utilisateur/mot de passe distincts au moment de
l'exécution, de sorte que le point d'entrée `Dockerfile` de `GoAlert_Common` l'encapsule avec
un point d'entrée shell léger :

```dockerfile
ARG GOALERT_VERSION=v0.35.0
FROM goalert/goalert:${GOALERT_VERSION}

USER root
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
USER 1000

ENTRYPOINT ["/entrypoint.sh"]
```

`entrypoint.sh` s'exécute avant que le véritable process `goalert` ne démarre :

1. **Détecte le mode de connexion Cloud SQL.** Si `/cloudsql` contient un socket
   Unix (Cloud Run avec `enable_cloudsql_volume = true`), il crée un lien symbolique du socket
   vers `/tmp/.s.PGSQL.5432` et définit `DB_HOST=/tmp`, `DB_IP=""`. Sur GKE, le sidecar
   cloud-sql-proxy écoute à la place sur le TCP de boucle locale (loopback), de
   sorte que cette branche est ignorée.
2. **Encode `DB_PASSWORD` en URL.** Étant donné que le mot de passe d'exécution provenant
   de Secret Manager peut contenir des caractères (`@`, `:`, `/`, `?`, `#`, `'`, espace) qui corrompent une
   URL s'ils sont laissés bruts, une expression entre crochets `sed` portable
   gère l'encodage — délibérément `s/[?]/%3F/g`, et non l'option spécifique à GNU
   `s/\?/%3F/g`, car l'outil `/bin/sh` de cette image est BusyBox (basée sur
   Alpine `goalert/goalert`), qui rejette l'extension GNU.
3. **Assemble `GOALERT_DB_URL`.** GoAlert accepte exactement une seule chaîne de
   connexion Postgres. La forme du DSN est choisie en fonction de l'hôte résolu :
   un hôte de socket ou de boucle locale utilise `postgres://user:pass@/db?host=<path>&sslmode=disable` ; une
   adresse IP TCP réelle utilise `postgres://user:pass@host:5432/db?sslmode=require`.
4. **Exécute le vrai binaire (exec)** à l'emplacement `/usr/bin/goalert` — **et non**
   `/bin/goalert**, ce qui serait une supposition naturelle mais erronée ; l'image
   officielle ne contient le binaire qu'au premier chemin.

`db-migrate.sh` et `admin-bootstrap.sh` (les deux scripts de job d'init communiquant avec
Postgres) dupliquent cette même logique de détection de socket, d'encodage d'URL
et d'assemblage de DSN, étant donné que les Cloud Run Jobs et les Kubernetes Jobs
s'exécutent en tant que conteneurs éphémères distincts du serveur principal, chacun
devant construire son propre `GOALERT_DB_URL`.

---

## 3. Moteur de base de données et chaîne de bootstrap en 3 étapes {#3-database-engine-and-the-3-stage-bootstrap-chain}

GoAlert requiert **PostgreSQL** ; le moteur est fixé à `POSTGRES_17` et MySQL ou d'autres
moteurs ne sont pas pris en charge. Du fait qu'une instance Cloud SQL fraîche
nécessite un rôle, une base de données, un schéma et une première connexion
administrateur avant que GoAlert ne soit réellement utilisable, `GoAlert_Common` définit
**trois jobs éphémères ordonnés**, chacun dépendant du précédent via `depends_on_jobs`,
tous dotés de `execute_on_apply = true` :

1. **`db-init`** (`postgres:15-alpine`, `depends_on_jobs = []`)
   - Détecte le socket Cloud SQL Auth Proxy (reprend la logique de `entrypoint.sh`).
   - Attend que PostgreSQL devienne joignable (boucle de scrutation `pg_isready`).
   - Crée (ou met à jour) le rôle de l'application avec le mot de passe généré.
   - Accorde ce rôle à `postgres` afin que la propriété puisse être attribuée.
   - Crée (ou réattribue la propriété de) la base de données de l'application.
   - Accorde tous les privilèges sur la base de données et le schéma `public`.
   - Signale l'endpoint de fin `/quitquitquit` du Cloud SQL Auth Proxy afin que le
   Job s'exécute jusqu'à son terme proprement.

2. **`db-migrate`** (`goalert/goalert:<version>`, `depends_on_jobs = ["db-init"]`)
   - Exécute `goalert migrate --db-url="$GOALERT_DB_URL"`, en appliquant les propres
     migrations de schéma de GoAlert.
   - **Doit se terminer avant `admin-bootstrap`** — `goalert add-user` (le job
     suivant) ne possède aucune logique de migration propre. Sur une base de
     données fraîche sans schéma, il échoue immédiatement avec `relation "auth_basic_users" does not exist`.
   - Effectue jusqu'à 10 tentatives en interne (espacées de 5 s) pour absorber la
     latence de préparation de Cloud SQL, en plus de la propre logique de
     nouvelle tentative `max_retries = 3` du Cloud Run Job ou du Kubernetes Job.

3. **`admin-bootstrap`** (`goalert/goalert:<version>`, `depends_on_jobs =
   ["db-migrate"]`)
   - Exécute `goalert add-user --admin --user="$GOALERT_ADMIN_USER"
     --email="$GOALERT_ADMIN_EMAIL" --pass="$GOALERT_ADMIN_PASSWORD"` directement
     contre Postgres.
   - Peut être exécuté en toute sécurité au moment de l'apply (`execute_on_apply = true`) —
     contrairement à un bootstrap basé sur HTTP qui nécessiterait que le serveur
     principal soit déjà à l'écoute, celui-ci communique directement avec la
     base de données.
   - Tolère les réexécutions : si l'utilisateur administrateur existe déjà, le
     script détecte « already exists » ou « duplicate » dans la sortie d'erreur
     et s'arrête avec le code 0 au lieu d'échouer.
   - Effectue également jusqu'à 10 tentatives en interne.

Les champs `command`/`args` de chaque job sont laissés vides ; le socle
génère automatiquement `["/bin/sh", "-c", file(script_path)]` lorsque `script_path` est défini,
en intégrant directement le contenu du script dans la spécification du Job — le
modèle utilisé par ce catalogue pour éviter de monter `scripts/` en tant que
volume dans un conteneur qui ne dispose pas d'un tel montage.

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et des utilisateurs figurent dans les sorties du déploiement de la plateforme.

---

## 4. Extension Postgres : `pgcrypto` {#4-postgres-extension-pgcrypto}

Le schéma de GoAlert requiert l'extension `pgcrypto`, mais son propre rôle de
base de données cloisonné par tenant (tenant-scoped) ne dispose pas du privilège
`CREATE EXTENSION` sur Cloud SQL. `GoAlert_Common` définit
`enable_postgres_extensions = true` et `postgres_extensions = ["pgcrypto"]` de manière inconditionnelle dans
l'objet `config` qu'il renvoie — ceci n'est **pas** piloté par une variable
d'entrée exposée à l'opérateur ; cela se produit toujours. Le job d'init
privilégié `postgres-extensions` du socle l'installe avant que la base de données de
l'application ne devienne utilisable.

---

## 5. Secrets dans Secret Manager {#5-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager :

- **Mot de passe administrateur** (`secret-<prefix>-<app>-admin-password`) — un mot de passe
  aléatoire de 20 caractères (`special = false`) consommé par le job d'init `admin-bootstrap`
  en tant que `GOALERT_ADMIN_PASSWORD`. Récupérez-le après le déploiement :
  ```bash
  gcloud secrets versions access latest --secret=<admin_password_secret_id output>
  ```
- **Clé de chiffrement des données** (`secret-<prefix>-<app>-data-encryption-key`) — une
  chaîne hexadécimale aléatoire de 32 octets. Recommandée par la documentation
  officielle en amont de GoAlert pour chiffrer au repos les clés d'API stockées et
  la configuration sensible — **non** imposée par le code au démarrage par ce
  module, mais exposée via `secret_ids.GOALERT_DATA_ENCRYPTION_KEY` afin d'être injectée en tant que
  variable d'environnement de secret de conteneur. Toutes les instances partageant
  une base de données doivent utiliser la même clé.

Le mot de passe de la base de données lui-même est généré et géré séparément par le
socle ; le nom de son secret Secret Manager est indiqué dans les sorties du
déploiement de la plateforme (`database_password_secret`).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/health` — l'endpoint public documenté et
non authentifié de GoAlert (200 une fois que le cycle de vie de l'application sort
de l'état « Starting »). Les variantes Cloud Run et GKE utilisent toutes deux par
défaut un test de port **TCP** plutôt qu'un test de chemin HTTP, par choix
conservateur et cohérent avec le catalogue ; la vérification en direct a confirmé
que `/health` renvoie lui aussi un véritable HTTP 200 accompagné de véritables
lignes de journal serveur « listening and serving HTTP », de sorte qu'une sonde
basée sur un chemin HTTP aurait également fonctionné. Un délai initial de 30
secondes et un seuil d'échec élevé (30 tentatives) permettent d'accommoder la durée
de migration du schéma au premier démarrage du job d'init `db-migrate`.

---

## 7. Sorties {#7-outputs}

| Sortie | Type | Description |
|---|---|---|
| `config` | `object` | Objet complet de configuration de l'application (image, variables d'environnement, paramètres de base de données, sondes, chaîne d'init en 3 jobs). |
| `secret_ids` | `map(string)` | `{ GOALERT_DATA_ENCRYPTION_KEY = <secret-id> }`. `DB_PASSWORD` est géré par le socle lui-même. |
| `secret_values` | `sensitive object` | `{ ADMIN_PASSWORD = <generated-password> }`, transmis sous le nom de `explicit_secret_values` afin que le premier apply puisse matérialiser les secrets avant que les valeurs de Secret Manager n'existent pour que le câblage puisse les lire (nécessaire sur le chemin SecretSync de GKE). |
| `storage_buckets` | `list(object)` | Toujours `[]`. |
| `admin_password_secret_id` | `string` | ID du secret Secret Manager contenant le mot de passe administrateur initialisé. |
| `path` | `string` | Chemin absolu du système de fichiers vers le répertoire du module `GoAlert_Common` (utilisé pour résoudre `scripts_dir`). |
| `resource_prefix` | `string` | Préfixe de nommage calculé de la ressource du tenant. |
| `service_name` | `string` | Nom de service calculé à la portée de l'application. |

---

## 8. Port de conteneur et paramètres réseau {#8-container-port-and-network-settings}

GoAlert écoute sur le port **`0.0.0.0:8081`** (`GOALERT_LISTEN`), fixé dans les
variables d'environnement locales — les deux variantes de plateforme définissent
également par défaut `container_port = 8081`.

---

Pour la configuration spécifique à GoAlert et orientée utilisateur (variables par
groupe, sorties et explication de la manière d'explorer chaque service depuis la
Console et la CLI), consultez les guides de plateforme : **[GoAlert_GKE](GoAlert_GKE.md)**
et **[GoAlert_CloudRun](GoAlert_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [GoAlert sur Google Cloud Run](GoAlert_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [GoAlert sur GKE Autopilot](GoAlert_GKE.md) — cette configuration déployée sur GKE.
