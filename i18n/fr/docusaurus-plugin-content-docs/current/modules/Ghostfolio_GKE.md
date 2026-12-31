---
title: "Ghostfolio sur GKE Autopilot"
description: "Documentation de configuration pour déployer Ghostfolio sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Ghostfolio_GKE.md @ 2ea88681 sha256:199d3f6777ef -->

# Ghostfolio sur GKE Autopilot {#ghostfolio-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Ghostfolio_GKE.png" alt="Ghostfolio sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ghostfolio est une application de gestion de patrimoine open-source sous licence AGPL, conçue pour suivre la valeur nette, les portefeuilles d'investissement et l'allocation d'actifs sur plusieurs comptes et plateformes de courtage. C'est une alternative axée sur la confidentialité aux outils commerciaux de suivi de portefeuille. Ce module déploie Ghostfolio sur **GKE Autopilot**, au-dessus du module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Ghostfolio, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Ghostfolio sur RAD, et comment cela se compare {#what-ghostfolio-costs-on-rad-and-how-that-compares}

**Exécuter Ghostfolio dans votre propre projet Google Cloud coûte environ 106,53 $/mois en frais Google Cloud, en plus d'une redevance de module RAD unique de 110 crédits** (99 crédits — soit 10 % de moins — dans un projet géré par RAD). Ghostfolio est une application open-source de gestion de patrimoine pour le suivi de la valeur nette, des portefeuilles d'investissement et de l'allocation d'actifs sur plusieurs comptes et plateformes. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir la section « Mettre en pause gratuitement » ci-dessous.

*Ghostfolio est également disponible sur Cloud Run — consultez le [guide Cloud Run](Ghostfolio_CloudRun.md) pour l'option la moins coûteuse ; ce guide couvre la variante GKE.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (en une fois) | **99 crédits** (en une fois, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés au temps de build à la minute | Identique |
| Coût d'exécution Google Cloud | ~106,53 $/mois, facturé sur votre propre compte de facturation Google au tarif public | ~122 crédits/jour (~12,20 $/jour), mesurés à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | $/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD 10 Go | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **106,53 $** |

### Comment se situe la comparaison {#how-it-compares}

- Il n'existe pas de version hébergée ou cloud officielle de Ghostfolio avec laquelle comparer, la comparaison honnête se fait donc avec une infrastructure autogérée, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 1 Go — un Hetzner CPX22 (2 vCPU / 4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU / 4 Go (24 $/mois) ou le e2-standard-2 de Google Compute Engine (2 vCPU / 8 Go, ~49 $/mois) — est généralement moins cher que le tarif affiché par RAD ; un VPS d'une ou deux tailles en dessous le serait encore plus.
- Ce prix inférieur n'inclut pas le temps de l'administrateur : appliquer les correctifs du système d'exploitation, faire tourner les sauvegardes de base de données, renouveler les certificats TLS et surveiller les pannes. Les services gérés de RAD (Cloud SQL, Secret Manager et surveillance) font cela pour vous, ce qui constitue le véritable arbitrage, et non le prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'intérêt de RAD réside dans ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Ghostfolio s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — via la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression du seul module Ghostfolio, cela ne détruit pas un par un Cloud SQL, les machines virtuelles ou les ressources de calcul : l'ensemble du projet s'arrête simplement, et aucun frais n'est facturé pendant cette période puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de réassocier son compte de facturation, puis vous invite à exécuter un apply (Update) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucune ressource n'a été individuellement détruite, cet apply retrouve les mêmes ressources déjà en place : il s'agit d'une vérification et non d'un re-build, et un apply (Update) ne refacture jamais les frais de module. Les mises à jour (Updates) sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 99 crédits ne sont pas facturés à nouveau.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet — et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable (sandbox) utilisé pour la plupart des études ou démonstrations). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Un point important à noter : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce (soft delete) de Cloud Storage, telle que configurée par le module). Ne comptez donc plus dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Ghostfolio et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket externe au projet) avant de procéder à la suppression. Pour une installation par défaut sans données irremplaçables, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si Ghostfolio se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour arrêter de payer consiste à supprimer le déploiement et à le redéployer ultérieurement lorsque vous en aurez à nouveau besoin.

Un redéployement facture à nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne devient financièrement intéressante que si Ghostfolio devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéployement par rapport à son propre coût d'exécution : environ **4 jours ou plus** d'inactivité dans votre propre projet (au regard de sa facture Google Cloud d'environ ~106,53 $/mois), ou environ **2 jours ou plus** d'inactivité dans un projet géré par RAD (au regard de ses ~122 crédits/jour).

La majeure partie du coût d'exécution de Ghostfolio provient de la base de données et de la machine virtuelle partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; supprimer cette application alors qu'une autre partage le projet ne permet donc d'économiser que la part de calcul propre à cette application dans le total ci-dessus.

Conservez d'abord vos données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour un groupe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble, soit chaque participant paie sa part. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 monnaies, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** tarifs publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les tarifs propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause et de restauration.

## 1. Vue d'ensemble {#1-overview}

Ghostfolio s'exécute en tant que charge de travail web NestJS (Prisma ORM). Le déploiement associe un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | API NestJS + frontend Angular, 1 vCPU / 1 Go par défaut, un pod par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — l'ORM Prisma de Ghostfolio ne prend pas en charge MySQL |
| Cache et file d'attente | Redis (**obligatoire**, non optionnel) | Mise en cache des données de marché, sessions et gestion des files d'attente/jobs Bull |
| Secrets | Secret Manager | `ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY` générés automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | Service externe `LoadBalancer` par défaut ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; l'ORM Prisma de Ghostfolio ne prend pas en charge d'autres moteurs.
- **Redis est obligatoire et non optionnel.** Le point de terminaison de santé (health endpoint) de Ghostfolio vérifie directement la connectivité Redis, de sorte que l'application ne se déclare jamais saine sans lui.
- **`ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY` sont générés automatiquement** et stockés dans Secret Manager. Tous deux bloquent le démarrage. La rotation de `ACCESS_TOKEN_SALT` après le premier démarrage invalide tous les tokens de sécurité anonymes émis précédemment.
- **Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée l'administrateur avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` décide : `auto`, `open` ou `closed`. L'administrateur peut également ouvrir les inscriptions depuis la page d'administration ; avec `auto`, le module laisse ce choix intact.
- **`service_type = "LoadBalancer"` par défaut.** Ghostfolio est une interface web destinée au navigateur ; contrairement aux applications purement internes (bases de données, outils d'administration), elle nécessite donc un Service accessible publiquement.
- **Aucun stockage global de fichiers/médias n'est provisionné.** `enable_nfs` utilise par défaut `false` et `storage_buckets` est toujours vide.
- **`DATABASE_URL` est composé à l'exécution (runtime).** La chaîne de connexion Prisma de Ghostfolio est un DSN avec autorité d'URL ; sur GKE, le point d'entrée cloud (cloud entrypoint) utilise la boucle locale (loopback) `127.0.0.1` du sidecar cloud-sql-proxy avec `sslmode=disable` lorsque `enable_cloudsql_volume = true` est défini (valeur par défaut).

---

**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 26-12-2026, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et s'emparer de ses jobs en attente. Lors de la première mise à jour (update) après cette date, le site bascule vers ses propres bases de données, et l'ancien contenu est abandonné (une seule fois) : les utilisateurs peuvent devoir se reconnecter, et un job en attente à ce moment-là ne s'exécute pas. Avec `redis_host` défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. Les noms de ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Ghostfolio {#a-gke-autopilot--the-ghostfolio-workload}

Ghostfolio s'exécute en tant que déploiement Kubernetes (Deployment) derrière un Service. Autopilot gère automatiquement le dimensionnement des nœuds (node provisioning) et l'empaquetage (bin-packing).

- **Console :** Kubernetes Engine → Workloads → sélectionnez le Deployment.
- **CLI :**
  ```bash
  kubectl get deployment -n "$NAMESPACE"
  kubectl get pods -n "$NAMESPACE" -o wide
  kubectl describe deployment <deployment-name> -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" -l app=<app-label> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour le scaling, la stratégie de déploiement (rollout) et les budgets de perturbation de pods (pod disruption budgets).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Ghostfolio stocke toutes les données applicatives dans une instance gérée Cloud SQL pour PostgreSQL 15, accessible via un sidecar cloud-sql-proxy à l'écoute sur `127.0.0.1`. Lors du premier déploiement, un job d'initialisation crée la base de données applicative et le rôle associé.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

### C. Redis (obligatoire) {#c-redis-required}

Redis prend en charge la mise en cache des données de marché, les sessions et la gestion des files d'attente/jobs Bull.

- **CLI :**
  ```bash
  kubectl exec -it -n "$NAMESPACE" <pod-name> -- sh -c 'echo -e "PING\r" | nc $REDIS_HOST $REDIS_PORT'
  # Confirm the pod's injected Redis env vars:
  kubectl exec -n "$NAMESPACE" <pod-name> -- env | grep REDIS
  ```

### D. Secret Manager {#d-secret-manager}

Deux secrets cryptographiques sont générés automatiquement : `ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY`. Le mot de passe de la base de données est géré séparément par le module socle et synchronisé dans le cluster via `SecretSync`.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Réseau et ingress {#e-networking--ingress}

Le Service `LoadBalancer` par défaut expose une IP externe. Un Ingress Kubernetes doté d'un domaine personnalisé et d'un certificat géré peut être superposé via `enable_custom_domain`.

- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  kubectl get gateway -n "$NAMESPACE"
  ```

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux (logs) des conteneurs affluent automatiquement vers Cloud Logging par l'intermédiaire de l'agent de journalisation GKE ; les métriques sont transmises à Cloud Monitoring.

- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" resource.labels.namespace_name="'"$NAMESPACE"'"' --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Ghostfolio {#3-ghostfolio-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de `postgres:15-alpine`, créant de manière idempotente le rôle applicatif, la base de données et les droits associés.
- **Les migrations et le remplissage (seeding) s'exécutent à CHAQUE démarrage de conteneur**, au sein du même processus que le serveur. Le binaire amont `docker/entrypoint.sh` exécute `prisma migrate deploy`, puis `prisma db seed`, avant de lancer le serveur — en cas d'échec d'une migration, le conteneur plante bruyamment au lieu de faire tourner un pod sain face à une base de données vide.
- **`ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY` sont immuables après le premier démarrage.** La rotation de `ACCESS_TOKEN_SALT` invalide chaque token de sécurité émis précédemment. La rotation de `JWT_SECRET_KEY` déconnecte tous les utilisateurs.
- **Chemin de santé.** Les sondes de démarrage (startup) et de vivacité (liveness) ciblent `GET /api/v1/health`, qui vérifie À LA FOIS les connexions à la base de données ET à Redis, et retourne `503` tant que les deux ne sont pas saines.
- **Inspecter l'exécution des jobs :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Ghostfolio sont listés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `ghostfolio` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Le dépôt `ghostfolio/ghostfolio` sur Docker Hub publie un véritable tag `latest` — à épingler pour des builds reproductibles. |
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : personne ne s'inscrit. `open` : toute personne connaissant l'adresse. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_resources` | `{ cpu_limit="1000m", memory_limit="1Gi" }` | 1 vCPU / 1 Go suffit pour un usage typique. |
| `container_port` | `3333` | L'image `DEFAULT_PORT` de Ghostfolio. |
| `max_instance_count` | `1` | Nombre maximal de réplicas de pods. Valeur par défaut 1 : chaque conteneur exécute le calendrier de collecte de données de Ghostfolio, de sorte qu'avec plusieurs conteneurs, les mêmes données de marché sont récupérées une fois par conteneur. |
| `enable_cloudsql_volume` | `true` | Exécute le sidecar cloud-sql-proxy ; `DB_IP` résout vers `127.0.0.1` et le point d'entrée cloud utilise `sslmode=disable`. |
| `container_image_source` | `custom` | Cloud Build enveloppe l'image pré-buildée `ghostfolio/ghostfolio` avec un point d'entrée cloud léger. |

### Group 6 — Kubernetes Placement & Networking {#group-6--kubernetes-placement--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Ghostfolio est une interface web orientée navigateur — ne pas basculer vers `ClusterIP` sans chemin d'accès ingress séparé. |
| `namespace_name` | (généré automatiquement) | Espace de noms Kubernetes (namespace). |

### Groupe 15 — Base de données {#group-15--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_database_name` | `ghostfolio` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `ghostfolio` | Utilisateur de la base de données applicative. Mot de passe généré automatiquement dans Secret Manager. |

### Group 13 — Jobs & NFS {#group-13--jobs--nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. Aucun job de migration séparé — les migrations s'exécutent à l'intérieur du conteneur de l'application à chaque démarrage. |
| `enable_nfs` | `false` | Non requis — Ghostfolio n'utilise aucun stockage global de fichiers/médias. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/api/v1/health`, délai 30s, seuil de 12 échecs | Vérifie À LA FOIS la connectivité à la base de données ET à Redis. |
| `health_check_config` | HTTP `/api/v1/health`, délai 30s, seuil de 3 échecs | Même point de terminaison que la sonde de démarrage (startup probe). |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | OBLIGATOIRE — toujours acheminer sans condition, ne jamais conditionner à `redis_host != ""`. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis (sensible). Transmis à l'exécution sous forme d'alias dans la variable d'environnement `REDIS_PASSWORD` propre à Ghostfolio. |

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `service_url` | URL de l'application déployée (IP LoadBalancer, domaine personnalisé ou DNS interne). |
| `namespace` | Espace de noms Kubernetes (namespace). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données applicative / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `storage_buckets` | Toujours vide — Ghostfolio n'a pas besoin de stockage global de fichiers/médias. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `admin_password_secret` | Secret Secret Manager contenant le token de sécurité généré avec lequel l'administrateur se connecte (il n'y a pas de nom d'utilisateur). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ACCESS_TOKEN_SALT` (généré automatiquement) | Ne jamais faire tourner après le premier démarrage | Critique | Sa rotation invalide chaque token de sécurité émis précédemment. |
| `JWT_SECRET_KEY` (généré automatiquement) | Ne faire tourner que pendant une fenêtre de maintenance | Critique | Sa rotation invalide toutes les sessions actives. |
| `application_database_name` / `application_database_user` | À définir une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| `enable_redis` | `true`, toujours acheminé sans condition | Critique | Sans cela, le point de terminaison de santé de Ghostfolio ne se déclare jamais sain. |
| `service_type` | `LoadBalancer` | Élevé | Basculer vers `ClusterIP` sans chemin d'accès ingress séparé rend l'application injoignable depuis l'extérieur du cluster. |
| `enable_cloudsql_volume` | `true` | Élevé | Le désactiver supprime le sidecar proxy, de sorte que `DB_IP` se replie sur l'IP privée brute et que la logique de branchement `sslmode` du point d'entrée cloud ne correspond plus à une connexion de boucle locale (loopback). |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. |
| `restore_data_keys` | `{}` | mappage du nom de clé à la valeur | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `ACCESS_TOKEN_SALT` : le token de sécurité de chaque utilisateur, conservé sous forme de hachage réalisé avec ce sel (salt) ; sans ce sel, personne ne peut se connecter. Cette information ne figure pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de celle-ci, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { ACCESS_TOKEN_SALT = "..." }`. Une clé n'est capturée que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, « Clés après une restauration ».

---

Pour le comportement du module socle mentionné tout au long de ce document — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Ghostfolio partagée avec la variante Cloud Run est décrite dans **[Ghostfolio_Common](Ghostfolio_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Ghostfolio sur GKE Autopilot](../labs/Ghostfolio_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Ghostfolio sur Google Cloud Run](Ghostfolio_CloudRun.md) — la même application sur Cloud Run, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Ghostfolio Common — Configuration applicative partagée](Ghostfolio_Common.md) — la configuration partagée par les deux cibles de déploiement.
