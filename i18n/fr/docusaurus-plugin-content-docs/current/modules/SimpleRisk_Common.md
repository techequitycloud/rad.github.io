---
title: "SimpleRisk Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module SimpleRisk — paramètres de la couche application consommés par le déploiement Google Cloud Run."
---

<!-- translated-from: docs/modules/SimpleRisk_Common.md @ 2ea88681 sha256:02c402abce93 -->

# SimpleRisk Common — Configuration partagée de l'application {#simplerisk-common--shared-application-configuration}

`SimpleRisk_Common` est la **couche application partagée** pour SimpleRisk. Elle n'est pas
déployée seule ; elle fournit plutôt la configuration spécifique à SimpleRisk
sur laquelle s'appuie [SimpleRisk_CloudRun](SimpleRisk_CloudRun.md). (Il n'y a
actuellement aucune variante GKE de SimpleRisk.) Les utilisateurs finaux ne
configurent jamais directement cette couche — elle n'a pas ses propres entrées
d'UI de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs
par défaut que vous voyez dans le guide de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement SimpleRisk, consultez
le guide de la plateforme ([SimpleRisk_CloudRun](SimpleRisk_CloudRun.md)) et les
guides du socle ([App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par SimpleRisk_Common | Où cela apparaît |
|---|---|---|
| Secrets applicatifs | Le mot de passe du premier administrateur. Le mot de passe de la base de données est généré par le socle | Sortie `admin_password_secret_id` ; `secret_ids` / `secret_values` sont vides |
| Image de conteneur | Encapsule l'image officielle `simplerisk/simplerisk` avec un entrypoint de remplacement et un vhost Apache réécrit ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour MySQL 8.0** (`database_type = "MYSQL_8_0"`) et désactive le socket Auth Proxy (`enable_cloudsql_volume = false`) | §Database dans le guide de la plateforme |
| Bootstrap de base de données | Définit des jobs ordonnés : `db-init` (base de données, utilisateur, privilèges), `schema-load` (charge le schéma de SimpleRisk) et `create-admin` (premier administrateur) | Sortie `initialization_jobs` |
| Stockage objet | Déclare un compartiment `storage` et, par défaut, le monte via GCS-FUSE sur `/var/www/simplerisk/files` | Sortie `storage_buckets` |
| Paramètres principaux | Définit `DB_PORT = "3306"` et `memory_limit` (depuis `php_memory_limit`) ; le port du conteneur est le 80 | Comportement de l'application dans le guide de la plateforme |
| Tests de santé | Transmet les sondes HTTP de démarrage/vivacité sur `/` | §Observability dans le guide de la plateforme |

---

## 2. Pourquoi l'image de l'éditeur est encapsulée {#2-why-the-vendor-image-is-wrapped}

`simplerisk/simplerisk` est une appliance tout-en-un, pas une application twelve-factor. Son
propre entrypoint :

- code en dur `127.0.0.1` / `simplerisk` / `simplerisk` comme hôte de base de
  données, utilisateur et base de données — des littéraux dans le script, et non
  des lectures de variables d'environnement, de sorte qu'aucune base de données
  externe ne peut être injectée ;
- génère un mot de passe de base de données aléatoire dans `/passwords/` au
  premier démarrage ;
- démarre un serveur MySQL **à l'intérieur du conteneur** et y charge
  `/simplerisk.sql` ;
- conserve tout cela dans des `VOLUME` Docker (`/passwords`,
  `/configurations`, `/var/lib/mysql`).

Sur Cloud Run, chacun de ces chemins est éphémère. L'image standard démarrerait,
créerait une base de données vide, servirait normalement — et perdrait tout le
registre des risques au démarrage à froid suivant, sans erreur. L'image de
remplacement **remplace** donc l'entrypoint de l'éditeur (elle n'y délègue pas)
et pointe SimpleRisk vers l'instance Cloud SQL du socle.

L'image est buildée `FROM simplerisk/simplerisk:${SIMPLERISK_VERSION}`. L'argument de build
est spécifique à l'application car les tags SimpleRisk sont des **identifiants
de build datés** (par exemple `20260909-001`), et non de semver — le
générique `APP_VERSION` que le socle injecte se résoudrait en un tag qui
n'existe pas. La valeur par défaut propre à cette couche pour `application_version`
est `latest`, mais le module de plateforme transmet sa propre valeur
épinglée (`20260909-001`), qui est celle qui prend effet.

---

## 3. L'entrypoint {#3-the-entrypoint}

`scripts/entrypoint.sh` s'exécute à chaque démarrage de conteneur et :

1. **Vérifie ses entrées.** Il s'arrête si `DB_IP`, `DB_NAME`,
   `DB_USER` ou `DB_PASSWORD` n'est pas défini, ou si `includes/config.sample.php` est
   absent de l'image (le signe que la disposition de l'image a changé).
2. **Génère `config.php`** sur `/var/www/simplerisk/includes/config.php` à
   partir du fichier `config.sample.php` de l'éditeur, en remplaçant ses
   placeholders `__DB_HOSTNAME__`, `__DB_PORT__`, `__DB_USERNAME__`, `__DB_PASSWORD__` et `__DB_DATABASE__` par `DB_IP`,
   `DB_PORT` (par défaut `3306`), `DB_USER`, `DB_PASSWORD` et
   `DB_NAME`. La substitution utilise PHP `str_replace` plutôt que
   `sed`, car un mot de passe généré contenant `/`,
   `&` ou `\` casserait un remplacement `sed`.
   Le fichier est généré à **chaque** démarrage — l'éditeur protégeait cela avec
   un fichier marqueur sur un chemin éphémère, qui ne peut jamais être vu lors
   d'un démarrage à froid ultérieur.
3. **Stocke les sessions dans la base de données** en définissant `__USE_DATABASE_FOR_SESSIONS__` à
   `true`. Les sessions basées sur des fichiers déconnecteraient les
   utilisateurs chaque fois qu'une requête aboutit sur une instance différente.
4. **Démarre Apache** (`/etc/apache2/foreground.sh`, la commande qu'utilisait le
    supervisord de l'éditeur pour httpd).

`DB_IP` — l'IP privée brute de Cloud SQL — est utilisé plutôt que
`DB_HOST`, car `config.php` prend un hôte simple et la forme
de répertoire de sockets de `DB_HOST` contient des deux-points. C'est
pourquoi le module de plateforme définit `db_host_env_var_name = "DB_IP"` et laisse
`enable_cloudsql_volume = false`.

---

## 4. Image de conteneur et Apache {#4-container-image-and-apache}

Le Dockerfile apporte trois modifications à l'image de l'éditeur :

- **Le port 80 dessert l'application.** Le hôte virtuel sur le port 80 de l'éditeur
  n'a pas de `DocumentRoot` et redirige uniquement vers HTTPS ; l'application
  n'est servie que sur le port 443. Derrière une plateforme de terminaison TLS,
  cela provoque d'abord une boucle de redirection infinie, puis affiche la page
  par défaut d'Apache. Le wrapper réécrit le vhost du port 80 pour servir en
  `/var/www/simplerisk`, en reportant le bloc `Directory` et les en-têtes de
  sécurité de l'éditeur. **HSTS n'est délibérément pas reporté** — le conteneur
  ne voit jamais la connexion TLS. Le vhost 443 (avec son certificat placeholder
  auto-signé) est supprimé.
- **Apache uniquement.** Le `CMD` de l'éditeur exécutait supervisord
  avec `mysqld_safe`, `httpd`, `rsyslog` et `cron`.
  Le wrapper exécute Apache seul : la base de données est Cloud SQL, les logs vont
  vers la sortie standard (stdout), et `cron` n'est pas démarré — les
  tâches planifiées de SimpleRisk (rapports, notifications) sont lancées par le job
  planifié `simplerisk-cron` que crée `SimpleRisk_CloudRun` (variable `scheduler_schedule`).
- **L'entrypoint de remplacement** décrit ci-dessus.

---

## 5. Moteur de base de données et bootstrap {#5-database-engine-and-bootstrap}

SimpleRisk utilise toujours **MySQL 8.0** sur Cloud SQL managé. Lorsque
`initialization_jobs` est laissé vide, ces jobs s'exécutent dans l'ordre :

| Job | Image | Ce qu'il fait |
|---|---|---|
| `db-init` | `mysql:8.0-debian` (délai d'attente 600 s, 3 essais) | Attend MySQL sur le port 3306, crée (ou redéfinit le mot de passe avec `ALTER USER`) l'utilisateur de l'application, crée la base de données, lui octroie tous les privilèges et vérifie que l'utilisateur de l'app peut se connecter. Utilise `--get-server-public-key` lorsque le client le prend en charge, pour `caching_sha2_password` sur TCP simple. |
| `schema-load` | L'**image de l'app** (délai d'attente 900 s, 2 essais ; dépend de `db-init`) | Compte les tables dans la base de données. S'il n'y en a aucune, charge `/simplerisk.sql` et compte à nouveau, échouant si le chargement ne laisse aucune table. Si des tables existent déjà, ne fait rien. |
| `create-admin` | L'**image de l'app** (délai d'attente 1 200 s, 2 essais ; dépend de `schema-load`) | S'il n'y a pas d'utilisateurs, crée `admin` avec le mot de passe généré et `admin_email`. Un site avec des utilisateurs est laissé tel quel. |

`schema-load` doit s'exécuter sur l'image de l'app car `simplerisk.sql`
est fourni à l'intérieur de `simplerisk/simplerisk` et n'est publié nulle part ailleurs.
Il s'exécute en tant que job plutôt que dans l'entrypoint car plusieurs instances
Cloud Run peuvent démarrer à froid en même temps, et deux d'entre elles chargeant
le même schéma simultanément laisseraient un schéma à moitié chargé sans erreur.
Les deux scripts utilisent un `set -e` nu (sans `pipefail`),
car l'exécuteur de jobs les appelle avec `sh`.

Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes ciblent `/` via HTTP — le même chemin qu'utilise
la propre `HEALTHCHECK` de l'image de l'éditeur. Le démarrage est rapide
car l'entrypoint génère uniquement `config.php` avant de démarrer Apache.
Les valeurs par défaut du module de plateforme sont un délai initial de 30 s,
une période de 15 s et 20 échecs pour le démarrage, et un délai de 60 s, une
période de 30 s et 3 échecs pour la vivacité. La page sur `/`
s'affiche sans la base de données, de sorte qu'une sonde réussie ne prouve pas la
connectivité à la base de données.

---

## 7. Stockage objet {#7-object-storage}

Cette couche déclare un compartiment, `storage` (classe standard,
prévention de l'accès public activée, `force_destroy = true`, pas de versioning).
Avec `enable_gcs_storage_volume = true` (la valeur par défaut), il est monté avec GCS FUSE sur
`/var/www/simplerisk/files`, où SimpleRisk conserve les fichiers téléchargés. Tout le
reste stocké par SimpleRisk se trouve dans MySQL.

Le chiffrement des données au repos, une extension SimpleRisk Extra, est
délibérément hors périmètre : il introduit un fichier de clés sous
`/var/www/simplerisk`, qui serait éphémère sur Cloud Run.

---

## 8. Limites connues {#8-known-limits}

- **Premier administrateur.** SimpleRisk n'a pas de mot de passe par défaut ;
  tant qu'il n'a pas d'utilisateurs, il permet au premier visiteur de créer
  l'administrateur. Cette couche génère un mot de passe (`admin_password_secret_id`), et
  le job `create-admin` crée l'utilisateur `admin` avant
  que le site ne soit créé ou mis à jour. `admin_email` est son adresse ;
  `admin_username` n'est pas utilisé.

---

Pour la configuration spécifique à SimpleRisk et orientée utilisateur (variables
par groupe, sorties et méthode d'exploration de chaque service depuis la
Console et la CLI), consultez le guide de la plateforme : **[SimpleRisk_CloudRun](SimpleRisk_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [SimpleRisk sur Google Cloud Run](SimpleRisk_CloudRun.md) — cette configuration déployée sur Cloud Run.
