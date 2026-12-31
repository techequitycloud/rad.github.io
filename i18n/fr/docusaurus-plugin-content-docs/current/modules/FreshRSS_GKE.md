---
title: "FreshRSS sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de FreshRSS sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/FreshRSS_GKE.md @ 2ea88681 sha256:b3eb8ccf10db -->

# FreshRSS sur GKE Autopilot {#freshrss-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/FreshRSS_GKE.png" alt="FreshRSS sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

FreshRSS est un agrégateur de flux RSS et Atom gratuit, auto-hébergé et sous licence GPL-3.0 — un « lecteur d'actualités » léger et multi-utilisateurs écrit en PHP qui s'exécute derrière Apache et expose les API Google Reader et Fever pour les clients mobiles. Ce module déploie FreshRSS sur **GKE Autopilot** par-dessus le module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par FreshRSS et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte FreshRSS sur RAD et comment cela se compare {#what-freshrss-costs-on-rad-and-how-that-compares}

**L'exécution de FreshRSS dans votre propre projet Google Cloud coûte environ 110,13 $/mois en frais Google Cloud, en plus d'une redevance de module RAD unique de 110 crédits** (99 crédits — soit 10 % de moins — dans un projet géré par RAD). FreshRSS est un agrégateur de flux RSS et Atom open source, gratuit et auto-hébergé. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir « Mettre en pause gratuitement » ci-dessous.

*FreshRSS est également disponible sur Cloud Run — consultez le [guide Cloud Run](FreshRSS_CloudRun.md) pour l'option la moins coûteuse ; ce guide couvre la variante GKE.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (unique) | **99 crédits** (unique, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | ~110,13 $/mois, facturé sur votre propre compte de facturation Google au tarif public | ~129 crédits/jour (~12,90 $/jour), facturés à l'heure au tarif public plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | $/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Go | 39,68 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et mise en réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 |
| **Total** | **110,13 $** |

### Comment cela se compare {#how-it-compares}

- Il n'existe pas de version hébergée ou cloud officielle de FreshRSS à laquelle se comparer, la comparaison honnête se fait donc avec une infrastructure autogérée, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 2 Go — un Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (24 $/mois) ou le propre e2-standard-2 de Compute Engine de GCP (2 vCPU/8 Go, ~49 $/mois) — est généralement moins cher que le prix affiché de RAD ; un VPS un ou deux crans plus petit le serait encore plus.
- Ce prix inférieur n'inclut pas le temps de l'administrateur : application des correctifs de l'OS, rotation des sauvegardes de base de données, renouvellement des certificats TLS et surveillance des pannes. Le Cloud SQL géré, Secret Manager et la surveillance de RAD s'en chargent pour vous, ce qui constitue le véritable compromis et non le prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'argument en faveur de RAD réside dans ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si FreshRSS s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour ce dernier sans le détruire. La suppression de ce projet commence par dissocier sa facturation, puis demande à Google de supprimer purement et simplement le projet — avec la suppression logicielle (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression isolée du module FreshRSS, cela ne supprime pas un par un Cloud SQL, une VM ou la ressource de calcul : le projet s'arrête tout simplement et rien n'est facturé pendant son attente, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'un rebuilding, et un Update ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 99 crédits ne sont pas facturés une seconde fois.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des environnements d'étude/démo conviennent). Google indique que la plupart des services sont à nouveau totalement opérationnels dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logicielle de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé FreshRSS et souhaitez conserver ce travail, copiez une sauvegarde hors du projet (sur Google Drive ou dans un seau externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si FreshRSS se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour arrêter de payer consiste à supprimer le déploiement et à le redéployer ultérieurement lorsque vous en aurez à nouveau besoin.

Un redéploiement entraîne à nouveau des frais de module (les builds sont inclus) : 110 crédits (11,00 $) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne fait faire des économies que si FreshRSS devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement : soit **environ 4 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa facture Google Cloud d'environ ~110,13 $/mois), soit **environ 2 jours ou plus** d'inactivité dans un projet géré par RAD (par rapport à ses ~129 crédits/jour).

La majeure partie du coût de fonctionnement de FreshRSS provient de la base de données et de la machine virtuelle partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application du total ci-dessus.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un seau à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde hors du déploiement avant de le supprimer si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation) :** un formateur anime une session pour un groupe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés (pour les sociétés de conseil) :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou monnaie mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Billing Catalog de Google Cloud ; radmodules.dev/pricing pour les tarifs propres de RAD et les estimations de crédits journaliers ; [Documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de mise en pause et de restauration.

## 1. Vue d'ensemble {#1-overview}

FreshRSS s'exécute en tant que charge de travail web PHP/Apache. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP/Apache sur le port 80, 1 vCPU / 2 Go par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — le point d'entrée s'installe avec `--db-type pgsql` |
| Stockage persistant | NFS (Filestore / autogéré) ou PVC de blocs | Répertoire de données sur `/var/www/FreshRSS/data` ; contient la configuration, l'état par utilisateur et le cache des flux. Aucun seau GCS |
| Cache | Redis (optionnel) | Désactivé par défaut ; FreshRSS ne l'exige pas |
| Secrets | Secret Manager | `FRESHRSS_ADMIN_PASSWORD` généré automatiquement ; mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le moteur pris en charge.** Le point d'entrée du conteneur intègre en dur `--db-type pgsql` et le job `db-init` est réservé à Postgres ; le schéma est créé par l'installateur de FreshRSS lors du premier démarrage.
- **Sur GKE, le proxy d'authentification Cloud SQL s'exécute en tant que sidecar** lié à `127.0.0.1:5432`, de sorte que FreshRSS se connecte à l'adresse de bouclage (loopback) (`DB_HOST = 127.0.0.1`) — le point d'entrée traite le bouclage comme un hôte TCP en texte clair (le proxy termine le TLS).
- **NFS est activé par défaut** (`enable_nfs = true`) et monté sur `/var/www/FreshRSS/data`. FreshRSS y écrit sa configuration générée, l'état par utilisateur, les articles mis en cache et les favicons — sans volume persistant, cet état est perdu lors du redémarrage du pod. Un déploiement adossé à NFS utilise la stratégie `Recreate` afin que deux pods n'écrivent jamais sur le même volume lors d'un déploiement progressif.
- **`FRESHRSS_ADMIN_PASSWORD` est généré automatiquement** et stocké dans Secret Manager. Il initialise le compte par défaut `admin` (et son mot de passe API) lors de la première installation.
- **L'affinité de session est fixée à `ClientIP` par défaut.** Maintient les requêtes d'un client sur le même pod.
- **Un réplica minimum est maintenu** (`min_instance_count = 1`, `max_instance_count = 1`) ; GKE ne prend pas en charge la mise à l'échelle à zéro (scale-to-zero), de sorte que la tâche cron interne au conteneur d'actualisation des flux s'exécute en permanence.
- **Une adresse IP externe statique est réservée par défaut** (`reserve_static_ip = true`) et un Ingress de domaine personnalisé est provisionné par défaut (`enable_custom_domain = true`) — renseignez `application_domains` pour desservir de véritables noms d'hôtes.
- **Le conteneur écoute sur le port 80** (Apache), et non 8080.

---

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail FreshRSS {#a-gke-autopilot--the-freshrss-workload}

Les pods FreshRSS sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. Le répertoire de données étant adossé à NFS, le déploiement utilise la stratégie de mise à jour `Recreate` plutôt qu'une mise à jour continue (rolling update).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail FreshRSS pour afficher les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe deploy -n "$NAMESPACE" <service-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

FreshRSS stocke toutes les données de l'application (flux, abonnements, articles, catégories, utilisateurs) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods y accèdent de manière privée via le sidecar du **proxy d'authentification Cloud SQL** sur le bouclage `127.0.0.1:5432` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le Job `db-init` crée la base de données de l'application ainsi que l'utilisateur, et l'installateur propre à FreshRSS crée le schéma.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Stockage persistant (NFS / PVC) {#c-persistent-storage-nfs--pvc}

Le répertoire de données de FreshRSS (`/var/www/FreshRSS/data`) est adossé à un **volume NFS** (`enable_nfs = true`), qui contient la configuration générée, l'état par utilisateur, les articles mis en cache et les favicons. Ce module ne déclare **aucun seau GCS**. Un PVC de blocs (StatefulSet) constitue un mode de persistance alternatif via les variables du groupe 7 StatefulSet.

- **Console :** Filestore → Instances (NFS géré) ; Kubernetes Engine → Storage (Stockage - PVC).
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- ls /var/www/FreshRSS/data
  ```

Consultez [App_GKE](App_GKE.md) pour le modèle de serveur NFS, les PVC de blocs et GCS Fuse.

### D. Redis (cache optionnel) {#d-redis-optional-cache}

Redis est **désactivé par défaut** (`enable_redis = false`) et FreshRSS ne l'exige pas. Il est exposé en tant qu'option de transfert par cohérence avec les modules PHP apparentés ; laissez-le désactivé sauf si vous avez une raison spécifique de l'activer.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Secret Manager {#e-secret-manager}

Un secret d'application est généré automatiquement : `FRESHRSS_ADMIN_PASSWORD`, qui initialise le compte par défaut `admin` et son mot de passe API lors de la première installation. Le mot de passe de la base de données est géré séparément par le module socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~freshrss"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation.

### F. Mise en réseau et Ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP de Cloud Load Balancing externe dotée d'une adresse IP statique réservée, et un Ingress de domaine personnalisé est provisionné. Ajoutez des noms d'hôtes via `application_domains` pour un certificat géré par Google.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard et les erreurs standard des pods (stdout/stderr) affluent vers Cloud Logging ; les métriques de GKE et Cloud SQL affluent vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application FreshRSS {#3-freshrss-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le Job `db-init` s'exécute à l'aide de `postgres:15-alpine`. Il se connecte via le proxy d'authentification Cloud SQL et crée de manière idempotente la base de données de l'application et l'utilisateur, tout en accordant les privilèges. Le job peut être relancé en toute sécurité.
- **Installation et réparation.** À chaque démarrage, `rad-setup.php` installe un nouveau site ou en vérifie un existant et y écrit le mot de passe actuel de la base de données. Si le disque partagé est vide mais que la base de données contient toujours des articles, FreshRSS ne démarre pas et rien n'est modifié. Consultez [FreshRSS_Common](FreshRSS_Common.md), section 4.
- **Adresse du visiteur.** FreshRSS voit l'adresse rapportée par le frontal de Google. Un en-tête `X-Forwarded-For` falsifié n'a aucun effet. Sans HTTPS (`enable_custom_domain`, `enable_cdn` et `enable_cloud_armor` réglés sur `false`), FreshRSS voit l'adresse d'un nœud du cluster au lieu de celle du visiteur.
- **Tâche cron d'actualisation des flux.** Les flux sont actualisés toutes les 15 minutes (`CRON_MIN`) par une tâche interne au pod.
- **Identifiant administrateur.** La connexion par défaut est `admin` avec le mot de passe généré `FRESHRSS_ADMIN_PASSWORD` ; la même valeur est définie comme mot de passe API utilisé par les clients mobiles des API Google Reader / Fever. Modifiez-le dans l'interface utilisateur de FreshRSS après la première connexion — la simple rotation de la valeur dans Secret Manager ne réinitialisera pas un compte déjà installé.
- **Stratégie de déploiement (rollout).** Lorsque NFS est activé, le déploiement utilise `Recreate` (et non `RollingUpdate`) afin que deux pods n'écrivent jamais simultanément dans le répertoire de données partagé — une mise à jour continue sur cette application avec état (stateful) provoquerait un interblocage (deadlock) sur les verrous de fichiers/BDD.
- **Chemin de santé (health path).** La sonde de démarrage (startup probe) est une vérification TCP sur le port 80 ; la sonde de vivacité (liveness) est un GET HTTP sur `/i/`, qui renvoie un littéral `200` et s'affiche à partir de la base de données (`/` répond par une redirection 302, qu'un test de santé d'équilibreur de charge rejette). FreshRSS sert également un point de terminaison JSON `/status` non authentifié adapté aux tests de disponibilité. Laissez une généreuse fenêtre lors du premier démarrage pendant que l'installateur crée le schéma.
- **Définition de l'URL externe une fois l'adresse IP connue.** Confirmez l'adresse IP du LoadBalancer / l'hôte Ingress et définissez `BASE_URL` (via `environment_variables`) ou `application_domains` afin que les liens auto-référencés de FreshRSS se résolvent correctement :
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour FreshRSS sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement standard et leurs valeurs par défaut.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `freshrss` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image FreshRSS ; `latest` est épinglé à un tag valide connu (`1.31.1`) au moment du build. Épinglez explicitement en production. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | FreshRSS intègre un build personnalisé léger ; utilisez `prebuilt` uniquement avec un `container_image` externe. |
| `cpu_limit` | `1000m` | Processeur par pod (1 vCPU). |
| `memory_limit` | `2Gi` | Mémoire par pod ; maintenir ≥ 512 Mio. |
| `min_instance_count` | `1` | Réplicas minimums ; GKE exige ≥ 1. Maintient FreshRSS et sa tâche cron d'actualisation en cours d'exécution. |
| `max_instance_count` | `1` | Conserver à 1 — un pod unique possède la tâche cron d'actualisation et l'état basé sur les fichiers. |
| `rebuild_lost_accounts` | `false` | Uniquement lorsque les fichiers sur le disque partagé sont perdus sans sauvegarde. Consultez [FreshRSS_Common](FreshRSS_Common.md), section 4. |
| `container_port` | `80` | FreshRSS/Apache écoute sur le port 80. |
| `enable_cloudsql_volume` | `true` | Sidecar du proxy d'authentification Cloud SQL pour les connexions Postgres. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3600 secondes). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service Kubernetes. |
| `workload_type` | `null` | Se résout en `Deployment` ; adossé à NFS, il utilise donc la stratégie `Recreate`. Définissez `StatefulSet` uniquement avec un PVC de blocs. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) pour qu'un client reste sur le même pod. |
| `network_tags` | `["nfsserver"]` | `nfsserver` est requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer un PVC de blocs par pod comme alternative à NFS pour le répertoire de données. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage du PVC par pod. |
| `stateful_pvc_mount_path` | `/var/www/FreshRSS/data` | Chemin de montage du conteneur pour le PVC ; doit correspondre au chemin de montage NFS pour que le répertoire de données persiste dans les deux cas. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP `/` délai 30s, seuil 20 | Sonde de démarrage ; le seuil élevé permet le temps d'installation au premier démarrage. |
| `liveness_probe` | HTTP `/api/` délai 300s | Sonde de vivacité ; `/status` est un point de terminaison JSON alternatif non authentifié. |
| `uptime_check_config` | `{enabled=false, path="/"}` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Règles d'alerte de métriques optionnelles. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Monte un volume NFS persistant pour le répertoire de données de FreshRSS. **Maintenir activé** — requis pour persister la configuration et l'état par utilisateur. |
| `nfs_mount_path` | `/var/www/FreshRSS/data` | Emplacement où le volume NFS est monté à l'intérieur du conteneur. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Version du moteur PostgreSQL. FreshRSS s'installe avec `--db-type pgsql`. |
| `application_database_name` | `freshrss` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `freshrss` | Utilisateur de la base de données de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 19 — Domaine personnalisé, IP statique et mise en réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne un Ingress pour les noms d'hôtes personnalisés + un certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à desservir ; à définir pour obtenir un certificat géré. |
| `reserve_static_ip` | `true` | Adresse IP externe stable entre les redéploiements. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Désactivé par défaut ; FreshRSS ne requiert pas Redis. |
| `redis_host` / `redis_port` | `""` / `6379` | Point de terminaison Redis si activé. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements. |
| `service_external_ip` | Adresse IP du LoadBalancer externe (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à FreshRSS. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la BDD. |
| `database_host` / `database_port` | Point de terminaison BDD (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Seaux Cloud Storage créés (FreshRSS n'en déclare aucun). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`) et d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut des journaux d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du module socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — une charge de travail `Deployment` avec `stateful_pvc_enabled = true`, IAP sans identités autorisées, des valeurs de quota de mémoire sans suffixes d'unités binaires, un `redis_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` (ou un PVC de blocs) | `true` | Critique | Sans volume persistant, le répertoire de données FreshRSS est éphémère — `config.php`, l'état par utilisateur et le cache sont effacés au redémarrage du pod, forçant une réinstallation. |
| `nfs_mount_path` | `/var/www/FreshRSS/data` | Critique | Un montage ailleurs laisse le répertoire de données éphémère (même effet que l'absence de NFS). |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la BDD/l'utilisateur et rend orphelines toutes les données de flux. |
| `database_type` | `POSTGRES_15` | Critique | FreshRSS s'installe avec `--db-type pgsql` ; un moteur autre que Postgres rompt l'installateur et `db-init`. |
| `container_port` | `80` | Élevé | FreshRSS/Apache écoute sur le port 80 ; un mauvais port fait échouer la sonde de démarrage et les pods ne deviennent jamais Ready. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar du proxy d'authentification est requis pour la connectivité PostgreSQL sur le bouclage `127.0.0.1`. |
| `max_instance_count` | `1` | Élevé | Exécuter plus d'un pod duplique la tâche cron d'actualisation interne au conteneur et fragmente l'état de session/cache basé sur les fichiers ; une mise à jour continue sur le répertoire NFS partagé provoque un interblocage. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les requêtes d'un client se dispersent entre les pods, perturbant les sessions connectées. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. Le fait de conserver 1 maintient FreshRSS et sa tâche cron d'actualisation en cours d'exécution. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts correspondent à des octets et bloquent toute planification de pods dans l'espace de noms. |
| `enable_iap` | uniquement pour les déploiements privés | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les clients mobiles utilisant l'API Google Reader / Fever. |
| `FRESHRSS_ADMIN_PASSWORD` (généré automatiquement) | Modifier dans l'UI après la première connexion | Moyen | La rotation du secret seule ne réinitialise pas un compte déjà installé ; le premier mot de passe reste valide tant qu'il n'est pas modifié dans l'application. |
| `application_domains` | Définir avec `enable_custom_domain` | Moyen | `enable_custom_domain = true` sans noms d'hôtes provisionne un Ingress qui ne dessert aucun certificat géré. |
| `memory_limit` | `2Gi` | Moyen | Des valeurs inférieures à 512 Mio risquent une erreur OOM lors d'actualisations massives de flux. |

---

Pour le comportement du module socle référencé tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à FreshRSS partagée avec la variante Cloud Run est décrite dans **[FreshRSS_Common](FreshRSS_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : FreshRSS sur GKE Autopilot](../labs/FreshRSS_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [FreshRSS sur Google Cloud Run](FreshRSS_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [FreshRSS Common — Configuration d'application partagée](FreshRSS_Common.md) — la configuration partagée par les deux cibles de déploiement.
