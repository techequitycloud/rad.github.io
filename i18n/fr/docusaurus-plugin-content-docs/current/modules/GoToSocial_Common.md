---
title: "GoToSocial Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module GoToSocial — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/GoToSocial_Common.md @ 2ea88681 sha256:253d237c9e02 -->

# GoToSocial Common — Configuration partagée de l'application {#gotosocial-common--shared-application-configuration}

`GoToSocial_Common` est la **couche application partagée** pour GoToSocial, un serveur ActivityPub/Fediverse léger et auto-hébergé — une petite alternative à Mastodon, écrite sous forme de binaire Go statique unique. Il n'est pas déployé seul ; il fournit à la place la configuration spécifique à GoToSocial sur laquelle reposent à la fois [GoToSocial_GKE](GoToSocial_GKE.md) et [GoToSocial_CloudRun](GoToSocial_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement GoToSocial, consultez les guides de plateforme ([GoToSocial_GKE](GoToSocial_GKE.md), [GoToSocial_CloudRun](GoToSocial_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par GoToSocial_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Déploie directement l'image officielle `docker.io/superseriousbusiness/gotosocial` — **aucun build personnalisé**. L'amont de GoToSocial a migré vers Codeberg, mais le registre de conteneurs reste Docker Hub | Sortie `container_image` ; `image_source = "prebuilt"` |
| Secrets cryptographiques | Génère `SUPERUSER_PASSWORD` (aléatoire de 24 caractères), ainsi qu'une paire de clés d'accès/secrète HMAC pour le stockage interopérable GCS S3. Le tout est stocké dans **Secret Manager** | Injecté via le chemin `secret_ids` → `module_secret_env_vars` (voir la section §2) |
| Moteur de base de données | Définit **Cloud SQL for PostgreSQL 15** comme le seul moteur pris en charge, avec le classement (collation) obligatoire `C` | §3 ci-dessous |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données avec `LC_COLLATE='C' LC_CTYPE='C'` et le rôle applicatif | Sortie `initialization_jobs` |
| Bootstrap du compte administrateur | Définit le job `admin-create`, délibérément **non** exécuté automatiquement — GoToSocial n'a pas de flux d'inscription web | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `storage` et un compte de service de stockage dédié avec une paire de clés HMAC pour le client natif compatible S3 de GoToSocial | Sorties `storage_buckets` / `storage_sa_email` |
| Paramètres principaux | Définit `GTS_HOST`, `GTS_PROTOCOL` (`https` lorsqu'un véritable TLS est terminé, sinon `http`), `GTS_PORT=8080`, `GTS_LETSENCRYPT_ENABLED=false`, `GTS_STORAGE_*`, `GTS_TRUSTED_PROXIES`, `GTS_ACCOUNTS_REGISTRATION_OPEN` | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Déclare les valeurs par défaut **TCP** `startup_probe`/`liveness_probe` — le protocole HTTP ne fonctionne jamais avec les points de terminaison de GoToSocial (voir la section §6) | §Observability dans les guides de plateforme |

---

## 2. Secrets : comment `SUPERUSER_PASSWORD` et les clés S3 atteignent réellement le conteneur {#2-secrets-how-superuser_password-and-the-s3-keys-actually-reach-the-container}

Trois secrets sont générés automatiquement et stockés dans Secret Manager :

- **`SUPERUSER_PASSWORD`** — une chaîne aléatoire de 24 caractères (`random_password`, `special = false`). Consommée uniquement par le job d'initialisation `admin-create`, transmise à `gotosocial admin account create --password`. Il s'agit du mot de passe du premier compte (propriétaire) de l'instance.
- **`GTS_STORAGE_S3_ACCESS_KEY`** / **`GTS_STORAGE_S3_SECRET_KEY`** — une paire de clés HMAC GCS (`google_storage_hmac_key`) créée sur un compte de service dédié (`gotosocial_storage`, ID de compte `gts-store-<hex_suffix>`). Consommée par le client `GTS_STORAGE_BACKEND=s3` du conteneur principal.

**Un piège réel qu'il convient de souligner de manière proéminente.** L'objet `config` de `GoToSocial_Common` définit `secret_environment_variables = var.secret_environment_variables` — un passage direct pour l'opérateur — et ce champ est une **opération vide (no-op) sans effet du Socle**. Confirmé par le code source `App_CloudRun`/`App_GKE` : `secret_environment_variables` fusionne toujours uniquement le champ `var.secret_environment_variables` de niveau supérieur avec les propres préréglages du Socle ; il ne lit **jamais** `local.selected_module.secret_environment_variables` (le champ de l'objet de configuration par application) — même si les générations de squelettes précédentes de ce module (héritées de Synapse, lui-même cloné de Zammad) écrivaient exactement ce champ inactif. Transmettre un secret via ce champ le supprime silencieusement : il n'atteint jamais le conteneur déployé.

Le mécanisme qui fonctionne réellement — et celui qu'utilisent à la fois `SUPERUSER_PASSWORD` et les clés S3 — est le suivant :

```
GoToSocial_Common.secret_ids  →  module_secret_env_vars local (Application module)  →  Foundation module_secret_env_vars input
```

`GoToSocial_CloudRun/gotosocial.tf` et `GoToSocial_GKE/main.tf` définissent tous deux `module_secret_env_vars = module.gotosocial_app.secret_ids`. Pendant le développement, cette distinction a coûté un temps de débogage réel : les variables d'environnement des clés d'accès/secrète S3 étaient silencieusement absentes de la révision déployée, produisant des erreurs « Access Denied » (Accès refusé) de GCS sur chaque opération de stockage, jusqu'à ce que le câblage soit retracé jusqu'au champ de configuration inactif `secret_environment_variables`.

Récupérez les secrets après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~superuser-password OR name~s3-access-key OR name~s3-secret-key"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).

---

## 3. Moteur de base de données et le classement (collation) C obligatoire {#3-database-engine-and-the-mandatory-c-collation}

GoToSocial nécessite **PostgreSQL** (`database_type = "POSTGRES_15"`) et présente une exigence d'exécution stricte que la plupart des applications basées sur Postgres de ce catalogue n'ont pas : la base de données doit être créée avec **`LC_COLLATE='C'` et `LC_CTYPE='C'`** — elle refuse de démarrer avec tout autre classement (« Database has incorrect collation ... GoToSocial now requires 'C' collation »). L'étape générique du Socle `db-create` ne définit pas cela, donc `GoToSocial_Common` embarque un job `db-init` dédié (`scripts/db-init.sh`, image `postgres:15-alpine`) qui, de manière idempotente :

1. Attend que PostgreSQL accepte les connexions,
2. Crée (ou met à jour le mot de passe du) rôle applicatif,
3. Crée la base de données applicative avec `ENCODING 'UTF8' LC_COLLATE='C' LC_CTYPE='C' TEMPLATE template0`, dont le propriétaire est le rôle applicatif — recréant une base de données vide avec un mauvais classement si le Socle en a créé une en premier (aucun risque de perte de données puisque cela ne se produit que lors d'un déploiement réellement neuf),
4. Accorde tous les privilèges sur la base de données au rôle applicatif,
5. Signale au conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy de s'arrêter (`POST
   http://127.0.0.1:9091/quitquitquit`) afin que le Job se termine sur GKE.

**Il n'y a pas de job de migration.** GoToSocial crée et met à niveau son propre schéma automatiquement à chaque démarrage — `db-init` prépare uniquement une base de données et un rôle vides et correctement classés.

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
-- Verify the collation:
SELECT datname, datcollate, datctype FROM pg_database WHERE datname = '<db-name>';
```

---

## 4. Image de conteneur — aucun wrapper nécessaire {#4-container-image--no-wrapper-needed}

Contrairement à la plupart des modules Common de ce catalogue, `GoToSocial_Common` ne construit **pas** d'image personnalisée. Il définit :

```hcl
image_source    = "prebuilt"
container_image = "docker.io/superseriousbusiness/gotosocial:${var.application_version}"
```

Le propre point d'entrée `ENTRYPOINT` (`/gotosocial/gotosocial server start`) de l'image officielle de Docker Hub lit nativement des variables d'environnement discrètes `GTS_*` — confirmé par le Dockerfile en amont (base `alpine:3.21`, `1000:1000` non root). Aucun wrapper de point d'entrée n'est nécessaire pour traduire les noms génériques `DB_*` du Socle, car le module d'Application appelant les associe directement à `GTS_DB_*` via `db_host_env_var_name`/`db_user_env_var_name`/etc. dans son propre `main.tf` (voir la section §Database dans les guides de plateforme pour l'asymétrie du mode TLS Cloud Run vs GKE à laquelle cette association fait face).

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`GoToSocial_Common` établit l'environnement GoToSocial de base (`local.environment_variables` dans `main.tf`) :

- **`GTS_HOST`** — le domaine public, intégré dans chaque URI d'acteur/objet ActivityPub créé localement au moment de la création. **Immuable après le premier démarrage** — même classe de risque que `server_name` de Synapse ou `URL` d'Outline.
- **`GTS_ACCOUNT_DOMAIN`** — domaine de vanité séparé optionnel pour les identifiants de compte ; par défaut à `GTS_HOST` lorsqu'il est vide. Même risque d'immuabilité.
- **`GTS_PROTOCOL`** — `https` lorsque `enable_custom_domain = true` (la plateforme termine le véritable HTTPS à sa périphérie), `http` sinon. Cloud Run termine toujours le TLS, le wrapper Cloud Run conserve donc la valeur par défaut `true`. Sur GKE, le wrapper transmet `true` uniquement lorsque `application_domains` est défini — un équilibreur de charge (LoadBalancer) à IP nue n'a pas de certificat, et revendiquer `https` là-bas amène GoToSocial à émettre des cookies de session `Secure` que le navigateur supprime, ce qui interrompt la connexion. La propre documentation de GoToSocial avertit que la modification de cette valeur après le premier démarrage corrompt définitivement les URI déjà générés, configurez donc le domaine avant le premier déploiement.
- **`GTS_PORT = "8080"`**, **`GTS_BIND_ADDRESS = "0.0.0.0"`**.
- **`GTS_LETSENCRYPT_ENABLED = "false"`** — obligatoire ; la propre périphérie de la plateforme termine déjà le TLS, et le client ACME intégré de GoToSocial essaierait autrement (et échouerait, bruyamment mais sans danger) de lier lui-même les ports 80/443.
- **`GTS_DB_TYPE = "postgres"`**, **`GTS_DB_TLS_MODE = "disable"`** — corrects pour GKE (la boucle locale (loopback) `127.0.0.1` du conteneur d'accompagnement cloud-sql-proxy) ; **remplacés par `"enable"` par `GoToSocial_CloudRun`** car `db_host_env_var_name` de Cloud Run associe l'IP privée brute de Cloud SQL, et non un socket Unix — consultez le tableau des pièges (Pitfalls) du guide de plateforme CloudRun pour l'explication complète du mode TLS (`enable` vs `require` vs `disable` ne signifient **pas** ce que leurs noms suggèrent).
- **`GTS_STORAGE_BACKEND = "s3"`**, **`GTS_STORAGE_S3_ENDPOINT =
  "storage.googleapis.com"`**, **`GTS_STORAGE_S3_USE_SSL = "true"`**, **`GTS_STORAGE_S3_PROXY = "true"`** (la sémantique des URL pré-signées GCS diffère de celle d'AWS S3, le contenu multimédia est donc servi par GtS lui-même), **`GTS_STORAGE_S3_BUCKET_LOOKUP = "path"`**, **`GTS_STORAGE_S3_BUCKET = "gcs-<service_name>-storage"`**.
- **`GTS_TRUSTED_PROXIES`** — défini par `scripts/start.sh` au démarrage du conteneur : les serveurs de l'équilibreur de charge de Google et l'adresse vers laquelle pointe `host`. GoToSocial limite les requêtes par visiteur (300 en 5 minutes) et prend l'adresse du visiteur depuis `X-Forwarded-For` uniquement à partir de ces proxys. Si le domaine n'a pas encore d'adresse, le serveur redémarre une fois qu'il en a une. Après avoir déplacé le domaine vers une autre adresse, redémarrez les pods. Avec un CDN ou un autre proxy devant le site, configurez vous-même `GTS_TRUSTED_PROXIES` dans `environment_variables` et incluez l'adresse de l'équilibreur de charge, `35.191.0.0/16` et `130.211.0.0/22` de Google, ainsi que les plages de ce proxy.
- **`GTS_ACCOUNTS_REGISTRATION_OPEN`** — piloté par `var.enable_open_registration` (par défaut `false`). Le propriétaire de l'instance est le superutilisateur provisionné par `admin-create`.

Redis n'est intentionnellement **pas** utilisé — le cache de GoToSocial est entièrement en mémoire (in-process) ; `enable_redis` définit `false` par défaut et doit le rester.

---

## 6. Comportement des sondes de santé — TCP uniquement, et pourquoi {#6-health-probe-behaviour--tcp-only-and-why}

`GoToSocial_Common` déclare `startup_probe` et `liveness_probe` en tant que **TCP** sur le port d'écoute :

- `startup_probe` : `type = "TCP"`, `path = "/readyz"` (informatif uniquement pour une sonde TCP), `initial_delay_seconds = 15`, `period_seconds = 10`, `failure_threshold = 10`.
- `liveness_probe` : `type = "TCP"`, `path = "/livez"`, `initial_delay_seconds = 30`, `period_seconds = 30`, `failure_threshold = 3`.

GoToSocial sert véritablement des points de terminaison `/readyz` (exécute un `SELECT` de BDD, renvoie `500` en cas d'échec) et `/livez` (`200` économique) réels, documentés et non authentifiés — mais **confirmés en direct**, les deux rejettent toute requête manquant d'un en-tête `User-Agent` avec une réponse anti-aspirateur délibérée `418 I'm a teapot` : `{"error": "I'm a teapot: no user-agent sent with request"}`. Ni la sonde HTTP intégrée de Cloud Run ni celle de GKE n'envoie jamais d'en-tête `User-Agent`, de sorte qu'aucune sonde de type HTTP vers un chemin — y compris ces points de terminaison de santé « non authentifiés » — ne pourra jamais réussir. Le test TCP sur le port est le seul type de sonde qui fonctionne réellement.

Cela s'applique à la **fois** à cette couche Common et à la couche du module Application (variables `startup_probe`/`liveness_probe` dans `GoToSocial_CloudRun`/`GoToSocial_GKE`) — les deux variantes de plateforme conservent les valeurs par défaut de Common plutôt que de les remplacer par un type HTTP, contrairement à un précédent documenté sur Planka ailleurs dans ce catalogue où une valeur par défaut HTTP obsolète au niveau de l'Application remplaçait silencieusement une valeur par défaut Common déjà correcte. Sur Cloud Run, la sonde de vivacité est en outre **totalement désactivée** — l'API de Cloud Run rejette purement et simplement une sonde de vivacité par socket TCP (confirmé ailleurs dans ce catalogue, par exemple Kopia) — la sonde de démarrage (startup probe) suffit à elle seule à cet endroit.

L'objet `config` de `GoToSocial_Common` déclare également un `readiness_probe` distinct et codé en dur (`type = "HTTP"`, `path = "/readyz"`) — une construction de niveau Socle distincte de `startup_probe`/`liveness_probe` ; les sondes qui contrôlent réellement le trafic sur les deux plateformes déployées sont la paire TCP ci-dessus.

**Implication pratique pour quiconque teste cette application manuellement :** chaque `curl`/outil utilisé par rapport à une instance GoToSocial nécessite un en-tête `User-Agent` explicite, ou il se voit affubler d'un `418` — `curl -A "some-agent/1.0" ...`.

---

## 7. Stockage objet — Le client S3 natif de GoToSocial, pas de montage FUSE {#7-object-storage--gotosocials-native-s3-client-no-fuse-mount}

Un bucket **Cloud Storage** dédié (suffixe de nom `storage`, classe `STANDARD`, `force_destroy = true`, sans versionnement, `public_access_prevention =
"enforced"`) est déclaré ici et provisionné par le socle. Un compte de service compagnon (`gotosocial_storage`, ID de compte `gts-store-<hex_suffix>`) détient une paire de clés HMAC (`GTS_STORAGE_S3_ACCESS_KEY` / `GTS_STORAGE_S3_SECRET_KEY`, §2) et se voit accorder `roles/storage.objectAdmin` sur le bucket par le module d'Application appelant.

Contrairement au stockage S3 optionnel de type Documenso/Formbricks, ce bucket est une **infrastructure requise et toujours active** pour GoToSocial — `GTS_STORAGE_BACKEND
= "s3"` est inconditionnel, l'application y écrit donc du contenu multimédia, des avatars et des pièces jointes dès le tout premier démarrage. Aucun montage GCS FUSE n'intervient du tout ; le propre client compatible S3 de GoToSocial communique directement avec le point de terminaison XML/interopérable S3 de GCS (`storage.googleapis.com`).

**L'attribution IAM doit exister avant le démarrage du premier pod/de la première révision.** GoToSocial **panique** au démarrage s'il ne peut pas joindre son backend S3 (`error opening storage backend: ... Access Denied`), de sorte que le module d'Application câble l'attribution `roles/storage.objectAdmin` sur `module.app_cloudrun.storage_buckets["storage"]` / `module.app_gke.storage_buckets["storage"]` (une sortie du sous-module de stockage propre au Socle) plutôt que sur `depends_on = [module.app_cloudrun]` / `depends_on = [module.app_gke]` (le module entier, y compris le déploiement/service). Ce dernier cas créerait un interblocage : le déploiement attend un pod sain, qui a besoin de l'attribution IAM, qui elle-même attendrait la fin de ce même déploiement. Même avec la dépendance plus restreinte, un **premier déploiement neuf** peut tout de même subir le délai de propagation IAM (~1 à 2 minutes) en concurrence avec le tout premier démarrage du conteneur — il s'agit d'une nouvelle tentative ponctuelle attendue et occasionnelle, et non d'un bug.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~gotosocial"
gcloud iam service-accounts list --project "$PROJECT" --filter="email~gts-store"
```

---

## 8. Bootstrap du compte administrateur — délibérément manuel / au mieux (best-effort) {#8-admin-account-bootstrap--deliberately-manualbest-effort}

GoToSocial n'a **pas de flux d'inscription basé sur le web et pas de point de terminaison REST** pour le tout premier compte — il s'utilise uniquement en ligne de commande (CLI) (`gotosocial admin account create` / `admin account promote`, confirmé par docs.gotosocial.org/admin/cli). Fait crucial, confirmé en direct : la CLI refuse de créer le moindre compte tant que le processus principal du **serveur** n'a pas achevé son propre bootstrap de premier démarrage (création des lignes « compte d'instance »/« application d'instance » de la base de données) — elle panique avec `NewSignup: instance application not yet created, run the server at least
once before creating users` dans le cas contraire.

`GoToSocial_Common` définit le job `admin-create` avec `execute_on_apply =
false`. C'est délibéré et non un oubli :

- **Sur Cloud Run**, les jobs d'initialisation s'exécutent toujours strictement avant même qu'existe la première révision du service — `admin-create` ne peut donc structurellement pas réussir pendant le même `apply` qui crée le service. La ressource de job est tout de même créée (afin que la plateforme puisse la déclencher à la demande), mais un opérateur doit l'exécuter manuellement une fois que le service est confirmé sain — consultez le guide de plateforme CloudRun pour connaître la commande exacte.
- **Sur GKE**, le job démarre aux côtés du serveur. Il attend qu'un serveur de sa propre version réponde, car chaque commande `gotosocial` modifie le schéma de la base de données lorsqu'elle ouvre cette dernière et ne prend aucun verrou ; deux commandes simultanées arrêtent le serveur et peuvent laisser le compte à moitié créé. Ensuite, il crée le compte et vérifie qu'il s'agit d'un administrateur confirmé. `GoToSocial_GKE` définit `wait_after_deployment = true` pour celui-ci, de sorte que le déploiement attend le résultat une fois que le site est opérationnel. `execute_on_apply` doit rester à `false` : le serveur ne démarre qu'après les jobs qui possèdent ce paramètre.

Un compte à moitié créé (une ligne dans `accounts`, aucune dans `users`) issu d'une version précédente bloque son propre nom : `create` indique « already in use » (déjà utilisé) et `promote` ne trouve rien. `db-init.sh` le supprime lors du déploiement suivant, uniquement pour le nom configuré et uniquement sur un site sans aucun utilisateur et sans publication de ce compte.

---

Pour la configuration spécifique à GoToSocial orientée utilisateur (variables par groupe, sorties et méthode pour explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[GoToSocial_GKE](GoToSocial_GKE.md)** et **[GoToSocial_CloudRun](GoToSocial_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [GoToSocial sur Google Cloud Run](GoToSocial_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [GoToSocial sur GKE Autopilot](GoToSocial_GKE.md) — cette configuration déployée sur GKE.
