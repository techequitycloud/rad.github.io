---
title: "Infisical Common — Shared Application Configuration"
description: "Référence de configuration partagée pour le module Infisical — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Infisical_Common.md @ 2ea88681 sha256:700ed51c3fe8 -->

# Infisical Common — Shared Application Configuration {#infisical-common--shared-application-configuration}

`Infisical_Common` est la **couche application partagée** pour Infisical. Elle n'est pas déployée de manière isolée ; elle fournit plutôt la configuration spécifique à Infisical sur laquelle s'appuient à la fois [Infisical_GKE](Infisical_GKE.md) et [Infisical_CloudRun](Infisical_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Infisical, consultez les guides de plateforme ([Infisical_GKE](Infisical_GKE.md), [Infisical_CloudRun](Infisical_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Infisical_Common | Où cela apparaît |
|---|---|---|
| Secrets cryptographiques | Génère `ENCRYPTION_KEY` (16 octets aléatoires, hex), `AUTH_SECRET` (32 octets aléatoires, base64) et `ADMIN_PASSWORD` (aléatoire de 24 caractères) et les stocke dans **Secret Manager**. Un secret conditionnel `REDIS_URL` est ajouté lorsque l'authentification Redis est configurée. | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enveloppe l'image officielle `infisical/infisical` avec un script de point d'entrée personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge | Sortie `database_type` / §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job `db-init` (crée le rôle + la base de données) et le job `admin-bootstrap` (bootstrap super-admin CLI sans interface) | Sortie `initialization_jobs` |
| Stockage objet | Aucun — Infisical n'a pas besoin de bucket ; la sortie `storage_buckets` est toujours `[]` | s/o |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/api/status` ; la variante CloudRun remplace ensuite la sonde de démarrage par TCP et désactive la sonde de vivacité au niveau du module | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Trois secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair :

- **`ENCRYPTION_KEY`** — 16 octets aléatoires, encodés en hexadécimal (32 caractères hex). Utilisé par Infisical pour chiffrer chaque secret qu'il stocke. **Ne jamais faire pivoter ceci après le premier démarrage** — une rotation rendrait tous les secrets stockés précédemment définitivement illisibles.
- **`AUTH_SECRET`** — 32 octets aléatoires, encodés en base64. Utilisé pour signer les jetons de session/d'authentification JWT d'Infisical. La rotation invalide toutes les sessions actives — n'effectuez une rotation que pendant une fenêtre de maintenance.
- **`ADMIN_PASSWORD`** — un mot de passe aléatoire de 24 caractères pour le premier compte super-admin initialisé. Le script de démarrage du conteneur et le job `admin-bootstrap` le lisent ; le script de démarrage le supprime de l'environnement avant qu'Infisical lui-même ne démarre.

Un quatrième secret, **`REDIS_URL`**, est créé de manière conditionnelle : uniquement lorsque `enable_redis = true` **et** `redis_auth != ""`. Lorsque `redis_auth` est vide (valeur par défaut), le Socle (Foundation) lui-même injecte une paire `REDIS_HOST`/`REDIS_PORT` en texte clair correcte (résolue à partir de la découverte NFS lors de l'apply) et aucun secret `REDIS_URL` n'est créé ici — en construire un inconditionnellement intégrerait le mauvais hôte (`127.0.0.1`) pour le cas sans authentification. La condition `var.redis_auth != ""` qui protège l'inclusion de ce secret dans `secret_ids` est enveloppée dans `nonsensitive()` parce que `redis_auth` est une variable Terraform sensible ; sans cela, la condition entache toute la carte `secret_ids` et brise le aval (downstream) `for_each` qui la consomme.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~infisical"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez [App_Common](App_Common.md) pour le modèle partagé de secrets et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Infisical nécessite **PostgreSQL 15** ; le moteur est fixe et MySQL ou d'autres moteurs ne sont pas pris en charge. Deux jobs d'initialisation s'exécutent en séquence :

1. **`db-init`** — un job ponctuel utilisant `postgres:15-alpine`. Il détecte le socket Cloud SQL Auth Proxy (Cloud Run) ou le sidecar loopback (GKE), attend que PostgreSQL accepte les connexions, puis crée (ou met à jour) de manière idempotente le rôle d'application et crée (ou réattribue la propriété de) la base de données de l'application, en accordant tous les privilèges. `execute_on_apply = true` — cela s'exécute à chaque apply et peut être relancé en toute sécurité.
2. **`admin-bootstrap`** — un job ponctuel utilisant `infisical/cli:latest`, dépendant de `db-init`. Il exécute `infisical bootstrap --ignore-if-bootstrapped` sur l'API HTTP du serveur en cours d'exécution (sur GKE à son adresse à l'intérieur du cluster, sur Cloud Run à `site_url` ou à l'adresse propre du service) pour créer le premier compte super-admin, l'organisation et l'identité machine de l'administrateur d'instance — évitant la fenêtre d'inscription de l'interface web « ouvert jusqu'à ce que le premier visiteur la réclame ». `execute_on_apply = false` : sur **Cloud Run**, les jobs d'init s'exécutent strictement *avant* que le Service ne soit créé, ce qui fait que ce job ne peut pas atteindre un serveur en direct au moment de l'apply ; là-bas, c'est le propre script de démarrage du serveur qui crée l'administrateur, et le job sert uniquement à répéter l'étape manuellement. Sur **GKE**, le job démarre à côté du serveur et essaie pendant 10 minutes ; le déploiement attend le résultat et se termine par une erreur si le site n'a pas d'administrateur. Sur les deux, seule la réponse du serveur lui-même compte (`/api/v1/admin/config`), pas celle de la CLI.

Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée (`Infisical_Common/scripts/Dockerfile`) enveloppe `infisical/infisical:${INFISICAL_VERSION}` avec un point d'entrée shell léger (`entrypoint.sh`) qui s'exécute avant que le serveur Infisical ne démarre :

- **Assemble `DB_CONNECTION_URI` au démarrage du conteneur, et non au moment du plan.** Infisical accepte une seule variable d'environnement de chaîne de connexion, et non des variables hôte/utilisateur/mot de passe distinctes — mais le `DB_PASSWORD` d'exécution (une valeur Secret Manager) n'est pas connu lorsque Terraform restitue l'image, et ne peut pas y être encodé en URL. Le point d'entrée encode l'URL et construit l'URI à partir des valeurs distinctes `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` que le Socle injecte.
- **Bifurque `sslmode` selon la forme de `DB_HOST` :** un chemin de socket Unix (`/*`, Cloud Run Auth Proxy, terminé par TLS par le proxy) → `disable` ; `127.0.0.1` / `localhost` (loopback du sidecar GKE Auth Proxy, également déjà terminé par TLS) → `disable` ; n'importe quoi d'autre (une IP privée brute, TCP direct) → `require`, car Cloud SQL rejette les connexions TCP en IP privée non chiffrées.
- **L'argument de build `INFISICAL_VERSION` associe `"latest"` à une version épinglée.** Plutôt que de passer `application_version = "latest"` directement à l'étiquette de l'image de base, l'ARG `INFISICAL_VERSION` du Dockerfile résout `"latest"` vers une version connue pour être bonne et épinglée (`v0.162.10` au moment de la rédaction de ce module) — ce qui correspond à la convention de ce catalogue contre la construction sur une étiquette d'image de base en mouvement `latest`, et aux propres recommandations d'Infisical contre l'exécution de `latest` nu en production.
- **S'exécute en tant qu'utilisateur d'image non root (UID 1000).** Le Dockerfile ne bascule que brièvement vers `USER root` pour `chmod +x` le script de point d'entrée, puis revient à l'utilisateur par défaut de l'image de base avant `ENTRYPOINT`.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Infisical_Common` établit l'environnement Infisical de base afin que l'application démarre correctement au premier démarrage :

- **`HOST = "0.0.0.0"`** — Infisical écoute sur toutes les interfaces ; sa propre valeur par défaut est localhost uniquement, ce qui le rendrait inaccessible à l'intérieur du conteneur.
- **`PORT` n'est délibérément pas défini.** Cloud Run rejette `PORT` en tant que nom de variable d'environnement réservé sur les Jobs, et les Services Cloud Run l'injectent automatiquement à partir de `container_port` de toute façon. Le port d'écoute par défaut d'Infisical (8080) correspond à la valeur par défaut de `container_port`, de sorte que GKE (qui ne dispose pas d'une telle injection automatique) se lie toujours correctement dès le départ.
- **`SITE_URL`** — défini à partir de `var.site_url` lorsqu'il n'est pas vide, sinon utilise par défaut `http://localhost:${container_port}`. Utilisé pour les liens d'invitation/e-mail, CORS, et comme cible du job `admin-bootstrap`. La variante Cloud Run calcule une URL `run.app` prédite et la transmet automatiquement comme `site_url` ; la variante GKE transmet `var.site_url` directement sans calcul — consultez les pièges du guide de plateforme GKE pour l'implication opérationnelle.
- **`DATABASE_URL`/`DB_CONNECTION_URI` n'est intentionnellement PAS construit ici** — voir la section §4 ci-dessus ; il est assemblé au démarrage du conteneur par `entrypoint.sh` à la place.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

L'objet de sonde par défaut (défini dans `Infisical_Common/variables.tf`) cible `/api/status`, qui renvoie HTTP 200 avec un corps JSON une fois qu'Infisical, sa connexion à la base de données et (si activé) Redis sont tous opérationnels.

- **Cloud Run remplace cela au niveau du module.** `/api/status` ne renvoie 2xx qu'après une préparation *totale* (readiness) — une sonde de démarrage HTTP vers celle-ci ne passerait jamais pendant la fenêtre précédant la connexion de Redis/DB, c'est pourquoi `Infisical_CloudRun` définit par défaut sa `startup_probe` sur **TCP** (réussit dès que le port est lié) et **désactive entièrement la sonde de vivacité** pour éviter de boucler les redémarrages d'un conteneur qui n'a pas encore fini de se connecter.
- **GKE conserve la valeur par défaut HTTP `/api/status`** pour les sondes de démarrage et de vivacité — les sondes natives de Kubernetes n'ont pas le même mode de défaillance « le service n'est jamais créé » que la barrière de démarrage de Cloud Run, de sorte qu'une sonde HTTP un peu plus lente à valider y est acceptable.

---

## 7. Stockage objet {#7-object-storage}

La propre sortie `storage_buckets` de `Infisical_Common` est toujours une liste vide — Infisical stocke tout l'état persistant dans PostgreSQL et n'a pas besoin de stockage objet propre. Le bucket GCS générique `data` vu dans les sorties des guides de plateforme provient de la propre valeur par défaut de la variable `storage_buckets` du Socle (partagée par chaque module d'application de ce catalogue), et non de ce que `Infisical_Common` déclare ou de ce que l'application utilise réellement.

---

Pour la configuration spécifique à Infisical et destinée à l'utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Infisical_GKE](Infisical_GKE.md)** et **[Infisical_CloudRun](Infisical_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Infisical on Google Cloud Run](Infisical_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Infisical on GKE Autopilot](Infisical_GKE.md) — cette configuration déployée sur GKE.
