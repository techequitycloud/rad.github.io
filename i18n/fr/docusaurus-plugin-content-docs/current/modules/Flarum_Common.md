---
title: "Flarum Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Flarum — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Flarum_Common.md @ 2ea88681 sha256:7c5480522925 -->

# Flarum Common — Configuration partagée de l'application {#flarum-common--shared-application-configuration}

`Flarum_Common` est la **couche application partagée** pour Flarum. Elle n'est pas déployée de
manière autonome ; elle fournit à la place la configuration spécifique à Flarum sur
laquelle reposent à la fois [Flarum_GKE](Flarum_GKE.md) et
[Flarum_CloudRun](Flarum_CloudRun.md), afin que les deux variantes de plateforme se
comportent de manière identique là où c'est important. Les utilisateurs finaux ne
configurent jamais directement cette couche — elle n'a pas ses propres entrées
d'interface utilisateur de déploiement —, mais comprendre ce qu'elle fournit explique
les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Flarum, consultez les
guides de plateforme ([Flarum_GKE](Flarum_GKE.md),
[Flarum_CloudRun](Flarum_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md),
[App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Flarum_Common | Où cela apparaît |
|---|---|---|
| Identifiant administrateur | Génère le mot de passe administrateur de première exécution de `FLARUM_ADMIN_PASS` (24 caractères) et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète `FLARUM_ADMIN_PASS` ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Fine surcouche de l'image officielle `mondedie/flarum` (nginx + php-fpm), épinglée via l'ARG de build spécifique à l'application `FLARUM_VERSION` et construite via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) comme moteur | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `flarum-assets` | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Flarum de base consommé par l'installeur mondedie : connexion BDD, préfixe de table, identité admin, URL du forum | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage TCP par défaut et la sonde de vivacité HTTP ciblant `/` | § Observabilité dans les guides de plateforme |

---

## 2. Identifiant admin dans Secret Manager {#2-admin-credential-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager :

- **`FLARUM_ADMIN_PASS`** — un mot de passe aléatoire de 24 caractères (sans caractères
  spéciaux, il satisfait donc la règle de l'installeur exigeant ≥8 caractères sans
  problème d'échappement). L'installeur `mondedie/flarum` initialise le compte administrateur
  initial à partir de `FLARUM_ADMIN_USER` / `FLARUM_ADMIN_PASS` / `FLARUM_ADMIN_MAIL` **au premier démarrage uniquement**.
  Le secret est nommé `secret-<resource_prefix>-flarum-admin-pass` et exposé via `secret_ids` afin que le socle l'injecte comme variable
  d'environnement secrète `FLARUM_ADMIN_PASS` sur le conteneur du service.

Le mot de passe est généré une seule fois et n'est jamais pivoté par le module —
l'installeur ne s'exécute qu'une seule fois, donc modifier ce secret après
l'installation du forum ne **modifie pas** la connexion administrateur (modifiez-la
plutôt depuis l'interface d'administration de Flarum).

Récupérez le mot de passe administrateur après le déploiement :

```bash
# List the admin-password secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~flarum AND name~admin-pass"

# Read the current value:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données et le mot de passe root de Cloud SQL sont
générés et gérés séparément par le socle ; le nom du secret du mot de passe de la BDD
est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`). Consultez
[App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Flarum requiert **MySQL** ; `Flarum_Common` fixe le moteur à **Cloud SQL for MySQL 8.0**
(`MYSQL_8_0`). Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant
`mysql:8.0-debian` et effectue de manière idempotente les actions suivantes :

1. Localise la socket Unix Cloud SQL Auth Proxy sous `/cloudsql` (en attendant jusqu'à 30 s),
   ou se replie sur l'IP privée de l'instance via TCP (`DB_IP`) lorsqu'aucune socket n'apparaît,
2. Attend que le port MySQL `3306` soit joignable lors d'une connexion en TCP,
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré
   (`CREATE USER IF NOT EXISTS … ; ALTER USER …`),
4. Crée la base de données de l'application (`CREATE DATABASE IF NOT EXISTS`),
5. Accorde tous les privilèges sur la base de données à l'utilisateur de l'application,
6. Vérifie que l'utilisateur de l'app peut se connecter — cela préchauffe également le
   cache d'authentification côté serveur MySQL 8 `caching_sha2_password` afin que les connexions PHP/PDO
   ultérieures empruntent le chemin rapide (Cloud SQL MySQL 8 requiert `--get-server-public-key` pour
   l'échange de clés RSA sur TCP en clair, ce que le script détecte à l'exécution),
7. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement (requête POST
   `quitquitquit`, puis SIGKILL) afin que le Job se termine proprement sous `restartPolicy: OnFailure`.

Il n'y a **pas de job de migration séparé** — l'image `mondedie/flarum` exécute
automatiquement l'installeur Flarum au premier démarrage du conteneur, créant le schéma
(avec le préfixe de table `flarum_`) une fois que `db-init` a provisionné la base de données
et l'utilisateur. Le job peut être relancé en toute sécurité. Inspectez directement la
base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur {#4-container-image}

L'image personnalisée est une **fine surcouche** construite `FROM mondedie/flarum:${FLARUM_VERSION}` :

- **La base de données est interrogée avant l'exécution de l'installeur.** L'image décide si
  elle doit s'installer à partir d'un fichier marqueur sur le disque des assets, et son
  installeur supprime les tables existantes. Nos `entrypoint.sh` et `before-start.php` vérifient d'abord dans la
  base de données :
  - les utilisateurs et les paramètres sont présents : pas d'installation. Un marqueur manquant
    et les propres fichiers d'assets de Flarum sont remis en place. **Les fichiers importés qui
    se trouvaient sur un disque perdu ne sont pas restaurés.**
  - personne n'a encore rien fait : installation. Les tables laissées par une première
    installation interrompue sont supprimées au préalable.
  - tout autre cas, ou pas de réponse claire dans les 5 minutes : arrêt avec une erreur dans
    les logs et aucun changement.

  Un seul conteneur s'installe à la fois ; les autres patientent. Ensuite, le script de démarrage
  propre à l'image s'exécute normalement.
- **ARG de version spécifique à l'application.** `mondedie/flarum` publie une balise
  glissante `latest`/`stable` ainsi que quelques anciennes balises de version. Comme le socle
  injecte `APP_VERSION = application_version` et *l'emporte* sur la fusion `build_args`, la balise de base est épinglée à
  la place via l'ARG spécifique à l'application `FLARUM_VERSION` (que le socle n'injecte **pas**).
  `application_version = "latest"` correspond à la version publiée testée `1.3.0` ; toute autre valeur est utilisée telle quelle.
- **Construit via Cloud Build, base mise en miroir dans Artifact Registry.** `image_source = "custom"`
  et `enable_image_mirroring = true`, de sorte que la base Docker Hub est mise en miroir dans Artifact Registry
  pour que Cloud Build puisse la récupérer.

Flarum sert **nginx + php-fpm sur le port 8888** (`container_port = 8888`).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Flarum_Common` établit l'environnement de base consommé par l'installeur mondedie afin que le
forum s'initialise correctement au premier démarrage :

- **Connexion à la base de données** — `DB_PORT = "3306"`, `DB_PREF = "flarum_"` (le préfixe de
  table Flarum). Pour transmettre à l'image les identifiants délimités par locataire
  tels quels, les modules d'application définissent `db_user_env_var_name = "DB_USER"`, `db_password_env_var_name = "DB_PASS"` et
  `db_name_env_var_name = "DB_NAME"` dans `main.tf`, de sorte que le socle renseigne exactement les noms de
  variables d'environnement que l'image lit. `DB_HOST` est injecté par le socle — l'IP
  privée Cloud SQL sur Cloud Run, ou `127.0.0.1` pour le sidecar GKE Auth Proxy.
- **Identité administrateur** — `FLARUM_ADMIN_USER` (par défaut `admin`), `FLARUM_ADMIN_MAIL`
  (par défaut `admin@example.com`) et `FLARUM_ADMIN_PASS` (provenant de Secret Manager).
- **URL du forum** — `FORUM_URL` est défini sur l'URL du service public. Sur Cloud Run,
  la variante transmet l'URL prédéterminée prévisible `run.app` ; sur GKE, il est laissé
  non défini au moment du plan et doit être configuré sur l'URL du LoadBalancer externe
  ou du domaine personnalisé une fois l'IP connue.
- **Débogage** — `DEBUG = "false"`.
- **Redis (optionnel)** — désactivé par défaut. Lorsqu'il est activé, `REDIS_HOST`/`REDIS_PORT`
  sont injectés (l'IP de la VM du serveur NFS est utilisée lorsque `redis_host` est vide et
  que NFS est activé).

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Flarum sert la page d'accueil publique de son forum sur `/` (HTTP 200) une fois
installé — un point de terminaison non authentifié adapté aux sondes.

- **Sonde de démarrage** — **TCP** sur le port du conteneur avec un délai initial de 30 secondes et une fenêtre de 20 échecs × 15 secondes (~5 minutes), de sorte qu'une instance réveillée/de premier démarrage passe dès que nginx lie son port, indépendamment de la fin de l'installeur.
- **Sonde de vivacité (liveness)** — **HTTP** `GET /` avec un délai initial de 300 secondes (généreux, pour couvrir l'installation au premier démarrage) et une période de 60 secondes.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié (`flarum-assets`) est déclaré ici et provisionné par le
socle, qui accorde également l'accès au compte de service de la charge de travail.
Notez que le répertoire des avatars, des imports et des assets de Flarum est servi
depuis **NFS** (monté sur `/flarum/app/public/assets` sur les deux plateformes — voir les guides de
plateforme), de sorte que le bucket est disponible pour les sauvegardes et les
exportations plutôt que pour le montage des assets en direct. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à Flarum et orientée utilisateur (variables par groupe, sorties et comment explorer chaque service depuis la console et la CLI), consultez les guides de plateforme : **[Flarum_GKE](Flarum_GKE.md)** et **[Flarum_CloudRun](Flarum_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Flarum on Google Cloud Run](Flarum_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Flarum on GKE Autopilot](Flarum_GKE.md) — cette configuration déployée sur GKE.
