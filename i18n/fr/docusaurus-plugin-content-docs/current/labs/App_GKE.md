---
title: "App GKE — Lab Guide"
description: "Hands-on labs: deploy a baseline, then pick feature labs for every configuration group — each with an objective, tested settings, verification, pitfalls and revert steps — plus operations, observability and teardown."
---

<!-- translated-from: docs/labs/App_GKE.md @ ce7fdd13 sha256:fab21f1a06f8 -->

# App GKE — Lab Guide {#app-gke--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/App_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) ~45 à 60 minutes ; chaque lab thématique 10 à 40 minutes ; tous les labs ~12 heures.

`App GKE` est le **moteur de déploiement de socle** pour tous les modules d'application GKE Autopilot sur cette plateforme. Il provisionne une charge de travail Kubernetes prête pour la production (Deployment ou StatefulSet) sur GKE Autopilot pour toute application conteneurisée — avec en option Cloud SQL (PostgreSQL ou MySQL), un stockage NFS partagé, des buckets GCS et des montages GCS Fuse, des secrets Secret Manager synchronisés dans Kubernetes, des builds d'images Cloud Build et de la CI/CD, Cloud Monitoring, ainsi qu'un équilibreur de charge Gateway API optionnel avec HTTPS, Identity-Aware Proxy et un WAF Cloud Armor. Les modules d'application tels que `Django_GKE` et `Ghost_GKE` appellent ce moteur en interne ; déployé directement, comme dans ce lab, il builde et exécute une **application Flask d'exemple intégrée** (provenant du répertoire `scripts/` du module : `app.py` ainsi que son `Dockerfile`) afin que chaque fonctionnalité dispose d'un cas concret à tester.

L'application d'exemple écoute sur le port `8080` (gunicorn, s'exécutant en tant qu'utilisateur non root `appuser`) et expose quatre endpoints que vous utiliserez tout au long du lab :

| Endpoint | Ce qu'il renvoie | À utiliser pour prouver que |
|---|---|---|
| `/` | `Hello from Sample App! Visitor count: N` — incrémente un compteur dans la base de données à chaque requête | L'application dessert les requêtes **et** écrit dans Cloud SQL (en cas d'erreur de BDD, elle renvoie toujours 200 avec `(DB unavailable: …)` dans le texte, lisez donc le corps de la réponse) |
| `/healthz` | `{"status": "healthy"}` avec HTTP 200 | Le chemin de la sonde et du health-check de l'équilibreur de charge |
| `/db` | `{"status": "connected", "version": "PostgreSQL …"}`, ou HTTP 500 avec l'erreur | La connectivité à la base de données, isolée du compteur |
| `/whoami` | Un JSON contenant `remote_addr`, les en-têtes de transfert et les **noms** des en-têtes de la requête | Ce que l'équilibreur de charge / Gateway transmet réellement au conteneur |

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur l'application d'exemple elle-même. C'est un lab « plusieurs en un » : après un court parcours principal, vous choisissez les labs thématiques qui vous intéressent dans le menu.

> **Ce lab se déploie sur un socle `Services_GCP`.** Utilisez le **même `tenant_id`** que pour votre déploiement `Services_GCP` afin que `App GKE` se déploie dans le **cluster GKE Autopilot** partagé et se connecte au VPC partagé, à l'instance Cloud SQL, au serveur NFS et à Artifact Registry au lieu de provisionner son propre cluster et sa propre infrastructure intégrés. (Le mode autonome — `require_services_gcp_module = false` — crée un cluster GKE intégré et prend beaucoup plus de temps ; l'intérêt de ce lab est d'utiliser le socle.)

> **Les entrées sont validées au moment du plan.** Le module rejette les valeurs et combinaisons invalides — `stateful_pvc_enabled` avec `workload_type = "Deployment"`, IAP sans client OAuth, une source d'image `prebuilt` sans image, un job `mount_nfs` avec `enable_nfs = false`, une valeur de mémoire ResourceQuota sous forme d'entier brut, VPA associé à `min_instance_count` supérieur à 1, deux volumes montés sur le même chemin — *avant* que quoi que ce soit ne soit créé, avec un message d'erreur clair indiquant le nom de la variable. Le tableau [*Configuration Pitfalls* du Guide de configuration](https://docs.radmodules.dev/docs/modules/App_GKE) indique les combinaisons interceptées de cette manière.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une base de référence et vérifiez-la. Tout le monde réalise cette étape ; chaque lab thématique en dépend.
- **Partie 2 — Labs thématiques (labs 2 à 22).** Un lab par groupe de variables, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre ; chacun indique son objectif, sa durée, son coût et ses prérequis, et se termine par un **retour arrière** (revert) pour vous ramener à la base de référence. Lorsqu'un lab ultérieur s'appuie sur un lab précédent, cela est explicitement mentionné. Faites votre choix dans le menu ci-dessous.
- **Part 3 — Exploitation, observabilité, dépannage, suppression (tâches 3 à 6).** Opérations de jour 2, journalisation et surveillance, modes de défaillance observés lors des tests de ce module groupe par groupe sur un projet réel, et nettoyage complet incluant tout ce que les labs thématiques ont pu laisser derrière eux.

Le groupe 1 (projet et tenant) est couvert par la tâche 1 plutôt que par un lab séparé. Les variables du groupe 0 concernent le câblage de la plateforme et ne s'affichent jamais dans le formulaire — consultez l'[annexe](#appendix--group-0-platform-wiring-variables).

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute des coûts ? | Configuration externe |
|---|---|---|---|---|---|
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les équipes et étiqueter toutes les ressources à des fins d'attribution des coûts, puis visualiser le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et identifier les paramètres d'exécution qui ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration textuelle et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs sensibles vers un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et la période de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage/vivacité/disponibilité (qui pilotent également le health-check de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des Jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application contacte via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Pointer l'application vers un hôte/port Redis et observer comment la définition d'un mot de passe modifie ce qui est injecté | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Créer des alias pour les variables de connexion à la BDD pour les applications aux noms non standard et exécuter une rotation de mot de passe réelle sans interruption de service | 40 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observer ce que fait (ou ne fait pas) `enable_cdn` | 35 min | Oui (politique Armor, LB) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser chaque ressource qu'il provisionne — espace de noms, charge de travail, Service, jobs, secrets, buckets, base de données.
- Vous connecter au cluster GKE et vérifier la charge de travail en cours d'exécution en la consultant directement, plutôt qu'en vous fiant à un apply vert.
- Modifier n'importe quel groupe de paramètres avec **Update**, prédire si la modification est sûre sur un déploiement en cours d'exécution et en vérifier l'effet.
- Configurer la mise à l'échelle, la persistance (NFS, disques par pod, GCS), les secrets, les jobs, les sondes et la surveillance pour une charge de travail GKE.
- Exposer la charge de travail via la Gateway API avec HTTPS et la protéger avec IAP et Cloud Armor.
- Exploiter, observer, dépanner et supprimer le déploiement, y compris ce que les labs de fonctionnalités laissent derrière eux.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que le **`gke-gcloud-auth-plugin`** (`gcloud components install gke-gcloud-auth-plugin`) afin que `kubectl` puisse s'authentifier auprès de GKE ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Les autorisations IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet — vous avez besoin d'un accès de niveau `container.developer` au cluster pour exécuter les vérifications `kubectl`.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données d'entrée (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données d'entrée du guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches du jour 2 — sont modifiées par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à l'exécution (updates) n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche et chaque lab ci-dessous les réutilisent. Exécutez le deuxième bloc **après** que la tâche 1 est terminée, car il découvre des noms qui n'existent qu'une fois le module déployé :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"           # the region you deploy into
export TENANT="demo"                  # tenant_id — must match your Services_GCP deployment
export APP="gkeapp"                   # application_name (the module default)
```

```bash
# Connect kubectl to the shared Services_GCP cluster
CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

# Names the module derives (verified in code):
#   SERVICE = application_name + tenant_id + 8-hex hash   (e.g. gkeappdemo1a2b3c4d)
#   NS      = SERVICE (unless you set namespace_name)
#   PREFIX  = tenant_id + 8-hex hash — the TENANT-scoped prefix used for the
#             Gateway, NetworkPolicy, PDB and the synced "<PREFIX>-secrets" Secret
export NS=$(kubectl get ns -o name | sed 's|^namespace/||' | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"
export PREFIX="${SERVICE#"$APP"}"
export WL="deploy/$SERVICE"           # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  NS=$NS  SERVICE=$SERVICE  PREFIX=$PREFIX"
```

> Le conteneur de l'application est nommé d'après `application_name` (`$APP`) et n'a **pas de `curl`** (il est `python:3.11-slim`). Les vérifications HTTP intraconteneur dans ce lab utilisent par conséquent `python3 -c "import urllib.request; …"`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis validez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sûre (update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme update-safe peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marqueur affiche un avertissement avant que vous ne le modifiiez, car la modification peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est défini sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — c'est la plateforme qui protège un déploiement de production, pas un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils sont tout de même documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue lors du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile d'identifier quelle modification a causé quoi.
- **Vérifiez en lisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (vert) tout en ne changeant rien (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply vert n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

### Step 1.1 — Baseline settings {#step-11--baseline-settings}

Définissez uniquement les entrées du **Groupe 1** et laissez tout le reste à sa valeur par défaut :

```hcl
project_id = "<your-project-id>"
tenant_id  = "demo"          # MUST match your Services_GCP deployment
region     = "us-central1"   # used when the Services_GCP subnet region cannot be discovered
```

C'est le Groupe 1 dans son intégralité — il n'y a pas de lab de Groupe 1 séparé. L'élément `tenant_id` est composé de 1 à 7 lettres minuscules ou chiffres et est intégré dans le nom de chaque ressource (la limite de l'ID de compte de service GCP fixe ce plafond à 7 caractères) ; **ne le modifiez jamais après le déploiement**.

Les valeurs par défaut vous procurent alors :

| Élément | Valeur par défaut | Ce que vous obtenez |
|---|---|---|
| Image | `container_image_source = "custom"`, `application_version = "1.0.0"` | Cloud Build compile l'application Flask d'exemple à partir du `scripts/Dockerfile` du module et la pousse vers l'Artifact Registry partagé |
| Workload | `workload_type = null`, `stateful_pvc_enabled = null` | Un **Deployment**, 1 réplica, HPA `min 1 / max 3` sur processeur 70 % / mémoire 80 % |
| Rollout | `deployment_strategy = null` | **Recreate** — déduit car l'application monte du NFS (deux pods sur un même partage peuvent provoquer un interblocage lors d'une mise à jour propagée) |
| Resources | `container_resources` | `1000m` de CPU / `512Mi` de mémoire (les requests prennent les limites par défaut) |
| Service | `service_type = "LoadBalancer"`, `reserve_static_ip = true` | Un équilibreur de charge L4 externe sur une IP statique réservée nommée `<SERVICE>-lb-ip`, port `80` → conteneur `8080` |
| Database | `database_type = "POSTGRES"`, `enable_cloudsql_volume = true` | Une base de données et un utilisateur (tous deux nommés d'après `SERVICE`) dans l'instance Cloud SQL partagée, accessibles via un sidecar Cloud SQL Auth Proxy sur `127.0.0.1` |
| Jobs | `initialization_jobs` par défaut | `<SERVICE>-db-create` (Foundation), `<SERVICE>-db-init` (script d'exemple) et jobs Kubernetes `<SERVICE>-nfs-setup` |
| Storage | `enable_nfs = true`, `create_cloud_storage = true` | Le partage NFS partagé monté sur `/mnt/nfs` (un sous-arbre `/share/<SERVICE>` scopé à l'application), ainsi qu'un bucket de sauvegarde `gcs-<SERVICE>-backups` |
| Cache | `enable_redis = true` | `REDIS_HOST`/`REDIS_PORT`/`REDIS_URL` pointant vers le Redis hébergé conjointement sur la machine virtuelle NFS de Services_GCP |
| Probes | `startup_probe_config`, `health_check_config` | Sondes HTTP sur `/healthz` |
| Reliability | `enable_pod_disruption_budget = true` | Un PDB nommé `<PREFIX>-pdb` (créé car `max_instance_count` > 1) |

### Step 1.2 — Deploy {#step-12--deploy}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **App (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et `tenant_id`, puis examinez les entrées.
   Configurez uniquement ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/App_GKE)
   documente chaque entrée par groupe, avec les valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page de statut du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, crée la base de données et son secret Secret Manager, construit l'image de conteneur et exécute les jobs d'initialisation. Un premier déploiement prend environ **20 à 35 minutes** (plus longtemps si `Services_GCP` est provisionné en premier). Sur un cluster flambant neuf, la première application GKE peut nécessiter un nouvel apply pour se terminer (l'add-on de synchronisation Secret Manager s'enregistre lors du premier) — le pipeline de la plateforme exécute cette deuxième passe pour vous.

3. Lorsque la page de statut indique un succès, exécutez le **second bloc shell** des Prérequis pour connecter `kubectl` et découvrir les noms, puis effectuez un inventaire :

   ```bash
   kubectl get deploy,sts,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   ```

   Attendu : un Deployment `$SERVICE`, un réplica (masculine) `2/2 Running` (l'application plus le sidecar `cloud-sql-proxy`), un Service `LoadBalancer` `$SERVICE` avec une IP externe, un HPA `$SERVICE` (`1/3`), un PDB `$PREFIX-pdb`, trois Jobs `Complete` et un CronJob `$SERVICE-db-export` (la sauvegarde de la base de données).

> **Si l'espace de noms n'existe pas après un apply "réussi"**, consultez *Task 5 → The apply succeeded but there is no workload*. C'était l'échec le plus grave observé lors des tests, et le module fait désormais échouer le plan au lieu de sauter silencieusement la charge de travail.

---

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé de la charge de travail et adresse externe :**

   ```bash
   kubectl get pods -n "$NS" -l app="$APP" -o wide          # 2/2 Running, 0 restarts
   export LB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "LB_IP=$LB_IP"
   gcloud compute addresses list --project="$PROJECT" --filter="name=$SERVICE-lb-ip" \
     --format="table(name,address,status)"                    # same address, IN_USE
   ```

2. **Les quatre points de terminaison** — lisez les corps, pas seulement les codes d'état :

   ```bash
   curl -s "http://$LB_IP/"; echo                            # Hello from Sample App! Visitor count: 1
   curl -s "http://$LB_IP/"; echo                            # ... Visitor count: 2  (the DB write works)
   curl -s "http://$LB_IP/healthz"; echo                     # {"status":"healthy"}
   curl -s "http://$LB_IP/db"; echo                          # {"status":"connected","version":"PostgreSQL ..."}
   curl -s "http://$LB_IP/whoami"; echo                      # remote_addr is your public IP (L4 LB preserves it)
   ```

   Si `/` indique `(DB unavailable: …)`, l'application est active mais pas le chemin de la base de données — allez à la tâche 5.

3. **Le chemin de la sonde renvoie un 200 littéral à l'IP du réplica (masculine).** Le kubelet de GKE accepte n'importe quel 2xx/3xx, mais une vérification de santé d'un équilibreur de charge Google (utilisée à partir du Lab 19) nécessite exactement `200` :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
     "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz').status)"   # 200
   ```

4. **Base de données, utilisateur et secret.** La base de données et l'utilisateur portent le nom de `SERVICE` (les tirets deviennent des underscores) — et **non** celui de `application_database_name`/`application_database_user` :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)" | grep -v github | head -1)
   echo "DB password secret: $DB_SECRET"
   kubectl get secret "$PREFIX-secrets" -n "$NS"              # the Secret Manager → Kubernetes sync target
   ```

5. **Ce que le module a injecté dans le conteneur :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep -E "^(DB_|REDIS_|NFS_|GKE_SERVICE_URL)" | sed -E "s/(PASSWORD=).*/\1***/" | sort'
   ```

   Attendez-vous à `DB_HOST=127.0.0.1` (le sidecar proxy), `DB_NAME`/`DB_USER` = le nom du service, `DB_PASSWORD` (provenant du secret synchronisé), `REDIS_HOST` = `NFS_SERVER_IP` et `GKE_SERVICE_URL=http://<LB_IP>`.

6. **Volumes et jobs :**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
   kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,SUCCEEDED:.status.succeeded
   kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers | tail -5
   ```

   Attendez-vous à `/mnt/nfs` (`nfs-data-volume`) parmi les points de montage et chaque Job avec `SUCCEEDED 1`.

7. **L'image :**

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
   gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
   ```

Vous disposez désormais de la base de référence à partir de laquelle chaque lab de fonctionnalités commence.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des étiquettes d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils atterrissent sur un espace de noms, un Deployment et un compartiment **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte/de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Destinataires par e-mail des alertes Cloud Monitoring. Une liste non vide active également la surveillance : un canal de notification par e-mail par adresse, des alertes d'utilisation du processeur et de la mémoire, et un tableau de bord GKE. N'accorde aucun accès IAM. |
| `resource_labels` | `{ env = "dev" }` | Yes | Étiquettes fusionnées dans les étiquettes de chaque ressource (aux côtés des propres étiquettes `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

`tenant_id`, documenté avec ce groupe dans le Guide de configuration, est un champ du Groupe 1 sur le formulaire — voir la tâche 1.

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux stratégies d'alerte et un tableau de bord soient **créés**, et que les étiquettes soient **mises à jour sur place** sur les objets d'espace de noms, de Deployment, de compte de service et de compartiment. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and a GCS bucket
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "http://$LB_IP/" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les étiquettes doivent être des clés/valeurs en minuscules (règles des étiquettes GCP). Une étiquette invalide fait échouer l'apply sur la première ressource GCP qui la rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = { env = "dev" }
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonction de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` lors d'un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le paramètre `support_users` du lab 2 permet d'activer le tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"gkeapp"` | **Non** | Base de chaque nom associé à l'application (`SERVICE`, espace de noms, base de données, buckets, nom d'image). Le modifier crée un tout nouveau déploiement à côté de l'ancien avec une base de données vide. À définir uniquement lors de la création. |
| `application_display_name` | `"App_GKE Application"` | Oui | Nom explicite utilisé dans le titre du tableau de bord de surveillance et la description de l'IP statique. |
| `application_description` | `"App_GKE Custom Application - Flask App with Database"` | Oui | Description en texte libre pour la plateforme et la documentation. |
| `application_version` | `"1.0.0"` | Oui | Tag de l'image. Avec `container_image_source = "custom"`, une nouvelle valeur déclenche un Cloud Build et un déploiement. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab GKE App"                       # shows up in the dashboard title
application_description  = "App_GKE lab deployment"            # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucun changement de charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Incrémentation de version :** définissez `application_version = "1.0.1"`. Surveillez **Cloud Build → History** pour voir un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une incrémentation de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La configuration de base utilise la stratégie **Recreate** (NFS est monté), ce qui entraîne une brève interruption lors d'un déploiement de version pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "App_GKE Application"
application_description  = "App_GKE Custom Application - Flask App with Database"
application_version      = "1.0.0"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**You will :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses CPU/mémoire demandés (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | `false` provisionne l'infrastructure sous-jacente (base de données, stockage, espace de noms) sans la charge de travail. |
| `container_image_source` | `"custom"` | **Non** | `custom` effectue le build avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue s'il est vide). |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt`, ou image source lors de la mise en miroir. |
| `container_build_config` | `{ enabled = true }` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `true` | **Non** | Copie une image externe dans Artifact Registry avant le déploiement (évite les limites de taux de Docker Hub). |
| `min_instance_count` | `1` | Oui | HPA `minReplicas`. Le seuil minimal du HPA n'est jamais inférieur à 1 — `0` est traité comme 1 sur GKE. |
| `max_instance_count` | `3` | Oui | HPA `maxReplicas` ; également le plafond de coût. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Crée un VPA (`<SERVICE>-vpa`) et **supprime le HPA** — la charge de travail effectue alors un scale-up, mais jamais de scale-out. Refusé au moment du plan avec un `min_instance_count` supérieur à 1. |
| `container_port` | `8080` | Oui | Port sur lequel le conteneur écoute ; le Service le cible. Doit correspondre à l'application (le gunicorn de l'exemple écoute sur le port 8080). |
| `container_protocol` | `"http1"` | Oui | `h2c` annonce `appProtocol: kubernetes.io/h2c` sur le port du Service pour que les backends Gateway utilisent HTTP/2 en clair (gRPC). |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "512Mi" }` | Oui (indicateur) | Limites avec `cpu_request` optionnel, `mem_request` (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Les requêtes ont par défaut la valeur des limites. |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) du backend écrit dans le `GCPBackendPolicy` de la Gateway (`timeoutSec`). Prend effet une fois que la Gateway existe (Labs 19 à 21). |
| `enable_cloudsql_volume` | `true` | Oui | Ajoute le sidecar Cloud SQL Auth Proxy ; l'application accède à la base de données sur `127.0.0.1`. Doit être `false` lorsque `database_type = "NONE"` (vérification au moment du plan). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre de chemin de socket. Sur GKE, le proxy écoute sur l'adresse de boucle locale (loopback) TCP et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du sidecar proxy (mis en miroir dans Artifact Registry). |
| `service_annotations` | `{}` | **Non** | Annotations sur le Service Kubernetes. **Appliqué uniquement lors de la création du Service.** |
| `service_labels` | `{ env = "dev" }` | **Non** | Labels sur le Service Kubernetes. **Appliqué uniquement lors de la création du Service.** |

`deployment_timeout`, répertorié ici dans le guide de configuration, est un champ du groupe 6 sur le formulaire (Lab 6).

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et ajuste le Deployment à 2 pods en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *À lire à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au moment du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found**.
- **Image pré-construite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image pré-construite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un déploiement en cours d'exécution : apply vert, aucun diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas les requêtes, elles sont égales aux limites.
- `max_instance_count` multiplié par le nombre de connexions à la base de données par pod doit rester inférieur à `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA repousse le nombre de pods à un.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Fournir des configurations et des secrets au pod en toute sécurité (valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod).

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en clair sur le conteneur de l'application. `$(GKE_SERVICE_URL)` à l'intérieur d'une valeur est remplacé par l'URL du service. |
| `secret_environment_variables` | `{}` | Yes | Nom de variable d'environnement → **nom de secret** Secret Manager. La valeur est synchronisée dans le Secret `<PREFIX>-secrets` de l'espace de noms et injectée avec `secretKeyRef` ; le compte de service (SA) de la charge de travail reçoit l'accès à chaque secret nommé. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de notification de rotation sur les secrets gérés par le module (le suffixe `s` est requis). Publie une notification ; cela ne fait tourner aucun secret en soi — voir le lab 16 pour la rotation réelle des mots de passe de base de données. |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création ou la mise à jour d'un secret avant l'exécution des étapes dépendantes. |
| `protect_sensitive_environment_variables` | `true` | Yes · hidden in RAD-managed projects | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/db"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod subit un retour arrière (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / http://<LB_IP>/db / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   http://<LB_IP>/db
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue lui-même une preuve ici : un `secretKeyRef` résoluble empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur (les variables d'environnement sont lues au démarrage) jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner aucun secret — il programme uniquement des notifications.
- Les valeurs pivotées atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée au sein du cluster et la façon dont elle se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un deuxième port de service · basculer l'affinité de session · définir le délai de grâce (grace period) et le délai d'attente du déploiement (rollout timeout) · activer la segmentation réseau et prouver que l'application dessert toujours le trafic et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** nul · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (inline) (pas au chemin de socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `gke_cluster_name` | `""` | **No** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | `primary`, `round-robin`, ou `explicit` (nécessite `gke_cluster_name` ; vérification au moment du plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `namespace_name` | `""` | **No** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. Considérez cela comme un paramètre de création. |
| `workload_type` | `null` (Deployment) | **No** | `Deployment` ou `StatefulSet`. Voir le lab 7. |
| `service_type` | `"LoadBalancer"` | **No** | `LoadBalancer` (IP L4 externe), `ClusterIP` (interne), `NodePort`. Lorsqu'une Gateway est utilisée (lab 19, CDN ou Cloud Armor), `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que la Gateway constitue la seule entrée publique. |
| `service_port` | `80` | Yes | Port auquel les clients se connectent sur le Service. |
| `extra_service_ports` | `[]` | Yes | Ports de service supplémentaires : `name` (unique, vérifié lors du plan), `port`, `target_port` optionnel, `protocol` (par défaut `TCP`). |
| `session_affinity` | `"ClientIP"` | Yes | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_strategy` | `null` | **No** | `RollingUpdate` ou `Recreate` ; la valeur null déduit `Recreate` lorsqu'NFS est monté, sinon `RollingUpdate`. |
| `enable_network_segmentation` | `false` | **No** | Crée la NetworkPolicy `<PREFIX>-namespace-isolation` restreignant le trafic entrant (ingress) et sortant (egress). |
| `configure_service_mesh` | `false` | **No** · hidden in RAD-managed projects | Étiquette l'espace de noms `istio-injection: enabled`. Nécessite Cloud Service Mesh ; échoue dans les projets gérés par RAD. |
| `termination_grace_period_seconds` | `60` | Yes | Délai de grâce SIGTERM → SIGKILL (0–3600). |
| `deployment_timeout` | `1800` | Yes | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Sous-réseau du cluster intégré (inline). Clusters intégrés uniquement ; ne jamais modifier après la création. |
| `prereq_subnet_cidr_override` | `""` | **No** | Remplacement du sous-réseau VPC intégré. Intégré uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Remplacement de la plage de pods du cluster intégré. Intégré uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Remplacement de la plage de services du cluster intégré. Intégré uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `prereq_gke_master_cidr_override` | `""` | **No** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 8080          # the sample app has a single port
  protocol    = "TCP"
}]
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->8080/TCP, metrics 9090->8080/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s "http://$LB_IP/"; echo                                      # Visitor count increments
curl -s "http://$LB_IP/db"; echo                                    # "connected"
curl -s -o /dev/null -w "%{http_code}\n" "http://$LB_IP:9090/healthz"   # 200 via the extra port
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,socket; s=socket.create_connection((os.environ['REDIS_HOST'],int(os.environ['REDIS_PORT'])),5); print('redis reachable')"
```

La NetworkPolicy autorise explicitement l'équilibreur de charge, les plages de sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les API Google, le trafic sortant vers l'IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une modification de version : deux pods se chevauchent brièvement. Avec NFS monté, c'est exactement la situation que l'élément déduit `Recreate` évite.
- `service_type = "ClusterIP"` supprime entièrement l'IP externe (et avec elle, votre accès `curl`) — utile pour les applications internes uniquement ; accédez-y via `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (sur un déploiement récent) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- Activez la segmentation uniquement après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `extra_service_ports` doit rester exclusivement TCP sur un Service de type LoadBalancer — mélanger UDP bloque définitivement le Service.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
extra_service_ports              = []
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** attribuer à chaque réplica son propre disque de bloc persistant en migrant la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | `true` ajoute un modèle de PVC par pod et sélectionne automatiquement `StatefulSet` (le plan échoue si `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `null` | Yes | Taille du PVC, par ex. `"10Gi"` — obligatoire lorsque activé (vérification lors du plan). |
| `stateful_pvc_mount_path` | `null` | **No** | Emplacement du montage du PVC — obligatoire lorsque activé ; doit différer de `nfs_mount_path` et de tout montage GCS (vérification lors du plan). |
| `stateful_pvc_storage_class` | `null` (`standard-rwo`, SSD-backed Balanced PD) | **No** | StorageClass ; `rad-hdd-rwo` (HDD) épargne le quota SSD régional restreint. S'applique **uniquement** aux **nouveaux** PVC. |
| `stateful_headless_service` | `null` | **No** | Crée `<SERVICE>-headless` (`clusterIP: None`) pour un DNS stable par pod. |
| `stateful_pod_management_policy` | `null` (`OrderedReady`) | Yes | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` (`RollingUpdate`) | Yes | `RollingUpdate` ou `OnDelete`. |
| `stateful_fs_group` | `0` (unset) | Yes (flag) — **create-time only** | Pod `fsGroup` : Kubernetes rend le volume accessible en écriture pour le groupe pour ce GID et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application sans privilèges (non-root) d'écrire. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # app runs as uid 999; any non-zero GID makes the PVC writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une brève interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s "http://$LB_IP/"; echo                   # still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les éléments associés de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient **son propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez le NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` est valable uniquement à la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert mais ne change rien.
- Modifier `stateful_pvc_storage_class` plus tard n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise du SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; la mise à l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du provider). Le changement a généralement bien pris effet : relancez **Update** sans modification ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = null
stateful_pvc_mount_path        = null
stateful_pvc_storage_class     = null
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut utiliser, dimensionné de sorte que les déploiements normaux tiennent toujours.

**You will:** créer un ResourceQuota avec une marge de sécurité · lire l'utilisation en temps réel par rapport à ce quota · constater le rejet par le plan d'une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Crée le ResourceQuota `app-quota` dans l'espace de noms. |
| `quota_cpu_requests` | `"4"` | Yes | Total des requêtes CPU sur l'ensemble des pods (vide = pas de limite). |
| `quota_cpu_limits` | `"4"` | Yes | Total des limites CPU ; ≥ requêtes. |
| `quota_memory_requests` | `"4Gi"` | Yes | Total des requêtes mémoire. **Suffixe binaire obligatoire** — un entier brut représente des octets et est rejeté lors du plan. |
| `quota_memory_limits` | `"8Gi"` | Yes | Total des limites mémoire ; ≥ requêtes. Suffixe binaire obligatoire. |
| `quota_max_pods` | `"20"` | Yes | Nombre maximal de pods (inclut les pods Job et CronJob). |
| `quota_max_services` | `"10"` | Yes | Nombre maximal de Services. |
| `quota_max_pvcs` | `"5"` | Yes | Nombre maximal de PVC. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
quota_max_pods        = "20"
quota_max_services    = "10"
quota_max_pvcs        = "5"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` affiche le ou les pods en cours d'exécution — application plus sidecar proxy — largement en dessous de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit appliqué.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les Jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble des éléments en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective:** maintenir l'application opérationnelle malgré des perturbations volontaires telles que les mises à niveau des nœuds Autopilot, et répartir les réplicas entre plusieurs domaines de pannes.

**You will:** exécuter deux réplicas avec un PDB qui autorise exactement une seule éviction · ajouter des contraintes de répartition de topologie et les observer sur la spécification du pod · apprendre quelles valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Crée le PDB `<PREFIX>-pdb`. Ignoré automatiquement lorsque `max_instance_count` vaut 1. |
| `pdb_min_available` | `"1"` | Yes | Nombre ou pourcentage qui doit rester opérationnel. Un nombre doit être strictement inférieur à `max_instance_count` (vérification lors du plan). |
| `enable_topology_spread` | `false` | Yes | Ajoute la zone et le nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Yes | `true` = `DoNotSchedule` (les pods peuvent rester Pending) ; `false` = `ScheduleAnyway`. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un déploiement progressif est lancé) et le HPA passe l'échelle à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous rencontrerez peut-être l'erreur *"Missing Resource Identity"* du provider — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica est arrondi à l'unité supérieure, ce qui fait qu'un pod unique ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant la totalité des réplicas bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas s'exécute généralement sans problème sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 3
pdb_min_available      = "1"
enable_topology_spread = false
```

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en cours d'exécution · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions du test de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `startup_probe_config` | `{ enabled = true, path = "/healthz" }` | Oui | Sonde de démarrage (startup) : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `health_check_config` | `{ enabled = true, path = "/healthz" }` | Oui | Sondes de vivacité **et** de disponibilité (readiness) (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque la passerelle (Gateway) est active (labs 19 à 21), elle pilote également la sonde de santé `HealthCheckPolicy` de l'équilibreur de charge. Lorsque App_GKE est déployé directement, c'est cette variable qui est active. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | **Non** | Test de disponibilité (uptime check) Cloud Monitoring : `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Créé uniquement en présence d'un hôte public stable (voir Points de vigilance). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # a real page, not the probe path
  check_interval = "60s"         # note the field name: check_interval
  timeout        = "10s"
}
alert_policies = [{
  name               = "lab-cpu-limit"
  metric_type        = "kubernetes.io/container/cpu/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. Le modèle de pod change (déploiement d'une révision / rollout), un test de disponibilité et une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <LB_IP>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, l'écran **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Remplacez `uptime_check_config.path` par `/healthz` et comparez : sur GKE, cela passe (contrairement à Cloud Run, où le frontal (front end) intercepte `/healthz`), mais un chemin réservé aux sondes prouve moins de choses qu'une vraie page.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds` et `kubectl get pods` montre l'augmentation du nombre de redémarrages. Restaurez la configuration sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que si le point de terminaison dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (sondé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la passerelle avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont supprimées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie du code 3xx ou 204 maintient kubelet satisfait mais fait échouer la sonde de santé de la passerelle (qui exige un code 200 littéral) lorsque vous arrivez au lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, path = "/healthz" }
health_check_config  = { enabled = true, path = "/healthz" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs d'initialisation ponctuels dans un ordre contrôlé, un CronJob planifié, et un service annexe que l'application contacte via une URL injectée.

**Vous allez :** remplacer la liste par défaut des jobs d'initialisation par une chaîne ordonnée (en redéfinissant le composant par défaut `db-init`) · ajouter un CronJob et l'exécuter à la demande · ajouter un service annexe `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | un job `db-init` (`postgres:15-alpine`, `scripts/db-init.sh`) | Oui | Jobs Kubernetes `<SERVICE>-<name>`. Champs : `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (par défaut true), `needs_secrets` (par défaut true). **Une liste fournie par vos soins remplace celle par défaut.** |
| `cron_jobs` | `[]` | Oui | CronJobs `<SERVICE>-<name>` : `schedule` (UTC), `image`, `command`, `args`, ressources, `concurrency_policy` (`Forbid`), limites d'historique, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **Non** | Déploiements et services supplémentaires `<SERVICE>-<name>` dans l'espace de noms. L'application obtient `<NAME>_URL = http://<SERVICE>-<name>:<port>` (ou `output_env_var_name`). Les champs incluent `image`, `port`, `env_vars`, `secret_env_vars`, les ressources, le dimensionnement, `persistent_volume`, les sondes. La suppression d'une entrée dotée d'un volume persistant (persistent_volume) supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # restate the default, or it is dropped
    name             = "db-init"
    image            = "postgres:15-alpine"
    command          = ["/bin/sh", "/scripts/script.sh"]
    script_path      = "scripts/db-init.sh"
    execute_on_apply = true
  },
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false          # no Cloud SQL proxy / DB env needed
    needs_secrets    = false
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
    needs_db        = false
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["echo gke cron ran"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Nouveaux jobs, un CronJob, un déploiement et un service pour `nginx`, ainsi qu'un déploiement (rollout) de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status, r.read(60))"
# 200 b'<!DOCTYPE html>...'
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` afin que le job soit recréé). Les deux jobs démarrent désormais dans la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` oblige Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et vérifiez que `kubectl get cronjob` indique `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Fournir `initialization_jobs` **remplace** l'élément `db-init` par défaut — redéfinissez-le si vous souhaitez toujours l'utiliser.
- Les jobs ne sont recréés que si leur définition ou le script monté change ; un apply sans modification laisse les jobs terminés intacts.
- Les pods annexes sont pris en compte dans le quota de ressources (ResourceQuota, lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = [{
  name             = "db-init"
  image            = "postgres:15-alpine"
  command          = ["/bin/sh", "/scripts/script.sh"]
  script_path      = "scripts/db-init.sh"
  execute_on_apply = true
}]
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer l'autorisation binaire (Binary Authorization) pour cette application, observer ce qu'elle fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et consulter le paramètre du cluster ainsi que la règle du projet · constater que la règle par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Temps :** 20 min pour l'autorisation binaire ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build et un déclencheur (trigger) qui compile et déploie lors d'un push. Requiert `github_repository_url` (vérification lors du plan). |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui (sensible) | PAT utilisé pour créer la connexion lors du premier apply ; stocké dans Secret Manager (`secret-<SERVICE>-github-token`) et réutilisé. |
| `github_app_installation_id` | `""` | Oui | Installation de l'application GitHub Cloud Build (recommandé pour les organisations). |
| `cicd_trigger_config` | `{ branch_pattern = "^main$" }` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Remplace les déploiements directs par un pipeline Cloud Deploy. Requiert `enable_cicd_trigger` (vérification lors du plan). |
| `cloud_deploy_stages` | `dev`, `staging`, `prod` (prod exige une approbation) | **Non** | Étapes : `name`, `target_name`, `namespace` (défaut `<SERVICE>-<stage>`), `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour l'autorisation binaire. Cela ne bloque rien en soi : la règle par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la règle du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW` (toutes les images s'exécutent), `REQUIRE_ATTESTATION` (seules les images signées s'exécutent) ou `ALWAYS_DENY`. La règle s'applique à l'ensemble du projet ; une règle stricte déjà existante est conservée. |

`gateway_backend_stage` (l'étape Cloud Deploy desservie par la passerelle Gateway) est un champ du groupe 19 dans le formulaire.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non modifiable sans risque). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La règle du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la règle par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la règle du projet exige des attestations et que le cluster vérifie les images ; ces deux éléments sont configurés dans `Services_GCP`. Ensuite, chaque pod du cluster — y compris les frères et sœurs de `additional_services` — est soumis à la même règle.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez (push) un commit et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une règle qui exige des attestations (`REQUIRE_ATTESTATION`, configurée dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la règle, retours arrière compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus de `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La règle d'autorisation binaire est un **singleton à l'échelle du projet** : la durcir affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé lors du plan — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS mutualisé sur lequel l'écriture de l'application s'effectue, prouver que les fichiers survivent au remplacement d'un pod, et comprendre que la machine virtuelle NFS fournit également Redis.

**You will :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job (deadline).
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre délimité à l'application `/share/<SERVICE>`) dans le pod et les jobs qui le demandent. Rend également l'hôte Redis par défaut disponible. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (vérification lors du plan). |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Utiliser une machine virtuelle NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une machine virtuelle NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour chaque job Kubernetes, compté à partir de la **création** du job (le temps de provisionnement du nœud Autopilot est donc pris en compte). |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Configurer `enable_nfs = false` alors que `enable_redis = true` est défini et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS joue un rôle critique (load-bearing) même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou redirigé ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seul un cycle écriture-redémarrage-lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; préférez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriétaire · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le chiffrement CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage dans un bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable en toute sécurité (Update-safe) | Ce qu'il fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | `[]` | **Non** | Buckets nommés `gcs-<SERVICE>-<name_suffix>` : `location`, `storage_class`, `force_destroy` (par défaut **true**), `versioning_enabled`, `lifecycle_rules`, `public_access_prevention`, `uniform_bucket_level_access`, `cors`. **Supprimer une entrée détruit ce bucket et ses objets.** |
| `gcs_volumes` | `[]` | **Non** | Montages GCS Fuse : `name`, `bucket_name` (vide = l'entrée `storage_buckets` dont le `name_suffix` est égal à `name`), `mount_path`, `readonly`, `mount_options` (par défaut `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit le CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle n'est appliquée qu'à un registre créé par ce module lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection de la rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by the sample app's non-root user (uid 999)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Apply {#step-2--apply-12}

**Update** (avertissement : `storage_buckets` et `manage_storage_kms_iam` ne peuvent pas être modifiés en toute sécurité). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un Deployment, le montage appartient alors à root et le processus uid-999 obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend accessible en écriture pour le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** modifiable en toute sécurité et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC (vérification au moment du plan).

#### Revenir en arrière {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Group 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (l'application d'exemple n'utilise pas Redis, ce lab inspecte donc la configuration injectée).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable en toute sécurité (Update-safe) | Ce qu'il fait |
|---|---|---|---|
| `enable_redis` | `true` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'adresse IP du serveur NFS (Redis est co-hébergé sur la machine virtuelle NFS Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `redis_auth` | `""` | Oui (sensible) | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez cette variable sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle (Foundation) injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Apply {#step-2--apply-13}

**Update**. Le Secret explicit-secrets est mis à jour et le pod subit un redémarrage progressif (rolling update). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la référence, où `REDIS_URL=redis://<nfs-ip>:6379` était présent et `REDIS_AUTH` absent.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le paramètre adapté pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et échoue uniquement au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Revenir en arrière {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

---

### Lab 16 — Configuration de la base de données (Group 16) {#lab-16--database-configuration-group-16}

> **Objectif :** adapter la connexion à la base de données aux noms de variables attendus par une application, comprendre quels paramètres de base de données sont inertes ou dangereux, et exécuter une véritable rotation de mot de passe.

**Vous allez :** ajouter des variables d'environnement alias pour l'hôte, l'utilisateur, le nom, le port et le mot de passe · confirmer que `application_database_name`/`user` ne renomment rien · activer la rotation automatique des mots de passe, la déclencher et confirmer que l'application se reconnecte.
**Temps :** 40 min · **Coût :** faible (un Cloud Run Job de rotation, un service de répartition et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable en toute sécurité (Update-safe) | Ce qu'il fait |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **Non** — à traiter comme **à la création** (create-time) | `POSTGRES`, `MYSQL`, une version épinglée telle que `POSTGRES_17`, ou `NONE`. `NONE` nécessite également `enable_cloudsql_volume = false` (vérification au moment du plan). Modifier le moteur ultérieurement pointe l'application vers une base de données différente et vide. |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome / standalone uniquement). |
| `application_database_name` | `"gkeappdb"` | Oui | **Inerte** : la base de données porte toujours le nom défini par `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Oui | **Inerte** : l'utilisateur porte toujours le nom défini par `SERVICE`. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). **Le modifier sur un déploiement en cours rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit relancé. |
| `enable_postgres_extensions` | `false` | Oui | Installe les extensions de `postgres_extensions` (une liste du Groupe 0, pas sur le formulaire). Les activer seules depuis le formulaire n'installe rien sur App_GKE. Doit correspondre au moteur (vérification au moment du plan). |
| `enable_mysql_plugins` | `false` | Oui | Idem, pour les plugins MySQL de `mysql_plugins` (Groupe 0). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un Cloud Run Job de rotation `<SERVICE>-pw-rotator`, un service de répartition et un déclencheur Eventarc déclenché par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes pendant lesquelles le rotateur patiente après l'ajout de la nouvelle version du secret avant de désactiver l'ancienne. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
application_database_name      = "labgkedb"          # set to prove it is inert
application_database_user      = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Apply {#step-2--apply-14}

**Update**. Le pod est redémarré avec les nouvelles variables d'environnement ; le job de rotation, le service de répartition et le déclencheur sont créés. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

À présent, effectuez une véritable rotation du mot de passe, puis faites en sorte que l'application le prenne en compte :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
curl -s "http://$LB_IP/db"; echo         # {"status":"connected", ...} with the NEW password
curl -s "http://$LB_IP/"; echo           # counter still increments
```

#### Pour aller plus loin {#explore-further-14}

- `database_type = "NONE"` sur un déploiement **neuf** (avec `enable_cloudsql_volume = false`) : pas de base de données, pas de sidecar proxy, et l'exemple `db-init` s'arrête immédiatement avec le message *"No database configured"*. Laisser `enable_cloudsql_volume = true` fait échouer le plan.
- `enable_postgres_extensions = true` avec `database_type = "MYSQL"` fait échouer le plan.

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit une nouvelle version de secret pendant que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — toutes les connexions échouent jusqu'à ce que `db-create` soit relancé. Utilisez plutôt la rotation.
- Après une rotation, les pods conservent le mot de passe avec lequel ils ont démarré. Les nouvelles connexions à la base de données provenant d'un pod non redémarré échouent dès que l'ancien mot de passe cesse de fonctionner ; redémarrez la charge de travail après l'intervalle de synchronisation (l'étape ci-dessus s'en charge).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent vers `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume vers l'adresse IP privée de l'instance — ne supposez pas qu'elles correspondent d'une plateforme à l'autre.

#### Revenir en arrière {#revert-14}

```hcl
application_database_name     = "gkeappdb"
application_database_user     = "gkeappuser"
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
db_password_env_var_name      = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

Désactiver la rotation supprime le job, le service de répartition et le déclencheur ; le mot de passe actuel (ayant fait l'objet d'une rotation) reste valide.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Vous allez :** modifier le planning et la rétention du CronJob de sauvegarde · lancer une exportation immédiate et retrouver le fichier dans le bucket de sauvegarde · comprendre les prérequis d'une restauration.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron (UTC) du CronJob d'export `<SERVICE>-db-export`. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes pour n'en garder que les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute le Job d'import `<SERVICE>-db-import` pour restaurer `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et `backup_file` (vérifications au moment du plan). |
| `backup_source` | `"gcs"` | Oui | Laisser à `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Oui | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `backup_format` | `"sql"` | Oui | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données **et** les fichiers du disque partagé. Le job de sauvegarde copie également les fichiers des buckets de l'application dans le dossier `files/` du bucket de sauvegardes. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez la restauration dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne lance pas l'application.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom du service du nouveau
   déploiement :

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de l'application :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Lisez les journaux du job d'import : l'exécution se termine par `Import Complete`. Vérifiez ensuite vos données sur le nouveau site.
   Si votre application utilise des comptes, ce sont ceux de l'ancien site, avec leurs anciens mots de passe.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

**L'exemple `backup.sql`.** Le module place un petit fichier d'exemple dans chaque bucket de sauvegardes. Il crée une
table `platform_validation` contenant une seule ligne. Sur ce site, l'import est refusé comme n'importe quelle autre sauvegarde, car le
job `db-init` a déjà créé la table `visitors`. Pour tester un import sans disposer de votre propre sauvegarde, omettez
les étapes 1 et 3 et utilisez `backup_file = "backup.sql"` avec `backup_format = "sql"` dans le nouveau
déploiement : les journaux indiquent alors `Platform validation table is ready.`

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée pour ce lab.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et affichez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que les fichiers du disque partagé sous `nfs_files/`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, et non un URI `gs://`.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application lors du déploiement.

**Vous allez :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter avec le compte utilisateur de l'application · lire les journaux du Job pour prouver le respect de l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le Job `<SERVICE>-custom-sql-scripts`, qui applique chaque fichier `.sql` situé sous le préfixe dans l'ordre lexicographique. Nécessite une base de données, un bucket et un chemin (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket contenant les scripts ; le module y accorde l'accès `roles/storage.objectViewer` au compte de service de la charge de travail. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe à l'intérieur du bucket ; une valeur vide est refusée car elle n'exécuterait rien silencieusement. |
| `custom_sql_scripts_use_root` | `false` | Oui | S'exécute en tant qu'utilisateur de base de données root (pour `CREATE EXTENSION`, les rôles, etc.) au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-16}

Préparez deux scripts dans lesquels `02` échoue s'il s'exécute avant `01` :

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque afin que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quels cas le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`, etc.
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant amènera le Job à ne rien trouver.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Servir l'application en HTTPS via l'équilibreur de charge global de la Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son adresse IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et naviguer vers `https://<a-b-c-d>.nip.io` · voir la sonde de santé (health check) de la Gateway refléter votre sonde de vivacité · comprendre l'effet d'un renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge applicatif externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_domain` | `false` | **Non** | Active la Gateway (`gke-l7-global-external-managed`) avec des écouteurs HTTP et HTTPS et un certificat Certificate Manager. Sans `application_domains`, l'hôte est l'adresse au format tiret `<a-b-c-d>.nip.io` de l'IP de la Gateway. |
| `application_domains` | `[]` | **Non** | Vos noms d'hôte ; chacun nécessite un enregistrement DNS `A` pointant vers l'IP de la Gateway avant qu'un certificat ne puisse être émis. |
| `reserve_static_ip` | `true` | Oui | Réserve une IP statique : `<SERVICE>-lb-ip` (régionale) pour un LoadBalancer simple, `<SERVICE>-gateway-ip` (globale) pour la Gateway. |
| `static_ip_name` | `""` | **Non** | Remplace le nom de la ressource IP. Renommer libère l'ancienne adresse et en réserve une **nouvelle** — l'IP et l'hôte `nip.io` changent. |
| `network_tags` | `["nfsserver"]` | Oui | **Inerte** : fusionné dans une valeur qu'aucun composant ne lit ; Autopilot ne permet pas à une charge de travail de définir des tags de nœud. NFS n'en dépend pas. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `network_name` | `""` | Oui | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy vers laquelle la Gateway achemine le trafic ; ignoré sans Cloud Deploy. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Pour utiliser votre propre domaine à la place, définissez `application_domains = ["app.example.com"]` et, après l'apply, créez un enregistrement `A` pour celui-ci pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_custom_domain` n'est pas update-safe). Attendez-vous à la création d'une IP globale `$SERVICE-gateway-ip`, d'une Gateway `$PREFIX-gateway`, d'un HTTPRoute `$PREFIX-route`, d'un `HealthCheckPolicy`, d'un `GCPBackendPolicy`, et d'objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse régionale `$SERVICE-lb-ip` est **libérée** (la Gateway possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/"; echo                 # Hello from Sample App! ...
curl -s "https://$HOST/whoami"; echo           # x_forwarded_for / x_forwarded_proto now set by the Google front end
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas de seconde porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est défini sur `ClusterIP`, de sorte que rien n'atteint les pods en contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas situés derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- La Gateway étant active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) : la vérification sonde désormais `https://<a-b-c-d>.nip.io`.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réattribue une adresse à la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-17}

- L'activation ou la désactivation de la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour vos enregistrements DNS et vos signets en conséquence.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également l'adresse mais ne dispose pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = false
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

La Gateway, le certificat et l'IP globale sont supprimés et une nouvelle adresse `$SERVICE-lb-ip` régionale est réservée — relisez `LB_IP` (Tâche 2, étape 1). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou groupes nommés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la page de connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (`enable_custom_domain = true` du Lab 19 ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan (plan-time guards) de l'étape 2 se déclencheront sans cela.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Ajoute `iap` à l'élément `GCPBackendPolicy` et accorde le rôle `roles/iap.httpsResourceAccessor` au niveau du **projet** aux identités listées (ainsi qu'à l'identité effectuant le déploiement). |
| `iap_authorized_users` | `[]` | Oui | `user:…` ou `serviceAccount:…` (une adresse e-mail simple se voit ajouter `user:`). |
| `iap_authorized_groups` | `[]` | Oui | `group:…`. Au moins un utilisateur ou un groupe est requis (vérification au moment du plan). |
| `iap_oauth_client_id` | `""` | Oui (sensible) | ID client OAuth. Requis (vérification au moment du plan). |
| `iap_oauth_client_secret` | `""` | Oui (sensible) | Stocké en tant que secret Kubernetes `<SERVICE>-iap-oauth`. Requis (vérification au moment du plan). |
| `iap_support_email` | `""` | Oui | Contact de support pour l'écran de consentement. Requis (vérification au moment du plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)** : configurez-le (définissez le type sur *Internal* [Interne] si votre projet se trouve au sein d'une organisation, sinon *External* [Externe]), avec votre e-mail de support.
2. **APIs & Services (API et services) → Credentials (Identifiants) → Create credentials (Créer des identifiants) → OAuth client ID (ID client OAuth)**, choisissez le type **Web application (Application Web)**. Créez-le, puis modifiez-le pour ajouter l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (from Lab 19)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est défini sur true, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, IAP est désactivé silencieusement et l'application est exposée sans authentification) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et effectuez une **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous voyez le compteur de visiteurs. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-18}

- `curl -s "https://$HOST/whoami"` depuis une session de navigateur autorisée affiche `X-Goog-Iap-Jwt-Assertion` parmi les **noms** d'en-tête — l'assertion d'identité signée qu'une application peut vérifier.
- Essayez d'activer `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés en même temps).

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé sous le nom `ClusterIP`, de sorte qu'il n'y a pas de deuxième adresse (voir la section *Explore further* du Lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui permet également d'accéder aux autres applications protégées par IAP situées dans le même projet pour les mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau le code 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle Gateway avec un certificat `nip.io` même sans le lab 19) · retrouver la règle associée au service de backend de la passerelle · voir les sondes d'attaque SQLi/XSS passer du code 200 au code 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une règle Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la règle `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000 à 1003 ; blocage basé sur le débit à 500 req/min par IP à la priorité 2000 ; autorisation par défaut) et l'associe via la ressource `GCPBackendPolicy`. Active la Gateway. Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | CIDR autorisés à la priorité 100, en amont des règles du WAF. Utilisés également comme niveau d'accès administrateur VPC-SC (lab 22). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre ressource `<SERVICE>-waf-policy` ; lorsqu'Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | N'active que le chemin de la Gateway. La ressource `GCPBackendPolicy` ne comporte pas de champ CDN, de sorte que le service de backend conserve `enableCDN: false` jusqu'à ce que vous activiez le CDN vous-même. S'exclut mutuellement avec IAP. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas update-safe). Si la Gateway n'était pas déjà active (lab 19 annulé/revert), elle est créée maintenant avec un certificat `nip.io` et l'IP régionale de l'équilibreur de charge est libérée. Compter environ 10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"
# securityPolicy: .../<SERVICE>-waf-policy   enableCDN: false

export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis vérifiez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"; done | sort | uniq -c`) — dès que la règle de limitation de débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors le code 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne permet pas de sélectionner une règle : seule la règle propre au module est systématiquement associée.
- Armor protège uniquement la Gateway. Une IP externe de niveau 4 restante sur le service (section *Explore further* du lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée ; si aucune autre fonctionnalité des labs 19 à 21 ne requiert la Gateway, celle-ci est supprimée et une IP d'équilibreur de charge régional est à nouveau réservée (relire `LB_IP`).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier requiert `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui · masqué dans les projets gérés par RAD | Crée un périmètre standard doté de niveaux d'accès pour le VPC, les IP admin, IAP et la CI/CD. Ignore l'action en affichant un avertissement (et renvoie `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que l'auteur du déploiement ne dispose pas des permissions requises. |
| `vpc_cidr_ranges` | `[]` | Oui · masqué dans les projets gérés par RAD | CIDR VPC pour le niveau d'accès au réseau ; vide = découvert automatiquement (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui · masqué dans les projets gérés par RAD | Journalise les violations sans les bloquer. Conserver `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui · masqué dans les projets gérés par RAD | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Configurations d'audit du projet pour `allServices` (`ADMIN_READ`, `DATA_READ`, `DATA_WRITE`) ainsi que les surcharges Secret Manager et Cloud KMS. |

#### Étape 1 — Configurer {#step-1--configure-19}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-19}

**Mise à jour** (avertissement sur `enable_audit_logging`). Compter environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "http://$LB_IP/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé le VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Endroit où le périmètre est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit** (IAM & Admin → Audit Logs), examinez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), analysez une journée de journaux de violations avant d'activer définitivement `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit s'appliquent **à l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer le VPC-SC sans analyser les journaux de simulation (dry-run) peut interrompre simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous d'un réplica, donc `min_instance_count = 0` ne met pas l'application en veilleuse ; pour libérer de la capacité dans le cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate pendant que NFS est monté, attendez-vous donc à une courte interruption).

4. **Redémarrer les pods** pour prendre en compte des secrets pivotés ou une image re-poussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancer un job de configuration de base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc depuis la propre vue de l'application plutôt que de vous connecter depuis votre poste de travail :

   ```bash
   curl -s "http://$LB_IP/db"; echo
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # gunicorn access/error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="gkeapp"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions antérieures traitaient cela comme « aucun cluster » et ignoraient chaque ressource Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à un **arrêt par une sonde**, et non à un dépassement de mémoire (qui indique `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (Task 2, étape 3).
- **`/` indique « DB unavailable » ou `/db` renvoie 500 :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne rien exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires de mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est d'aucune utilité ; fiez-vous à la réponse HTTP traversant l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième tentative a fonctionné dans les deux cas.
- **Échec de la construction ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques aux paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ces variables ne sont jamais affichées sur le formulaire. La plateforme ou un module conteneur (tel que `Ghost_GKE`) les définit ; conservez leurs valeurs par défaut lors du déploiement direct de `App_GKE`.

| Variable | Valeur par défaut | Objet |
|---|---|---|
| `module_description` | description du catalogue | Description du catalogue affichée dans la plateforme. |
| `module_documentation` | URL du guide de configuration | Lien d'aide dans la plateforme. |
| `module_dependency` | `["Services_GCP"]` | Modules qui doivent être déployés en premier. |
| `module_services` | liste des services GCP | Liste des services lisible par l'homme pour la boîte de dialogue de confirmation. |
| `requires_services` | `create_postgres`, `create_network_filesystem`, `create_google_kubernetes_engine` … | Quelles fonctionnalités de Services_GCP la plateforme doit activer pour ce module. |
| `credit_cost` | `0` | Coût du module en crédits de la plateforme. |
| `require_credit_purchases` | `false` | Frais payables uniquement à partir des crédits achetés. |
| `enable_purge` | `true` | N'a aucun effet ; un destroy supprime toujours les ressources. |
| `public_access` | `true` | Répertorié dans le catalogue public. |
| `require_services_gcp_module` | `true` | Échoue le plan si aucun réseau Services_GCP n'existe. |
| `shared_users` | `[]` | Utilisateurs autorisés à voir et à déployer le module indépendamment de `public_access`. |
| `technical_support_users` | `[]` | Contacts de support pour le module. |
| `enable_multi_cluster_service` | `false` | Réservé pour Multi-Cluster Services ; ne crée rien dans cette version. |
| `postgres_extensions` | `[]` | Liste des extensions utilisées avec `enable_postgres_extensions` (Lab 16). |
| `mysql_plugins` | `[]` | Liste des plugins utilisés avec `enable_mysql_plugins` (Lab 16). |
| `resource_creator_identity` | compte de service RAD | Identité empruntée par Terraform pour créer des ressources et sonder le cluster. |
| `impersonation_service_account` | `""` | Identité pour les appels GCP des scripts d'assistance (déploiements inter-projets). |
| `job_execution_wait_timeout` | `900` | Secondes pendant lesquelles l'apply attend le job `db-create`. |
| `explicit_secret_values` | `{}` | Valeurs de secret fournies directement par un module conteneur. |
| `scripts_dir` | `""` | Remplacement du répertoire de scripts pour un conteneur ; vide = `scripts/` de ce module. |

## Résumé {#summary}

| Tâche / Lab | Type | Résultat |
|---|---|---|
| Tâche 1 — Déployer la référence | Automatisé | Le module déploie l'application Flask d'exemple dans le cluster GKE Autopilot partagé avec une base de données, un stockage NFS, des jobs d'initialisation et une adresse IP externe |
| Tâche 2 — Accéder et vérifier | Manuel | Les quatre points de terminaison répondent ; base de données, secrets, variables d'environnement, points de montage, jobs et image confirmés à partir des objets en direct |
| Lab 2 — Identité de déploiement | Fonctionnalité | Destinataires des alertes, tableau de bord et alertes par défaut ; libellés sur les ressources existantes |
| Lab 3 — Identité de l'application | Fonctionnalité | Nom d'affichage/description modifiés sans rien renommer ; l'incrémentation de version reconstruit l'image |
| Lab 4 — Environnement d'exécution et mise à l'échelle | Fonctionnalité | Min/max HPA respectés ; un changement de taille de conteneur remplace les pods ; protection VPA démontrée |
| Lab 5 — Variables d'environnement et secrets | Fonctionnalité | Variables d'environnement en clair, variables d'environnement Secret Manager via SecretSync, et protection automatique des valeurs nommées d'après des identifiants |
| Lab 6 — Configuration du backend GKE | Fonctionnalité | Port de service supplémentaire, affinité, délai de grâce et NetworkPolicy maintenant le LB, la base de données et Redis opérationnels |
| Lab 7 — StatefulSet / PVC | Fonctionnalité | StatefulSet avec un PVC HDD ; persistance prouvée par écriture–redémarrage–lecture |
| Lab 8 — Quota de ressources | Fonctionnalité | Quota d'espace de noms avec marge de dépassement (surge) ; mémoire en nombre entier brut rejetée |
| Lab 9 — Fiabilité | Fonctionnalité | PDB autorisant une perturbation ; répartition topologique par zone/nœud |
| Lab 10 — Observabilité | Fonctionnalité | Durées des sondes sur le pod en direct ; test de disponibilité sur l'hôte `nip.io` ; alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Fonctionnalité | Jobs d'initialisation ordonnés, exécution d'un CronJob à la demande et composant frère atteint via une URL injectée |
| Lab 12 — CI/CD | Fonctionnalité (CI/CD externe) | Lecture de Binary Authorization ; présentation détaillée de CI/CD et Cloud Deploy |
| Lab 13 — Stockage NFS | Fonctionnalité | Montage NFS déplacé et persistance prouvée ; NFS démontré comme supportant Redis |
| Lab 14 — Cloud Storage | Fonctionnalité | Compartiment + montage GCS Fuse écrit par l'utilisateur non root ; CMEK sur les compartiments |
| Lab 15 — Cache Redis | Fonctionnalité | Changement de port et bascule `REDIS_URL` → `REDIS_AUTH` lors de la définition d'un mot de passe |
| Lab 16 — Configuration de la base de données | Fonctionnalité | Alias de variables d'environnement de base de données ; nom/utilisateur inactifs affichés ; rotation réelle du mot de passe avec reconnexion |
| Lab 17 — Sauvegarde et maintenance | Fonctionnalité | Planning d'exportation, sauvegarde à la demande ; méthode de restauration dans un nouveau déploiement comprise |
| Lab 18 — Scripts SQL personnalisés | Fonctionnalité | Scripts ordonnés depuis votre compartiment exécutés en tant qu'utilisateur de l'application |
| Lab 19 — Accès et réseau | Fonctionnalité | Passerelle avec HTTPS `nip.io` sans configuration ; comportement d'IP statique |
| Lab 20 — Identity-Aware Proxy | Fonctionnalité (externe) | Requêtes anonymes redirigées vers la connexion Google ; utilisateurs autorisés acceptés |
| Lab 21 — Cloud Armor et CDN | Fonctionnalité | WAF attaché et bloquant les injections SQL/XSS ; CDN activé hors bande |
| Lab 22 — VPC-SC et journaux d'audit | Fonctionnalité (VPC-SC externe) | Journaux d'audit d'accès aux données du projet activés ; résultat du périmètre VPC-SC rapporté honnêtement |
| Tâche 3 — Exploiter | Manuel | Inspecter, mettre à l'échelle, mettre à jour, redémarrer, gérer les secrets/jobs/stockage, relancer la configuration de la base de données |
| Tâche 4 — Observer | Manuel | Journaux de conteneurs et de LB ; tableau de bord, alertes et tests de disponibilité |
| Tâche 5 — Dépanner | Manuel | Diagnostiquer les déploiements silencieux sans effet, les problèmes de pods, de base de données, de jobs, de planification, de quota, de passerelle et « appliqués mais inactifs » |
| Tâche 6 — Nettoyer | Automatisé | La suppression efface toutes les ressources du module ; nettoie ce que les labs ont créé en dehors du module |
