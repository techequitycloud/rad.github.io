---
title: "Keycloak Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Keycloak — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Keycloak_Common.md @ 2ea88681 sha256:dd13a251d106 -->

# Keycloak Common — Configuration partagée de l'application {#keycloak-common--shared-application-configuration}

`Keycloak_Common` est la **couche application partagée** pour Keycloak. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Keycloak sur laquelle s'appuient [Keycloak_GKE](Keycloak_GKE.md) et [Keycloak_CloudRun](Keycloak_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Keycloak, consultez les guides de plateforme ([Keycloak_GKE](Keycloak_GKE.md), [Keycloak_CloudRun](Keycloak_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Keycloak_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Éingle `quay.io/keycloak/keycloak` et construit une variante personnalisée **optimisée pour la production** (`kc.sh build` → `start --optimized`) via un Dockerfile multi-étape | Sortie `container_image` du déploiement de la plateforme |
| Point d'entrée personnalisé | Associe les variables d'environnement injectées par le socle `DB_*` aux variables Keycloak `KC_DB_*`, assemble l'URL JDBC `KC_DB_URL` et détecte automatiquement l'URL publique pour `KC_HOSTNAME` | Comportement de l'application dans les guides de plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme seul moteur pris en charge | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` de premier déploiement qui crée le rôle et la base de données et accorde les privilèges sur le schéma (idempotent, compatible PostgreSQL 15+) | Sortie `initialization_jobs` |
| Secrets | Crée le secret du **mot de passe administrateur de bootstrap** dans Secret Manager (`KC_BOOTSTRAP_ADMIN_PASSWORD`) | Sortie `secret_ids` |
| Environnement de base | Injecte `KC_DB=postgres`, `KC_PROXY_HEADERS=xforwarded`, `KC_HTTP_ENABLED`, `KC_HEALTH_ENABLED`, `KC_METRICS_ENABLED`, `KC_BOOTSTRAP_ADMIN_USERNAME=admin` | § Environment dans les guides de plateforme |
| Stockage objet | **Aucun** — Keycloak stocke tout son état dans PostgreSQL (`storage_buckets = []`) | Sortie `storage_buckets` |
| Contrôles de santé | Fournit des valeurs par défaut pour les sondes TCP de démarrage (délai de 30 s, 30 échecs) et TCP de disponibilité (délai de 60 s) sur le port 8080 — l'URL de santé `/health` de Keycloak réside sur le port de gestion non exposé 9000 | § Observabilité dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Le seul secret au niveau de l'application de Keycloak est le **mot de passe administrateur de bootstrap** — un mot de passe aléatoire de 20 caractères stocké sous la forme `secret-<prefix>-keycloak-admin-password` et injecté dans le conteneur sous la forme `KC_BOOTSTRAP_ADMIN_PASSWORD` (nom d'utilisateur `admin` via `KC_BOOTSTRAP_ADMIN_USERNAME`). Le **mot de passe de la base de données** est généré par le socle et injecté sous la forme `DB_PASSWORD` ; le point d'entrée l'associe à `KC_DB_PASSWORD` à l'exécution.

```bash
# List the Keycloak secrets
gcloud secrets list --project "$PROJECT" --filter="name~keycloak"

# Retrieve the bootstrap admin password for first login
gcloud secrets versions access latest \
  --secret="$(gcloud secrets list --project "$PROJECT" \
    --filter='name~keycloak-admin-password' --format='value(name)' --limit=1)" \
  --project "$PROJECT"
```

L'administrateur de bootstrap est **temporaire par conception** — connectez-vous sur `<service-url>/admin`, créez un administrateur permanent, puis supprimez ou faites pivoter l'utilisateur de bootstrap.

---

## 3. Image de conteneur et point d'entrée personnalisé {#3-container-image-and-custom-entrypoint}

`Keycloak_Common` construit une image personnalisée avec Cloud Build (un `cloudbuild.yaml` + `Dockerfile` dans `scripts/`). Le Dockerfile multi-étape :

1. **Étape Builder** — exécute `/opt/keycloak/bin/kc.sh build` avec `KC_DB=postgres`, `KC_HEALTH_ENABLED=true` et `KC_METRICS_ENABLED=true`, en intégrant le fournisseur de base de données et les fonctionnalités dans un build optimisé pour la production.
2. **Étape Runtime** — copie le build optimisé, superpose `/keycloak-entrypoint.sh` (en basculant vers l'utilisateur UBI non privilégié `1000`) et démarre avec `kc.sh start --optimized` afin que l'étape de build lente ne s'exécute jamais au démarrage.

Le point d'entrée effectue ces actions à chaque démarrage du conteneur :

1. **Assemblage de l'URL JDBC.** Construit `KC_DB_URL = jdbc:postgresql://<host>:<port>/<db>` à partir des éléments `DB_HOST`/`DB_PORT`/`DB_NAME` injectés par la plateforme. Si `DB_HOST` est un répertoire de sockets Unix Cloud SQL (commençant par `/`), il **se replie sur `DB_IP`** — le pilote JDBC PostgreSQL ne peut pas utiliser de sockets Unix, c'est également la raison pour laquelle la variante Cloud Run définit par défaut `enable_cloudsql_volume = false`.
2. **Association des identifiants.** Associe `DB_USER` → `KC_DB_USERNAME` et `DB_PASSWORD` → `KC_DB_PASSWORD`, uniquement lorsqu'ils ne sont pas déjà définis, afin que les opérateurs puissent remplacer n'importe quelle variable `KC_DB_*` via `environment_variables`.
3. **Détection automatique du nom d'hôte.** Sauf si `KC_HOSTNAME` est explicitement défini, exporte l'URL de service injectée par le socle en tant que `KC_HOSTNAME` (`CLOUDRUN_SERVICE_URL` sur Cloud Run, sinon `GKE_SERVICE_URL` sur GKE) — la même adresse que le module publie sous le nom `service_url`, afin que l'émetteur OIDC corresponde, avec `KC_HOSTNAME_STRICT=false` derrière le frontal effectuant la terminaison TLS.
4. **Lancement.** Affiche un résumé de la configuration et exécute `exec` sur `kc.sh start --optimized`.

```bash
# Check the entrypoint's configuration summary in the logs
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" \
  --limit 50 | grep -E "KC_DB_URL|KC_HOSTNAME|Keycloak"
```

---

## 4. Moteur de base de données et bootstrap {#4-database-engine-and-bootstrap}

Keycloak nécessite **PostgreSQL** ; le moteur est fixé à `POSTGRES_15` à l'intérieur de `Keycloak_Common`. À chaque apply, un job unique `db-init` (`postgres:15-alpine`, jusqu'à 3 nouvelles tentatives) effectue de manière idempotente les opérations suivantes :

1. Crée le rôle de l'application (ou met à jour son mot de passe s'il existe) et l'accorde à `postgres` afin que le superutilisateur puisse gérer ses objets.
2. Crée la base de données Keycloak possédée par ce rôle (ou corrige la propriété si elle existe).
3. Accorde tous les privilèges sur la base de données **et sur `SCHEMA public`** — requis pour PostgreSQL 15+, où `public` n'est plus accessible en écriture pour tout le monde.
4. Envoie un signal d'arrêt `POST /quitquitquit` au conteneur d'accompagnement (sidecar) Cloud SQL Proxy afin que le Job se termine proprement sur GKE.

Keycloak lui-même crée et migre le schéma au premier démarrage. Inspectez la base de données directement :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme (préfixés par le nom du tenant au moment du déploiement).

---

## 5. Valeurs par défaut de l'environnement de base {#5-core-environment-defaults}

`Keycloak_Common` établit l'environnement de base afin que Keycloak démarre correctement en mode production derrière un frontal effectuant la terminaison TLS :

- **`KC_DB = postgres`** — le fournisseur de base de données, également intégré dans le build optimisé.
- **`KC_PROXY_HEADERS = xforwarded`** et **`KC_HTTP_ENABLED = true`** — Cloud Run / l'équilibreur de charge GKE effectuent la terminaison TLS et transmettent les en-têtes `X-Forwarded-*` ; Keycloak communique en HTTP clair sur le port 8080 derrière eux.
- **`KC_HEALTH_ENABLED = true`** et **`KC_METRICS_ENABLED = true`** — exposent `/health` et `/metrics` sur le port de gestion 9000.
- **`KC_BOOTSTRAP_ADMIN_USERNAME = admin`** — associé au mot de passe Secret Manager ci-dessus.
- `KC_DB_URL`, `KC_DB_USERNAME`, `KC_DB_PASSWORD` et `KC_HOSTNAME` sont résolus **à l'exécution** par le point d'entrée, jamais en dur — le socle préfixe par le tenant les vrais noms de rôle et de base de données, donc les coder en dur s'authentifierait en tant que rôle inexistant.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Keycloak 25+ sert `/health`, `/health/ready`, `/health/live` et `/metrics` sur le **port de gestion séparé 9000** — et non sur le port HTTP 8080 que les plateformes testent. Une sonde HTTP vers `8080/health` renverrait toujours une erreur 404, les valeurs par défaut sont donc des vérifications TCP qui confirment que l'écouteur HTTP accepte les connexions :

- **Sonde de démarrage (startup)** — TCP sur 8080, délai initial de 30 s, période de 10 s, seuil d'échec de 30 (jusqu'à environ 330 s pour le démarrage de la JVM + les migrations de schéma du premier démarrage).
- **Sonde de disponibilité (readiness)** — TCP sur 8080, délai initial de 60 s, période de 15 s, seuil d'échec de 3.
- **Sonde de vivacité (liveness)** — la variante Cloud Run remplace cela par HTTP `/` (délai de 60 s), qui répond sur 8080 une fois que Keycloak est opérationnel.

Ne réduisez pas le budget de démarrage : au premier démarrage, Keycloak doit se connecter à PostgreSQL et créer l'intégralité de son schéma avant que l'écouteur ne s'ouvre.

---

## 7. Stockage objet {#7-object-storage}

Aucun. Keycloak conserve les royaumes (realms), les clients, les utilisateurs et les sessions entièrement dans PostgreSQL — `Keycloak_Common` déclare `storage_buckets = []` et aucun volume GCS, de sorte qu'une sauvegarde de base de données capture l'état complet du déploiement.

---

Pour la configuration spécifique à Keycloak et destinée aux utilisateurs (variables par groupe, sorties et méthodes pour explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Keycloak_GKE](Keycloak_GKE.md)** et **[Keycloak_CloudRun](Keycloak_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Keycloak sur Google Cloud Run](Keycloak_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Keycloak sur GKE Autopilot](Keycloak_GKE.md) — cette configuration déployée sur GKE.
