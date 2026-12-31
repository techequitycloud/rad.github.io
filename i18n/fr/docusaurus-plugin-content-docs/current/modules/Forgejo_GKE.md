---
title: "Forgejo on GKE Autopilot"
description: "Configuration reference for deploying Forgejo on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Forgejo_GKE.md @ 06fc2c64 sha256:9bcbdd15b6e7 -->

# Forgejo on GKE Autopilot {#forgejo-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Forgejo_GKE.png" alt="Forgejo on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Forgejo est un service Git auto-hébergé, léger et géré par la communauté (un fork de
Gitea). Il fournit l'hébergement de dépôts, le suivi des tickets, les pull requests,
un runner CI/CD (Actions) intégré, la revue de code et un registre de packages à
partir d'un unique binaire Go. Ce module déploie Forgejo sur **GKE Autopilot** par
dessus le module socle [App_GKE](App_GKE.md), qui provisionne et gère
l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Forgejo et sur la manière de
les explorer et de les exploiter depuis la Google Cloud Console et la ligne de
commande. Pour les mécanismes communs à toutes les applications GKE (Workload
Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement),
consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Forgejo sur RAD, et comment cela se compare {#what-forgejo-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud qui vous appartient, Forgejo sur le module GKE Autopilot de RAD coûte environ 143 $ par mois, plus 11 $ une fois par déploiement, sans licence par utilisateur.** Pour bénéficier du coût le plus bas, le [module Cloud Run](Forgejo_CloudRun.md) exécute le même Forgejo pour environ 84 $ par mois. Forgejo est une forge Git légère et auto-hébergée, fork communautaire de Gitea, avec hébergement de dépôts, tickets, pull requests et un runner Actions intégré. Chiffres au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner continuellement — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, au lieu des 414 $ par mois nécessaires pour le laisser actif. Voir **Le mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ au prix de la recharge) | 99 crédits (15 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou en cas d'échec de build, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **143 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé au prorata horaire en crédits ; RAD publie **138 crédits par jour**, soit environ 4 140 par mois (environ 414 $ au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimal acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer précisément, de sorte que la confirmation du déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'un achat unique de recharge, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 2 Go, exécution continue | 72 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 143 $** |

Le niveau gratuit (free tier) de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation, de sorte que le total ci-dessus suppose qu'il s'agit de ce cluster ; sinon, ajoutez environ 73 $ par mois.

### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé d'offre commerciale gérée ou SaaS spécifique pour Forgejo au 8 octobre 2026, la comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU / 4 Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| Droplet DigitalOcean 2 vCPU / 4 Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, GKE Autopilot, votre propre projet** | **143 $**, plus 11 $ une fois | L'automatisation de RAD, dans votre projet |
| RAD, Cloud Run | environ 84 $ ; consultez le [guide Cloud Run](Forgejo_CloudRun.md) | RAD |

- **RAD n'est généralement pas moins cher en valeur absolue qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; Cloud SQL géré par RAD (où cette application utilise une base de données), Secret Manager et la surveillance prennent le relais.
- **Forgejo est une forge Git légère et auto-hébergée, fork communautaire de Gitea, avec hébergement de dépôts, tickets, pull requests et un runner Actions intégré.** Cela détermine quelle colonne compte : une exploitation prévisible et sans intervention vaut plus pour la plupart des équipes exécutant ce type d'outil que d'économiser quelques dollars sur la facture mensuelle.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Forgejo s'exécute dans **un projet géré par RAD**, vous disposez d'une option autre que la réduction d'échelle : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour quasi rien.** Cette approche convient bien mieux à un déploiement dont vous n'avez besoin qu'occasionnellement (préparation d'une certification, démo, besoin saisonnier) qu'une exécution continue.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur cette fonctionnalité comme unique moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est engendré pendant cette attente. Contrairement à la suppression d'un seul module, cela ne démonte pas Cloud SQL, la machine virtuelle ou GKE Autopilot un par un — l'ensemble du projet et tout ce qu'il contient s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer un **Update** sur chaque déploiement pour confirmer que tout est revenu en ordre. Rien n'ayant été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture jamais les frais de module une seconde fois. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut ne coûter que quelques dollars, au lieu des 414 $ mensuels nécessaires pour le maintenir actif.** Déployez Forgejo, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous payez uniquement les frais de module une seule fois ainsi que les heures pendant lesquelles il a réellement été actif.
- **Prérequis.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est traitée comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plan minimal (les 100 crédits du palier bac à sable utilisés pour la plupart des études ou démos conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (vers Google Drive ou un seau externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte que Forgejo ne se réduit jamais à zéro de lui-même. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une période de 30 jours dépassée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Coût d'un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 110 crédits (11,00 $). La suppression permet d'économiser de l'argent si Forgejo devait autrement rester inutilisé pendant environ 3 jours ou plus dans votre propre projet (environ 4,75 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (138 crédits par jour).
- **Tout supprimer ce que Forgejo utilise.** La majeure partie du coût de fonctionnement provient généralement de la base de données et de toute machine virtuelle partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet n'économise que la part de calcul propre à cette application.
- **Conserver les données au préalable.** Les sauvegardes nocturnes vont dans un seau à l'intérieur du déploiement et sont supprimées avec lui, copiez donc la dernière sauvegarde avant de supprimer si vous souhaitez la conserver.
- **Noter vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient Forgejo dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; tarifs de RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Suppression et restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Forgejo s'exécute sous la forme d'un unique binaire Go supervisé par `s6` au sein
de l'image standard `codeberg.org/forgejo/forgejo`, enveloppé par un point d'entrée
plate-forme léger qui compose la connexion à la base de données à l'exécution. Le
déploiement associe un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Forgejo sur le port 3000 (HTTP), 2 vCPU / 2 Go par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Verrouillé en pratique — `db-init.sh` utilise `psql` ; le menu déroulant `database_type` liste MYSQL/NONE comme options mais elles ne sont pas prises en charge |
| Persistance des fichiers | Cloud Filestore (NFS) | Activé par défaut ; les dépôts, objets LFS et pièces jointes résident sous le point de montage NFS (`/mnt/nfs`), partagé entre les pods |
| Stockage objet | Cloud Storage | Un seau générique inutilisé suffixé par `data` est provisionné par le socle par défaut — Forgejo lui-même ne stocke rien dans GCS |
| Secrets | Secret Manager | `SECRET_KEY` et `INTERNAL_TOKEN` auto-générés, plus le mot de passe de la base de données ; transmis aux pods via des fichiers montés par le CSI car le CRD SecretSync de GKE interdit `__` dans les clés de secrets synchronisées |
| Ingress | Cloud Load Balancing (Gateway API) | LoadBalancer externe avec une adresse IP statique réservée ; la prise en charge des domaines personnalisés est activée par défaut, avec recours à un nom d'hôte HTTPS `nip.io` auto-provisionné lorsqu'aucun domaine n'est défini |

**Valeurs par défaut judicieuses bonnes à connaître d'emblée :**

- **PostgreSQL 15 est le seul moteur qui fonctionne réellement.** `database_type`
  utilise par défaut `POSTGRES_15` ; le script du job `db-init` est entièrement
  écrit pour `psql`, de sorte que la sélection de MySQL ou de `NONE` rompt
  la configuration de la base de données, même si les métadonnées de variables les
  listent comme des options.
- **On accède à Cloud SQL via le sidecar Auth Proxy sur le bouclage (loopback).**
  `enable_cloudsql_volume = true` par défaut, si bien qu'un sidecar `cloud-sql-proxy`
  écoute sur `127.0.0.1:5432` ; le point d'entrée plate-forme sélectionne `SSL_MODE=disable`
  pour ce saut.
- **Déploiement (et non StatefulSet), compatible NFS, capable de passer à l'échelle à zéro.**
  `workload_type = "Deployment"`, `min_instance_count = 0`,
  `max_instance_count = 3`. Puisque `enable_nfs = true` par défaut, le
  socle impose la stratégie de déploiement `Recreate` (voir
  [App_GKE](App_GKE.md)) afin qu'une mise à jour ne fasse jamais tourner deux pods
  contre le même volume NFS et la même base de données simultanément.
- **NFS est activé par défaut**, monté sur `/mnt/nfs` (`GITEA__server__APP_DATA_PATH`)
  — c'est là que persistent les dépôts, les objets Git LFS et les pièces jointes.
- **L'affinité de session est `ClientIP`.**
- **Pas de job de migration séparé.** `GITEA__security__INSTALL_LOCK = "true"` contourne
  l'assistant d'installation web de Forgejo ; l'image `forgejo/forgejo` crée et migre son
  propre schéma au démarrage du conteneur sur la base de données vide préparée par
  le job `db-init`.
- **`SECRET_KEY` et `INTERNAL_TOKEN` sont auto-générés** et stockés dans Secret
  Manager ; sur GKE, ils le sont (ainsi que le mot de passe de la base de données) à partir de fichiers
  secrets montés par le CSI via la convention native Forgejo `GITEA__section__KEY__FILE`.
- **L'adresse du site est définie pour vous.** Tant que `public_domain` et `public_url` gardent
  leurs valeurs par défaut, le script de démarrage utilise l'adresse du déploiement pour les URL de
  clone et les liens. Pour votre propre domaine, définissez les deux ; avec `public_domain` seul, les
  liens commencent par `http://`.
- **Le premier administrateur est créé avant que le site ne soit public.** Sur un site
  ne comportant aucun compte, `scripts/first-admin.sh` crée `admin_username`
  (par défaut `siteadmin`) avec le mot de passe provenant du secret Secret Manager
  se terminant par `-admin-password`. Il ne modifie jamais un compte existant. Si les
  comptes ne peuvent pas être lus, le serveur web ne démarre pas.
- **L'inscription est fermée sur un nouveau site** ; un administrateur ajoute les comptes. Un
  site existant conserve son paramètre. L'entrée `registration` décide :
  `auto`, `open` ou `closed`.
  Avec `container_image_source = "prebuilt"`, le script est absent : la première personne
  à s'inscrire devient administrateur.
- **Redis est provisionné mais n'est pas réellement câblé dans la configuration de Forgejo.**
  `enable_redis = true` par défaut et le socle injecte `REDIS_HOST` /
  `REDIS_PORT` dans le conteneur, mais `Forgejo_Common` ne définit aucune
  variable `GITEA__cache__*` / `GITEA__session__*` / `GITEA__queue__*` pour les
  consommer — Forgejo revient à ses valeurs par défaut intégrées de cache/session
  sauf si vous ajoutez ce câblage vous-même via `environment_variables`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Forgejo {#a-gke-autopilot--the-forgejo-workload}

Les pods Forgejo exécutent l'image `codeberg.org/forgejo/forgejo` derrière un build personnalisé
léger qui installe un point d'entrée plate-forme (`/platform-entrypoint.sh`), puis exécute
le point d'entrée Forgejo standard sous `s6`. La charge de travail s'appuyant par
défaut sur NFS, le Deployment utilise la stratégie `Recreate`.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail Forgejo pour
  les pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche
  l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE" --selector app=forgejo 2>/dev/null || kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type
de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Forgejo stocke toutes les métadonnées de l'application (utilisateurs, dépôts, tickets, pull
requests, exécutions d'Actions) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods
l'atteignent via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:5432` ; aucune
IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée le rôle
applicatif et la base de données ; Forgejo crée et migre ensuite son propre schéma au
premier démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, sauvegardes, indicateurs, métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le
modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Filestore (NFS) — repository storage {#c-cloud-filestore-nfs--repository-storage}

Les données de dépôts de Forgejo, les objets Git LFS et les pièces jointes résident sur **NFS
(Cloud Filestore)**, monté à l'intérieur du pod sur `/mnt/nfs` par défaut
(`GITEA__server__APP_DATA_PATH`). Aucun seau GCS n'est utilisé pour les données applicatives —
`Forgejo_Common` renvoie toujours une sortie `storage_buckets` vide — bien que
la valeur par défaut de la variable générique `storage_buckets` crée toujours un seau
inutilisé suffixé par `data` sauf si elle est remplacée.

- **Console :** Filestore → Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  gcloud storage buckets list --project "$PROJECT" --filter="name~data"
  ```

Consultez [App_GKE](App_GKE.md) pour la découverte/création NFS et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Deux secrets Forgejo sont générés automatiquement et stockés dans Secret Manager :
`SECRET_KEY` (chiffre les données sensibles telles que la double authentification et les jetons OAuth) et
`INTERNAL_TOKEN` (authentifie les appels API internes de Forgejo). Le mot de passe de la
base de données est le secret géré par le socle. Sur GKE, tous trois sont projetés dans
les pods sous forme de fichiers via le pilote CSI Secret Store et lus par Forgejo via la
convention `GITEA__section__KEY__FILE` (`GITEA__database__PASSWD__FILE`,
`GITEA__security__SECRET_KEY__FILE`, `GITEA__security__INTERNAL_TOKEN__FILE`) —
parce que le CRD SecretSync de GKE rejette `__` dans le champ `targetKey` d'un secret
synchronisé, ceux-ci sont matérialisés sous les clés simples `SECRET_KEY` / `INTERNAL_TOKEN`
plutôt que sous les noms `GITEA__` utilisés sur Cloud Run.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~forgejo"
  gcloud secrets versions access latest --secret=<secret-key-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation du pilote CSI Secret Store.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée par une adresse IP externe Cloud Load Balancing
(`service_type = LoadBalancer`, `reserve_static_ip = true` pour que l'adresse
survive aux redéploiements) placée derrière une Gateway (`enable_custom_domain = true`), qui
provisionne un nom d'hôte HTTPS `nip.io` automatique lorsqu'aucun `application_domains`
n'est fourni. Seul le port HTTP (`container_port = 3000`) est câblé dans le
Service Kubernetes — le port interne `sshd` de Forgejo (supervisé par le même
processus `s6`, selon le Dockerfile) n'est **pas** exposé par ce module, si bien que
les URL de clone `git+ssh://` ne sont pas accessibles de l'extérieur sans mise en réseau
supplémentaire ajoutée manuellement.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et les erreurs (stdout/stderr) des pods affluent vers Cloud Logging ; les métriques GKE et Cloud SQL affluent vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Forgejo {#3-forgejo-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant
  `postgres:15-alpine`. Il attend que Cloud SQL accepte les connexions, crée de manière
  idempotente (ou redéfinit le mot de passe du) rôle applicatif avec `CREATEDB`, crée la
  base de données possédée par ce rôle, et accorde l'intégralité des privilèges de base de données + schéma
  `public` (PG15+). Aucune extension Postgres n'est installée par le script lui-même.
  Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`) et
  signale au sidecar Cloud SQL Auth Proxy de s'arrêter (`POST /quitquitquit` sur
  `localhost:9091`) afin que le conteneur du Job se termine proprement.
- **Pas de job de migration séparé — la création du schéma a lieu au démarrage du conteneur.**
  Avec `GITEA__security__INSTALL_LOCK = "true"`, l'assistant d'installation web de Forgejo est contourné ; le point d'entrée standard `forgejo/forgejo`
  crée et migre le schéma dans la base de données vide au premier démarrage, et applique
  d'autres migrations lors des mises à niveau ultérieures de version.
- **Le premier administrateur** est créé par le script de démarrage sur un site ne comportant aucun compte (section 1).
- **Câblage des variables d'environnement de connexion à la base de données.** Le socle injecte `DB_HOST` (l'adresse de bouclage Cloud
  SQL Auth Proxy sur GKE), `DB_NAME`, `DB_USER` et le
  secret `DB_PASSWORD`. Étant donné que les références de style Kubernetes `$(VAR)` ne sont
  pas utilisées (Cloud Run ne les interpola pas, de sorte que le même point d'entrée fonctionne sur les deux
  plate-formes), `/platform-entrypoint.sh` compose `GITEA__database__{HOST,NAME,USER,SSL_MODE}`
  à l'exécution à partir des valeurs injectées `DB_*`, en sélectionnant `SSL_MODE=disable` pour
  les sauts de socket Unix / proxy de bouclage utilisés sur GKE.
  `GITEA__database__PASSWD` n'est pas injecté directement sur GKE ; à la place, Forgejo
  le lit depuis le fichier `GITEA__database__PASSWD__FILE` monté par le CSI.
- **Les déploiements s'appuyant sur NFS utilisent `Recreate`.** Les mises à jour mettent fin à l'ancien pod avant
  d'en démarrer un nouveau, évitant ainsi que deux pods écrivent sur les mêmes données de dépôt sur
  NFS. `max_instance_count` prend toujours par défaut la valeur `3` (et non `1`) — Forgejo n'est pas une
  application à écriture unique au même sens qu'une application basée sur SQLite, mais aucun
  test d'exactitude multi-réplica pour des écritures Git concurrentes sur le même répertoire de données
  basé sur NFS n'est documenté dans ce module, traitez donc la mise à l'échelle au-delà d'un unique réplica
  stationnaire avec la même prudence que toute autre charge de travail sur système de fichiers partagé.
- **Chemin de santé (Health path).** Les deux sondes sont de type **HTTP** `GET /api/healthz`, que Forgejo
  sert sans authentification une fois les migrations de base de données terminées : sonde de démarrage (startup probe)
  `initial_delay_seconds=0`, `timeout_seconds=10`, `period_seconds=30`,
  `failure_threshold=10` ; sonde de vivacité (liveness probe) `initial_delay_seconds=60`,
  `timeout_seconds=5`, `period_seconds=30`, `failure_threshold=3`.
- **Inspecter le job d'initialisation et la configuration en cours d'exécution :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep GITEA__
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plate-forme de déploiement. Seuls
les paramètres spécifiques ou notables pour Forgejo sont listés ; chaque autre entrée est
héritée de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `forgejo` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `11.0.16` | Version (release) Forgejo à exécuter, sous forme d'un tag exact de son image. `latest` désigne la version testée `11.0.16`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Un tag mobile tel que `11` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `description` | `Forgejo - Self-hosted Git service and source-code hosting` | Remplit le champ de description de la charge de travail. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | Construit un wrapper léger `FROM codeberg.org/forgejo/forgejo:${FORGEJO_VERSION}` qui ajoute le point d'entrée de câblage de la base de données de la plate-forme. |
| `container_port` | `3000` | Port HTTP de Forgejo ; définit également `GITEA__server__HTTP_PORT`. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy sur le bouclage — requis sur GKE. |
| `cpu_limit` | `2000m` | 2 vCPU par pod (surcharge spécifique à Forgejo par rapport à la valeur par défaut générique `container_resources`). |
| `memory_limit` | `2Gi` | 2 Go par pod (surcharge spécifique à Forgejo). |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `workload_type` | `Deployment` | Deployment (basé sur NFS, stratégie `Recreate` — voir [App_GKE](App_GKE.md)). |
| `service_type` | `LoadBalancer` | IP externe pour l'interface utilisateur de Forgejo / Git-over-HTTP. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) pour qu'un client accède au même pod. |
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : seul un administrateur ajoute des comptes. `open` : toute personne connaissant l'adresse. |
| `admin_username` | `siteadmin` | Nom du premier administrateur. Utilisé une seule fois, sur un site sans aucun compte. |
| `admin_email` | `admin@example.com` | Adresse du premier administrateur. Utilisé une seule fois ; définissez la vôtre. |
| `public_domain` | `localhost` | Nom d'hôte pour les URL de clone et les liens. Avec la valeur par défaut, l'adresse du déploiement est utilisée. |
| `public_url` | `""` | Adresse complète, par exemple `https://git.example.com/`. Vide : `http://<public_domain>/`, ou l'adresse du déploiement tant que `public_domain` vaut `localhost`. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/healthz`, `failure_threshold=10`, `period_seconds=30` | Sonde de démarrage spécifique à l'application (voir la [Section 3](#3-forgejo-application-behaviour)). |
| `liveness_probe` | HTTP `/api/healthz`, `initial_delay_seconds=60`, `period_seconds=30`, `failure_threshold=3` | Sonde de vivacité (liveness) spécifique à l'application. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut afin que les dépôts, les objets LFS et les pièces jointes persistent et soient partagés entre les pods. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin monté, défini également comme `GITEA__server__APP_DATA_PATH`. Il s'agit de la valeur par défaut effective pour ce module — la valeur par défaut interne propre au module `Forgejo_Common` (`/data`) est remplacée par cette variante. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Injecte `REDIS_HOST` (par défaut l'IP du serveur NFS) / `REDIS_PORT` dans le conteneur, mais `Forgejo_Common` ne définit aucune configuration `GITEA__cache__*` / `GITEA__session__*` pour les consommer — voir l'avertissement de la [Section 1](#1-overview). |
| `redis_host` | `""` | Remplacement pour pointer vers Cloud Memorystore ou une autre instance Redis. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` (sensible) | Mot de passe d'authentification (AUTH) Redis, si requis. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Le seul moteur pris en charge par `db-init.sh` — ne pas modifier. |
| `db_name` | `forgejo` | Nom de la base de données, injecté sous la forme `GITEA__database__NAME`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `forgejo` | Utilisateur de la base de données, injecté sous la forme `GITEA__database__USER` ; mot de passe auto-généré dans Secret Manager et transmis via `GITEA__database__PASSWD__FILE`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_postgres_extensions` | `true` | `postgres_extensions` prend par défaut la valeur `["uuid-ossp"]`. Le propre schéma de Forgejo ne requiert aucune extension Postgres ; il s'agit d'une valeur par défaut de commodité au niveau du socle. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne une Gateway avec une IP statique ; utilise par défaut un nom d'hôte `nip.io` auto-généré lorsque `application_domains` est vide. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous des clés que ce module génère et conserve dans des secrets du site (la sortie `data_key_secrets` les nomme) — `SECRET_KEY` : les secrets à double facteur des utilisateurs, les secrets des Actions ainsi que les identifiants des miroirs et des sources de connexion ; `GITEA__security__SECRET_KEY` : les secrets à double facteur des utilisateurs, les secrets des Actions ainsi que les identifiants des miroirs et des sources de connexion. Elles ne figurent pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de chacune d'elles, et une restauration dans un site doté d'autres clés s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez les valeurs là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-les au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SECRET_KEY = "...", GITEA__security__SECRET_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | Adresse ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Forgejo. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (`127.0.0.1` via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket générique non utilisé portant le suffixe `data` par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms du job d'installation (`db-init`) et du job d'import (le cas échéant). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, par défaut siteadmin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan) — un `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fournis sous forme d'entiers bruts, `container_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec un message d'erreur clair et explicite avant qu'aucune ressource ne soit créée. La plupart des erreurs ci-dessous sont ainsi détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | `db-init.sh` est réservé à `psql` ; MySQL/`NONE` interrompt la configuration de la base de données bien que les métadonnées de la variable les listent. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `SECRET_KEY` / `INTERNAL_TOKEN` (générés automatiquement) | Ne jamais modifier | Critique | Leur rotation invalide les données chiffrées de la double authentification (2FA) / OAuth et l'authentification de l'API interne de Forgejo, ce qui perturbe les opérations Git et les appels API. |
| `enable_nfs` | `true` | Critique | Sa désactivation rend les dépôts, les objets LFS et les pièces jointes éphémères (perdus lors de la recréation d'un pod). |
| `enable_cloudsql_volume` | `true` | Élevé | Le conteneur auxiliaire (sidecar) du proxy d'authentification sur `127.0.0.1:5432` est obligatoire pour la connectivité à la base de données sur GKE ; la sélection du mode SSL par le point d'entrée en dépend. |
| `public_domain` / `public_url` | Les deux non définis, ou les deux définis sur votre propre domaine | Moyen | Non définis, l'adresse du déploiement est utilisée. Avec `public_domain` seul, les URL de clone et les liens commencent par `http://`. |
| `registration` | `closed` sur une forge privée | Élevé | Un site issu d'une version de module antérieure conserve l'inscription ouverte tant que vous ne modifiez pas ce paramètre. Vérifiez d'abord sa liste d'utilisateurs : la première personne inscrite est l'administrateur. |
| Compte administrateur initial | Se connecter en tant que `admin_username` et changer le mot de passe | Élevé | Le premier mot de passe se trouve dans le secret Secret Manager indiqué par la sortie `admin_password_secret`. Avec `container_image_source = "prebuilt"`, aucun administrateur n'est créé et la première personne à s'inscrire devient administrateur. |
| `enable_redis` | `true`, mais vérifiez que cela est réellement nécessaire | Moyen | `REDIS_HOST`/`REDIS_PORT` sont injectés sans effet à moins d'ajouter également la configuration `GITEA__cache__*`/`GITEA__session__*` correspondante, ce qui provisionne une capacité Redis inutile. |
| `max_instance_count` | `3` (par défaut) | Moyen | Les réplicas concurrents partagent le même répertoire de données Git hébergé sur NFS et la base Postgres ; la correction en écriture concurrente pour les réplicas multiples n'est pas documentée ici — traitez le dimensionnement (scaling) comme toute charge de travail sur système de fichiers partagé. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `storage_buckets` | Laisser tel quel ou définir `create_cloud_storage = false` | Faible | Le bucket par défaut avec le suffixe `data` est provisionné mais non utilisé par Forgejo (toutes les données de l'application résident sur NFS) — coût superflu mineur s'il est laissé activé inutilement. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer d'un redéploiement à l'autre, ce qui perturbe le DNS ainsi que `public_domain`/`public_url`. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour répondre aux exigences de conformité en matière de conservation. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), trafic entrant (ingress) et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Forgejo partagée avec la variante Cloud Run est décrite dans **[Forgejo_Common](Forgejo_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Forgejo sur GKE Autopilot](../labs/Forgejo_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Forgejo sur Google Cloud Run](Forgejo_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Forgejo Common — Configuration d'application partagée](Forgejo_Common.md) — la configuration partagée par les deux cibles de déploiement.
