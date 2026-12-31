---
title: "Passbolt Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Passbolt — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Passbolt_Common.md @ 2ea88681 sha256:44a2e8129fe9 -->

# Passbolt Common — Configuration d'application partagée {#passbolt-common--shared-application-configuration}

`Passbolt_Common` est la **couche application partagée** pour Passbolt. Elle n'est pas déployée seule ; elle fournit à la place la configuration spécifique à Passbolt sur laquelle s'appuient [Passbolt_GKE](Passbolt_GKE.md) et [Passbolt_CloudRun](Passbolt_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle ne possède aucune entrée d'interface de déploiement propre —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Passbolt, consultez les guides de plateforme ([Passbolt_GKE](Passbolt_GKE.md), [Passbolt_CloudRun](Passbolt_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Passbolt_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | L'image officielle `passbolt/passbolt`, déployée telle quelle — véritablement précompilée, sans Dockerfile personnalisé ni étape Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL** (`MYSQL_8_0`) comme unique moteur pris en charge, en utilisant des noms de variables d'environnement `DATASOURCES_DEFAULT_*` distincts | §Database dans les guides de plateforme |
| Amorçage de la base de données | Définit une chaîne de jobs d'initialisation en 2 étapes — `db-init` → `admin-bootstrap` | Sortie `initialization_jobs` |
| État cryptographique | Deux volumes GCS dédiés (`storage` sur `/etc/passbolt/gpg`, `jwt` sur `/etc/passbolt/jwt`) contenant la paire de clés de serveur GPG et la paire de clés JWT générées automatiquement par l'éditeur | Sortie `storage_buckets` |
| Secrets | **Aucun.** Passbolt n'a pas de secret généré par Terraform qui lui soit propre — `secret_ids`/`secret_values` sont toujours des `{}` vides | §Secrets ci-dessous |
| Génération d'URL HTTPS | Injecte de manière statique `HTTPS = "on"` afin que le composant `bootstrap.php` de Passbolt génère des URL `https://` malgré la terminaison TLS au niveau de la périphérie (edge) | `config.environment_variables` |
| Tests de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `GET /healthcheck/status.json` | §Observability dans les guides de plateforme |

---

## 2. Image de conteneur — véritablement précompilée, sans wrapper de point d'entrée (entrypoint) {#2-container-image--genuinely-prebuilt-no-entrypoint-wrapper}

Contrairement à de nombreux modules d'application de ce catalogue qui enveloppent leur image en amont (upstream) avec un `entrypoint.sh` personnalisé pour faire le lien avec les conventions de variables d'environnement de la plateforme, `Passbolt_Common` déploie l'image officielle `passbolt/passbolt` **telle quelle** :

```hcl
container_image        = "passbolt/passbolt"
image_source            = "prebuilt"
container_build_config = { enabled = false, ... }
```

Il n'y a pas de Dockerfile personnalisé ni d'étape Cloud Build. À la place, les modules d'application font le lien entre la convention standard de la plateforme `DB_HOST`/`DB_USER`/`DB_NAME`/`DB_PASSWORD` et les noms de variables d'environnement distincts CakePHP/PDO propres à Passbolt via le mécanisme d'aliasing du socle :

```hcl
db_host_env_var_name     = "DATASOURCES_DEFAULT_HOST"
db_user_env_var_name     = "DATASOURCES_DEFAULT_USERNAME"
db_name_env_var_name     = "DATASOURCES_DEFAULT_DATABASE"
db_password_env_var_name = "DATASOURCES_DEFAULT_PASSWORD"
```

ce qui a été vérifié par rapport au `/passbolt/env.sh` de l'éditeur, qui lit exactement ces noms.

---

## 3. Moteur de base de données {#3-database-engine}

Passbolt exige **MySQL** ; le moteur est fixé à `MYSQL_8_0` et les autres moteurs ne sont pas pris en charge (le schéma CakePHP de Passbolt est exclusif à MySQL). Les deux modules d'application exécutent le script d'initialisation MySQL `db-init.sh` partagé à l'échelle du catalogue (`mysql:8.0-debian`), qui est sécurisé pour les relances (`caching_sha2_password`-safe) — il détecte si un socket Unix Cloud SQL Auth Proxy est disponible et bascule sinon sur TCP via l'IP privée, crée le rôle et la base de données, accorde les privilèges et vérifie que l'utilisateur de l'application peut réellement se connecter avant de terminer.

---

## 4. La paire de clés de serveur GPG et la paire de clés JWT — état auto-cicatrisant et natif de l'éditeur {#4-the-gpg-server-keypair-and-jwt-keypair--self-healing-vendor-native-state}

C'est l'exigence d'infrastructure la plus distinctive de Passbolt dans ce catalogue, et la raison pour laquelle son flux d'amorçage ne ressemble en rien à une application typique de style WordPress/Laravel. Confirmé en lisant le code source `/passbolt/entrypoint.sh` de la véritable image `passbolt/passbolt` :

1. **La paire de clés de serveur GPG.** Le point d'entrée de l'éditeur génère `/etc/passbolt/gpg/serverkey.asc` et `/etc/passbolt/gpg/serverkey_private.asc` chaque fois que **l'une d'elles est manquante**, même si la base de données est remplie. Cela bloquerait l'accès à tout le monde, c'est pourquoi `scripts/server-key.sh` s'exécute en premier, dans l'application et dans le job `admin-bootstrap`. Il restaure les fichiers à partir du trousseau de clés si possible, crée une clé uniquement pour un site sans utilisateurs, et sinon interrompt le démarrage. La vérification propre de l'image trouve alors toujours les deux fichiers.
2. **La paire de clés JWT.** Même modèle d'auto-cicatrisation, sur `/etc/passbolt/jwt`.

Toutes deux sont montées en tant que volumes **séparés et à la portée ciblée** — `storage` sur `/etc/passbolt/gpg`, `jwt` sur `/etc/passbolt/jwt` — et délibérément pas le répertoire `/etc/passbolt` entier, ce qui masquerait les fichiers de configuration/PHP intégrés (`app.php`, `bootstrap.php`, `routes.php`) qui se trouvent directement sous `/etc/passbolt` dans l'image. Il s'agit du même piège de masquage de volume déjà documenté dans ce catalogue pour Cloudreve, où le montage d'un nouveau volume de blocs par-dessus un répertoire contenant à la fois le binaire de l'application et ses données masque le binaire.

```hcl
gcs_volumes = tolist(concat(
  [for v in var.gcs_volumes : { ... }],   # operator-supplied extras
  [
    { name = "storage", mount_path = "/etc/passbolt/gpg", mount_options = [...uid=33...] },
    { name = "jwt",      mount_path = "/etc/passbolt/jwt", mount_options = [...uid=33...] },
  ]
))
```

### Spécifique à GKE : l'UID GCS Fuse doit correspondre à l'utilisateur d'exécution réel {#gke-specific-the-gcs-fuse-uid-must-match-the-actual-runtime-user}

Même si le processus conteneur principal de l'image `passbolt/passbolt` s'exécute en tant que root (pas de directive `USER` dans l'image), la fonction `gpg_gen_key()` du point d'entrée de l'éditeur effectue l'étape d'exportation de clé proprement dite en tant que `su ... www-data` (uid=33/gid=33) — ce qui a été vérifié en lisant `/passbolt/entrypoint.sh`. Le pilote CSI GCS Fuse de GKE, contrairement à l'intégration gcsfuse propre à Cloud Run, n'utilise pas par défaut un montage inscriptible pour un UID non root. Sans substitution explicite, `www-data` obtient `EACCES: permission denied` lors de l'écriture des fichiers de clés GPG/JWT au premier démarrage. Les deux volumes définissent par conséquent :

```hcl
mount_options = [
  "implicit-dirs",
  "stat-cache-ttl=60s",
  "type-cache-ttl=60s",
  "uid=33",
  "gid=33",
  "file-mode=0664",
  "dir-mode=0775",
]
```

C'est la deuxième occurrence confirmée de cette *classe* exacte de bogue trouvée dans ce catalogue le même jour — une fois pour une application Node uid-1000, une fois pour ce cas PHP/`www-data` uid-33. La leçon générale : vérifiez l'UID d'exécution réel du processus qui écrit dans un chemin monté via GCS Fuse, et pas seulement l'UID `USER` déclaré de l'image.

---

## 5. La chaîne de jobs d'initialisation en 2 étapes {#5-the-2-stage-initialization-job-chain}

1. **`db-init`** (`mysql:8.0-debian`, `depends_on_jobs = []`) — le script d'init MySQL partagé à l'échelle du catalogue (voir §3).

2. **`admin-bootstrap`** (`passbolt/passbolt:<version>`, `depends_on_jobs = ["db-init"]`, monte les volumes `storage` et `jwt`) — enregistre le compte administrateur initial. Ce job existe spécifiquement parce que les Cloud Run Jobs et les jobs Kubernetes invoquent le `command`/`args` d'un conteneur **directement**, en contournant entièrement la chaîne `/docker-entrypoint.sh` propre de l'éditeur. Un `cake passbolt register_user` naïf sur un conteneur fraîchement provisionné échoue avec une erreur interne 500, car la paire de clés de serveur GPG (générée normalement pendant la séquence de démarrage propre du point d'entrée de l'éditeur) n'existe pas encore, et le schéma n'a pas non plus été installé.

   Le job reproduit à la place la partie pertinente de la véritable séquence de démarrage de l'éditeur :
   ```bash
   source /passbolt/entrypoint.sh
   source /passbolt/env.sh
   source /passbolt/deprecated_paths.sh

   manage_docker_env
   check_deprecated_paths

   mkdir -p "$passbolt_config/gpg"
   if [ ! -f "$gpg_private_key" ] || [ ! -f "$gpg_public_key" ]; then
     gpg_gen_key
     gpg_import_key
   else
     gpg_import_key
   fi

   if [ ! -f "$ssl_key" ] && [ ! -L "$ssl_key" ] && [ ! -f "$ssl_cert" ] && [ ! -L "$ssl_cert" ]; then
     gen_ssl_cert
   fi

   install    # also handles JWT key generation and schema install/migrate

   su -c '/usr/share/php/passbolt/bin/cake passbolt register_user \
     -u "<admin_email>" -f "<admin_first_name>" -l "<admin_last_name>" -r admin' \
     -s /bin/bash www-data
   ```

   Chaque étape est confirmée par rapport au véritable code source `/passbolt/entrypoint.sh` de l'éditeur, et non devinée. Le job est idempotent — `gpg_gen_key`/`install()` ne font rien si les clés et le schéma existent déjà suite à une exécution précédente. Fait crucial, `register_user` est exécuté **sans** le drapeau `-q`/quiet, de sorte que l'URL de configuration à usage unique (`https://<host>/setup/start/<user-id>/<token>`) est affichée sur la sortie standard (stdout) et atterrit dans Cloud Logging.

---

## 6. Secrets — la seule sortie de secrets véritablement vide de ce catalogue {#6-secrets--the-one-genuinely-empty-secrets-output-in-this-catalog}

```hcl
output "secret_ids"    { value = {} }
output "secret_values" { value = {} }
```

Le modèle de sécurité de Passbolt exige que le **client** — une extension de navigateur — génère sa propre paire de clés GPG et son mot de passe maître localement lors de la configuration. Il n'y a pas de mot de passe côté serveur que Terraform doit initialiser, ni de clé de chiffrement d'application analogue à une clé de chiffrement Laravel `APP_KEY` ou à des sels WordPress. Les deux éléments d'état cryptographique côté serveur qui *existent* (la paire de clés de serveur GPG et la paire de clés JWT) sont générés automatiquement par le point d'entrée de l'éditeur au premier démarrage, et non par Terraform — voir §4.

Cela rend le flux d'amorçage du point de vue de l'opérateur véritablement différent de presque tous les autres modules d'application de ce catalogue : il n'y a aucun identifiant à récupérer dans Secret Manager après le déploiement. Le seul artefact du job `admin-bootstrap` est l'URL de configuration à usage unique affichée dans les logs.

---

## 7. Variables d'environnement {#7-environment-variables}

Configuration statique définie dans `config.environment_variables` :

| Nom | Valeur |
|---|---|
| `HTTPS` | `"on"` — toujours défini. Voir §Overview dans les guides de plateforme pour en comprendre la raison. |
| `APP_FULL_BASE_URL` | `var.service_url`, uniquement lorsqu'il n'est pas vide. |

---

## 8. Buckets de stockage {#8-storage-buckets}

| Bucket (`name_suffix`) | Chemin de montage | Rôle |
|---|---|---|
| `storage` | `/etc/passbolt/gpg` | Paire de clés de serveur GPG générée automatiquement |
| `jwt` | `/etc/passbolt/jwt` | Paire de clés JWT générée automatiquement |

Tous deux ont la classe de stockage `STANDARD`, `force_destroy = true`, `public_access_prevention = "enforced"`.

---

## 9. Sorties {#9-outputs}

| Sortie | Description |
|---|---|
| `config` | Objet de configuration d'application complet pour le module de socle |
| `secret_ids` | `{}` — toujours vide. |
| `secret_values` | `{}` — toujours vide (sensible). |
| `storage_buckets` | `[{ name_suffix = "storage", ... }, { name_suffix = "jwt", ... }]` |
| `path` | Chemin du module (utilisé pour résoudre `scripts_dir`) |

---

Pour les détails de déploiement spécifiques à la plateforme, les valeurs par défaut et les regroupements de variables, consultez [Passbolt_CloudRun](Passbolt_CloudRun.md) et [Passbolt_GKE](Passbolt_GKE.md).

## Guides associés {#related-guides}

- [Passbolt sur Google Cloud Run](Passbolt_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Passbolt sur GKE Autopilot](Passbolt_GKE.md) — cette configuration déployée sur GKE.
