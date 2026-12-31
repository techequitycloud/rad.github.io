---
title: "Roundcube Common — Shared Application Configuration"
description: "Référence de configuration partagée pour le module Roundcube — paramètres de la couche application consommés par le déploiement Google Cloud Run."
---

<!-- translated-from: docs/modules/Roundcube_Common.md @ 2ea88681 sha256:522e1cdfca7a -->

# Roundcube Common — Shared Application Configuration {#roundcube-common--shared-application-configuration}

`Roundcube_Common` est la **couche d'application partagée** pour Roundcube. Elle n'est pas
déployée seule ; elle fournit à la place la configuration spécifique à Roundcube sur laquelle
s'appuie [Roundcube_CloudRun](Roundcube_CloudRun.md). Les utilisateurs finaux ne configurent
jamais cette couche directement — elle n'a pas ses propres entrées d'UI de déploiement — mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Roundcube est un **client** webmail IMAP basé sur un navigateur, et non un serveur de messagerie. Cette
couche ne déploie aucun service IMAP ou SMTP ; elle pointe Roundcube vers un service qui existe déjà.

Pour l'infrastructure qui provisionne et exécute réellement Roundcube, consultez le guide de la plateforme
([Roundcube_CloudRun](Roundcube_CloudRun.md)) et les guides du socle
([App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que cette couche fournit {#1-what-this-layer-provides}

| Zone | Fourni par Roundcube_Common | Où cela apparaît |
|---|---|---|
| Clé de session | Génère le paramètre `des_key` de Roundcube (chaîne aléatoire de 24 caractères) et le stocke dans **Secret Manager** | Injecté en tant que `ROUNDCUBEMAIL_DES_KEY` ; récupéré via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build personnalisé et léger de l'image officielle `roundcube/roundcubemail` `-apache` avec un point d'entrée (entrypoint) enveloppe ; construit via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) | §Database dans le guide de la plateforme |
| Bootstrap de la base de données | Un job `db-init` (crée la base de données, l'utilisateur et les privilèges) ; l'image crée elle-même le schéma | Sortie `initialization_jobs` |
| Paramètres du serveur de messagerie | Définit `ROUNDCUBEMAIL_DEFAULT_HOST`/`_DEFAULT_PORT`, `ROUNDCUBEMAIL_SMTP_SERVER`/`_SMTP_PORT` et `ROUNDCUBEMAIL_SKIN` | Comportement de l'application dans le guide de la plateforme |
| Contrôles de santé | Valeurs par défaut HTTP `GET /` pour le démarrage (startup) et la sonde de vivacité | §Observability dans le guide de la plateforme |

---

## 2. The `des_key` in Secret Manager {#2-the-des_key-in-secret-manager}

Exactement un secret d'application est généré automatiquement et stocké dans Secret
Manager — il n'est jamais défini en texte clair :

- **`ROUNDCUBEMAIL_DES_KEY`** — une chaîne aléatoire de 24 caractères (sans caractères spéciaux,
  correspondant à la longueur générée par l'image de l'éditeur), stockée en tant que
  `secret-<prefix>-roundcube-des-key`. Roundcube l'utilise pour chiffrer les données de session
  et le mot de passe IMAP qu'il conserve pour le compte de chaque utilisateur connecté.

**Pourquoi il doit s'agir d'un secret géré.** En l'absence de `config/config.inc.php`, le
point d'entrée de l'éditeur génère une clé par conteneur :

```sh
GENERATED_DES_KEY=`head /dev/urandom | base64 | head -c 24`
```

L'image ne déclare aucun volume, de sorte que ce fichier ne persiste jamais sur Cloud Run, et
chaque instance générerait une clé **différente**. L'échec est silencieux : rien n'est
enregistré dans les logs, les utilisateurs sont simplement déconnectés de manière aléatoire au fur et à mesure que les requêtes
arrivent sur d'autres instances, et de nouveau après chaque démarrage à froid (cold start). L'image lit
`ROUNDCUBEMAIL_DES_KEY` via `getenv()` à l'exécution (runtime), de sorte qu'une variable d'environnement
stable, adossée à Secret Manager, résout le problème. Le point d'entrée enveloppe affiche un avertissement si la
variable vient à manquer.

Le mot de passe de la base de données est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties de déploiement de la plateforme
(`database_password_secret`).

Récupérez le secret après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~des-key"
gcloud secrets versions access latest --secret=<des-key-secret-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour le modèle de secrets partagés.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Roundcube s'exécute sur **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`). La base de données contient
les propres données de Roundcube — préférences, contacts et données de session — mais jamais les e-mails.

Il y a **un seul** job d'initialisation, et non deux :

1. **`db-init`** (`mysql:8.0-debian`, `execute_on_apply = true`, `max_retries = 3`,
   `timeout_seconds = 600`) — localise la connexion Cloud SQL (un socket Unix
   sous `/cloudsql` lorsque le volume Auth Proxy est monté, sinon TCP via l'adresse
   IP privée de l'instance `DB_IP`), attend que MySQL soit joignable, crée/aligne
   l'utilisateur de l'application et la base de données, accorde les privilèges et vérifie que
   l'utilisateur de l'application peut se connecter (ce qui préchauffe également le
   cache côté serveur `caching_sha2_password`). Il s'exécute toujours car le paramètre par défaut
   `caching_sha2_password` de Cloud SQL MySQL 8 nécessite que le rôle et la base de données soient créés avec
   la gestion de `--get-server-public-key`. Il signale ensuite à un éventuel sidecar
   Cloud SQL Auth Proxy de s'arrêter.

Le **schéma** n'est pas un job : le point d'entrée de l'éditeur exécute `bin/installto.sh -y` à
chaque démarrage de conteneur, ce qui crée le schéma au premier démarrage et le met à jour
de manière idempotente après un changement de version.

Les jobs que vous ajoutez s'exécutent en parallèle du job par défaut `db-init` ; un job nommé `db-init`
le remplace. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un build léger `FROM roundcube/roundcubemail:<ROUNDCUBE_VERSION>`
— la variante `-apache`, car la variante `-fpm` n'a pas de serveur web propre.

`scripts/Dockerfile` :

```dockerfile
ARG ROUNDCUBE_VERSION=1.6.19-apache
FROM roundcube/roundcubemail:${ROUNDCUBE_VERSION}

COPY entrypoint.sh /cloud-entrypoint.sh
RUN chmod +x /cloud-entrypoint.sh

ENTRYPOINT ["/cloud-entrypoint.sh"]
CMD ["apache2-foreground"]
```

`scripts/entrypoint.sh` s'exécute en premier à chaque démarrage de conteneur :

- **Compose un DSN encodé en URL.** Le point d'entrée de l'éditeur construit
  `${TYPE}://${USER}:${PASSWORD}@${HOST}:${PORT}/${NAME}` **sans encodage
  d'URL**, et les mots de passe générés par Cloud SQL contiennent systématiquement
  le caractère `@ : / ? # % & +` — qui est à chaque fois un délimiteur d'URL. L'enveloppe encode le mot de passe
  avec la fonction PHP `rawurlencode` (l'image ne dispose pas de Python) et exporte
  `ROUNDCUBEMAIL_DSNW=mysql://DB_USER:<encoded>@DB_IP:DB_PORT/DB_NAME`. L'éditeur
  utilise `:=`, de sorte qu'un DSN déjà défini l'emporte. Cela ne peut pas être fait dans Terraform :
  le mot de passe est un secret d'exécution, et Cloud Run n'interpole pas les références `$(VAR)`.
- **Utilise `DB_IP`, et non `DB_HOST`.** `DB_IP` est un hôte simple (l'adresse
  IP privée Cloud SQL sur Cloud Run) ; la forme de répertoire de sockets de `DB_HOST`
  (`/cloudsql/project:region:instance`) contient des deux-points et casserait l'URL.
  C'est pourquoi la couche définit `enable_cloudsql_volume = false`.
- **Définit `ROUNDCUBEMAIL_DSNR` sur le même DSN** (il n'y a pas de réplica en lecture) et
  exporte également `ROUNDCUBEMAIL_DB_TYPE`/`_HOST`/`_PORT`/`_NAME`/`_USER`/`_PASSWORD`,
  afin que les deux chemins de code de l'éditeur restent cohérents.
- **Applique la limite de mémoire PHP.** PHP ne lit aucune variable d'environnement pour
  `memory_limit`, et l'image fournit `conf.d/roundcube-defaults.ini` avec
  `memory_limit=64M`. Le point d'entrée écrit `PHP_MEMORY_LIMIT` dans
  `/usr/local/etc/php/conf.d/zz-rad-overrides.ini` (`zz-` pour qu'il se charge après le
  propre fichier de l'image) et consigne `[startup] PHP memory_limit set to …` dans les logs.
- **Transmet sans modification** — `exec /docker-entrypoint.sh "$@"`.

Le tag de base provient d'un ARG de build **spécifique à l'application** `ROUNDCUBE_VERSION` (et non du
générique `APP_VERSION` injecté par le socle), car les tags Roundcube comportent un
suffixe de variante (`1.6.19-apache`) qu'une version nue ne résoudrait pas. Épingler un
tag exact est nécessaire : un rebuild sous une chaîne de tag inchangée ne produit aucun diff Terraform
et par conséquent aucune nouvelle révision, de sorte qu'un tag glissant (rolling tag) conserve silencieusement l'ancienne image.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

Cette couche définit l'environnement de base ; toute clé transmise par la variante appelante dans
`environment_variables` fusionne par-dessus et l'emporte :

| Variable | Source | Valeur par défaut |
|---|---|---|
| `ROUNDCUBEMAIL_DEFAULT_HOST` | `imap_host` | `""` |
| `ROUNDCUBEMAIL_DEFAULT_PORT` | `imap_port` | `993` |
| `ROUNDCUBEMAIL_SMTP_SERVER` | `smtp_host` | `""` |
| `ROUNDCUBEMAIL_SMTP_PORT` | `smtp_port` | `587` |
| `ROUNDCUBEMAIL_SKIN` | `skin` | `elastic` |
| `ROUNDCUBEMAIL_TEMP_DIR` | fixe | `/tmp/roundcube-temp` — espace de travail local au conteneur pour les pièces jointes en transit, jamais de messagerie au repos |
| `PHP_MEMORY_LIMIT` | `php_memory_limit` | `512M` |

- **Schéma d'hôte IMAP.** `ssl://host` pour le TLS implicite (port 993), `tls://host` pour
  STARTTLS (port 143). Un nom d'hôte nu est en clair et ne doit être utilisé que pour
  un serveur situé à l'intérieur du VPC.
- **Port SMTP.** Google Cloud bloque le port de sortie 25 pour tout l'egress, le serveur SMTP
  doit donc être un port de soumission (587 ou 465) sur un relais qui accepte les
  e-mails authentifiés.
- **`Roundcube_CloudRun` ne transmet pas `imap_host`, `imap_port`, `smtp_host`,
  `smtp_port` ou `skin`**, de sorte que sur cette variante, ils conservent les valeurs par défaut ci-dessus et
  le serveur de messagerie est configuré via `environment_variables` à la place.
- **Aucun compte.** Roundcube n'a pas de comptes locaux : les utilisateurs s'authentifient auprès du
  serveur IMAP. `admin_username` et `admin_email` sont enregistrés uniquement à des fins d'affichage ;
  rien n'est créé à partir d'eux.
- **`enable_gcs_storage_volume`** est déclaré mais n'est référencé par aucune partie de cette couche —
  il n'a aucun effet.

Les valeurs par défaut du conteneur définies ici : `container_port = 80`, `database_type = MYSQL_8_0`,
`enable_cloudsql_volume = false`, `cloudsql_volume_mount_path = /cloudsql`, ainsi que
les limites de ressources et les nombres d'instances transmis depuis la variante.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les deux sondes ciblent la racine du document, où Roundcube sert son formulaire de connexion :

- **Sonde de démarrage (startup)** — HTTP `GET /`, délai initial de 30 s, expiration (timeout) de 10 s,
  période de 15 s, 20 échecs autorisés. Le point d'entrée de l'éditeur exécute `bin/installto.sh` et attend
  la base de données avant qu'Apache ne démarre, le seuil est donc généreux.
- **Sonde de vivacité (liveness)** — HTTP `GET /`, délai initial de 60 s, expiration de 10 s, période de
  30 s, 3 échecs.

`Roundcube_CloudRun` transmet ses propres valeurs `startup_probe`/`liveness_probe`, qui
reprennent les mêmes paramètres.

---

## 7. Stockage objet {#7-object-storage}

Cette couche ne déclare **pas** son propre bucket de stockage (la sortie `storage_buckets`
est `[]`) et ne remplit pas `gcs_volumes` par défaut. Roundcube ne conserve aucune donnée
sur disque qui doive survivre à un redémarrage — les e-mails résident sur le serveur IMAP et
les données propres à Roundcube résident dans MySQL. Le bucket GCS générique `data` observé dans
le guide de la plateforme provient de la valeur par défaut `storage_buckets` au niveau du socle, et non de
cette couche, et n'est pas monté dans le conteneur.

---

Pour la configuration spécifique à Roundcube destinée aux utilisateurs (variables par groupe,
sorties, et comment explorer chaque service depuis la Console et la CLI), consultez le
guide de la plateforme : **[Roundcube_CloudRun](Roundcube_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Roundcube on Google Cloud Run](Roundcube_CloudRun.md) — cette configuration déployée sur Cloud Run.
