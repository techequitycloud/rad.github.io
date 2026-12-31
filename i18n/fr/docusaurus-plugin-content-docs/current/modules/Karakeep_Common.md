---
title: "Karakeep Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Karakeep — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Karakeep_Common.md @ 2ea88681 sha256:138d5627fe3a -->

# Karakeep Common — Configuration d'application partagée {#karakeep-common--shared-application-configuration}

`Karakeep_Common` est la **couche application partagée** pour Karakeep. Elle n'est pas déployée de manière isolée ; à la place, elle fournit la configuration spécifique à Karakeep sur laquelle s'appuient à la fois [Karakeep_GKE](Karakeep_GKE.md) et [Karakeep_CloudRun](Karakeep_CloudRun.md), garantissant que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement propre — mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Karakeep, consultez les guides de plateforme ([Karakeep_GKE](Karakeep_GKE.md), [Karakeep_CloudRun](Karakeep_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Karakeep_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `NEXTAUTH_SECRET` (alphanumérique de 44 caractères) et `MEILI_MASTER_KEY` (alphanumérique de 32 caractères) et les stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Référence l'image officielle `ghcr.io/karakeep-app/karakeep` via un petit Dockerfile qui ajoute le script de démarrage | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Aucun** — `database_type = "NONE"` ; Karakeep n'utilise aucune instance Cloud SQL | §Database dans les guides de plateforme |
| Persistance | Ne déclare aucun job de bootstrap de base de données ; l'état réside entièrement sur le volume NFS de la plateforme, configuré au niveau du module d'application | N/A — aucun `initialization_jobs` provenant de cette couche |
| Stockage d'objets | Aucun — `storage_buckets = []` | Sortie `storage_buckets` (vide) |
| Paramètres principaux | Définit le port de base (3000) et les cibles des sondes | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/` | §Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager :

- **`NEXTAUTH_SECRET`** — une chaîne aléatoire alphanumérique de 44 caractères. Signe tous les JWT de session. Sa rotation après le premier démarrage invalide immédiatement chaque session utilisateur active, forçant tout le monde à se reconnecter.
- **`MEILI_MASTER_KEY`** — une chaîne aléatoire alphanumérique de 32 caractères, partagée entre l'application Karakeep et son sidecar Meilisearch. Les deux doivent présenter cette clé lorsqu'ils communiquent avec Meilisearch. Elle peut faire l'objet d'une rotation, mais l'application et le sidecar doivent être redéployés ensemble — une clé obsolète d'un côté rompt l'authentification de recherche entre eux.

Récupérez les secrets après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~karakeep"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Aucun secret de mot de passe de base de données n'existe pour ce module — il n'y a pas de base de données. Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity utilisé ailleurs dans le catalogue.

---

## 3. Pas de base de données, pas de job de bootstrap {#3-no-database-no-bootstrap-job}

Karakeep persiste entièrement dans une base de données SQLite intégrée et des ressources téléversées sous `DATA_DIR` (`/data`) sur le volume NFS de la plateforme — il n'y a pas d'instance Cloud SQL, et par conséquent aucun job de bootstrap de type `db-init` provenant de cette couche. `database_type = "NONE"` est défini explicitement dans la sortie `config` afin que le socle ignore entièrement le provisionnement d'une instance Cloud SQL.

`enable_nfs` et `nfs_mount_path` sont des variables de socle ordinaires déclarées et transmises au niveau du **module d'application** (`Karakeep_CloudRun`/`Karakeep_GKE`), et non par cette couche Common — Common suppose simplement que le volume sera présent.

---

## 4. Image de conteneur {#4-container-image}

`Karakeep_Common` définit `container_image = "ghcr.io/karakeep-app/karakeep:<tag>"` et `image_source = "custom"` : Cloud Build ajoute le script de démarrage. Il s'agit d'un écart délibéré par rapport à la source du clone de ce module (`UptimeKuma_Common`), qui nécessitait un build personnalisé pour modifier le mode journal de SQLite afin de le désactiver du mode WAL. La source propre de Karakeep intègre déjà le mode WAL derrière une variable d'environnement optionnelle `DB_WAL_MODE` (utilisant par défaut le mode `DELETE` sûr pour NFS), que ce module ne définit jamais — aucun correctif n'est donc requis.

`<tag>` est résolu à partir de `application_version` : `"latest"` correspond à la version de publication testée `"0.36.0"` (il n'y a pas de tag littéral `"latest"` sur Docker Hub/GHCR) ; toute autre valeur est transmise telle quelle (par ex. `"0.28.0"`).

---

## 5. Le sidecar Meilisearch (déclaré au niveau de la couche Application) {#5-the-meilisearch-sidecar-declared-at-the-application-layer}

Karakeep nécessite Meilisearch pour la recherche — sans lui, `MEILI_ADDR` n'est pas défini et la recherche est silencieusement désactivée. Ce sidecar n'est **pas** déclaré par `Karakeep_Common` ; il est ajouté par chaque module d'application (`Karakeep_CloudRun`/`Karakeep_GKE`) via le mécanisme `additional_services` du socle, en référençant la sortie de secret `MEILI_MASTER_KEY` de `Karakeep_Common` afin que l'application et le sidecar partagent la même clé d'authentification. Consultez les guides de plateforme pour connaître le câblage exact.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes par défaut ciblent `/` — la page de connexion/d'accueil publique de Karakeep, accessible sans authentification. Karakeep ne documente pas d'endpoint `/health` ou `/healthz` dédié.

- **Cloud Run et GKE** utilisent tous deux une sonde HTTP ciblant `/` avec un délai initial de 30 secondes et un seuil d'échec généreux (30 pour le démarrage) pour tolérer la configuration du schéma au premier démarrage.

---

Pour la configuration spécifique à Karakeep et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Karakeep_GKE](Karakeep_GKE.md)** et **[Karakeep_CloudRun](Karakeep_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Karakeep sur Google Cloud Run](Karakeep_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Karakeep sur GKE Autopilot](Karakeep_GKE.md) — cette configuration déployée sur GKE.
