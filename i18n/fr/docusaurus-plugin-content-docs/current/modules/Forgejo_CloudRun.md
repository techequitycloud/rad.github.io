---
title: "Forgejo on Google Cloud Run"
description: "Référence de configuration pour déployer Forgejo sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et opérations."
---
<!-- translated-from: docs/modules/Forgejo_CloudRun.md @ 3ab7d334 sha256:5bd529225a78 -->

# Forgejo on Google Cloud Run {#forgejo-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Forgejo_CloudRun.png" alt="Forgejo on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Forgejo est un service Git auto-hébergé, léger et géré par la communauté — un fork de
Gitea — offrant l'hébergement de référentiels, le suivi des tickets, les pull requests, un runner
CI/CD (Actions) intégré, la revue de code et un registre de paquets à partir d'un seul binaire Go.
Ce module déploie Forgejo sur **Cloud Run v2** au-dessus du socle
[App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Forgejo et sur la manière de les explorer
et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les
mécaniques communes à toutes les applications Cloud Run — identité de service, entrée et
équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —
veuillez vous référer au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que Forgejo coûte sur RAD, et comparaison {#what-forgejo-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud dont vous êtes propriétaire, Forgejo sur le module Cloud Run de RAD coûte environ 84 $ par mois, plus 11 $ une fois par déploiement et sans licence par utilisateur.** GKE Autopilot constitue l'alternative pour les charges de travail qui doivent rester opérationnelles en continu ou s'exécuter aux côtés d'autres applications Kubernetes ; consultez le [guide GKE](Forgejo_GKE.md), environ 143 $ par mois. Forgejo est une forge Git auto-hébergée et légère, fork communautaire de Gitea, avec hébergement de référentiels, tickets, pull requests et un runner Actions intégré. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD pour vous, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en permanence — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, et non les 201 $ par mois nécessaires pour le maintenir actif en continu. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou d'échec de build, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **84 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé en crédits chaque heure ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ au prix de la recharge) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des barrières de sécurité, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimal acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exempt des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; une seconde application n'ajoute donc pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, tarifs publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 2 Go, mise à l'échelle à zéro | 13 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 84 $** |


### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé d'offre commerciale gérée / SaaS spécifique pour Forgejo au 8 octobre 2026, la comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU/4Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean Droplet 2 vCPU/4Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU/8Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, Cloud Run, votre propre projet** | **84 $**, plus 11 $ une fois | L'automatisation de RAD, dans votre projet |
| RAD, GKE Autopilot | environ 143 $ ; consultez le [guide GKE Autopilot](Forgejo_GKE.md) | RAD |

L'empreinte propre de Forgejo ici (1 vCPU / 2 Go) est plus légère que cette machine de référence ; un palier plus petit et moins cher provenant des mêmes fournisseurs ferait également l'affaire.

- **RAD n'est généralement pas moins cher en espèces qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; Cloud SQL géré par RAD (où cette application utilise une base de données), Secret Manager et la surveillance couvrent ces aspects à la place.
- **Forgejo est une forge Git auto-hébergée et légère, fork communautaire de Gitea, avec hébergement de référentiels, tickets, pull requests et un runner Actions intégré.** Cela détermine quelle colonne importe le plus : un fonctionnement prévisible et sans intervention vaut plus pour la plupart des équipes exécutant ce type d'outil que de gratter quelques dollars sur la facture mensuelle.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Forgejo s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va au-delà de la réduction de la mise à l'échelle : **supprimer l'intégralité du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un déploiement dont vous n'avez besoin que de manière occasionnelle — préparation à une certification, démonstration, besoin saisonnier — que de le faire tourner en permanence.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est engendré pendant cette attente. Contrairement à la suppression d'un module individuel, cela ne démonte pas Cloud SQL, la VM ou Cloud Run un par un — tout le projet, et tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, non d'un rebuild, et un Update ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle ne coûte donc que quelques dollars, et non les 201 $ par mois nécessaires pour le maintenir actif en continu.** Déployez Forgejo, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que les heures où il a réellement été actif.
- **Ce dont vous avez besoin.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est soumise aux mêmes règles que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier bac à sable (sandbox) utilisé par la plupart des sessions d'étude ou de démo). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive, ou un seau en dehors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à zéro entre les requêtes, de sorte que la plupart de ses propres coûts de calcul s'arrêtent d'eux-mêmes lorsque personne ne l'utilise. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour arrêter de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US). La suppression permet de faire des économies si Forgejo devait autrement rester inutilisé pendant environ 5 jours ou plus dans votre propre projet (environ 2,79 $ US par jour), ou environ 2 jours ou plus dans un projet géré par RAD (67 crédits par jour).
- **Supprimez tout ce que Forgejo utilise.** La majeure partie du coût de fonctionnement provient généralement de la base de données et de toute machine virtuelle partagée de fichiers ou de cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet ne permet d'économiser que la partie calcul propre à cette application.
- **Conservez d'abord les données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient Forgejo dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de prélèvement inattendu. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; tarifs propres à RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de suspension/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Forgejo s'exécute sous la forme d'un unique binaire Go à l'intérieur d'un wrapper de build personnalisé léger posé sur l'image `codeberg.org/forgejo/forgejo` standard : le wrapper ajoute un point d'entrée
de plateforme (`/platform-entrypoint.sh`) qui assemble la connexion à la base de données au
moment de l'exécution, puis délègue au point d'entrée propre à Forgejo sous `s6`. Le déploiement
associe un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Binaire Go sur le port 3000, 1 vCPU / 2 Go par défaut, mise à l'échelle serverless ; `max_instance_count` utilise par défaut `1` |
| Base de données | Cloud SQL for PostgreSQL 15 | Verrouillé en pratique — `db-init.sh` utilise `psql` ; le menu déroulant `database_type` liste MYSQL/NONE comme options, mais elles ne sont pas prises en charge |
| Persistance de fichiers | Cloud Filestore (NFS) | Activé par défaut ; les dépôts, les objets LFS et les pièces jointes résident sous le point de montage NFS (`/mnt/nfs`) |
| Stockage objets | Cloud Storage | Un bucket générique inutilisé suffixé par `data` est provisionné par le socle par défaut — Forgejo lui-même ne stocke rien dans GCS |
| Secrets | Secret Manager | `SECRET_KEY` et `INTERNAL_TOKEN` générés automatiquement, ainsi que le mot de passe de la base de données, tous injectés directement sous forme de variables d'environnement `GITEA__` |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le seul moteur qui fonctionne réellement.** `database_type`
  utilise par défaut `POSTGRES_15` ; le script du job `db-init`
  est entièrement écrit pour `psql`, donc la sélection de MySQL ou `NONE` perturbe la configuration de la base de données même si
  les métadonnées des variables les listent comme options.
- **Cloud SQL est atteint par défaut via TCP en IP privée directe, et non via un socket.**
  `enable_cloudsql_volume = false` par défaut pour ce module (contrairement à de nombreux autres
  modules CloudRun), de sorte que le point d'entrée de la plateforme voit une adresse `DB_HOST` en IP privée et
  définit `GITEA__database__SSL_MODE=require` pour ce saut. Définissez
  `enable_cloudsql_volume = true` pour basculer plutôt vers le socket Unix du Cloud SQL Auth Proxy
  à l'emplacement `/cloudsql/<connection-name>` (`SSL_MODE=disable`).
- **Le NFS est activé par défaut**, monté à l'emplacement `/mnt/nfs`
  (`GITEA__server__APP_DATA_PATH`) — c'est là que persistent les dépôts, les objets Git LFS
  et les pièces jointes. La valeur par défaut propre à ce module surcharge la
  valeur par défaut interne du module `Forgejo_Common` fixée à `/data`.
- **`max_instance_count` est défini par défaut sur `1`.** Combiné au stockage
  de dépôts basé sur NFS et à un rôle Postgres unique, cela évite les conflits d'écritures concurrentes
  sans nécessiter de stratégie de déploiement de type Kubernetes `Recreate` (Cloud Run n'a
  pas de concept équivalent — une nouvelle révision ne reçoit du trafic qu'une fois ses sondes de santé
  validées, et les instances de la révision précédente sont alors drainées).
- **Pas de job de migration séparé.** `GITEA__security__INSTALL_LOCK = "true"` ignore
  l'installateur Web de Forgejo ; l'image `forgejo/forgejo` crée et migre son
  propre schéma au démarrage du conteneur par rapport à la base de données vide que le job `db-init` a
  préparée.
- **`SECRET_KEY` et `INTERNAL_TOKEN` sont générés automatiquement** et stockés dans Secret
  Manager. Sur Cloud Run, il n'y a pas de restriction CRD SecretSync (cela ne
  s'applique qu'à GKE), ils sont donc injectés directement en tant que variables
  d'env `GITEA__security__` — aucune indirection par fichier monté en CSI n'est nécessaire.
- **L'adresse du site est définie pour vous.** Tant que `public_domain` et `public_url` conservent
  leurs valeurs par défaut, le script de démarrage utilise l'adresse du déploiement pour les URL de clonage et
  les liens. Pour un domaine qui vous est propre, définissez les deux ; avec `public_domain` seul, les liens commencent
  par `http://`.
- **Le premier administrateur est créé avant que le site ne soit public.** Sur un site
  ne comportant aucun compte, `scripts/first-admin.sh` crée `admin_username`
  (par défaut `siteadmin`) avec le mot de passe provenant du secret Secret Manager
  se terminant par `-admin-password`. Il ne modifie jamais un compte qui existe déjà. Si les
  comptes ne peuvent pas être lus, le serveur web ne démarre pas.
- **L'inscription est fermée sur un nouveau site** ; un administrateur ajoute des comptes. Un
  site existant conserve son paramètre. L'entrée `registration` décide :
  `auto`, `open` ou `closed`.
  Avec `container_image_source = "prebuilt"`, le script est absent : la première personne
  qui s'inscrit devient administrateur.
- **Redis est provisionné mais pas réellement câblé dans la configuration de Forgejo.**
  `enable_redis = true` par défaut et le socle injecte `REDIS_HOST` /
  `REDIS_PORT` dans le conteneur, mais `Forgejo_Common` ne définit aucune
  variable `GITEA__cache__*` / `GITEA__session__*` / `GITEA__queue__*` pour
  les consommer — Forgejo retombe sur ses valeurs par défaut intégrées de cache/session
  sauf si vous ajoutez ce câblage vous-même via `environment_variables`.
- **Git-over-SSH n'est pas joignable.** Cloud Run n'achemine le trafic HTTP(S) que sur un
  seul port de conteneur (3000, HTTP). Le démon `sshd` interne de Forgejo (également
  supervisé par `s6`, selon le Dockerfile) n'a aucun accès vers l'extérieur sur
  cette plateforme — utilisez les URL de clonage `https://`, et non `git+ssh://`.
- **Le tag d'image de base est piloté par un ARG de build spécifique à l'application.** L'argument de build
  du Dockerfile est `FORGEJO_VERSION`, et non le générique `APP_VERSION` que le socle
  injecte dans `build_args` (et qui l'emporterait autrement lors de la fusion et
  se résoudrait en `forgejo:latest`). `application_version = "latest"` correspond à la
  version exacte `11.0.16` dans la configuration de `Forgejo_Common`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Forgejo {#a-cloud-run--the-forgejo-service}

Forgejo s'exécute en tant que service Cloud Run v2 qui effectue une mise à l'échelle automatique en fonction de la charge de requêtes, entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des rollouts en toute sécurité.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux logs et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Forgejo stocke toutes les métadonnées de l'application (utilisateurs, dépôts, issues, pull requests, runs Actions) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Par défaut (`enable_cloudsql_volume = false`), le service se connecte via **TCP avec IP privée directe** et `sslmode=require` ; la configuration de `enable_cloudsql_volume = true` bascule à la place sur la socket Unix du Cloud SQL Auth Proxy (`sslmode=disable`). Lors du premier déploiement, un job Cloud Run `db-init` crée le rôle applicatif et la base de données, puis accorde les privilèges sur le schéma. Forgejo crée et migre ensuite son propre schéma au premier démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les flags et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Filestore (NFS) — repository storage {#c-cloud-filestore-nfs--repository-storage}

Les données de dépôt de Forgejo, les objets Git LFS et les pièces jointes résident sur **NFS (Cloud Filestore)**, monté à l'intérieur du conteneur sur `/mnt/nfs` par défaut (`GITEA__server__APP_DATA_PATH`). C'est là que réside tout l'état applicatif durable et non stocké dans la base de données — le système de fichiers du conteneur lui-même est éphémère.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails de découverte et de création de NFS.

### D. Cloud Storage {#d-cloud-storage}

Un bucket **Cloud Storage** générique portant le suffixe `data` est provisionné par défaut par le socle `storage_buckets`, mais Forgejo n'utilise pas GCS pour quoi que ce soit — `Forgejo_Common` renvoie toujours une sortie `storage_buckets` vide. Définissez `create_cloud_storage = false` pour ignorer son provisionnement s'il n'est pas nécessaire.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~data"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### E. Redis (provisioned, not wired) {#e-redis-provisioned-not-wired}

Redis est **activé par défaut** (`enable_redis = true`) ; lorsque `redis_host` est laissé vide, l'IP de la VM du serveur NFS est utilisée comme point de terminaison Redis. Le socle injecte `REDIS_HOST` / `REDIS_PORT` dans le conteneur, mais `Forgejo_Common` ne définit aucune configuration `GITEA__cache__*` / `GITEA__session__*` / `GITEA__queue__*` pour les utiliser réellement — Forgejo s'exécute avec ses valeurs par défaut intégrées de cache, de session et de file d'attente en mémoire, sauf si vous ajoutez vous-même le paramètre `environment_variables` correspondant.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### F. Secret Manager {#f-secret-manager}

Deux secrets Forgejo sont générés automatiquement et stockés dans Secret Manager : `SECRET_KEY` (chiffre les données sensibles telles que la double authentification et les jetons OAuth) et `INTERNAL_TOKEN` (authentifie les appels d'API internes de Forgejo). Le mot de passe de la base de données est le secret géré par le socle, associé à l'alias `GITEA__database__PASSWD` via `db_password_env_var_name` dans `main.tf`. Sur Cloud Run, les trois arrivent directement sous forme de variables d'environnement `GITEA__` — il n'y a pas de restriction de CRD SecretSync (qui ne s'applique qu'à GKE), aucune indirection de fichier monté par CSI n'est donc utilisée.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~forgejo"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### G. Réseau et entrée {#g-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (`ingress_settings = "all"`), ce qui permet un accès public à l'interface web et aux points de terminaison de clone/push Git `https://`. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé. Seul le port HTTP (3000) est exposé par Cloud Run — l'élément `sshd` interne de Forgejo ne peut pas être atteint depuis cette plateforme, les URL de clone `git+ssh://` ne sont donc pas disponibles ; clonez plutôt via `https://`.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

Les logs des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et de Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité et des stratégies d'alerte facultatifs.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Forgejo {#3-forgejo-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job Cloud Run `db-init` exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il attend que Cloud SQL accepte les connexions, crée de manière idempotente (ou renouvelle le mot de passe de) le rôle applicatif avec `CREATEDB`, crée la base de données possédée par ce rôle et accorde tous les privilèges de la base de données et du schéma `public` (PG15+). Aucune extension Postgres n'est installée par le script — les propres migrations de Forgejo créent tout ce dont il a besoin. Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`).
- **Pas de job de migration séparé — la création du schéma a lieu au démarrage du conteneur.** Avec `GITEA__security__INSTALL_LOCK = "true"`, l'assistant d'installation web de Forgejo est ignoré ; le point d'entrée standard `forgejo/forgejo` crée et migre le schéma dans la base de données vide au premier démarrage, et applique d'autres migrations lors des mises à niveau ultérieures de version.
- **Le premier administrateur** est créé par le script de démarrage sur un site ne comportant aucun compte (section 1).
- **Association des variables d'environnement de connexion à la base de données.** Le socle injecte `DB_HOST` (l'IP privée par défaut, ou le répertoire de socket Cloud SQL Auth Proxy lorsque `enable_cloudsql_volume = true` est défini), `DB_NAME`, `DB_USER` et le secret `DB_PASSWORD` (associé à l'alias `GITEA__database__PASSWD`). Comme les références de type Kubernetes `$(VAR)` ne sont pas interpolées par Cloud Run, `/platform-entrypoint.sh` compose `GITEA__database__{HOST,NAME,USER,SSL_MODE}` à l'exécution à partir des valeurs injectées `DB_*`, en se ramifiant selon la forme de `DB_HOST` lui-même (début par `/` → socket, `disable` ; `127.0.0.1`/`localhost` → proxy de bouclage, `disable` ; tout le reste → TCP avec IP privée directe, `require`) — le même point d'entrée fonctionne également sans modification sur la variante GKE.
- **L'instance unique par défaut sécurise les écritures basées sur NFS.** `max_instance_count` a pour valeur par défaut `1`, de sorte qu'une seule instance Forgejo s'exécute à la fois sur les données de dépôt NFS partagées et sur la base de données Postgres. L'augmentation de cette valeur n'a pas été testée par ce module pour garantir l'exactitude des écritures Git concurrentes — traitez-la avec la même prudence que toute charge de travail sur système de fichiers partagé.
- **Chemin de santé.** Les deux sondes sont de type **HTTP** `GET /api/healthz`, ce que Forgejo sert sans authentification une fois les migrations de la base de données terminées : sonde de démarrage `initial_delay_seconds=30`, `timeout_seconds=5`, `period_seconds=20`, `failure_threshold=10` ; sonde de vivacité (liveness) `initial_delay_seconds=15`, `timeout_seconds=5`, `period_seconds=30`, `failure_threshold=3`.
- **Inspection de l'exécution du job et de la configuration en cours :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <db-init-job-name> --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | tr ';' '\n' | grep GITEA__
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Forgejo sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(required)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `forgejo` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `display_name` | `Forgejo` | Nom lisible affiché dans la console. |
| `description` | `Forgejo - Self-hosted Git service and source-code hosting` | Description du service. |
| `application_version` | `11.0.16` | Version de Forgejo à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `11.0.16`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que `11` suit chaque nouvelle version sans test et n'est pas recommandé. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Compile le wrapper léger `FROM codeberg.org/forgejo/forgejo:${FORGEJO_VERSION}`. `prebuilt` ne fonctionnera pas sur Cloud Run — pas d'interpolation de variables d'environnement `$(VAR)`. |
| `container_port` | `3000` | Port HTTP de Forgejo ; définit également `GITEA__server__HTTP_PORT`. |
| `cpu_limit` | `1000m` | 1 vCPU par réplica (minimum pour un fonctionnement fiable). |
| `memory_limit` | `2Gi` | Minimum 512Mi ; 2Gi recommandé pour la production. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes par défaut. Ne définissez `true` que si vous dépendez d'une synchronisation de miroirs planifiée, d'une tâche cron de santé des dépôts ou d'une distribution de webhooks programmée. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro (scale-to-zero). |
| `max_instance_count` | `1` | Maintient une seule instance écrivant sur les données de dépôt NFS partagées et la base de données. |
| `execution_environment` | `gen2` | Requis pour les montages NFS. |
| `timeout_seconds` | `300` | Durée maximale d'une requête (0 à 3,600 secondes). |
| `enable_cloudsql_volume` | `false` | TCP privé direct par défaut (`sslmode=require`) ; définissez `true` pour utiliser à la place le socket Unix Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Met l'image Forgejo en miroir dans Artifact Registry. |
| `traffic_split` | `[]` | Répartit le trafic entre les révisions pour des déploiements progressifs. |
| `max_revisions_to_retain` | `7` | Déclaré par souci de parité de convention ; non référencé par le déploiement de ce module. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` est requis pour le clone/push Git public via HTTPS et l'accès web. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque le clone/push Git en CLI**, qui ne peut pas mener à bien un flux de navigateur Google OAuth. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement, secrets et URL publique {#group-6--environment-variables-secrets--public-url}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets, par exemple `GITEA__mailer__ENABLED`, `GITEA__mailer__SMTP_ADDR` et `GITEA__mailer__FROM` pour les e-mails. Les valeurs de base `GITEA__*` sont définies automatiquement — ne définissez pas `GITEA__database__*` ni les clés secrètes générées automatiquement ici. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation Secret Manager. |
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : seul un administrateur ajoute des comptes. `open` : toute personne connaissant l'adresse. |
| `admin_username` | `siteadmin` | Nom du premier administrateur. Utilisé une seule fois, sur un site sans aucun compte. |
| `admin_email` | `admin@example.com` | Adresse du premier administrateur. Utilisé une seule fois ; définissez la vôtre. |
| `public_domain` | `localhost` | Nom d'hôte pour les URL de clonage et les liens. Avec la valeur par défaut, l'adresse du déploiement est utilisée. |
| `public_url` | `""` | Adresse complète, par exemple `https://git.example.com/`. Vide : `http://<public_domain>/`, ou l'adresse du déploiement tant que `public_domain` vaut `localhost`. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous des clés que ce module génère et conserve dans les secrets du site (la sortie `data_key_secrets` les nomme) — `SECRET_KEY` : les secrets à double facteur des utilisateurs, les secrets d'Actions et les identifiants des miroirs et des sources de connexion ; `GITEA__security__SECRET_KEY` : les secrets à double facteur des utilisateurs, les secrets d'Actions et les identifiants des miroirs et des sources de connexion. Elles ne figurent pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de chacune d'elles, et une restauration sur un site doté d'autres clés s'interrompt avant de modifier quoi que ce soit et indique comment procéder. Conservez les valeurs là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-les au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { SECRET_KEY = "...", GITEA__security__SECRET_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Clés après une restauration » (« Keys after a restore »).

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir [App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Initialisation personnalisée et SQL {#group-9--custom-initialization--sql}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécuter du code SQL à partir d'un bucket GCS après le provisionnement. Le schéma propre de Forgejo ne nécessite aucun SQL personnalisé. Voir [App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et conservation des images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un LB HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour le LB HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend du LB HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée le bucket GCS par défaut suffixé par `data`, que Forgejo n'utilise jamais. Définissez `false` pour l'ignorer. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets GCS supplémentaires en plus du bucket de données (inutilisé) provisionné automatiquement. |
| `enable_nfs` | `true` | NFS est activé par défaut afin que les dépôts, les objets LFS et les pièces jointe persistent. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur ; définit `GITEA__server__APP_DATA_PATH`. Remplace la valeur par défaut interne de `Forgejo_Common` qui est `/data`. |
| `nfs_instance_name` / `nfs_instance_base_name` | _(auto-discover)_ | Cible ou nomme un serveur NFS existant ou intégré. Parmi ceux-ci, `nfs_instance_base_name` n'a aucun effet et n'est pas affiché dans le formulaire. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse (nécessite gen2) ; non utilisés par Forgejo par défaut. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `db_name` | `forgejo` | Nom de la base de données, injecté sous la forme `GITEA__database__NAME`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `db_user` | `forgejo` | Utilisateur de la base de données, injecté sous la forme `GITEA__database__USER`. Mot de passe généré automatiquement et relié à `GITEA__database__PASSWD` (via un `main.tf` de niveau `db_password_env_var_name`, et non une variable visible par l'utilisateur). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `database_type` | `POSTGRES_15` | Le seul moteur pris en charge par `db-init.sh` — ne pas modifier. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `sql_instance_name` / `sql_instance_base_name` | _(auto-discover)_ | Cibler ou nommer une instance Cloud SQL existante ou intégrée (inline). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | Non utilisé — Forgejo ne dispose d'aucune tâche récurrente planifiée par la plateforme par défaut. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/healthz`, `initial_delay_seconds=30`, `period_seconds=20`, `failure_threshold=10` | Sonde de démarrage spécifique à l'application. |
| `liveness_probe` | HTTP `/api/healthz`, `initial_delay_seconds=15`, `period_seconds=30`, `failure_threshold=3` | Sonde de vivacité spécifique à l'application. |
| `startup_probe_config` | disabled | Sonde alternative structurée au niveau de Cloud Run (désactivée par défaut ; `startup_probe` prend effet). |
| `health_check_config` | HTTP `/` | Sonde de vivacité alternative structurée au niveau de Cloud Run. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut, l'activer explicitement pour l'utiliser. |
| `alert_policies` | `[]` | Politiques d'alerte sur les métriques. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Injecte `REDIS_HOST` / `REDIS_PORT`, mais `Forgejo_Common` ne définit aucune configuration `GITEA__cache__*`/`session__*`/`queue__*` pour les consommer — voir la [Section 1](#1-overview). |
| `redis_host` | `""` | Remplacement pour pointer vers Cloud Memorystore ou une autre instance Redis ; utilise par défaut l'IP du serveur NFS. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` (sensitive) | Mot de passe d'authentification Redis optionnel. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | CIDR des niveaux d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Tous les autres inputs — y compris les miroirs de variables de socle inactifs
(`additional_containers`, `additional_services`, `container_resources`,
`enable_postgres_extensions`/`postgres_extensions`, `enable_mysql_plugins`/`mysql_plugins`,
`network_name`, etc.) déclarés par convention mais non transmis au
déploiement Forgejo — suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer
les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URLs du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (inutilisés par Forgejo). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut des journaux d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, siteadmin par défaut). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans sa base principale, IAP sans identités autorisées, un environnement d'exécution `gen1` avec des montages NFS/GCS, un `timeout_seconds`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | `db-init.sh` est réservé à `psql` ; MySQL/`NONE` interrompt la configuration de la base de données bien que les métadonnées de la variable les listent. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `SECRET_KEY` / `INTERNAL_TOKEN` (auto-generated) | Ne jamais modifier | Critique | Les faire pivoter invalide les données chiffrées par 2FA/OAuth et l'authentification de l'API interne de Forgejo, ce qui perturbe les opérations Git et les appels API. |
| `enable_nfs` | `true` | Critique | Sa désactivation rend les dépôts, les objets LFS et les pièces jointes éphémères — perdus lorsque l'instance de conteneur est remplacée. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. |
| `enable_cloudsql_volume` | `false` (default) or `true` | Élevé | La valeur par défaut se connecte via TCP IP privée directe nécessitant SSL — assurez-vous que `vpc_egress_setting` et les règles de pare-feu l'autorisent. Définir `true` bascule sur le socket Unix ; la sélection du mode SSL par le point d'entrée suppose le mode réellement actif. |
| `public_domain` / `public_url` | Tous deux non définis, ou tous deux définis sur votre propre domaine | Moyen | Si non défini, l'adresse du déploiement est utilisée. Avec `public_domain` seul, les URLs de clonage et les liens commencent par `http://`. |
| `registration` | `closed` sur une forge privée | Élevé | Un site issu d'une ancienne version de module maintient l'inscription ouverte tant que vous ne définissez pas ceci. Vérifiez d'abord sa liste d'utilisateurs : la première personne inscrite est l'administrateur. |
| Compte administrateur initial | Se connecter en tant que `admin_username` et changer le mot de passe | Élevé | Le premier mot de passe se trouve dans le secret Secret Manager nommé par l'output `admin_password_secret`. Avec `container_image_source = "prebuilt"`, aucun administrateur n'est créé et la première personne à s'inscrire devient administrateur. |
| `enable_iap` | uniquement lorsque l'accès CLI Git n'est pas nécessaire | Élevé | IAP nécessite une connexion Google interactive que le CLI `git` ne peut pas effectuer — le clonage/push via HTTPS échoue pour tous les clients autres que les navigateurs. |
| `ingress_settings` | `all` | Élevé | Définir sur `internal` bloque tout le trafic de clonage/push Git externe et d'accès Web. |
| `enable_redis` | `true`, mais vérifiez si cela est réellement nécessaire | Moyen | `REDIS_HOST`/`REDIS_PORT` sont injectés sans effet à moins d'ajouter également la configuration `GITEA__cache__*`/`GITEA__session__*` correspondante — ce qui allouerait de la capacité Redis sans aucun bénéfice. |
| `max_instance_count` | `1` (default) | Moyen | L'augmenter permet à plusieurs instances de partager le même répertoire de données Git et la même base Postgres basés sur NFS ; l'exactitude multi-instance pour les écritures Git concurrentes n'est ni documentée ni testée ici. |
| `application_version` | `11.0.16` ou un autre tag exact | Moyen | Version de Forgejo à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `11.0.16`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Un tag mobile tel que `11` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `memory_limit` | `2Gi` | Moyen | Minimum 512Mi ; des valeurs inférieures risquent des arrêts dus à des dépassements de mémoire (OOM kills) lors d'opérations de dépôt concurrentes. |
| `storage_buckets` / `create_cloud_storage` | Conserver tel quel ou définir `create_cloud_storage = false` | Faible | Le bucket par défaut suffixé par `data` est provisionné mais inutilisé par Forgejo (toutes les données de l'application résident sur NFS/Postgres) — coût mineur inutile s'il est laissé activé sans besoin. |
| Git-over-SSH | Non disponible sur cette plateforme | Faible | Cloud Run n'expose que le port HTTP(S) ; les URLs de clonage `git+ssh://` ne fonctionneront pas quelle que soit la configuration — utilisez `https://`. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la conservation requise par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle
et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images — voir
**[App_CloudRun](App_CloudRun.md)**. La configuration de l'application
spécifique à Forgejo (connexion à la base de données, secrets et disposition NFS) est définie dans le
module `Forgejo_Common` et partagée avec la variante GKE de cette application.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Forgejo sur Cloud Run](../labs/Forgejo_CloudRun.md) — déployez-le pas à pas, avec les écrans de la console et les commandes à chaque étape.
- [Forgejo sur GKE Autopilot](Forgejo_GKE.md) — la même application sur Kubernetes, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Forgejo Common — Configuration d'application partagée](Forgejo_Common.md) — la configuration partagée par les deux cibles de déploiement.
