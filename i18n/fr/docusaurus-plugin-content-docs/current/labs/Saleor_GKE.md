---
title: "Saleor sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Saleor sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Saleor_GKE.md @ ce7fdd13 sha256:a1cf1c44ed1d -->

# Saleor sur GKE Autopilot — Guide de lab {#saleor-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Saleor_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 60 à 75 minutes, la majeure partie consistant à attendre le premier déploiement, les migrations et le certificat `nip.io` ; chaque lab de fonctionnalité 15 à 40 minutes ; l'ensemble du lab de bout en bout environ 9 à 10 heures.

Saleor est une plateforme e-commerce headless open-source et axée sur les API : les produits, la tarification, les paniers, le tunnel d'achat, les commandes, l'exécution et les paiements sont exposés via une API GraphQL, et les opérateurs travaillent dans un **Dashboard** (tableau de bord) monopage distinct. Le module **Saleor on GKE Autopilot** exécute l'API Saleor (Django, desservie par uvicorn sur le port **8000**) en tant que déploiement Kubernetes sur le cluster GKE Autopilot partagé, avec un sidecar Cloud SQL Auth Proxy vers Cloud SQL for PostgreSQL 15 et, par défaut, un équilibreur de charge Gateway API avec un certificat `nip.io` géré par Google en façade. Il s'agit d'un wrapper léger : les éléments spécifiques à Saleor proviennent de la configuration de l'application Saleor partagée (`Saleor_Common`) :

- une image personnalisée construite `FROM ghcr.io/saleor/saleor:<version>` (`latest` correspond à `3.23`), dont le point d'entrée assemble `DATABASE_URL` à partir des variables `DB_*` de la plateforme, construit les adresses Redis pour le cache et la file d'attente, s'assure qu'un superutilisateur existe et démarre un **worker Celery avec le planificateur beat en arrière-plan** du même conteneur avant de passer le relais à uvicorn ;
- deux jobs d'initialisation : `db-init` (crée le rôle et la base de données) et `db-migrate` (exécute les migrations de Django avec l'image de l'application, après `db-init`) ;
- trois secrets générés : `SECRET_KEY`, `RSA_PRIVATE_KEY` (signe les jetons d'accès JWT de Saleor) et `DJANGO_SUPERUSER_PASSWORD` ;
- les extensions PostgreSQL `pg_trgm`, `unaccent`, `hstore` et `citext` ;
- un bucket `media` dans lequel Saleor écrit les images de produits via l'API Cloud Storage (`GS_MEDIA_BUCKET_NAME`), sans montage de système de fichiers ;
- le **Dashboard**, la propre image préconstruite `ghcr.io/saleor/saleor-dashboard` de Saleor, en tant que second déploiement `<service>-dashboard` (nginx sur le port 80) dont `API_URL` pointe vers l'adresse `/graphql/` publique de l'API.

Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance (monitoring) — provient du module socle App_GKE. NFS est activé par défaut (`/mnt/nfs`), bien que Saleor lui-même n'y écrive rien ; le partage a son importance car la machine virtuelle NFS héberge également le Redis du tenant. Redis est activé par défaut : il héberge le cache de Saleor et la file d'attente du worker Celery.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités e-commerce de Saleor. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant une requête GraphQL et une connexion au Dashboard. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépannage et supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Saleor avec les valeurs par défaut, accéder à l'API via HTTPS et au Dashboard, et trouver chaque ressource qu'il a créée | 45–60 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance (monitoring) vers des personnes et étiqueter chaque ressource avec des libellés d'attribution des coûts, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Fixer la version de Saleor (API et Dashboard ensemble) et voir quels champs d'identité ce module ignore | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle Saleor avec le HPA, comprendre pourquoi plusieurs pods dupliquent les tâches planifiées, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et voir les valeurs d'aspect sensible être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce (grace period), et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le maillage de services nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une séquence écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes `/health/` de Saleor, comprendre pourquoi le chemin de vivacité doit renvoyer un 200 littéral pour la Gateway, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Enchaîner vos propres Jobs après `db-init` → `db-migrate` de Saleor, ajouter un CronJob planifié et voir comment le Dashboard est intégré en tant que service compagnon | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé auquel Saleor n'écrit pas, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Trouver le Redis qui héberge le cache de Saleor et la file d'attente Celery, identifier quelles bases de données de celui-ci appartiennent à ce site, et apprendre quand utiliser la vôtre | 20 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Lire les extensions PostgreSQL de Saleor, identifier quels paramètres de base de données sont inactifs, ajouter des alias de connexion et effectuer une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et vérifier quel fichier une restauration lit réellement | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données Saleor | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel l'API Saleor s'exécute déjà, constater que le Dashboard possède sa propre adresse et contrôler l'IP statique | 30 min | Oui (équilibreur de charge global + IP, déjà inclus dans la base de référence) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en façade de l'API Saleor avec IAP, et voir ce que cela implique pour le Dashboard et les vitrines | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le taux de requêtes (rate-limiting), et voir ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (politique Armor, équilibreur de charge) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Saleor depuis la plateforme RAD, accéder à l'API GraphQL via HTTPS, vous connecter au tableau de bord (Dashboard) et localiser chaque ressource provisionnée par le module dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en lisant l'objet Kubernetes, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés mais non utilisés par ce module, ceux qui ne s'appliquent que lors de la création d'un objet, et l'utilité de Redis pour Saleor.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable : la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que la `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par vous par RAD, guère plus que le nom du tenant et la région). Chaque autre paramètre — y compris tous les paramètres des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont compris dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="saleor"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # API Deployment / Service / job prefix
export DASHBOARD="$SERVICE-dashboard"      # the Dashboard's Deployment and Service
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, Saleor secrets)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; relancez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique de l'API). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la passerelle (Gateway), de sorte que la tâche 1 définit également `LB_IP` sur celle-ci.

Un nouveau shell ouvert avec `kubectl exec` n'exécute pas le point d'entrée de Saleor, il n'a donc pas `DATABASE_URL` ; les commandes ci-dessous qui exécutent le `manage.py` de Django le copient d'abord depuis le processus serveur (PID 1).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres nommés par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les snippets HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme update-safe peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marquage affiche un avertissement avant la modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule : c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils sont tout de même documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue lors du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct : `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ce qui est signalé dans la section *À surveiller* [Watch out for] de chaque lab). Un apply vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous procurent : un pod d'API Saleor (2 vCPU / 3 Gio) — `min_instance_count = 0` exécute toujours un pod, car le HPA ne descend jamais en dessous de 1, et `max_instance_count = 1` le maintient à un ; un Deployment avec la stratégie de mise à jour `Recreate` (déduite car NFS est monté) ; un sidecar Cloud SQL Auth Proxy, afin que Saleor accède à PostgreSQL sur `127.0.0.1` ; une passerelle (Gateway) dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) devant l'API ; le Dashboard en tant que second Deployment disposant de son propre Service **LoadBalancer** (500m / 256Mio, un pod) ; une base de données PostgreSQL et un utilisateur nommés d'après le service avec `pg_trgm`, `unaccent`, `hstore` et `citext` installés ; les trois secrets Saleor et le secret du mot de passe de la base de données dans Secret Manager ; le bucket `gcs-<service>-media` (multimédia produits), un bucket `gcs-<service>-data` inutilisé et le `gcs-<service>-backups` du socle ; le partage NFS à l'adresse `/mnt/nfs` ; un CronJob nocturne d'export de la base de données ; et un PodDisruptionBudget. Le cache et la file d'attente Celery se trouvent sur le Redis du tenant.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Saleor (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste par défaut. Si un Saleor tourne déjà sur le même tenant dans ce projet, utilisez un autre `tenant_id` ou `application_name`, et mettez à jour `TENANT` ou `APP` dans vos variables d'environnement pour qu'ils correspondent. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image Saleor avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager ainsi que les buckets, et exécute les jobs ponctuels : le `db-create` du socle et l'installation de l'extension, puis le `db-init` et le `db-migrate` de Saleor. Elle crée le Deployment de l'API, le Deployment du Dashboard et la passerelle (Gateway). Un premier déploiement prend environ **30 à 45 minutes** ; les migrations de Saleor y contribuent pour une large part.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et recherchez les deux adresses publiques :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"                        # the Saleor API
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   export DASH_IP=$(kubectl get svc "$DASHBOARD" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "API: $URL/graphql/   Dashboard: http://$DASH_IP/"
   ```

   La passerelle (Gateway) se place uniquement devant **API** : lorsqu'elle est active, le Service de l'API est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`. Le Dashboard est un Service distinct dont le type suit `service_type` ; par conséquent, il dispose par défaut de sa propre adresse L4 externe, en HTTP clair, en dehors de la passerelle. Une passerelle fraîchement créée peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` met généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant d'effectuer un diagnostic.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisé comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **Non** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite supérieure est fixée par la limite de 30 caractères des identifiants de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que l'API fonctionne via la Gateway. `/health/` (avec la barre oblique finale) est à la fois le chemin des sondes et celui du test de santé de la Gateway, et il doit répondre par un `200` littéral. Demandez ensuite à l'API GraphQL le nom de la boutique, ce qui interroge la base de données :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health/"                       # expect 200
   curl -s -X POST "$URL/graphql/" -H 'Content-Type: application/json' \
     -d '{"query":"{ shop { name } }"}'; echo                                    # {"data":{"shop":{"name":...}}}
   ```

   Le code 200 sur `/health/` via le Service et la Gateway a été observé lors d'un test précédent ; la réponse GraphQL n'a pas été enregistrée.

   > En attendant que la Gateway et le certificat soient prêts, accédez au pod via un port-forward :
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 8000:80`, puis `curl -s http://localhost:8000/health/`.

2. Vérifiez ce que l'entrypoint a fait au démarrage :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 \
     | grep -E "User:|Ensuring superuser|superuser already exists|Redis:|Starting Celery|Starting: uvicorn|celery@"
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c "tr '\\0' '\\n' < /proc/1/environ" \
     | grep -E '^(DB_HOST|DB_NAME|DB_USER|GS_MEDIA_BUCKET_NAME|SALEOR_SUPERUSER_EMAIL|SALEOR_DASHBOARD_URL|ALLOWED_HOSTS|REDIS_HOST)='
   ```

   Attendez-vous à `DB_HOST=127.0.0.1` (le proxy sidecar) ; `DB_NAME` et `DB_USER` nommés d'après le service (et non `gkeapp`) ; `GS_MEDIA_BUCKET_NAME=gcs-<SERVICE>-media` ; `SALEOR_SUPERUSER_EMAIL=admin@example.com` ;
   `SALEOR_DASHBOARD_URL=http://<SERVICE>-dashboard:80` (une adresse intra-cluster) ; `ALLOWED_HOSTS=*` ; et
   `REDIS_HOST` avec l'adresse du Redis du tenant (lab 15). Le journal indique l'utilisateur sous lequel le conteneur s'exécute, quelles bases de données Redis Saleor utilise, l'étape du superutilisateur et le démarrage du worker Celery d'arrière-plan.

3. Vérifiez le chemin de la sonde sur le pod, de la manière dont kubelet l'appelle (un client qui ne suit pas les redirections) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
     "import http.client; c=http.client.HTTPConnection('127.0.0.1',8000,timeout=5); c.request('GET','/health/'); print(c.getresponse().status)"
   # 200
   ```

4. **Connectez-vous au Dashboard.** Le conteneur crée l'administrateur `admin@example.com` lors de son
   premier démarrage (l'adresse est celle par défaut de la configuration Saleor — ce wrapper n'expose pas
   `admin_email`). Son mot de passe est généré et conservé dans Secret Manager ; l'output `admin_password_secret` du déploiement
   indique le nom du secret :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="secret-${PREFIX}-${APP}-admin-password"; echo
   ```

   Ouvrez `http://$DASH_IP/` et connectez-vous. Le Dashboard s'exécute dans votre navigateur et appelle l'API à
   `$URL/graphql/` (son `API_URL`), de sorte qu'une connexion réussie valide à la fois le Dashboard, la Gateway, l'API
   et la base de données. Modifiez le mot de passe sur place par la suite. *Les tests précédents n'ont pas capturé
   de connexion au Dashboard.* Si le mot de passe est rejeté lors d'un tout nouveau déploiement, lisez le journal de
   l'étape 2 : l'étape du superutilisateur s'exécute une fois par démarrage de pod, et lorsqu'elle échoue, elle consigne *superuser already
   exists, or creation failed — continuing*. Redémarrez le pod
   (`kubectl rollout restart "$WL" -n "$NS"`) et réessayez.

5. Voyez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX-$APP OR name~$SERVICE" --format="value(name)"
   # the DB password plus secret-<PREFIX>-saleor-key, -rsa-key and -admin-password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # media, data, backups
   kubectl get jobs,cronjobs -n "$NS"                     # db-create, db-init, db-migrate, db-export
   ```

   **Ne faites jamais pivoter `SECRET_KEY` ou `RSA_PRIVATE_KEY` à la légère.** La clé RSA signe chaque jeton d'accès et
   de rafraîchissement émis par Saleor ; la remplacer déconnecte tout le monde et invalide tous les jetons d'application.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications (par ex. ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (aux côtés des propres libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code socle ; cette étape n'a pas été relancée sur ce module.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health/" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs de libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner délibérément Saleor — l'API et le Dashboard ensemble — et savoir quels champs d'identité ce module ignore.

**Vous allez :** épingler `application_version` et observer un nouveau build, une migration et un déploiement progressif (rollout) · confirmer que
l'image du Dashboard évolue avec lui · constater que `application_display_name` ne modifie rien.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"saleor"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex. "gkeapp") |
| `application_version` | `"latest"` | Oui | Tag d'image. Avec `container_image_source = "custom"`, une nouvelle valeur déclenche un Cloud Build et un déploiement progressif. |
| `application_display_name` | `"Saleor Application"` | Oui | Nom d'application explicite à des fins d'affichage. (par ex. "GKE Application") |
| `application_description` | voir `variables.tf` | Oui | Brève description de votre application. (par ex. "Exemple d'application pour présenter les fonctionnalités de GKE Autopilot") |

**Ce que fait réellement chaque paramètre dans ce module.**

- `application_version` définit **deux** images. L'image de l'API est construite
  `FROM ghcr.io/saleor/saleor:<version>` (l'argument de build `SALEOR_VERSION`), et le Dashboard s'exécute
  `ghcr.io/saleor/saleor-dashboard:<version>`. `latest` est traduit en `3.23` pour les deux, de sorte que la valeur par défaut est une version épinglée, et non le tag dynamique en amont. Toute valeur que vous définissez doit être un tag qui
  existe pour les **deux** images.
- `application_display_name` n'est **pas utilisé** : la configuration Saleor fournit son propre nom
  d'affichage (`Saleor`), qui est celui affiché par le tableau de bord de surveillance.
- `application_description` est transmis à la configuration Saleor, où il devient à la fois la
  description de la charge de travail et celle du job `db-init` ; il ne modifie aucun comportement.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<a newer Saleor release tag>"   # published for BOTH saleor and saleor-dashboard; was "latest" (= 3.23)
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Cloud Build reconstruit l'image de l'API ; le job `db-migrate` exécute les migrations de la nouvelle version ; le pod de l'API est remplacé (Recreate, entraînant une brève interruption) et le Deployment du Dashboard passe au
nouveau tag. Environ 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
kubectl get deploy "$DASHBOARD" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # saleor-dashboard:<tag>
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl logs -n "$NS" job/"$SERVICE"-db-migrate --all-containers | tail -5
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health/"              # 200
```

Votre catalogue et vos commandes survivent : ils résident dans Cloud SQL et dans le bucket `media`, et non dans le pod.
Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est
tout de même récupérée.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_display_name = "Lab Saleor"` et appliquez : le titre du tableau de bord de surveillance (lab 2)
  reste inchangé, ce qui confirme que le champ est inerte sur ce module.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans
  le nom de chaque ressource ; un changement crée un nouvel espace de noms, une nouvelle base de données, un nouveau bucket `media` et de nouveaux secrets —
  notamment un nouveau `RSA_PRIVATE_KEY` — et rend les anciens orphelins.
- Les migrations Django ne s'exécutent pas en sens inverse ; effectuez une sauvegarde (lab 17) avant de modifier la version.
- Une augmentation de version reconstruit l'image ; si le build échoue, l'API conserve l'image précédente tandis que le
  Dashboard est peut-être déjà passé au nouveau tag.

#### Rétablir {#revert-1}

Laissez `application_version` sur le tag que vous avez défini : `latest` représente la version 3.23, revenir en arrière constituerait donc une
rétrogradation, et la base de données a déjà subi une migration vers l'avant.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de réplicas de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres ne sont appliqués qu'à la création du Service.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un second pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA dont le minimum est supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses requêtes CPU/mémoire demandées (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définir sur true pour déployer l'infrastructure de l'application. Si false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Activer l'autoscaling vertical de pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (ex. : false) |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods (0-1000). Définir à 0 pour un passage à l'échelle à zéro en cas d'inactivité (économique). |
| `max_instance_count` | `1` | Oui | `maxReplicas` du HPA ; constitue également le plafond de coûts. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `timeout_seconds` | `300` | Oui | Délai d'expiration de la requête en secondes (0-3600). Temps maximal qu'une requête peut prendre. (ex. : 300) |
| `enable_cloudsql_volume` | `true` | Oui | Activer le conteneur secondaire (sidecar) Cloud SQL Auth Proxy pour les connexions à la base de données. Lorsqu'il est activé, le Cloud SQL Auth Proxy s'exécute en tant que conteneur secondaire, permettant des connexions via localhost. (ex. : true) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du conteneur secondaire proxy (mis en miroir dans Artifact Registry). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge non exposée en tant d'attribut Terraform direct. (ex. : &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Service Kubernetes. S'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts au niveau du service ou le regroupement opérationnel. (ex. : &#123; category = "production", tier = "frontend" }) |
| `container_image_source` | `"custom"` | **Non** | Source de l'image du conteneur : 'prebuilt' (utiliser l'image existante du registre) ou 'custom' (builder à partir d'un Dockerfile). (ex. : 'prebuilt' ou 'custom') |
| `container_image` | voir `variables.tf` | Oui | Image de conteneur pré-construite (ex. : 'nginx:latest', 'us-docker.pkg.dev/cloudrun/container/hello'). Requis lorsque container_image_source='prebuilt' sauf si vous utilisez un application_module. |
| `container_port` | `8000` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Le Service Kubernetes achemine le trafic entrant vers ce port. Doit correspondre au port sur lequel le serveur ASGI de Saleor s'attache (la CMD par défaut d'uvicorn écoute le port :8000 — confirmé via docker inspect). (ex. : 8000) |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources du conteneur. Spécifiez le CPU (ex. : '2000m' pour 2 CPU) et la mémoire (ex. : '2Gi', '3Gi'). Saleor exécute 2 workers uvicorn AINSI qu'un processus co-localisé worker+beat Celery dans le même conteneur — confirmé en direct (GKE) que même 1Gi/2 vCPU (arrondi par Autopilot à 2176Mi) entraîne encore des OOMKills (exit 137) sous la charge combinée de 3 instances de processus Python/Django distinctes. Exemple : &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications), ou 'h2c' pour HTTP/2 en clair (requis pour les services gRPC). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration personnalisée du build de conteneur. Requis lorsque container_image_source='custom'. Fournissez le chemin ou le contenu du Dockerfile, le contexte de build et des arguments de build facultatifs. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **Non** | Activer la mise en miroir des images de conteneurs vers Artifact Registry. Lorsqu'elle est activée, l'image est récupérée depuis la source et poussée vers l'Artifact Registry du projet. Requis pour certaines applications afin de garantir la stabilité et la disponibilité. (ex. : true) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage pour le socket Unix Cloud SQL (ex. : '/cloudsql'). Utilisé uniquement lorsque enable_cloudsql_volume est à true. |

**Remarques spécifiques au module.** Sur ce module, `container_resources` est le paramètre de taille en direct : ses `cpu_limit` et `memory_limit` atteignent le pod par le biais de la configuration de Saleor (les variables `cpu_limit`/`memory_limit` distinctes relèvent ici du câblage de la plateforme et sont ignorées). La valeur par défaut de 3 Gio couvre les deux workers d'uvicorn **ainsi que** le worker Celery co-localisé. `container_port` doit rester `8000`.

**Plus d'un pod API duplique le travail planifié.** Chaque pod lance son propre worker Celery avec `-B`, le planificateur beat ; ainsi, avec deux pods, chaque tâche périodique est planifiée deux fois. *Ceci est lu à partir du point d'entrée et n'a pas été mesuré.* Conservez `max_instance_count = 1` pour une utilisation réelle jusqu'à ce que vous ayez vérifié les tâches périodiques de Saleor ; l'étape à deux pods ci-dessous sert uniquement à observer le HPA.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout
container_resources = {
  cpu_limit    = "3000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "4Gi"
  cpu_request  = "500m"
  mem_request  = "1Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour (Update).** Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une à deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur le Service en cours d'exécution : apply vert, aucun diff, aucune modification.
- Sur Autopilot, vous payez pour les **requêtes**. Ne pas définir de requêtes les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doivent rester inférieures à `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "3Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA repasse à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre la configuration et les secrets au pod en toute sécurité — les valeurs en clair sous forme de variables d'environnement, les secrets de Secret Manager via la synchronisation Secret Manager de GKE, et les valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton (token) devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application sous forme de paires clé-valeur (ex. : &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager (ex. : &#123;API_KEY='my-api-key-secret'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret avant que les étapes dépendantes ne s'exécutent. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifié sous forme de durée en secondes avec un suffixe 's'. Définissez à null pour désactiver les notifications de rotation. (ex. : '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica sur votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite, dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/graphql/"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour (Update).** Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolled). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/graphql/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/graphql/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Saleor ignore les variables `LAB_*` ; elles illustrent uniquement le mécanisme. Les véritables paramètres de Saleor (par
exemple `DEFAULT_FROM_EMAIL` et `EMAIL_URL` pour le courrier sortant, ou `ALLOWED_GRAPHQL_ORIGINS`) vont dans
les deux mêmes tables de correspondance ; les noms des variables d'environnement de Saleor proviennent de sa propre documentation. Une valeur que
vous définissez pour `ALLOWED_HOSTS` remplace la valeur `*` du module.

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` indéchiffrable empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation environ toutes les **120 s**, de sorte qu'en l'espace d'environ 1 à 2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double underscore (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner (rotate) rien du tout — il planifie uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée au sein du cluster et dont elle se met à jour, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** basculer l'affinité de session · définir le délai de grâce et le délai d'expiration du rollout · activer la segmentation réseau et prouver que Saleor continue de servir les requêtes et d'atteindre sa base de données.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDRs `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Lorsque cette option est activée, le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite l'installation de Cloud Service Mesh ou d'Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (par ex. 'ClusterIP' ou 'LoadBalancer') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). (par ex. 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `30` | Oui | Délai de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein du même espace de noms. (par ex. false) |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvre le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : toute mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement (rollout). |
| `prereq_subnet_cidr_override` | `""` | **Non** | Surcharge du sous-réseau VPC intégré. Intégré uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Surcharge de la plage IP des pods du cluster intégré. Intégré uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Surcharge de la plage IP des services du cluster intégré. Intégré uniquement ; les trois surcharges doivent être définies ensemble (vérification au moment du plan). |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour sur place, une NetworkPolicy est créée et la modification du modèle de pod déclenche un rollout. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->8000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic and the database still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health/"            # 200
curl -s -X POST "$URL/graphql/" -H 'Content-Type: application/json' \
  -d '{"query":"{ shop { name } }"}'; echo                         # the shop's name: the DB path works
```

Vérifiez également que le pod l'atteint toujours :
`kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c "import os,socket; socket.create_connection((os.environ['REDIS_HOST'],int(os.environ.get('REDIS_PORT','6379'))),5); print('redis reachable')"`.
La mesure indiquant si la politique laisse également passer le pod Dashboard et son LoadBalancer n'a pas été effectuée sur ce module ; ouvrez le Dashboard après l'avoir appliqué.

La NetworkPolicy autorise explicitement le répartiteur de charge (load balancer) et les plages de sondes de santé, le trafic client sur le port du conteneur (un répartiteur de charge L4 préserve l'IP client), le DNS, HTTPS vers les Google APIs, l'egress vers l'adresse IP privée Cloud SQL réelle et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une modification de version (version bump) : deux pods se chevauchent brièvement. Saleor n'utilise pas le partage NFS, ce qui rend le chevauchement sans danger pour ses données — mais chaque pod exécute son propre Celery beat (Lab 4).
- `service_type` n'a aucun effet visible sur l'API tant que la Gateway est activée (elle l'est de toute façon via `ClusterIP`, Lab 19), mais il **détermine** le type du Service Dashboard : `ClusterIP` supprime l'adresse externe du Dashboard, ne laissant que `kubectl port-forward -n "$NS" svc/"$DASHBOARD" 8081:80`.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et le LB ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en convertissant la charge de travail en un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet doté d'un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active le Persistent Volume Claim pour le StatefulSet. Utilisé uniquement lorsque workload_type vaut 'StatefulSet'. (par ex. false) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement de montage du PVC — requis lorsqu'il est activé ; doit être différent de `nfs_mount_path` et de tout point de montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez à null pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless service) pour le StatefulSet afin de permettre des identités réseau stables. (par ex. true) |
| `stateful_pod_management_policy` | `null` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` | Oui | `RollingUpdate` ou `OnDelete`. |
| `stateful_fs_group` | `0` | Oui | Pod `fsGroup` : Kubernetes rend le volume accessible en écriture pour le groupe (group-writable) pour ce GID et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application non root d'écrire. |

**Sur ce module, le PVC constitue uniquement un exercice technique.** Saleor conserve ses données
dans PostgreSQL et ses fichiers média dans le bucket `media`, et n'écrit rien dans `/srv/appdata` ; le fichier marqueur ci-dessous est le vôtre. Le conteneur Saleor s'exécute en tant qu'utilisateur non root (Tâche 2, étape 2 dans les logs), `stateful_fs_group` est donc défini pour rendre le disque accessible en écriture pour le groupe. Seule l'API devient un StatefulSet ; le Dashboard reste un Deployment.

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC writable for the non-root app user
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé ; attendez-vous donc à une brève interruption. ~10 minutes. Puis :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health/"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de la même manière si les éléments associés (taille/chemin) sont manquants.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'une fois que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez le NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan mais ne change rien.
- Modifier `stateful_pvc_storage_class` par la suite n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est restreint sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug du provider). La modification a généralement bien eu lieu : relancez **Update** sans modification ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment (the module default)
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser d'être facturé : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective:** Maintenir l'application active lors d'interruptions volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · apprendre quelles valeurs de PDB bloquent définitivement les drains.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Crée un objet Kubernetes PodDisruptionBudget (PDB) qui limite le nombre de pods pouvant être indisponibles simultanément lors d'interruptions volontaires telles que les mises à niveau de nœuds ou la maintenance du cluster. Empêche l'application de devenir totalement hors ligne lors d'opérations de type rolling. Désactivé par défaut car la valeur par défaut de max_instance_count est 1, et un PDB dont min_available est égal au nombre de réplicas bloque définitivement les drains de nœuds. |
| `pdb_min_available` | `"1"` | Yes | Nombre ou pourcentage qui doit rester actif. Un nombre doit être strictement inférieur à `max_instance_count` (vérification lors du plan). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

Ce module n'expose pas les paramètres de répartition topologique du socle (`enable_topology_spread` et `topology_spread_strict` sont ici des variables de câblage de la plateforme et conservent leur valeur par défaut désactivée), de sorte que les étapes ci-dessous concernant les contraintes de répartition ne s'appliquent pas. Deux réplicas d'API signifient également deux planificateurs Celery beat (Lab 4) ; effectuez un retour arrière lorsque vous avez terminé.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est mis à jour et le HPA passe l'échelle à 2. Comptez environ 5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous pourriez voir l'erreur « Missing Resource Identity » du fournisseur ; relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplicas bloquerait définitivement les drains de nœuds.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro interruption ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count     = 0
max_instance_count     = 1
pdb_min_available      = "1"
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objective:** comprendre les sondes de Saleor et pourquoi son chemin de lissage (liveness) détermine si la Gateway le dessert, puis ajouter une surveillance synthétique et basée sur des métriques.

**You will:** lire les sondes en direct et la vérification de santé de la Gateway · voir quelles variables de sonde sont actives sur ce module · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** l'élément `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Yes | Sondes de vivacité **et** de disponibilité (readiness) (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque la Gateway est active (Labs 19 à 21), elle pilote également la valeur `HealthCheckPolicy` de l'équilibreur de charge. Lorsque App_GKE est déployé directement, il s'agit de la variable active. |
| `startup_probe_config` | voir `variables.tf` | Yes | Sonde de démarrage (startup probe) : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service et envoie des alertes en cas de panne. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage Kubernetes, qui détermine quand le conteneur Saleor est prêt à recevoir du trafic après son démarrage. Kubernetes n'acheminera pas de requêtes vers le pod tant que cette sonde n'aura pas réussi. Ajustez initial_delay_seconds pour tenir compte du temps de migration de la base de données de Saleor au premier démarrage. Saleor renvoie un code 200/OK non authentifié sur /health/ une fois prêt, ce qui a été confirmé par des tests de conteneurs locaux. Exemple : &#123; enabled = true, type = "HTTP", path = "/health/", initial_delay_seconds = 90, timeout_seconds = 5, period_seconds = 10, failure_threshold = 3 }. |
| `liveness_probe` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité Kubernetes, qui vérifie périodiquement si le conteneur Saleor en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. Saleor renvoie un code 200/OK non authentifié sur /health/. Exemple : &#123; enabled = true, type = "HTTP", path = "/health/", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la configuration de Saleor. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce module. `liveness_probe` pilote les sondes de vivacité *et* de disponibilité (readiness) du kubelet et, comme le socle la met en miroir dans la valeur `HealthCheckPolicy` de la Gateway, la vérification de santé de l'équilibreur de charge également. Cette vérification nécessite un **code 200 explicite**, tandis que le kubelet accepte n'importe quel code 2xx ou 3xx. Les deux valeurs par défaut sondent `/health/`, qui a répondu 200 via la Gateway lors d'un test précédent :

- `startup_probe` : HTTP `/health/`, délai initial 90 s, délai d'attente (timeout) 5 s, toutes les 10 s, 3 échecs — environ deux minutes avant que le conteneur ne soit redémarré.
- `liveness_probe` : HTTP `/health/`, délai initial 60 s, délai d'attente (timeout) 5 s, toutes les 30 s, 3 échecs.

Conservez la barre oblique finale (slash) : Django redirige normalement `/health` vers `/health/`, et une redirection maintiendrait le pod à l'état Ready tout en faisant échouer la vérification de la Gateway. La valeur `/health/` de Saleor est une réponse de vivacité ; elle n'interroge pas la base de données (utilisez la requête GraphQL de la Tâche 2 pour cela). Le Dashboard n'a pas de sonde propre ; son pod est Ready dès que nginx est en cours d'exécution.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/health/"      # answers 200
  check_interval = "60s"           # note the field name: check_interval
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Un test de disponibilité et une règle d'alerte sont créés ; le pod n'est pas modifié. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /health/  /health/  /health/
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /health/

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health/   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, le menu **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- Modifiez `health_check_config` et appliquez : les sondes du pod et la valeur `HealthCheckPolicy` ne changent pas, ce qui confirme quelle variable est active.
- Provoquez intentionnellement une panne de la sonde de vivacité (`liveness_probe = { enabled = true, type = "HTTP", path = "/nope/", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }`) : le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds` et la vérification de santé de la Gateway échoue avec lui. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-7}

- Un test de disponibilité n'est créé que lorsque l'point de terminaison (endpoint) possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- **Ne pointez pas `liveness_probe.path` vers un chemin qui redirige ou renvoie 204** (par exemple `/health` sans la barre oblique, ou `/graphql/` avec une requête GET). Le pod reste Ready et `kubectl` semble sain, tandis que la Gateway renvoie une erreur 503.
- Le fait que `gcloud compute backend-services get-health` affiche `EMPTY` n'est pas instructif ; la réponse HTTP via la Gateway constitue le signal.

#### Rétablir {#revert-7}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé après ceux de Saleor, un CronJob planifié, et comprendre le service tiers que ce module ajoute de lui-même.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec un remplacement équivalent du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · voir comment le service tiers Dashboard est branché au pod de l'API.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Des jobs d'initialisation ponctuels s'exécutent avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraformattend la fin du job (wait_for_completion), ce qui vaut false par défaut ici ; un job dépendant est donc créé dès que l'objet Job de son prédécesseur existe, sans attendre que ce job réussisse -- les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas -- les jobs d'init y s'achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Des jobs planifiés (cron) s'exécutent dans le cluster selon un planning récurrent. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # same names as the built-in jobs, so these two replace them
    name             = "db-init"
    description      = "Create Saleor Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../Saleor_Common/scripts/db-init.sh"
    execute_on_apply = true
  },
  {
    name             = "db-migrate"
    description      = "Run Saleor Django migrations"
    script_path      = "../Saleor_Common/scripts/migrate.sh"   # no image: runs on the Saleor image
    depends_on_jobs  = ["db-init"]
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
```

`additional_services` est omis à dessein : ce module l'ignore (voir *Watch out for*).

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. Nouveaux jobs et un CronJob. L'apply patiente environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

# The module's own sibling: the Dashboard, and the URL the foundation injects for it
kubectl get deploy,svc "$DASHBOARD" -n "$NS"
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv SALEOR_DASHBOARD_URL   # http://<SERVICE>-dashboard:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; print(urllib.request.urlopen(os.environ['SALEOR_DASHBOARD_URL']).status)"
# expect 200 from the Dashboard's nginx (not measured on this module)
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son `args` afin que le Job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre l'**achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` indique `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** des `db-init` et `db-migrate` intégrés. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply inchangé ne touche pas aux jobs terminés.
- Le pod Dashboard est facturé comme n'importe quel pod. Saleor lui-même ne lit pas `SALEOR_DASHBOARD_URL` et, en tant qu'adresse interne au cluster, il n'est d'aucune utilité pour un navigateur.
- **Le Dashboard est le service tiers propre à ce module.** Votre liste `additional_services` est **ignorée** par ce module : le wrapper ne transmet que son entrée Dashboard au socle. Pour tester le mécanisme de service tiers, observez le Dashboard comme ci-dessus plutôt que d'en ajouter un. *Le chemin du service tiers fourni par le module est vérifié sur N8N_AI (exécution représentative du 18/11/2026).*
- Les jobs `db-init` et `db-migrate` créent le rôle, la base de données et le schéma de Saleor. Une liste qui en est dépourvue laisse un déploiement neuf sans utilisateur de base de données ni tables.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []           # back to the module's own db-init and db-migrate
cron_jobs           = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, voir ce qu'il fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur automatisé Cloud Build pour la CI/CD. Lorsqu'il est activé, les pushs vers la branche main compileront et déploieront automatiquement votre application (par ex. false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par ex. 'https://github.com/username/repo'). Requis lors de l'utilisation de déclencheurs Cloud Build pour des déploiements automatisés. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est à true. Pour le générer : https://github.com/settings/tokens -> Generate new token (classic). Portée (scopes) : repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. Pour le trouver, rendez-vous sur https://github.com/settings/installations -> Configure Google Cloud Build -> Copiez l'ID depuis l'URL (par ex. .../installations/12345678). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Configurez les motifs de branches, les fichiers inclus/ignorés et les paramètres de build. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Déclencheur de build et de déploiement automatisé", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy (déployant automatiquement en dev) au lieu de déployer directement sur GKE. Promouvez vers staging et prod via la console Cloud ou 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. Chaque étape définit une cible d'espace de noms GKE et des contrôles de promotion optionnels. Les noms d'étapes deviennent des noms de profils Skaffold et doivent être uniques. Défaut : dev → staging → prod (la prod nécessite une approbation). Exemple : [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true            # evaluation mode stays ALWAYS_ALLOW: not exposed on this module
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire prévient : non modifiable en toute sécurité / not update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$REGION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster examine les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push), et observez l'historique **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la politique, y compris lors de retours arrière (rollbacks).

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Rétablir {#revert-9}

```hcl
enable_binary_authorization = false
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Déplacer le montage NFS partagé, prouver que les fichiers qui s'y trouvent surviennent au remplacement d'un réplica, et comprendre que la VM NFS fournit également le serveur Redis de Saleor.

**Vous allez :** déplacer le montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir le délai d'expiration (deadline) du job.
**Temps :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre délimité à l'application `/share/<SERVICE>`) dans le pod et les jobs qui le demandent. Rend également disponible l'hôte Redis par défaut. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Kubernetes pour le montage. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (contrôle au moment du plan). |
| `nfs_instance_name` | `""` | **Non** | Utilise une VM NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

**Saleor n'écrit pas sur le partage.** Les fichiers de Saleor vont dans le bucket `media` via l'API Cloud Storage. Le partage est activé par défaut pour une seule raison : en l'absence de `redis_host` (Lab 15), le socle pointe Saleor vers le serveur Redis de la VM NFS, donc ne désactivez pas `enable_nfs` sans fournir un autre Redis à Saleor. `job_active_deadline_seconds` est ici une variable de câblage de la plateforme et conserve sa valeur par défaut.

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # any path; Saleor does not read it
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis — the two addresses are equal unless you set redis_host (Lab 15)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-10}

- Définir `enable_nfs = false` alors que `enable_redis = true` est défini et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est critique (load-bearing), même si le partage est vide.
- Avec `enable_nfs = false` et un `redis_host` personnel, la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`. Rien de ce que Saleor stocke ne se trouve sur le partage.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture-redémarrage-lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lors de la suppression du déploiement.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket applicatif, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur non root de l'application, et le chiffrer avec une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec gestion des versions (versioning) · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Interrupteur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à provisionner pour l'application — chaque entrée définit un suffixe de nom, un emplacement, une classe de stockage, le versioning et les contrôles d'accès. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE. Spécifiez le nom du volume, le nom du bucket (null pour une création automatique), le chemin de montage, le mode lecture seule et les options de montage. Exemple : [&#123; name = "value", bucket_name = null, mount_path = "value", readonly = false, mount_options = "value" }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit le CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle n'est appliquée qu'à un registre créé par ce module lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection de la rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

**Le propre bucket de Saleor ne figure pas dans cette liste.** Le bucket `media` provient de la configuration de Saleor et est toujours créé ; Saleor y écrit des images de produits via l'API Cloud Storage en tant que compte de service de la charge de travail (`GS_MEDIA_BUCKET_NAME`), sans montage. La liste `storage_buckets` ajoute vos propres buckets (la valeur par défaut ajoute un bucket `data` inutilisé), et `gcs_volumes` les monte. Monter également le bucket `media` n'est pas nécessaire.

Vous pouvez voir le propre bucket de Saleor en action : téléchargez une image de produit dans le tableau de bord (Dashboard), puis `gcloud storage ls -r "gs://gcs-$SERVICE-media/" | tail -3`. Un test précédent a prouvé le chemin d'écriture avec un fichier de sonde ; un téléchargement via le tableau de bord n'a pas été enregistré. Le bucket est privé : Saleor distribue des adresses de la forme `https://<your-site>/media/…`, et le site lit le fichier depuis le bucket et l'envoie.

#### Étape 1 — Configurer {#step-1--configure-11}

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
  # writable by Saleor's non-root user — take the numbers from the start-up log (Task 2, step 2)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<saleor-uid>", "gid=<saleor-gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-11}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un déploiement, le montage appartient alors à root et le processus non root de Saleor obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non root.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**. Votre liste remplace la valeur par défaut, l'étape ci-dessus supprime donc le bucket `data` vide ; le bucket `media` n'est pas affecté. Le bucket `media` est également créé avec `force_destroy`, de sorte que la suppression du déploiement supprime toutes les images de produits.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (contrôle au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # back to the default; DELETES gs://gcs-<SERVICE>-assets
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** trouver le Redis qui héberge le cache de Saleor et sa file d'attente Celery, identifier quelles bases de données de cette instance appartiennent à ce site, et savoir quand utiliser votre propre instance Redis.

**Ce que vous allez faire :** lire les paramètres Redis reçus par le pod · confirmer dans les journaux (logs) quelles bases de données Saleor utilise et vérifier que le worker Celery se connecte · observer ce qui se passe sans Redis.
**Durée :** 20 min · **Coût :** nul (la VM NFS partagée héberge également Redis) · **Prérequis / configuration externe :** `enable_nfs = true` (par défaut) ou votre propre `redis_host`.

> **Plusieurs applications partagent le Redis du tenant, chacune dans ses propres bases de données.** La plateforme attribue à chaque site son propre bloc de bases de données dédié. Saleor utilise la première pour son cache et la suivante pour sa file d'attente Celery, ce qui évite que deux déploiements de Saleor sur un même tenant ne partagent la même file d'attente.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `true` | Yes | Active l'intégration de Redis pour Saleor. Lorsque cette option est activée, le module configure l'application pour utiliser Redis pour le stockage des sessions et la mise en cache via saleor-redis. Laissez redis_host vide pour utiliser l'IP du serveur NFS comme hôte Redis par défaut. Recommandé pour les déploiements de production nécessitant un stockage de sessions persistant. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis utilisé par Saleor pour le stockage des sessions et la mise en cache. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est vrai. Remplacez par un hôte Redis externe tel qu'une instance Cloud Memorystore (par ex. '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Yes | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Saleor l'utilise pour se connecter lors des opérations de session et de cache (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie peut être stockée dans l'état (state) Terraform : restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est défini, il injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'app lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce que fait ce groupe sur Saleor.** Avec `enable_redis = true` (la valeur par défaut), le socle injecte
`REDIS_HOST` — l'IP du serveur NFS lorsque `redis_host` est vide — ainsi que `REDIS_PORT`, et pour le
Redis du tenant, `RAD_REDIS_DATABASE` (la première base de données de ce site), le mot de passe si ce Redis en
possède un, et l'élément complet `REDIS_URL`. Saleor ne les lit pas directement : le point d'entrée (entrypoint)
les convertit en `CACHE_URL` et `CELERY_BROKER_URL` à chaque démarrage et enregistre dans les journaux (logs) les
bases de données qu'il utilise. Pour votre propre serveur, définissez `redis_host`, et `redis_auth` s'il
nécessite un mot de passe ; le point d'entrée (entrypoint) intègre le mot de passe dans les deux adresses. Sans Redis, le worker n'a pas de file d'attente : les e-mails, les webhooks et les autres tâches d'arrière-plan ne s'exécutent pas, et le journal de démarrage (start log) l'indique. Laissez cette option activée.

#### Étape 1 — Configurer {#step-1--configure-12}

Il s'agit des valeurs par défaut, il n'y a donc rien à modifier :

```hcl
enable_redis = true
redis_host   = ""        # empty: the NFS VM's Redis (needs enable_nfs = true)
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Rien à appliquer sur un site utilisant les valeurs par défaut. Sur un site où Redis était désactivé, **Update** redémarre le pod (Recreate) avec les variables Redis (environ 5 minutes).

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo REDIS=$REDIS_HOST:$REDIS_PORT NFS=$NFS_SERVER_IP FIRST_DATABASE=$RAD_REDIS_DATABASE'   # REDIS host = NFS IP
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=300 | grep -i -E "Redis: |no Redis|Connected to redis|celery@.*ready|Cannot connect"
# Redis: … cache in database <n>, … queue in database <n+1>
```

#### Pour aller plus loin {#explore-further-12}

- Configurez `enable_redis = true` avec `redis_host = ""` et `enable_nfs = false` : le plan échoue — l'hôte
  Redis par défaut **est** le serveur NFS.
- Pointez `redis_host` vers votre propre instance Memorystore pour doter ce Saleor d'un Redis dédié.

#### Points de vigilance {#watch-out-for-12}

- Le changement de serveur Redis bascule Saleor vers une file d'attente vide : les tâches en attente sur l'ancien serveur ne sont pas transférées. Effectuez cette opération pendant une période calme.
- `enable_redis = false` laisse Saleor sans file d'attente (voir ci-dessus). Le plan ne le refuse pas.
- Les clés présentes sur le Redis partagé persistent après un destroy (la VM NFS conserve un instantané RDB).

#### Rétablir {#revert-12}

```hcl
enable_redis = true
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** découvrir les extensions PostgreSQL utilisées par Saleor, identifier quels paramètres de base de données sont inactifs, exposer la connexion sous des noms de variables d'environnement supplémentaires, et effectuer une rotation du mot de passe sans perturber Saleor.

**Ce que vous allez faire :** lire les extensions de Saleor depuis la base de données · ajouter des alias `DB_*` · activer la rotation automatique et exécuter un cycle complet de rotation.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Longueur du mot de passe généré (16 à 64 caractères). **Modifier cette valeur sur un déploiement en cours rompt l'authentification à la base de données** tant que le job `db-create` n'est pas réexécuté. |
| `db_password_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire contenant le mot de passe de la base de données. |
| `enable_mysql_plugins` | `false` | Yes | Active l'installation automatique des plugins et composants MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL (par ex. false). |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer (par ex. ['audit_log', 'validate_password']). Plugins courants : validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job automatisé de rotation des mots de passe de base de données. Lorsqu'il est activé, le mot de passe de la base de données fait l'objet d'une rotation selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer la charge de travail (workload) pour récupérer la nouvelle valeur du secret. Permet à la réplication Secret Manager de se terminer avant que l'application ne se reconnecte (par ex. 90). |
| `database_type` | `"POSTGRES"` | **No** | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou des versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (par ex. 'MYSQL' ou 'POSTGRES') |
| `application_database_name` | `"gkeapp"` | Yes | Nom de la base de données de l'application. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des underscores (1 à 63 caractères). Le nom réel de la base de données inclut l'ID du tenant et l'ID du déploiement pour garantir l'unicité (par ex. "gkeapp"). REMARQUE : cette valeur ne sert PAS à nommer la base de données. Les deux socles déduisent le nom réel de la base de données à partir du NOM DU SERVICE uniquement (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INACTIF : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"gkeapp"` | Yes | Utilisateur de la base de données de l'application. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des underscores (1 à 32 caractères). L'utilisateur réel de la base de données inclut l'ID du tenant et l'ID du déploiement pour garantir l'unicité (par ex. "gkeapp"). REMARQUE : cette valeur ne sert PAS à nommer l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel à partir du NOM DU SERVICE uniquement (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INACTIF : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation automatique des extensions PostgreSQL. Applicable uniquement lors de l'utilisation de bases de données PostgreSQL (par ex. false). |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer (par ex. ['postgis', 'uuid-ossp', 'pg_trgm']). Extensions courantes : postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire contenant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire contenant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire contenant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire contenant l'utilisateur de la base de données. |

**Notes spécifiques à Saleor.**

- **Les extensions sont déjà activées.** La configuration de Saleor active `enable_postgres_extensions` et
  demande `pg_trgm`, `unaccent`, `hstore` et `citext`, quelles que soient les valeurs par défaut de ce
  groupe (`false`, `[]`). Une liste `postgres_extensions` non vide **remplace** cette liste au lieu
  de s'y ajouter ; les extensions déjà installées le restent, mais un nouveau déploiement n'obtiendrait
  que les vôtres. Laissez ce champ vide.
- `application_database_name` et `application_database_user` (valeurs par défaut `gkeapp`, copiées à partir de l'exemple du
  socle) ne sont **pas utilisées pour le nommage** : la base de données et l'utilisateur sont toujours
  nommés d'après le service, et le point d'entrée (entrypoint) de Saleor construit `DATABASE_URL` à partir de
  `DB_NAME`/`DB_USER` injectés.
- Saleor s'exécute exclusivement sur PostgreSQL. **Ne modifiez pas `database_type`** ; `enable_mysql_plugins` et
  `mysql_plugins` ne s'appliquent pas.
- Saleor n'a pas besoin des alias `DB_*` ; ceux ci-dessous servent uniquement à illustrer le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
application_database_name      = "labgkedb"          # set to prove it is inert
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "SALEOR_DB_HOST_ALIAS"
db_port_env_var_name           = "SALEOR_DB_PORT_ALIAS"
db_user_env_var_name           = "SALEOR_DB_USER_ALIAS"
db_password_env_var_name       = "SALEOR_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "SALEOR_DB_NAME_ALIAS"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

Crée le job de rotation `<service>-pw-rotator` et le déclencheur Eventarc `<service>-pw-rot-trigger`, et redémarre Saleor
avec les variables d'environnement d'alias (Recreate). 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Extensions, read through Django's own connection (DATABASE_URL copied from the server process)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c '
  export DATABASE_URL=$(tr "\0" "\n" < /proc/1/environ | sed -n "s/^DATABASE_URL=//p")
  python3 manage.py shell -c "from django.db import connection; c=connection.cursor(); c.execute(\"select extname from pg_extension order by 1\"); print([r[0] for r in c.fetchall()])"'
# includes citext, hstore, pg_trgm, unaccent
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$SALEOR_DB_HOST_ALIAS $DB_NAME=$SALEOR_DB_NAME_ALIAS $DB_USER=$SALEOR_DB_USER_ALIAS"'
# application_database_name created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

À présent, exécutez un cycle complet de rotation :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -X POST "$URL/graphql/" -H 'Content-Type: application/json' \
  -d '{"query":"{ shop { name } }"}'; echo                                    # answers with the NEW password
```

Le point d'entrée (entrypoint) de Saleor reconstruit `DATABASE_URL` à partir de `DB_PASSWORD` à chaque démarrage ; par conséquent, après le redémarrage, Saleor se connecte avec le mot de passe ayant fait l'objet de la rotation. Le tableau de bord (Dashboard) ne contient aucun identifiant de base de données et ne nécessite aucun redémarrage.

#### Pour aller plus loin {#explore-further-13}

- Essayez `postgres_extensions = ["not_a_real_ext"]` et lisez les journaux (logs) du job d'extensions pour observer un échec clairement rapporté, puis revenez immédiatement à `[]`, car cette liste remplace celle de Saleor.

#### Points de vigilance {#watch-out-for-13}

- **Redémarrage après une rotation.** Le pod en cours d'exécution — y compris son worker Celery en arrière-plan — conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions à la base de données émanant de ce pod risquent d'échouer tant qu'il n'a pas redémarré.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté. La rotation (décrite ci-dessus) est la méthode recommandée pour modifier le mot de passe.
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle applicable au moment du plan),
  et Saleor ne peut pas fonctionner sans PostgreSQL.

#### Rétablir {#revert-13}

`application_database_name = "gkeapp"`, `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), les cinq instances de `db_*_env_var_name` ramenées à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning et la rétention du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir quel fichier une restauration lit.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare une sauvegarde d'exemple pour Saleor.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planning Cron pour les sauvegardes automatiques de la base de données et de NFS (par ex., '0 2 * * *' pour tous les jours à 2 h). Laissez vide pour désactiver les sauvegardes planifiées. |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **No** | Active l'importation automatique de la sauvegarde de la base de données lors du déploiement. Le fichier est lu depuis le bucket de sauvegardes. (par ex., false) |
| `backup_source` | `"gcs"` | Yes | Laissez à `gcs` : sur GKE, l'importation ne lit que le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip' ou 'auto'. Le format 'auto' le détecte à partir de l'extension du fichier. (par ex., 'sql' ou 'tar') |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

L'importation lit `backup_file`, un nom de fichier simple dans `gs://gcs-$SERVICE-backups/` (par défaut
`backup.sql`), donc `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/backup.sql`.
Rien ne prépare ce fichier pour Saleor ; consultez la section *Explore further*. La sauvegarde couvre la base de données et les
buckets du module (`backup_include_buckets`, activé par défaut), de sorte que les images produits du bucket `media`
sont copiées dans `files/` du bucket de sauvegardes. Un dump seul ne les contient pas.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-14}

- Téléchargez l'export que vous venez de réaliser (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu.
- **Restauration via le module (non exécutée sur ce module).** Téléchargez un dump PostgreSQL en tant que
  `gs://gcs-$SERVICE-backups/backup.sql`, définissez `enable_backup_import = true` (avec
  `backup_source = "gcs"`, `backup_format = "sql"`) et appliquez, puis remettez-le à `false`. Une restauration
  ne s'effectue que dans une base de données sans tables, utilisez-la donc sur un nouveau site.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-14}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-14}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application lors du déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre d'exécution.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Active l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Utile pour injecter des données initiales (seeding), créer des schémas supplémentaires ou exécuter du DDL personnalisé. (par ex., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://, par ex., 'my-bucket'). Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL (par ex., 'scripts/init/'). Les scripts seront exécutés par ordre alphabétique. Nommez les scripts avec des préfixes numériques pour définir l'ordre (par ex., 001_schema.sql, 002_data.sql). par ex., 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. Activez cette option pour les scripts qui nécessitent des privilèges élevés (par ex., création d'utilisateurs, installation d'extensions). (par ex., false) |

#### Étape 1 — Configurer {#step-1--configure-15}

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

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-15}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent à quel moment le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait que le Job ne trouve rien.

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel l'API Saleor s'exécute déjà, constater que le Dashboard ne se trouve pas derrière lui et contrôler l'adresse IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par le socle · éventuellement déplacer l'API vers votre propre domaine · voir l'adresse distincte du Dashboard · comprendre l'effet du renommage de l'IP statique.
**Temps :** 30 min · **Coût :** un équilibreur de charge applicatif externe mondial (Application Load Balancer) et une IP statique mondiale — déjà inclus dans le socle · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds et aux pods GKE. Utilisés pour cibler les règles de pare-feu VPC. Le tag par défaut 'nfsserver' est requis pour la connectivité NFS lorsque enable_nfs est à true. Ajoutez des tags supplémentaires selon les besoins pour des règles de pare-feu personnalisées. (par ex., ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Définissez à true pour activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. Lorsque cette option est activée, une Gateway avec une IP statique est automatiquement provisionnée. (par ex., false) |
| `application_domains` | `[]` | **No** | Liste des domaines personnalisés pour l'application (par ex., ['app.example.com', 'www.example.com']). Si enable_custom_domain est à true et que cette liste est vide, un domaine nip.io basé sur l'IP statique générée automatiquement sera utilisé pour les tests. |
| `reserve_static_ip` | `true` | Yes | Réserve une IP externe statique pour une configuration de point de terminaison prévisible (true/false). Recommandé pour la production. |
| `static_ip_name` | `""` | **No** | Nom de l'IP statique réservée. Laissez vide pour qu'il soit généré automatiquement à partir du préfixe de la ressource. |
| `gateway_backend_stage` | `"dev"` | Yes | Étape Cloud Deploy vers laquelle la Gateway achemine le trafic ; ignoré sans Cloud Deploy. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Saleor : le socle s'exécute déjà derrière la Gateway** (Tâche 1, étape 3), les appliquer ne modifie donc rien. Utilisez ce lab pour inspecter la Gateway, puis soit déplacez l'API vers votre propre domaine (`application_domains = ["shop-api.example.com"]`, puis un enregistrement `A` pointant vers l'IP de la Gateway), soit, dans la section *Explore further*, désactivez-la.

**L'adresse `API_URL` du Dashboard suit celle de l'API.** Elle est définie sur `<service URL>/graphql/` lors de la création du déploiement du Dashboard, de sorte qu'après la modification de l'adresse publique de l'API, le Dashboard est mis à jour lors du même apply. *Non mesuré sur ce module.*

#### Étape 2 — Appliquer {#step-2--apply-16}

Uniquement si vous définissez un domaine : **Update** (avertissement : `enable_custom_domain` n'est pas update-safe). La Gateway `$PREFIX-gateway`, le HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP mondiale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health/

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health/"   # 200
kubectl get deploy "$DASHBOARD" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="API_URL")].value}{"\n"}'
# https://<a-b-c-d>.nip.io/graphql/
kubectl get svc "$DASHBOARD" -n "$NS"                                # TYPE LoadBalancer, its own EXTERNAL-IP
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et l'obtention du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module au cours de cette fenêtre. La Gateway a répondu 200 lors d'un test précédent.

#### Pour aller plus loin {#explore-further-16}

- **L'API n'a pas de seconde porte d'entrée, contrairement au Dashboard.** `kubectl get svc "$SERVICE" -n "$NS"` montre `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, le paramètre `LoadBalancer` de l'API est défini sur `ClusterIP`, de sorte que le trafic de l'API ne peut pas contourner IAP ou Cloud Armor. Le Service du Dashboard ne fait pas partie de la Gateway : il reste un équilibreur de charge L4 en HTTP simple (ou `LoadBalancer`, ou `ClusterIP` avec `service_type = "ClusterIP"`). Il ne sert que des fichiers statiques — chaque appel qu'il effectue est dirigé vers l'API via la Gateway — mais la page de connexion et le jeton qui y est saisi transitent en HTTP.
- **Désactivez la Gateway** avec `enable_custom_domain = false` : le Service de l'API devient un véritable `LoadBalancer` doté de sa propre IP, et l'adresse `API_URL` du Dashboard s'ajuste en conséquence sur `http://<ip>/graphql/`. C'est la configuration qu'a utilisée le test du 2026-09-09.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réattribue une adresse à la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle adresse d'API pour le Dashboard et chaque vitrine e-commerce.

#### Points de vigilance {#watch-out-for-16}

- La modification de l'adresse publique de l'API perturbe toutes les vitrines et applications configurées avec l'ancienne ; le Dashboard est mis à jour pour vous, mais pas les clients externes.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également l'adresse mais ne dispose pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Il s'agit de la configuration du socle. Si vous avez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP mondiale, un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`.
Supprimez tout enregistrement DNS que vous auriez créé.

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant quiconque d'accéder à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · observer une requête anonyme redirigée vers la connexion Google et la réussite d'une session de navigateur autorisée.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est déconseillée) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe ; les contrôles au plan du paramétrage de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour l'authentification et l'autorisation via la passerelle Kubernetes (Kubernetes Gateway). Nécessite que enable_custom_domain ou enable_cdn soit à true. IAP offre une sécurité de type Zero Trust avec une authentification Google, protégeant votre application avec un contrôle d'accès de niveau entreprise. (par ex., false) |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail des utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Les utilisateurs doivent posséder un compte Google. Les comptes de service peuvent être utilisés pour un accès automatisé. |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (par ex., ['group:engineering@example.com']). L'utilisation de groupes simplifie la gestion des accès. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque l'IAP est activé. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. Créez-le dans Google Cloud Console > APIs & Services > Credentials (APIs et services > Identifiants). |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est à true. Créez-le dans Google Cloud Console > APIs & Services > Credentials (APIs et services > Identifiants). |
| `iap_support_email` | `""` | Oui | Adresse e-mail de support affichée sur l'écran de consentement OAuth lorsque les utilisateurs sont redirigés pour s'authentifier via IAP. Requis lorsque enable_iap est à true. Doit être une adresse e-mail valide ou une adresse de groupe Google. (par ex., 'help@example.com') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client / le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle compagnon pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/graphql/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez au playground GraphQL de Saleor. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé par l'IAP.

#### Pour aller plus loin {#explore-further-17}

- **L'IAP protège l'API, pas le Dashboard, et il bloque les clients d'API qui ne peuvent pas se connecter.** Le Dashboard est servi depuis sa propre adresse en dehors de la Gateway et appelle l'API depuis le navigateur ; il n'a pas été mesuré sur ce module si ces appels passent par l'IAP. Les vitrines (storefronts), les webhooks des fournisseurs de paiement et les intégrations d'applications appellent l'API sans session Google et sont refusés. L'IAP ne convient qu'à un Saleor privé et interne.
- Essayez `enable_cdn = true` avec l'IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui ouvre également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/health/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application qui bloque les attaques courantes et limite le taux des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer les sondes SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la politique `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; blocage basé sur le taux de 500 req/min par IP à 2000 ; autorisation par défaut) et l'associe via `GCPBackendPolicy`. Active la Gateway. Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (contrôle au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour autoriser les plages IP de bureau ou de VPN pour un accès direct aux services ou à Cloud SQL. (par ex., ['203.0.113.0/24', '198.51.100.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Définir sur true pour activer Cloud CDN via GCPBackendPolicy pour une diffusion de contenu plus rapide à l'échelle mondiale. Configure automatiquement l'API Gateway avec les paramètres CDN. (par ex., false) |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_cloud_armor` n'est pas update-safe). Si la Gateway n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

Activez le CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-18}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health/"; done | sort | uniq -c`) — une fois que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor protège uniquement la Gateway, l'adresse L4 propre du Dashboard (lab 19) n'est donc pas protégée. Les requêtes GraphQL transportent leur requête dans un corps POST ; vérifiez que les règles du WAF ne bloquent pas les requêtes légitimes du Dashboard ou de la vitrine avant de vous y fier.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle de GKE, qui peut le réinitialiser lors de sa réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée. La Gateway reste, car `enable_custom_domain` est activé dans la configuration de base.

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** augmentation du volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement doit disposer du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et pour un projet niché dans un dossier, `organization_id` est requis. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsqu'il est défini sur true, l'accès aux API GCP est restreint aux requêtes provenant du périmètre VPC-SC configuré, ce qui empêche l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets nichés dans des dossiers ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/health/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé le service VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-19}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut interrompre simultanément la récupération d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-19}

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** (mettre à jour) sur la page des détails du déploiement ; une nouvelle image est compilée et les pods sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une courte interruption).

4. **Redémarrer les pods** pour intégrer des secrets pivotés ou une image redéployée :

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

6. **Relancer un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue de l'application elle-même plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   curl -s -X POST "$URL/graphql/" -H 'Content-Type: application/json' -d '{"query":"{ shop { name } }"}'; echo
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # uvicorn and the Celery worker
   kubectl logs -n "$NS" deploy/"$DASHBOARD" --tail=20           # the Dashboard's nginx
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="saleor"` pour l'API uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Surveillance (Monitoring) → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types de pannes observés lors du test de ce module groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son statut en effectuant un emprunt d'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture du statut échoue. Les versions antérieures considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde**, et non un dépassement de mémoire (qui indique `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code littéral 200 au niveau du pod (Tâche 2, étape 3).
- **La requête GraphQL renvoie une erreur de base de données alors que le pod est Ready :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot à froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan (plan) au lieu de s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en expose pas sur son formulaire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est d'aucune utilité ; fiez-vous à la réponse HTTP renvoyée par l'équilibreur de charge (LB).
- **Un paramètre a été appliqué mais rien n'a changé :** consultez la section *Watch out for* du lab — `application_display_name`, `additional_services`, `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle) et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Réexécutez **Update** sans modification ; lors des tests, la deuxième exécution a réussi à chaque fois.
- **Échec de la compilation ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que les labs thématiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** (Sécurité → Gestion des clés) si nécessaire |
| Lab 18 | Votre bucket SQL préparé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (API et services → Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; règle de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, vérifiez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Remarques spécifiques à Saleor pour les tâches 3 à 6 {#saleor-specific-notes-for-tasks-36}

- **Jour 2 — maintenez Redis actif.** Il héberge la file d'attente Celery (Lab 15) ; sans lui, les e-mails, les webhooks et
  les travaux planifiés ne s'exécutent pas.
- **Jour 2 — conservez un pod d'API.** Chaque pod exécute son propre planificateur Celery beat (Lab 4).
- **Mise à niveau de Saleor.** Épinglez `application_version` (Lab 3) ; cela déplace l'API et le Dashboard
  ensemble, et `db-migrate` applique les migrations de la nouvelle version avant que le nouveau pod ne serve les requêtes. Effectuez
  d'abord un export (Lab 17).
- **Les secrets de Saleor ne sont pas faits pour la rotation.** `SECRET_KEY` et `RSA_PRIVATE_KEY` signent les sessions et
  les jetons ; `DJANGO_SUPERUSER_PASSWORD` n'est lu que lors de la première création du superutilisateur, modifier
  le secret par la suite ne change donc pas le mot de passe de l'administrateur — modifiez-le dans le Dashboard.
- **Résolution des problèmes — pod Ready mais la passerelle renvoie 503.** Le chemin de vivacité ne répond plus par un
  200 littéral — vérifiez `liveness_probe` (Lab 10, conservez la barre oblique finale).
- **Résolution des problèmes — le pod n'atteint jamais l'état Ready.** Lisez d'abord les logs du pod ; le point d'entrée affiche l'utilisateur, l'étape
  du superutilisateur et le démarrage de Celery avant uvicorn. `OOMKilled` signifie que `container_resources` est trop
  petit pour uvicorn et Celery. Vérifiez que `db-migrate` s'est terminé : `kubectl logs -n "$NS"
  job/"$SERVICE"-db-migrate --all-containers | tail`.
- **Résolution des problèmes — le Dashboard se charge mais ne parvient pas à joindre l'API.** Vérifiez la variable `API_URL`
  du Dashboard (Lab 19) par rapport à `$URL/graphql/`, et assurez-vous que le certificat de la passerelle est `ACTIVE`.
- **Résolution des problèmes — le mot de passe administrateur est rejeté.** Voir la tâche 2, étape 4 : lisez l'étape du superutilisateur dans
  les logs du pod et redémarrez le pod. Si quelqu'un a changé le mot de passe dans le Dashboard, le secret contient toujours
  le premier.
- **Résolution des problèmes — les commandes, e-mails ou webhooks ne se déclenchent jamais.** Vérifiez Redis (Lab 15) et les lignes Celery
  dans les logs du pod.
- **Suppression.** La suppression du déploiement supprime la base de données et le bucket `media` contenant
  toutes les images de produits. Effectuez d'abord un export et copiez le bucket.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par exemple, « Saleor : un framework web Python de haut niveau qui encourage le développement rapide et la conception propre et pragmatique. Ce module déploie une application Saleor prête pour la production sur GKE Autopilot avec Cloud SQL (PostgreSQL), un stockage média GCS et l'intégration Secret Manager. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (par exemple, 'https://docs.radmodules.dev/docs/modules/Saleor_GKE') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifie les noms des modules dont dépend ce module, dans l'ordre où ils doivent être déployés. (par exemple, ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Table de correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation du déploiement) pour décider quels commutateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le parcours de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, en aucun cas une demande qu'une chaîne de dépendances automatisée devrait initier d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. (par exemple, ["GKE Autopilot", "Kubernetes Deployments", "Kubernetes Services", "Cloud Build", "Artifact Registry", "Cloud Storage", "GCS Fuse CSI Driver", "Cloud SQL", "Cloud SQL Auth Proxy", "Filestore (NFS)", "VPC Network", "Secret Manager", "Workload Identity", "Cloud IAM", "Cloud Logging", "Cloud Monitoring", "Uptime Checks"]). |
| `credit_cost` | `110` | **Non** | Spécifie le coût du module. (par exemple, 100) |
| `require_credit_purchases` | `false` | **Non** | Définir sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Définir sur true pour autoriser la mise à disposition de ce module auprès de tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Impose le déploiement du module Services_GCP avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs autorisés à afficher et déployer ce module, indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les requêtes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée (impersonation) lors de l'appel aux API GCP depuis des scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où le runner Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants du runner. (par exemple, 'deployer@my-project.iam.gserviceaccount.com') |
| `additional_services` | `[]` | **Non** | Services d'accompagnement supplémentaires déployés aux côtés de l'application. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service Terraform utilisé pour créer des ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) en créant un ServiceExport pour l'application. Permet de consommer le service à partir d'autres clusters GKE du même parc (fleet). Requiert l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection du cluster. Stratégie de choix du cluster cible. (par exemple, 'explicit', 'round-robin' ou 'primary') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Oui | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application, limitant le total des processeurs, de la mémoire et du nombre d'objets que l'application peut consommer. Empêche une charge de travail unique de monopoliser les ressources du cluster dans les environnements partagés. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes CPU autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes CPU. Utilisé uniquement lorsque enable_resource_quota est défini sur true. Accepte la notation des quantités de CPU Kubernetes. (par exemple, '4', '4000m') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Oui | Total des limites CPU autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limites CPU. Utilisé uniquement lorsque enable_resource_quota est défini sur true. Doit être supérieur ou égal à quota_cpu_requests. (par exemple, '8', '8000m') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes de mémoire. Utilisé uniquement lorsque enable_resource_quota est défini sur true. Accepte la notation des quantités de mémoire Kubernetes. (par exemple, '4Gi', '8192Mi') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limites de mémoire. Utilisé uniquement lorsque enable_resource_quota est défini sur true. Doit être supérieur ou égal à quota_memory_requests. (par exemple, '8Gi', '16384Mi') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de pods. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (par exemple, '20') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de services. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (par exemple, '10') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est à true et que workload_type est défini sur 'StatefulSet'. (par exemple, '5') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou pour utiliser l'instance intégrée créée par ce déploiement. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base de l'instance Cloud SQL intégrée créée lorsqu'aucune instance existante n'est trouvée. L'ID du déploiement est ajouté en suffixe pour garantir l'unicité entre les déploiements. (par exemple, 'app-sql') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par exemple, '10.201.0.0/24') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes TopologySpreadConstraints Kubernetes à la spécification du pod, répartissant les pods de manière équitable entre les zones de nœuds GKE. Améliore la disponibilité en évitant que tous les réplicas ne soient regroupés dans un seul domaine de défaillance. Recommandé pour les déploiements de production avec min_instance_count > 1. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie. Lorsque défini sur true, les pods sont rejetés avec 'DoNotSchedule' si la contrainte de répartition ne peut pas être satisfaite. Lorsque défini sur false, utilise 'ScheduleAnyway', permettant aux pods d'être placés même si la répartition est imparfaite. Utilisé uniquement lorsque enable_topology_spread est à true. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est à true et que Services_GCP n'a pas préconfiguré la politique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin vers le répertoire contenant les scripts d'initialisation et utilitaires. Pointe par défaut vers le répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer lors de la fourniture de scripts personnalisés depuis un module wrapper. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple situé dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `application_module` | `""` | Oui | Sélectionnez un module d'application préconfiguré pour une configuration automatique. Laissez vide ou à null pour une configuration manuelle. Lors de l'utilisation d'un module, l'image de conteneur, le port, le type de base de données, les limites de ressources et d'autres paramètres sont configurés automatiquement. Vous pouvez toujours remplacer n'importe quelle valeur de module en définissant explicitement la variable correspondante. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `description` | `"Create Saleor Database and User"` | Oui | Brève description de l'objectif du déploiement de Saleor. Alimente le champ de description de la charge de travail GKE et la documentation de la plateforme. (par exemple, 'Saleor Web Application on GKE Autopilot') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_name` | `"saleor"` | Oui | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL pour Saleor. Injecté dans Saleor en tant que variable d'environnement DATABASE_NAME. (par exemple, 'saleor', 'saleor_prod') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"saleor"` | Oui | Nom d'utilisateur de la base de données PostgreSQL créée pour Saleor. Injecté dans l'application Saleor en tant que variable d'environnement DATABASE_USER. (par exemple, 'saleor', 'saleor_svc') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur Saleor. Spécifiée en milli-cœurs (par exemple, '1000m' = 1 vCPU) ou en nombres entiers (par exemple, '2'). À augmenter pour les vues gourmandes en calcul, les tâches de fond ou une forte concurrence de requêtes. (par exemple, '1000m', '2000m') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur Saleor. Spécifiée en Mo (Mi) ou Go (Gi) (par exemple, '512Mi', '1Gi'). Les applications Saleor disposant de grands ensembles de données ou effectuant des requêtes intensives via l'ORM peuvent nécessiter 2 Go (Gi) ou plus. (par exemple, '1Gi', '2Gi') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur le temps d'exécution propre au job plus une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod.reflète la variable App_GKE pour satisfaire aux vérifications de conventions ; déclaré mais NON transmis par ce module, sa modification n'a donc aucun effet ici. Par défaut, une liste vide, ce qui génère exactement le même service que ce module produisait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **No** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps (wall-clock) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. Il s'agit également d'un budget unique partagé entre toutes les tentatives de retry définies par backoff_limit. Déclaré ici pour refléter le Socle (Foundation) ; main.tf ne le transmet pas, c'est donc la propre valeur par défaut d'App_GKE qui s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les équipes et apposer des labels d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Application Identity | Fixer la version de Saleor (API et Dashboard combinés) et identifier les champs d'identité ignorés par ce module |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle Saleor avec le HPA, comprendre pourquoi plusieurs pods dupliquent les tâches planifiées, et découvrir quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs sensibles vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce (grace period), et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance via un cycle écriture-redémarrage-lecture |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observability | Lire les sondes `/health/` de Saleor, comprendre pourquoi le chemin de vivacité doit renvoyer un code 200 littéral pour la Gateway, et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Enchaîner vos propres jobs après les actions `db-init` → `db-migrate` de Saleor, ajouter un CronJob planifié, et découvrir comment le Dashboard est configuré en tant que service compagnon |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Déplacer le montage NFS partagé sur lequel Saleor n'écrit pas, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi le NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec une CMEK |
| Lab 15 — Redis Cache | Identifier l'instance Redis qui héberge le cache de Saleor et la file d'attente Celery, déterminer quelles bases de données correspondantes appartiennent à ce site, et savoir quand utiliser votre propre instance |
| Lab 16 — Database Backend | Lire les extensions PostgreSQL de Saleor, identifier les paramètres de base de données inactifs, ajouter des alias de connexion et effectuer une rotation réelle des mots de passe |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'export de base de données, exécuter une sauvegarde à la demande, et identifier le fichier réellement lu lors d'une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données Saleor |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà l'API Saleor, constater que le Dashboard possède sa propre adresse, et contrôler l'IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'API Saleor avec IAP, et en mesurer l'impact sur le Dashboard et les vitrines (storefronts) |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor pour bloquer les injections SQL et les attaques XSS tout en appliquant une limitation de débit (rate-limiting), et comprendre le rôle exact de `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) |
