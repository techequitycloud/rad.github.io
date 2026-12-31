---
title: "Zammad Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Zammad — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Zammad_Common.md @ 2ea88681 sha256:020044b10384 -->

# Zammad Common — Configuration d'application partagée {#zammad-common--shared-application-configuration}

`Zammad_Common` est la **couche d'application partagée** pour Zammad. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Zammad sur laquelle s'appuient à la fois [Zammad_GKE](Zammad_GKE.md) et [Zammad_CloudRun](Zammad_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'interface de déploiement — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Zammad, consultez les guides de plateforme ([Zammad_GKE](Zammad_GKE.md), [Zammad_CloudRun](Zammad_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Zammad_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Épingle `zammad/zammad` et le Cloud Build qui l'étend avec le point d'entrée GCP | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job du premier déploiement qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage d'objets | Déclare le bucket **Cloud Storage** `zammad-attachments` | Sortie `storage_buckets` |
| Paramètres de base | Définit les variables d'environnement de base de Zammad (`RAILS_ENV`, `POSTGRESQL_PORT`, `ZAMMAD_RAILSSERVER_*`, `RAILS_TRUSTED_PROXIES`) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les configurations par défaut des sondes de démarrage, de vivacité et de disponibilité (HTTP, chemin `/`) | §Observability dans les guides de plateforme |
| Mot de passe du premier administrateur | Génère le premier mot de passe de `admin@example.com` et le stocke dans **Secret Manager** | Sortie `admin_password_secret_id` |

---

## 2. Image de conteneur et point d'entrée personnalisé {#2-container-image-and-custom-entrypoint}

L'image officielle `zammad/zammad` attend directement les variables d'environnement `POSTGRESQL_*`. Les modules de socle GCP injectent les identifiants de base de données sous forme de `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_PORT` et `DB_NAME`. Le composant `scripts/Dockerfile` personnalisé étend l'image officielle et remplace le point d'entrée par un composant `entrypoint.sh` spécifique à GCP qui comble cet écart au démarrage du conteneur.

À chaque démarrage du conteneur, `entrypoint.sh` effectue les étapes suivantes :

1. **Mappage des variables** — traduit les variables de socle `DB_*` selon la convention `POSTGRESQL_*` de Zammad. Le nom d'utilisateur et le mot de passe sont encodés en URL afin que les caractères spéciaux ne rompent pas l'URI `postgres://`.

2. **Contournement TCP pour Cloud Run** — Le composant `docker-entrypoint.sh` de Zammad vérifie la disponibilité de PostgreSQL à l'aide d'un socket TCP bash. Sur **Cloud Run**, `DB_HOST` est un chemin de socket Unix et n'est pas accessible en TCP ; le point d'entrée remplace `POSTGRESQL_HOST` par `DB_IP` (IP privée Cloud SQL). Sur **GKE**, `DB_HOST = 127.0.0.1` (le sidecar cloud-sql-proxy) est accessible en TCP — aucune substitution n'est nécessaire.

3. **Construction de l'URL Redis** — si `REDIS_URL` n'est pas déjà défini et que `REDIS_HOST` est présent, construit `REDIS_URL` à partir de `REDIS_HOST`, `REDIS_PORT` et éventuellement `REDIS_AUTH`.

4. **`zammad-init`** — exécute de manière idempotente l'étape de migration de base de données et de seed de Zammad avant le démarrage de railsserver. Les migrations en attente sont appliquées ; celles déjà exécutées sont ignorées.

5. **Processus d'arrière-plan** — démarre `zammad-scheduler` (récupération des e-mails, escalade des tickets, événements planifiés) et `zammad-websocket` (ActionCable sur le port 6042) en arrière-plan, puis exécute le serveur Rails. Le planificateur dispose de son propre pool de connexions de base de données plus large (`?pool=20`, modifiable avec `ZAMMAD_SCHEDULER_DB_POOL`), car ses threads de travail épuisent le pool par défaut de 5 de Rails et le planificateur s'arrêterait autrement quelques minutes après le démarrage tandis que l'interface web continuerait de répondre.

Récupérez le tag d'image déployé à partir de la sortie `container_image` :

```bash
gcloud artifacts docker images list <registry-url> --project "$PROJECT"
```

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Zammad nécessite **PostgreSQL 15 ou une version ultérieure** ; cette couche définit `POSTGRES_15` comme valeur par défaut et les modules de plateforme rejettent tout autre moteur au moment du plan. Lors du premier déploiement, un job `db-init` unique se connecte à Cloud SQL via le proxy d'authentification et, de manière idempotente :

1. crée l'utilisateur de base de données Zammad avec le mot de passe généré,
2. crée la base de données de l'application (si elle est absente),
3. accorde à l'utilisateur tous les privilèges sur la base de données et le schéma.

Le job `db-init` utilise l'image `postgres:15-alpine` et exécute le script `scripts/db-init.sh`. Il peut être réexécuté sans risque. Inspectez directement la base de données :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Paramètres de cœur de l'application {#4-core-application-settings}

`Zammad_Common` établit l'environnement de base afin que l'application démarre correctement au premier lancement :

- **`RAILS_ENV = "production"` / `NODE_ENV = "production"`** — le mode production active la mise en cache des assets et désactive les sorties de débogage verbeuses.
- **`POSTGRESQL_PORT = "5432"`** — port de connexion PostgreSQL.
- **`ZAMMAD_RAILSSERVER_HOST = "0.0.0.0"` / `ZAMMAD_RAILSSERVER_PORT = "3000"`** — lient le serveur Rails sur toutes les interfaces afin que Cloud Run et GKE puissent acheminer le trafic vers celui-ci.
- **`RAILS_SERVE_STATIC_FILES = "true"`** — sert les assets statiques directement depuis Rails ; requis sur Cloud Run où nginx ne fait pas partie du chemin des requêtes.
- **`RAILS_TRUSTED_PROXIES`** — défini par `entrypoint.sh` sur les équilibreurs de charge de Google, l'adresse de l'équilibreur de charge du site et, sur Cloud Run, l'adresse interne d'origine des requêtes. `visitor-address.rb` utilise cette liste pour trouver l'adresse du visiteur avant que Rails ne le fasse, car Rails considère `X-Forwarded-For` comme provenant de n'importe quel émetteur. Une valeur que vous définissez est conservée.
- **`ELASTICSEARCH_ENABLED = "false"` (par défaut)** — le point d'entrée officiel attend indéfiniment un hôte Elasticsearch joignable lorsque cette valeur est `true`. Définissez `elasticsearch_url` dans le module de plateforme pour activer Elasticsearch et surcharger cette valeur par défaut.
- **`ZAMMAD_WEBSOCKET_HOST = "0.0.0.0"` / `ZAMMAD_WEBSOCKET_PORT = "6042"`** — lient le serveur WebSocket ActionCable sur toutes les interfaces.

Des composants `environment_variables` supplémentaires transmis par le module de plateforme sont fusionnés par-dessus ces valeurs par défaut.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Toutes les sondes utilisent par défaut le protocole HTTP vers `/` (page racine/connexion de Zammad), qui renvoie le code HTTP 200 uniquement une fois l'application entièrement initialisée (y compris la migration du schéma au premier démarrage). Remplacez le composant `path` sur `startup_probe`/`liveness_probe` pour cibler plutôt l'endpoint de santé dédié `/api/v1/ping` de Zammad, si vous le préférez.

- **Sonde de démarrage (startup)** — délai initial de 60 secondes, période de 15 secondes, seuil d'échec de 30. Donne à Zammad jusqu'à ~510 secondes de tolérance totale au démarrage pour les grandes bases de données comportant de nombreuses migrations en attente.
- **Sonde de vivacité (liveness)** — délai initial de 60 secondes, période de 30 secondes, seuil d'échec de 3. Redémarre le conteneur après 3 échecs consécutifs une fois l'application stable.
- **Sonde de disponibilité (readiness probe) (GKE)** — délai initial de 30 secondes, période de 10 secondes, seuil d'échec de 3.

Les deux variantes de plateforme utilisent les mêmes sondes HTTP. Contrairement à certaines applications (par exemple Mautic), Zammad ne nécessite pas de contournement de sonde TCP — le chemin racine répond en HTTP brut sans émettre de redirections.

---

## 6. Stockage d'objets {#6-object-storage}

Un bucket **Cloud Storage** `zammad-attachments` dédié est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Ce bucket contient les fichiers joints de Zammad qui ne sont pas servis via NFS.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~attachments"
gcloud storage ls gs://<attachments-bucket>/
```

Le partage NFS (`/opt/zammad/storage` par défaut) et ce bucket se complètent : NFS fournit le système de fichiers partagé en temps réel pour les E/S de pièces jointes actives ; le bucket GCS fournit un stockage d'objets durable.

---

## 7. Secrets dans Secret Manager {#7-secrets-in-secret-manager}

Zammad gère ses propres clés de signature internes au moment de l'exécution. `Zammad_Common` génère un secret d'application, le premier mot de passe de l'administrateur `admin@example.com`, et le transmet au conteneur sous la forme `ADMIN_PASSWORD`. À chaque démarrage, après `zammad-init` et avant le serveur web, `scripts/first-admin.rb` vérifie la présence d'un administrateur. C'est uniquement s'il n'en existe aucun qu'il crée le compte, doté des rôles Admin et Agent, et ferme l'assistant *Getting started*. Un site qui est déjà configuré, ainsi qu'une importation en cours depuis un autre système, ne sont pas modifiés. Si la vérification échoue, le conteneur s'arrête avec une erreur. La sortie `admin_password_secret_id` nomme le secret ; les guides de plateforme le restituent sous le nom `admin_password_secret`.

Le mot de passe de la base de données et le mot de passe root PostgreSQL sont gérés par le module de socle ; la sortie `database_password_secret` nomme le premier. Lisez un secret avec :

```bash
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

---

Pour la configuration spécifique à Zammad destinée aux utilisateurs (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Zammad_GKE](Zammad_GKE.md)** et **[Zammad_CloudRun](Zammad_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Zammad sur Google Cloud Run](Zammad_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Zammad sur GKE Autopilot](Zammad_GKE.md) — cette configuration déployée sur GKE.
