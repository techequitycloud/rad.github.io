---
title: "Kimai Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Kimai — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Kimai_Common.md @ 2ea88681 sha256:e454e98e2fff -->

# Kimai Common — Configuration partagée de l'application {#kimai-common--shared-application-configuration}

`Kimai_Common` est la **couche application partagée** pour Kimai. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Kimai sur laquelle s'appuient à la fois [Kimai_GKE](Kimai_GKE.md) et [Kimai_CloudRun](Kimai_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche (elle n'a pas ses propres entrées d'UI de déploiement), mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Kimai, consultez les guides de plateforme ([Kimai_GKE](Kimai_GKE.md), [Kimai_CloudRun](Kimai_CloudRun.md)) et les guides du socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Kimai_Common | Où cela apparaît |
|---|---|---|
| Secrets | Génère `APP_SECRET` (clé de signature CSRF/session de Symfony) et `ADMINPASS` (mot de passe administrateur initial), tous deux stockés dans **Secret Manager** | Injectés en tant que variables d'environnement secrètes du conteneur ; récupérés via Secret Manager (voir ci-dessous) |
| Image de conteneur | Un build personnalisé léger `FROM kimai/kimai2:<tag>` avec un point d'entrée wrapper composant l'exécution `DATABASE_URL` ; construit via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`MYSQL_8_0`) comme moteur | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit un unique job `db-init` (crée la base de données, l'utilisateur et les privilèges) — pas de job de migration séparé | Sortie `initialization_jobs` |
| Paramètres de base | Définit `ADMINMAIL` et la variable d'environnement en minuscules `memory_limit` ; laisse entièrement `DATABASE_URL` à la composition à l'exécution | Comportement de l'application dans les guides de plateforme |
| Stockage objet | Un bucket GCS `storage`, monté en option via GCS-FUSE à l'emplacement `/opt/kimai/var/data` | Sortie `storage_buckets` |
| Contrôles de santé | Déclare les valeurs par défaut de `startup_probe`/`liveness_probe` (`GET /en/login`) que les deux variantes héritent telles quelles | § Observability dans les guides de plateforme |

---

## 2. Secrets dans Secret Manager {#2-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — aucun d'eux n'est jamais défini en clair :

- **`APP_SECRET`** — une chaîne aléatoire de 32 caractères (sans caractères spéciaux), stockée sous la forme `secret-<prefix>-<app>-app-secret`. Il s'agit de la clé de signature CSRF/session Symfony de Kimai. L'image du fournisseur en générerait et persisterait une elle-même sous `var/data/.appsecret` au premier démarrage ; la fournir explicitement via Secret Manager évite d'avoir besoin d'un volume persistant uniquement pour conserver cette valeur stable d'un redémarrage de conteneur à l'autre.
- **`ADMINPASS`** — une chaîne aléatoire de 24 caractères (sans caractères spéciaux), stockée sous la forme `secret-<prefix>-<app>-admin-password`. Il s'agit du mot de passe du compte super-administrateur amorcé (voir la section 4).

Tous deux sont injectés en tant que variables d'environnement secrètes via `config.secret_environment_variables` (`APP_SECRET`, `ADMINPASS`), et le module attend 30 secondes (`time_sleep.wait_for_secrets`) après la création des deux versions de secret avant de renvoyer sa sortie `config`, afin de laisser le temps à la réplication globale de Secret Manager de se propager. Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`).

Récupérez l'un ou l'autre secret après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~kimai"
gcloud secrets versions access latest --secret=<app-secret-or-admin-password-name> --project "$PROJECT"
```

Consultez [App_Common](App_Common.md) pour en savoir plus sur le secret partagé et le modèle Workload Identity.

---

## 3. Pourquoi `DATABASE_URL` est composé à l'exécution et non défini dans Terraform {#3-why-database_url-is-composed-at-runtime-not-set-in-terraform}

La couche Doctrine DBAL de Kimai est configurée via une unique variable d'environnement, `DATABASE_URL`, sous la forme `mysql://user:pass@host:port/db?charset=utf8mb4&serverVersion=8.0` — et non via des variables discrètes `DB_HOST`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` comme l'attendent de nombreux autres frameworks de ce catalogue. Deux contraintes rendent impossible de définir cela directement comme une valeur Terraform au moment du plan :

1. **Le mot de passe de la base de données est un secret d'exécution.** Il est généré par le socle au moment du apply et n'est pas connu lorsque Terraform génère la spécification du conteneur.
2. **Cloud Run n'interpole pas les références `$(VAR)`** de la même manière que Kubernetes. Une chaîne de caractères définie au moment du plan telle que `"mysql://$(DB_USER):$(DB_PASSWORD)@..."` arriverait dans le conteneur Cloud Run sous la forme de ce texte littéral non substitué, et non comme une chaîne de connexion fonctionnelle.

`Kimai_Common` définit `image_source = "custom"` et construit une image wrapper légère `FROM kimai/kimai2:${KIMAI_VERSION}` (voir `scripts/Dockerfile`) dont le seul ajout est `scripts/entrypoint.sh`, copié en tant que `/cloud-entrypoint.sh` et défini comme le `ENTRYPOINT` de l'image. Ce point d'entrée s'exécute **avant** tout le reste dans le conteneur et compose `DATABASE_URL` à ce moment-là, lorsque le véritable secret `DB_PASSWORD` injecté par le socle est effectivement présent en tant que variable d'environnement :

```sh
ENCODED_DB_PASS=$(php -r 'echo rawurlencode(getenv("DB_PASSWORD") ?: "");')
export DATABASE_URL="mysql://${DB_USER}:${ENCODED_DB_PASS}@${DB_IP}:3306/${DB_NAME}?charset=utf8mb4&serverVersion=8.0"
exec docker-php-entrypoint /entrypoint.sh
```

- **Encodage URL du mot de passe.** Les mots de passe MySQL/Cloud SQL générés peuvent contenir des caractères (`@ : / ? # % & +`) qui seraient autrement mal analysés comme des délimiteurs d'URL à l'intérieur du DSN. Le wrapper encode le mot de passe en URL avec `php -r 'echo rawurlencode(...)'` — l'image n'a pas de `python3` installé ; c'*est* une image PHP, le correctif utilise donc ce qui est déjà présent plutôt que d'ajouter un nouvel interpréteur.
- **Vérifié localement avant le cloud.** Ce comportement exact — l'étape d'encodage URL et la propre vérification préalable de attente de base de données du fournisseur à l'intérieur de `docker-php-entrypoint /entrypoint.sh` — a été confirmé de bout en bout en construisant l'image wrapper et en l'exécutant localement face à un véritable conteneur MySQL dont le mot de passe contenait délibérément des caractères spéciaux (`p@ss:w/rd?1`), avant même tout déploiement sur Cloud Run ou GKE.
- **Ensuite la base de données, puis le script de démarrage officiel.** `rad-setup.php` installe ou met à niveau la base de données et arrête le démarrage en cas d'échec (section 6). Après cela, le `/entrypoint.sh` officiel démarre Apache.
- **Adresses des visiteurs.** Kimai compte les mauvais mots de passe par adresse. Le script de démarrage nomme les frontends de Google comme proxys de confiance, de sorte que chaque visiteur est compté séparément. Définissez `TRUSTED_PROXIES` dans `environment_variables` pour un proxy supplémentaire de votre choix.
- **Noms du site (`TRUSTED_HOSTS`).** Le point d'entrée liste la propre adresse du site, les noms dans `application_domains` et les adresses privées des tests de disponibilité. Kimai désactive "Mot de passe oublié" sans cette liste, car le lien dans l'e-mail utilise le nom provenant de la requête. Un `TRUSTED_HOSTS` personnel dans `environment_variables` est conservé ; il doit également correspondre aux adresses privées. Sur Cloud Run, la deuxième adresse plus ancienne (`...a.run.app`) redirige les visiteurs vers la propre adresse du site.

---

## 4. Pourquoi `DB_IP`, et non le standard `DB_HOST` {#4-why-db_ip-not-the-standard-db_host}

Le module d'application appelant définit `db_host_env_var_name = "DB_IP"`, de sorte que le socle injecte l'hôte de la base de données sous **à la fois** le nom standard `DB_HOST` et cet alias `DB_IP`. `entrypoint.sh` lit délibérément `$DB_IP`, et non `$DB_HOST` :

- Sur **Cloud Run**, `DB_IP` résout vers l'**IP privée Cloud SQL brute** (`Kimai_CloudRun` définit `enable_cloudsql_volume = false` — aucun volume de socket Auth Proxy n'est monté).
- Sur **GKE**, `DB_IP` résout vers la **boucle locale `127.0.0.1` du sidecar cloud-sql-proxy** (`Kimai_GKE` définit `enable_cloudsql_volume = true` — le socle injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod).

Quoi qu'il en soit, `DB_IP` est un hôte simple sans deux-points — sûr à placer directement dans une autorité d'URL (`mysql://user:pass@HOST:3306/db`). La variable standard `DB_HOST` peut quant à elle prendre la forme d'un **répertoire de sockets** Unix Cloud SQL sur Cloud Run (par exemple `/cloudsql/project:region:instance`), qui contient des deux-points susceptibles de perturber l'analyse de l'autorité d'URL si elle était utilisée de la même manière — c'est précisément pourquoi le wrapper lit `DB_IP` et non `DB_HOST`.

---

## 5. Bootstrap de l'administrateur {#5-admin-bootstrap}

`scripts/rad-setup.php` crée l'administrateur **une seule fois** : lorsque la base de données ne possède aucun compte. Nom `admin`, adresse `admin_email`, mot de passe provenant de Secret Manager. Par la suite, aucun démarrage ne crée ou ne modifie de compte, vous pouvez donc renommer, désactiver ou supprimer `admin` une fois que vous disposez d'un autre super-administrateur.

---

## 6. Bootstrap de la base de données {#6-database-bootstrap}

Kimai n'a besoin que d'**un seul** job d'initialisation par défaut — un modèle nettement plus simple que les applications du catalogue qui séparent la création de schéma d'une étape de migration explicite :

- **`db-init`** (`mysql:8.0-debian`, `scripts/db-init.sh`, `execute_on_apply = true`, `max_retries = 3`, `timeout_seconds = 600`) — crée la base de données MySQL et l'utilisateur de l'application. Il s'agit du modèle standard et éprouvé de MySQL du catalogue (partagé avec Matomo/SnipeIT/BookStack), nécessaire spécifiquement parce que la valeur par défaut `caching_sha2_password` de Cloud SQL MySQL 8 requiert `--get-server-public-key` pour l'échange de clés RSA sur TCP en clair — ce que la création automatique de rôle/base de données propre au socle ne gère pas.

Les tables sont créées et mises à niveau au démarrage du conteneur par `scripts/rad-setup.php`. Un seul conteneur effectue cette opération à la fois.

| Base de données | Ce que fait le démarrage |
|---|---|
| Inaccessible, ou échec d'une requête | Attend, puis s'arrête. Ne modifie rien. |
| Vide, nouveau site | Installe Kimai et crée l'administrateur |
| Vide, mais le bucket de stockage indique que le site a déjà été installé | S'arrête, afin que vous puissiez restaurer la base de données. Pour un nouveau site vide, supprimez `.rad-installed` dans le bucket de stockage. |
| Issu d'un Kimai plus ancien | Le met à niveau. En cas d'échec, Kimai ne démarre pas. |
| Issu d'un Kimai plus récent | S'arrête et ne modifie rien |

Avant une mise à niveau, effectuez une sauvegarde de la base de données. La ligne de journal `[kimai-setup] upgrading
the database` indique l'heure vers laquelle restaurer.

Le job et l'installation au démarrage peuvent tous deux être relancés en toute sécurité. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

L'instance, la base de données et les noms d'utilisateur figurent dans les sorties du déploiement de la plateforme.

---

## 7. Comportement des sondes de santé {#7-health-probe-behaviour}

`Kimai_CloudRun` et `Kimai_GKE` transmettent toutes deux les valeurs par défaut de `startup_probe`/`liveness_probe` propres à cette couche telles quelles, sans modification :

- **Démarrage (Startup) :** `HTTP GET /en/login`, délai initial de 30 s, expiration de 10 s, période de 15 s, seuil d'échec de 20 essais — généreux, pour couvrir la vérification préalable de attente de base de données propre au conteneur et l'exécution de `kimai:install` au premier démarrage.
- **Vivacité (Liveness) :** `HTTP GET /en/login`, délai initial de 60 s, expiration de 10 s, période de 30 s, seuil d'échec de 3 essais.

`/en/login` (la page de connexion de Kimai) renvoie `200` une fois que l'application est prête. `/` fonctionne également pour une sonde générique (Kimai émet une redirection `302` à partir du chemin racine), mais `/en/login` constitue la cible la plus précise et directement vérifiée, et c'est ce que configurent effectivement les deux variantes de plateforme.

---

## 8. Stockage objet {#8-object-storage}

Cette couche provisionne un bucket GCS via `storage_buckets` (`name_suffix = "storage"`, classe `STANDARD`, `force_destroy = true`, prévention de l'accès public activée). Lorsque `enable_gcs_storage_volume = true` (valeur par défaut), ce bucket est monté via GCS-FUSE dans le conteneur à l'emplacement `/opt/kimai/var/data`, où Kimai stocke les factures qu'il crée. Les modèles de facture et d'exportation importés se trouvent dans `templates/invoices` et `templates/export`.

Avec `enable_gcs_storage_volume = false`, les factures et les modèles importés sont perdus chaque fois que le conteneur est remplacé.

Les **plugins** n'y sont pas stockés. Kimai ne dispose d'aucune page pour les installer ; construisez votre propre image avec le plugin dans `/opt/kimai/var/plugins` et définissez `container_image`.

Il s'agit d'un **bucket séparé** de l'entrée générique `storage_buckets` que chaque module d'application expose également au niveau du socle (avec pour valeur par défaut un bucket nommé `data` dans `Kimai_CloudRun` et `Kimai_GKE`) — ce bucket générique n'est ni lu ni écrit par Kimai à moins d'être explicitement configuré.

---

Pour la configuration spécifique à Kimai et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Kimai_GKE](Kimai_GKE.md)** et **[Kimai_CloudRun](Kimai_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Kimai sur Google Cloud Run](Kimai_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Kimai sur GKE Autopilot](Kimai_GKE.md) — cette configuration déployée sur GKE.
