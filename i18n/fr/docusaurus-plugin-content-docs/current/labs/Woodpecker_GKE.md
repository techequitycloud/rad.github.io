---
title: "Woodpecker CI sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Woodpecker CI sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Woodpecker_GKE.md @ ce7fdd13 sha256:ca948dc94905 -->

# Woodpecker sur GKE Autopilot — Guide de lab {#woodpecker-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Woodpecker_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le build de l'image, Cloud SQL et le certificat de la Gateway ; l'enregistrement de Woodpecker auprès d'une forge et l'exécution d'un premier pipeline prennent 20 à 30 minutes de plus ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 8 à 9 heures.

Woodpecker CI est un moteur CI/CD léger et natif conteneur : un **serveur** qui héberge l'interface web et l'API et reçoit les webhooks de la forge, et un ou plusieurs **agents** qui exécutent chaque étape de pipeline dans son propre conteneur. Le module **Woodpecker CI on GKE Autopilot** exécute les deux dans **un seul conteneur** d'un Deployment à réplica unique sur le cluster GKE Autopilot partagé. Cloud Build crée une image personnalisée sur `woodpeckerci/woodpecker-server:<version>` qui intègre le binaire `woodpecker-agent` et un busybox statique (les images amont sont *distroless* et n'ont pas de shell) ; son point d'entrée compose `WOODPECKER_DATABASE_DATASOURCE` à partir des variables injectées `DB_*`, définit `WOODPECKER_HOST` à partir de l'URL du service de la plateforme, démarre l'agent en arrière-plan puis lance le serveur sur le port **8000**. L'agent utilise le **backend Kubernetes** de Woodpecker (`WOODPECKER_BACKEND=kubernetes`) : chaque étape du pipeline devient un pod que l'agent crée, surveille et supprime dans le propre espace de noms de l'application. C'est pourquoi le module ajoute un RBAC scopé à l'espace de noms `Role` et `RoleBinding` pour le compte de service Kubernetes du pod — c'est le seul module du catalogue à le faire — et c'est pourquoi il n'existe pas de variante Cloud Run : Cloud Run ne dispose pas d'API Kubernetes permettant de créer des pods.

Autour de cela : Cloud SQL pour PostgreSQL 15 via un sidecar Cloud SQL Auth Proxy (Woodpecker crée son propre schéma au premier démarrage), un `WOODPECKER_AGENT_SECRET` généré dans Secret Manager que l'agent et le serveur partagent, et une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Woodpecker **ne démarrera pas sans une forge** configurée. Le module intègre donc des paramètres Gitea/Forgejo fictifs (`forge_url`, `forge_client_id`, `forge_client_secret`) ; le serveur démarre avec ceux-ci, mais personne ne peut se connecter tant que vous ne l'avez pas pointé vers une véritable instance Gitea ou Forgejo disposant d'une application OAuth enregistrée. Il s'agit d'un wrapper léger : les éléments spécifiques à Woodpecker (l'image, son point d'entrée, le job `db-init`, les secrets de l'agent et du client de forge) proviennent de la configuration d'application Woodpecker partagée ; les objets RBAC et le second fournisseur Kubernetes dont ils ont besoin résident dans le module GKE lui-même ; tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab consiste à exploiter le **module GKE et la plateforme Google Cloud**, et non la syntaxe des pipelines de Woodpecker. C'est un ensemble de labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, puis connectez Woodpecker à une forge Gitea/Forgejo, connectez-vous et exécutez un pipeline pour observer l'agent créer un pod d'étape. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Ce module ne comporte pas de groupe 8, 9 ou 15 (les paramètres de budget de perturbation se trouvent dans le groupe 4, Redis ainsi que Cloud Armor dans le groupe 21).
- **Partie 3 — Exploitation, observabilité, dépannage, suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Woodpecker avec les valeurs par défaut, le connecter à une forge Gitea/Forgejo, exécuter un premier pipeline et retrouver chaque ressource créée | 45-60 min (+20-30 min de config de forge) | Base de référence | **Une instance Gitea/Forgejo et une application OAuth associée** (pour la connexion et les pipelines) |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les équipes et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et identifier les paramètres d'exécution qui ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence de secrets dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (indisponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une séquence écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage/vivacité/disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Exposer la connexion à la base de données de Woodpecker sous des noms de variables d'environnement supplémentaires, exécuter une véritable rotation de mot de passe et comprendre pourquoi le point d'entrée rend un redémarrage suffisant | 40 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor-cdn--redis-group-21) | 21 | Associer un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, comprendre ce que font et ne font pas les éléments `enable_cdn`, et observer ce qu'injectent les paramètres Redis | 35 min | Oui (règle Cloud Armor) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Woodpecker depuis la plateforme RAD, le connecter à un forge Gitea/Forgejo, vous connecter et localiser chaque ressource provisionnée dans le cluster et le projet.
- Lire l'attribution RBAC permettant à l'agent co-localisé de créer un pod par étape de pipeline, et observer son exécution.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant la charge de travail (workload), le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, la capacité Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- **Une instance Gitea ou Forgejo accessible** sur laquelle vous pouvez enregistrer une application OAuth — le module `Forgejo_GKE` de ce catalogue convient — et un dépôt à builder dessus. Sans cela, le déploiement démarre et répond à sa sonde de santé, mais personne ne peut se connecter et aucun pipeline ne peut s'exécuter (tâche 2, étapes 4 à 7). Le module configure uniquement le pilote Gitea (`WOODPECKER_GITEA = "true"`).
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise (la tâche 3 utilise également `python3` sur votre poste de travail) :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="woodpecker"         # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, KSA, RBAC Role)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Réexécutez le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

Le conteneur Woodpecker ne dispose **ni de `bash`, ni de `curl`, ni de `python3`** — seulement du busybox greffé — de sorte que les vérifications au sein du pod utilisent `sh`, `printenv` et `wget`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres nommés dans le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sécurisée ou non (Update-safe).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce drapeau affiche un avertissement avant toute modification, car celle-ci risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec un message d'erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifiez en lisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct : `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'unité de terminaison (endpoint), ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont mentionnés dans la section *Points de vigilance* de chaque lab). Une application réussie (verte) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Woodpecker (2 vCPU / 4 Go) et exactement un réplica (`min_instance_count = max_instance_count = 1`, et une vérification au moment du plan refuse `max_instance_count` au-dessus de 1) ; un **Deployment** avec un sidecar Cloud SQL Auth Proxy (`enable_cloudsql_volume = true`) devant une base de données PostgreSQL 15 ; pas de NFS ni de Redis (`enable_nfs = false`, `enable_redis = false`) ; une passerelle (Gateway) avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; deux secrets Secret Manager créés par la configuration de Woodpecker — `secret-<PREFIX>-woodpecker-agent-secret` (une valeur générée de 40 caractères) et `secret-<PREFIX>-woodpecker-forge-client-secret` (contenant le `forge_client_secret` de **remplacement**) — synchronisés dans l'espace de noms ; un `Role` et un `RoleBinding` nommés `<PREFIX>` au niveau de l'espace de noms ; ainsi que les buckets `gcs-<service>-data` (provenant de `storage_buckets`) et `gcs-<service>-backups`. Woodpecker lui-même n'utilise aucun bucket.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Woodpecker CI (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

   Vous pouvez laisser les paramètres de la forge (groupe 4) sur leurs valeurs de remplacement pour le premier déploiement : le nom d'hôte public dont Woodpecker a besoin pour la redirection OAuth n'est connu qu'une fois la passerelle créée.

2. La plateforme déploie d'abord Services_GCP si le projet ne le possède pas, puis construit l'image avec Cloud Build (`application_version = "latest"` est résolu vers l'argument de build épinglé `WOODPECKER_VERSION = v3.21.0`, car Woodpecker ne publie aucun tag `latest`), crée les secrets, l'espace de noms et les secrets Kubernetes synchronisés depuis Secret Manager, exécute le job `db-create` de la fondation et le job `db-init` du module (rôle, base de données, attribution de schéma et extension `uuid-ossp`), puis le Deployment, les objets RBAC `Role`/`RoleBinding` et la passerelle. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux. Le socle du 2026-08-12 a également connu un apply se terminant sur `Error: Unauthorized` de la part du fournisseur Kubernetes après une longue exécution, alors que l'application était déjà saine ; relancer **Update** à l'identique est la solution enregistrée.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get role,rolebinding -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod `2/2` (Woodpecker + `cloud-sql-proxy`), les jobs `$SERVICE-db-create` et `$SERVICE-db-init` `Complete`, un CronJob `$SERVICE-db-export`, un `Role` et un `RoleBinding` tous deux nommés `$PREFIX`, ainsi qu'une passerelle `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. La section **Outputs** du déploiement indique `service_url` ; vous pouvez également la déduire de l'adresse de la passerelle :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La passerelle est le seul point d'entrée public : lorsqu'elle est active, le service Woodpecker est créé en tant que `ClusterIP` bien que `service_type` prenne par défaut la valeur `LoadBalancer`, de sorte que rien ne peut contourner IAP (lab 20) ou Cloud Armor (lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisé comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région. |
| `project_id` | *(requis)* | **Non** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans la nomenclature des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) — la limite est fixée par la contrainte de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/healthz` est le chemin des sondes de démarrage et de vivacité (et donc de la sonde de disponibilité (readiness) et de la vérification de santé de la Gateway, qui nécessite un `200` littéral) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"     # 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"            # the web UI
   ```

   *`/healthz` renvoyant un 200 littéral et le Service répondant 200 ont été observés lors du baseline du 2026-08-12.* Il n'a pas été enregistré si `/` répond 200 ou une redirection.

   > Un certificat géré par Google flambant neuf et une Gateway peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8000:80`, puis `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8000/healthz`.

2. **Vérifiez ce qui a été transmis à Woodpecker** (noms uniquement pour les secrets) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in WOODPECKER_GITEA WOODPECKER_GITEA_URL WOODPECKER_GITEA_CLIENT WOODPECKER_ADMIN WOODPECKER_BACKEND WOODPECKER_BACKEND_K8S_NAMESPACE GKE_SERVICE_URL DB_HOST DB_NAME DB_USER; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(WOODPECKER_AGENT_SECRET|WOODPECKER_GITEA_SECRET|DB_PASSWORD)$"'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep cloud-entrypoint
   ```

   Attendu : `WOODPECKER_GITEA=true`, le paramètre fictif `http://forgejo.example.internal` et `placeholder-client-id`, `WOODPECKER_ADMIN=admin`, `WOODPECKER_BACKEND=kubernetes`, `WOODPECKER_BACKEND_K8S_NAMESPACE` égal à `$NS`, `DB_HOST=127.0.0.1`, ainsi que les trois noms de secrets présents. Le journal du point d'entrée affiche le `WOODPECKER_HOST` qu'il a dérivé de `GKE_SERVICE_URL`, l'espace de noms, et *Starting Woodpecker agent in the background…* — **notez la valeur `WOODPECKER_HOST`** : c'est elle que la redirection OAuth du forge doit correspondre.
   *Code uniquement — l'enregistrement de test ne liste pas l'environnement du pod.*

3. **Consultez les autorisations de l'agent.** L'agent s'exécute en tant que compte de service Kubernetes du pod, qu'App_GKE nomme d'après le préfixe du tenant (`$PREFIX`), et le module y lie le Role au niveau de l'espace de noms. Les règles proviennent du propre chart Helm de Woodpecker :

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.serviceAccountName}{"\n"}'   # $PREFIX
   kubectl get role "$PREFIX" -n "$NS" -o yaml | sed -n '/^rules:/,$p'
   # pods: watch create delete get list · pods/log: get · persistentvolumeclaims, services, secrets: create delete
   for v in "create pods" "delete pods" "get pods/log" "create secrets" "create deployments"; do
     printf '%-20s %s\n' "$v" "$(kubectl auth can-i $v -n "$NS" --as="system:serviceaccount:$NS:$PREFIX")"
   done
   # yes, yes, yes, yes, no   — namespace-scoped, and nothing beyond the chart's rules
   kubectl auth can-i create pods -n default --as="system:serviceaccount:$NS:$PREFIX"     # no
   ```

   *Code uniquement :* le commentaire du module consigne le nom du compte de service vérifié par rapport à un déploiement en direct ; les réponses `can-i` découlent des règles du Role.

4. **Enregistrez Woodpecker sur votre forge.** Sur l'instance Gitea/Forgejo, allez dans **Settings → Applications → Manage OAuth2 Applications**, créez une application avec l'URI de redirection `<WOODPECKER_HOST>/authorize` (la valeur de l'étape 2, normalement `$URL`), et copiez l'ID client et le secret.

5. **Pointez le déploiement vers celui-ci.** **Mettez à jour** le déploiement (Groupe 4) :

   ```hcl
   forge_url           = "https://<your-forge-host>"
   forge_client_id     = "<oauth-client-id>"
   forge_client_secret = "<oauth-client-secret>"     # stored in Secret Manager, never a plain env value
   admin_username      = "<your-forge-username>"    # gets Woodpecker admin rights at first sign-in
   ```

   Confirmez ensuite que les valeurs en clair ont bien été appliquées et que le secret reste une référence et non une valeur :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv WOODPECKER_GITEA_URL WOODPECKER_GITEA_CLIENT WOODPECKER_ADMIN'
   kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep GITEA_SECRET
   gcloud secrets versions list "secret-${PREFIX}-${APP}-forge-client-secret" --project="$PROJECT" --limit=2
   ```

   Les valeurs en clair modifient la spécification du pod, le pod est donc remplacé. Une nouvelle **version de secret** seule ne modifie pas la spécification : si la mise à jour n'a modifié que `forge_client_secret`, redémarrez le pod après environ deux minutes (l'intervalle de synchronisation de Secret Manager) avec `kubectl rollout restart "$WL" -n "$NS"`.

6. **Connectez-vous et exécutez un pipeline.** Ouvrez `$URL`, connectez-vous via le forge, activez un dépôt et poussez un commit contenant `.woodpecker.yml` :

   ```yaml
   steps:
     - name: hello
       image: alpine
       commands:
         - echo "hello from the Woodpecker GKE lab"
   ```

7. **Observez l'agent créer le pod de l'étape** — c'est ce qui prouve l'attribution RBAC et l'agent co-localisé, et pas seulement que le serveur a démarré :

   ```bash
   kubectl get pods -n "$NS" -w
   ```

   Un pod éphémère pour l'étape apparaît à côté de `$SERVICE-…`, s'exécute et est supprimé par l'agent ; le résultat s'affiche dans l'interface de Woodpecker. *Code uniquement — le baseline n'a pas exécuté de pipeline.*

   Il n'y a **pas de compte par défaut** : les comptes Woodpecker sont des comptes du forge, et l'utilisateur du forge nommé dans `admin_username` (par défaut `admin`) devient l'administrateur de Woodpecker lors de la première connexion — définissez-le sur votre propre nom d'utilisateur du forge, sinon toute personne possédant un compte du forge nommé `admin` obtiendra des droits d'administrateur.

8. **Voyez ce que le baseline a provisionné :**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # woodpecker, cloud-sql-proxy
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}" --format="value(name)"
   kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers | tail -5     # … DB Init complete.
   ```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir les canaux de notification, les alertes par défaut et le tableau de bord GKE apparaître · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs devant se voir accorder l'accès au projet Google Cloud et aux alertes de surveillance. (par ex. ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Yes | Paires clé-valeur de libellés appliquées à toutes les ressources. (par ex. &#123; env = "prod", team = "engineering" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Woodpecker CI - GKE Dashboard (…)` (le titre provient de `display_name`, Lab 3). Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié sur `App_GKE`, Groupe 2 ; non réexécuté sur Woodpecker.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/healthz" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent être des clés/valeurs en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressources GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La réversion supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est figé · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"woodpecker"` | **Non** | Identifiant interne de l'application. Doit être en minuscules, commencer par une lettre et ne pas contenir d'espaces (par exemple, « woodpecker », « woodpecker-prod »). |
| `display_name` | `"Woodpecker CI"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'UI de la plateforme (par exemple, « Woodpecker CI »). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application (par exemple, « Moteur CI/CD Woodpecker »). |
| `application_version` | `"latest"` | Oui | Tag d'image Woodpecker (ghcr.io/woodpecker-app/woodpecker-server + woodpecker-machine-learning, maintenus de concert). Woodpecker ne publie aucun tag « latest » — « latest » résout vers le tag « release » (stable) glissant (par exemple, « v3.0.2 »). |

#### Étape 1 — Configurer {#step-1--configure-1}

Ce wrapper nomme ses champs d'identité `display_name` et `description` ; les champs
`application_display_name` / `application_description` de la Foundation sont masqués ici et ne changent rien (voir
l'annexe). `display_name` atteint la Foundation par le biais de la configuration de Woodpecker et
devient le titre du tableau de bord de surveillance et la description de l'IP statique ; `description` est
uniquement de la documentation.

```hcl
display_name = "Lab Woodpecker"                      # shows up in the dashboard title
description  = "Woodpecker CI lab deployment"        # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucun changement de charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Woodpecker"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non rejoué sur Woodpecker.*

#### Explorer plus en détail {#explore-further-1}

- **Épinglage de version :** définissez `application_version = "v3.21.0"` (ou un autre tag `vX.Y.Z` publié).
  Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le tag :
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent
  `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est toujours
  tirée (pull). La valeur est passée au Dockerfile en tant que `WOODPECKER_VERSION`, ce qui sélectionne **à la fois**
  l'image du serveur et celle de l'agent, de sorte que les deux correspondent toujours ; `latest` est traduit en `v3.21.0`
  parce que Woodpecker ne publie aucun tag `latest`. *Code uniquement sur Woodpecker.*

#### Points de vigilance {#watch-out-for-1}

- Une modification de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Sans NFS (valeur par défaut), la stratégie de déploiement déduite est **RollingUpdate** : pendant un moment, un
  deuxième pod Woodpecker (serveur et agent) s'exécute à côté du premier sur la même base de données, ce que
  le module interdit par ailleurs (`max_instance_count` doit être 1). Pour arrêter d'abord l'ancien pod, définissez
  `deployment_strategy = "Recreate"` (Lab 6). *Code uniquement.*
- Ne changez jamais `application_name` sur un déploiement en cours d'exécution : chaque nom de ressource, la base de données
  et l'espace de noms en découlent.

#### Rétablir {#revert-1}

```hcl
display_name        = "Woodpecker CI"
description         = "<the module default — see variables.tf>"
application_version = "latest"     # only if you changed it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod Woodpecker, comprendre pourquoi il doit rester à un seul réplica, apprendre quels paramètres de runtime s'appliquent uniquement lors de la création de la charge de travail, et savoir ce que font les paramètres de la forge et du budget de perturbation (disruption budget) dans ce groupe.

**Vous allez :** voir le plan refuser un deuxième réplica · allonger le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille du pod et voir qu'il est remplacé · activer un PodDisruptionBudget · relire les paramètres de la forge depuis le pod.
**Durée :** 25 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous rétablissiez la configuration · **Prérequis / configuration externe :** une forge uniquement si vous modifiez les paramètres de la forge (tâche 2, étapes 4 à 5).

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Défini à true pour déployer l'infrastructure de l'application. Lorsqu'il est faux (false), seules les ressources partagées (secrets, stockage, IAM) sont créées. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le processeur/la mémoire est désactivé pour éviter les conflits. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplics de pods. Définissez sur 1 ou plus pour vous assurer que Woodpecker est toujours disponible (par exemple, 1). |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplics de pods. Doit être 1 (vérification au moment du plan) : chaque pod exécute un serveur et un agent colocalisés, et plus d'un serveur sur la même base de données n'est pas vérifié. *(La description de la variable elle-même parle d'une « médiathèque » et de NFS ; Woodpecker n'a ni l'un ni l'autre.)* |
| `timeout_seconds` | `300` | Oui | Délai d'attente de la requête en secondes (0-3600) (par exemple, 300). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy dans le pod GKE, permettant des connexions sécurisées par socket Unix vers Cloud SQL. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | Limite de processeur (CPU) pour chaque instance de conteneur (par exemple, '2000m' = 2 vCPU). |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire pour chaque instance de conteneur (par exemple, '4Gi'). |
| `container_port` | `8000` | Oui | Port TCP sur lequel le serveur Woodpecker écoute à l'intérieur du conteneur. Confirmé via `docker inspect` de la véritable image taguée v3 (par exemple, 8000). |
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget pour garantir une disponibilité minimale des pods lors de la maintenance des nœuds. |
| `pdb_min_available` | `1` | Oui | Nombre minimal de pods qui doivent rester disponibles pendant les perturbations. Utilisé uniquement lorsque enable_pod_disruption_budget est à true (par exemple, 1). |
| `forge_url` | `"http://forgejo.example.internal"` | Oui | URL de base de l'instance Gitea/Forgejo sur laquelle Woodpecker authentifie les déclencheurs de pipelines (WOODPECKER_GITEA_URL). Confirmé en direct : le serveur Woodpecker refuse de démarrer sans forge configurée. Pointez ceci vers une véritable instance Gitea/Forgejo (le Forgejo_GKE de ce catalogue fonctionne) et enregistrez-y une véritable application OAuth après le déploiement. |
| `forge_client_id` | `"placeholder-client-id"` | Oui | ID client de l'application OAuth enregistré sur l'instance Gitea/Forgejo (WOODPECKER_GITEA_CLIENT). Valeur par défaut indicative uniquement. |
| `forge_client_secret` | `"placeholder-client-secret"` | Oui | Secret client de l'application OAuth enregistré sur l'instance Gitea/Forgejo (WOODPECKER_GITEA_SECRET). Valeur par défaut indicative uniquement. |
| `admin_username` | `"admin"` | Oui | Nom(s) d'utilisateur de forge (séparés par des virgules) auxquels sont accordés les droits d'administrateur Woodpecker lors de la première connexion (WOODPECKER_ADMIN). |

**Pourquoi un seul réplica.** Chaque pod Woodpecker exécute un serveur **et** un agent. Un deuxième réplica
serait un deuxième serveur écrivant dans la même base de données sans coordination vérifiée, de sorte que
`validation.tf` refuse `max_instance_count` au-delà de 1 au moment du plan. Faites évoluer la capacité des pipelines via
l'agent à la place (ses propres paramètres, tels que `WOODPECKER_MAX_WORKFLOWS`, sont des
variables d'environnement Woodpecker que vous pouvez ajouter au Lab 5 — *code uniquement*), et non via les réplics.

**Ce qui atteint le pod.** `cpu_limit` et `memory_limit` sont les variables de dimensionnement en direct — la
configuration de Woodpecker construit les ressources du conteneur à partir de celles-ci (les requests ne sont pas définies, elles sont donc égales
aux limits). Le champ `container_resources` en forme de Foundation est masqué ici et **inerte** (annexe).
`timeout_seconds` est le délai d'attente du backend sur la règle de passerelle (Gateway policy). Les quatre variables de forge deviennent
`WOODPECKER_GITEA_URL`, `WOODPECKER_GITEA_CLIENT`, `WOODPECKER_GITEA_SECRET` (sous forme de référence
Secret Manager, créée uniquement tant que la valeur n'est pas vide) et `WOODPECKER_ADMIN` ; la tâche 2
les aborde. `enable_pod_disruption_budget` crée un PodDisruptionBudget nécessitant
`pdb_min_available` pods.

#### Étape 1 — Configurer {#step-1--configure-2}

Testez d'abord la protection, puis appliquez la modification réelle :

```hcl
max_instance_count = 2          # refused at plan: "max_instance_count must be 1. Each pod runs a co-located Woodpecker server + agent ..."
```

```hcl
max_instance_count           = 1
timeout_seconds              = 600       # LB backend timeout — long log streams
cpu_limit                    = "3000m"   # the pod is replaced with this size (see Verify)
memory_limit                 = "6Gi"
enable_pod_disruption_budget = true
pdb_min_available            = 1
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le délai d'attente du backend est mis à jour sur la règle de passerelle et un PodDisruptionBudget est
créé ; le pod est remplacé par la nouvelle taille. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get "$WL" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.template.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.template.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
kubectl get pdb -n "$NS"                                              # MIN AVAILABLE 1
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (`3` CPU / `6Gi` ; Autopilot peut arrondir une taille
vers le haut à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille. *La nouvelle taille est lue à partir du code
(`App_GKE/container_sizes.tf`) ; le reste est vérifié sur `App_GKE`, Groupe 4 ; non rejoué sur Woodpecker.*

**Le PDB avec un seul réplica.** `minAvailable: 1` sur un pod unique signifie qu'une éviction volontaire (un
vidage de nœud lors d'une mise à niveau Autopilot) est **bloquée** jusqu'à l'expiration du délai d'attente — elle protège un pipeline en cours d'exécution, au prix du retardement de la maintenance des nœuds. La configuration de base le désactive pour cette raison.

#### Explorer plus en détail {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) remplace le HPA par un
  VPA qui redimensionne le pod en le recréant — lisez sa recommandation avec
  `kubectl get vpa -n "$NS"` avant de lui faire confiance. *Code uniquement sur Woodpecker.*
- Les pods d'étape de pipeline sont des pods séparés que l'agent crée ; ils ne sont **pas** limités par
  `cpu_limit`/`memory_limit`, et Autopilot leur facture leurs propres requests.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un déploiement en cours d'exécution : apply vert, aucun diff, aucun changement.
- Sur Autopilot, vous payez pour les **requests**, qui sont égales aux limits ici : la configuration de base facture 2 vCPU / 4 Go 24h/24.
- `container_port` doit rester à 8000 (le port HTTP du serveur).
- Les espaces réservés (placeholders) de la forge permettent au serveur de démarrer ; ils ne le rendent pas utilisable. Laisser
  `admin_username = "admin"` confère les droits d'administrateur Woodpecker à quiconque possède le compte de forge
  `admin`.

#### Rétablir {#revert-2}

```hcl
timeout_seconds              = 300
cpu_limit                    = "2000m"
memory_limit                 = "4Gi"
enable_pod_disruption_budget = false
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objective :** Transmettre la configuration et les secrets au pod en toute sécurité — les valeurs en clair sous forme de variables d'environnement, les secrets de Secret Manager via la synchronisation Secret Manager de GKE, et les valeurs en clair d'apparence confidentielle déplacées automatiquement hors de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application Woodpecker sous forme de paires clé-valeur. (par ex., &#123;LOG_LEVEL='INFO', WEB_API_CORS_ALLOW_ORIGINS='*'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. (par ex., &#123;OPENAI_API_KEY='my-openai-key'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps en secondes à attendre après la création d'un secret avant de continuer. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. (par ex., '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglelez le réplica sur votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite, dans **Update** :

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

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod subit un retour arrière progressif (rolling). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/db / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/db
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation | head -1)
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer. *Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur Woodpecker.*

**Les propres paramètres de Woodpecker** sont de simples variables d'environnement `WOODPECKER_*`, ce groupe est donc également
l'endroit où vous affinez le produit : par exemple, `WOODPECKER_OPEN = "true"` permet à n'importe quel utilisateur de forge de s'inscrire,
`WOODPECKER_LOG_LEVEL = "debug"` remplace le paramètre `info` du module, et définir explicitement `WOODPECKER_HOST`
remplace la valeur que le point d'entrée déduit de l'URL du service (utile avec votre propre
domaine, Lab 19). Les valeurs que vous définissez ici sont fusionnées **après** celles du module, elles ont donc la priorité. *Code uniquement.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan (plan) ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner aucune valeur — il planifie uniquement des notifications.
- Les valeurs mises en rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.
- Ne remplacez pas `WOODPECKER_BACKEND`, `WOODPECKER_BACKEND_K8S_NAMESPACE` ou `WOODPECKER_AGENT_SECRET` : l'agent ne peut créer des pods que dans son propre espace de noms (c'est tout ce que le rôle autorise), et le serveur et l'agent doivent partager un même secret.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objective :** Définir la manière dont la charge de travail est exposée au sein du cluster et son mode de déploiement (rollout), et isoler l'espace de noms à l'aide d'une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un deuxième port de Service · basculer l'affinité de session · définir le délai de grâce (grace period) et le délai d'attente du déploiement (rollout timeout) · activer la segmentation réseau et prouver que l'application dessert toujours les requêtes et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDRs `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection de maillage de services Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). |
| `termination_grace_period_seconds` | `60` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. (par ex., 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, restreignant le trafic de pod à pod. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. (par ex., 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de déploiement. Laissez vide pour le générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et y restaurez une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session : 'ClientIP' pour acheminer les requêtes du même client vers le même pod, ou 'None' pour une répartition par tour de rôle (round-robin). |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par ex., 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du déploiement Kubernetes : 'RollingUpdate' (sans interruption de service, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

`extra_service_ports` est déclaré par ce module mais **n'est pas transmis** (Annexe), de sorte que
le deuxième port de Service du lab Socle ne s'applique pas ici.

```hcl
session_affinity                 = "None"        # spread requests across pods
termination_grace_period_seconds = 45
deployment_strategy              = "Recreate"    # stop the old pod before the new one starts
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour sur place, une NetworkPolicy est créée et la modification du modèle de pod déclenche un rollout. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type}{" "}{range .spec.ports[*]}{.name} {.port}->{.targetPort}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# ClusterIP (the Gateway owns the public address)  http 80->8000  None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic and the database still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"            # 200
kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --since=10m | tail -5   # proxy still accepting connections
```

La NetworkPolicy autorise explicitement le rééquilibreur de charge (load balancer) et les plages de sondes de santé (health checks), le trafic client sur
le port du conteneur, le DNS, HTTPS vers les API Google, ainsi que l'accès sortant (egress) vers l'IP privée réelle de Cloud SQL et vers
l'hôte Redis. *Vérifié sur `App_GKE` et `Odoo_GKE`, Groupe 6 ; non réexécuté sur Woodpecker.*

**Risque spécifique à Woodpecker (code uniquement).** La NetworkPolicy s'applique à chaque pod de l'espace de noms —
y compris les **pods d'étape de pipeline** créés par l'agent — et n'autorise que le trafic sortant listé ci-dessus.
Un pipeline qui clone à partir de votre forge, récupère des paquets ou pousse des images sur un port ou un hôte que la
politique ne couvre pas échouera au sein de l'étape, et l'agent lui-même doit toujours pouvoir joindre l'API
Kubernetes pour créer ces pods. Rien de tout cela n'a été mesuré sur Woodpecker : exécutez un pipeline
(tâche 2, étape 6) après avoir activé la segmentation, et effectuez un retour arrière en cas d'échec.

#### Pour aller plus loin {#explore-further-4}

- Laissez `deployment_strategy = null` et effectuez une augmentation de version : sans NFS, la stratégie déduite est
  `RollingUpdate`, de sorte qu'un second pod serveur+agent chevauche brièvement le premier.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ;
  le rôle RBAC propre au module et `WOODPECKER_BACKEND_K8S_NAMESPACE` suivent, de sorte que les pods d'étape s'exécutent
  également là-bas.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application — pour Woodpecker, cela inclut celui de chaque pipeline.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.
- La description de `deployment_strategy` indique que la variable n'est "pas référencée" ; elle l'est pourtant — `main.tf` la transmet au Socle.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
deployment_strategy              = null
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** attribuer à chaque réplica son propre disque persistant en convertissant la charge de travail en StatefulSet et prouver que les données survivent au remplacement d'un pod.

**Ce que vous allez faire :** convertir le Deployment en StatefulSet doté d'un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans recréer | Fonction |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Activer la revendication de volume persistant (Persistent Volume Claim) pour le StatefulSet. Utilisé uniquement lorsque workload_type est défini sur 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (ex. : '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. (ex. : '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Laissez à null pour utiliser la classe par défaut du cluster. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Créer un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. |
| `stateful_pod_management_policy` | `null` | Yes | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. Utilisez 'OrderedReady' pour démarrer et arrêter les pods de manière séquentielle. Utilisez 'Parallel' pour démarrer tous les pods simultanément. Vaut 'OrderedReady' par défaut si la valeur est null. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour remplacer automatiquement les pods un par un. Utilisez 'OnDelete' pour mettre à jour les pods uniquement lors d'une suppression manuelle. Vaut 'RollingUpdate' par défaut si la valeur est null. |
| `stateful_fs_group` | `0` | Yes | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Kubernetes appliquera un chown sur le point de montage du PVC vers ce GID lors de l'attachement. Définissez sur 0 pour laisser fsGroup non défini. |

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable for the non-root app user
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas modifiables sans recréation. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; df -h /srv/appdata'   # the app user; a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"   # 200 — still serving
```

#### Pour aller plus loin {#explore-further-5}

- Avec NFS activé (Lab 13), essayez de définir `stateful_pvc_mount_path` égal à `nfs_mount_path` : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de même que les compagnons de taille/chemin s'ils sont absents.
- **Woodpecker conserve son état dans PostgreSQL**, ce lab démontre donc le mécanisme du socle plutôt qu'il ne résout un problème pour Woodpecker ; les espaces de travail des étapes sont des pods séparés et ne voient jamais ce disque. Un second réplica est refusé par le module (Lab 4).

*Vérifié sur `App_GKE` et `Odoo_GKE`, Groupe 7 ; non rejoué sur Woodpecker.*

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans rien modifier.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans modification du plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est restreint sur les projets de lab ; passer à l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). Le changement a généralement bien eu lieu : relancez **Update** sans modifier les valeurs, l'opération se termine.

#### Revenir en arrière {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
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

### Lab 10 — Observabilité (Group 10) {#lab-10--observability-group-10}

> **Objectif :** ajuster les sondes qui déterminent quand un pod est démarré, vivant (liveness) et prêt (readiness), et ajouter une surveillance synthétique et basée sur des métriques.

**Ce que vous allez faire :** définir les minutages des sondes et les observer sur le pod en cours d'exécution · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions du test de disponibilité) · **Prérequis / configuration externe :** l'élément `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans recréer | Fonction |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Yes | **Sans effet ici** — transmis, mais App_GKE récupère ses sondes depuis la configuration de Woodpecker, qui lit `liveness_probe` (Groupe 14). Configuration de la sonde de vivacité Kubernetes. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Yes | **Sans effet ici** — la sonde de démarrage active est `startup_probe` (Groupe 14). Configuration de la sonde de démarrage Kubernetes. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité. Exemple : &#123; enabled = true, path = "/healthz", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (valeur par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quelles variables de sonde sont actives.** Ce module comporte deux paires. La paire du Groupe 10
(`health_check_config`, `startup_probe_config`) est transmise au socle mais ignorée : App_GKE
lit les sondes depuis la configuration de l'application, et la configuration de Woodpecker les alimente
à partir de la paire du **Groupe 14**, `liveness_probe` et `startup_probe`. `liveness_probe` pilote les
sondes de vivacité et de disponibilité (readiness) **ainsi que** la passerelle (Gateway) `HealthCheckPolicy`. Modifiez ces deux-là — sur le
formulaire, elles se trouvent dans le Groupe 14 (Cloud Storage) et non ici.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
startup_probe = {                 # Group 14 on the form
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"
  initial_delay_seconds = 10
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 30      # up to ~5 min for the first schema creation
}
liveness_probe = {                # Group 14 on the form
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"   # must return a literal 200
  initial_delay_seconds = 30
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/healthz"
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

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le modèle de pod est modifié (un déploiement progressif ou rollout), le HealthCheckPolicy est mis à jour, et un test de disponibilité ainsi qu'une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 30, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 10, timeoutSeconds 5, periodSeconds 10, failureThreshold 30
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'   # requestPath /healthz

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /healthz   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_GKE`, Groupe 10. Sur Woodpecker, la
référence du 2026-08-12 a enregistré `/healthz` renvoyant littéralement un code 200 au niveau de la sonde ; les modifications de minutage ci-dessus n'ont pas été rejouées.*

**Prouver que la paire du Groupe 10 est sans effet :** définissez `health_check_config = { enabled = true, path = "/nope" }`
et appliquez. Les sondes sur le pod affichent toujours `/healthz` et le pod continue de répondre. *Code uniquement.*

Le test de disponibilité peut être laissé actif sans risque pour Woodpecker, contrairement à ce que met en garde le guide concernant les services à mise à l'échelle à zéro : sur GKE, le pod ne descend jamais à zéro (le plancher du HPA est à 1), le test ne peut donc pas être ce qui le maintient chaud.

#### Pour aller plus loin {#explore-further-6}

- Provoquez intentionnellement une panne de la sonde active (`liveness_probe.path = "/nope"`) : l'application renvoie une erreur 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds` secondes, et `kubectl get pods` montre l'augmentation des redémarrages — chaque redémarrage tuant également l'agent en arrière-plan ainsi que toute étape de pipeline qu'il surveillait. Rétablissez la configuration rapidement.

#### Points de vigilance {#watch-out-for-6}

- Un test de disponibilité n'est créé que lorsque l'point de terminaison (endpoint) dispose d'un hôte public stable ; la passerelle (Gateway) de référence sur un hôte `nip.io` remplit cette condition.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie un code 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la passerelle, qui exige un code 200 littéral.

#### Revenir en arrière {#revert-6}

```hcl
startup_probe       = { enabled = true, path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
liveness_probe      = { enabled = true, path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/healthz" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec un remplacement à l'identique de la valeur par défaut `db-init`) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation (par ex. configuration de base de données). Woodpecker exécute ses propres migrations au démarrage ; utilisez ceci pour des tâches supplémentaires. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs init s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Liste des CronJobs à déployer. |
| `additional_services` | `[]` | **Non** | Liste des services Kubernetes supplémentaires à déployer aux côtés de Woodpecker (par ex. l'interface web Woodpecker). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Woodpecker_Common/scripts/db-init.sh"   # resolved relative to App_GKE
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

**Mise à jour**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (elle gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60'
# <!DOCTYPE html>...
```

*Vérifié sur `Odoo_GKE` et `App_GKE`, Groupe 11. Sur Woodpecker, la référence du 2026-08-12 a enregistré la création d'un CronJob du Groupe 11 (suspendu) ; la chaîne et le service auxiliaire n'ont pas été réexécutés.*

**Job par défaut de Woodpecker.** Sans votre liste, le module fournit un job d'init, `db-init`
(`postgres:15-alpine`, `max_retries = 3`) : il crée le rôle et la base de données, accorde le schéma et
installe `uuid-ossp`. Woodpecker crée ses propres tables au premier démarrage, il n'y a donc pas de
job de migration. Un chemin dans `script_path` est résolu par rapport au module App_GKE, d'où le format
`../Woodpecker_Common/...` ci-dessus — un simple `scripts/db-init.sh` récupérerait le
script d'exemple du socle à la place. *Code uniquement.*

#### Pour aller plus loin {#explore-further-7}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez l'apply (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende l'**achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-7}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans changement laisse les jobs terminés tranquilles.
- Les pods auxiliaires sont facturés comme n'importe quel pod.
- N'utilisez pas `additional_services` pour un second agent Woodpecker : les Deployments auxiliaires s'exécutent sous le compte de service par défaut de l'espace de noms, que le rôle RBAC du module ne couvre pas — c'est pourquoi l'agent est colocalisé dans le conteneur principal.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Revenir en arrière {#revert-7}

```hcl
initialization_jobs = []        # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, voir ce qu'il fait et ne fait pas, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster et la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer le déclencheur (trigger) Cloud Build automatisé pour la CI/CD. |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée. (par ex. 'https://github.com/username/repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. (par ex. '12345678') |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline de CI/CD automatisé. |
| `enable_cloud_deploy` | `false` | **Non** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les contrôle et que la politique du projet exige des attestations. Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est masqué et n'est pas transmis par ce module, de sorte que la valeur par défaut du socle
`ALWAYS_ALLOW` (chaque image s'exécute) s'applique toujours lorsque Services_GCP n'a pas
déjà configuré la politique.

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour** (le formulaire avertit : non modifiable sans risque). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations et que le cluster contrôle les images ; les deux sont configurés dans `Services_GCP`. Ensuite, chaque pod du cluster — y compris les pods auxiliaires `additional_services` et **chaque pod d'étape de pipeline** créé par Woodpecker (`alpine`, `golang`, ou les noms que vous attribuez via `.woodpecker.yml`) — est soumis à la même politique. *Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Woodpecker.*

#### Procédure de CI/CD (en lecture seule sauf si vous disposez d'un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → Historique (History)** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-8}

- Une politique de projet `REQUIRE_ATTESTATION` (définie en dehors de ce module) bloquerait chaque image sans attestation — y compris les images d'étape de Woodpecker, ce qui arrêterait l'exécution des pipelines. Vérifiez `kubectl get events -n "$NS"` pour trouver les refus `image policy webhook` si les étapes ne démarrent jamais.
- Le déclencheur de CI/CD compile **l'image de ce module** à partir d'un dépôt GitHub ; cela n'a rien à voir avec les pipelines que Woodpecker exécute lui-même depuis votre forge Gitea/Forgejo.

#### Points de vigilance {#watch-out-for-8}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Revenir en arrière {#revert-8}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé dans le pod, prouver que les fichiers survivent au remplacement d'un pod et comprendre que Woodpecker lui-même n'en a pas besoin.

**Vous allez :** activer le NFS sur un chemin de votre choix · écrire, redémarrer, lire · voir la stratégie de déploiement changer pour passer à Recreate.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Monte le NFS partagé de la plateforme dans le pod sur nfs_mount_path. Woodpecker CI ne possède pas de bibliothèque de médias/photos et n'utilise pas cette fonctionnalité (confirmé par entrypoint.sh, qui ne référence jamais de montage NFS). Désactivé par défaut ; non requis pour un déploiement standard. |
| `nfs_mount_path` | `"/usr/src/app/upload"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. *(La description de la variable désigne ceci comme "l'emplacement de la médiathèque de Woodpecker (WOODPECKER_MEDIA_LOCATION)" ; Woodpecker ne dispose pas d'un tel paramètre – le chemin par défaut et le texte ont été copiés d'un autre module.)* |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour découvrir automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # any path the app does not already use
nfs_volume_name = "lab-nfs-vol"
```

`job_active_deadline_seconds` appartient à ce groupe dans le lab Foundation, mais est masqué et n'est pas transmis par ce module (Annexe).

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Le modèle de pod est modifié et le pod est recréé (stratégie Recreate). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'      # Recreate (inferred: NFS is mounted)

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # NFS set, REDIS empty (enable_redis = false)
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-9}

- *Vérifié sur `Odoo_GKE` et `App_GKE`, Groupe 13 ; non réexécuté sur Woodpecker.*
- **Woodpecker n'écrit rien sur le partage.** Son état réside dans PostgreSQL et chaque étape de pipeline s'exécute dans son propre pod, qui ne reçoit pas ce montage. Le module laisse donc le NFS désactivé pour cette raison ; l'activer procure un partage et un déploiement en mode Recreate, rien de plus.
- Définissez `enable_nfs = false` alors que `enable_redis = true` est actif et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS.

#### Points de vigilance {#watch-out-for-9}

- Montez le partage là où l'application **écrit réellement**. Un montage sur un mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture-redémarrage-lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez plutôt un disque par pod (Lab 7) pour ces cas-là.

#### Rétablir {#revert-9}

```hcl
enable_nfs      = false
nfs_mount_path  = "/usr/src/app/upload"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versionnement activé · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le chiffrement CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage dans un bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à créer. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) KMS CMEK et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement au repos des images de conteneurs avec une clé gérée par le client. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement d'Artifact Registry les images de conteneurs sans tag.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, conformément à Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, conformément à Services_GCP. |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) pour Woodpecker. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité pour Woodpecker. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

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
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by the image's non-root `woodpecker` user — read its ids first:
  #   kubectl exec -n "$NS" "$WL" -c "$APP" -- id
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas protégés contre les mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir à l'intérieur du conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE` et `Odoo_GKE`, Groupe 14 ; non réexécuté sur Woodpecker.* Woodpecker ne lit ni n'écrit dans aucun bucket par lui-même — le bucket `gcs-<service>-data` de la configuration de base provient du paramètre par défaut `storage_buckets` et reste vide.

#### Pour aller plus loin {#explore-further-10}

- Supprimez les options `uid`/`gid`/mode et réessayez d'écrire. Sur un Deployment, le montage appartiendra alors à root et le processus non root obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le paramètre fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre terminal (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et affichez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-10}

- `storage_buckets` n'est **pas** protégé contre les mises à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les durées de vie (TTL) du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être identique au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-10}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

**`startup_probe` et `liveness_probe` dans ce groupe** correspondent aux paramètres des sondes en direct du module, placés dans le Groupe 14 du formulaire bien qu'ils n'aient aucun rapport avec le stockage. Le Lab 10 les aborde en détail.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre comment Woodpecker accède à sa base de données PostgreSQL, exposer la connexion sous des noms de variables d'environnement supplémentaires et faire pivoter le mot de passe de la base de données sans perturber Woodpecker.

**Vous allez :** lire la chaîne de connexion composée par le point d'entrée · ajouter des alias `WP_DB_*` · activer la rotation automatique et exécuter un cycle de rotation complet.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16–64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données contient toujours l'ancienne, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `db_name` | `"woodpecker_db"` | Oui | **Inerte** : la base de données porte toujours le nom défini par `SERVICE` (le `DB_NAME` du socle). Nom de la base de données à créer dans l'instance Cloud SQL PostgreSQL (par ex. 'woodpecker_db'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"woodpecker_user"` | Oui | **Inerte** : l'utilisateur porte toujours le nom défini par `SERVICE` (le `DB_USER` du socle). Nom de l'utilisateur de base de données créé pour l'application Woodpecker (par ex. 'woodpecker_user'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation automatique des plugins MySQL. Uniquement applicable lors de l'utilisation de bases de données MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer l'application (par ex. 90). |
| `db_host_env_var_name` | `""` | Oui | Nom de variable supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable supplémentaire portant l'utilisateur de la base de données. |

**Comment Woodpecker se connecte.** Woodpecker utilise une seule DSN, `WOODPECKER_DATABASE_DATASOURCE`, et non
des champs distincts pour l'hôte, l'utilisateur et le mot de passe. Le point d'entrée la construit **à chaque démarrage du conteneur** à
partir des paramètres `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_HOST` et `DB_PORT` du socle, en encodant l'utilisateur
et le mot de passe pour l'URL. Sur GKE, `DB_HOST` correspond à `127.0.0.1` (le conteneur d'accompagnement proxy), il utilise donc
`postgres://…@127.0.0.1:5432/<db>?sslmode=disable` ; un chemin de socket ou une IP privée brute sélectionnerait
plutôt la forme socket ou `sslmode=require`. Le moteur de base de données est figé à PostgreSQL 15 par la
configuration de Woodpecker (`database_type` est masqué et n'est pas transmis), et la configuration
n'installe aucune extension au-delà de `uuid-ossp` que `db-init` crée.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "WP_DB_HOST_ALIAS"
db_port_env_var_name           = "WP_DB_PORT_ALIAS"
db_user_env_var_name           = "WP_DB_USER_ALIAS"
db_password_env_var_name       = "WP_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "WP_DB_NAME_ALIAS"
```

Woodpecker ne lit aucun des alias (ils existent pour les applications ayant des noms de variables non standard) ; cette
étape illustre donc uniquement le mécanisme.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`,
et redémarre Woodpecker avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
# The DSN is composed in the entrypoint, so it is not in the pod spec — only its inputs are
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c WOODPECKER_DATABASE_DATASOURCE   # 0
# Aliases equal the standard variables (no bash in this image — busybox sh)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$WP_DB_HOST_ALIAS $DB_NAME=$WP_DB_NAME_ALIAS $DB_USER=$WP_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

À présent, exécutez un cycle de rotation complet :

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

# Restart Woodpecker so the entrypoint rebuilds the DSN with the new password
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"                            # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --since=5m | grep -i -E "password authentication|database" | head
```

*Rotation vérifiée sur `Odoo_GKE`, Groupe 16 ; non
réexécutée sur Woodpecker.* Étant donné que la DSN est reconstruite à partir de l'environnement à chaque démarrage, un redémarrage
suffit à Woodpecker après une rotation. Connectez-vous ensuite une fois (tâche 2, étape 6) — une page nécessitant
la base de données constitue une meilleure preuve que le chemin de santé, dont la dépendance à la base de données n'a pas été mesurée.

#### Pour aller plus loin {#explore-further-11}

- Examinez ce que `db-init` a fait lors du premier déploiement : `kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers`.
- `printenv DB_NAME` à l'intérieur du pod affiche la vraie base de données nommée par le service — et non `db_name`.

#### Points de vigilance {#watch-out-for-11}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve la DSN qu'il a construite au démarrage ; une fois l'ancien
  mot de passe désactivé, les nouvelles connexions à la base de données provenant de ce pod échouent jusqu'à son redémarrage — et ce
  redémarrage red insère également l'agent, interrompant les pipelines en cours d'exécution.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans
  Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les
  connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit relancé. La rotation (ci-dessus) est la méthode
  recommandée pour modifier le mot de passe.
- `db_name` / `db_user` ne modifient rien ; la base de données et l'utilisateur portent toujours le nom du service.
- `enable_mysql_plugins` / `mysql_plugins` n'ont aucun effet : la base de données est PostgreSQL.

#### Rétablir {#revert-11}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste
valide), réinitialisez les cinq variables `db_*_env_var_name` à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Vous allez :** modifier la planification du CronJob de sauvegarde et sa durée de rétention · exécuter une exportation immédiate et retrouver le fichier dans le bucket de sauvegarde · comprendre les prérequis d'une restauration.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron pour les sauvegardes automatisées de la base de données et de NFS (par ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde (par ex. 7). |
| `enable_backup_import` | `false` | **Non** | Exécute le job d'importation `<SERVICE>-db-import`, restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment du plan). |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde (par ex. 'sql' ou 'tar'). |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un simple nom de fichier, et non un URI gs:// : le module construit lui-même l'URI. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est défini sur true (par ex. 'backup.sql', '2024-01-15-dump.sql.gz'). |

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

*Planification, rétention et exportation vérifiées sur `Odoo_GKE` et `App_GKE`, Groupe 17 ; non réexécutées sur Woodpecker.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde réalisée par ce module contient la base de données et, par conséquent, tout ce que Woodpecker conserve : utilisateurs, activations de dépôts, secrets et enregistrements de pipelines. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   démarre pas Woodpecker.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de Woodpecker :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Woodpecker ne gère aucun mot de passe en propre : les utilisateurs se connectent via votre forge Git. Le nouveau site possède une autre adresse, commencez donc par définir l'URI de redirection de l'application OAuth de la forge sur `<WOODPECKER_HOST>/authorize` du nouveau site. Connectez-vous ensuite avec un compte que l'ancien site possédait et vérifiez vos dépôts. Les webhooks des dépôts pointent toujours vers l'ancienne adresse.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Woodpecker.*

#### Pour aller plus loin {#explore-further-12}

- Téléchargez l'exportation (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-12}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-12}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce dernier.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://). |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Vérifié sur `Odoo_GKE`, groupe 18 ; non relancé sur Woodpecker.* Conservez des scripts pour vos propres tables : Woodpecker crée et migre son propre schéma au démarrage, et un script modifiant ses tables peut casser la mise à niveau suivante.

#### Pour aller plus loin {#explore-further-13}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque pour que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être exécutés à nouveau sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-13}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant l'update ; un préfixe manquant fait que le job ne trouve rien.

#### Rétablir {#revert-13}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre la passerelle (Gateway) par laquelle la configuration de base dessert déjà Woodpecker — un certificat `nip.io` sans configuration ou votre propre domaine —, contrôler son IP statique et maintenir l'URI de redirection OAuth de Woodpecker en phase avec l'adresse.

**Vous allez :** relire la configuration de la passerelle, du certificat et de la sonde de santé (readiness) créés par la base · déplacer Woodpecker vers votre propre domaine (optionnel) · comprendre l'effet du renommage de l'IP statique sur `WOODPECKER_HOST` et la forge.
**Temps :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | **Aucun effet :** App_GKE l'intègre dans un élément local que rien ne lit, et NFS fonctionne sans. Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration de domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. |
| `application_domains` | `[]` | **Non** | Liste de domaines personnalisés pour l'application. (par ex., ['woodpecker.example.com']) |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour une configuration de point de terminaison prévisible. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour générer automatiquement à partir du préfixe de ressource. |

#### Étape 1 — Configurer {#step-1--configure-14}

La configuration de base intègre déjà la passerelle (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), de sorte que la relecture à l'étape 3 fonctionne sans aucune modification. Pour déplacer
Woodpecker vers votre propre domaine :

```hcl
application_domains   = ["ci.example.com"]
environment_variables = { WOODPECKER_HOST = "https://ci.example.com" }   # Group 5 — see below
```

Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la passerelle, et modifiez l'URI de redirection de l'application OAuth sur votre forge en `https://ci.example.com/authorize`.
`WOODPECKER_HOST` est défini explicitement car, autrement, le point d'entrée le récupère depuis l'URL de service du socle (Foundation), et l'hôte porté par cette URL une fois qu'un domaine personnalisé est défini n'a pas été vérifié pour ce guide — lisez la ligne de log `[cloud-entrypoint] WOODPECKER_HOST:` après le redémarrage pour en être sûr.

#### Étape 2 — Appliquer {#step-2--apply-14}

Rien à appliquer pour la relecture. Avec votre propre domaine : **Update** (avertissement : `application_domains` n'est pas update-safe) ; un certificat pour le domaine est ajouté et le pod redémarre avec le nouveau `WOODPECKER_HOST`. ~10 minutes, puis jusqu'à une heure pour le certificat (il reste `PROVISIONING` tant que le DNS ne pointe pas vers la passerelle). La base a créé une IP globale `$SERVICE-gateway-ip`, une passerelle `$PREFIX-gateway`, un objet HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"    # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv GKE_SERVICE_URL       # the URL the entrypoint turns into WOODPECKER_HOST
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "WOODPECKER_HOST"
```

Une nouvelle passerelle peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *Vérifié sur `App_GKE`, groupe 19 ; la base Woodpecker s'est exécutée avec la passerelle activée.*

#### Pour aller plus loin {#explore-further-14}

- **Confirmer qu'il n'y a pas de seconde porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la passerelle est active, un paramètre `LoadBalancer` est configuré comme `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la passerelle, et une nouvelle est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la passerelle — évitez-le avec IAP ou Cloud Armor.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat, et par conséquent nouveau `WOODPECKER_HOST`. La connexion échoue alors tant que vous ne modifiez pas l'URI de redirection OAuth de la forge, et les webhooks que la forge a enregistrés pour vos repositories pointent vers l'ancien hôte. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag).

#### Points de vigilance {#watch-out-for-14}

- Désactiver la passerelle (`enable_custom_domain = false`) remplace l'adresse publique par une IP L4 régionale desservie en HTTP non chiffré, entraînant l'URI de redirection OAuth et les webhooks de Woodpecker avec elle. À éviter sur un déploiement utilisé par des personnes.
- Utilisez la forme en **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la passerelle.

#### Rétablir {#revert-14}

```hcl
enable_custom_domain  = true
application_domains   = []
environment_variables = {}
static_ip_name        = ""
network_tags          = ["nfsserver"]
```

Remettez l'URI de redirection OAuth de la forge à `$URL/authorize` et supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'un utilisateur n'accède à l'application.

**Vous allez :** créer un client OAuth · activer l'IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (elle l'est dans la baseline) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — la vérification au moment du plan de l'étape 2 s'active sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification via la Gateway Kubernetes. Nécessite que enable_custom_domain soit défini sur true. |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via l'IAP (par ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via l'IAP (par ex. ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID de client OAuth pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret de client OAuth pour l'IAP. Requis lorsque enable_iap est défini sur true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → Écran de consentement OAuth** (APIs & Services → OAuth consent screen) : configurez-le (type *Interne* si votre projet se trouve au sein d'une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs & Services → Identifiants → Créer des identifiants → ID client OAuth** (APIs & Services → Credentials → Create credentials → OAuth client ID), type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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
```

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — le propre contrôle `validation.tf` de ce module effectue cette vérification. Ce module ne possède pas de `iap_support_email`. Renseignez-les ensuite et effectuez un **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à la page de connexion de la forge Woodpecker. Un utilisateur ne figurant pas sur la liste voit s'afficher une page de refus d'accès IAP. *Vérifié sur `App_GKE`, Groupe 20 ; non réexécuté sur Woodpecker.*

#### Pour aller plus loin {#explore-further-15}

- Essayez d'activer `enable_cdn = true` avec l'IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-15}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui donne également accès aux autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- **L'IAP arrête également votre forge.** La forge appelle l'endpoint de webhook de Woodpecker sans identité Google. Par conséquent, avec l'IAP activé, les pushs ne déclenchent plus de pipelines, et le va-et-vient OAuth de la forge ne fonctionne que dans un navigateur qui a déjà passé l'IAP. N'utilisez l'IAP que si vous déclenchez les pipelines manuellement ou si la forge accède à Woodpecker d'une autre manière. *Code uniquement — non testé.*

#### Rétablir {#revert-15}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

Passer `curl` à `https://$HOST/` permet à nouveau d'obtenir un code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor, CDN et Redis (Group 21) {#lab-21--cloud-armor-cdn--redis-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant Woodpecker pour bloquer les attaques courantes et limiter le taux de requêtes des clients, observer le comportement de `enable_cdn` sur GKE, et découvrir ce que les paramètres Redis injectent — et pourquoi Woodpecker les ignore.

**Vous allez :** activer Cloud Armor · trouver la règle associée au service backend de la Gateway · voir les sondes d'injection SQL et XSS passer d'un code 200 à 403 · activer le CDN hors bande · activer Redis et lire les variables injectées.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels + par règle) · **Prérequis / configuration externe :** aucun.

Ce module place les paramètres Cloud Armor/CDN et les paramètres Redis dans le même groupe.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la règle `<SERVICE>-waf-policy` (injections SQL, XSS, LFI, RCE aux priorités 1000–1003 ; blocage basé sur le taux de 500 req/min par IP à la priorité 2000 ; autorisation par défaut) et l'associe via `GCPBackendPolicy`. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR autorisées à la priorité 100, en amont des règles WAF. Également utilisées comme niveau d'accès administrateur VPC-SC (Lab 22). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active uniquement le chemin de la Gateway. `GCPBackendPolicy` ne possède pas de champ CDN, le service backend conserve donc `enableCDN: false` jusqu'à ce que vous activiez le CDN vous-même. S'exclut mutuellement avec l'IAP. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`/`REDIS_PORT` (ainsi que `REDIS_URL` tant que `redis_auth` est vide). Woodpecker n'utilise pas Redis — aucun élément de son point d'entrée (entrypoint) ou de sa configuration ne lit ces valeurs. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'authentification n'est pas requise. Traité comme sensible. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
enable_redis       = true                   # Redis host defaults to the NFS VM ...
enable_nfs         = true                   # ... so NFS must be on (Group 13), or the plan fails
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (attention : `enable_cloud_armor` n'est pas modifiable en toute sécurité). La Gateway existe déjà dans la baseline, seuls la règle et la règle de backend changent donc ; les pods effectuent un redémarrage progressif (rolling update) pour les variables Redis et le montage NFS. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"
# securityPolicy: .../<SERVICE>-waf-policy   enableCDN: false

curl -s -o /dev/null -w "normal: %{http_code}\n" "$URL/healthz"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "$URL/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "$URL/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST:$REDIS_PORT URL=$REDIS_URL'
# REDIS_HOST equals NFS_SERVER_IP; REDIS_URL=redis://<nfs-ip>:6379
```

*Vérifié sur `App_GKE`, Groupe 21 (Armor, CDN), et `Odoo_GKE`, Redis ; non réexécuté sur Woodpecker.*

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-16}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"; done | sort | uniq -c`) — dès que la règle basée sur le taux de requêtes se déclenche, les réponses passent à `429`.
- Définissez `redis_auth = "lab-redis-password"` : `REDIS_URL` disparaît et `REDIS_AUTH` apparaît sous la forme d'un `secretKeyRef` (`kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS`).

#### Points de vigilance {#watch-out-for-16}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- **Le blocage basé sur le taux et les règles WAF s'appliquent également à votre forge.** Les envois de webhooks provenant d'une forge active proviennent d'un petit nombre d'adresses IP source, et le corps d'un webhook contenant du texte ressemblant à du script peut correspondre aux règles XSS/SQLi — un envoi bloqué se traduit silencieusement par "pas de pipeline". Indiquez la plage d'egress de la forge dans `admin_ip_ranges` si vous observez des erreurs 403/429 dans le journal des webhooks de la forge. *Code uniquement.*
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre du module est toujours associée.
- Le CDN placé devant l'interface utilisateur et l'API de Woodpecker n'apporte que peu d'avantages ; un paramètre CDN que vous ajoutez hors bande peut être réinitialisé lorsque le contrôleur de Gateway de GKE se synchronise (reconciliation).
- `enable_redis` ne change rien pour Woodpecker, si ce n'est l'environnement ; laissez-le désactivé.

#### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
enable_redis       = false
enable_nfs         = false
redis_auth         = ""
```

La règle est détachée et supprimée ; la Gateway demeure (elle appartient à la baseline).

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module déploie — ou refuse honnêtement de déployer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur doit disposer du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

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

**Update** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads its secrets — or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, Groupe 22 ; non rejoué sur Woodpecker.* Un redémarrage red insère également l'agent et interrompt les pipelines en cours.

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-17}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** — Woodpecker est fixé à un réplica (Lab 4) ; la capacité des pipelines provient de l'agent, pas des réplicas. Le HPA ne descend jamais en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6). Un paramètre `kubectl scale` manuel est ignoré par le HPA ou par le apply suivant.

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et le pod est remplacé. Tout pipeline en cours d'exécution à ce moment-là est interrompu avec lui — effectuez les mises à niveau entre les builds.

4. **Redémarrer les pods** pour intégrer des secrets pivotés ou une image repoussée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc du point de vue de l'application plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv DB_NAME DB_USER     # the service-named database and role
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # server and agent, interleaved (one container)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="woodpecker"` pour Woodpecker uniquement (le conteneur porte le nom de `application_name`), ou `severity>=ERROR` pour les échecs. Les pods des étapes de pipeline s'enregistrent dans le même espace de noms sous leurs propres noms de pod.

2. **Surveillance** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → Woodpecker CI - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'état des serveurs principaux (backends), et les décisions Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions antérieures considéraient cela comme « aucun cluster » et ignoraient chaque ressource Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique une **interruption par une sonde (probe kill)**, et non un dépassement de mémoire (out-of-memory), qui indique `OOMKilled`. Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du pod (Task 2, étape 3).
- **Woodpecker s'arrête au démarrage ou ne peut pas joindre sa base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending pod) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota processeur du projet — réduisez les autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé sur le pod — la vérification de santé de la passerelle nécessite un littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP transitant par l'équilibreur de charge (LB).
- **Un paramètre a été appliqué ("applied") mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** à l'identique ; lors des tests, la deuxième exécution a réussi les deux fois.
- **Échec de la construction (build) ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve sa version d'image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes associé via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration (Configuration Guide) pour connaître les pièges spécifiques à certains paramètres.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** [Supprimer]). Supprimer exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, le rôle RBAC et le RoleBinding, la passerelle et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que les labs thématiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Tâche 2 | L'application OAuth sur votre forge et les webhooks créés par la forge pour les dépôts activés | Supprimez-les sur la forge — ils pointent vers un hôte qui n'existe plus |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibrage de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Remarques spécifiques à Woodpecker pour les tâches 3 à 6 {#woodpecker-specific-notes-for-tasks-36}

- **Pas de forge, pas de connexion.** Les paramètres de forge fictifs permettent uniquement au serveur de démarrer. Si la connexion
  échoue, comparez la ligne de journal `[cloud-entrypoint] WOODPECKER_HOST:` avec l'URI de redirection
  OAuth de la forge (`<WOODPECKER_HOST>/authorize`) — ils doivent correspondre exactement, protocole inclus.
- **Les pipelines restent en attente / les étapes ne démarrent jamais.** L'agent réside dans le même conteneur que le
  serveur et est démarré en arrière-plan ; s'il s'arrête, Kubernetes ne le redémarre pas de lui-même —
  seul un redémarrage de pod le relance. Lisez ses lignes dans `kubectl logs -n "$NS" "$WL" -c "$APP"` et redémarrez
  le pod. Vérifiez les permissions de l'agent avec
  `kubectl auth can-i create pods -n "$NS" --as="system:serviceaccount:$NS:$PREFIX"` (tâche 2,
  étape 3), et recherchez les pods d'étape bloqués `Pending` (Autopilot ajoute un nœud — patientez) ou rejetés
  par Binary Authorization ou une règle NetworkPolicy (Labs 12 et 6).
- **Le secret de l'agent.** `WOODPECKER_AGENT_SECRET` est généré une seule fois
  (`secret-<PREFIX>-woodpecker-agent-secret`) et partagé par le serveur et l'agent colocalisé.
  Ne le faites jamais pivoter manuellement de votre côté ; tous deux le lisent au démarrage, redémarrez donc le pod après toute modification.
- **Un redémarrage interrompt les pipelines.** Les montées de version, les rotations de mots de passe, les modifications de secrets et la plupart
  des mises à jour remplacent le pod, ce qui arrête l'agent et isole tout pod d'étape qu'il surveillait. Supprimez
  les pods d'étape résiduels avec `kubectl get pods -n "$NS"` et `kubectl delete pod …`.
- **`Error: Unauthorized` à la fin d'un long apply** provient du propre fournisseur Kubernetes
  du module (il crée les objets RBAC) et a été observé dans la référence du 12-08-2026 avec l'application
  déjà saine. Relancez **Update** (Mettre à jour) à l'identique.
- **Suppression.** La suppression du déploiement supprime l'espace de noms (avec les éventuels pods d'étape résiduels), la
  base de données et les secrets. Exportez d'abord la base de données si vous souhaitez conserver l'historique des pipelines (Lab 17),
  et nettoyez le côté forge (tableau ci-dessus).


## Annexe — Variables de câblage de plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Nombre d'entre elles sont déclarées uniquement pour refléter le socle : `Woodpecker_GKE/main.tf` ne les transmet pas, leur modification n'a donc aucun effet — ces lignes le signalent.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf si vous personnalisez le module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Cartographie explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette cartographie (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels bascules create_* de Services_GCP doivent être activées lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Exige que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (par exemple, 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple situé dans le bucket de sauvegardes. Modifier ceci ne change rien ; la variable est conservée pour que les configurations existantes continuent d'être analysées correctement. |
| `application_database_name` | `"gkeappdb"` | Oui | **Inerte** : la base de données est toujours nommée d'après `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Oui | **Inerte** : l'utilisateur est toujours nommé d'après `SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | **Inerte ici** (non transmis) ; le paramètre `description` du conteneur (Lab 3) est le champ actif. |
| `application_display_name` | `"App_GKE Application"` | Oui | **Inerte ici** (non transmis) ; le paramètre `display_name` du conteneur (Lab 3) définit le titre du tableau de bord. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Inerte ici** (non transmis) ; la valeur par défaut du socle `ALWAYS_ALLOW` s'applique. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | **Inerte ici** (non transmis ; la configuration Woodpecker définit `/cloudsql`, inutilisé sur GKE où le proxy écoute sur l'adresse de bouclage). |
| `container_build_config` | voir `variables.tf` | Oui | **Inerte ici** (non transmis) ; la configuration Woodpecker fournit son propre build (Dockerfile dans les scripts Woodpecker partagés, argument de build `WOODPECKER_VERSION`). |
| `container_image` | `""` | Oui | **Inerte ici** (non transmis) ; l'image est toujours construite. |
| `container_image_source` | `"custom"` | Oui | **Inerte ici** (non transmis) ; la configuration Woodpecker construit toujours une image personnalisée. |
| `container_protocol` | `"http1"` | Oui | **Inerte ici** (non transmis) ; le service utilise le protocole HTTP/1.1. |
| `container_resources` | voir `variables.tf` | Oui | **Inerte ici** (non transmis) ; utilisez `cpu_limit` / `memory_limit` (Lab 4). |
| `database_type` | `"POSTGRES"` | **Non** | **Inerte ici** (non transmis) ; la configuration Woodpecker fixe PostgreSQL 15. |
| `enable_postgres_extensions` | `false` | Yes | **Inerte ici** (non transmis) ; la configuration Woodpecker le désactive, et `db-init` crée `uuid-ossp` lui-même. |
| `job_execution_wait_timeout` | `900` | Oui | **Inerte ici** (non transmis) ; la valeur par défaut propre à App_GKE s'applique. |
| `network_name` | `""` | Oui | **Inerte ici** (non transmis) ; la découverte du réseau est automatique. |
| `postgres_extensions` | `[]` | Oui | **Inerte ici** (non transmis). |
| `prereq_subnet_cidr_override` | `""` | **Non** | **Inerte ici** (non transmis). |
| `sql_instance_base_name` | `"app-sql"` | Oui | **Inerte ici** (non transmis). |
| `sql_instance_name` | `""` | **Non** | **Inerte ici** (non transmis) ; l'instance Services_GCP est découverte. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclarée mais NON acheminée par ce module, sa modification n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le service généré auparavant par ce module. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | **Inerte ici** (non transmis). |
| `job_active_deadline_seconds` | `3600` | Oui | Budget calendaire pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit approvisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. Il s'agit également d'un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, la valeur par défaut d'App_GKE s'applique donc — le même motif inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans modifier les noms des ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer la conversion automatique des valeurs ayant l'apparence d'identifiants en un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce (grace period), et sécuriser l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica et **prouver** la persistance avec un cycle écriture-redémarrage-lecture |
| Lab 10 — Observability | Ajuster les sondes de démarrage / de vivacité / de disponibilité (qui pilotent également la vérification d'état de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service associé que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi le NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec CMEK |
| Lab 16 — Database Backend | Exposer la connexion à la base de données de Woodpecker sous des noms de variables d'environnement supplémentaires, exécuter une vraie rotation de mot de passe et comprendre pourquoi un redémarrage suffit grâce au point d'entrée |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application grâce à IAP |
| Lab 21 — Cloud Armor, CDN & Redis | Attacher une règle WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, voir ce que `enable_cdn` fait et ne fait pas, et observer ce que les paramètres Redis injectent |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit logging du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) |
