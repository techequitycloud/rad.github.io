---
title: "InvenTree Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module InvenTree — paramètres de la couche application consommés par le déploiement Cloud Run."
---

<!-- translated-from: docs/modules/InvenTree_Common.md @ 2ea88681 sha256:ff866430ea81 -->

# InvenTree Common — Configuration partagée de l'application {#inventree-common--shared-application-configuration}

`InvenTree_Common` est la **couche application partagée** pour InvenTree. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à InvenTree sur laquelle [InvenTree_CloudRun](InvenTree_CloudRun.md) s'appuie — l'image de conteneur, l'environnement InvenTree de base et les jobs de bootstrapping de la base de données. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas d'interface utilisateur de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans le guide de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement InvenTree, consultez le guide de la plateforme ([InvenTree_CloudRun](InvenTree_CloudRun.md)) et les guides de socle ([App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par InvenTree_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Build personnalisé et léger de l'image officielle `inventree/inventree` avec un entrypoint de type wrapper ; compilé via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | **Cloud SQL pour MySQL 8.0** (`MYSQL_8_0`), `INVENTREE_DB_ENGINE = "mysql"`, port 3306 | § Database (Base de données) dans le guide de la plateforme |
| Bootstrapping de la base de données | Une chaîne de deux jobs : `db-init` (base de données, utilisateur, privilèges) → `migrate` (migrations Django) | Sortie `initialization_jobs` |
| Paramètres de base | L'environnement `INVENTREE_*` de base : gestion du proxy/HTTPS, répertoire de données, désactivation des migrations en cours d'exécution | Comportement de l'application dans le guide de la plateforme |
| Stockage | Un bucket Cloud Storage supplémentaire (`storage`) | Sortie `storage_buckets` |
| Secrets | **Aucun** — le seul identifiant est le mot de passe de la base de données, généré par le socle | Sortie `database_password_secret` |
| Contrôles de santé | Transmet la configuration `startup_probe` / `liveness_probe` de la variante | § Observability (Observabilité) dans le guide de la plateforme |

Le module active également l'API Secret Manager sur le projet.

---

## 2. Secrets {#2-secrets}

`InvenTree_Common` ne génère aucun secret d'application : ses sorties `secret_ids` et `secret_values` sont toutes deux vides. Le mot de passe de la base de données est généré et stocké dans Secret Manager par le socle, puis injecté en tant que `DB_PASSWORD`.

La clé de signature d'InvenTree n'est **pas** fournie par cette couche. InvenTree génère `secret_key.txt` dans son répertoire de données (`/home/inventree/data`) lors du premier démarrage, c'est pourquoi ce répertoire doit être persistant — voir la section § 6.

Consultez [App_Common](App_Common.md) pour en savoir plus sur le modèle de secret partagé.

---

## 3. Moteur de base de données et bootstrapping {#3-database-engine-and-bootstrap}

InvenTree s'exécute sur **Cloud SQL pour MySQL 8.0** (`MYSQL_8_0`). InvenTree n'inclut aucun SQL fourni par défaut — le schéma est créé par les migrations Django. Deux jobs d'initialisation s'exécutent de manière séquentielle (tous deux `execute_on_apply = true`) :

1. **`db-init`** (`mysql:8.0-debian`, `max_retries = 3`, `timeout_seconds = 600`) — trouve la connexion Cloud SQL (un socket Unix sous `/cloudsql` s'il est monté, sinon via TCP vers `DB_IP`), attend que MySQL soit prêt, crée ou aligne l'utilisateur et la base de données de l'application, accorde les privilèges, vérifie que l'utilisateur peut se connecter (ce qui préchauffe également le cache `caching_sha2_password`), puis signale au sidecar Cloud SQL Auth Proxy de s'arrêter.
2. **`migrate`** (`depends_on_jobs = ["db-init"]`, l'image de l'application, `cpu_limit = "2000m"`, `memory_limit = "2Gi"`, `timeout_seconds = 1800`, `max_retries = 1`, `mount_nfs = true`) — mappe `DB_*` sur `INVENTREE_DB_*`, exécute `python3 manage.py migrate --noinput`, puis compte les tables réellement présentes et échoue si leur nombre est inférieur à 10. Un `migrate` qui récupérerait par erreur de mauvais paramètres se terminerait sinon par un code de sortie 0 avec un schéma vide.

Les jobs que vous ajoutez s'exécutent parallèlement aux jobs intégrés ; un job portant le même nom remplace le job intégré.

**Remarque concernant la récupération.** Une base de données laissée à moitié migrée (par exemple suite à une tentative de migration en cours d'exécution) ne peut pas être réparée en relançant `migrate` — l'opération échoue avec l'erreur `Duplicate column name`. Supprimez et recréez la base de données, puis exécutez à nouveau `db-init` et `migrate`.

---

## 4. Image de conteneur et entrypoint {#4-container-image-and-entrypoint}

`scripts/Dockerfile` :

```dockerfile
ARG INVENTREE_VERSION=1.5.4
FROM inventree/inventree:${INVENTREE_VERSION}

COPY entrypoint.sh /cloud-entrypoint.sh
RUN chmod +x /cloud-entrypoint.sh

ENTRYPOINT ["/cloud-entrypoint.sh"]
CMD ["sh", "-c", "exec gunicorn -c ./gunicorn.conf.py InvenTree.wsgi -b ${INVENTREE_WEB_ADDR}:${INVENTREE_WEB_PORT} --chdir ${INVENTREE_BACKEND_DIR}/InvenTree"]
```

La variable `CMD` est réaffirmée délibérément : l'image du fournisseur conserve la commande gunicorn dans `CMD`, de sorte que le remplacement de `ENTRYPOINT` sans cette variable laissait `init.sh` sans aucun argument et le conteneur se terminait avec un code de sortie 0 à chaque démarrage.

Le tag de base provient du build ARG `INVENTREE_VERSION` spécifique à l'application, défini à partir de `application_version`. La version épinglée qui prend effet est celle par défaut de la **variante** (`application_version`, soit `1.5.4` dans `InvenTree_CloudRun`), car la variante transmet sa valeur à cette couche.

`scripts/entrypoint.sh` s'exécute à chaque démarrage du conteneur :

- **URL du site.** Si `INVENTREE_SITE_URL` n'est pas définie, elle prend par défaut la valeur de `CLOUDRUN_SERVICE_URL` ; si les deux sont absentes, le conteneur refuse de démarrer. Le processus `settings.py` d'InvenTree s'arrête au démarrage en l'absence d'URL de site (validation d'URL, `ALLOWED_HOSTS` vide, `CSRF_TRUSTED_ORIGINS` vide).
- **Mappage de la base de données.** Nécessite `DB_IP`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` et exporte `INVENTREE_DB_HOST` (à partir de `DB_IP` — le format de répertoire de socket de `DB_HOST` n'est pas un hôte TCP), `INVENTREE_DB_NAME`, `INVENTREE_DB_USER`, `INVENTREE_DB_PASSWORD` et `INVENTREE_DB_PORT` (3306 par défaut).
- **Fichiers statiques.** Sauf si `INVENTREE_COLLECTSTATIC` est défini sur `false`, exécute `manage.py
  collectstatic` et `manage.py collectplugins` une fois pour chaque version d'InvenTree, et consigne la version dans `.collected` dans le dossier statique. Un échec est journalisé avec sa cause et n'est pas fatal ; sans ces fichiers, l'interface web sera vide.
- **Passation de relais.** `exec /bin/bash ./init.sh "$@"` — le script d'initialisation du fournisseur exécute ensuite gunicorn (conteneur web) ou `invoke worker` (le sidecar `qcluster`).

`scripts/migrate.sh` effectue le même mappage `DB_*` pour le job `migrate`.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`InvenTree_Common` définit cet environnement de base. Les valeurs présentes dans l'élément `environment_variables` de l'appelant sont fusionnées par-dessus et l'emportent en cas de conflit.

| Variable | Valeur | Raison |
|---|---|---|
| `INVENTREE_DB_ENGINE` | `mysql` | Cloud SQL pour MySQL. |
| `INVENTREE_DB_PORT` | `3306` | Port MySQL. |
| `INVENTREE_AUTO_UPDATE` | `false` | Le job `migrate` gère le schéma. La migration en cours d'exécution s'exécute avant que le port ne soit lié, sa branche amont pour base de données vide est inaccessible, et deux conteneurs seraient en concurrence. |
| `INVENTREE_USE_X_FORWARDED_PROTO` | `true` | Sinon, chaque lien absolu (réinitialisation de mot de passe, invitations) est généré en tant que `http://` derrière Cloud Run. |
| `INVENTREE_SESSION_COOKIE_SECURE` | `true` | Sinon, les cookies CSRF, de session et de langue ne seraient pas sécurisés sur un point de terminaison exclusivement HTTPS. |
| `INVENTREE_DATA_DIR` | `/home/inventree/data` | Tout l'état mutable. |
| `INVENTREE_BACKGROUND_WORKERS` | `2` | Provenant de l'entrée `background_workers` de cette couche (non exposée par la variante). |

Valeurs par défaut du conteneur définies ici : `container_port = 8000` (gunicorn se lie à `INVENTREE_WEB_ADDR:INVENTREE_WEB_PORT`, et non à `$PORT` de Cloud Run), `database_type = MYSQL_8_0`, `enable_cloudsql_volume = false`, `cloudsql_volume_mount_path = /cloudsql`, `image_source = "custom"`, ainsi que les limites de ressources et le nombre d'instances transmis par la variante.

**Entrées déclarées ici mais non utilisées.** `admin_username`, `php_memory_limit` et `enable_gcs_storage_volume` sont déclarées, mais aucun élément de cette couche ne les lit. Aucun bucket n'est monté par leur intermédiaire.

**Premier administrateur.** Si le site ne comporte aucun administrateur, le job `migrate` crée l'utilisateur `admin` avec l'adresse indiquée dans `admin_email` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret_id`).

---

## 6. Stockage et répertoire de données {#6-storage-and-the-data-directory}

InvenTree conserve **l'intégralité** de son état mutable sous `INVENTREE_DATA_DIR` (`/home/inventree/data`) : `config.yaml`, les clés `secret_key.txt` générées, les médias téléchargés, les fichiers statiques collectés et le répertoire des plugins. L'image ne déclare aucun volume pour cet emplacement.

Cette couche n'y ajoute aucun volume GCS Fuse — un véritable système de fichiers POSIX (le partage NFS) constitue le stockage de référence prévu. Dans la variante, le sidecar `qcluster` monte le NFS sur `/home/inventree/data` et le conteneur web ainsi que les jobs le montent sur `nfs_mount_path`, le tout uniquement lorsque `enable_nfs = true`. Tous les éléments `gcs_volumes` fournis par l'appelant sont transmis sans modification.

La sortie `storage_buckets` ajoute un bucket avec le suffixe `storage` (`STANDARD`, `force_destroy = true`, prévention de l'accès public activée). Il n'est pas monté dans le conteneur.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

Cette couche transmet les configurations `startup_probe` / `liveness_probe` fournies par la variante. Dans `InvenTree_CloudRun`, les deux sondes utilisent **HTTP `GET /`**, ce qui correspond au propre contrôle de santé de l'image du fournisseur ; la sonde de démarrage (startup probe) accorde une large fenêtre de temps (`failure_threshold = 38`, `period_seconds = 15` : 600 s au total).

---

Pour consulter la configuration spécifique à InvenTree et destinée à l'utilisateur (variables par groupe, sorties et méthodes d'exploration de chaque service depuis la Console et la CLI), reportez-vous au guide de la plateforme : **[InvenTree_CloudRun](InvenTree_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [InvenTree sur Google Cloud Run](InvenTree_CloudRun.md) — cette configuration déployée sur Cloud Run.
