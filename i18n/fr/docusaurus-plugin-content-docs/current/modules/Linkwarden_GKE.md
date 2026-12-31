---
title: "Linkwarden sur GKE Autopilot"
description: "Guide de référence pour le déploiement de Linkwarden sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Linkwarden_GKE.md @ 2ea88681 sha256:d6663da33b00 -->

# Linkwarden sur GKE Autopilot {#linkwarden-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Linkwarden_GKE.png" alt="Linkwarden on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Linkwarden est un gestionnaire de favoris open source et auto-hébergé qui va bien au-delà de la simple sauvegarde de liens : chaque favori peut être automatiquement archivé sous forme de capture d'écran pleine page, de PDF et de snapshot « monolithe » à fichier unique grâce à une instance de Chrome sans tête (headless Chrome) intégrée. Vos liens continuent ainsi de fonctionner même si la page d'origine est modifiée ou disparaît. Ce module déploie Linkwarden sur **GKE Autopilot** au-dessus du module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Linkwarden, ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Linkwarden sur RAD et comment cela se compare {#what-linkwarden-costs-on-rad-and-how-that-compares}

**Linkwarden sur le module GKE Autopilot de RAD coûte environ 129 $ par mois dans un projet Google Cloud dont vous êtes propriétaire, plus des frais de module uniques de 110 crédits (11,00 $).** GKE convient parfaitement à Linkwarden lorsqu'il s'exécute aux côtés d'autres charges de travail Kubernetes ; le [module Cloud Run](Linkwarden_CloudRun.md) exécute le même Linkwarden pour environ 157 $ par mois. Si vous n'en avez besoin que de temps en temps, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui réduit le coût de 129 $ à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 110 crédits (11,00 $ au tarif de recharge) | 99,0 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, soit environ **129 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **131 crédits par jour**, soit environ 3 930 par mois (environ 393 $ au tarif de recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimal acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; la confirmation du déploiement ne l'affiche donc pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins avec un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; une deuxième application n'ajoute donc pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 Go | 72,16 $ |
| Cloud SQL for PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ |
| Cloud NAT et mise en réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **environ 129 $** |

### Comment cela se compare {#how-it-compares}

- **Linkwarden Cloud** (3 $/utilisateur/mois, 2,25 $ par an, jusqu'à 30 000 liens par utilisateur — [linkwarden.app/pricing](https://linkwarden.app/pricing)) est financièrement plus avantageux pour la plupart des tailles d'équipe que l'auto-hébergement sur GKE ; l'auto-hébergement se justifie par la souveraineté des données et l'absence de limite par lien, et non par le prix.
- Une instance GCE e2-standard-2 (2 vCPU / 8 Go, environ 49 $ par mois) offre une comparaison de taille plus proche pour de l'auto-gestion, sans compter la base PostgreSQL gérée, les sauvegardes et l'autoscaling des pods inclus par RAD.
- Ou consultez le [guide Cloud Run](Linkwarden_CloudRun.md) pour l'option la plus économique.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Linkwarden s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entièreté du projet et le restaurer dans les 30 jours pour un coût proche de zéro.** Cette option convient bien mieux à Linkwarden lorsque vous n'en avez besoin que de manière occasionnelle (projet de cours, démo, évaluation de courte durée) que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : elle le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un seul module, cette opération ne détruit pas Cloud SQL ou le calcul propre de Linkwarden un par un : c'est l'ensemble du projet et tout ce qu'il contient qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification, pas d'un rebuild, et une mise à jour ne facture jamais de nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le plancher du palier (le palier sandbox utilisé pour la plupart des études et des démos, fixé à 100 crédits, convient). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : le compartiment de sauvegarde (backup bucket) ne survit pas.** Les sauvegardes nocturnes de Linkwarden sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois que vous avez supprimé le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Linkwarden et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket extérieur au projet) avant la suppression, de la même manière que pour le flux de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte qu'il ne se met jamais à l'échelle à zéro de lui-même. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $), car RAD recrée le projet et les services partagés avant Linkwarden. La suppression ne permet de faire des économies que si Linkwarden devait autrement rester inutilisé pendant environ trois jours ou plus, que ce soit dans votre propre projet (environ 4,31 $ par jour) ou dans un projet géré par RAD (131 crédits par jour).
- **Tout supprimer ce que Linkwarden utilise.** La majeure partie du coût d'exécution provient généralement de la base de données. Celle-ci ne s'arrête que lorsque rien d'autre dans le projet ne l'utilise ; supprimer Linkwarden alors qu'un autre élément partage le projet ne permet donc d'économiser que la partie de calcul propre à Linkwarden.
- **Conservez vos données d'abord.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session Linkwarden pour une classe. Chaque participant dispose de Linkwarden dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un forfait défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place à l'avance, soit chaque participant paie pour sa propre place. Tout est supprimé à la fin de la session, et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute Linkwarden pour un client à partir d'un portefeuille isolé qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin de la prestation, le partenaire remet le projet au client, et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais RAD et estimation journalière de 101 crédits provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression douce (soft delete). [Tarification de Linkwarden Cloud](https://linkwarden.app/pricing). Les prix sont sujets à modification ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Linkwarden s'exécute sous la forme d'un pod Next.js unique. Le serveur web et un worker d'archivage en arrière-plan s'exécutent côte à côte dans le MÊME conteneur (via `concurrently`) — il n'y a pas de Deployment worker séparé. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Next.js + pod Chrome sans tête, 2 vCPU / 2 Go par défaut, `min_instance_count = 1` |
| Base de données | Cloud SQL for PostgreSQL 15 | Requis — le schéma Prisma de Linkwarden est exclusif à Postgres |
| Stockage d'objets | Cloud Storage (volume CSI GCS Fuse) | Monté sur `/data/data` par défaut pour les captures d'écran, PDF et monolithes archivés |
| Cache et file d'attente | Aucun | Le worker d'archivage interroge PostgreSQL directement ; aucune dépendance à Redis/BullMQ |
| Secrets | Secret Manager | Auto-généré `NEXTAUTH_SECRET` ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré, `reserve_static_ip = true` |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le schéma Prisma de Linkwarden intègre en dur le fournisseur `postgresql` ; sélectionner tout autre moteur interrompt la migration au premier démarrage.
- **`DATABASE_URL` se connecte via la boucle de rétroaction (loopback) de cloud-sql-proxy.** `enable_cloudsql_volume = true` est requis — il lance le conteneur d'accompagnement (sidecar) du proxy qui répond sur `127.0.0.1`, utilisé par le point d'entrée cloud avec `sslmode=disable` (le proxy termine déjà le TLS). Cela diffère de la variante Cloud Run, qui se connecte via l'IP privée brute avec `sslmode=require`.
- **`NEXTAUTH_URL` est dérivé automatiquement**, en ajoutant le suffixe requis `/api/v1/auth` à l'URL de service calculée.
- **`reserve_static_ip = true` par défaut.** Le fichier `NEXTAUTH_URL` de Linkwarden intègre l'URL du service au démarrage du conteneur ; une IP externe stable évite ainsi la condition de course (race condition) de repli sur le DNS interne documentée pour d'autres applications à URL auto-réféérente dans ce catalogue.
- **Un minimum de 1 réplica est maintenu** (GKE ne prend pas en charge la mise à l'échelle à zéro) afin que le worker d'archivage en arrière-plan intégré au conteneur continue de traiter la file d'attente.
- **Un maximum de 1 réplica par défaut** (`max_instance_count = 1`). Chaque conteneur exécute le worker d'archivage ; avec plusieurs réplicas, le même lien pourrait être archivé plusieurs fois. N'augmentez cette valeur que si vous l'acceptez. Aucun PodDisruptionBudget n'est créé tant que le maximum est de 1.
- **Chrome sans tête s'exécute dans le même processus que le serveur web.** Dimensionnez `container_resources` pour le pic de l'ensemble du conteneur (2 vCPU / 2 Go par défaut ; augmentez la mémoire à 4 Go pour des charges d'archivage lourdes).
- **Un volume GCS est monté automatiquement sur `/data/data`.** Il s'agit du chemin absolu vers lequel le code de stockage de Linkwarden résout `STORAGE_FOLDER`. L'ensemble du conteneur de l'image s'exécute en tant que root, aucun remplacement d'option de montage gcsfuse uid/gid n'est donc nécessaire (contrairement à d'autres modules GKE de ce catalogue).
- **Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée l'administrateur `admin_username` (par défaut `siteadmin`) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` détermine le choix : `auto`, `open` ou `closed`. L'administrateur ajoute les utilisateurs via l'administration des utilisateurs.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Linkwarden {#a-gke-autopilot--the-linkwarden-workload}

Les pods Linkwarden sont planifiés sur Autopilot, qui facture le CPU et la mémoire réellement demandés par les pods.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Linkwarden pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment fonctionnent Autopilot, l'autoscaling et le cycle de vie des charges de travail.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Linkwarden stocke toutes les données de l'application (favoris, collections, étiquettes, utilisateurs, métadonnées d'archives) dans une instance gérée Cloud SQL for PostgreSQL 15. Le sidecar cloud-sql-proxy (activé via `enable_cloudsql_volume = true`) écoute sur `127.0.0.1` ; le point d'entrée cloud s'y connecte `DATABASE_URL` avec `sslmode=disable`. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et l'utilisateur ; Linkwarden exécute ensuite son propre `prisma migrate deploy` à chaque démarrage de conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour connaître le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage (contenu archivé) {#c-cloud-storage-archived-content}

Un bucket **Cloud Storage** dédié est provisionné automatiquement et monté via le pilote CSI GCS Fuse sur `/data/data` par défaut — le chemin absolu vers lequel le code de stockage de Linkwarden résout `STORAGE_FOLDER` à l'exécution.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_GKE](App_GKE.md) pour connaître les options du pilote CSI GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager : `NEXTAUTH_SECRET` (il signe les jetons JWT de session NextAuth). Il est matérialisé dans l'espace de noms et injecté en tant que variable d'environnement de pod. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les détails d'injection et de rotation.

### E. Mise en réseau et ingress {#e-networking--ingress}

Le service est exposé via un service Kubernetes `LoadBalancer` doté d'une IP statique réservée par défaut (`reserve_static_ip = true`). Un Ingress avec un domaine personnalisé et un certificat géré, Cloud CDN et Cloud Armor peut être superposé.

- **Console :** Kubernetes Engine → Services & Ingress ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les logs des conteneurs affluent vers Cloud Logging ; les métriques de GKE et de Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs.

- **Console :** Logging → Logs Explorer (Explorateur de logs) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100 -f
  ```

---

## 3. Comportement de l'application Linkwarden {#3-linkwarden-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte via le sidecar cloud-sql-proxy et crée de manière idempotente la base de données de l'application, l'utilisateur et attribue les privilèges. Le job peut être relancé en toute sécurité.
- **Les migrations de schéma s'exécutent à chaque démarrage.** L'image de base de Linkwarden `CMD` exécute `prisma migrate deploy` avant de démarrer les processus web et worker. La mise à niveau de la version de l'application applique donc automatiquement les modifications de schéma.
- **`NEXTAUTH_SECRET` est immuable après le premier démarrage.** Généré une seule fois et écrit dans Secret Manager. Sa rotation invalide toutes les sessions actives.
- **Worker d'archivage en arrière-plan.** Un processus distinct (`worker.ts`, exécuté via `concurrently` aux côtés du serveur web dans le même conteneur) interroge directement PostgreSQL et traite les liens en file d'attente par lots (`ARCHIVE_TAKE_COUNT`, par défaut `5`). Chaque lot lance des instances de Chrome sans tête pour la capture d'écran, de PDF ou de monolithe.
- **Chemin de santé (health path).** Les sondes de démarrage et de vivacité (liveness) utilisent par défaut `/` — Linkwarden ne dispose d'aucun point de terminaison de santé dédié confirmé. La sonde de démarrage laisse une marge généreuse pour le démarrage à froid de Next.js ainsi que l'initialisation de Chrome sans tête/Playwright.
- **Inspecter l'exécution des jobs :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Linkwarden sont répertoriés ; toutes les autres entrées sont héritées d'[App_GKE](App_GKE.md) avec leur comportement standard.

### Groupe 1 / 2 — Projet et identité {#group-1--2--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour les ressources régionales. |
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `linkwarden` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Linkwarden` | Nom explicite affiché dans la Console. |
| `application_version` | `latest` | Linkwarden publie une véritable balise `latest` en amont. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `{ cpu_limit="2000m", memory_limit="2Gi" }` | L'archivage par Chrome sans tête s'exécute dans le processus ; augmentez la mémoire à `4Gi` pour les charges de travail lourdes. |
| `min_instance_count` | `1` | GKE ne prend pas en charge la mise à l'échelle à zéro ; maintient le worker d'archivage actif. |
| `max_instance_count` | `1` | Limite supérieure du HPA (HPA upper bound). Par défaut à 1 : chaque conteneur exécute le worker d'archivage de Linkwarden ; avec plusieurs réplicas, le même lien peut être archivé plusieurs fois. |
| `container_port` | `3000` | Linkwarden (Next.js) écoute sur le port 3000. |
| `enable_cloudsql_volume` | `true` | Requis — lance le sidecar cloud-sql-proxy auquel se connecte le point d'entrée. |
| `enable_image_mirroring` | `true` | Met en miroir l'image Linkwarden dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : personne ne s'inscrit. `open` : toute personne connaissant l'adresse. |
| `admin_username` | `siteadmin` | Nom du premier compte. Utilisé une seule fois, sur un site ne comportant aucun compte. |
| `environment_variables` | `{}` | Variables d'environnement statiques. `DATABASE_URL`, `NEXTAUTH_URL` sont définies automatiquement — ne les définissez pas ici. |
| `disable_browser` | `false` | Définit `DISABLE_BROWSER` — ignore toutes les tâches d'archivage par Chrome sans tête. |
| `archive_take_count` | `5` | Liens traités par lot de worker en arrière-plan (`ARCHIVE_TAKE_COUNT`). |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | L'interface web publique nécessite une exposition externe. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) pour les cookies de session NextAuth. |
| `namespace_name` | `""` | Laisser vide pour générer automatiquement. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut — Linkwarden utilise plutôt un volume GCS par souci de simplicité. |
| `nfs_mount_path` | `/data/data` | Utilisé uniquement lorsque `enable_nfs = true`. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gcs_volumes` | `[]` (se replie sur une valeur par défaut intégrée) | Un volume de "stockage" par défaut monté sur `/data/data` est câblé automatiquement. Vos propres `gcs_volumes` y sont ajoutés. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — le schéma Prisma de Linkwarden est exclusif à Postgres. |
| `application_database_name` | `linkwarden` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `linkwarden` | Utilisateur de la base de données de l'application. |

### Groupe 19 — Domaine personnalisé, IP statique et mise en réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Le fichier `NEXTAUTH_URL` de Linkwarden intègre l'URL du service au démarrage — une IP stable évite une condition de course de repli sur le DNS interne. |
| `enable_custom_domain` | `true` | Provisionne un Ingress + un certificat géré pour les noms d'hôtes personnalisés. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non utilisé par Linkwarden — son worker d'archivage interroge directement PostgreSQL. Conservé pour la parité des variables du socle. |

---

### Groupe 17 — Sauvegarde et restauration {#group-17--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `NEXTAUTH_SECRET` : les jetons d'API sont signés avec cette clé, de sorte que les jetons créés avant cessent de fonctionner avec une autre clé. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde l'indique dans son journal. Une restauration ne s'arrête pas pour autant : avec une autre clé, tout le reste est présent, seule cette clé diffère. Conservez la valeur là où vous stockez vos copies de sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { NEXTAUTH_SECRET = "..." }`. Une clé n'est prise qu'au moment de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : guide App_GKE, « Clés après une restauration ».

## 5. Sorties (Outputs) {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` / `service_external_ip` | IP interne au cluster / IP externe. |
| `service_url` | URL pour accéder à Linkwarden. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, par défaut siteadmin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification (plan-time).** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment de la planification. La plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `NEXTAUTH_SECRET` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Sa rotation invalide toutes les sessions actives, forçant tous les utilisateurs à se reconnecter. Les jetons d'API cessent également de fonctionner. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données / l'utilisateur et détruit toutes les données. |
| `database_type` | `POSTGRES_15` (fixe) | Critique | Tout autre moteur interrompt totalement la migration Prisma au premier démarrage. |
| `enable_cloudsql_volume` | `true` (requis) | Critique | Sa désactivation supprime le sidecar cloud-sql-proxy dont dépend le point d'entrée — `DATABASE_URL` se connecte à rien. |
| `min_instance_count` | `1` | Élevé | Une mise à l'échelle à 0 (non prise en charge par défaut sur GKE) arrêterait le worker d'archivage en arrière-plan. |
| `container_resources.memory_limit` | `2Gi` minimum | Élevé | L'archivage par Chrome sans tête génère des erreurs de type OOM en deçà de ce seuil ; le serveur web peut continuer à répondre tandis que l'archivage échoue silencieusement. |
| `service_type` | `LoadBalancer` | Élevé | Définir `ClusterIP` sur une interface de favoris publique la rend inaccessible depuis un navigateur (un schéma de bug de copier-coller connu ailleurs dans ce catalogue). |
| `reserve_static_ip` | `true` | Moyen | `false` risque de faire en sorte que l'URL intégrée `NEXTAUTH_URL` de Linkwarden se résolve vers un DNS interne inaccessible si l'IP éphémère n'est pas connue au moment de l'apply. |
| `disable_browser` | `false` sauf si Chrome dysfonctionne | Moyen | Le laisser à `true` désactive inutilement tout l'archivage de captures d'écran, PDF et monolithes. |
| `gcs_volumes` | Utiliser la valeur par défaut intégrée | Moyen | Vos propres entrées sont ajoutées. Une entrée personnelle sur `/data/data` prend la place de celle par défaut : en présence d'un autre bucket à cet endroit, les archives existantes ne sont plus visibles. |

---

Pour le comportement du socle mentionné tout au long de ce document — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Linkwarden partagée avec la variante Cloud Run est décrite dans **[Linkwarden_Common](Linkwarden_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Linkwarden sur GKE Autopilot](../labs/Linkwarden_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Linkwarden sur Google Cloud Run](Linkwarden_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Linkwarden Common — Configuration applicative partagée](Linkwarden_Common.md) — la configuration partagée par les deux cibles de déploiement.
