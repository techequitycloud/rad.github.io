---
title: "Infisical sur GKE Autopilot"
description: "Référence de configuration pour déployer Infisical sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Infisical_GKE.md @ 3ab7d334 sha256:3c1768e9fb96 -->

# Infisical sur GKE Autopilot {#infisical-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Infisical_GKE.png" alt="Infisical sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Infisical est une plateforme de gestion des secrets open source chiffrée de bout en bout : les équipes et les pipelines CI/CD stockent, injectent et font tourner les secrets applicatifs depuis une plateforme unique, en utilisant des SDK clients, une CLI ou l'interface web. Ce module déploie Infisical sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Infisical et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce qu'Infisical coûte sur RAD et comment cela se compare {#what-infisical-costs-on-rad-and-how-that-compares}

**Infisical sur le module GKE de RAD coûte environ 143 $ par mois dans votre propre projet, plus des frais de module de 175 crédits (18 $) une seule fois par déploiement.** Si vous n'en avez besoin que pour une période limitée, consultez la section « Mettre en pause gratuitement » ci-dessous pour cesser de payer sans perdre vos secrets. Infisical est également proposé sous forme de module Cloud Run, qui représente l'option la moins coûteuse ici (environ 84 $/mois) — consultez le guide Cloud Run à moins que vous n'exécutiez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **142,62 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **138 crédits par jour**, soit environ 4 140 par mois (environ 414 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 GiB | 72,16 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 142,62 $** |

### Comment cela se compare {#how-it-compares}

- L'offre hébergée d'Infisical elle-même, **Infisical Cloud**, commence à **23 $/mois** sur la formule Pro (20 $ par identité machine/humaine par mois, facturé annuellement) et **46 $/mois** sur la formule Advanced — un prix qui évolue en fonction du nombre d'identités qui l'utilisent, et non de l'infrastructure sous-jacente ([infisical.com/pricing](https://infisical.com/pricing), 8 octobre 2026).
- Le coût de fonctionnement sur le propre projet de RAD (environ 84 $/mois) est un coût d'infrastructure fixe quelle que soit la taille de l'équipe, il dépasse donc rapidement la formule d'entrée d'Infisical Cloud mais reste fixe à mesure que de nouveaux services et utilisateurs commencent à y lire des secrets — c'est l'inverse d'une facture SaaS par identité.
- Un VPS nu (Hetzner CPX22 ou DigitalOcean 2 vCPU/4 Go, environ 24 $/mois ; une machine Google Compute Engine e2-standard-2 à environ 49 $/mois) est moins cher en argent, mais vous gérez alors vous-même PostgreSQL, le partage NFS, les sauvegardes, les correctifs de sécurité et les mises à niveau d'Infisical — exactement le genre de coffre-fort d'identifiants où une base de données non mise à jour est le pire endroit pour faire des économies.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Infisical s'exécute dans un projet géré par RAD pour vous et que vous prévoyez d'y revenir — une pause entre deux cours, un creux saisonnier, ou simplement le fait de ne pas encore savoir si vous en aurez besoin le mois prochain —, c'est la meilleure option, et cela ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : c'est la suppression logique (« soft delete ») récupérable de 30 jours propre à Google. Contrairement à la suppression d'Infisical en tant que module unique, cela ne supprime pas un par un le service Cloud Run/GKE, la base de données Cloud SQL, le serveur de fichiers NFS et le réseau — tout le projet s'arrête simplement, et rien n'est facturé pendant cette attente, car la facturation est déjà dissociée.

La restauration, dans les délais de 30 jours et réalisée uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter Update (Mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les ressources identiques déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour (Update) ne refacture jamais les frais de module.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimum de la formule (100 crédits pour la formule sandbox que la plupart utilisent conviennent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logique de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. L'exportation nocturne des secrets et de la configuration par Infisical est conservée dans ce seau, copiez-la donc au préalable si vous souhaitez un instantané restaurable au-delà des 30 jours propres au projet.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de 30 jours ci-dessus écoulée, la solution de repli consiste à supprimer complètement Infisical et à le déployer à nouveau plus tard.

- **Coût d'un nouveau déploiement :** les frais de module à nouveau (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand cela vaut-il le coup :** la suppression ne permet de faire des économies que si Infisical devait autrement rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 2 jours ou plus dans un projet géré par RAD). La base de données et le serveur de fichiers NFS représentent la majeure partie du coût de fonctionnement ici. Par conséquent, la suppression d'Infisical seul permet d'économiser la totalité de la facture ci-dessus, sauf si un autre élément du projet les partage.
- **Conservez d'abord vos données.** Des sauvegardes nocturnes sont écrites dans un bucket au sein du déploiement, et ce bucket est supprimé avec lui. Copiez la dernière sauvegarde vers un autre emplacement (sur Google Drive ou dans un bucket que vous conservez) avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions), pour la formation.** Un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Le formateur peut également créer un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (Managed Environments), pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement les factures avec le client. Si le portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de suspension/restauration ; [tarifs d'Infisical](https://infisical.com/pricing) pour la comparaison avec l'offre hébergée Infisical Cloud. Les prix sont susceptibles d'être modifiés ; vérifiez chaque source avant de vous fier à un chiffre.

---

## 1. Vue d'ensemble {#1-overview}

Infisical s'exécute sous la forme d'un pod Node.js (une image personnalisée intégrant l'image officielle `infisical/infisical`) en tant que `Deployment` sans état. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js personnalisés, 2 vCPU / 2 Gi par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — Infisical ne prend pas en charge MySQL ou d'autres moteurs |
| Cache et limitation du taux (rate-limiting) | Redis (facultatif, activé par défaut) | Redis hébergé sur NFS par défaut, ou Redis externe authentifié via `redis_auth` |
| Secrets | Secret Manager | `ENCRYPTION_KEY`, `AUTH_SECRET`, `ADMIN_PASSWORD` générés automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | Service `LoadBalancer` externe par défaut, avec une adresse IP statique réservée |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** `database_type` utilise `POSTGRES_15` par défaut et constitue la seule valeur prise en charge par Infisical.
- **L'image de conteneur est personnalisée, et non amont.** `Infisical_Common` compile `FROM infisical/infisical:${INFISICAL_VERSION}` avec un wrapper `entrypoint.sh` qui assemble la chaîne de connexion à la base de données au démarrage du conteneur. `application_version = "latest"` pointe vers une version validée et connue (`v0.162.10`) en tant qu'argument de build.
- **Redis est activé par défaut et son câblage est mutuellement exclusif par construction.** Lorsque `redis_auth` est vide (valeur par défaut), l'injection de variables d'environnement en clair du Redis hébergé sur NFS du module socle fournit `REDIS_HOST`/`REDIS_PORT`. Lorsque `redis_auth` est défini, `Infisical_Common` crée et injecte à la place son propre secret `REDIS_URL`.
- **Un `site_url` vide désigne l'adresse du site lui-même.** Le module transmet le paramètre fictif `$(GKE_SERVICE_URL)`, et la plateforme y substitue l'adresse du site. Définissez `site_url` uniquement pour utiliser une autre adresse. Voir [§3](#3-infisical-application-behaviour).
- **Les sondes de santé ciblent le code HTTP `/api/status`**, contrairement à la sonde de démarrage TCP de la variante Cloud Run. Prévoyez un délai généreux de `initial_delay_seconds`/`failure_threshold` lors du premier démarrage — cet endpoint ne renvoie un code 2xx que lorsque les connexions à la base de données (et à Redis, le cas échéant) sont opérationnelles.
- **Aucun stockage d'objets n'est monté.** Un bucket GCS générique `data` est provisionné via la variable `storage_buckets` du module socle, mais `gcs_volumes` est vide par défaut — Infisical conserve tout l'état persistant dans PostgreSQL.
- **`postgres_extensions` est un vestige pour cette application.** La variable prend par défaut la valeur `["vector", "uuid-ossp"]` (un reliquat du modèle d'origine du module) mais n'est jamais transmise à `App_GKE` — `Infisical_Common` code en dur `enable_postgres_extensions = false`. Infisical n'utilise pas pgvector.
- **Le compte administrateur est initialisé sans interface, et non via l'interface web.** Un job d'initialisation `admin-bootstrap` exécute la commande `bootstrap` de l'CLI `infisical` sur le serveur en cours d'exécution. Sur GKE, il démarre aux côtés du serveur et l'attend, et le déploiement attend son résultat — voir [§3](#3-infisical-application-behaviour).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Infisical {#a-gke-autopilot--the-infisical-workload}

Les pods Infisical sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. L'autoscaling horizontal (Horizontal Pod Autoscaling) dimensionne le déploiement entre le nombre minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Infisical pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Infisical stocke toutes les données de l'application (secrets, projets, organisations, utilisateurs, journaux d'audit) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent de manière privée via le conteneur secondaire (sidecar) **Cloud SQL Auth Proxy** en boucle locale (sur `enable_cloudsql_volume = true` par défaut). Lors du premier déploiement, le job d'initialisation `db-init` crée la base de données et le rôle de l'application.

- **Console :** SQL → sélectionnez l'instance pour accéder aux connexions, sauvegardes, indicateurs (flags) et métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour en savoir plus sur le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Redis (cache & rate-limiting) {#c-redis-cache--rate-limiting}

Redis est **activé par défaut** (`enable_redis = true`). Lorsque `redis_host` est laissé vide, l'adresse IP de la machine virtuelle du serveur NFS est utilisée comme hôte Redis par défaut. Lorsque `redis_auth` est défini, `Infisical_Common` provisionne son propre secret Secret Manager `REDIS_URL` au lieu de s'en remettre à l'injection de variables d'environnement en clair du module socle.

- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm which Redis path is active in the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i redis
  ```

### D. Secret Manager {#d-secret-manager}

Trois secrets cryptographiques sont générés automatiquement et stockés dans Secret Manager : `ENCRYPTION_KEY` (chiffre tous les secrets stockés par Infisical), `AUTH_SECRET` (signe les jetons de session JWT) et `ADMIN_PASSWORD` (le mot de passe du premier administrateur ; le script de démarrage l'utilise et le supprime avant le lancement d'Infisical). Un secret `REDIS_URL` est créé de manière conditionnelle. Le mot de passe de la base de données est géré séparément par le module socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~infisical"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP Cloud Load Balancing externe (`service_type = LoadBalancer`, `reserve_static_ip = true`), ce qui permet à l'adresse de persister lors des redéploiements. Un domaine personnalisé avec un certificat géré par Google peut être activé.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et les erreurs standard (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques de GKE et de Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte optionnels sont disponibles.

- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Infisical {#3-infisical-application-behaviour}

- **Configuration initiale de la base de données lors du premier déploiement.** Le job d'initialisation `db-init` exécute `postgres:15-alpine`, se connecte via le proxy d'authentification Cloud SQL, et crée de manière idempotente le rôle et la base de données de l'application. `execute_on_apply = true`, ce qui permet à cette opération de s'exécuter à chaque apply et d'être relancée en toute sécurité.
- **La chaîne de connexion à la base de données est assemblée au démarrage du conteneur.** Infisical accepte une seule variable `DB_CONNECTION_URI` ; `entrypoint.sh` encode l'URL de `DB_PASSWORD` et construit l'URI à partir des valeurs distinctes `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` injectées par le module socle, en faisant bifurquer `sslmode` selon la forme de `DB_HOST` (la boucle locale `127.0.0.1` du sidecar Cloud SQL Auth Proxy de GKE → `disable`).
- **Le compte administrateur est amorcé (bootstrapped) sans interface et réessaie jusqu'à ce que le serveur soit joignable.** Le job d'init `admin-bootstrap` (image `infisical/cli:latest`, dépend de `db-init`) exécute `infisical bootstrap --ignore-if-bootstrapped` vers l'adresse du serveur à l'intérieur du cluster, de sorte que `site_url` n'a pas encore besoin de répondre. Le serveur crée également l'administrateur lui-même pendant son démarrage, si bien que le job constate souvent que le travail est déjà fait. Le job se termine correctement uniquement lorsque le serveur indique qu'il possède un administrateur, et le déploiement attend ce résultat une fois le site en ligne. En cas d'échec, le déploiement se termine par une erreur et affiche les dernières lignes du job ; un update sans modification relance le job. Si le message indique qu'un essai précédent a laissé l'utilisateur sans son organisation, définissez un autre `admin_email` et déployez à nouveau : Infisical ne finalise pas un administrateur partiellement créé. Pour le vérifier par vous-même :
  ```bash
  curl -s "<site>/api/v1/admin/config" | grep -o '"initialized":[a-z]*'   # must be true
  ```
  S'il est `false`, n'importe quelle personne ouvrant le site peut s'inscrire en tant qu'administrateur. Recherchez `[admin-bootstrap]` dans les logs du site.
- **Le mot de passe administrateur réside uniquement dans Secret Manager.** Récupérez les identifiants amorcés avec :
  ```bash
  gcloud secrets versions access latest --secret=<prefix>-infisical-admin-password --project "$PROJECT"
  ```
- **Endpoint de santé.** `/api/status` renvoie un code HTTP 200 avec un corps JSON dès qu'Infisical, sa connexion à la base de données et (si activé) Redis sont tous opérationnels. Les sondes de démarrage et de vivacité ciblent directement ce chemin sur GKE (contrairement à la sonde TCP seule de la variante Cloud Run) — prévoyez le délai/seuil par défaut généreux lors du premier démarrage pendant l'exécution des migrations.
- **Redis est optionnel mais activé par défaut.** Ne définissez `enable_redis = false` que si aucun backend de mise en cache ou de limitation de débit (rate-limiting) n'est souhaité.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Infisical sont listés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses électroniques ayant accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `infisical` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Infisical` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Tag de version de l'image. `"latest"` correspond à un argument de build épinglé (`v0.162.10`). |
| `site_url` | `""` | URL publique pour `SITE_URL`. Vide signifie l'adresse attribuée au site par la plateforme. Voir [§3](#3-infisical-application-behaviour). |
| `admin_email` | `admin@example.com` | Adresse e-mail pour le compte super-administrateur initial amorcé. Doit être une adresse complète (`name@example.com`). |
| `admin_organization` | `Default Organization` | Nom de l'organisation créée pour le compte amorcé. Ne doit pas être vide, 255 caractères maximum. |
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |

> Un site installé pour la première fois avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `2000m` | Processeur (CPU) par pod. |
| `memory_limit` | `2Gi` | Mémoire par pod. |
| `container_port` | `8080` | Port sur lequel Infisical écoute. |
| `min_instance_count` | `0` | Réplicas minimum (HPA `minReplicas`). |
| `max_instance_count` | `3` | Réplicas maximum (HPA `maxReplicas`). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image construite dans Artifact Registry. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les variables principales d'Infisical sont configurées automatiquement. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret Secret Manager. |
| `smtp_host` / `smtp_port` / `smtp_user` / `smtp_password` / `smtp_secure_enabled` / `mail_from` | divers | **Déclarées mais non transmises à `Infisical_Common` — inerte, aucun effet sur le déploiement.** |

### Groupe 6 — Configuration du backend GKE {#group-6--gke-backend-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gke_cluster_name` | `""` | Laisser vide pour la découverte automatique. |
| `namespace_name` | `""` | Laisser vide pour une génération automatique. |
| `workload_type` | `Deployment` | Fixé à `Deployment` sur le site d'appel du module socle `main.tf` — Infisical ne conserve aucun état persistant après un redémarrage de pod. |
| `service_type` | `LoadBalancer` | Accès externe par défaut. |
| `session_affinity` | `ClientIP` | Valeur par défaut du module socle ; l'authentification propre d'Infisical étant basée sur les JWT, ce n'est pas une exigence absolue. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/status` | Transmis à `Infisical_Common`. Renvoie 200 dès que les connexions à la base de données (et Redis, si activé) sont saines. |
| `liveness_probe` | HTTP `/api/status`, délai initial de 60 s | Transmis à `Infisical_Common`. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring optionnel — envisagez de pointer `path` vers `/api/status`. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Uniquement pertinent ici comme source par défaut de l'IP de l'hôte Redis lorsque `redis_host` est vide. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Par défaut | Description |
|---|---|---|
| `storage_buckets` | `[{ name_suffix = "data" }]` | Bucket par défaut au niveau du socle — **provisionné mais jamais monté**. |
| `gcs_volumes` | `[]` | Vide par défaut et inutilisé par Infisical. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Activer Redis pour la mise en cache et la limitation du taux (rate-limiting). |
| `redis_host` | `""` | Laisser vide pour utiliser par défaut l'IP du serveur NFS. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` (sensitive) | Lorsqu'il est défini, fait basculer Infisical sur le secret `REDIS_URL` propre à `Infisical_Common`. |
| `cubejs_api_url` / `hub_api_url` | localhost URLs | **Déclarés mais non transmis à `Infisical_Common` — inerte, aucun effet.** |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — Infisical nécessite PostgreSQL. |
| `db_name` | `infisical` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `infisical` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `postgres_extensions` / `enable_postgres_extensions` | `["vector","uuid-ossp"]` / `true` | **Vestigial — non transmis à `App_GKE`.** `Infisical_Common` code en dur `enable_postgres_extensions = false`. Infisical n'utilise pas pgvector. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner une passerelle (Gateway) pour les noms d'hôtes personnalisés + SSL. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements — important puisque `site_url` doit faire référence à une adresse durable pour les liens OAuth/e-mail. |

Tous les groupes restants (Backup & Maintenance, CI/CD, Custom SQL, IAP, Cloud Armor, StatefulSet, Reliability Policies, VPC Service Controls) se comportent exactement comme décrit dans [App_GKE](App_GKE.md).

**Clés après un restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `ENCRYPTION_KEY` : chaque secret stocké dans Infisical. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde en consigne une empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { ENCRYPTION_KEY = "..." }`. Une clé n'est créée qu'au moment de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` / `service_external_ip` | ClusterIP interne / IP LoadBalancer externe. |
| `service_url` | URL pour accéder à Infisical. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (`127.0.0.1` via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket `data` inutilisé). |
| `network_name` | Nom du réseau VPC. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` | Indique si la surveillance est configurée. |
| `initialization_jobs` | Noms des jobs `db-init` et `admin-bootstrap`. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `artifact_registry_repository` | Statut CI/CD et registre. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `audit_logging_enabled` | Posture de sécurité. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs et les combinaisons au moment du plan (plan-time). Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ENCRYPTION_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Le faire pivoter rend chaque secret précédemment stocké définitivement indéchiffrable. |
| `AUTH_SECRET` (généré automatiquement) | Ne faire pivoter que pendant une fenêtre de maintenance | Critique | Le faire pivoter invalide toutes les sessions utilisateur actives. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_redis` | Transmettre `var.enable_redis` sans condition à `App_GKE` | Critique | Le coder en dur à `false` lors de l'appel au socle laisse `REDIS_URL` totalement non défini dans le cas courant sans authentification — Infisical plante au démarrage. |
| `database_type` | `POSTGRES_15` | Critique | MySQL n'est pas pris en charge ; toute valeur autre que Postgres interrompt complètement la connexion. |
| `site_url` | Vide, ou le domaine personnalisé | Moyen | Vide signifie l'adresse que la plateforme attribue au site. Une mauvaise adresse rompt les liens dans les invitations et les e-mails. L'administrateur n'en dépend pas. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL sur GKE. |
| `postgres_extensions` / `enable_postgres_extensions` | S/O | Faible | Déclaré mais non transmis à `App_GKE` — les modifier n'a aucun effet ; Infisical n'a pas besoin de pgvector. |
| `smtp_host` / `smtp_user` / `smtp_password` / `mail_from` / `cubejs_api_url` / `hub_api_url` | S/O | Faible | Déclaré pour assurer la parité de mise en miroir des conventions mais jamais transmis à `Infisical_Common` — les modifier n'a aucun effet. |
| `reserve_static_ip` | `true` (par défaut) | Moyen | Sans IP stable, `service_url`/`site_url` peuvent faire référence à une adresse obsolète lors des redéploiements. |
| `memory_limit` | `2Gi` (par défaut) ou supérieur | Moyen | Des valeurs inférieures risquent une erreur OOM sous une charge concurrente de récupération de secrets. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Infisical partagée avec la variante Cloud Run est décrite dans **[Infisical_Common](Infisical_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Infisical sur GKE Autopilot](../labs/Infisical_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Infisical sur Google Cloud Run](Infisical_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Infisical Common — Configuration applicative partagée](Infisical_Common.md) — la configuration partagée par les deux cibles de déploiement.
