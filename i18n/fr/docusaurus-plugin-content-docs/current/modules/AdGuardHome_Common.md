---
title: "AdGuardHome Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module AdGuardHome — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/AdGuardHome_Common.md @ 2ea88681 sha256:19853a432d5e -->

# AdGuardHome Common — Configuration d'application partagée {#adguardhome-common--shared-application-configuration}

`AdGuardHome_Common` est la **couche application partagée** pour AdGuard Home. Elle
n'est pas déployée seule ; elle fournit plutôt la configuration spécifique
à AdGuard Home sur laquelle s'appuient à la fois [AdGuardHome_GKE](AdGuardHome_GKE.md) et
[AdGuardHome_CloudRun](AdGuardHome_CloudRun.md), afin que les deux variantes de
la plateforme se comportent de manière identique là où c'est important. Les
utilisateurs finaux ne configurent jamais cette couche directement — elle ne
comporte aucune saisie d'UI de déploiement qui lui soit propre — mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous
voyez dans la documentation de la plateforme.

> ⚠️ **Remarque de portée CRITIQUE.** La valeur principale d'AdGuard Home
> (blocage des publicités et des traqueurs DNS à l'échelle du réseau) nécessite
> que les clients l'interrogent sur le port 53 (TCP+UDP).
> **Ni Cloud Run ni le modèle de passerelle HTTP(S) standard de GKE utilisé par
> ces modules ne peuvent exposer le port 53 brut.** Cette couche connecte
> uniquement la **console d'administration Web** d'AdGuard Home (port 3000) pour
> la gestion des listes de filtres, des règles et de la configuration des clients.
> L'instance déployée n'est **pas accessible en tant que récurseur DNS public**
> sur l'une ou l'autre plateforme.

Pour l'infrastructure qui provisionne et exécute réellement AdGuard Home, consultez
les guides de plateforme ([AdGuardHome_GKE](AdGuardHome_GKE.md),
[AdGuardHome_CloudRun](AdGuardHome_CloudRun.md)) et les guides de socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par AdGuardHome_Common | Où cela apparaît |
|---|---|---|
| Image de conteneur | Enrobe l'image officielle `adguard/adguardhome` avec un script d'entrypoint personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Pas de base de données externe (`database_type = "NONE"`) — la configuration est un fichier YAML plat | §Database dans les guides de plateforme |
| Stockage persistant | Déclare DEUX buckets Cloud Storage (`conf`, `work`) et les monte via GCS Fuse | Sortie `storage_buckets` ; `gcs_volumes` dans `config` |
| Paramètres principaux | Fixe `container_port = 3000` (le port de la console d'administration Web) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage/vivacité par défaut ciblant `/` | §Observability dans les guides de plateforme |
| Secrets | Un seul — le mot de passe généré de l'administrateur `admin`, stocké dans Secret Manager | Sortie `secret_ids` (`ADGUARD_ADMIN_PASSWORD`) ; sortie `admin_password_secret` du déploiement de la plateforme |

---

## 2. Image de conteneur et entrypoint {#2-container-image-and-entrypoint}

L'image personnalisée (`modules/AdGuardHome_Common/scripts/Dockerfile`) enrobe
`adguard/adguardhome:<version>` avec un entrypoint shell léger
(`adguardhome-entrypoint.sh`) :

- **Garantit que `conf/` et `work/` sont inscriptibles**, en se repliant sur `/tmp` (avec un
  avertissement sonore indiquant que rien n'y survit à un redémarrage) si les montages
  GCS Fuse sont indisponibles pour une raison quelconque — protège contre une
  boucle de crash silencieuse en cas de déploiement mal configuré.
- **Configure un nouveau site avant qu'il ne soit accessible.** Lors du premier démarrage
  d'un nouveau site (pas encore de `AdGuardHome.yaml`), le script finalise la
  configuration d'AdGuard Home sur l'adresse interne du conteneur : nom d'administrateur
  `admin`, le mot de passe généré, port Web 3000, port DNS 53. Personne ne voit d'assistant
  de configuration. Un site qui possède déjà un `AdGuardHome.yaml` n'est jamais modifié.
  Si le dossier de configuration ne peut pas être lu, ou si le site est nouveau et qu'aucun
  mot de passe n'est disponible, le site ne démarre pas.
- **Consigne la limitation de la portée DNS** à chaque démarrage du conteneur, de
  sorte qu'elle soit visible dans Cloud Logging même sans lire cette documentation.
- **Construit explicitement l'invocation complète d'AdGuard Home**
  (`--no-check-update -c <conf>/AdGuardHome.yaml -h 0.0.0.0 -w <work>`) plutôt
  que de s'appuyer sur un `CMD` hérité — déclarer un `ENTRYPOINT` personnalisé
  dans un Dockerfile rejette le `CMD` propre à l'image de base, la convention de ce dépôt
  est donc de faire en sorte que le script d'entrypoint fournisse lui-même la commande complète.

Le tag de base est piloté par un build ARG `ADGUARDHOME_VERSION` spécifique à l'app, et non
par le `APP_VERSION` générique (que le socle injecte dans `build_args` et
qui l'emporterait sinon lors de la fusion). AdGuard Home publie des tags de version semver
standards (pas de combos `latest-<suffix>`), de sorte que `application_version = "latest"`
se résout déjà correctement sur Docker Hub — le repli épinglé (`v1.0.3`)
n'existe que pour qu'un build frais ne dépende jamais silencieusement d'un tag mobile.

Récupérer l'image construite :

```bash
gcloud artifacts docker images list <artifact-repo> --project "$PROJECT" --filter="package~adguardhome"
```

---

## 3. Stockage persistant (pas de bootstrap de base de données) {#3-persistent-storage-no-database-bootstrap}

AdGuard Home n'a pas de base de données externe et ne nécessite aucun job d'initialisation/de schéma de premier déploiement — le `initialization_jobs` de `AdGuardHome_Common` transmet
simplement ce que l'opérateur fournit (vide par défaut). À la place, cette couche
provisionne **deux** buckets Cloud Storage et monte chacun comme un volume GCS Fuse
séparé :

| Bucket (`name_suffix`) | Chemin de montage | Contenu |
|---|---|---|
| `conf` | `/opt/adguardhome/conf` | `AdGuardHome.yaml` — toute la configuration (filtres DNS, clients, serveurs amont, le compte admin), créé au premier démarrage |
| `work` | `/opt/adguardhome/work` | Journal des requêtes et base de données de statistiques |

Deux buckets/montages séparés sont utilisés — plutôt qu'un seul montage à
`/opt/adguardhome` — car ce répertoire parent contient également le binaire
AdGuardHome lui-même ; monter un seul volume GCS Fuse à cet endroit masquerait
le binaire et corrompreit le conteneur (`exec: no such file or directory`), la même
classe de défaillance par masquage de volume documentée pour d'autres applications de ce
catalogue qui co-localisent un binaire et son répertoire de données.

Les deux entrées `gcs_volumes` sont déclarées avec `bucket_name = null`, de sorte que le
socle résout automatiquement le nom réel du bucket en faisant correspondre le
`name` du volume avec le `name_suffix` de la sortie `storage_buckets` — aucune
chaîne de nom de bucket calculée manuellement n'est nécessaire (et aucune ne peut dériver
hors de synchronisation).

Inspecter après le déploiement :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~adguardhome"
gcloud storage cat gs://<conf-bucket>/AdGuardHome.yaml
```

---

## 4. Comportement des sondes de santé {#4-health-probe-behaviour}

Les sondes par défaut ciblent `/` — AdGuard Home n'a pas de point de terminaison
de santé dédié, mais la racine de sa console d'administration répond dès que le site
s'exécute (avec la page de connexion ou le tableau de bord). Les variantes Cloud
Run et GKE utilisent toutes deux par défaut une sonde de démarrage et de vivacité HTTP `GET /`.

---

## 5. Ce que cette couche ne fournit délibérément PAS {#5-what-this-layer-deliberately-does-not-provide}

- **Pas d'exposition du port DNS.** Cette couche n'essaie pas de configurer le port 53 —
  consultez la remarque de portée en haut de ce document. Un `Service type=LoadBalancer` L4 brut
  pour le port 53 est possible en principe sur GKE
  (contrairement à Cloud Run, qui ne le peut pas du tout) mais est hors scope pour cette
  première version.
- **Pas d'autres secrets.** Le seul secret est le mot de passe généré de l'administrateur
  `admin` (voir §2). Aucun jeton d'API ni clé de chiffrement n'est
  généré ou injecté. AdGuard Home conserve le compte administrateur dans sa propre
  configuration YAML sur le volume persistant `conf`.
- **Pas de Redis, pas de file d'attente, pas de processus worker.** AdGuard Home est
  un binaire statique unique ; `enable_redis` n'a aucun effet pour cette application.

---

Pour la configuration spécifique à AdGuard Home et orientée utilisateur (variables par groupe,
sorties, et comment explorer chaque service depuis la console et la CLI), consultez
les guides de plateforme : **[AdGuardHome_GKE](AdGuardHome_GKE.md)** et
**[AdGuardHome_CloudRun](AdGuardHome_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [AdGuard Home sur Google Cloud Run](AdGuardHome_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [AdGuard Home sur GKE Autopilot](AdGuardHome_GKE.md) — cette configuration déployée sur GKE.
