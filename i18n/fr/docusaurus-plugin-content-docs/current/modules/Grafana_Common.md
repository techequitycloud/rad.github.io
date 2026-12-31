---
title: "Grafana Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Grafana — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Grafana_Common.md @ 2ea88681 sha256:0661daf068eb -->

# Grafana Common — Configuration d'application partagée {#grafana-common--shared-application-configuration}

`Grafana_Common` est la **couche application partagée** pour Grafana. Elle n'est pas déployée
de manière autonome ; elle fournit plutôt la configuration spécifique à Grafana sur laquelle
s'appuient à la fois [Grafana_GKE](Grafana_GKE.md) et [Grafana_CloudRun](Grafana_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle ne possède pas ses propres entrées d'UI de déploiement — mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Grafana, consultez les guides de plateforme
([Grafana_GKE](Grafana_GKE.md), [Grafana_CloudRun](Grafana_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Grafana_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Éingle l'image de base officielle `grafana/grafana` et le contexte Cloud Build qui l'étend | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** comme moteur requis | §Database dans les guides de plateforme |
| Stockage objets | Déclare le secket **Cloud Storage** `grafana-data` | Sortie `storage_buckets` |
| Paramètres principaux | Définit `container_port = 3000`, `cloudsql_volume_mount_path = /cloudsql`, et le point d'entrée qui traduit les variables de socle `DB_*` en variables Grafana `GF_DATABASE_*` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les valeurs par défaut des sondes de démarrage, de vivacité et de disponibilité (readiness) ciblant `/api/health` | §Observability dans les guides de plateforme |
| Mot de passe administrateur | Le génère et le conserve dans Secret Manager ; `secret_ids` le transmet au site sous la forme `GF_SECURITY_ADMIN_PASSWORD` | §Application Behaviour dans les guides de plateforme |

---

## 2. Identifiant administrateur dans Secret Manager {#2-admin-credential-in-secret-manager}

Le module génère le premier mot de passe de l'utilisateur `admin` et le conserve dans Secret Manager. Grafana l'utilise uniquement lors
de la première création de l'utilisateur ; les modifications ultérieures sont effectuées dans Grafana. Pour le lire :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
gcloud secrets versions access latest --secret=<name from the list> --project "$PROJECT"
```

---

## 3. Moteur de base de données et amorçage {#3-database-engine-and-bootstrap}

Grafana requiert **PostgreSQL 15** ; le moteur est figé et aucune alternative n'est
prise en charge. Contrairement aux applications telles que Mautic, Grafana ne requiert PAS de job d'initialisation
de base de données séparé. Grafana se connecte à l'instance PostgreSQL provisionnée
au premier démarrage et crée et migre automatiquement son schéma.

Le script de point d'entrée personnalisé (`entrypoint.sh`) traduit les variables d'environnement génériques
du socle `DB_*` au format `GF_DATABASE_*` de Grafana
au moment du démarrage du conteneur. Il gère également le chemin du socket du proxy Cloud SQL de manière transparente :
lorsque le socket du proxy est détecté, le point d'entrée résout l'hôte de la base de données vers l'IP privée
pour le TCP afin que le pilote PostgreSQL de Grafana (qui ne peut pas analyser les chemins de sockets Unix) puisse se connecter correctement.

Inspectez directement la base de données après le déploiement :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur figurent dans les sorties du déploiement de la plateforme.

---

## 4. Paramètres principaux de l'application {#4-core-application-settings}

`Grafana_Common` établit l'environnement Grafana de base afin que l'application
démarre correctement lors du premier lancement :

- **Port du conteneur** — `3000` est le port HTTP natif de Grafana ; aucun redirect ou ajustement de proxy
  n'est nécessaire.
- **Type de base de données** — le parent `grafana.tf` injecte `GF_DATABASE_TYPE=postgres`
  dans l'environnement fusionné. C'est obligatoire — sans cela, Grafana bascule sur
  SQLite même lorsque toutes les autres variables `GF_DATABASE_*` sont présentes.
- **Socket du proxy d'authentification** — `enable_cloudsql_volume = true` par défaut ; le conteneur d'accompagnement (sidecar) du proxy
  monte son socket Unix sur `/cloudsql`. Le point d'entrée détecte le chemin
  du socket et se replie sur l'IP privée Cloud SQL pour le TCP afin que le pilote de Grafana puisse
  analyser l'hôte correctement.
- **Mode SSL** — défini sur `disable` lors de la connexion via le proxy d'authentification (qui
  gère le chiffrement au niveau de la couche proxy) et sur `require` lors de la connexion directe via l'IP
  privée.
- **Image personnalisée** — Cloud Build compile une image personnalisée à partir du Dockerfile dans
  `scripts/`, qui étend `grafana/grafana:<version>` avec bash, curl, jq et
  le point d'entrée traduit.

---

## 5. Comportement des sondes de santé {#5-health-probe-behaviour}

Les trois sondes ciblent `/api/health` — l'endpoint de santé dédié de Grafana, qui
renvoie HTTP 200 lorsque l'application et sa connexion à la base de données sont saines :

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Démarrage (Startup) | HTTP | `/api/health` | 30s | 10s | 12 (tolérance totale : ~150s) |
| Vivacité (Liveness) | HTTP | `/api/health` | 60s | 30s | 3 |
| Disponibilité (Readiness) | HTTP | `/api/health` | 15s | 10s | 3 |

La tolérance généreuse au démarrage s'adapte à la migration de schéma au premier démarrage de Grafana,
qui s'exécute de manière synchrone avant que le serveur ne commence à accepter les requêtes.

Contrairement à certaines applications basées sur PHP, Grafana n'émet pas de redirections HTTP→HTTPS
sur les chemins de contrôle de santé, de sorte que les sondes HTTP fonctionnent à la fois sur les variantes GKE et Cloud Run sans modification.

---

## 6. Stockage objets {#6-object-storage}

Un secket **Cloud Storage** `grafana-data` dédié est déclaré ici et
provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Ce secket peut être utilisé pour le stockage de plugins, les exportations de tableaux de bord et les sauvegardes.
Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

Des seckets supplémentaires et des montages de volume GCS Fuse (pour un accès direct au système de fichiers du conteneur aux objets GCS) peuvent être déclarés dans le module de plateforme via `storage_buckets`
et `gcs_volumes`.

---

Pour la configuration spécifique à Grafana et orientée utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme :
**[Grafana_GKE](Grafana_GKE.md)** et **[Grafana_CloudRun](Grafana_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Grafana sur Google Cloud Run](Grafana_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Grafana sur GKE Autopilot](Grafana_GKE.md) — cette configuration déployée sur GKE.
