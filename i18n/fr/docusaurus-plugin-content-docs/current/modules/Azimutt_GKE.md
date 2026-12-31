---
title: "Azimutt on GKE Autopilot"
description: "Référence de configuration pour déployer Azimutt sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Azimutt_GKE.md @ 2ea88681 sha256:f0ccc72fcdc5 -->

# Azimutt on GKE Autopilot {#azimutt-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Azimutt_GKE.png" alt="Azimutt on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Azimutt est un outil open source de nouvelle génération d'exploration de schémas de bases de données et de diagrammes relationnels (ERD) pour les bases de données réelles, développé avec Elixir/Phoenix. Il permet aux équipes d'explorer, documenter et concevoir de grands schémas (plusieurs milliers de tables), de rechercher dans les colonnes et les relations, et de partager des diagrammes. Ce module déploie Azimutt sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Azimutt et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — référez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Azimutt sur RAD, et comment cela se compare {#what-azimutt-costs-on-rad-and-how-that-compares}

**Azimutt sur le module GKE Autopilot de RAD coûte environ 136 $ par mois dans un projet dont vous êtes propriétaire, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 175 crédits (17,50 $ au prix de la recharge) dans un projet dont vous êtes propriétaire, et de 157,5 crédits (10 % de moins) dans un projet géré par RAD. GKE convient à Azimutt lorsqu'il doit rester opérationnel en continu ou s'adapter à la volée sur plusieurs réplicas ; pour un coût minimal, le [module Cloud Run](Azimutt_CloudRun.md) exécute le même Azimutt pour environ 89 $ par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — préparation d'une certification, démo, besoin saisonnier — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces quelque 136 $ par mois se réduisent presque à néant. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 136 $ par mois pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **135 crédits par jour**, soit environ 4 050 par mois (environ 405 $ au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données est partagée par toutes les applications du projet, si bien qu'une seconde application n'en ajoute pas une deuxième.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (suppléments, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | 0 $ s'il s'agit de votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 136 $** |

### Comment cela se compare {#how-it-compares}

- **Aucun concurrent SaaS de grande marque ne correspond exactement à Azimutt, la comparaison honnête est donc un serveur autogéré classique.** En exécutant vous-même le même logiciel open source, un Hetzner CPX22 (2 vCPU / 4 Go, environ 24 $/mois) ou un Droplet DigitalOcean 2 vCPU / 4 Go (également 24 $/mois) offre un format comparable ; un e2-standard-2 de GCP Compute Engine (2 vCPU / 8 Go) coûte environ 49 $/mois.
- **RAD n'est pas moins cher qu'un VPS nu en termes pécuniaires, et ne cherche pas à l'être.** Ce que RAD ajoute pour un prix similaire, c'est une base de données gérée, Secret Manager pour les identifiants et une surveillance qu'il vous appartiendrait autrement de configurer, de patcher et de sauvegarder vous-même.
- **Le temps propre de l'administrateur est le coût réel qu'un VPS ne montre pas.** Les correctifs de sécurité, les sauvegardes et les mises à niveau de version sur un serveur nu représentent un travail que quelqu'un doit continuellement effectuer ; les services gérés de RAD absorbent cette charge.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Azimutt s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cette approche convient bien mieux à un usage occasionnel — préparation d'une certification, démo, besoin saisonnier — que l'exécution continue d'Azimutt.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur cette fonctionnalité comme unique moyen de récupérer un projet supprimé. Avant toute suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet de manière récupérable pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module unique, cela ne supprime pas la base de données, les machines virtuelles ou les ressources de calcul une par une — tout le projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, non un rebuild.** Dans un délai de 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà en place — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Prérequis.** Vous devez posséder le projet (et non un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et des démos). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes ne survivent pas.** Tout ce qu'Azimutt écrit dans un compartiment de sauvegarde à l'intérieur du projet ne doit pas être considéré comme garanti une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours — ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Quiconque a personnalisé le déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors du projet (vers Google Drive ou un compartiment externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet dont vous êtes propriétaire, ou une fois la fenêtre de restauration de 30 jours ci-dessus expirée : **supprimer le déploiement et le déployer à nouveau lorsque vous en aurez besoin.**

- **Coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $) dans votre propre projet, ou 157,5 crédits dans un projet géré par RAD, car RAD reconstruit les ressources à partir de zéro. La suppression permet de faire des économies dès lors qu'Azimutt resterait inutilisé assez longtemps pour que ce coût de redéploiement soit amorti par rapport à son propre coût d'exécution — environ 4 jours ou plus dans votre propre projet (4,55 $/jour) ou 2 jours ou plus dans un projet géré par RAD (135 crédits/jour).
- **La majeure partie du coût d'exécution provient généralement d'infrastructures partagées.** La base de données ne s'arrête que lorsque rien d'autre dans le projet ne l'utilise ; par conséquent, supprimer Azimutt alors qu'une autre application partage le projet ne permet d'économiser que la part de calcul propre à Azimutt.
- **Conservez d'abord vos données.** Tout ce qu'Azimutt écrit dans un compartiment de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment que vous conservez) avant la suppression si vous souhaitez la garder.
- **RAD ne recrée pas pour vous un déploiement supprimé.** Vous devez saisir à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose d'Azimutt dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute Azimutt pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; tarifs et estimation des crédits journaliers de RAD sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration. Les prix sont sujets à modification ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Azimutt s'exécute sous la forme d'une unique charge de travail web Elixir/Phoenix à l'écoute sur le port **4000**. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Phoenix mis à l'échelle horizontalement ; facturés selon le CPU/mémoire demandés |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Azimutt ne prend pas en charge MySQL ou d'autres moteurs |
| Stockage de fichiers | Cloud Filestore (NFS) | Optionnel, désactivé par défaut (`enable_nfs = false`) : Azimutt n'écrit jamais sur ce point de montage (voir ci-dessous) |
| Stockage d'objets | Cloud Storage | Le compartiment `gcs-<application_name><prefix>-storage` est monté sur `/app/uploads` par défaut ; il contient le contenu des projets « stockés dans Azimutt » |
| Secrets | Secret Manager | `SECRET_KEY_BASE` Phoenix généré automatiquement ; mot de passe de base de données |
| Build d'image | Cloud Build + Artifact Registry | Wrapper léger FROM `ghcr.io/azimuttapp/azimutt`, mis en miroir dans Artifact Registry |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; sélectionner tout autre moteur entraîne l'échec du démarrage. Postgres stocke les utilisateurs et une ligne pour chaque projet. Le contenu d'un projet « stocké dans Azimutt » réside dans un fichier situé dans le compartiment de stockage, et non dans Postgres (voir [Cloud Filestore (NFS) & Cloud Storage](#c-cloud-filestore-nfs--cloud-storage)).
- **Azimutt se connecte à Postgres via la boucle de rétroaction (loopback) d'Auth Proxy (sans SSL).** Ecto ne pouvant pas analyser le DSN de socket Cloud SQL, le point d'entrée sur GKE construit `DATABASE_URL` vers `127.0.0.1` (le conteneur d'accompagnement Cloud SQL Auth Proxy, qui termine le TLS) avec `DATABASE_ENABLE_SSL=false`. `enable_cloudsql_volume = true` est requis.
- **`container_port` et les sondes doivent pointer sur le port 4000.** Sur GKE, la plateforme n'injecte **pas** automatiquement `PORT`, de sorte que le point d'entrée applique la valeur par défaut `PORT=4000` ; le port du Service et les sondes doivent correspondre, faute de quoi le pod n'atteint jamais l'état Ready bien que l'application soit saine.
- **Le NFS est désactivé par défaut** (`enable_nfs = false`) car aucun élément de ce module n'y écrit — `FILE_STORAGE_ADAPTER` reste `local`, de sorte que les fichiers de projet vont vers `/app/uploads`, où le compartiment de stockage est monté, que le NFS soit monté ou non. `enable_nfs` n'a aucun effet sur Azimutt.
- **`SECRET_KEY_BASE` est généré automatiquement** et stocké dans Secret Manager. Sa rotation après le premier démarrage déconnecte toutes les sessions actives ; n'effectuez cette rotation que pendant une fenêtre de maintenance.
- **Un réplica minimum est maintenu** (`min_instance_count = 1`) — GKE ne prend pas en charge la mise à l'échelle à zéro (scale-to-zero), ce qui garantit qu'Azimutt reste toujours accessible.
- **Les migrations s'exécutent automatiquement à chaque démarrage** (`/app/bin/migrate && /app/bin/server`) ; prévoyez un délai supplémentaire lors du premier démarrage.
- **`application_version = "latest"` correspond au build testé du tag `main` d'Azimutt,** figé par son empreinte (digest). Le site ne change pas de version de manière autonome.
- **L'inscription est ouverte par défaut.** Restreignez l'accès après avoir créé votre premier compte.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Azimutt {#a-gke-autopilot--the-azimutt-workload}

Les pods Azimutt sont planifiés sur Autopilot, qui facture le CPU et la mémoire réellement demandés par les pods. L'autoscaling horizontal des pods (HPA) dimensionne le déploiement entre les nombres de réplicas minimum et maximum.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Azimutt pour afficher les pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl logs -n "$NAMESPACE" deploy/<service-name> | grep cloud-entrypoint  # resolved DB wiring
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Azimutt stocke toutes les données applicatives (schémas, diagrammes, dispositions, utilisateurs, sources) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods y accèdent par l'intermédiaire du conteneur d'accompagnement **Cloud SQL Auth Proxy** sur `127.0.0.1` (TLS terminé par le proxy, d'où `DATABASE_ENABLE_SSL=false`). Lors du premier déploiement, un job d'initialisation crée la base de données et le rôle applicatifs ; Azimutt exécute ensuite ses propres migrations Ecto au démarrage.

- **Console :** SQL → sélectionnez l'instance pour consulter les connexions, sauvegardes, indicateurs (flags) et métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Filestore (NFS) & Cloud Storage {#c-cloud-filestore-nfs--cloud-storage}

Le NFS est **désactivé par défaut** (`enable_nfs = false`) ; s'il est activé, il est monté sur `nfs_mount_path`, mais il n'est pas relié au chemin de stockage d'Azimutt et n'a aucun effet sur ce dernier.

Un compartiment **Cloud Storage**, `gcs-<application_name><prefix>-storage`, est provisionné et monté dans le pod sur `/app/uploads` par défaut (via GCS Fuse CSI). Azimutt conserve le contenu de chaque projet « stocké dans Azimutt » sous forme de fichier dans `./uploads` (`FILE_STORAGE_ADAPTER = local`) ; le point d'entrée lie également `/app/bin/uploads` au point de montage. Postgres ne contient que la ligne du projet, et non son contenu.

- **Les projets stockés survivent à un redémarrage.** Testé sur un site GKE réel le 25 décembre 2026 : un nouveau projet était toujours présent, identique, après un redémarrage et après un second apply. Sans le point de montage, le fichier se trouve à l'intérieur du conteneur et disparaît après un redémarrage.
- **Vos propres `gcs_volumes` sont ajoutés à ce point de montage.** Le montage n'est omis que si un autre élément occupe déjà `/app/uploads` : une entrée `gcs_volumes` avec ce `mount_path`, le disque partagé (`enable_nfs` avec `nfs_mount_path = "/app/uploads"`), ou un disque persistant (`stateful_pvc_enabled` avec `stateful_pvc_mount_path = "/app/uploads"`). Les fichiers de projet résident alors sur ce montage à la place. Vérifié dans un plan, non sur un site en cours d'exécution.
- **`create_cloud_storage = false` :** le module ne crée aucun compartiment mais en monte tout de même un. Créez d'abord un compartiment nommé `gcs-<application_name><prefix>-storage`, sous peine de voir le site refuser de démarrer (comportement issu du code, non testé).
- **Sites existants :** les fichiers de projet enregistrés avant cette mise à jour se trouvent à l'intérieur du conteneur. Ils sont perdus lorsque la mise à jour remplace le conteneur. Rien ne les copie. Téléchargez chaque projet stocké depuis Azimutt avant d'appliquer la mise à jour.

- **Console :** Filestore → Instances ; Cloud Storage → Buckets (Compartiments).
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour le provisionnement NFS, les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

La clé de chiffrement Phoenix **`SECRET_KEY_BASE`** est générée automatiquement et stockée dans Secret Manager (utilisée pour signer et chiffrer les cookies de session). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~secret-key-base"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation.

### E. Cloud Build & Artifact Registry {#e-cloud-build--artifact-registry}

L'image d'Azimutt est un wrapper léger construit FROM `ghcr.io/azimuttapp/azimutt` ; Cloud Build produit l'image encapsulée qui est mise en miroir dans Artifact Registry (`enable_image_mirroring = true`). S'agissant d'une image reconstruite/mise en miroir, App_GKE définit `imagePullPolicy = Always` de sorte que les nœuds ne servent jamais une couche mise en cache obsolète.

- **Console :** Cloud Build → History (Historique) ; Artifact Registry → Repositories (Dépôts).
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts docker images list <region>-docker.pkg.dev/$PROJECT/<repo> --include-tags
  ```

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée par le biais d'une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`). Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements. `session_affinity = ClientIP` permet de maintenir un client épinglé à un seul pod.

**La connexion nécessite HTTPS.** Le cookie de session d'Azimutt n'est transmis que via HTTPS. Avec `enable_custom_domain = false`, le site dispose d'une adresse HTTP standard et personne ne peut se connecter. La configuration par défaut (`enable_custom_domain = true`, HTTPS via la Gateway) fonctionne.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails relatifs aux adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux de sortie standard (stdout/stderr) des pods sont acheminés vers Cloud Logging ; les métriques de GKE et Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité et des politiques d'alerte optionnels sont disponibles. Les lignes `cloud-entrypoint` affichent le chemin résolu `DATABASE_URL`, `PHX_HOST` et `PORT`.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Azimutt {#3-azimutt-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il crée de manière idempotente le rôle applicatif (`LOGIN CREATEDB`) et la base de données, accorde les privilèges `ALL` sur la base de données et le schéma `public`, et définit le propriétaire du schéma (`ALTER`) — Azimutt a besoin de droits DDL complets car il exécute ses propres migrations. Le job signale ensuite au conteneur d'accompagnement Auth Proxy de s'arrêter (`/quitquitquit`) afin que le pod du Job se termine. Opération réexécutable sans risque.
- **Les migrations s'exécutent au démarrage.** La commande du conteneur est `/app/bin/migrate && /app/bin/server`, ce qui permet à Ecto d'appliquer les migrations en attente à chaque démarrage avant que le point de terminaison Phoenix ne s'attache. La mise à niveau de `application_version` applique automatiquement les modifications de schéma.
- **Le câblage de la base de données à l'exécution est composé par le point d'entrée.** Sur GKE, `DATABASE_URL` est construit sur la boucle de rétroaction d'Auth Proxy (`127.0.0.1`) avec `DATABASE_ENABLE_SSL=false`, et `PORT` prend par défaut la valeur 4000 (GKE ne l'injecte pas automatiquement). `PHX_HOST` est dérivé de l'URL de service injectée.
- **`SECRET_KEY_BASE` est stable et virtuellement immuable.** Sa rotation invalide tous les cookies de session actifs — tous les utilisateurs sont déconnectés. N'effectuez cette rotation que pendant une fenêtre de maintenance.
- **Chemin de santé.** La sonde de démarrage cible la racine Phoenix `/` et la sonde de vivacité (liveness) `/health`, toutes deux avec un délai initial de 60 secondes. La sonde de vivacité est également répliquée dans la vérification de santé (health check) de la Gateway, qui exige un code 200 littéral ; elle ne doit donc pas pointer sur `/`. Les sondes et `container_port` doivent impérativement être configurés sur le port **4000**, sous peine de voir le pod refuser d'atteindre l'état Ready.
- **Configuration initiale.** Accédez au service via son adresse IP LoadBalancer externe (ou son domaine personnalisé) et créez le premier compte Azimutt via la page d'inscription. L'inscription est ouverte par défaut — restreignez l'accès par la suite.
- **Inspecter l'exécution du job d'initialisation :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Azimutt sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses électroniques disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à l'ensemble des ressources. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `azimutt` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Azimutt` | Nom explicite affiché dans l'interface utilisateur de la plateforme. |
| `application_version` | `latest` | Build d'Azimutt à exécuter. Azimutt ne publie aucune version numérotée, mais uniquement le tag dynamique `main`. `latest` désigne le build testé de `main`, figé par son empreinte, de sorte qu'un site ne change pas de lui-même. Pour passer à un build plus récent, effectuez une sauvegarde, définissez `main@sha256:<digest of that build>` et appliquez. Une valeur brute `main` suit chaque nouveau build sans phase de test et est déconseillée. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `min_instance_count` | `1` | Nombre minimal de réplicas ; GKE ne prend pas en charge la mise à l'échelle à zéro. |
| `max_instance_count` | `5` | Nombre maximal de réplicas. |
| `container_port` | `4000` | Phoenix écoute sur le port 4000 ; les sondes et le port du Service doivent correspondre. |
| `enable_cloudsql_volume` | `true` | Conteneur d'accompagnement Auth Proxy pour la connexion à la base de données `127.0.0.1` ; requis. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service Kubernetes. |
| `workload_type` | `null` | Deployment par défaut ; se résout automatiquement en StatefulSet si `stateful_pvc_enabled = true`. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) pour qu'un client reste sur le même pod. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Laisser non défini — Azimutt conserve les fichiers de projet dans le compartiment de stockage monté et tout le reste dans Postgres. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité lors des mises à niveau des nœuds. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai de 60s, fenêtre d'échec de 30 × 15s | Sonde de démarrage (startup) ; prévoir du temps pour les migrations au premier démarrage. Doit cibler le port 4000. |
| `liveness_probe` | HTTP `/health`, délai de 60s | Sonde de vivacité (liveness) ; sert également de vérification de santé pour la Gateway, qui exige un code 200 littéral. |
| `startup_probe_config` / `health_check_config` | HTTP `/`, sondes d'infrastructure au niveau d'App_GKE | Sondes structurées. |
| `uptime_check_config` | désactivé, chemin `/` | Test de disponibilité (uptime check) Cloud Monitoring optionnel. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut : aucun élément de ce module n'écrit sur le point de montage NFS. Azimutt écrit les fichiers de projet avec `FILE_STORAGE_ADAPTER = local` dans `/app/uploads`, où le compartiment de stockage est monté par défaut, de sorte qu'ils survivent à un redémarrage sans nécessiter de NFS. |
| `nfs_mount_path` | `/opt/azimutt/storage` | Chemin de montage à l'intérieur du conteneur. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Désactivé par défaut — Azimutt utilise PostgreSQL (Oban) pour les tâches d'arrière-plan, et non Redis. |
| `redis_host` | `""` | Point de terminaison Redis (uniquement si une fonctionnalité en aval l'exige). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_database_name` | `azimutt` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `azimutt` | Utilisateur de la base de données applicative. Immuable après le premier déploiement. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groups 19–22 — Custom Domain, IAP, Cloud Armor, VPC-SC {#groups-1922--custom-domain-iap-cloud-armor-vpc-sc}

Comportement standard d'App_GKE — `enable_custom_domain`, `reserve_static_ip`, `enable_iap`, `enable_cloud_armor`, `enable_vpc_sc`, `enable_audit_logging`. Consultez [App_GKE](App_GKE.md).

> Une personne autorisée à accéder à une application via IAP passe également la connexion Google des autres applications protégées par IAP dans le même projet : n'en prévoyez qu'une seule par projet, ou attribuez les mêmes accès aux mêmes personnes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | Adresse ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances (map) des ClusterIP pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL d'accès à Azimutt. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données applicative / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Compartiments Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms du job de configuration et du job d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan-time) — une réplique de lecture sans sa base principale, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites, un `quota_memory_*` sous forme de nombre entier brut. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant la création de toute ressource. La plupart des erreurs ci-dessous sont donc détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `SECRET_KEY_BASE` (généré automatiquement) | Ne jamais effectuer de rotation en dehors d'une fenêtre de maintenance | Critique | Sa rotation invalide tous les cookies de session actifs : tous les utilisateurs sont déconnectés. |
| `application_database_name` / `application_database_user` | À définir une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données ou le rôle et isole l'ensemble des données Azimutt. |
| `container_port` | `4000` | Critique | L'élément de point d'entrée utilise par défaut `PORT=4000` sur GKE ; un port de service ou un port de sonde non concordant atteint un port inactif et le pod ne passe jamais à l'état Ready. |
| `enable_cloudsql_volume` | `true` | Critique | Le sidecar Auth Proxy fournit la connexion de base de données `127.0.0.1` ; le désactiver laisse Azimutt sans base de données et bloque le boot `db-init`. |
| `enable_nfs` | `false` | Faible | Son activation provisionne Filestore, mais n'a aucun effet sur Azimutt lui-même — `FILE_STORAGE_ADAPTER` n'est jamais pointé vers le montage NFS. Les fichiers du projet vont vers `/app/uploads` (le bucket de stockage monté) indépendamment de ce paramètre. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum supérieur ou égal à 1 ; la règle de validation rejette les valeurs non valides. |
| `application_version` | `latest` (le build testé) | Élevé | Build d'Azimutt à exécuter. Azimutt ne publie aucune version numérotée, seulement le tag glissant `main`. `latest` désigne le build testé de `main`, figé par son empreinte (digest), garantissant qu'un site ne se modifie pas de manière autonome. Pour passer à un build plus récent, effectuez une sauvegarde, définissez `main@sha256:<digest of that build>` et lancez un apply. Un simple `main` suit chaque nouveau build sans test et est déconseillé. |
| `session_affinity` | `ClientIP` | Moyen | Sans affinité de session (stickiness), les sessions de l'interface utilisateur basculent d'un pod à l'autre. |
| `enable_iap` / domaine personnalisé | Restreindre après le premier compte | Élevé | L'inscription est ouverte par défaut ; laisser le LoadBalancer accessible publiquement permet à n'importe qui de créer un compte. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les nombres entiers bruts sont traités comme des octets et bloquent toute planification de pods dans l'espace de noms. |
| `enable_redis` | `false` | Faible | Azimutt utilise Postgres/Oban, pas Redis — l'activer n'a aucun effet sur Azimutt lui-même. |

---

Pour connaître le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez la documentation de **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Azimutt et partagée avec la variante Cloud Run est décrite dans **[Azimutt_Common](Azimutt_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Azimutt sur GKE Autopilot](../labs/Azimutt_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Azimutt sur Google Cloud Run](Azimutt_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [Azimutt Common — Configuration applicative partagée](Azimutt_Common.md) — la configuration partagée par les deux cibles de déploiement.
