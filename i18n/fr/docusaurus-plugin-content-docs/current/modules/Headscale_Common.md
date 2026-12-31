---
title: "Headscale Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Headscale — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Headscale_Common.md @ 2ea88681 sha256:3352e398ec95 -->

# Headscale Common — Configuration d'application partagée {#headscale-common--shared-application-configuration}

`Headscale_Common` est la **couche application partagée** pour Headscale. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à Headscale sur laquelle s'appuient [Headscale_GKE](Headscale_GKE.md) et [Headscale_CloudRun](Headscale_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle n'a pas ses propres entrées d'UI de déploiement — mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Headscale, consultez les guides de plateforme ([Headscale_GKE](Headscale_GKE.md), [Headscale_CloudRun](Headscale_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Headscale_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Encapsule `headscale/headscale:<version>-debug` (une base construite via `ko`) avec un fichier `config.yaml` figé et un point d'entrée ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe `database_type = "NONE"` — Headscale repose entièrement sur SQLite intégré | §Database dans les guides de plateforme |
| Stockage | Déclare le compartiment GCS `storage` et le point de montage `/var/lib/headscale`, que chaque variante désactive lorsqu'elle fournit son propre stockage (NFS sur Cloud Run, un PVC bloc sur GKE) | Sortie `storage_buckets` |
| Application d'instance unique | Intègre en dur `max_instance_count = 1` dans l'élément assemblé `config` — la valeur de la variable de l'appelant n'est jamais lue | Runtime & Scaling dans les guides de plateforme |
| Configuration principale | Fichiers figés `config.yaml` : backend SQLite, DERP intégré désactivé, MagicDNS désactivé, les champs `noise.private_key_path`/`dns` requis par Headscale 0.26.1 | Application behaviour dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/health` | §Observability dans les guides de plateforme |
| Secrets | Aucun — `secret_ids`/`secret_values` sont tous deux des tables vides | s. o. |

---

## 2. Pas de secrets au niveau de l'application {#2-no-application-level-secrets}

Contrairement à la plupart des modules Common de ce catalogue, `Headscale_Common` ne génère **aucun secret**. Il n'y a pas de mot de passe administrateur, de jeton API ou de clé de chiffrement à gérer — Headscale n'a pas de connexion Web intégrée ni de magasin de justificatifs d'identité au niveau de l'application. `secret_ids` et `secret_values` sont tous deux des tables vides, transmises telles quelles par les deux modules d'application.

---

## 3. Moteur de base de données — SQLite intégré uniquement {#3-database-engine--embedded-sqlite-only}

`database_type = "NONE"` est fixé par `Headscale_Common` ; aucun autre backend de base de données n'est pris en charge par ce module. Headscale conserve l'intégralité de son état persistant dans un seul fichier SQLite :

```
/var/lib/headscale/db.sqlite              # + -wal / -shm sidecars when WAL mode is on
/var/lib/headscale/noise_private.key      # Noise protocol (Tailscale v2) key, auto-generated
```

Il n'y a pas de job d'initialisation de base de données séparé — Headscale crée et migre son propre schéma automatiquement au premier démarrage, de la même manière qu'il le ferait sur un déploiement sur machine nue (bare-metal) ou VM.

---

## 4. Image de conteneur — base personnalisée construite par `ko` avec un wrapper léger {#4-container-image--custom-ko-built-base-with-a-thin-wrapper}

Contrairement aux applications qui déploient directement une image officielle, `Headscale_Common` définit `image_source = "custom"` et déploie un wrapper léger `Dockerfile` :

```dockerfile
ARG HEADSCALE_VERSION=0.26.1
FROM headscale/headscale:${HEADSCALE_VERSION}-debug

COPY config.yaml /etc/headscale/config.yaml
COPY entrypoint.sh /entrypoint.sh

EXPOSE 8080

ENTRYPOINT ["/busybox/busybox", "sh", "/entrypoint.sh"]
```

`HEADSCALE_VERSION` résout vers la version épinglée `0.26.1` lorsque `application_version = "latest"` est défini — le propre ARG de build du Dockerfile, distinct du paramètre générique `APP_VERSION` injecté par le socle (qui forcerait sinon le tag vers l'élément inexistant `headscale:latest-debug`).

**Deux pièges réels confirmés en conditions réelles lors de la construction de cette image — détectés via des tests Docker locaux avant même de toucher au cloud, ce qui constitue en soi une méthodologie validée qu'il convient de répéter pour les futurs modules de build personnalisé :**

1. **Le tag `-debug` a été choisi pour son busybox intégré, mais ce busybox n'est toujours pas sur `PATH` en tant que `/bin/sh`.** Confirmé en conditions réelles : `docker run --entrypoint /bin/sh <image>` échoue avec l'erreur "no such file or directory". Une étape de build `RUN chmod +x` et un point d'entrée avec shebang `#!/bin/sh` échouent tous les deux pour la même raison. La solution : invoquer directement le binaire `/busybox/busybox` de l'image — confirmé via `file` comme étant véritablement lié statiquement (contrairement à d'autres images de base minimales ailleurs dans ce catalogue qui nécessitent un busybox greffé de l'extérieur) — via `ENTRYPOINT ["/busybox/busybox", "sh", "/entrypoint.sh"]`. Aucun `chmod` n'est nécessaire, car busybox interprète le chemin du script comme un argument plutôt que de l'exécuter en tant que fichier.
2. **Le véritable binaire Headscale se trouve à `/ko-app/headscale`, et non à `/usr/bin/headscale`.** L'image en amont est construite avec l'outil `ko` de Google, qui utilise sa propre convention de placement de binaire plutôt qu'une instruction `COPY` de Dockerfile conventionnelle. `entrypoint.sh` exécute directement `/ko-app/headscale serve`.

---

## 5. Configuration figée — deux champs requis par la version 0.26.1 que la documentation en amont ne rend pas évidents {#5-baked-configuration--two-fields-0261-requires-that-upstream-docs-dont-make-obvious}

`scripts/config.yaml` est figé dans l'image au moment du build. Seuls `server_url`/`listen_addr` varient véritablement selon le déploiement, et tous deux sont surchargés à l'exécution via les variables d'environnement `HEADSCALE_SERVER_URL`/`HEADSCALE_LISTEN_ADDR` (Headscale repose sur Viper, qui lie automatiquement les variables d'environnement en majuscules/underscores aux clés de configuration équivalentes). Deux champs ont dû être ajoutés au-delà d'une lecture naïve de la documentation de Headscale, tous deux découverts lors de tests locaux :

- **`noise.private_key_path: /var/lib/headscale/noise_private.key`** — requis par le protocole Tailscale v2 Noise. Une clé manquante est normalement auto-générée, mais Headscale 0.26+ échoue complètement lors de la validation de la configuration ("headscale now requires a new `noise.private_key_path` field") si le champ lui-même est absent du fichier, et pas seulement s'il n'est pas défini.
- **Un bloc `dns:` complet**, avec `magic_dns: false`, `override_local_dns:
  false` et `nameservers.global: [1.1.1.1, 1.0.0.1]` explicites. La documentation en amont indique que `override_local_dns` utilise par défaut `false`, mais la version 0.26.1 échoue à la validation ("`dns.nameservers.global` must be set when `dns.override_local_dns` is true") à moins que le bloc ne soit explicité — la valeur par défaut implicite ne s'est pas comportée comme documenté en pratique.

**MagicDNS est délibérément laissé désactivé.** Son activation nécessite que `dns.base_domain` soit défini et véritablement différent du domaine de `server_url`. Étant donné que `server_url` est injecté par déploiement à l'exécution, un fichier de configuration `base_domain` unique et figé ne peut pas satisfaire de manière fiable cette contrainte pour chaque déploiement. Les clients obtiennent tout de même l'adressage IP Tailscale sans MagicDNS ; les opérateurs qui souhaitent des noms d'hôtes basés sur le DNS peuvent configurer à la fois `base_domain` et `magic_dns=true` via `environment_variables` après le déploiement.

Le relais DERP intégré est également laissé désactivé (`derp.server.enabled: false`, la valeur par défaut en amont) — les clients s'appuient sur l'infrastructure de relais DERP publique de Tailscale pour le relais de données réel lorsqu'une connexion directe pair à pair n'est pas possible, ce qui permet de maintenir ce plan de contrôle strictement en HTTP(S) sans exigence UDP.

---

## 6. Stockage — dépendant de la plateforme, avec une véritable distinction d'intégrité des données {#6-storage--platform-dependent-and-a-genuine-data-integrity-distinction}

La base de données SQLite de Headscale nécessite un véritable verrouillage de fichiers POSIX pour ses fichiers WAL/journal :

- **Cloud Run :** `Headscale_CloudRun` monte le volume **NFS** partagé sur `/var/lib/headscale` (`enable_nfs = true` par défaut) et transmet `enable_gcs_storage_volume = !var.enable_nfs`, de sorte que le montage GCS Fuse n'est utilisé que si NFS est désactivé. GCS Fuse ne peut pas héberger SQLite du tout — il ne fournit ni verrouillage POSIX ni verrouillage en mémoire partagée, et une base de données qui y est écrite est corrompue dès son arrivée alors que `/health` renvoie toujours un succès. NFS fournit le verrouillage POSIX mais pas le mappage en mémoire partagée dont le WAL a besoin, de sorte que la variante Cloud Run définit également `sqlite_write_ahead_log = false` (exporté sous la forme `HEADSCALE_DATABASE_SQLITE_WRITE_AHEAD_LOG`).
- **GKE :** `Headscale_GKE` définit par défaut `stateful_pvc_enabled = true`, montant à la place un véritable PVC de stockage par blocs sur le même chemin. La variable `Headscale_GKE` de `main.tf` définit `enable_gcs_storage_volume = !coalesce(var.stateful_pvc_enabled, false)` lors de l'appel de ce module, de sorte que le PVC et le montage GCS Fuse s'excluent mutuellement — ils ne sont jamais montés deux fois. Le WAL y reste (`sqlite_write_ahead_log = stateful_pvc_enabled`), car un périphérique de blocs le prend en charge.

---

## 7. Instance unique uniquement — codé en dur, et non simplement défini par défaut {#7-single-instance-only--hardcoded-not-merely-defaulted}

La variable `locals.headscale_module.max_instance_count` de `Headscale_Common` est un **littéral `1`**, indépendamment de la valeur portée par la variable `max_instance_count` de l'un ou l'autre module d'application — cette variable est déclarée pour des raisons de mise en miroir des conventions et d'UI, mais sa valeur n'est jamais lue ici. La documentation en amont de Headscale confirme qu'il n'y a pas de prise en charge intégrée de la haute disponibilité / mode actif-actif ("if one goes down, the whole tailnet is unreachable"), et deux processus d'écriture sur le même fichier SQLite le corrompraient quel que soit le backend de stockage. `min_instance_count`, en revanche, **est** transmis depuis l'appelant et prend par défaut la valeur `0` sur les deux plateformes — contrairement aux applications dotées d'une base de données ou d'un index de recherche à préchauffer au démarrage, le fichier SQLite et la clé WireGuard de Headscale permettent des démarrages à froid rapides.

---

## 8. Comportement des sondes de santé {#8-health-probe-behaviour}

Les sondes par défaut ciblent `/health` — un point de terminaison réel et non authentifié exposé par Headscale exactement à cette fin (confirmé en conditions réelles comme renvoyant un code HTTP 200 ainsi que "listening and serving HTTP" dans les journaux de l'application).

| Sonde | Type | Chemin | Délai initial | Période | Seuil d'échec |
|---|---|---|---|---|---|
| Startup | HTTP | `/health` | 15s | 10s | 10 |
| Liveness | HTTP | `/health` | 30s | 30s | 3 |

---

## 9. La configuration initiale est une étape manuelle de l'opérateur post-déploiement {#9-first-run-setup-is-a-manual-post-deploy-operator-step}

Headscale est fourni sans flux d'inscription basé sur le Web et sans compte administrateur par défaut. La création du premier "utilisateur" (espace de noms) et l'émission d'une clé de pré-authentification pour l'enregistrement des nœuds clients s'effectuent toutes deux via la CLI `headscale`, exécutée par rapport au même binaire `/ko-app/headscale` que celui utilisé par le service en cours d'exécution — `headscale users
create <name>` suivi de `headscale preauthkeys create --user <ID>` (`headscale users list` affiche l'ID). Consultez les sections sur le comportement applicatif des guides de plateforme ainsi que les labs pratiques pour connaître la mécanique concrète du shell (`gcloud beta run services ssh`) / `kubectl exec` sur chaque plateforme.

---

Pour la configuration spécifique à Headscale et destinée à l'utilisateur (variables par groupe, sorties et méthodes pour explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Headscale_GKE](Headscale_GKE.md)** et **[Headscale_CloudRun](Headscale_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Headscale sur Google Cloud Run](Headscale_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Headscale sur GKE Autopilot](Headscale_GKE.md) — cette configuration déployée sur GKE.
