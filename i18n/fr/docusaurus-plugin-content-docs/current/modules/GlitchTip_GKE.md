---
title: "GlitchTip on GKE Autopilot"
description: "Référence de configuration pour déployer GlitchTip sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/GlitchTip_GKE.md @ 3ab7d334 sha256:06f7751ca3e3 -->

# GlitchTip on GKE Autopilot {#glitchtip-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/GlitchTip_GKE.png" alt="GlitchTip on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

GlitchTip est une plateforme open source de suivi des erreurs et de surveillance des performances (Django/Python) compatible avec Sentry. Vos applications envoient des exceptions et des traces au point de terminaison d'ingestion au protocole Sentry de GlitchTip, qui les stocke, les déduplique et émet des alertes. Ce module déploie GlitchTip sur **GKE Autopilot** au-dessus de la fondation [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par GlitchTip et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, entrée (ingress), mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide de la fondation App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que GlitchTip coûte sur RAD, et comparaison {#what-glitchtip-costs-on-rad-and-how-that-compares}

**Exécuter GlitchTip dans votre propre projet Google Cloud coûte environ 149,81 $ US par mois en frais Google Cloud, en plus d'une redevance unique de module RAD de 175 crédits** (157,5 crédits — soit 10 % de moins — dans un projet géré par RAD). GlitchTip est une plateforme open source de suivi des erreurs et de surveillance des performances des applications compatible avec Sentry. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir « Mettre en pause gratuitement » ci-dessous.

*GlitchTip est également disponible sur Cloud Run — consultez le [guide Cloud Run](GlitchTip_CloudRun.md) pour l'option la moins coûteuse ; ce guide couvre la variante GKE.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **175 crédits** (unique) | **157,5 crédits** (unique, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | ~149,81 $ US/mois, facturé sur votre propre compte de facturation Google au tarif public | ~141 crédits/jour (~14,10 $ US/jour), comptabilisés à l'heure au tarif public majoré de la marge de RAD |

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | $ US/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go | 79,35 $ US |
| Cloud SQL for PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD 10 Go | 51,02 $ US |
| Serveur de fichiers NFS / cache (petite machine virtuelle) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **149,81 $ US** |

### Comment cela se compare {#how-it-compares}

- Le forfait payant le moins cher de **GlitchTip hébergé**, Small, est à 15 $ US/mois (jusqu'à 100 000 événements/mois) — vérifié sur [https://glitchtip.com/pricing](https://glitchtip.com/pricing). Cela bat la facture Google Cloud d'environ 149,81 $ US/mois de RAD pour la variante GKE sur le seul prix affiché, mais cela plafonne l'utilisation ; l'instance de RAD n'est pas plafonnée, elle est auto-hébergée et les données ne quittent jamais votre propre projet.
- Le vrai compromis ici concerne la limite par rapport au contrôle, pas le prix : un plan SaaS géré est moins cher à cette échelle, et le coût de fonctionnement de RAD correspond au coût réel de Cloud SQL, du compute et du réseau au tarif public de Google, sans rien de caché dans un prix par utilisateur groupé.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'intérêt de RAD réside dans ce qui est géré pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si GlitchTip s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression isolée du module GlitchTip, cela ne démonte pas Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : le projet entier s'arrête simplement et rien n'est facturé pendant son attente, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans les 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter Update (Mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 157,5 crédits ne sont pas facturés à nouveau.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (les 100 crédits du palier bac à sable utilisé pour la plupart des études/démos conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé GlitchTip et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un compartiment externe au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si GlitchTip se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour arrêter les frais consiste à supprimer le déploiement et à le redéployer ultérieurement lorsque vous en aurez à nouveau besoin.

Un redéployement facture à nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $ US) dans votre propre projet, ou **157,5 crédits** sur un projet géré par RAD.

La suppression ne permet de réaliser des économies que si GlitchTip devait par ailleurs rester inactif assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement : soit environ **4 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa facture Google Cloud d'environ 149,81 $ US/mois), soit environ **2 jours ou plus** d'inactivité dans un projet géré par RAD (par rapport à ses ~141 crédits/jour).

La majeure partie du coût de fonctionnement de GlitchTip provient de la base de données et de la machine virtuelle partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application dans le total ci-dessus.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un compartiment situé à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation) :** un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée comprise entre 15 minutes et 24 heures, dans la limite d'une enveloppe définie par le formateur. Le formateur peut également créer un environnement partagé unique pour toute la classe, où tout le monde utilise la même application et ses mêmes données. Soit le formateur finance toutes les places, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (pour les cabinets de conseil) :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle les comptes directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** prix de liste de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de suspension/restauration ; [tarifs de GlitchTip hébergé](https://glitchtip.com/pricing) pour les chiffres de GlitchTip hébergé.

## 1. Vue d'ensemble {#1-overview}

GlitchTip s'exécute sous la forme d'une charge de travail Web Python servie par **Granian** sur le port 8080. Le rôle de serveur `all_in_one` exécute le serveur Web, le worker de tâches et le planificateur de tâches au sein d'un même conteneur de pod. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods Django/Granian, 2 vCPU / 4 GiB par défaut ; un minimum de 1 réplica maintient le worker/beat actif |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — GlitchTip ne prend pas en charge MySQL ou d'autres moteurs |
| File d'attente de tâches et cache | Cloud SQL (PostgreSQL) | `VALKEY_URL = ""` achemine la file d'attente de tâches, le cache et les sessions via Postgres ; Redis est optionnel |
| Stockage d'objets / de fichiers | Cloud Storage + NFS | Un bucket de données `storage` ; NFS monté sur `/opt/glitchtip/storage` pour les source maps importées |
| Secrets | Secret Manager | `SECRET_KEY` Django généré automatiquement et mot de passe superutilisateur initial ; mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; sélectionner un autre moteur provoque l'échec du démarrage.
- **L'image est un build personnalisé léger.** GlitchTip est construit `FROM glitchtip/glitchtip:7.0.3` avec un point d'entrée cloud qui compose `DATABASE_URL` à partir des variables `DB_*` injectées et désactive Valkey/Redis avant de passer le relais à `./bin/start.sh`. Sur GKE, le point d'entrée détecte `DB_HOST = 127.0.0.1` (le sidecar Cloud SQL Auth Proxy) et se connecte via TCP en boucle locale (loopback).
- **Pas de Redis par défaut.** `VALKEY_URL = ""` signifie que la file d'attente de tâches, le cache et les sessions utilisent tous PostgreSQL. N'activez Redis que lorsque vous séparez la flotte de workers pour des volumes plus élevés.
- **Un minimum de 1 réplica est maintenu.** GKE ne prend pas en charge la mise à l'échelle à zéro (scale-to-zero), et le worker/beat de tâches intégré au processus doit continuer à tourner pour l'ingestion d'événements et la purge de rétention quotidienne.
- **L'affinité de session est `ClientIP` par défaut.** Permet de lier une session de navigateur à un seul pod pour le tableau de bord.
- **NFS est activé par défaut** (`enable_nfs = true`) sur `/opt/glitchtip/storage` pour les source maps importées, de sorte que la charge de travail se déploie avec la stratégie `Recreate` pour éviter que deux pods ne se disputent le volume partagé lors d'une mise à jour.
- **`SECRET_KEY` et le mot de passe du superutilisateur sont générés automatiquement** et stockés dans Secret Manager, puis matérialisés dans l'espace de noms via le pilote CSI Secret Store.
- **Le propriétaire initial est initialisé (seeded) et non auto-enregistré.** `glitchtip-migrate` crée `admin@example.com` ; `ENABLE_OPEN_USER_REGISTRATION` a pour valeur par défaut `false`.

> Un site installé pour la première fois avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail GlitchTip {#a-gke-autopilot--the-glitchtip-workload}

Les pods GlitchTip sont planifiés sur Autopilot, qui facture le CPU et la mémoire réellement demandés par les pods. Le composant Horizontal Pod Autoscaling dimensionne le déploiement entre le nombre minimal et maximal de réplicas. Les deux ont pour valeur par défaut 1, un seul pod s'exécute donc : chaque conteneur exécute le planificateur de tâches de GlitchTip (beat), et s'il y en a plus d'un, chaque tâche périodique s'exécute une fois par conteneur. N'augmentez `max_instance_count` que si vous l'acceptez. Un objet PodDisruptionBudget protège la disponibilité lors des mises à niveau de nœuds ; il n'est créé que lorsque `max_instance_count` est supérieur à 1.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail GlitchTip pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa,pdb -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

GlitchTip stocke toutes les données applicatives (projets, incidents, événements, utilisateurs et file d'attente de tâches) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods s'y connectent en privé via le sidecar **Cloud SQL Auth Proxy** en boucle locale (`127.0.0.1`) ; aucune IP publique n'est exposée. Lors du premier déploiement, les jobs `db-init` et `glitchtip-migrate` créent la base de données et l'utilisateur, exécutent les migrations et créent le superutilisateur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe apparaissent dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage et NFS {#c-cloud-storage--nfs}

Un bucket de données **Cloud Storage** dédié (suffixe `storage`) est provisionné automatiquement, et le compte de service de la charge de travail se voit accorder l'accès. Les source maps importées de GlitchTip sont stockées sur **NFS** monté sur `/opt/glitchtip/storage` (`enable_nfs = true`). Le tag réseau `nfsserver` (défini par défaut) est requis pour que les pods puissent accéder à la VM du serveur NFS.

- **Console :** Cloud Storage → Buckets ; Compute Engine pour la VM du serveur NFS.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  kubectl describe pod -n "$NAMESPACE" <pod> | grep -A3 nfs
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Redis / Valkey (optional) {#d-redis--valkey-optional}

GlitchTip utilise PostgreSQL pour sa file d'attente et son cache, et le script de démarrage désactive Redis (`VALKEY_URL = ""`). `enable_redis = true` ajoute seulement des variables `REDIS_*` que GlitchTip ne lit pas. Pour utiliser un serveur Redis, définissez `VALKEY_URL` dans `environment_variables` ; utilisez-en un qu'aucune autre application ne partage.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i valkey
  ```

### E. Secret Manager {#e-secret-manager}

Deux secrets sont générés automatiquement : `SECRET_KEY` Django et le mot de passe du superutilisateur initial (consommé par le job de migration). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation avec Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`). Un domaine personnalisé doté d'un certificat géré par Google peut être activé (`enable_custom_domain = true`) et une adresse IP statique est réservée par défaut afin que l'adresse persiste lors des redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur les domaines personnalisés, Cloud CDN et l'adresse IP statique.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard et les erreurs standard (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques de GKE et Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application GlitchTip {#3-glitchtip-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` (`postgres:15-alpine`) se connecte via le proxy d'authentification Cloud SQL, crée de manière idempotente la base de données de l'application ainsi que l'utilisateur, accorde les privilèges et réattribue la propriété du schéma `public`. Il peut être relancé en toute sécurité et signale le sidecar du proxy (`/quitquitquit`) pour que le pod du job se termine.
- **Migrations et amorçage du superutilisateur.** Le job `glitchtip-migrate` s'exécute sur l'image GlitchTip compilée (`depends_on = ["db-init"]`). Il compose `DATABASE_URL`, exécute `./manage.py migrate --noinput`, puis `createsuperuser --noinput` en utilisant `SUPERUSER_EMAIL` (`admin@example.com`) et le mot de passe superutilisateur de Secret Manager. Le mot de passe administrateur initial se trouve dans Secret Manager (`secret-<prefix>-<app>-superuser-password`).
- **Rôle de serveur `all_in_one`.** `SERVER_ROLE = all_in_one` exécute le serveur web, le worker de tâches et beat dans un seul pod. GKE maintient au moins 1 réplica pour que l'ingestion en arrière-plan et la purge quotidienne de rétention des événements continuent de fonctionner.
- **Les mises à jour utilisant NFS s'appuient sur `Recreate`.** Lorsque NFS est activé, App_GKE définit la stratégie de déploiement (Deployment strategy) sur `Recreate` afin qu'une mise à jour ne fasse jamais tourner simultanément deux pods sur le volume partagé attaché.
- **`SECRET_KEY` ne doit pas être permutée à la légère** — elle signe les sessions et les cookies ; sa rotation déconnecte tout le monde.
- **L'ingestion d'événements nécessite l'adresse IP externe.** Les SDKs de l'application envoient les événements par requête POST sur l'endpoint d'ingestion à l'URL du LoadBalancer ou du domaine personnalisé. Définissez un domaine personnalisé et un certificat géré pour obtenir un hôte d'ingestion stable.
- **Chemin de santé (Health path).** Les sondes de démarrage (startup) et de vivacité ciblent par défaut `/`. Prévoyez plusieurs minutes lors du premier démarrage pendant que les migrations s'exécutent.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour GlitchTip sont répertoriés ; tous les autres paramètres sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement (utilisez `gke` pour exécuter l'application en parallèle de la variante Cloud Run). |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés (labels) appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `glitchtip` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `GlitchTip Error Tracking` | Nom explicite affiché dans la console. |
| `application_description` | `GlitchTip Open-source Error Tracking on GKE Autopilot` | Brève description de l'application. |
| `application_version` | `7.0.3` | Tag de l'image GlitchTip ; pilote le build `FROM glitchtip/glitchtip:<tag>`. La version 7 nécessite une base de données vers laquelle la version 6.0.9 ou ultérieure a été migrée ; toutes les versions fournies par ce module sont plus récentes. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | GlitchTip est un build personnalisé léger ; conservez `custom`. |
| `min_instance_count` | `1` | Nombre minimal de réplicas ; conservez ≥ 1 pour garder le worker et beat actifs. |
| `max_instance_count` | `1` | Nombre maximal de réplicas (limite supérieure du HPA). Par défaut à 1 : chaque conteneur exécute le planificateur de tâches de GlitchTip (beat) ; s'il y en a plus d'un, chaque tâche périodique s'exécutera une fois par conteneur. |
| `container_port` | `8080` | GlitchTip/Granian écoute sur le port 8080. |
| `container_resources` | 2 vCPU / 4 GiB | Requêtes et limites de CPU et de mémoire. |
| `enable_cloudsql_volume` | `true` | Sidecar du proxy d'authentification Cloud SQL (requis sur GKE). |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image de base dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Ne définissez pas `SECRET_KEY`, `DATABASE_URL` ou `VALKEY_URL` ici. |
| `secret_environment_variables` | `{}` | Association variable d'env → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service Kubernetes. |
| `workload_type` | `null` | `Deployment` (par défaut) ou `StatefulSet`. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky sessions) pour les sessions du tableau de bord. |
| `network_tags` | `["nfsserver"]` | Requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le cluster détermine lui-même les tags de ses machines. |
| `termination_grace_period_seconds` | `60` | Secondes d'attente après SIGTERM avant l'envoi de SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources NetworkPolicy Kubernetes. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les PVC par pod. Inutile — l'état de GlitchTip réside dans PostgreSQL/NFS. |
| `stateful_pvc_size` / `stateful_pvc_mount_path` / `stateful_pvc_storage_class` | `10Gi` / `/data` / `standard-rwo` | Paramètres du modèle de PVC. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Créer un ResourceQuota d'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **L'utilisation d'unités binaires est obligatoire** (`"4Gi"`) — les nombres entiers bruts sont interprétés comme des octets et bloquent la planification. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité lors des mises à niveau de nœuds. Créé uniquement lorsque `max_instance_count` est supérieur à 1, donc pas avec les valeurs par défaut. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles lors de perturbations volontaires. |
| `enable_topology_spread` / `topology_spread_strict` | `false` | Répartir les pods sur plusieurs zones/nœuds. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` délai de 60s, fenêtre d'échec de 30 × 15s | Sonde de démarrage (startup). Prévoyez plusieurs minutes lors du premier démarrage. |
| `liveness_probe` | HTTP `/` délai de 60s | Sonde de vivacité. |
| `startup_probe_config` / `health_check_config` | HTTP `/`, mêmes minutages | Sondes d'infrastructure au niveau d'App_GKE. |
| `uptime_check_config` | désactivé (`enabled=false`, chemin `/`) | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Règles d'alerte sur les métriques. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init` + `glitchtip-migrate`. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Services sidecars ou auxiliaires. |

### Groupe 12 — CI/CD et Binary Authorization {#group-12--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_GKE — consultez [App_GKE](App_GKE.md). Paramètres clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Stockage de rattachement NFS. |
| `nfs_mount_path` | `/opt/glitchtip/storage` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume Kubernetes. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Création de buckets GCS supplémentaires au-delà du bucket de données provisionné automatiquement. |
| `storage_buckets` | (data bucket) | Un bucket de données `storage` est déclaré par `GlitchTip_Common`. |
| `gcs_volumes` | `[]` | Montage de volumes GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Laisser `false` : GlitchTip ne l'utilise pas (voir Redis / Valkey ci-dessus). |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — GlitchTip requiert PostgreSQL 15. |
| `application_database_name` | `glitchtip` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `glitchtip` | Utilisateur de la base de données de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restauration à partir d'une sauvegarde lors du déploiement. `backup_file` est le nom de fichier brut dans le bucket de sauvegardes ; `backup_uri` n'est pas utilisé. Après une restauration sur un nouveau site, connectez-vous avec le mot de passe du site d'origine de la sauvegarde. |

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du code SQL à partir d'un bucket GCS après le provisionnement.

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Avertissement :** L'activation d'IAP requiert une authentification d'identité Google pour **toutes** les requêtes
> entrantes, y compris l'ingestion d'événements par les SDK. N'activez IAP que pour un déploiement
> limité au tableau de bord où les SDK utilisent un chemin d'ingestion séparé.

| Variable | Par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google en amont de GlitchTip. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application via IAP passe également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes partout. Pour en savoir plus, consultez [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Associer une politique Cloud Armor (WAF) au backend de l'Ingress. |
| `admin_ip_ranges` | `[]` | CIDR disposant d'un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | CIDR du niveau d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser
et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondance des ClusterIP pour les services spécifiques à l'environnement (stage). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à GlitchTip. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`, `glitchtip-migrate`) et (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster ou la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut des journaux d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe administrateur généré (connectez-vous avec admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration par l'intermédiaire du moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* lors du plan — réplica de lecture sans son primaire, IAP sans identités autorisées, runtime `gen1` avec montages NFS/GCS, `database_type` ne correspondant pas à une extension activée, ou `redis_port`/`backup_retention_days` hors limites. Une configuration invalide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données ou l'utilisateur et détruit tous les événements et projets stockés. |
| `SECRET_KEY` (généré automatiquement) | Ne jamais faire de rotation à la légère | Élevé | Sa rotation invalide toutes les sessions et déconnecte tous les utilisateurs. |
| `min_instance_count` | `1` | Élevé | GKE exige min ≥ 1 ; conserver 1 maintient en vie le worker/beat intégré pour que l'ingestion et la purge de rétention s'exécutent. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans `backup_file` valide fait échouer le job d'importation. |
| `enable_iap` | déploiements limités au tableau de bord | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris l'ingestion d'événements par les SDK. |
| `ENABLE_OPEN_USER_REGISTRATION` (fixé à `false`) | n/a | Élevé | Non exposé en tant que variable sur cette variante — `GlitchTip_Common` le définit toujours à `false`, de sorte que l'inscription reste réservée aux invitations administrateur. |
| `network_tags` inclut `nfsserver` | conserver la valeur par défaut | Élevé | La supprimer alors que `enable_nfs = true` bloque l'accès des pods à la VM du serveur NFS entraîne le blocage des pods lors du montage. Parmi ceux-ci, `network_tags` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `session_affinity` | `ClientIP` | Moyen | Sans affinité de session (stickiness), les sessions du tableau de bord basculent d'un pod à l'autre. |
| mémoire `container_resources` | `4Gi` | Moyen | En dessous d'environ 1 Gio, les processus Django + worker + beat risquent d'être victimes d'une erreur OOM en cas de pics d'événements. |
| `enable_pod_disruption_budget` | `true` | Moyen | Sa désactivation permet à GKE d'évacuer tous les pods simultanément pendant la maintenance. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, sauvegardes et mise en miroir des images — reportez-vous à **[App_GKE](App_GKE.md)**. La configuration
de l'application spécifique à GlitchTip partagée avec la variante Cloud Run est décrite dans
**[GlitchTip_Common](GlitchTip_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : GlitchTip sur GKE Autopilot](../labs/GlitchTip_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) — la même application sur Cloud Run, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Configuration commune GlitchTip — Configuration d'application partagée](GlitchTip_Common.md) — la configuration partagée par les deux cibles de déploiement.
