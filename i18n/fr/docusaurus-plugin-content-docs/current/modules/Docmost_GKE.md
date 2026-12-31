---
title: "Docmost sur GKE Autopilot"
description: "Référence de configuration pour déployer Docmost sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Docmost_GKE.md @ 2ea88681 sha256:7370d85460af -->

# Docmost sur GKE Autopilot {#docmost-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Docmost_GKE.png" alt="Docmost on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Docmost est une plateforme de documentation et un wiki collaboratif open-source en temps réel
(alternative à Confluence/Notion) construite sur NestJS. Ce module déploie Docmost sur
**GKE Autopilot** au-dessus du module socle [App_GKE](App_GKE.md), qui provisionne et
gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Docmost ainsi que sur la manière de les explorer et de les exploiter
depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs
à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie
du déploiement — reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Docmost sur RAD, et comment cela se compare {#what-docmost-costs-on-rad-and-how-that-compares}

**Docmost sur le module GKE Autopilot de RAD coûte environ 110,13 $ US par mois, sans licence par utilisateur.** À titre de comparaison, le plan Business hébergé de Docmost coûte au moins 60 $ US par mois (6 $ US par utilisateur, minimum de 10 utilisateurs). Un serveur autogéré revient moins cher en espèces, mais vous devez alors gérer vous-même la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau. Pour un coût minimal, le [guide Cloud Run](Docmost_CloudRun.md) permet de faire tourner le même Docmost pour environ 82,03 $ US par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin que de manière occasionnelle (études, démo, activité saisonnière), un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui fait passer ces 110,13 $ US à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et aucun frais en cas de suppression ou de build en échec (jusqu'à 10 builds en échec par jour en UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **110,13 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **125 crédits par jour**, soit environ 3 750 par mois (environ 375 $ US au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum de crédits achetés est maintenu en réserve |

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Go | 39,68 $ US |
| Cloud SQL for PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite machine virtuelle) | 13,43 $ US |
| Cloud NAT et mise en réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les appli GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 110,13 $ US** |

### Comment cela se compare {#how-it-compares}

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Docmost, plan Business (10 utilisateurs) | 60 $ US par mois (annuel), minimum de 10 utilisateurs | Docmost |
| **RAD, GKE Autopilot, votre propre projet** | **Environ 110,13 $ US** | L'automatisation de RAD, dans votre projet |
| **RAD, GKE Autopilot, un projet géré par RAD** | **Environ 285 $ US** | RAD |

- Le plan Business de Docmost ajoute le SSO et des permissions avancées que l'édition open-source **Community** — celle que RAD déploie — n'inclut pas ; ne comparez avec le plan Business que si vous avez réellement besoin de ces fonctionnalités. Le niveau Community gratuit de Docmost est le logiciel auto-hébergé que RAD automatise pour vous.
- Le coût des licences sur le propre plan de Docmost augmente avec chaque utilisateur ajouté au-delà de dix ; le coût de RAD correspond à l'infrastructure, qui ne change pas lorsque vous ajoutez un nouvel éditeur.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Docmost s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien
au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans les 30 jours pour un coût proche de zéro.** Cela convient beaucoup mieux à un Docmost dont vous n'avez besoin qu'occasionnellement (études, démo, activité saisonnière) que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : elle le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est engendré pendant cette attente. Contrairement à la suppression d'un seul module, cela ne supprime pas Cloud SQL, la machine virtuelle NFS ou le pod GKE un par un — le projet tout entier et tout ce qu'il contient s'arrête simplement.
- **La restauration est une vérification, pas un re-build.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un re-build, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 375 $ US par mois nécessaires pour le maintenir en marche.** Déployez Docmost, utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le nombre d'heures où Docmost a réellement été en ligne.
- **Prérequis.** Vous devez être propriétaire du projet (et non d'un projet "apportez votre propre projet" pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est soumise aux mêmes conditions que la création d'un nouveau projet : le solde de vos crédits achetés doit toujours dépasser le seuil minimum du palier (100 crédits pour le palier bac à sable, ce qui convient à la plupart des utilisations d'étude et de démo). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé les données et souhaitez les conserver, copiez une sauvegarde à l'extérieur (vers Google Drive ou un bucket externe au projet) avant de supprimer, de la même manière que pour le flux de travail de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte qu'il ne se réduit jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $ US), et environ une heure, car RAD recrée le projet et les services partagés avant Docmost. La suppression permet d'économiser de l'argent dès lors que Docmost resterait autrement inutilisé pendant environ **5 jours ou plus** dans votre propre projet (environ 3,67 $ US par jour), ou environ **2 jours ou plus** dans un projet géré par RAD (125 crédits par jour).
- **Supprimez tout ce que Docmost utilise.** La majeure partie du coût d'exécution provient de la base de données et de la machine virtuelle NFS/cache. Elles ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, la supprimer alors qu'un autre élément partage le projet n'économise que la partie calcul propre à Docmost.
- **Conservez d'abord vos données.** Les sauvegardes de base de données nocturnes sont écrites dans un bucket à l'intérieur du déploiement, et ce bucket est supprimé avec lui. Avant de supprimer, copiez la dernière sauvegarde sur Google Drive ou sur un bucket que vous conservez.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Docmost dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute Docmost pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le ZAR et le KES, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais propres de RAD et estimations de crédits journaliers provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Suppression et restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes et la période de pause/restauration. [Tarifs de Docmost](https://docmost.com/pricing) pour les chiffres du plan Business ;

## 1. Vue d'ensemble {#1-overview}

Docmost s'exécute en tant que charge de travail web Node.js (NestJS) sur le port 3000. Le déploiement connecte
un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods NestJS sur le port 3000, mis à l'échelle horizontalement entre 1 et 3 réplicas |
| Base de données | Cloud SQL for PostgreSQL 15 | Requis — Docmost ne prend pas en charge MySQL ou d'autres moteurs |
| Cache et collaboration | Redis | **Requis** pour l'édition en temps réel et les files d'attente d'arrière-plan ; activé par défaut |
| Stockage de fichiers | Filestore / NFS | Pièces jointes écrites sur le volume basé sur NFS à l'emplacement `/app/data/storage` |
| Stockage d'objets | Cloud Storage | Un bucket de données provisionné automatiquement (inutilisé par le pilote `local` par défaut) |
| Secrets | Secret Manager | `APP_SECRET` généré automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la couche
  d'application partagée ; la sélection de tout autre moteur entraîne l'échec du démarrage.
- **Redis est requis et activé par défaut.** Docmost utilise Redis pour l'édition collaborative
  en temps réel et les files d'attente de jobs d'arrière-plan. `enable_redis = true` est la valeur
  par défaut ; laisser `redis_host` vide colocalise Redis sur la machine virtuelle du serveur NFS.
- **NFS est activé par défaut** (`enable_nfs = true`, `nfs_mount_path = /app/data/storage`).
  Le pilote de stockage `local` de Docmost y écrit les pièces jointes téléchargées afin qu'elles survivent aux redémarrages des pods et soient partagées entre les réplicas.
- **`APP_SECRET` est généré automatiquement** et stocké dans Secret Manager (également
  matérialisé dans un Secret Kubernetes via le chemin des valeurs de secrets explicites). Il signe
  et chiffre les sessions et les données sensibles et ne doit jamais être permuté après le premier démarrage
  sans fenêtre de maintenance.
- **La base de données est rejointe via le sidecar Cloud SQL Auth Proxy sur `127.0.0.1`**
  (boucle locale en clair, `sslmode=disable`) — le point d'entrée se ramifie sur `DB_HOST` pour
  sélectionner la forme de connexion et le mode SSL appropriés par plateforme.
- **Une image personnalisée est construite via Cloud Build** (`container_image_source = "custom"`,
  base `docmost/docmost:latest`) enveloppant l'image officielle avec le point d'entrée qui
  assemble `DATABASE_URL` / `REDIS_URL` / `APP_URL`. Les images reconstruites se déploient avec
  `imagePullPolicy=Always`.
- **Un minimum de 1 réplica est maintenu** (`min_instance_count = 1` ; GKE ne prend pas en charge
  la mise à l'échelle à zéro) pour que le wiki et le point de terminaison de collaboration restent toujours accessibles.
- **Le premier administrateur est créé pour vous**, avec un mot de passe généré dans Secret Manager. La
  sortie `admin_password_secret` indique le nom du secret.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Docmost {#a-gke-autopilot--the-docmost-workload}

Les pods Docmost sont planifiés sur Autopilot, qui facture le processeur et la mémoire que les pods
demandent réellement. L'autoscaling horizontal de pods (Horizontal Pod Autoscaling) dimensionne le déploiement entre le nombre minimal
et maximal de réplicas. Les pièces jointes résidant sur le volume NFS partagé, le déploiement utilise
la stratégie `Recreate` pour les mises à jour afin d'éviter que deux pods n'écrivent le même état NFS/BDD lors d'un déploiement progressif (rollout).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Docmost pour voir
  les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail
(Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Docmost stocke toutes les données applicatives (espaces, pages, commentaires, utilisateurs, permissions) dans une
instance gérée Cloud SQL for PostgreSQL 15. Les pods l'atteignent de manière privée par l'intermédiaire du sidecar
**Cloud SQL Auth Proxy** sur `127.0.0.1` (boucle locale en clair) ; aucune IP publique
n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données applicative et
l'utilisateur ; Docmost applique ensuite automatiquement ses propres migrations de schéma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données (`docmost`), l'utilisateur (`docmost`) et le secret Secret Manager
détenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le
modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Redis (collaboration en temps réel et files d'attente) {#c-redis-real-time-collaboration--queues}

Redis est **activé par défaut** et est requis pour l'éditeur collaboratif en temps réel de Docmost
et le traitement des jobs d'arrière-plan. Lorsque `redis_host` est laissé vide et que `enable_nfs`
est vrai, l'IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis ; définissez `redis_host`
(et éventuellement `redis_auth`) pour pointer vers un Redis géré/externe à la place.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm REDIS_URL is assembled inside the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- node -p 'process.env.REDIS_URL ? "REDIS_URL is set" : "REDIS_URL is missing"'
  ```

### D. Cloud Storage et stockage de fichiers NFS {#d-cloud-storage--nfs-file-storage}

Docmost écrit les pièces jointes téléchargées sur son pilote de stockage `local` à
`/app/data/storage`, pris en charge par le volume **NFS** afin que les fichiers persistent lors des redémarrages des pods
et soient partagés entre les réplicas. Un bucket de données **Cloud Storage** dédié est également
provisionné automatiquement (disponible si vous basculez Docmost vers un pilote de stockage d'objets).

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager :
`APP_SECRET` (utilisé pour signer et chiffrer les sessions et les données sensibles). Sur GKE, il est également
matérialisé dans un Secret Kubernetes. Le mot de passe de la base de données est géré séparément par
le module socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~docmost"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  kubectl get secret -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation du Secret Store CSI.

### F. Mise en réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP de Cloud Load Balancing externe
(`service_type = LoadBalancer`). Un domaine personnalisé avec un certificat géré par Google peut
être activé, et une adresse IP statique peut être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques de GKE et de Cloud SQL vont vers Cloud
Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Docmost {#3-docmost-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant
  `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy,
  crée de manière idempotente la base de données applicative et l'utilisateur, accorde les privilèges, puis signale au
  sidecar proxy de s'arrêter pour que le job puisse se terminer. Le job peut être relancé en toute sécurité.
- **Les migrations s'exécutent automatiquement au démarrage.** Docmost exécute ses propres migrations de schéma à
  chaque démarrage, de sorte que la mise à niveau de la version de l'application
  applique les modifications de schéma sans étape de migration distincte.
- **`APP_SECRET` est immuable après le premier démarrage.** Il est généré une seule fois et écrit dans
  Secret Manager (et un Secret Kubernetes). Le permuter invalide toutes les sessions existantes
  et rend irrécupérables les données chiffrées avec l'ancienne valeur — ne le faites pivoter que lors
  d'une fenêtre de maintenance planifiée.
- **`APP_URL` doit correspondre à l'URL accessible.** Il est injecté en tant qu'URL de service
  interterne/prédite et utilisé pour les liens absolus et le WebSocket de collaboration. Une fois l'adresse IP externe du LoadBalancer (ou le domaine personnalisé) connue, définissez `APP_URL` sur cette URL externe
  via `environment_variables` (ou patchez le déploiement) :
  ```bash
  kubectl set env deploy/<service-name> -n "$NAMESPACE" APP_URL="https://docmost.example.com"
  ```
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/health` — le point de terminaison public
  200 de Docmost. Prévoyez environ 2 minutes au premier démarrage pendant l'exécution des migrations.
- **Premier administrateur.** Le module crée `admin@example.com` avant que le site ne soit public. Lisez
  le mot de passe généré, connectez-vous et modifiez les deux dans Docmost :
  ```bash
  gcloud secrets versions access latest --project "$PROJECT" --secret=<admin_password_secret output>
  ```
- **Rebuilds de builds personnalisés.** L'image étant construite sur mesure, les images reconstruites réutilisent un
  tag de version ; App_GKE définit `imagePullPolicy=Always` afin que les nœuds récupèrent la nouvelle image
  plutôt que de servir une couche en cache obsolète.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour Docmost sont répertoriés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et d'alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts et de la propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `docmost` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Docmost` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | `latest` installe la version avec laquelle ce module a été testé (0.98.2). Définissez une autre version pour la choisir vous-même. |

### Groupe 4 — Conteneur et dimensionnement {#group-4--container--scale}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner l'infrastructure uniquement. |
| `container_image_source` | `custom` | Docmost est construit à partir d'un Dockerfile personnalisé enveloppant l'image officielle. |
| `container_image` | `docmost/docmost:latest` | Image de base en amont que le build personnalisé enveloppe. |
| `container_port` | `3000` | Docmost écoute sur le port 3000. |
| `min_instance_count` | `1` | Nombre minimal de réplicas ; GKE exige ≥ 1 (pas de mise à l'échelle à zéro). |
| `max_instance_count` | `3` | Nombre maximal de réplicas. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour la connexion en boucle locale (loopback). |
| `enable_image_mirroring` | `true` | Mettre en miroir (mirror) l'image construite dans Artifact Registry avant le déploiement. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les valeurs principales (`NODE_ENV`, `STORAGE_DRIVER`, `APP_URL`) sont définies automatiquement — ne définissez pas `APP_SECRET`, `DATABASE_URL` ou `REDIS_URL` ici. |
| `secret_environment_variables` | `{}` | Correspondance variable d'environnement → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service Kubernetes. |
| `workload_type` | `null` | Résout vers `Deployment` (sans état ; l'état réside dans Postgres/NFS). |
| `session_affinity` | `ClientIP` | Le routage persistant (sticky routing) maintient le WebSocket de collaboration d'un client sur un seul pod. |
| `namespace_name` | `""` | Espace de noms (par défaut, l'espace de noms dérivé par application). |
| `termination_grace_period_seconds` | `30` | Secondes à attendre après SIGTERM avant SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources NetworkPolicy Kubernetes. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Laisser désactivé — Docmost conserve son état dans PostgreSQL et un partage NFS, et non dans des PVC par pod. |
| `stateful_pvc_size` | `10Gi` | Taille des PVC par pod (uniquement si un StatefulSet est choisi). |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` / `quota_memory_requests` / `quota_memory_limits` | `false` / `""` / `""` | **Non référencé** — tout le bloc du Groupe 8 est déclaré uniquement pour la compatibilité des interfaces ; il n'a aucun effet sur le déploiement de ce module. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité lors des mises à niveau des nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles lors des perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/api/health` délai de 60 s | Sonde de démarrage (startup probe). Prévoyez environ 2 minutes au premier démarrage. |
| `health_check_config` | HTTP `/api/health` | Sonde de vivacité. |
| `uptime_check_config` | _(défini)_ | Test de disponibilité Cloud Monitoring facultatif (point de terminaison public). |
| `alert_policies` | `[]` | Politiques d'alerte de métriques facultatives. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est **activé** par défaut — prend en charge le chemin des pièces jointes `/app/data/storage`. |
| `nfs_mount_path` | `/app/data/storage` | Chemin de montage correspondant au pilote de stockage local de Docmost. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[]` | Buckets supplémentaires au-delà du bucket de données provisionné automatiquement. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse via le pilote CSI. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage Artifact Registry. |

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Requis** — Docmost utilise Redis pour l'édition en temps réel et les files d'attente. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — Docmost requiert PostgreSQL 15. |
| `application_database_name` | `docmost` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `docmost` | Utilisateur de la base de données applicative. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |

Toutes les autres entrées suivent le comportement standard d'[App_GKE](App_GKE.md).

---

### Groupe 17 — Sauvegarde et restauration {#group-17--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `APP_SECRET` : les jetons OAuth des intégrations ; les clés API sont également signées avec. Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde la nomme dans son journal (log). Une restauration ne s'arrête pas pour elle : avec une autre clé, tout le reste est là, seule cette clé ne l'est pas. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { APP_SECRET = "..." }`. Une clé n'est prise qu'au moment de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, section « Clés après une restauration ».

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de
localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Correspondance des ClusterIP pour les services spécifiques à une étape. |
| `service_external_ip` | Adresse IP du LoadBalancer externe (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Docmost. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données applicative. |
| `database_user` | Utilisateur de la base de données applicative. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la BDD (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit (audit logging) et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de admin@example.com. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans sa principale, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites, un quota de mémoire sous forme de nombre entier brut. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_SECRET` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Sa rotation invalide toutes les sessions et rend irrécupérables les données chiffrées avec l'ancienne valeur. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données ou l'utilisateur et détruit toutes les données. |
| `database_type` | `POSTGRES_15` | Critique | Docmost nécessite PostgreSQL 15 ; tout autre moteur empêche le démarrage. |
| `enable_redis` | `true` | Critique | L'éditeur en temps réel et les files d'attente de jobs de Docmost nécessitent Redis ; sa désactivation empêche l'application de fonctionner correctement. |
| `enable_nfs` | `true` | Élevé | Sans NFS, les pièces jointes importées atterrissent sur le disque éphémère du pod et sont perdues au redémarrage ou ne sont pas partagées entre réplicas. |
| `APP_URL` | LoadBalancer externe / URL du domaine | Élevé | Une URL incorrecte rompt les liens absolus et l'endpoint WebSocket de collaboration. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), le WebSocket de collaboration d'un client peut se reconnecter à un autre pod. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connexion PostgreSQL en boucle locale (loopback). |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; conserver 1 garantit que le wiki est toujours accessible. |
| `stateful_pvc_enabled` | laisser désactivé | Moyen | Les PVC par pod sont inutiles — Docmost conserve son état dans Postgres/NFS ; les activer ajoute des coûts et de la complexité. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'évacuer tous les pods simultanément pendant la maintenance. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration
d'application spécifique à Docmost partagée avec la variante Cloud Run est décrite dans
**[Docmost_Common](Docmost_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Docmost sur GKE Autopilot](../labs/Docmost_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Docmost sur Google Cloud Run](Docmost_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Docmost Common — Shared Application Configuration](Docmost_Common.md) — la configuration partagée par les deux cibles de déploiement.
