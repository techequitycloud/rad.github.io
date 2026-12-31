---
title: "Coder Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Coder — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Coder_Common.md @ 2ea88681 sha256:b1a9ede49307 -->

# Coder Common — Configuration d'application partagée {#coder-common--shared-application-configuration}

`Coder_Common` est la **couche d'application partagée** pour Coder. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Coder sur laquelle [Coder_GKE](Coder_GKE.md) et [Coder_CloudRun](Coder_CloudRun.md) s'appuient, garantissant ainsi que les deux variantes de plate-forme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche (elle ne dispose d'aucune entrée d'interface utilisateur de déploiement), mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plate-forme.

Pour l'infrastructure qui provisionne et exécute réellement Coder, consultez les guides de plate-forme ([Coder_GKE](Coder_GKE.md), [Coder_CloudRun](Coder_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Coder_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Construit un wrapper personnalisé léger FROM `ghcr.io/coder/coder:<version>` via Cloud Build (image de base mise en miroir dans Artifact Registry) | Sortie `container_image` du déploiement de la plate-forme |
| Point d'entrée personnalisé | Installe `cloud-entrypoint.sh`, qui assemble `CODER_PG_CONNECTION_URL` à partir des variables d'environnement du socle `DB_*` et définit `CODER_ACCESS_URL`, crée le premier propriétaire sur un nouveau site, puis exécute `coder server` | Comportement de l'application dans les guides de plate-forme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** (Coder requiert PostgreSQL 13+) | §Database dans les guides de plate-forme |
| Amorçage de la base de données | Définit le job `db-init` qui crée la base de données vide et le rôle propriétaire — Coder exécute ses propres migrations de schéma au démarrage | Sortie `initialization_jobs` |
| Secrets | `RAD_ADMIN_PASSWORD`, le mot de passe généré du premier propriétaire. Coder génère lui-même ses clés de signature et les conserve dans PostgreSQL | Sortie `admin_password_secret` du déploiement de la plate-forme |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Valeurs par défaut des variables d'environnement principales | `CODER_HTTP_ADDRESS=0.0.0.0:3000`, `CODER_TELEMETRY_ENABLE=false`, `CODER_VERBOSE=false` | Environnement du conteneur en cours d'exécution |
| Contrôles de santé | Valeurs par défaut des sondes de démarrage (`/healthz`, délai de 60 s, 30 échecs) et de vivacité (`/healthz`, délai de 60 s) | §Observability dans les guides de plate-forme |
| Sonde de disponibilité (readiness) | HTTP `/healthz`, délai initial de 30 s, période de 10 s, 3 échecs | Appliqué au conteneur en cours d'exécution |

---

## 2. Image de conteneur et point d'entrée personnalisé {#2-container-image-and-custom-entrypoint}

`Coder_Common` construit un wrapper léger au-dessus de l'image du plan de contrôle Coder amont. Le Dockerfile utilise un **ARG de build spécifique à l'application** (`CODER_VERSION`) plutôt que le paramètre générique `APP_VERSION` — le socle injecte `APP_VERSION` dans chaque build et écraserait sinon le tag avec `latest`, ce que les tags GHCR préfixés par semver de Coder ne fournissent pas. Lorsque `application_version == "latest"`, le module épingle `v2.24.1`.

Le script `cloud-entrypoint.sh` (POSIX sh, installé sur `/usr/local/bin/cloud-entrypoint.sh`, exécuté en tant qu'utilisateur non-root `coder`) effectue ces actions à chaque démarrage du conteneur :

1. **Assemblage de l'URL de connexion.** Coder consomme une variable, `CODER_PG_CONNECTION_URL`, analysée comme une URL `postgres://` — le chemin du socket Unix Cloud SQL ne peut pas figurer dans l'autorité de l'URL (ses deux-points perturbent l'analyse). Sur **Cloud Run**, où `DB_HOST` est le répertoire des sockets, le script privilégie `DB_IP` (l'IP privée de l'instance) au TCP avec `sslmode=require` (Cloud SQL rejette le TCP en IP privée non chiffré). Sur **GKE**, `DB_HOST` est le sidecar `127.0.0.1` cloud-sql-proxy, d'où `sslmode=disable` (TLS déjà terminé par le proxy).
2. **Encodage du mot de passe.** Le mot de passe de la base de données est encodé en pourcentage selon la norme RFC-3986 avant d'être inséré dans le userinfo de l'URL, de sorte que les mots de passe générés contenant `%`, `@` ou `:` ne perturbent jamais l'analyse de l'URL.
3. **URL d'accès.** Exporte `CODER_ACCESS_URL` à partir de `CLOUDRUN_SERVICE_URL` (ou `GKE_SERVICE_URL`) injecté. Coder construit les URL de connexion d'espace de travail/agent et les URI de redirection OAuth à partir de cette valeur.
4. **Lancement.** Exécute `coder server` (`CMD ["/opt/coder", "server"]`). Coder exécute ses propres migrations de schéma au démarrage — il n'y a pas d'étape de migration distincte.

Les variables d'environnement `CODER_PG_CONNECTION_URL` ou `CODER_ACCESS_URL` explicitement fournies prennent toujours le pas. Pour inspecter ce que le point d'entrée a résolu :

```bash
# Cloud Run — the entrypoint logs its resolved config at startup
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 30 | grep "cloud-entrypoint"

# GKE — check the Coder pod startup output
kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=50 | grep -E "cloud-entrypoint|Started HTTP listener"
```

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

Coder requiert **PostgreSQL 13+** ; le moteur est fixé à `POSTGRES_15` au sein de `Coder_Common` et MySQL est rejeté par la validation au moment du plan de la variante de plate-forme. Lors du déploiement, un job ponctuel `db-init` (`postgres:15-alpine`, `execute_on_apply = true`, délai d'attente de 600 s) se connecte en tant que superutilisateur `postgres` et effectue de manière idempotente les opérations suivantes :

1. Crée le rôle d'application avec `LOGIN CREATEDB` (ou réinitialise son mot de passe s'il existe).
2. Crée la base de données (dont le propriétaire est `postgres` — le superutilisateur de Cloud SQL ne peut pas `SET ROLE` vers des rôles d'application).
3. Accorde tous les privilèges sur la base de données et sur le schéma `public` au rôle de l'application, puis réassigne la propriété du schéma `public` à celui-ci — les migrations de Coder y créent tous les objets.
4. Envoie un signal d'arrêt `POST /quitquitquit` au sidecar Cloud SQL Proxy afin que le pod du Job se termine proprement.

Coder applique lui-même les migrations de schéma à chaque démarrage du serveur, de sorte que le job ne touche jamais au schéma. Inspectez directement la base de données :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plate-forme.

---

## 4. Secrets — le mot de passe du premier propriétaire {#4-secrets--the-first-owners-password}

`Coder_Common` crée un secret avec `App_Common/modules/admin_password` : le mot de passe du premier propriétaire, `admin_email`. En l'absence de propriétaire, le premier visiteur d'un nouveau site le deviendrait. Le point d'entrée démarre donc d'abord Coder sur `127.0.0.1` et lui demande si un utilisateur existe. Ce n'est qu'en cas de réponse négative claire qu'il crée le propriétaire ; en cas de réponse incertaine, le conteneur s'arrête et redémarre. Un site comportant des utilisateurs n'est jamais modifié, et un mot de passe modifié ultérieurement dans Coder n'est pas réécrit.

Coder génère ses clés de signature au premier démarrage et les conserve dans la base de données PostgreSQL, de sorte que la recréation de conteneurs, la mise à l'échelle et la migration de plate-forme ne désynchronisent jamais un identifiant. L'autre secret est le mot de passe de la base de données géré par le socle :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~coder"
gcloud secrets versions access latest --secret=<db-password-secret> --project "$PROJECT"
```

Les opérateurs souhaitant utiliser l'authentification unique (SSO) peuvent injecter des secrets clients OIDC via le transfert `secret_environment_variables` de la variante de plate-forme.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Coder_Common` établit l'environnement de base afin que le plan de contrôle s'initialise correctement au premier démarrage :

- **Adresse de liaison** — `CODER_HTTP_ADDRESS = "0.0.0.0:3000"` lie toutes les interfaces sur le port du conteneur du socle (3000).
- **Télémétrie désactivée** — `CODER_TELEMETRY_ENABLE = "false"` ; le service est accessible via son propre trafic d'entrée Cloud Run / GKE, le tunnel de développement automatique de Coder est donc inutile.
- **Journaux structurés** — `CODER_VERBOSE = "false"` maintient un volume de journaux STDOUT raisonnable pour la capture par Cloud Logging / GKE.
- **Migrations au démarrage** — Coder applique automatiquement ses migrations de base de données à chaque démarrage, de sorte que les mises à niveau de version ne nécessitent aucune étape manuelle.
- **Plan de contrôle sans état** — aucun NFS ni Redis n'est connecté : les sessions, la file d'attente des builds d'espaces de travail, les modèles et les clés de signature résident tous dans PostgreSQL.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/healthz`, que Coder sert sans authentification avec un code HTTP 200 une fois le serveur à l'écoute.

- **Sonde de démarrage (startup probe)** — HTTP `/healthz`, délai initial de 60 s, période de 15 s, seuil d'échec de 30. Cela accorde à Coder jusqu'à 60 + (30 × 15) = 510 secondes à compter du démarrage du conteneur — une marge généreuse pour la migration de schéma du premier démarrage face à une instance Cloud SQL fraîchement provisionnée.
- **Sonde de vivacité (liveness probe)** — HTTP `/healthz`, délai initial de 60 s, période de 30 s, seuil d'échec de 3.
- **Sonde de disponibilité (readiness probe)** — HTTP `/healthz`, délai initial de 30 s, période de 10 s, seuil d'échec de 3.

Étant donné que `/healthz` ne requiert aucune authentification, les sondes réussissent sans identifiants — ne les redirigez pas vers des chemins d'API sous `/api/v2/*` qui nécessitent un jeton de session.

---

## 7. Stockage objet {#7-object-storage}

Un unique bucket **Cloud Storage** (suffixe de nom `storage`, classe `STANDARD`, prévention de l'accès public activée) est déclaré ici et provisionné par le socle dans la région de déploiement. Le plan de contrôle sans état n'en dépend pas — il est disponible pour les ressources de modèles ou l'utilisation par l'opérateur. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~coder"
```

---

Pour la configuration spécifique à Coder et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plate-forme :
**[Coder_GKE](Coder_GKE.md)** et **[Coder_CloudRun](Coder_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Coder sur Google Cloud Run](Coder_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Coder sur GKE Autopilot](Coder_GKE.md) — cette configuration déployée sur GKE.
