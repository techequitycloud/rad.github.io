---
title: "Gitea Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Gitea — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Gitea_Common.md @ 2ea88681 sha256:325e6ad6030b -->

# Gitea Common — Configuration d'application partagée {#gitea-common--shared-application-configuration}

`Gitea_Common` est la **couche d'application partagée** pour Gitea. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Gitea sur laquelle s'appuient les variantes GKE et [Gitea_CloudRun](Gitea_CloudRun.md), garantissant ainsi que les deux variantes de plate-forme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne possède aucune entrée d'UI de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut visibles dans la documentation de la plate-forme.

Pour l'infrastructure qui provisionne et exécute réellement Gitea, consultez le guide de la plate-forme ([Gitea_CloudRun](Gitea_CloudRun.md)) et les guides du socle ([App_CloudRun](App_CloudRun.md), [App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Gitea_Common | Où cela apparaît |
|---|---|---|
| Image conteneur | Build personnalisé léger basé sur l'image officielle `gitea/gitea:<version>` (Cloud Build) avec un point d'entrée de plate-forme | Sortie `container_image` du déploiement de la plate-forme |
| Point d'entrée de la plate-forme | Compose `GITEA__database__{HOST,NAME,USER,SSL_MODE}` à partir des variables d'environnement injectées par le socle `DB_*` au démarrage du conteneur, puis exécute le point d'entrée standard de Gitea | Comportement de l'application dans le guide de la plate-forme |
| Moteur de base de données | Fixe **PostgreSQL** (`GITEA__database__DB_TYPE = "postgres"`) | §Database dans le guide de la plate-forme |
| Amorçage de la base de données | Définit le job `db-init` (`postgres:15-alpine`) qui crée de manière idempotente le rôle et la base de données préfixés par le tenant | Sortie `initialization_jobs` |
| Secrets de l'application | Génère `SECRET_KEY` et `INTERNAL_TOKEN` dans Secret Manager ; réutilise le mot de passe de base de données du socle comme `GITEA__database__PASSWD` | Sortie `secret_ids` |
| Valeurs d'environnement par défaut du noyau | `INSTALL_LOCK=true`, inscription depuis `registration`, domaine du serveur/URL racine/port, `APP_DATA_PATH` sur NFS | Environnement d'exécution du service |
| Contrôles de santé | Sondes de démarrage (`/api/healthz`, délai de 30 s) et de vivacité (`/api/healthz`, délai de 15 s) par défaut | §Observability dans le guide de la plate-forme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Deux secrets spécifiques à Gitea sont générés une seule fois (valeurs aléatoires de 64 caractères) et stockés dans Secret Manager, car ils doivent impérativement rester stables entre les redémarrages :

- `secret-<prefix>-gitea-secret-key` — Clé secrète `SECRET_KEY` de Gitea, utilisée pour chiffrer les données sensibles stockées (secrets 2FA, jetons OAuth2). La faire pivoter invalide ces données chiffrées.
- `secret-<prefix>-gitea-internal-token` — Jeton `INTERNAL_TOKEN` de Gitea, authentifiant les propres appels d'API internes de Gitea.

Le mot de passe de la base de données n'est **pas** créé ici — il s'agit du secret `DB_PASSWORD` géré par le socle, associé par alias à la variable d'environnement `GITEA__database__PASSWD` par la variante de la plate-forme. Une attente de propagation de 30 secondes s'exécute après la création des secrets avant que les ressources dépendantes ne les lisent.

Sur Cloud Run, les secrets sont injectés directement sous leurs noms de variables d'environnement `GITEA__security__*`. Sur GKE, le CRD SecretSync interdit les underscores consécutifs dans les clés de secrets synchronisées, ils sont donc matérialisés sous des clés simples (`SECRET_KEY`, `INTERNAL_TOKEN`) et lus à partir de fichiers montés via CSI en utilisant la convention native `GITEA__section__KEY__FILE` de Gitea.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~gitea"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

---

## 3. Image conteneur et point d'entrée de la plate-forme {#3-container-image-and-platform-entrypoint}

L'image est un **build quasi standard** : `FROM gitea/gitea:<application_version>` plus un script copié (`/platform-entrypoint.sh`), construit par Cloud Build et poussé vers Artifact Registry. Le socle injecte `APP_VERSION` en tant qu'argument de build (build arg) qui sélectionne le tag amont.

Le point d'entrée existe parce que Cloud Run ne réalise **pas** l'interpolation des références de variables d'environnement `$(VAR)` de la même manière que Kubernetes. À chaque démarrage de conteneur, il :

1. Résout l'hôte de la base de données à partir de `DB_HOST` (avec un repli sur `DB_IP`, puis loopback).
2. Sélectionne le mode SSL Postgres par saut de connexion — socket Unix Cloud SQL Auth Proxy ou proxy loopback → `disable` ; TCP IP privée directe → `require` (Cloud SQL rejette le TCP non chiffré).
3. Exporte `GITEA__database__HOST`, `GITEA__database__NAME`, `GITEA__database__USER` et `GITEA__database__SSL_MODE` à partir des valeurs injectées (préfixées par le tenant) `DB_*`, en consignant une ligne `Gitea DB wired: …`.
4. Exécute le `/usr/bin/entrypoint` standard de Gitea, qui écrit toutes les variables d'environnement `GITEA__*` dans `app.ini` et lance le serveur sous s6.

```bash
# Confirm the DB wiring the entrypoint chose
gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 30 | grep "Gitea DB wired"
```

---

## 4. Initialisation de la base de données {#4-database-initialization}

Le job `db-init` par défaut (image `postgres:15-alpine`, `execute_on_apply = true`, jusqu'à 3 essais) s'exécute à chaque apply et est idempotent :

1. Attend que l'instance Cloud SQL accepte les connexions.
2. Crée le rôle d'application préfixé par le tenant s'il est absent (ou réinitialise son mot de passe), lui octroie `CREATEDB` et l'accorde à `postgres`.
3. Crée la base de données Gitea possédée par ce rôle si elle est absente (ou corrige la propriété), puis accorde tous les privilèges.

Gitea exécute lui-même ses migrations de schéma automatiquement au démarrage, de sorte que les montées de version ne nécessitent aucune étape de migration manuelle.

```bash
gcloud run jobs executions list --job=<service-name>-db-init --project "$PROJECT" --region "$REGION"
```

---

## 5. Valeurs d'environnement par défaut du noyau {#5-core-environment-defaults}

- `GITEA__database__DB_TYPE = "postgres"` — le seul moteur pris en charge par cette couche.
- `GITEA__server__DOMAIN` / `GITEA__server__ROOT_URL` — issus de `public_domain` / `public_url` (définissent les URL de clonage ; configurés sur l'hôte réel en production).
- `GITEA__server__HTTP_PORT = 3000`, `GITEA__server__PROTOCOL = "http"` — la terminaison TLS s'effectue en périphérie de la plate-forme.
- `GITEA__security__INSTALL_LOCK = "true"` — l'assistant d'installation web du premier lancement est ignoré ; la configuration est entièrement pilotée par l'environnement.
- `scripts/first-admin.sh` crée le premier administrateur sur un site sans aucun compte, avant que le serveur web ne démarre, et ferme l'inscription pour un nouveau site. L'entrée `registration` (`auto`, `open`, `closed`) tranche pour les sites existants.
- `GITEA__server__APP_DATA_PATH = <nfs_mount_path>` — les référentiels (repositories), les objets LFS et les pièces jointes persistent sur le volume NFS partagé.

Les éléments `environment_variables` fournis par l'utilisateur fusionnent par-dessus ces valeurs par défaut, de sorte que n'importe quel élément `GITEA__<section>__<KEY>` peut être surchargé par déploiement.

---

## 6. Stockage objet {#6-object-storage}

`Gitea_Common` ne déclare aucun compartiment (bucket) propre (la sortie `storage_buckets` est vide) — les données durables de la forge résident sur le volume NFS via `APP_DATA_PATH`. Le socle de la variante de la plate-forme provisionne tout de même un compartiment GCS `data` polyvalent et le compartiment de sauvegarde automatisée :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~gitea"
```

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Les deux sondes ciblent l'URL de santé non authentifiée de Gitea `/api/healthz`, qui renvoie un code HTTP 200 une fois que le serveur est opérationnel :

- **Sonde de démarrage (startup probe)** — HTTP `/api/healthz`, délai initial de 30 s (la variante de la plate-forme applique une période de 20 s, seuil d'échec de 10).
- **Sonde de vivacité (liveness probe)** — HTTP `/api/healthz`, délai initial de 15 s, période de 30 s, seuil d'échec de 3.

Gitea démarre rapidement (binaire Go unique), mais le premier démarrage exécute également des migrations de schéma sur une base de données fraîchement créée — le délai initial de 30 secondes prend cela en compte.

---

Pour la configuration spécifique à Gitea et destinée à l'utilisateur (variables par groupe, sorties, et méthode pour explorer chaque service depuis la console et la CLI), consultez le guide de la plate-forme :
**[Gitea_CloudRun](Gitea_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Gitea sur Google Cloud Run](Gitea_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Gitea sur GKE Autopilot](Gitea_GKE.md) — cette configuration déployée sur GKE.
