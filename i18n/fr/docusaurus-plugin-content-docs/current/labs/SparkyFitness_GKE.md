---
title: "SparkyFitness sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez SparkyFitness sur GKE Autopilot dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/SparkyFitness_GKE.md @ ce7fdd13 sha256:3abf3ca5aaf7 -->

# SparkyFitness sur GKE Autopilot — Guide de lab {#sparkyfitness-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/SparkyFitness_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le build d'image et le premier apply ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 8 à 9 heures.

SparkyFitness est un outil de suivi familial auto-hébergé pour l'alimentation, la condition physique, l'eau et la santé : un serveur d'API Node.js (`codewithcj/sparkyfitness_server`) sur PostgreSQL, et un frontend React distinct (`codewithcj/sparkyfitness`) servi par nginx. Le module **SparkyFitness sur GKE Autopilot** les exécute sous forme de **deux Deployments** sur le cluster GKE Autopilot partagé :

- le **backend** est la charge de travail principale du module (`$SERVICE`, port 3010), doté d'un sidecar Cloud SQL Auth Proxy vers Cloud SQL for PostgreSQL 15. Son image est compilée par Cloud Build à partir d'un wrapper léger (`FROM codewithcj/sparkyfitness_server:<application_version>`) dont la seule modification ajoute SSL aux trois pools de connexions à la base de données de l'application — SSL n'est utilisé que lorsque l'hôte de la base de données n'est pas l'adresse de boucle locale (loopback). Sur GKE, où le proxy écoute sur `127.0.0.1`, rien ne change ;
- le **frontend** (`$SERVICE-frontend`, port 80) est un service compagnon fourni par le module qui exécute l'image précompilée `codewithcj/sparkyfitness:<application_version>`. Il dispose de **son propre** service LoadBalancer externe sur une IP régionale réservée (`$SERVICE-frontend-ip`), et son serveur nginx transmet par proxy `/api`, `/uploads`, `/mcp` et `/health-data` vers le Service interne au cluster du backend sur le port 80. Les utilisateurs naviguent sur cette adresse jusqu'à ce que le site soit en HTTPS ; la sortie `service_url` indique toujours l'adresse à utiliser.

Les éléments spécifiques à SparkyFitness proviennent de la configuration partagée de l'application SparkyFitness : le Dockerfile du wrapper du backend, le job `db-init` (qui crée le rôle de migration avec `CREATEDB` et `CREATEROLE`, ainsi que la base de données), trois secrets générés (`SPARKY_FITNESS_API_ENCRYPTION_KEY`, `BETTER_AUTH_SECRET`, `SPARKY_FITNESS_APP_DB_PASSWORD`) et l'environnement du backend (`SPARKY_FITNESS_FRONTEND_URL`, inscription, administrateur, journaux, SMTP). Le backend applique ses propres migrations à chaque démarrage et crée lui-même le rôle d'exécution aux privilèges limités (`app_db_user`). Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

La **Gateway** du socle (avec son certificat `nip.io`, IAP et Cloud Armor) mène au frontend, ce qui couvre toute l'application. Un nouveau site démarre sur l'adresse HTTP simple du frontend et passe en HTTPS lors du premier Update une fois le certificat prêt (Lab 19).

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de suivi de SparkyFitness. C'est plusieurs labs en un : tout le monde déploie et vérifie une référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployez une référence avec les valeurs par défaut et vérifiez-la, y compris la première connexion. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer SparkyFitness avec les valeurs par défaut, ouvrir le frontend, se connecter et trouver chaque ressource créée | 45–60 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient sur le tableau de bord, épingler la version de SparkyFitness utilisée par les deux images et savoir quel champ d'identité ne doit jamais changer | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Mettre à l'échelle le backend avec le HPA, ajouter un budget de perturbation (disruption budget), choisir entre VPA et HPA, et voir un changement de CPU/mémoire remplacer le pod | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Configurer SparkyFitness lui-même (inscription, administrateur, journalisation, SMTP, URL publique) et injecter vos propres variables et secrets Secret Manager dans le backend | 25 min | Négligeable | SMTP uniquement : un compte SMTP |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Modifier l'affinité de session, la stratégie de déploiement (rollout) et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans rompre le chemin du frontend vers le backend | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir le backend en un StatefulSet avec un disque par pod et prouver le scénario écriture–redémarrage–lecture (SparkyFitness lui-même conserve son état dans PostgreSQL) | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajustez les sondes du backend via les paramètres qui les contrôlent réellement (elles contrôlent aussi la vérification de santé du Gateway), et ajoutez un test de disponibilité et une alerte personnalisée | 25 min | Petit (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Enchaînez vos propres jobs après le `db-init` de SparkyFitness, ajoutez un CronJob planifié et ajoutez un troisième service parallèle à côté du frontend | 30 min | Petit (un réplica supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Découvrez pourquoi le montage NFS par défaut existe (il fournit Redis, que SparkyFitness n'utilise pas), déplacez-le et prouvez que les fichiers qui s'y trouvent survivent à un redémarrage | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionnez un bucket, montez-le dans le backend avec GCS Fuse, écrivez dedans, chiffrez-le avec CMEK et lisez les paramètres de sonde que ce groupe contient également | 30 min | Petit (bucket, clé KMS) | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Découvrez quels noms de base de données et utilisateurs SparkyFitness utilise réellement, lisez les variables de connexion `SPARKY_FITNESS_DB_*` et exécutez une véritable rotation de mot de passe | 40 min | Petit (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécutez vos propres scripts SQL ordonnés à partir d'un bucket GCS sur la base de données SparkyFitness | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspectez le Gateway que le socle place déjà devant l'application, observez le passage du site en https et contrôlez les IP statiques | 30 min | Oui (équilibreur de charge global + IP, déjà présent dans le socle) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Mettez IAP sur le Gateway, devant l'ensemble de l'application | 30 min | Petit | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Attachez un WAF Cloud Armor au Gateway et observez les variables Redis injectées par les valeurs par défaut (SparkyFitness ne les utilise pas) | 30 min | Oui (règle Armor) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez SparkyFitness depuis la plateforme RAD, ouvrez son frontend, connectez-vous et
  localisez chaque ressource qu'il provisionne — y compris les deux adresses publiques (frontend et
  Gateway du backend) et celle dont les utilisateurs ont réellement besoin.
- Modifier un groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la politique déployé.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL,
  Filestore, Artifact Registry et les comptes de service partagés dont dépend ce
  module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme
  détecte automatiquement s'il existe déjà dans le projet cible et
  le provisionne avant ce module si nécessaire (voir tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="sparkyfitness"      # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # backend Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # the backend; becomes sts/$SERVICE in Lab 7
export FE="deploy/$SERVICE-frontend"       # the frontend sibling
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; relancez le
bloc après la Tâche 1. La Tâche 1 ajoute `FRONT_URL` (l'adresse que parcourent les utilisateurs), `HOST`/`URL` (le
Gateway du backend) et `LB_IP` (l'adresse IP du Gateway, à laquelle font référence les commandes
foundation-generic ci-dessous).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent :

- Déploiement du **Backend** `$SERVICE` : un réplica (2 vCPU / 2 GiB) mis à l'échelle automatiquement de 1 à
  3 par un HPA, avec le sidecar Cloud SQL Auth Proxy, la stratégie de mise à jour `Recreate` (car le partage
  NFS est monté sur `/mnt/nfs`), ainsi que les sondes de démarrage, de vivacité et de disponibilité
  (readiness) sur `GET /api/health` au port 3010.
- Déploiement du **Frontend** `$SERVICE-frontend` (0,5 vCPU / 512 MiB, la même plage de réplicas de 1 à 3)
  et son Service `$SERVICE-frontend` de type `LoadBalancer` sur l'IP régionale réservée
  `$SERVICE-frontend-ip`. Il dessert du HTTP simple jusqu'à ce que le site passe en https (Lab 19), après quoi il se
  contente de rediriger.
- Un **Gateway** devant le frontend (`enable_custom_domain = true`) : une IP globale réservée, un
  certificat géré par Google pour un nom d'hôte `<ip-with-dashes>.nip.io`, une `HealthCheckPolicy` qui
  reflète la sonde de vivacité et un `GCPBackendPolicy` avec un délai d'expiration de 3 600 secondes. Le Gateway
  étant activé, le Service du backend est `ClusterIP`.
- Une base de données PostgreSQL 15 et un utilisateur nommés d'après le service ; les trois secrets de
  SparkyFitness et le mot de passe de la base de données dans Secret Manager ; le bucket `gcs-<service>-backups` du
  socle et un CronJob nocturne d'export de la base de données.
- Configuration de Redis active (`enable_redis = true`, qui nécessite le serveur NFS, `enable_nfs = true`), bien que
  SparkyFitness n'utilise pas Redis — voir le Lab 13 et le Lab 21. Pas de PodDisruptionBudget
  (`enable_pod_disruption_budget = false`).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **SparkyFitness (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste sur ses valeurs par défaut. Si un SparkyFitness s'exécute déjà sur le même locataire dans ce projet (par exemple la variante Cloud Run), définissez un `tenant_id` ou `application_name` différent et mettez à jour vos variables de shell en conséquence. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis compile l'image
   du backend avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes
   synchronisés depuis Secret Manager, l'IP du frontend et les buckets, et exécute les jobs ponctuels :
   le `nfs-setup` et le `db-create` du socle, puis le `db-init` de SparkyFitness. Enfin, elle crée le déploiement du
   backend (dont le premier démarrage applique les migrations de schéma et crée le rôle d'exécution),
   le déploiement du frontend et son Service LoadBalancer, ainsi que le Gateway. Un premier
   déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique qu'il a réussi, relancez le bloc de variables de shell de
   **Prerequisites**, puis listez le contenu de l'espace de noms et trouvez les deux adresses :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"

   # The address users browse: the frontend LoadBalancer (the service_url output)
   FRONT_IP=$(kubectl get svc "$SERVICE-frontend" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export FRONT_URL="http://$FRONT_IP"

   # The backend API's Gateway
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"      # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "frontend: $FRONT_URL   gateway: $URL"
   ```

   Attendez-vous à deux Deployments (`$SERVICE` avec 2/2 conteneurs, `$SERVICE-frontend` avec 1/1),
   aux jobs terminés `…-nfs-setup`, `…-db-create` et `…-db-init`, à un CronJob `…-db-export`, à un
   Service `LoadBalancer` `$SERVICE-frontend`, à un Service `ClusterIP` `$SERVICE` et à une Gateway
   `${PREFIX}-gateway`. Les sections **Sorties** (Outputs) du déploiement affichent `service_url` et `frontend_url` (qui correspondent tous deux au
   frontend) ainsi que `backend_cluster_url` (l'adresse interne au cluster du backend).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Le frontend répond.** Il s'agit de l'adresse que vous communiquez aux utilisateurs :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"            # 200 — the React app
   curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"  # proxied by nginx to the backend
   ```

   Dans l'enregistrement du 2026-09-08, le frontend a répondu **200** avec le code HTML de l'application réelle. La deuxième
   requête passe par le nginx du frontend pour atteindre le backend ; un code 200 à cet endroit prouve donc que
   le chemin du frontend vers le backend fonctionne. Elle n'a pas été enregistrée lors de cette exécution.

2. **Le backend répond de manière autonome.** `/` sur le backend renvoie **401** par conception — le backend
   ne possède aucune route accessible par le navigateur. Vérifiez le chemin de la sonde au niveau du pod, tel que kubelet l'appelle. Le Dockerfile `HEALTHCHECK` de l'image du backend appelle `curl`, de sorte que `curl` est présent dans le conteneur :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3010/api/health   # 200
   kubectl exec -n "$NS" "$WL" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3010/            # 401
   ```

   La vérification de santé (health check) de la Gateway utilise le même chemin et nécessite un `200` littéral. Via la Gateway,
   une fois son certificat `ACTIVE` (10 à 60 minutes), le même chemin devrait également renvoyer 200 — il s'agit
   de l'API du backend, et non de l'application ouverte par les utilisateurs :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"
   ```

3. **Vérifiez les paramètres transmis au backend** (aucune valeur de secret) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in SPARKY_FITNESS_DB_HOST SPARKY_FITNESS_DB_NAME SPARKY_FITNESS_DB_USER SPARKY_FITNESS_APP_DB_USER SPARKY_FITNESS_FRONTEND_URL SPARKY_FITNESS_DISABLE_SIGNUP SPARKY_FITNESS_LOG_LEVEL GKE_SERVICE_URL REDIS_HOST NFS_SERVER_IP; do echo "$v=$(printenv $v)"; done'
   kubectl exec -n "$NS" "$FE" -- sh -c 'echo $SPARKY_FITNESS_SERVER_HOST:$SPARKY_FITNESS_SERVER_PORT $SPARKY_FITNESS_FRONTEND_URL'
   ```

   Attendu : `SPARKY_FITNESS_DB_HOST=127.0.0.1` (le sidecar proxy) ; `SPARKY_FITNESS_DB_NAME` et
   `SPARKY_FITNESS_DB_USER` égaux au nom du service avec des tirets bas (_underscores_) à la place des tirets (**et non**
   `sparkyfitness_db`/`sparky` — voir le Lab 16) ; `SPARKY_FITNESS_APP_DB_USER` vide (le script de démarrage le renseigne) ;
   `SPARKY_FITNESS_FRONTEND_URL` = `http://<frontend-ip>` (identique à `$FRONT_URL` ; le backend
   l'utilise pour les vérifications CORS et d'origine de session) ; `GKE_SERVICE_URL` = l'adresse de la Gateway ; et
   `REDIS_HOST` égal à `NFS_SERVER_IP`. Le frontend pointe vers
   `$SERVICE.$NS.svc.cluster.local:80` — le port 80, qui est le port du Service backend, et non le port 3010
   du conteneur.

4. **Connectez-vous.** Ouvrez `$FRONT_URL` dans un navigateur et connectez-vous en tant que `admin@example.com` (ou votre
   `admin_email`) à l'aide du mot de passe généré, puis modifiez-le. Le compte dispose des privilèges d'administrateur :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~sparkyfitness.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les inscriptions sont fermées sur un nouveau site. Pour permettre à d'autres personnes de s'inscrire, configurez `registration = "open"`
   (Lab 5).

5. **Découvrez ce que la configuration de base a créé d'autre :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # …-api-encryption-key, …-better-auth-secret, …-app-db-password, plus the DB password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" --format="table(name,address,addressType)"
   ```

   **Ne modifiez jamais `SPARKY_FITNESS_API_ENCRYPTION_KEY` ou `BETTER_AUTH_SECRET` à la légère.** Le premier
   chiffre les identifiants d'API stockés par SparkyFitness ; le second signe les sessions. Remplacer le premier
   rend illisibles les identifiants stockés ; remplacer le second déconnecte tous les utilisateurs.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et recevant les notifications d'alerte de surveillance. |
| `resource_labels` | `{}` | Oui | Libellés sous forme de paires clé-valeur appliqués à toutes les ressources. |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

Attendu : les deux libellés présents sur les trois ressources ; un canal `$SERVICE-notification-0` associé à votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `SparkyFitness - GKE Dashboard (…)` (provenant de `display_name`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$FRONT_URL/api/health" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur (CPU) réagir.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de SparkyFitness, épingler la version (release) utilisée par ses deux images et identifier le champ d'identité qui ne doit jamais changer.

**Vous allez :** configurer `display_name` et `description` et les retrouver sur le tableau de bord · épingler `application_version` et observer le changement sur les deux images · comprendre pourquoi `application_name` est fixe.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du Lab 2 permet la création du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"sparkyfitness"` | **Non** | Identifiant interne de l'application. Doit être en minuscules et sans espaces (par ex., 'sparkyfitness'). |
| `display_name` | `"SparkyFitness"` | Oui | Nom explicite affiché dans l'interface utilisateur de la plateforme. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"latest"` | Oui | Version de SparkyFitness à exécuter, sous la forme d'un tag exact de son image. 'latest' correspond à la version testée 'v1.14.1', ce qui évite qu'un site ne change de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Le même tag est utilisé pour l'image du frontend et celle du backend ; les tags commencent par 'v'. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `display_name` et `description` parviennent au socle via la configuration de SparkyFitness
  et nomment le tableau de bord de surveillance. Ils ne modifient aucun nom de ressource.
- `application_version` est utilisé **deux fois** : comme argument de build `SPARKYFITNESS_SERVER_VERSION`
  du wrapper du backend (`FROM codewithcj/sparkyfitness_server:<version>`), et directement comme tag d'image
  du frontend (`codewithcj/sparkyfitness:<version>`). Maintenez les deux parties sur une même version
  en modifiant ce paramètre unique ; la valeur par défaut `latest` correspond à la version testée `v1.14.1`.
- Les éléments masqués du formulaire `application_display_name` / `application_description` (Groupe 0) ne sont
  pas transmis par ce module et ne modifient rien.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "SparkyFitness (lab)"            # shows up in the dashboard title
description         = "SparkyFitness lab deployment"   # dashboard/description only
application_version = "<a SparkyFitness release tag>"  # a tag published for BOTH images; was "latest"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Le tableau de bord est mis à jour sur place. Le changement de version exécute Cloud Build pour le backend (environ 5 minutes), puis les deux Deployments sont remplacés — le backend avec `Recreate`, ce qui entraîne une brève interruption.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "SparkyFitness (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl get "$WL" "$FE" -n "$NS" -o jsonpath='{range .items[*]}{.spec.template.spec.containers[0].image}{"\n"}{end}'
# backend: <registry>/…:<version>   frontend: codewithcj/sparkyfitness:<version>
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"                 # 200
```

#### Pour aller plus loin {#explore-further-1}

- Vos comptes et vos journaux (logs) survivent au changement de version : ils résident dans Cloud SQL, et non dans les pods. Le
  backend applique toutes les nouvelles migrations lors de son premier démarrage. Les pods du backend utilisent
  `imagePullPolicy: Always` pour l'image personnalisée, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même
  tirée (pulled).

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans
  chaque nom de ressource ; toute modification crée un nouvel espace de noms, une nouvelle base de données et de nouveaux secrets — incluant un nouveau
  `SPARKY_FITNESS_API_ENCRYPTION_KEY` — et rend les précédents orphelins.
- Un tag doit exister pour **à la fois** `codewithcj/sparkyfitness_server` et `codewithcj/sparkyfitness` ;
  l'absence d'un tag sur l'un ou l'autre entraîne l'échec du build ou laisse le frontend dans un état `ImagePullBackOff`.
- Les migrations ne s'exécutent pas en sens inverse ; effectuez une sauvegarde (Lab 17) avant de modifier la version.

#### Rétablir {#revert-1}

```hcl
display_name        = "SparkyFitness"
description         = "SparkyFitness - self-hosted family food, fitness, water, and health tracker"
application_version = "latest"     # triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définissez sur true pour déployer l'application. Lorsque cette valeur est false, seules les ressources partagées sont créées. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active la mise à l'échelle automatique verticale des pods (VPA). Lorsqu'elle est activée, le HPA basé sur le CPU/la mémoire est désactivé. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas du pod backend. Défini à 1 ou plus. |
| `max_instance_count` | `3` | Oui | Nombre maximal de réplicas du pod backend. Doit être >= min_instance_count. |
| `timeout_seconds` | `3600` | Oui | Délai d'expiration de la requête en secondes (0-3600). À augmenter pour les opérations d'exportation volumineuses. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy dans le pod GKE. |
| `enable_image_mirroring` | `true` | **Non** | Met les images de conteneurs en miroir dans Artifact Registry. Recommandé pour éviter les limites de taux de Docker Hub. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU pour le conteneur backend de SparkyFitness. (par ex., '1000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire pour le conteneur backend de SparkyFitness. (par ex., '1Gi') |
| `container_port` | `3010` | Oui | Port TCP sur lequel le backend SparkyFitness (codewithcj/sparkyfitness_server) écoute à l'intérieur du conteneur. Par défaut à 3010. |
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget pour garantir une disponibilité minimale des pods pendant la maintenance. |
| `pdb_min_available` | `1` | Oui | Pods minimaux disponibles en cas de perturbation. Utilisé uniquement lorsque enable_pod_disruption_budget est défini sur true. |
| `container_image_source` | `"custom"` | Oui | `custom` effectue les builds avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue si la valeur est vide). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide de la manière dont l'image est créée. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"   # the backend pods are replaced with this size (see Verify)
memory_limit       = "4Gi"
enable_pod_disruption_budget = true
pdb_min_available            = 1
```

**Notes spécifiques au module.** `cpu_limit` et `memory_limit` dimensionnent le conteneur **backend** ; ils atteignent le pod via la configuration de SparkyFitness, et le paramètre `container_resources` du socle (ici une variable cachée du Groupe 0) est ignoré. Le frontend est fixé à 500m / 512 Mio par le module. `container_port` doit rester `3010`, là où le backend écoute ; le Service expose toujours le port 80. `min_instance_count`/`max_instance_count` pilotent **les deux** HPA (backend et frontend). `timeout_seconds` correspond au délai d'expiration du **Gateway** du backend (`GCPBackendPolicy`), il ne s'applique donc pas au trafic du navigateur, qui atteint le L4 LoadBalancer du frontend. `enable_pod_disruption_budget`/`pdb_min_available` créent un PodDisruptionBudget pour le backend.

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Les HPA sont mis à jour sur place et mettent à l'échelle le backend et le frontend à 2 pods en une minute ou deux ; un PodDisruptionBudget est créé. Le backend est remplacé par la nouvelle taille : ses anciens pods s'arrêtent avant que les nouveaux ne démarrent, prévoyez donc une courte interruption. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # backend and frontend pods
kubectl get hpa -n "$NS"                                               # one HPA per Deployment
kubectl get pdb -n "$NS"                                               # MIN AVAILABLE 1

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources du backend affichent les tailles que vous avez définies (CPU `3` / `4Gi` ; Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *À lire à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 3600
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_pod_disruption_budget = false
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Les HPA reviennent à un seul pod chacun et le PodDisruptionBudget est supprimé.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Configurer SparkyFitness lui-même via ses propres paramètres, et transmettre en toute sécurité des configurations et des secrets supplémentaires au backend — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence de clés d'accès automatiquement retirées de la spécification du pod.

**Vous allez :** choisir l'administrateur et les personnes autorisées à s'inscrire · augmenter le niveau de journalisation · créer un secret Secret Manager et l'injecter en tant que variable d'environnement · observer une valeur nommée comme un jeton (token) devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 25 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** le compte que vous avez créé à la Tâche 2 ; SMTP nécessite un compte SMTP (facultatif).

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `public_uri` | `""` | Oui | URL publique accessible par le navigateur du frontend SparkyFitness (par ex., 'http://&lt;frontend-lb-ip>'), utilisée comme SPARKY_FITNESS_FRONTEND_URL pour les vérifications CORS/origine de session. Ce module réserve une IP externe statique pour le LoadBalancer du frontend (google_compute_address.frontend), elle est donc connue au moment du PLAN — laissez vide pour utiliser automatiquement cette IP réservée, ou définissez-la pour la remplacer par un domaine personnalisé. |
| `app_db_user` | `""` | Oui | Nom du rôle de base de données restreint avec lequel le site fonctionne. Laisser vide : chaque site obtient son propre rôle, nommé d'après son utilisateur de base de données. Un site qui utilise déjà sparky_app le conserve. Le backend crée le rôle au démarrage ; son mot de passe est généré. |
| `registration` | `"auto"` | Oui | Qui peut créer un compte. 'auto' : fermé sur un nouveau site ; un site existant conserve son paramètre. 'closed' : personne ne s'inscrit. 'open' : toute personne connaissant l'adresse peut s'inscrire. |
| `disable_signup` | `false` | Oui | Lorsque défini sur true, personne ne peut s'inscrire, quel que soit le paramètre 'registration'. |
| `admin_email` | `""` | Oui | Premier administrateur d'un nouveau site (admin@example.com si vide). Sur un site existant, le compte possédant cette adresse devient administrateur à chaque démarrage ; ne le définissez qu'après la création de ce compte. |
| `public_api_docs` | `false` | Oui | Lorsque défini sur true, rend la documentation de l'API Swagger (/api/api-docs) accessible publiquement sans connexion (SPARKY_FITNESS_PUBLIC_API_DOCS). |
| `allow_private_network_cors` | `false` | Oui | Autoriser les requêtes CORS provenant de plages d'adresses de réseau privé (ALLOW_PRIVATE_NETWORK_CORS). À activer uniquement sur un réseau privé / auto-hébergé — jamais sur un hébergement partagé / public. |
| `log_level` | `"ERROR"` | Oui | Niveau de journalisation du backend (SPARKY_FITNESS_LOG_LEVEL). L'une des valeurs DEBUG, INFO, WARN, ERROR. |
| `timezone` | `"Etc/UTC"` | Oui | Fuseau horaire du backend (TZ), nom de la base de données TZ. (par ex., 'America/New_York', 'Etc/UTC') |
| `smtp_enabled` | `false` | Oui | Activer l'envoi d'e-mails SMTP pour la réinitialisation des mots de passe et les notifications. Lorsque défini sur true, configurez smtp_host/port/user/from et fournissez SPARKY_FITNESS_EMAIL_PASS via secret_environment_variables. |
| `smtp_host` | `""` | Oui | Nom d'hôte du serveur SMTP (SPARKY_FITNESS_EMAIL_HOST). (par ex., 'smtp.sendgrid.net') |
| `smtp_port` | `587` | Yes | Port du serveur SMTP (SPARKY_FITNESS_EMAIL_PORT). (par ex. 587 pour STARTTLS, 465 pour TLS implicite) |
| `smtp_secure` | `true` | Yes | Utiliser TLS implicite pour la connexion SMTP (SPARKY_FITNESS_EMAIL_SECURE). |
| `smtp_user` | `""` | Yes | Nom d'utilisateur pour l'authentification SMTP (SPARKY_FITNESS_EMAIL_USER). |
| `smtp_from` | `""` | Yes | Adresse e-mail de l'expéditeur par défaut (SPARKY_FITNESS_EMAIL_FROM). (par ex. 'noreply@example.com') |
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques pour le backend SparkyFitness. |
| `secret_environment_variables` | `{}` | Yes | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets Secret Manager. (par ex. '2592000s') |

**Rôle des paramètres SparkyFitness.** Chacun d'eux devient une variable d'environnement du backend via
la configuration SparkyFitness (vous pouvez les relire avec `printenv` à l'étape 3) :

| Paramètre | Variable backend | Notes |
|---|---|---|
| `public_uri` | `SPARKY_FITNESS_FRONTEND_URL` (backend **et** frontend) | Vide = l'adresse HTTPS de la Gateway dès qu'elle répond, et `http://<frontend-ip>` (lab 19) jusque-là. Ne la définissez que sur une adresse qui joint réellement le frontend. |
| `app_db_user` | `SPARKY_FITNESS_APP_DB_USER` | Le rôle d'exécution que le backend crée pour lui-même au démarrage ; son mot de passe est le secret `SPARKY_FITNESS_APP_DB_PASSWORD` généré. À configurer une seule fois. |
| `disable_signup` | `SPARKY_FITNESS_DISABLE_SIGNUP` | `true` désactive l'auto-inscription. |
| `admin_email` | `SPARKY_FITNESS_ADMIN_EMAIL` | Sur un nouveau site, le script de démarrage crée ce compte (`admin@example.com` s'il est vide). Sur un site qui possède déjà des comptes, le backend accorde les droits d'administrateur à ce compte **existant** au démarrage. Émis même lorsqu'il est vide. |
| `public_api_docs` | `SPARKY_FITNESS_PUBLIC_API_DOCS` | Rend la documentation Swagger publique sur `/api/api-docs`. |
| `allow_private_network_cors` | `ALLOW_PRIVATE_NETWORK_CORS` | Laissez `false` sur tout ce qui est accessible depuis Internet. |
| `log_level` | `SPARKY_FITNESS_LOG_LEVEL` | `DEBUG`, `INFO`, `WARN` ou `ERROR`. |
| `timezone` | `TZ` | Un nom de base de données de fuseau horaire (TZ). |
| `smtp_enabled` + `smtp_host`, `smtp_port`, `smtp_secure`, `smtp_user`, `smtp_from` | `SPARKY_FITNESS_EMAIL_HOST`, `_PORT`, `_SECURE`, `_USER`, `_FROM` | Émis uniquement lorsque `smtp_enabled = true`. Le mot de passe n'est **pas** un paramètre : fournissez `SPARKY_FITNESS_EMAIL_PASS` via `secret_environment_variables`. |

Le backend reçoit également toujours `NODE_ENV=production` et un
`SPARKY_FITNESS_EXTRA_TRUSTED_ORIGINS` vide ; vos `environment_variables` sont fusionnées en dernier, elles ont donc la priorité.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
admin_email    = "<the-address-of-your-account>"     # administrator at each start
registration   = "closed"                            # "open" lets everybody register
log_level      = "INFO"
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api"  # sentinel replaced with the Gateway URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les secrets Kubernetes sont mis à jour et le pod du backend est remplacé (`Recreate`), ce qui applique également `admin_email`. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api / lab-secret-value / not-really-secret
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv SPARKY_FITNESS_ADMIN_EMAIL SPARKY_FITNESS_DISABLE_SIGNUP SPARKY_FITNESS_LOG_LEVEL'
# -> <your email> / true / INFO

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi un indice ici : un `secretKeyRef` irrésolvable empêche un pod de démarrer. SparkyFitness ignore les variables `LAB_*` ; elles servent uniquement à démontrer la distribution. Déconnectez-vous puis reconnectez-vous : votre compte dispose désormais des pages d'administration et le formulaire d'inscription refuse les nouveaux comptes. Ce comportement côté application n'a pas été testé dans l'enregistrement réutilisé.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
log_level                    = "ERROR"
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
# keep registration = "closed" unless you want everybody to be able to register
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** modifier l'affinité de session · définir le délai de grâce et le délai d'expiration du déploiement · activer la segmentation réseau et prouver que le frontend atteint toujours le backend et que le backend atteint toujours sa base de données.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDRs `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes : 'ClusterIP', 'LoadBalancer' ou 'NodePort'. |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes : 'Deployment' ou 'StatefulSet'. |
| `termination_grace_period_seconds` | `60` | Yes | Secondes pendant lesquelles Kubernetes attend après un signal SIGTERM avant de terminer de force le conteneur. Plage valide : 0 à 3 600. |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de déploiement. Laissez vide pour un générer un automatiquement. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session : 'ClientIP' ou 'None'. 'None' convient pour SparkyFitness (pas de besoin de WebSocket ni d'affinité de session). |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

`extra_service_ports` (ici une variable cachée du Groupe 0) est déclarée mais n'est pas transmise par ce module, de sorte que
le Service du backend conserve son port unique ; elle est omise.

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service du backend est mis à jour en place, une NetworkPolicy est créée et la modification du modèle de pod déclenche un déploiement du backend. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->3010/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"             # 200: the frontend still serves
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"   # 200: frontend -> backend still works
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=20                     # no database connection errors
```

La NetworkPolicy autorise explicitement l'équilibreur de charge et les plages de sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, le HTTPS vers les API Google, le trafic sortant vers l'adresse IP privée réelle de Cloud SQL et vers l'hôte Redis. La requête du frontend vers le backend dans le deuxième `curl` est le trafic spécifique à ce module ; la politique n'a pas été testée avec cette configuration à deux Deployment — si cette requête échoue alors que `/` répond toujours, la politique bloque le chemin au sein de l'espace de noms.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une montée de version : deux pods du backend se chevauchent brièvement. SparkyFitness conserve son état dans PostgreSQL et n'écrit pas sur le partage NFS, le chevauchement est donc sans conséquence ici ; l'élément `Recreate` déduit provient uniquement du montage du partage. (La description de la variable indique qu'elle n'est "pas référencée" ; ce module la transmet toutefois au socle.)
- `service_type` s'applique au Service du **backend**, qui est déjà `ClusterIP` pendant que la Gateway est active (lab 19). Le type `LoadBalancer` du frontend est figé par le module.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `extra_service_ports` doit rester en TCP uniquement sur un Service LoadBalancer — mélanger l'UDP bloque définitivement le Service.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment du backend en StatefulSet doté d'un PVC de type HDD de 10 GiB · ajouter un Service headless · écrire un fichier marqueur, supprimer le pod, puis relire le marqueur depuis le pod de remplacement. SparkyFitness conservant ses données dans PostgreSQL, ce lab démontre le mécanisme plutôt qu'il ne répond à un besoin de stockage — le test du groupe GKE de septembre 2026 avait laissé le PVC de côté pour cette raison.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Activer le Persistent Volume Claim pour le StatefulSet. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC. (ex. : '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du conteneur où le PVC propre à chaque pod est monté. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC. (ex. : 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Créer un service sans tête (headless service) pour le StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Politique de gestion des pods pour le StatefulSet : 'OrderedReady' ou 'Parallel'. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet : 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `null` | Oui | fsGroup pour le contexte de sécurité du pod du StatefulSet. |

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable for a non-root app
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *« Un conteneur ne peut pas monter deux volumes sur le même chemin. »*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = null
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** découvrir quels paramètres pilotent réellement les sondes du backend · définir les minutages des sondes et les observer sur le pod en cours d'exécution ainsi que sur la vérification de santé de la Gateway · créer un test de disponibilité (uptime check) · ajouter une politique d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs sur ce module.** Les deux variables de sonde de ce groupe,
`health_check_config` et `startup_probe_config`, sont transmises au socle mais **ne sont pas utilisées** :
le socle récupère les sondes à partir de la configuration de SparkyFitness, alimentée par
`liveness_probe` et `startup_probe` — deux variables affichées dans le formulaire du **Groupe 14**. Modifiez
celles-ci. `liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness) du kubelet et, via le
`HealthCheckPolicy`, la vérification de santé de la Gateway. Leurs valeurs par défaut :

| Paramètre | Chemin | Délai | Timeout | Période | Échecs |
|---|---|---|---|---|---|
| `startup_probe` | `/api/health` | 20 s | 5 s | 10 s | 12 |
| `liveness_probe` | `/api/health` | 30 s | 5 s | 30 s | 3 |

`/api/health` est le point de terminaison de santé non authentifié du backend (l'image amont l'utilise dans son 
`HEALTHCHECK` Docker). Chaque requête utilisateur atteint ce même processus backend à travers le
nginx du frontend, de sorte qu'un code 200 à cet endroit provient de l'amont qui sert le trafic réel. Le frontend possède
sa propre sonde de démarrage fixe (`GET /` sur le port 80) et aucune sonde de vivacité.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
startup_probe = {                 # Group 14
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 10
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 15      # up to ~130 s for a slow start (first-boot migrations)
}
liveness_probe = {                # Group 14 — also the Gateway health check
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/health"  # answered by the backend, through the frontend
  check_interval = "60s"          # note the field name: check_interval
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

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/health   60s
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'   # requestPath /api/health, checkIntervalSec 20
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions. Le test passe par la Gateway et le frontend pour atteindre le backend, de sorte qu'une panne de l'un ou l'autre l'interrompt. Le socle détermine l'hôte, et l'adresse L4 du frontend n'est pas une adresse qu'il connaît.

#### Pour aller plus loin {#explore-further-6}

- Modifiez `health_check_config.path` par `/nope` et appliquez : rien ne change sur le pod ni sur le `HealthCheckPolicy` — c'est la preuve de son inactivité ici. Rétablissez la valeur d'origine.
- Définissez `uptime_check_config.path = "/"` et observez l'échec du test : par conception, le backend répond 401 sur `/`.
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-6}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx, 204 ou 401 satisfait le kubelet pour les redirections uniquement, et fait toujours échouer la vérification de santé de la Gateway (qui exige un 200 littéral) — `/` sur le backend renvoie un 401.

#### Rétablir {#revert-6}

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 20, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (avec un remplacement à l'identique du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un composant `nginx` frère à côté du propre frontend du module et l'appeler depuis le backend.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation. Par défaut, un unique job db-init — le backend de SparkyFitness exécute ses propres migrations (et répare de lui-même le rôle app_db_user) à chaque démarrage, aucun job de migration distinct n'est donc nécessaire. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette valeur est ici définie par défaut à false. Par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, et non après que ce job a réussi — les deux pods s'exécutent alors en même temps. Mesure constatée : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | CronJobs à déployer en même temps que SparkyFitness. |
| `additional_services` | `[]` | **Non** | Services Kubernetes supplémentaires à déployer en même temps que SparkyFitness. Le frontend est déjà inclus ; utilisez cette option pour tout service supplémentaire. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../SparkyFitness_Common/scripts/db-init.sh"   # relative to the foundation
    secret_env_vars  = { ROOT_PASSWORD = "ROOT_PASSWORD" }
    max_retries      = 3
    timeout_seconds  = 600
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, ainsi qu'un déploiement progressif du backend (qui se voit adjoindre `NGINX_URL`). Vos `additional_services` sont **ajoutés après** le propre frontend du module, qui est conservé. L'apply patiente environ 45 s pour `lab-base`. Environ 8 minutes.

Un paramètre `script_path` relatif est résolu par rapport au répertoire du **socle**, ce qui explique pourquoi
l'exemple `db-init` pointe vers `../SparkyFitness_Common/scripts/db-init.sh`. Écrire
`scripts/db-init.sh`, comme le fait l'exemple propre du socle, exécuterait silencieusement le script générique
du socle au lieu de celui de SparkyFitness, ce qui octroie le `CREATEROLE` requis par le backend.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'   # 200
kubectl get deploy -n "$NS"                                              # $SERVICE, $SERVICE-frontend, $SERVICE-nginx
```

#### Pour aller plus loin {#explore-further-7}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-7}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Le frontend fourni par le module n'est pas dans `additional_services` sur le formulaire (il indique `[]`) ; il est ajouté par le module. *Les services frères fournis par le module sont vérifiés sur N8N_AI (exécution représentative du 2026-11-18) ; non réexécuté sur SparkyFitness.*
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-7}

```hcl
initialization_jobs = []      # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur Cloud Build automatisé pour la CI/CD. |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (Personal Access Token). Requis lorsque enable_cicd_trigger est défini à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration du déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Active Google Cloud Deploy pour le pipeline géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-8}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-8}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-8}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Comprendre pourquoi SparkyFitness monte un partage NFS auquel il n'écrit pas, déplacer le point de montage, prouver que les fichiers qui s'y trouvent surviennent au remplacement d'un réplica (pod), et constater que la VM NFS est également l'hôte Redis par défaut.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisionne un dossier réseau partagé (NFS). Requis lorsqu'aucun redis_host externe n'est fourni. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du conteneur pour le montage NFS. (par ex. '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **No** | Nom de la VM GCE NFS existante. Laissez vide pour la découvrir automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base de la VM GCE NFS lors de la création automatique. N'apparaît pas sur le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Le modèle de pod du backend change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

**À quoi sert le partage.** SparkyFitness conserve ses entrées dans PostgreSQL, mais les photos sont des fichiers. Elles se trouvent sur le partage dans `uploads`, et les sauvegardes effectuées au sein de l'application dans `app-backups`. Le partage est également l'hôte Redis par défaut : une vérification au moment du plan refuse `enable_redis = true` sans `redis_host` ni `enable_nfs`. Un partage monté implique la stratégie `Recreate`.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

#### Pour aller plus loin {#explore-further-9}

- Définissez `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Définissez ensuite **à la fois** `enable_redis = false` et `enable_nfs = false` : le plan réussit, les variables `REDIS_*` et `NFS_SERVER_IP` disparaissent, et la stratégie devient `RollingUpdate`. Le plan avertit également que les photos sont alors perdues à chaque redémarrage, ne tentez donc pas cela sur un site en cours d'utilisation.
- Avec `enable_nfs = false` (et Redis désactivé ou pointé ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-9}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-9}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versioning · le monter dans le backend sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets · lire les paramètres de sonde du backend qui se trouvent dans ce groupe.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **No** | Buckets Cloud Storage à créer. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE via le pilote CSI. |
| `manage_storage_kms_iam` | `false` | **No** | Crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **No** | Active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneurs à conserver dans Artifact Registry. 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |
| `startup_probe` | see `variables.tf` | Yes | Configuration de la sonde de démarrage (startup probe) pour le backend SparkyFitness (port 3010, /api/health). |
| `liveness_probe` | see `variables.tf` | Yes | Configuration de la sonde de vivacité pour le backend SparkyFitness (port 3010, /api/health). |

#### Étape 1 — Configurer {#step-1--configure-10}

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
  # mount_options REPLACES the defaults, so restate them; set uid/gid to the user the
  # backend runs as — read it first with: kubectl exec -n "$NS" "$WL" -c "$APP" -- id
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod du backend est recréé avec le sidecar Fuse. Environ 8 minutes. SparkyFitness ne lit pas ce bucket ; cela démontre le mécanisme (le module lui-même ne déclare aucun bucket propre).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-10}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un Deployment, le montage appartient alors à root, et un processus non-root obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root. L'UID sous lequel s'exécute le backend SparkyFitness n'a pas été enregistré. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-10}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-10}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

#### Les paramètres de sonde du backend dans ce groupe {#the-backend-probe-settings-in-this-group}

`startup_probe` et `liveness_probe` apparaissent dans ce groupe sur le formulaire, mais ce sont les paramètres de sonde **en direct** du backend — ceux que le Lab 10 modifie (et `liveness_probe` est également la vérification de santé de la Gateway). Ajustez-les là-bas ; `health_check_config`/`startup_probe_config` dans le Groupe 10 ne modifient rien sur ce module.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** voir quels noms de base de données et quels utilisateurs utilisent réellement SparkyFitness, lire les variables de connexion `SPARKY_FITNESS_DB_*` qui lui sont fournies, et faire pivoter le mot de passe de la base de données sans perturber l'application.

**Vous allez :** lire la vraie base de données, l'utilisateur de migration et l'utilisateur d'exécution · comprendre pourquoi `db_name`/`db_user` ne changent rien · activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré. Plage valide : 16 à 64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `db_name` | `"sparkyfitness_db"` | Oui | Nom de la base de données PostgreSQL à créer. Associé à SPARKY_FITNESS_DB_NAME. (par ex., 'sparkyfitness_db') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"sparky"` | Oui | Utilisateur admin/migration PostgreSQL. La documentation amont décrit ce rôle comme le 'superutilisateur pour l'initialisation de la base de données et les migrations' — le backend s'y connecte à chaque démarrage pour exécuter ses propres migrations. Associé à SPARKY_FITNESS_DB_USER. (par ex., 'sparky') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer l'installation automatique des plugins MySQL. Non applicable pour SparkyFitness (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable pour SparkyFitness (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer les pods. |

**Ce que ce module corrige pour vous.** Trois paramètres de base de données exposés par d'autres modules sont figés ici :

- Le moteur est PostgreSQL 15 (selon la configuration de SparkyFitness) ; le champ `database_type`
  du formulaire (Groupe 0) n'est pas transmis.
- La connexion est fournie sous les noms propres de SparkyFitness : le module intègre en dur
  `SPARKY_FITNESS_DB_HOST`, `_PORT`, `_NAME`, `_USER` et `_PASSWORD` comme variables d'alias
  du socle. Les champs `db_*_env_var_name` du Groupe 0 ne sont pas transmis.
- Aucune extension n'est installée — SparkyFitness n'en a pas besoin, et `enable_postgres_extensions` /
  `postgres_extensions` (Groupe 0) ne sont pas transmis.

**Quels sont les vrais noms.** `db_name` (`sparkyfitness_db`) et `db_user` (`sparky`) sont transmis à la
configuration de SparkyFitness, mais le socle nomme la base de données et l'utilisateur de migration d'après le
service (`$SERVICE` avec des traits d'union remplacés par des underscores) et les y injecte. Modifier `db_name` ou `db_user`
ne change donc rien. `app_db_user` (Lab 5) **est** réel : le backend crée lui-même ce rôle d'exécution
au démarrage, en utilisant l'utilisateur de migration, ce qui explique que `db-init` de SparkyFitness lui accorde
`CREATEROLE`.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée le job de rotation `<service>-pw-rotator` et le déclencheur Eventarc
`<service>-pw-rot-trigger`. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The real names, and the SparkyFitness aliases equal to the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
  'echo "$DB_HOST=$SPARKY_FITNESS_DB_HOST $DB_NAME=$SPARKY_FITNESS_DB_NAME $DB_USER=$SPARKY_FITNESS_DB_USER app=$SPARKY_FITNESS_APP_DB_USER"'
# 127.0.0.1=127.0.0.1 <service_underscored>=<service_underscored> <same>=<same> app=
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation complète :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart the backend so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"                     # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=30 | grep -i -E "password|authentication" || echo "no auth errors"
```

Le backend lit `SPARKY_FITNESS_DB_PASSWORD` dans l'environnement au démarrage, de sorte qu'après le redémarrage, il
se connecte avec le mot de passe mis en rotation. La rotation modifie uniquement le mot de passe de l'utilisateur de **migration** ; le mot de passe de l'utilisateur d'exécution
est le secret distinct `SPARKY_FITNESS_APP_DB_PASSWORD`, que la rotation ne
touche pas.

#### Pour aller plus loin {#explore-further-11}

- Visualisez les deux rôles côte à côte : `gcloud sql users list --instance="$INSTANCE" --project="$PROJECT"`
  liste l'utilisateur de migration nommé d'après le service et `<database user>_app` (créé par le backend, et non par Terraform).
- Modifiez `db_name` en `lab_db` et faites un apply : `printenv SPARKY_FITNESS_DB_NAME` dans le backend affiche toujours
  la base de données nommée d'après le service — la preuve que le champ est inerte. Rétablissez-le.

#### Points de vigilance {#watch-out-for-11}

- **Redémarrer après une rotation.** Le pod en cours conserve le mot de passe avec lequel il a démarré ; dès que l'ancien
  mot de passe est désactivé, les nouvelles connexions à la base de données issues de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base échouent jusqu'à la réexécution du job de configuration de la base. La rotation (ci-dessus) constitue la
  méthode officielle pour renouveler le mot de passe.
- `db_name`, `db_user` et le champ masqué `application_database_name` / `application_database_user`
  ne changent rien ; la base de données et l'utilisateur de migration portent toujours le nom du service.
- Ne modifiez jamais `app_db_user` après le premier déploiement : le backend créerait un second rôle d'exécution
  et le premier serait abandonné.

#### Rétablir {#revert-11}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste
valide), `rotation_propagation_delay_sec = 90`, et `db_name`/`db_user` réinitialisés à leurs valeurs par défaut si vous
les avez modifiés.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données SparkyFitness, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Vous allez :** modifier la planification et la rétention du CronJob de sauvegarde · exécuter une exportation immédiate et trouver le fichier dans le bucket de sauvegarde · comprendre ce qu'une restauration nécessite et quelle clé est requise.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (Étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées de la base de données. (par ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. |
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment de la planification). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Planification, rétention et exportation vérifiées sur `App_GKE`, Groupe 17 ; non réexécutées sur SparkyFitness.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données **ainsi que** le disque partagé contenant les photos importées. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

**La clé ne se trouve pas dans la sauvegarde.** SparkyFitness stocke les identifiants des services connectés (fournisseurs de données alimentaires et d'IA, comptes d'appareils) sous la clé `SPARKY_FITNESS_API_ENCRYPTION_KEY`. Le nouveau site doit l'obtenir lors de son **premier** déploiement ; sur un site existant, le paramètre ne change rien. Avec une autre clé, l'importation s'arrête avant de modifier quoi que ce soit. La sortie `data_key_secrets` de l'ancien déploiement nomme le secret ; lisez la valeur avec `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   lance pas SparkyFitness.
   Fournissez-lui l'ancienne clé dès à présent :

   ```hcl
   restore_data_keys = { SPARKY_FITNESS_API_ENCRYPTION_KEY = "<the old key>" }
   ```

3. Copiez le fichier d'un bucket à l'autre (conservant ainsi sa note relative à la clé). `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de SparkyFitness :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site, et vérifiez vos saisies ainsi qu'une photo. Les mots de passe de l'ancien site s'appliquent, tout comme celui de l'administrateur ; le mot de passe contenu dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur SparkyFitness.*

#### Pour aller plus loin {#explore-further-12}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que les photos sous `nfs_files/uploads/`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-12}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-12}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe du chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-13}

Préparez deux scripts où `02` échoue s'il s'exécute avant `01` :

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

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-13}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-13}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-13}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre les deux adresses publiques créées par ce module (l'adresse HTTPS de la Gateway et l'ancienne adresse HTTP du frontend) et maîtriser leurs adresses IP statiques et leurs domaines.

**Vous allez :** inspecter la Gateway déjà créée par le socle · observer son certificat devenir ACTIVE · voir sa sonde de santé refléter `liveness_probe` · voir le site basculer en HTTPS · apprendre l'effet de la désactivation de la Gateway et du renommage de l'adresse IP statique.
**Temps :** 30 min · **Coût :** un équilibreur de charge applicatif externe global (global external Application Load Balancer) et une adresse IP statique globale (déjà présents dans le socle), ainsi que l'IP régionale du frontend · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer des enregistrements DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds GKE. La balise 'nfsserver' est requise pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer un domaine personnalisé via Kubernetes Gateway API avec des certificats SSL. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'application. (par ex., ['sparkyfitness.example.com']) |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour une configuration de point de terminaison prévisible. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-14}

Le socle dispose déjà de ces valeurs, il n'y a donc rien à modifier pour la Gateway elle-même :

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce que couvre la Gateway.** Elle mène au frontend, dont le proxy nginx transmet `/api`, `/uploads`, `/mcp` et
`/health-data` au backend à l'intérieur du cluster. `application_domains`, le certificat, l'IAP
(Lab 20) et Cloud Armor (Lab 21) s'appliquent par conséquent à l'ensemble de l'application.

**Quand le passage au HTTPS se produit.** Le certificat n'est émis qu'après le premier déploiement, de sorte qu'un nouveau
site démarre sur son adresse HTTP simple. La première mise à jour (**Update**) après que le certificat est devenu ACTIVE déplace le
site : son adresse publique devient `https://$HOST`, et l'ancienne adresse répond à chaque requête par une
redirection 308 vers celle-ci. Un site installé avant cette fonctionnalité nécessite deux mises à jour, espacées d'une
dizaine de minutes : la première dirige le HTTPS vers les pages, la seconde déplace le site. Si une mise à jour s'arrête avec une
erreur pendant le déplacement, relancez-la ; l'ancienne adresse continue de fonctionner d'ici là. La sortie `https_status` indique si un site est, ou n'est pas encore, en HTTPS. Avec votre
propre domaine, le basculement attend que le domaine pointe vers la Gateway. Avec `enable_cloud_deploy = true`,
les pages restent sur l'adresse simple, car la Gateway mène alors à une étape du backend.

**Ne vous connectez pas tant que le site est en HTTP :** le mot de passe circule en clair. Attendez que `https_status` indique
`https answers`.

**Modifier le domaine d'un site déjà en HTTPS** l'interrompt le temps de la mise à jour : l'ancien nom
cesse de fonctionner immédiatement. Si cette mise à jour échoue, relancez-la ; le site reste inaccessible d'ici là. Ensuite, le site est en HTTP
jusqu'à ce que le nouveau certificat soit prêt, et la mise à jour suivante le fait passer en HTTPS.

#### Étape 2 — Appliquer {#step-2--apply-14}

Rien à appliquer. Le socle a créé une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, une ressource HTTPRoute `$PREFIX-route`, un objet `HealthCheckPolicy`, un objet `GCPBackendPolicy`, des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map` et — séparément — l'adresse IP régionale `$SERVICE-frontend-ip` du frontend.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (not health_check_config)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'      # 3600 (timeout_seconds)

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"   # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"             # 200: the app
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'  # https://<a-b-c-d>.nip.io

OLD="http://$(kubectl get svc "$SERVICE-frontend" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')"
# The pages have their own Service behind the Gateway
kubectl get httproute -n "$NS" -o jsonpath='{range .items[0].spec.rules[*]}{.backendRefs[0].name}{"\n"}{end}'   # the last one: $SERVICE-frontend-pages

# After the certificate is ACTIVE and one more Update:
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$OLD/"      # 308 https://<a-b-c-d>.nip.io/
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" --format="table(name,address,addressType)"

```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'obtention du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module durant cette période. Le chemin de la Gateway sur ce module n'a pas été mesuré dans l'enregistrement réutilisé, qui a fonctionné avec `enable_custom_domain = false`.

#### Pour aller plus loin {#explore-further-14}

- **Il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`, et le LoadBalancer propre au frontend ne redirige qu'une fois le HTTPS actif, et dès le début si l'IAP ou Cloud Armor sont activés.
- **Désactivez la Gateway** avec `enable_custom_domain = false` (non sécurisé pour une mise à jour directe) : la Gateway, son certificat et son IP globale sont supprimés et le Service du backend devient un objet `LoadBalancer` sur une IP régionale `$SERVICE-lb-ip` — soit la configuration utilisée par l'enregistrement du 2026-09-08. Le site revient à son adresse HTTP simple.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-14}

- Activer ou désactiver la Gateway modifie uniquement l'adresse publique **du backend** ; l'adresse IP `$SERVICE-frontend-ip` du frontend est réservée par le module lui-même et ne change pas.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-14}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez désactivé la Gateway, redéfinir la valeur `enable_custom_domain = true` crée une nouvelle Gateway, une nouvelle IP et un nouveau certificat — relisez `HOST` et `URL` (Tâche 1, étape 3). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy pour l'authentification via Kubernetes Gateway. |
| `iap_authorized_users` | `[]` | Oui | Adresses e-mail d'utilisateurs autorisées à accéder via l'IAP. |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via l'IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est à true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous arrivez sur SparkyFitness. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. L'ancienne adresse ne redirige que tant qu'IAP est activé : `curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"` renvoie **308**. La connexion Google elle-même n'a pas été testée sur ce module.

#### Pour aller plus loin {#explore-further-15}

- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-15}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-15}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` à `https://$HOST/api/health` renvoie à nouveau 200 sans connexion. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** Attacher un WAF Cloud Armor à la Gateway et comprendre les variables Redis que les valeurs par défaut injectent dans un backend SparkyFitness qui ne les utilise pas.

**Vous allez :** activer Cloud Armor et voir une sonde d'injection SQL bloquée au niveau de la Gateway · modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 30 min · **Coût :** une politique Cloud Armor · **Prérequis / configuration externe :** aucun. SparkyFitness n'utilise pas Redis (la description du module le précise), la partie Redis inspecte donc uniquement la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge. |
| `enable_redis` | `true` | Yes | Active le câblage Redis générique du socle (variables d'environnement REDIS_HOST/PORT/URL). SparkyFitness n'utilise pas nativement Redis — laissé disponible en tant que capacité générique du socle pour les futures versions du backend. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laissez vide pour les instances non authentifiées. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-15}

**Cloud Armor et CDN dans ce groupe.** `enable_cloud_armor = true` crée un `<SERVICE>-waf-policy`
(règles OWASP plus limitation du taux de requêtes) et l'attache à la **Gateway**, en amont des pages et de l'API ; `admin_ip_ranges` ajoute une
règle de liste autorisée ; `cloud_armor_policy_name` n'est pas appliqué — le module utilise toujours sa propre politique.
`enable_cdn` force uniquement le chemin de la Gateway ; la mise en cache n'est pas configurée. Pendant que Cloud
Armor est actif, l'ancienne adresse http ne fait que rediriger.

```hcl
enable_cloud_armor = true
redis_port         = "6380"                      # visible change in the pod env
redis_auth         = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Une politique Cloud Armor est créée et attachée via le `GCPBackendPolicy`, le Secret des secrets explicites est mis à jour et le pod du backend est remplacé. ~5 minutes ; le WAF met plusieurs minutes supplémentaires à prendre effet à la périphérie.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la ligne de base, où `REDIS_URL=redis://<nfs-ip>:6379` était présent et `REDIS_AUTH` absent.

Cloud Armor, après quelques minutes :

```bash
gcloud compute security-policies list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.securityPolicy}{"\n"}'
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health?id=1%27%20OR%20%271%27=%271"     # 403 at the Gateway
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"       # 308: the old address only redirects
```

*Cloud Armor vérifié sur `Odoo_GKE`, Groupe 21 — XSS/SQLi 403 après environ 7 minutes ; non re-exécuté sur SparkyFitness.*

#### Pour aller plus loin {#explore-further-16}

- Définir `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. Cela correspond aux besoins réels de SparkyFitness et c'est ce qui vous permet de désactiver également `enable_nfs` (Lab 13). Non mesuré sur ce module.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-16}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
redis_port         = "6379"
redis_auth         = ""
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **No** | Active les Cloud Audit Logs détaillés pour tous les services GCP du projet. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$FRONT_URL/api/health" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-17}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-17}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image de backend est compilée, le frontend passe au même tag, et les pods sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une courte interruption du backend). Le backend applique de nouvelles migrations lors de son premier démarrage.

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancez un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspectez la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"     # 200 = backend up and reachable
   gcloud sql users list --instance="$INSTANCE" --project="$PROJECT"   # service-named migration user + <database user>_app
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # SparkyFitness backend (Node.js)
   kubectl logs -n "$NS" "$FE" --tail=50                      # frontend nginx access/error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="sparkyfitness"` pour le backend uniquement, ou `severity>=ERROR` pour les échecs. Les logs du backend sont au niveau `ERROR` par défaut ; augmentez `log_level` (Lab 5) lors d'un diagnostic.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → SparkyFitness - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) ainsi que **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet réel.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **Le frontend se charge mais la connexion ou chaque appel API échoue :** vérifiez `$FRONT_URL/api/health`. Une erreur 502/504 indique que le nginx du frontend ne peut pas joindre le backend — vérifiez que le pod du backend est Ready et que le `SPARKY_FITNESS_SERVER_PORT` du frontend est `80` (le port du Service, et non 3010). Une erreur CORS ou d'origine dans le navigateur signifie que `SPARKY_FITNESS_FRONTEND_URL` ne correspond pas à l'adresse dans la barre du navigateur — définissez `public_uri` sur l'adresse que vous utilisez réellement (Lab 5).
- **Le `/` du backend renvoie 401 :** attendu — le backend n'a pas de routes de navigateur. Utilisez le frontend (`service_url`).
- **Le backend boucle sur les crashs avec `permission denied to create role` :** l'utilisateur de migration n'a pas `CREATEROLE`. Le `db-init` de SparkyFitness le lui accorde ; une liste de `initialization_jobs` personnalisée qui l'a remplacé par le script générique du socle ne le fait pas (Lab 11). Réexécutez le `db-init` de SparkyFitness.
- **Le backend ne peut pas joindre la base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez le backend (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été "applied" mais rien n'a changé :** consultez la section *Attention à* (Watch out for) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un module socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). Delete lance `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (APIs et services > Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

**Notes spécifiques à SparkyFitness pour la suppression.** La suppression du déploiement libère également l'IP régionale du frontend
`$SERVICE-frontend-ip`, que le module réserve lui-même. Le rôle d'exécution du backend
`<database user>_app` a été créé par le backend, et non par Terraform ; il disparaît lorsque la base de données est supprimée avec
le déploiement, mais si une suppression laisse la base de données derrière elle, supprimez le rôle en même temps.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `300` | **No** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. |
| `impersonation_service_account` | `""` | Yes | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `application_database_name` | `"gkeappdb"` | Yes | **Inerte** : non transmis par ce module ; la base de données est toujours nommée d'après `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Yes | **Inerte** : non transmis par ce module ; l'utilisateur est toujours nommé d'après `SERVICE`. |
| `application_description` | see `variables.tf` | Yes | **Inerte** : non transmis par ce module ; le tableau de bord utilise `description` (Groupe 3). |
| `application_display_name` | `"App_GKE Application"` | Yes | **Inert** : non transmis par ce module ; le tableau de bord utilise `display_name` (Groupe 3). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. Déclaré mais non transmis par ce module, la valeur par défaut du socle s'applique donc. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre du chemin de socket (socket path). Sur GKE, le proxy écoute sur le TCP de boucle locale (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `container_build_config` | see `variables.tf` | Yes | **Inert** : non transmis par ce module ; le build du backend provient de la configuration SparkyFitness. |
| `container_image` | `""` | Yes | **Inert** : non transmis par ce module. |
| `container_protocol` | `"http1"` | Yes | **Inert** : non transmis par ce module. |
| `container_resources` | see `variables.tf` | Yes | **Inert** : non transmis par ce module ; dimensionnez le backend avec `cpu_limit`/`memory_limit` (Groupe 4). |
| `database_type` | `"POSTGRES"` | **No** | **Inert** : non transmis par ce module ; le moteur est PostgreSQL 15 provenant de la configuration SparkyFitness. |
| `db_host_env_var_name` | `""` | Yes | **Inert** : le module configure en dur `SPARKY_FITNESS_DB_HOST`. |
| `db_name_env_var_name` | `""` | Yes | **Inert** : le module configure en dur `SPARKY_FITNESS_DB_NAME`. |
| `db_password_env_var_name` | `""` | Yes | **Inert** : le module configure en dur `SPARKY_FITNESS_DB_PASSWORD`. |
| `db_port_env_var_name` | `""` | Yes | **Inert** : le module configure en dur `SPARKY_FITNESS_DB_PORT`. |
| `db_user_env_var_name` | `""` | Yes | **Inert** : le module configure en dur `SPARKY_FITNESS_DB_USER`. |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (par ex., 'POSTGRES', 'POSTGRES_17'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante PostgreSQL lorsque défini sur true). La liste des extensions et le fanion d'activation sont injectés depuis la configuration du module d'application lorsque ce module socle est appelé par un wrapper tel que Django_GKE ; définir cette variable lors du déploiement d'App_GKE de manière autonome n'a aucun effet. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `network_name` | `""` | Yes | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est déduite de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement depuis cette variable. Définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **No** (Non) | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommez ce que les opérateurs voient sur le tableau de bord, épinglez la version (release) SparkyFitness utilisée par les deux images et découvrez quel champ d'identité ne doit jamais changer |
| Lab 4 — Runtime & Scaling | Mettez à l'échelle le backend avec le HPA, ajoutez un budget de perturbation, choisissez entre VPA et HPA, et observez un changement de CPU/mémoire remplacer le pod |
| Lab 5 — Environment Variables & Secrets | Configurez SparkyFitness lui-même (inscription, admin, journaux, SMTP, URL publique) et injectez vos propres variables ainsi que des secrets Secret Manager dans le backend |
| Lab 6 — GKE Backend Config | Modifiez l'affinité de session, la stratégie de déploiement ainsi que le délai de grâce, et verrouillez l'espace de noms avec une NetworkPolicy sans rompre le chemin du frontend vers le backend |
| Lab 7 — StatefulSet / PVC | Convertissez le backend en StatefulSet avec un disque par pod et prouvez qu'une écriture, un redémarrage et une lecture fonctionnent (SparkyFitness conserve lui-même son état dans PostgreSQL) |
| Lab 10 — Observability | Ajustez les sondes du backend via les paramètres qui les pilotent réellement (ils pilotent également le test de santé de la Gateway), et ajoutez un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Enchaînez vos propres jobs après le `db-init` de SparkyFitness, ajoutez un CronJob planifié et ajoutez un troisième service frère à côté du frontend |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Comprenez pourquoi le montage NFS par défaut existe (il fournit Redis, que SparkyFitness n'utilise pas), déplacez-le et prouvez que les fichiers qui s'y trouvent surviennent à un redémarrage |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le backend avec GCS Fuse, écrivez dedans, chiffrez-le avec CMEK et lisez les paramètres de sonde que ce groupe détient également |
| Lab 16 — Database Backend | Découvrez quels noms de base de données et utilisateurs SparkyFitness utilise réellement, lisez les variables de connexion `SPARKY_FITNESS_DB_*` et effectuez une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite |
| Lab 18 — Custom SQL Scripts | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données SparkyFitness |
| Lab 19 — Access & Networking | Inspectez la Gateway que la ligne de base place déjà devant l'application, observez le passage du site en HTTPS et contrôlez les adresses IP statiques |
| Lab 20 — Identity-Aware Proxy | Placez IAP sur la Gateway, en amont de toute l'application |
| Lab 21 — Redis Cache | Associez un WAF Cloud Armor à la Gateway et observez les variables Redis injectées par les valeurs par défaut (SparkyFitness ne les utilise pas) |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
