---
title: "Maybe Finance sur GKE Autopilot"
description: "Référence de configuration pour déployer Maybe Finance sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/MaybeFinance_GKE.md @ 2ea88681 sha256:8326edc830aa -->

# Maybe Finance sur GKE Autopilot {#maybe-finance-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/MaybeFinance_GKE.png" alt="Maybe Finance sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Maybe (Maybe Finance) est une alternative open-source auto-hébergée à Mint/Monarch pour les finances personnelles et la gestion de patrimoine (budgets, suivi de la valeur nette, catégorisation des transactions et agrégation multi-comptes), construite sur Ruby on Rails. Ce module déploie Maybe sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Maybe et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE (Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement), consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte MaybeFinance sur RAD et comment cela se compare {#what-maybefinance-costs-on-rad-and-how-that-compares}

**Maybe sur le module GKE Autopilot de RAD coûte environ 150 $ par mois dans votre propre projet, sans abonnement mensuel par foyer.** RAD facture 300 crédits une seule fois par déploiement dans votre propre projet (270 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. La même application se déploie également sur Cloud Run pour environ 102 $ par mois — consultez le [guide Cloud Run](MaybeFinance_CloudRun.md) pour l'option la moins coûteuse. Si vous n'en avez besoin que de temps en temps, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars — voir **Mettre en pause gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30,00 $ au prix de la recharge) | 270 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build en échec (jusqu'à 10 builds en échec par jour UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **150 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **141 crédits par jour**, soit environ 4 230 par mois (environ 423 $ au prix de la recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go | 79 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51 $ |
| Serveur de fichiers NFS / cache (petite VM) | 13 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **environ 150 $** |

### Comment cela se compare {#how-it-compares}

- **Monarch Money**, un outil de suivi des finances personnelles et de la valeur nette hébergé, coûte **14,99 $ par mois** (99,99 $ par an, soit environ 8,33 $ par mois facturés annuellement).
- Le module Maybe de RAD coûte environ 150 $ par mois dans votre propre projet — beaucoup plus que Monarch Money en termes monétaires pour un seul foyer. L'argument en faveur de l'auto-hébergement ici n'est pas le prix, mais le fait que **vos comptes bancaires liés, vos soldes et vos transactions résident dans une infrastructure que vous contrôlez**, plutôt que chez un agrégateur tiers qui stocke vos identifiants bancaires et vend des données financières anonymisées dans le cadre de son modèle économique.
- Comparaison avec l'auto-gestion : avec 2 vCPU / 4 Go et une base de données Postgres, une instance e2-standard-2 de GCP Compute Engine (~49 $/mois) se situe dans la même gamme, mais vous gérez vous-même Postgres, les sauvegardes, les correctifs de sécurité et la disponibilité pour des données aussi sensibles.


### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si MaybeFinance s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour une somme proche de zéro.** Cela convient beaucoup mieux à MaybeFinance si vous n'en avez besoin qu'occasionnellement (pour l'évaluer, dans le cadre d'un environnement de démo ou d'une charge de travail saisonnière ou intermittente) que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, rien n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, les VM ou les ressources de calcul une par une — tout le projet et tout ce qu'il contient s'arrêtent simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'un rebuild, et une mise à jour ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 423 $ par mois nécessaires pour le maintenir en marche.** Déployez MaybeFinance, utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le temps pendant lequel il a réellement été en ligne.
- **Ce dont cela a besoin.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le seuil minimal du palier (100 crédits pour le palier bac à sable auquel correspondent la plupart des évaluations). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Un vrai manque : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet, même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé MaybeFinance et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (sur Google Drive ou dans un bucket hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** De nouveau les frais de module (les builds sont inclus) — 300 crédits (30,00 $) au total. La suppression ne fait faire des économies que si MaybeFinance devait par ailleurs rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — **environ 7 jours ou plus**, à la fois dans votre propre projet (environ 4,99 $ par jour) et dans un projet géré par RAD (141 crédits par jour).
- **La majeure partie du coût d'exécution est généralement partagée.** Pour MaybeFinance, il s'agit de la base de données et de la VM de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet n'économise que la part de calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; par conséquent, copiez la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.


**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et ce qu'il advient des objets Cloud Storage sans suppression logique (soft delete) ; [Monarch Money](https://www.monarch.com/pricing). Les prix sont susceptibles de changer ; vérifiez chaque source avant de vous fier à un chiffre.


## 1. Vue d'ensemble {#1-overview}

Maybe s'exécute sous la forme d'une charge de travail Web Rails/Puma unique, avec un processus de job d'arrière-plan Sidekiq co-localisé dans le même conteneur. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Rails/Puma sur le port 3000, 2 vCPU / 4 Go par défaut ; Sidekiq s'exécute en tant que processus d'arrière-plan dans le même conteneur |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — un garde-fou au moment du plan n'accepte que `POSTGRES_13`/`14`/`15` (ou `NONE`) ; MySQL est rejeté |
| Jobs d'arrière-plan et interface en temps réel | Redis (via la VM NFS partagée ou un hôte explicite) | Oubligatoire — un garde-fou au moment du plan échoue si désactivé ; alimente Sidekiq (synchronisation des comptes, traitement des imports, notifications) et ActionCable |
| Persistance des fichiers | Cloud Filestore (NFS) | Les pièces jointes persistent sous `/rails/storage`, partagées entre les pods ; sert également de source par défaut pour l'IP de l'hôte Redis |
| Stockage d'objets | Cloud Storage | Un bucket `storage` est automatiquement provisionné par `MaybeFinance_Common` ; non monté dans les pods à moins que `gcs_volumes` ne soit défini |
| Secrets | Secret Manager | Clé auto-générée `SECRET_KEY_BASE` (session Rails / clé de chiffrement) ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec une adresse IP statique réservée ; domaine personnalisé + certificat géré activés par défaut |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** `database_type` utilise par défaut `POSTGRES_15` et un garde-fou au moment du plan (`validation.tf`) rejette tout ce qui n'est pas `POSTGRES_13`/`14`/`15`/`NONE` — MySQL n'est pas pris en charge.
- **Redis est obligatoire, et non facultatif.** Une condition préalable au moment du plan fait échouer le plan de manière définitive si `enable_redis = false`. Lorsque `redis_host` est laissé vide, `enable_nfs` doit rester `true` afin que l'IP du serveur NFS partagé soit utilisée comme hôte Redis (la VM NFS héberge également Redis selon la convention de ce dépôt).
- **Cloud SQL est joint via le sidecar Auth Proxy sur la boucle locale (loopback).** `enable_cloudsql_volume = true` injecte un sidecar cloud-sql-proxy écoutant sur `127.0.0.1:5432`. Rails ne peut pas analyser le DSN de socket Unix Cloud SQL, de sorte que le point d'entrée du cloud ne construit jamais de DSN de style URL — il mappe les éléments `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` du socle sur les variables d'environnement discrètes `DB_HOST`/`DB_PORT`/`POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD` de Maybe et définit `PGSSLMODE=disable` sur la boucle locale (`require` sur une IP privée réelle).
- **`min_instance_count = 1` / `max_instance_count = 5`.** Au moins un pod reste actif afin que le travailleur Sidekiq intégré continue de vider la file d'attente de jobs ; la mise à l'échelle à zéro arrête complètement les jobs d'arrière-plan.
- **Conteneur combiné web + worker, et non un sidecar.** Le point d'entrée du cloud démarre `bundle exec sidekiq` en arrière-plan, puis lance le serveur web Rails en avant-plan (`exec`) dans le *même* conteneur — Maybe n'est pas déployé avec un worker `additional_services` séparé.
- **`SECRET_KEY_BASE` est généré une seule fois** par `MaybeFinance_Common` et stocké dans Secret Manager, partagé de manière identique par les processus web et Sidekiq. Rails l'utilise pour signer les sessions/cookies et pour dériver la clé qui chiffre les colonnes chiffrées par ActiveRecord.
- **Le schéma est créé par un job d'initialisation, et non au démarrage.** Le job `maybefinance-migrate` exécute `rails db:prepare` lors de l'apply ; le point d'entrée d'exécution ne lance jamais de migrations.
- **L'affinité de session est `ClientIP`** de sorte que les requêtes d'un client atteignent le même pod.
- **`container_image_source = "custom"`.** Cloud Build construit une image de wrapper légère `FROM ghcr.io/maybe-finance/maybe:<version>`. `application_version` a pour valeur par défaut `"0.6.0"` ; une requête `"latest"` est mappée à la release exacte `0.6.0` via l'argument de build `MAYBE_VERSION` spécifique à l'application (l'argument de build générique `APP_VERSION` du socle n'est délibérément pas utilisé).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Maybe (web + Sidekiq) {#a-gke-autopilot--the-maybe-workload-web--sidekiq}

Les pods Maybe sont planifiés sur Autopilot, qui facture le CPU et la mémoire que les pods demandent réellement. Le serveur web Rails/Puma et le worker Sidekiq s'exécutent en tant que deux processus à l'intérieur du même conteneur, partageant `SECRET_KEY_BASE` et la connexion Redis.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Maybe pour les pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- ps aux | grep -E 'puma|sidekiq'
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, l'autoscaling et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Maybe stocke toutes les données de l'application (comptes, transactions, budgets, utilisateurs) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods l'atteignent via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:5432` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données de l'application et l'utilisateur, accorde le rôle d'application `cloudsqlsuperuser` (afin que les migrations de Maybe puissent créer des extensions Postgres sans accès superutilisateur) et pré-crée l'extension `pgcrypto` ; `maybefinance-migrate` exécute ensuite `rails db:prepare`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, sauvegardes, indicateurs, métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. NFS (Cloud Filestore) & Redis {#c-nfs-cloud-filestore--redis}

**Cloud Filestore (NFS)** est monté sur `/rails/storage` afin que les pièces jointes téléchargées persistent et soient partagées entre les pods. Maybe requiert également **Redis** pour Sidekiq (synchronisation des comptes en arrière-plan, traitement des imports, notifications) et ActionCable (mises à jour de l'interface en temps réel) ; lorsque `redis_host` est laissé vide, l'élément injecté `REDIS_HOST` se résout vers l'IP du serveur NFS partagé (la VM NFS héberge également Redis selon la convention de plateforme de ce dépôt).

> **Les jobs d'arrière-plan nécessitent Redis 6.2 ou une version plus récente.** Le service Redis partagé sur la VM NFS est en version 7.0 une fois que `Services_GCP` a été mis à jour. Un tenant dont `Services_GCP` n'a pas été mis à jour exécute toujours la version 6.0.16 : Sidekiq 7 refuse de démarrer avec, l'interface Web continue de desservir les requêtes, et aucun job d'arrière-plan ne s'exécute. Mettez d'abord à jour `Services_GCP`, ou pointez `redis_host` vers une autre instance Redis 6.2+.

- **Console :** Filestore → Instances ; Compute Engine → VM instances (la VM NFS, si elle exécute également Redis).
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'REDIS_URL|REDIS_HOST'
  ```

Consultez [App_GKE](App_GKE.md) pour le comportement de découverte/provisionnement NFS et les mécanismes d'injection Redis.

### D. Cloud Storage {#d-cloud-storage}

Un bucket **Cloud Storage** (suffixe `storage`) est automatiquement provisionné par `MaybeFinance_Common`, et la variable par défaut `storage_buckets` ajoute un second bucket (suffixe `data`). Aucun des deux n'est monté dans le système de fichiers du pod par défaut — `gcs_volumes` est vide à la livraison — ils existent donc en tant que stockage provisionné mais restent inactifs tant qu'ils ne sont pas explicitement câblés.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~maybefinance"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### E. Secret Manager {#e-secret-manager}

Un secret spécifique à Maybe est généré automatiquement et stocké dans Secret Manager : `SECRET_KEY_BASE` (`secret-<prefix>-maybefinance-secret-key-base`), une valeur aléatoire de 64 caractères partagée par le processus web Rails et le worker Sidekiq. Le mot de passe de la base de données est géré séparément par le socle. Sur GKE, les secrets sont projetés dans les pods via le pilote CSI Secret Store.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~maybefinance"
  gcloud secrets versions access latest --secret=<secret-key-base-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation du Secret Store CSI.

### F. Réseau & ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse survive aux redéploiements) avec `enable_custom_domain = true` provisionnant un Ingress Kubernetes. `network_tags` a pour valeur par défaut `["nfsserver"]`, requis pour le chemin de découverte NFS/Redis.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard et les erreurs standard (stdout/stderr) des pods affluent vers Cloud Logging (`RAILS_LOG_TO_STDOUT = "true"`) ; les métriques de GKE et Cloud SQL affluent vers Cloud Monitoring. Des tests de disponibilité et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Maybe Finance {#3-maybe-finance-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte à Cloud SQL, crée de manière idempotente la base de données de l'application et l'utilisateur, accorde les privilèges, accorde le rôle d'application `cloudsqlsuperuser` (les utilisateurs d'application Cloud SQL n'étant pas de vrais superutilisateurs, cela permet à la propre migration de Maybe de créer des extensions Postgres) et pré-crée `pgcrypto` par mesure de sécurité. Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 1`).
- **La migration de schéma est un job d'initialisation distinct.** `maybefinance-migrate` exécute `bundle exec rails db:prepare` par rapport à l'image construite pour l'application (`image = null` dans sa spécification de job, de sorte qu'il réutilise l'image Maybe construite et la chaîne d'outils), dépend de l'achèvement préalable de `db-init`, et effectue de nouveaux essais jusqu'à 3 fois (`max_retries = 3`, `timeout_seconds = 1200`, `memory_limit = 2Gi`).
- **L'administrateur est créé avant que le site ne soit public.** Sur un nouveau site, un job crée l'administrateur `admin_email` avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`) et active "require invite code" (exiger un code d'invitation), de sorte que personne ne puisse s'inscrire sans invitation. Le site ne démarre pas tant qu'il n'a pas d'utilisateurs. Un site qui possède déjà des utilisateurs n'est pas modifié : consultez sa liste d'utilisateurs et le paramètre d'invitation sous **Settings → Self hosting** (Paramètres → Auto-hébergement).
- **`SECRET_KEY_BASE` est immuable en pratique.** Il est généré une seule fois par `MaybeFinance_Common` et partagé par les processus web et Sidekiq. Le faire pivoter après le premier démarrage invalide les sessions existantes et rend illisibles les colonnes chiffrées par ActiveRecord.
- **Le mappage des variables d'environnement de la base de données s'effectue dans le point d'entrée du cloud, et non via un DSN d'URL.** La plateforme injecte `DB_HOST` (boucle locale via le sidecar proxy sur GKE), `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` ; le point d'entrée mappe ces éléments sur `POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD` (la convention Rails `config/database.yml` de Maybe) et définit `PGSSLMODE` selon que l'hôte résolu est ou non une boucle locale.
- **Câblage Redis.** `REDIS_URL` est construit à partir des éléments `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` injectés s'ils ne sont pas déjà définis. Si `REDIS_URL` finit par être vide (Redis inaccessible), le point d'entrée ignore complètement le démarrage de Sidekiq — les jobs d'arrière-plan s'arrêtent silencieusement au lieu de faire planter le pod.
- **Chemin de santé.** La sonde de démarrage (startup probe) est **HTTP** `GET /up` avec une marge généreuse pour un premier démarrage lent (`initial_delay_seconds = 60`, `period_seconds = 15`, `failure_threshold = 30` — environ 8 minutes de marge). La sonde de vivacité (liveness probe) est également **HTTP** `GET /up` (`initial_delay_seconds = 60`, `period_seconds = 30`, `failure_threshold = 3`).
- **Inspecter les jobs d'initialisation et la configuration en cours d'exécution :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl logs -n "$NAMESPACE" job/<maybefinance-migrate-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'RAILS_ENV|POSTGRES_|REDIS_URL'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement (la balise `{{UIMeta group=N}}` dans la description de chaque variable dans `variables.tf`). Seuls les paramètres spécifiques ou notables pour Maybe sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `maybefinance` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `0.6.0` | Release de Maybe à exécuter, sous forme de tag exact de son image. `latest` désigne la release testée `0.6.0`, de sorte qu'un site ne change pas de lui-même. Pour passer à une release plus récente, effectuez une sauvegarde, définissez le tag exact de cette release et appliquez. Un tag mobile tel que `stable` suit chaque nouvelle release sans test et n'est pas recommandé. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_port` | `3000` | Port Rails/Puma natif de Maybe. |
| `container_resources` | `cpu_limit=2000m, memory_limit=4Gi` | 2 vCPU / 4 Go pour le conteneur combiné Rails + Sidekiq. |
| `min_instance_count` | `1` | Maintenir à 1 pour que le worker Sidekiq co-localisé dispose toujours d'un pod dans lequel s'exécuter. |
| `max_instance_count` | `5` | Plafond HPA. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale) — requis sur GKE. |
| `container_image_source` | `custom` | Image de wrapper légère construite À PARTIR DE (FROM) l'image GHCR amont. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface Maybe. |
| `workload_type` | `null` → `Deployment` | Déploiement (pod combiné web + Sidekiq). |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) pour qu'un client atteigne le même pod. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Conserve au moins un pod disponible lors des perturbations volontaires de nœuds. |
| `pdb_min_available` | `"1"` | Nombre minimal de pods disponibles pendant les perturbations. |

### Groupe 13 — NFS {#group-13--nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Les pièces jointes persistent et sont partagées entre les pods ; sert également de source par défaut pour l'IP de l'hôte Redis. |
| `nfs_mount_path` | `/rails/storage` | Emplacement où Maybe stocke les pièces jointes téléchargées. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Obligatoire** — un garde-fou au moment du plan fait échouer le plan s'il est défini sur `false`. |
| `redis_host` | `""` | Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port du serveur Redis. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Un garde-fou restreint ceci à `POSTGRES_13`/`14`/`15`/`NONE` ; MySQL est rejeté. |
| `application_database_name` | `maybefinance` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `maybefinance` | Utilisateur de la base de données de l'application ; mot de passe auto-généré dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements. |
| `network_tags` | `["nfsserver"]` | Balise requise pour la découverte NFS/hôte Redis. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des balises de ses machines. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `SECRET_KEY_BASE` : les colonnes chiffrées de la base de données de Maybe (Rails dérive leur clé à partir de celle-ci). Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde note une empreinte digitale de celle-ci, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { SECRET_KEY_BASE = "..." }`. Une clé n'est prise qu'au moment de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, "Clés après une restauration".

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à un stage. |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Maybe. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison (endpoint) de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `initialization_jobs` / `db_import_job` | Noms des jobs d'installation (`db-init`, `maybefinance-migrate`) et d'import (facultatif). |
| `cicd_enabled` / `cicd_configuration` | Statut CI/CD et détails (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur |

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les
> combinaisons* au moment du plan — en plus des propres vérifications
> `validation.tf` de MaybeFinance (Redis obligatoire, PostgreSQL uniquement,
> `min` ≤ `max`, identifiants IAP requis lorsqu'ils sont activés,
> pas d'Auth Proxy sans vraie base de données). Une configuration invalide
> fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune
> ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont
> détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` (ou `13`/`14`) | Critique | Un moteur autre que PostgreSQL est rejeté au moment du plan ; en imposer un malgré la vérification casse le programme d'installation et toutes les requêtes. |
| `enable_redis` | `true` | Critique | La vérification au moment du plan bloque `false` net — Maybe ne dispose d'aucune file d'attente de jobs en arrière-plan ni d'interface en temps réel sans Redis. |
| `application_database_name` / `application_database_user` | Définis une fois | Critique | Immutables après le premier déploiement ; les renommer recrée la base de données ou l'utilisateur et prive toutes les données de leur rattachement. |
| `SECRET_KEY_BASE` (généré automatiquement) | Ne jamais modifier | Critique | La faire pivoter après le premier démarrage invalide toutes les sessions et rend illisibles les colonnes chiffrées par ActiveRecord. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les nombres entiers bruts sont traités comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `min_instance_count` | `1` | Élevé | Réduire l'échelle à 0 arrête le worker Sidekiq colocalisé — la synchronisation des comptes, le traitement des imports et les notifications s'arrêtent silencieusement. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:5432` est requis pour la connectivité à la base de données sur GKE. |
| `enable_nfs` | `true` (sauf si `redis_host` est défini explicitement) | Élevé | S'il est laissé `false` alors que `redis_host` est vide, la vérification au moment du plan échoue ; s'il est désactivé après un déploiement fonctionnel avec un `redis_host` explicite, les pièces jointes importées deviennent éphémères. |
| `redis_host` | `""` (utiliser l'IP NFS) ou un hôte réel et joignable | Élevé | Un hôte Redis injoignable permet à `REDIS_URL` de résoudre son nom mais empêche la connexion — Sidekiq démarre mais les jobs ne sont jamais traités ; le point d'entrée ignore Sidekiq uniquement lorsque `REDIS_URL` est entièrement vide. |
| `container_resources.memory_limit` | `4Gi` (par défaut) | Élevé | Le processus combiné Rails + Sidekiq est gourmand en mémoire lors des charges de travail d'import/synchronisation ; le réduire risque de déclencher un OOM. {/* TODO: verify the exact minimum safe memory floor */} |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les requêtes rebondissent entre les pods et peuvent perturber les sessions authentifiées. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer lors des redéploiements, ce qui perturbe le DNS et tout domaine personnalisé configuré. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour tout ce qui concerne le comportement du socle mentionné ici — IAM et
Workload
Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez
**[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Maybe, partagée
avec la variante Cloud Run, se trouve dans le module `MaybeFinance_Common` — consultez
**[MaybeFinance_Common](MaybeFinance_Common.md)** pour les secrets, l'amorçage de la base de données,
le comportement du point d'entrée, les sondes de santé et le stockage.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Maybe Finance sur GKE Autopilot](../labs/MaybeFinance_GKE.md) — déployez l'application étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Maybe Finance sur Google Cloud Run](MaybeFinance_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [MaybeFinance Common — Configuration d'application partagée](MaybeFinance_Common.md) — la configuration partagée par les deux cibles de déploiement.
