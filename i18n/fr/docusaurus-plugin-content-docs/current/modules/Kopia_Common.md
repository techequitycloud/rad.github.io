---
title: "Kopia Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Kopia — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Kopia_Common.md @ 2ea88681 sha256:dad09bcbe4e0 -->

# Kopia Common — Configuration d'application partagée {#kopia-common--shared-application-configuration}

`Kopia_Common` est la **couche application partagée** pour Kopia. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Kopia sur laquelle [Kopia_GKE](Kopia_GKE.md) s'appuie. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'UI de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

**GKE uniquement.** Le protocole de sauvegarde client-serveur de Kopia est exclusivement **gRPC** — confirmé par le code source (`repo/open.go`, qui appelle toujours `openGRPCAPIRepository()`, sans solution de repli REST) —, et gRPC n'obtient un véritable HTTP/2 que lorsque le propre serveur de Kopia le négocie via **TLS+ALPN**. Le mode `--insecure` en clair de Kopia est un simple `net/http` `Server.Serve()` sans encapsulation h2c (confirmé par `cli/command_server_start.go`), de sorte qu'il ne peut utiliser que HTTP/1.1 sans TLS. Le GFE de Cloud Run termine toujours le HTTPS public à sa propre périphérie et ne peut jamais transmettre un flux TLS terminé par le conteneur jusqu'au conteneur — par conséquent, le TLS propre de Kopia, qui est le seul moyen d'obtenir un véritable HTTP/2, y est structurellement inaccessible. Une variante `Kopia_CloudRun` a été construite, déployée et testée en production : l'API de contrôle REST fonctionnait correctement sur du HTTP/1.1 en clair, mais chaque session de snapshot réelle échouait avec une erreur de protocole gRPC indépendamment de `container_protocol = h2c`. Elle a été supprimée — impossible à corriger architecturalement au niveau du module, le même type d'écart de plateforme que les variantes Cloud Run supprimées de RocketChat et LobeChat (voir la section "Common + GKE only" du fichier CLAUDE.md). Le Service `LoadBalancer` de niveau 4 (L4) en clair de GKE transmet le TCP brut directement sans périphérie de terminaison HTTP propre, de sorte que le certificat auto-signé de Kopia atteint directement le client et que gRPC fonctionne de bout en bout — vérifié en production avec un aller-retour `kopia snapshot create` / `kopia snapshot list` réel.

Pour l'infrastructure qui provisionne et exécute réellement Kopia, consultez le guide de plateforme [Kopia_GKE](Kopia_GKE.md) et les guides de socle ([App_GKE](App_GKE.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Kopia_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Wrapper léger `FROM kopia/kopia:${KOPIA_VERSION}` (Docker Hub) plus un point d'entrée cloud personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Datastore | Corrige `database_type = "NONE"` — pas de Cloud SQL. Le dépôt de Kopia réside nativement dans le bucket Cloud Storage, et non sur un montage de système de fichiers | §Storage dans le guide de plateforme |
| Deux secrets indépendants | Génère `ADMIN_PASSWORD` (connexion au serveur) et `REPO_PASSWORD` (clé de chiffrement du contenu du dépôt) dans **Secret Manager** | Injecté automatiquement ; récupération via Secret Manager (voir ci-dessous) |
| TLS | Le certificat auto-signé de Kopia est généré une seule fois et persisté à l'emplacement `/var/lib/kopia/tls/` entre les redémarrages | §TLS dans le guide de plateforme |
| Stockage d'objets | Déclare le bucket **Cloud Storage** `storage`, utilisé à la fois pour le dépôt natif ET pour le certificat TLS persisté | Sortie `storage_buckets` |
| Paramètres de base | Corrige `container_port = 51515`, mise à l'échelle à un seul serveur (`max_instance_count = 1`), mise à l'échelle à zéro (`min_instance_count = 0`) | Comportement de l'application dans le guide de plateforme |
| Contrôles de santé | Fournit des sondes de démarrage / de vivacité TCP uniquement sur le port `51515` (Kopia n'a pas de point de terminaison HTTP non authentifié) | §Observability dans le guide de plateforme |

---

## 2. Deux secrets indépendants dans Secret Manager {#2-two-independent-secrets-in-secret-manager}

Kopia est livré **sans aucun identifiant intégré**. Deux secrets sont générés automatiquement et stockés dans Secret Manager, avec des caractéristiques de rotation très différentes :

| Secret | Variable d'env. | Contenu | Rotation |
|---|---|---|---|
| `secret-<prefix>-admin-password` (voir la note) | `ADMIN_PASSWORD` | Mot de passe aléatoire de 24 caractères. La connexion HTTP Basic Auth de l'administrateur du serveur — protège l'interface Web **et** l'API de contrôle séparée (`KOPIA_SERVER_PASSWORD` / `KOPIA_SERVER_CONTROL_PASSWORD`) | Rotation possible à tout moment en toute sécurité |
| `secret-<prefix>-repo-password` (voir la note) | `REPO_PASSWORD` | Mot de passe aléatoire de 32 caractères. Le mot de passe de chiffrement du contenu du dépôt (`KOPIA_PASSWORD`) — dérive la clé qui déchiffre **chaque snapshot jamais écrit** | **À définir une seule fois, lors du premier apply. Ne jamais faire tourner indépendamment du contenu réel du dépôt — il n'existe aucun chemin de rechiffrement pris en charge, et le faire rendrait chaque snapshot existant définitivement orphelin.** |

**Les noms.** Avec le `application_name` par défaut (`kopia`), `<prefix>` est le préfixe du locataire. Avec tout autre nom, il s'agit du préfixe du locataire, d'un tiret et du nom de l'application, de sorte que deux sites Kopia d'un même locataire ne partagent pas leurs secrets. La sortie `data_key_secrets` donne le nom exact du secret du mot de passe du dépôt.

Récupérez l'un ou l'autre secret après le déploiement :

```bash
gcloud secrets list --project "$PROJECT" --filter="name~admin-password OR name~repo-password"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

`enable_auto_password_rotation` cible toujours uniquement un mot de passe utilisateur Cloud SQL géré par le socle (soumis à `database_type != "NONE"`, et Kopia corrige `database_type = "NONE"`), il ne peut donc structurellement pas toucher `REPO_PASSWORD` — mais une rotation manuelle ou hors bande reste possible et doit être évitée.

**`ADMIN_PASSWORD` seul n'autorise pas une session de snapshot client** — voir la section 4 ci-dessous pour le troisième mécanisme, non évident, par lequel un véritable client CLI `kopia` s'authentifie réellement.

---

## 3. Image de conteneur et point d'entrée {#3-container-image-and-entrypoint}

L'image personnalisée enveloppe `kopia/kopia:<version>` (l'image officielle de Docker Hub) avec un point d'entrée shell léger (`entrypoint.sh`) :

- **ARG de version spécifique à l'application.** Le Dockerfile lit `KOPIA_VERSION` — *et non* le paramètre générique `APP_VERSION` injecté par le socle (ce qui forcerait le tag à `latest`, et non à un véritable tag Docker Hub). `application_version = "latest"` se résout sur le `KOPIA_VERSION=0.23.1` épinglé.
- **S'exécute en tant que root**, conformément à l'image amont (`FROM ubuntu:jammy`, pas d'utilisateur non-root dédié).
- **`KOPIA_CHECK_FOR_UPDATES=false`** évite un appel réseau inutile au démarrage — l'image elle-même est ce dont la version est épinglée.
- **Se connecte au dépôt (ou le crée) basé sur GCS** à chaque démarrage :
  ```bash
  kopia repository connect gcs --bucket="$KOPIA_GCS_BUCKET" --prefix="repository/"
  # falls back to:
  kopia repository create gcs --bucket="$KOPIA_GCS_BUCKET" --prefix="repository/"
  ```
- **Provisionne l'utilisateur du serveur stocké dans le dépôt + les ACL** — voir la section 4.
- **Génère (une fois) ou réutilise le certificat TLS auto-signé** — voir la section 5.
- **Lance `kopia server start`** comme `exec` final.

---

## 4. Le troisième mécanisme — un utilisateur stocké dans le dépôt + des ACL {#4-the-third-mechanism--a-repository-stored-user--acls}

`KOPIA_SERVER_USERNAME`/`KOPIA_SERVER_PASSWORD` (provenant de `ADMIN_PASSWORD`) protègent uniquement la couche HTTP Basic Auth du serveur — l'interface Web et l'API de contrôle séparée. Ils n'autorisent **pas** par eux-mêmes la session gRPC réelle de poussée/tirage de snapshot d'un client CLI `kopia` distant (confirmé en production : la connexion avec ces identifiants exacts sous une identité client arbitraire renvoie toujours `PermissionDenied: access
denied`). Une session client réelle nécessite en outre :

1. **Un compte utilisateur stocké dans le dépôt** — `kopia server users add/set <user>@<host>`, vérifié par rapport à l'identité qui se connecte.
2. **Une ACL accordant l'accès à cet utilisateur** — `kopia server acl enable` installe la propre politique par défaut de Kopia : tout `user@host` authentifié obtient un accès complet en lecture/écriture sur les snapshots de son propre nom d'hôte.

Le point d'entrée exécute les deux commandes directement sur le dépôt (et non sur l'API HTTP) et **avant** `kopia server start`, de sorte que le serveur prend en compte l'état actuel lors de son chargement initial — aucun délai de mise en cache. Les deux commandes génèrent une erreur lors d'une seconde exécution (l'idempotence n'est pas intégrée dans la CLI), de sorte qu'une solution de repli de type ajout-ou-définition / activation-ou-passage rend cette étape auto-cicatrisante à chaque démarrage :

```
SERVER_USER="${ADMIN_USERNAME}@kopia"
kopia server users add "${SERVER_USER}" --user-password="${REPO_PASSWORD}"   # or `set` if it already exists
kopia server acl enable                                                       # or skip if already enabled
```

**CRITIQUE ET CONTRE-INTUITIF — confirmé par le code source** (`cli/command_repository_connect_server.go` + `internal/server/grpc_session.go`) :
`kopia repository connect server` n'a **aucun indicateur distinct de mot de passe utilisateur pour le serveur**. Sa seule entrée de mot de passe (`-p` / `KOPIA_PASSWORD`) est envoyée telle quelle comme identifiant de session gRPC, vérifiée par `authenticateGRPCSession()` par rapport au mot de passe de l'utilisateur stocké dans le dépôt. C'est pourquoi l'utilisateur du dépôt ci-dessus est provisionné avec `REPO_PASSWORD`, et **non** `ADMIN_PASSWORD` — un client réel s'authentifie avec `--password=$REPO_PASSWORD` (dont il a de toute façon besoin pour déchiffrer le contenu) et cette même valeur sert également d'identifiant de session :

```bash
kopia repository connect server \
  --url=https://<external-ip>:<service-port> \
  --server-cert-fingerprint=<sha256-fingerprint> \
  --password=<REPO_PASSWORD> \
  --override-username=admin --override-hostname=kopia
```

`--password=<ADMIN_PASSWORD>` semble plausible ici — c'est *effectivement* l'identifiant avec lequel l'opérateur "se connecte" conceptuellement — mais échoue à chaque session avec `PermissionDenied: access denied`, ce qui a été confirmé en production.

---

## 5. TLS — généré une fois, réutilisé pour toujours {#5-tls--generated-once-reused-forever}

Le Service `LoadBalancer` de niveau 4 (L4) en clair de GKE transmet le TCP brut directement sans périphérie de terminaison HTTP propre (contrairement au GFE de Cloud Run), de sorte que Kopia doit terminer le TLS lui-même — ce qui est également le seul moyen d'obtenir un véritable HTTP/2 pour sa session gRPC (voir l'introduction ci-dessus). Le point d'entrée génère un certificat auto-signé **une seule fois**, au premier démarrage, et le persiste à l'emplacement `/var/lib/kopia/tls/{cert,key}.pem` (un chemin monté via GCS FUSE — voir la section 6) :

- **Premier démarrage :** aucun fichier de certificat persisté n'existe → `kopia server start
  --tls-generate-cert --tls-cert-file=... --tls-key-file=...`. L'empreinte SHA256 que chaque client distant doit épingler (`kopia repository connect server --server-cert-fingerprint=...`) s'affiche **une seule fois**, dans stderr, au moment précis de la génération.
- **Chaque démarrage suivant :** les fichiers de certificat persistés sont trouvés → `kopia server
  start --tls-cert-file=... --tls-key-file=...` **sans** `--tls-generate-cert` — Kopia lui-même refuse de se régénérer par rapport à un fichier de certificat existant (confirmé par `maybeGenerateTLS()` de `cli/command_server_tls.go`), et une régénération à chaque redémarrage forcerait chaque client distant à ré-approuver une nouvelle empreinte.

Récupérez ou recalculez l'empreinte à tout moment (GKE offre un véritable accès shell, contrairement à Cloud Run) :

```bash
# From the pod's first-boot logs:
kubectl logs <pod> -c kopia | grep -A2 -i fingerprint

# Recompute directly, any time:
kubectl exec <pod> -c kopia -- openssl x509 -in /var/lib/kopia/tls/cert.pem -noout -fingerprint -sha256
```

---

## 6. Stockage d'objets — un bucket, deux rôles indépendants {#6-object-storage--one-bucket-two-independent-roles}

Un seul bucket GCS `storage` est déclaré ici et provisionné par le socle, servant **simultanément deux rôles complètement séparés et sans collision** :

| Rôle | Chemin d'accès | Préfixe d'objet | Objectif |
|---|---|---|---|
| Données du dépôt | Propre client API GCS natif de Kopia (authentifié par ADC), et **non** un montage de système de fichiers | `repository/` | Chaque bloc de snapshot chiffré et dédupliqué que Kopia a jamais écrit |
| Persistance du certificat TLS | Montage GCS FUSE à l'emplacement `/var/lib/kopia` | `tls/` | La paire `cert.pem`/`key.pem` auto-signée, persistée entre les redémarrages de pods |

Les deux rôles n'interfèrent jamais : le dépôt est consulté exclusivement par l'intermédiaire du propre client SDK GCS de Kopia au préfixe `repository/`, tandis que le montage FUSE, petit et à faible trafic, ne touche jamais qu'au préfixe `tls/`. Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
gcloud storage ls -r gs://<storage-bucket>/repository/ | head    # native repository data
gcloud storage ls gs://<storage-bucket>/tls/                     # persisted TLS cert
```

`enable_gcs_storage_volume` (par défaut `true`) contrôle le montage FUSE et est défini sur `false` automatiquement par `Kopia_GKE` lorsque `stateful_pvc_enabled = true`, afin d'éviter un double montage sur le même chemin — bien qu'un PVC **ne soit pas recommandé** pour ce module (consultez le [guide Kopia_GKE](Kopia_GKE.md)).

---

## 7. Serveur unique, compatible avec la mise à l'échelle à zéro {#7-single-server-scale-to-zero-safe}

`max_instance_count` doit rester à **1** — la propre maintenance du dépôt de Kopia (GC/compactage) suppose qu'un seul serveur possède le dépôt à un moment donné ; des serveurs simultanés se concurrenceraient lors de leurs exécutions de maintenance. `min_instance_count` est défini par défaut sur **0** (mise à l'échelle à zéro) — le dépôt de Kopia réside nativement dans Cloud Storage, et non sur un volume local à l'instance, de sorte qu'un démarrage à froid se contente de se reconnecter (et, uniquement lors du tout premier démarrage, de régénérer le certificat TLS).

---

## 8. Comportement des sondes de santé {#8-health-probe-behaviour}

Les sondes par défaut sont **TCP**, et non HTTP, sur le port `51515` :

- **Sonde de démarrage (startup)** — TCP, délai initial de 15 secondes, période de 10 secondes, fenêtre de 10 essais.
- **Sonde de vivacité (liveness)** — TCP, délai initial de 30 secondes, période de 30 secondes, fenêtre de 3 essais.

Chaque point de terminaison de l'API du serveur Kopia nécessite une authentification — confirmé par le code source, il n'y a pas de route de santé/ping non authentifiée — de sorte qu'une sonde de chemin HTTP renvoie toujours une erreur 401 et que le pod ne deviendrait jamais Ready bien que le serveur ait démarré correctement. Une sonde TCP sur le port d'écoute est véritablement précise : au moment où `kopia server start` lie le port, l'étape de connexion ou de création du dépôt a déjà réussi.

---

Pour la configuration spécifique à Kopia et destinée à l'utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la Console et la CLI), consultez le guide de plateforme : **[Kopia_GKE](Kopia_GKE.md)**. Il n'y a pas de `Kopia_CloudRun` — consultez la note au début de ce guide pour comprendre pourquoi Cloud Run ne peut pas prendre en charge le protocole de snapshot gRPC de Kopia.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Kopia sur GKE Autopilot](Kopia_GKE.md) — cette configuration déployée sur GKE.
