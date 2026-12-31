---
title: "AnythingLLM sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer AnythingLLM sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et suppression)."
---

<!-- translated-from: docs/labs/AnythingLLM_GKE.md @ ce7fdd13 sha256:9ba29ede81cb -->

# AnythingLLM sur GKE Autopilot — Guide de lab {#anythingllm-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/AnythingLLM_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le build de l'image, le premier déploiement et le certificat `nip.io` ; chaque lab thématique dure entre 15 et 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

AnythingLLM est une application open source de type "chattez avec vos documents" : elle intègre des fichiers dans des espaces de travail, les convertit en vecteurs (embeddings) dans une base de données vectorielle et répond aux questions les concernant à l'aide du fournisseur de LLM que vous configurez. Le module **AnythingLLM on GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, à l'écoute sur le port **3001**, avec un sidecar Cloud SQL Auth Proxy connecté à Cloud SQL pour PostgreSQL 15 et un équilibreur de charge Gateway API protégé par un certificat `nip.io` géré par Google. Les éléments spécifiques à AnythingLLM proviennent de la configuration de l'application AnythingLLM partagée : une image personnalisée construite à partir de l'image PostgreSQL propre à AnythingLLM (`mintplexlabs/anythingllm:pg-<version>`) ; un point d'entrée qui génère `DATABASE_URL` à partir des variables `DB_*` de la plateforme, applique les migrations de base de données propres à AnythingLLM, conserve sur le disque partagé les paramètres configurés dans l'interface web, démarre le **collecteur** de documents depuis son propre répertoire, puis lance le serveur ; le job `db-init` qui crée le rôle et la base de données ; et quatre secrets générés (`JWT_SECRET`, `AUTH_TOKEN`, `SIG_KEY`, `SIG_SALT`). Tout le reste — la mise en réseau, les secrets, les jobs, les sauvegardes, la sécurité et la surveillance — provient du module socle App_GKE.

AnythingLLM conserve ses utilisateurs, ses espaces de travail et ses discussions dans PostgreSQL, mais ses **fichiers** — documents téléchargés, copies analysées et index vectoriel LanceDB — se trouvent sous `STORAGE_DIR` (`/app/server/storage`). Le module monte le partage **NFS** partagé exactement à cet endroit (`enable_nfs = true`), de sorte que la base de connaissances survive au remplacement d'un pod. Deux faits concernant les chemins sont importants tout au long de ce lab : AnythingLLM déduit le dossier de téléchargement du collecteur à partir de `STORAGE_DIR` (`../../collector/hotdir`), le partage doit donc impérativement rester à `/app/server/storage` ; et le collecteur doit s'exécuter depuis `/app/collector`, ce que fait le point d'entrée.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités d'AnythingLLM. C'est un ensemble de labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant la première connexion et le téléchargement d'un document. Cette partie est obligatoire pour tout le monde.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables dans le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → annuler (revert).
- **Partie 3 — Exploiter, observer, dépannner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Coût additionnel ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer AnythingLLM avec les valeurs par défaut, y accéder en HTTPS, se connecter, télécharger un document et retrouver chaque ressource créée | 45 à 60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des libellés d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alertes/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer l'application et observer ce que `application_version` modifie — et ne modifie pas — dans l'image | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Comprendre pourquoi AnythingLLM s'exécute sur un seul pod, dimensionner le pod, choisir entre VPA et HPA, et observer le remplacement du pod suite à une modification de CPU ou de mémoire | 30 min | Faible | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod — comme la clé d'un fournisseur de LLM — et voir les valeurs sensibles migrées automatiquement vers un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Configurer le Service Kubernetes, la stratégie de déploiement et la période de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Déplacer le stockage d'AnythingLLM du partage NFS vers un disque persistant par pod et **prouver** que la base de connaissances survit au remplacement d'un pod | 40 min | Oui (disque de 20 Gio) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner l'espace de noms avec un ResourceQuota dimensionné pour qu'un redémarrage et les Jobs du module restent possibles | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi le module omet le PodDisruptionBudget pour le pod unique d'AnythingLLM, et étudier la répartition topologique sur la spécification du pod | 20 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Examiner les sondes `/api/ping` d'AnythingLLM, comprendre pourquoi le chemin de vivacité doit renvoyer littéralement 200 pour la Gateway, et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Ajouter vos propres Jobs en complément (ou en remplacement) de `db-init`, un CronJob planifié, et un service annexe que le pod d'AnythingLLM atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Localiser le partage NFS et comprendre pourquoi il doit rester à `/app/server/storage`, puis prouver que les documents et les vecteurs surviennent au remplacement d'un pod | 25 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec une clé CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis et identifier précisément les variables transmises au pod d'AnythingLLM, avec et sans mot de passe | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier les paramètres de base de données qui nomment réellement la base d'AnythingLLM, ajouter des alias de connexion et effectuer une rotation réelle de mot de passe | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de base de données, exécuter une sauvegarde à la demande et identifier le fichier effectivement lu lors d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données AnythingLLM | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel AnythingLLM s'exécute déjà, le rattacher à votre propre domaine et contrôler son IP statique | 30 min | Oui (LB global + IP, déjà présents dans la base de référence) | Domaine personnel facultatif (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une authentification Google devant AnythingLLM à l'aide d'IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer une WAF Cloud Armor qui bloque les injections SQL, les XSS et applique une limitation de débit (rate-limiting), et observer ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (politique Armor, LB) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer AnythingLLM depuis la plateforme RAD, y accéder en HTTPS, vous connecter, importer un document et identifier chaque ressource provisionnée.
- Expliquer où AnythingLLM conserve ses données (PostgreSQL pour les enregistrements, NFS pour les fichiers et vecteurs) et pourquoi le chemin de stockage ne peut pas être déplacé.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant l'objet Kubernetes déployé, le job, le bucket, le secret ou la règle correspondants.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, ainsi que ceux qui ne s'appliquent qu'à la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- Les outils **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris l'ensemble des paramètres des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre station de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="anythingllm"        # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, donc la tâche 1 définit également `LB_IP` sur cette valeur.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres mentionnés dans le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Compatible ou non avec la mise à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme compatible avec la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce marquage affiche un avertissement avant toute modification, car celle-ci risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** en affichant une erreur qui nomme les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérification par lecture de la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou un test d'écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Une application réussie (verte) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de référence correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod AnythingLLM (2 vCPU / 4 Go) avec un HPA épinglé exactement à un pod (`min_instance_count = max_instance_count = 1`) ; un Deployment doté de la stratégie de mise à jour `Recreate` (en raison du montage NFS) ; le partage NFS partagé monté sur `/app/server/storage`, qui est également `STORAGE_DIR` ; un sidecar Cloud SQL Auth Proxy permettant à l'application d'accéder à PostgreSQL sur `127.0.0.1` ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL 15 et un utilisateur nommés d'après le service ; les quatre secrets AnythingLLM ainsi que le mot de passe de la base de données dans Secret Manager ; un bucket `gcs-<service>-data` (provenant de la valeur par défaut `storage_buckets` de ce module), un bucket `gcs-<service>-docs` (provenant de la configuration d'AnythingLLM) et le bucket `gcs-<service>-backups` du socle ; ainsi qu'un CronJob nocturne d'export de base de données. Redis, le PodDisruptionBudget et le ResourceQuota sont désactivés.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **AnythingLLM (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image AnythingLLM avec Cloud Build, crée les secrets, l'espace de noms (namespace), les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, puis exécute les jobs ponctuels : `nfs-setup` et `db-create` du socle, suivis de `db-init` d'AnythingLLM (`postgres:15-alpine` exécutant `create-db-and-user.sh`). Enfin, elle crée le Deployment, dont le démarrage exécute les propres migrations de base de données d'AnythingLLM avant que le serveur n'écoute, ainsi que la Gateway. Un premier déploiement prend généralement **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et recherchez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service AnythingLLM est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte qu'aucun élément ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant d'effectuer le moindre diagnostic.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **Non** | ID du projet GCP où les ressources sont déployées (par exemple, 'mon-projet-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple prod, dev, t1) — la limite est fixée par la règle de GCP limitant à 30 caractères l'ID du compte de service. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez qu'AnythingLLM fonctionne via la Gateway. Les deux sondes appellent `/api/ping` :

   ```bash
   curl -s -w "\n%{http_code}\n" "$URL/api/ping"     # expect {"online":true} and 200
   ```

   *Un test antérieur (15/09/2026) a enregistré `/api/ping` répondant par un 200 littéral sur l'IP du pod.* Un 200 ici prouve que le processus du serveur est actif ; cela ne prouve pas que la base de données ou le collecteur fonctionnent — la connexion et le chargement ci-dessous le font.

2. Vérifiez le câblage attribué au pod :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo STORAGE_DIR=$STORAGE_DIR SERVER_PORT=$SERVER_PORT; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo GKE_SERVICE_URL=$GKE_SERVICE_URL'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /app/server/storage
   ```

   Attendez-vous à voir `STORAGE_DIR=/app/server/storage`, `SERVER_PORT=3001`, `DB_HOST=127.0.0.1` (le proxy sidecar), `DB_NAME`/`DB_USER` égal au nom du service avec des caractères soulignés (underscores), et `/app/server/storage` sur un système de fichiers NFS. `DATABASE_URL` ne figure pas dans la spécification du pod : le point d'entrée le construit au démarrage, avec le mot de passe encodé dans l'URL.

3. Vérifiez le chemin de la sonde au niveau du pod, de la même manière que kubelet l'appelle. L'image est basée sur Node, utilisez donc `node` :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "require('http').get('http://127.0.0.1:3001/api/ping',r=>console.log(r.statusCode))"
   # 200
   ```

4. Connectez-vous. Il n'y a pas de nom d'utilisateur : le module injecte `AUTH_TOKEN`, ce qui place AnythingLLM derrière un unique mot de passe — la valeur de ce secret (que la sortie `admin_password_secret` nomme).
   Lisez-la :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~$APP AND name~auth-token" \
     --format="value(name.basename())" --limit=1)"
   ```

   Ouvrez `$URL` et saisissez-le lorsqu'on vous le demande. *Aucun enregistrement de test ne décrit la connexion.* Traitez cette valeur comme un mot de passe administrateur : quiconque la détient peut utiliser l'instance. Configurez ensuite un fournisseur LLM dans les paramètres d'AnythingLLM (cela nécessite votre propre compte fournisseur ou un point de terminaison de modèle ; le module n'en configure aucun).

5. Chargez un document. Créez un espace de travail et chargez un petit PDF ou fichier texte (un chargement, pas du texte collé — le texte collé contourne le collecteur). Vérifiez ensuite où il a été stocké :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls /app/server/storage; ls /app/server/storage/documents | head; ls /app/server/storage/lancedb 2>/dev/null | head'
   ```

   Le document analysé apparaît sous `documents/` ; après l'avoir intégré dans l'espace de travail, une table `lancedb/` apparaît — le tout sur le partage NFS. *C'est le parcours chargement → analyse → intégration qu'un test antérieur et 203 ont prouvé ; l'intégration nécessite l'outil d'embedding avec lequel AnythingLLM est configuré.*

6. Voyez ce que le reste de la base a créé :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # the DB password plus …-jwt-secret, …-auth-token, …-sig-key and …-sig-salt
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne faites pas pivoter les quatre secrets d'AnythingLLM à la légère.** `JWT_SECRET` signe les sessions (une nouvelle valeur déconnecte tout le monde), `AUTH_TOKEN` est le mot de passe de connexion, et `SIG_KEY`/`SIG_SALT` sont utilisés par AnythingLLM pour chiffrer les valeurs qu'il stocke — les remplacer peut rendre les identifiants stockés illisibles.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant se voir accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Libellés sous forme de paires clé-valeur appliqués à toutes les ressources créées par ce module (ex. &#123; environment = "dev", team = "platform" }). |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendu : les deux libellés présents sur les trois ressources ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/ping" >/dev/null; done`) pour observer l'évolution des panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent comporter des clés et des valeurs en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier la façon dont l'application est nommée, et voir ce que `application_version` modifie — et ne modifie pas — dans l'image.

**Vous allez :** définir un nom d'affichage et une description et les relire · définir `application_version` et observer un build et un déploiement progressif (rollout) · lire l'image de base du Dockerfile pour voir quelle version d'AnythingLLM s'exécute réellement.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"anythingllm"` | **Non** | Identifiant interne pour l'application AnythingLLM. Utilisé comme nom de base pour le déploiement K8s et les secrets de Secret Manager (ex. 'anythingllm'). |
| `application_display_name` | `"AnythingLLM"` | Oui | Nom lisible par l'homme pour l'application (ex. 'AnythingLLM'). |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application (ex. 'AnythingLLM Private AI Workspace on GKE'). |
| `application_version` | `"1.21.0"` | Oui | Version d'AnythingLLM à installer, 1.21.0 ou ultérieure. `latest` installe la version avec laquelle ce module a été testé. |

**Ce que fait réellement chaque paramètre dans ce module.**

- `application_display_name` et `application_description` sont transmis à la configuration d'AnythingLLM et utilisés par le socle comme nom d'affichage de la charge de travail (le titre du tableau de bord de surveillance) et description.
- `application_version` choisit la version d'AnythingLLM : l'image est construite à partir de l'image PostgreSQL d'AnythingLLM de cette version (`mintplexlabs/anythingllm:pg-<version>`). `latest` désigne la version avec laquelle ce module a été testé, et non un tag mouvant.
- `application_name` (`anythingllm`) est la base de chaque nom de ressource — voir *Attention*.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "AnythingLLM (lab)"
application_description  = "AnythingLLM lab deployment"
application_version      = "1.21.0"    # must exist as mintplexlabs/anythingllm:pg-<version>
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le changement de version exécute Cloud Build (environ 5 à 10 minutes pour l'image AnythingLLM), puis le pod est remplacé (Recreate, entraînant une brève interruption). Au démarrage, le point d'entrée applique les migrations de base de données fournies avec cette version d'AnythingLLM. Si l'une d'elles échoue, l'application ne démarre pas et les logs du pod en indiquent la raison.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/anythingllm:1.21.0
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/ping"               # 200
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "lab"
```

Vos espaces de travail et documents sont préservés : les enregistrements se trouvent dans Cloud SQL et les fichiers sur le partage NFS, et non dans le pod. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée (pulled).

#### Pour aller plus loin {#explore-further-1}

- Ouvrez le journal Cloud Build du nouveau build et recherchez l'étape `FROM mintplexlabs/anythingllm:pg-…` : elle indique le nom de la version d'AnythingLLM que vous exécutez à présent.

#### Points de vigilance {#watch-out-for-1}

- **Un changement de version altère la base de données, et il n'y a pas d'autre retour en arrière possible qu'une sauvegarde.** Effectuez d'abord une sauvegarde de la base de données (Lab 17) et une copie du partage NFS (Lab 13).
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données, un nouveau répertoire de partage ainsi que de nouveaux secrets, et rend les anciens orphelins.
- Si le build échoue, la charge de travail conserve l'image précédente.

#### Rétablir {#revert-1}

```hcl
application_display_name = "AnythingLLM"
application_description  = "AnythingLLM Private AI Workspace on GKE"
application_version      = "latest"
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod d'AnythingLLM, comprendre pourquoi il s'exécute avec exactement un réplica, choisir entre HPA et VPA, et apprendre quels paramètres d'exécution ne s'appliquent qu'à la création de la charge de travail.

**Ce que vous allez faire :** lire le HPA épinglé à un pod · augmenter le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille du pod et observer son remplacement · voir le plan refuser le VPA avec un minimum supérieur à 1 · lire les champs de build et de source d'image.
**Durée :** 30 min · **Coût :** le plus grand pod est facturé à sa taille jusqu'à ce que vous fassiez un retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA) pour ajuster automatiquement les requêtes de processeur et de mémoire. Recommandé pour GKE Autopilot. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. Utilisez 'prebuilt' pour une URI d'image existante, ou 'custom' pour compiler à partir des sources. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définissez sur 1 pour garder AnythingLLM chaud pour les opérations d'IA. |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coûts. Doit être >= min_instance_count. |
| `container_image` | `""` | Oui | URI de l'image à déployer sur GKE. Laissez vide pour utiliser l'image compilée par le module (par ex. 'us-docker.pkg.dev/my-project/my-repo/anythingllm:latest'). |
| `container_port` | `3001` | Oui | Port TCP sur lequel l'application AnythingLLM écoute à l'intérieur du conteneur. Par défaut : 3001. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur et de mémoire pour le conteneur AnythingLLM. Les charges de travail d'IA nécessitent au moins 2 vCPU et 4 Go de RAM. Exemple : &#123; cpu_limit = "2000m", memory_limit = "4Gi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Oui | Durée maximale pendant laquelle l'équilibreur de charge attend la réponse d'un pod backend. À augmenter pour le traitement de documents par IA de longue durée. Plage valide : 0–3600. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes (par ex. 'http1' ou 'h2c'). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un conteneur secondaire (sidecar) Cloud SQL Auth Proxy pour une connectivité sécurisée à la base de données. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers où le socket Unix Cloud SQL Auth Proxy est monté (par ex. '/cloudsql'). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource Service Kubernetes. |

**Pourquoi un seul pod.** `min_instance_count = max_instance_count = 1`. L'index vectoriel LanceDB d'AnythingLLM et les fichiers importés résident dans un même répertoire sur le partage NFS ; deux pods écrivant dans le même index se disputeraient les mêmes fichiers, et le module utilise la stratégie `Recreate` pour la même raison. Gardez les deux à 1.

**Notes spécifiques au module.**

- `container_resources` est le paramètre de taille actif ici : le wrapper achemine son `cpu_limit` et son
  `memory_limit` via la configuration d'AnythingLLM (les requêtes et le stockage éphémère proviennent de
  la même variable). La valeur par défaut est de 2 vCPU / 4 Gio ; la description demande au moins cela pour
  les charges de travail d'IA. La modifier remplace le pod (voir *Vérification*).
- `container_port` doit rester `3001` (`SERVER_PORT`), là où AnythingLLM écoute.
- `container_image_source = "custom"` compile l'image AnythingLLM (Lab 3). `"prebuilt"` lancerait
  `container_image` directement — l'image amont utiliserait alors son schéma SQLite et aucun des
  correctifs du point d'entrée. *Non testé.*
- `container_build_config` : les valeurs non vides que vous définissez remplacent celles de l'application, à ceci près que le
  wrapper corrige `dockerfile_path = "Dockerfile"` et `context_path = "."` ; les éléments `build_args` que vous ajoutez
  atteignent le build mais le Dockerfile n'en lit aucun.
- `enable_cloudsql_volume = true` est ce qui dote le pod du conteneur secondaire proxy sur `127.0.0.1` ; conservez-le.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds     = 600          # LB backend timeout — long uploads and chats (visible from Lab 19 on)
container_resources = { cpu_limit = "4000m", memory_limit = "8Gi" }   # the pod is replaced with this size (see Verify)
service_labels      = { tier = "ai" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. La politique de backend de la passerelle prend en compte le délai d'attente (timeout) en place, et le pod est remplacé par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1  REPLICAS 1
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600

# The size of the running pod
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : un seul pod ; le délai d'attente est de 600 ; les colonnes de ressources affichent les tailles que vous avez définies (CPU `4` / `8Gi` ;
Autopilot peut arrondir une taille à une valeur autorisée) : le pod est remplacé par la nouvelle taille. *Lu à partir
du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.* La nouvelle valeur `service_labels`
ne parvient pas au Service existant : `service_labels` et `service_annotations` s'appliquent uniquement lorsque le
Service est créé.

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** configurez `enable_vertical_pod_autoscaling = true` avec `min_instance_count = 2` (et `max_instance_count = 2`). La mise à jour échoue au niveau du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Avec `min_instance_count = 1` et le VPA activé, le déploiement s'effectue : `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa` et `kubectl get hpa -n "$NS"` indique **No resources found** (Aucune ressource trouvée).
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la vérification de plan propre au module.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent qu'à la **création** sur un déploiement en cours : apply réussi, pas de différence (diff), pas de modification.
- Sur Autopilot, vous payez pour les **requêtes** ; si vous les laissez non définies, elles égalent les limites, de sorte que la valeur par défaut facture 2 vCPU / 4 Gio en continu.
- N'augmentez pas `max_instance_count` au-dessus de 1 (voir *Pourquoi un seul pod*).

#### Rétablir {#revert-2}

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
service_labels      = {}
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre la configuration et les secrets au pod en toute sécurité — les valeurs en clair sous forme de variables d'environnement, les secrets de Secret Manager via la synchronisation GKE Secret Manager, et les valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Ce que vous allez faire :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton (token) se transformer en un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur (par ex. &#123; LLM_PROVIDER = "openai", EMBEDDING_ENGINE = "native" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret (par ex. &#123; OPENAI_API_KEY = "anythingllm-openai-key" }). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets (par ex. '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer (par ex. 30). |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/ping"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/ping / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/ping
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

AnythingLLM ignore les variables `LAB_*` ; elles servent uniquement à illustrer le mécanisme. Les véritables paramètres d'AnythingLLM
se placent dans ces mêmes deux maps — par exemple la clé d'API d'un fournisseur de LLM dans `secret_environment_variables`,
sous le nom de variable d'environnement documenté par l'amont pour ce fournisseur. *Non testé
sur ce module ;* configurer le fournisseur dans la page des paramètres d'AnythingLLM (Tâche 2) constitue l'alternative sans test et stocke directement la clé dans la base de données.

Un pod dont tous les conteneurs sont en état `Running` constitue en soi un indice : un objet `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes s'effectue environ toutes les **120 s**, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le relanciez : `kubectl rollout restart "$WL" -n "$NS"`.
- Testez un nom comportant un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; dans le cas contraire, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` n'effectue aucune rotation — il programme uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** déterminer la manière dont la charge de travail est exposée dans le cluster et comment elle se déploie, et isoler l'espace de noms (namespace) avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** basculer l'affinité de session · définir le délai de grâce (grace period) et le délai d'expiration du déploiement · activer la segmentation réseau et prouver que l'application continue de répondre et d'atteindre sa base de données et Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh requiert Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDRs `prereq_*` ne s'appliquent qu'à un cluster intégré (pas au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) en créant un ServiceExport pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'Istio service mesh pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. (par exemple, 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'Deployment' pour du stateless ou 'StatefulSet' pour des données de stockage vectoriel persistant. Définir stateful_pvc_enabled = true sélectionne automatiquement StatefulSet. |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0 à 3 600. (par exemple, 60) |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic de pod à pod. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (par exemple, 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. (par exemple, 'anythingllm-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (par exemple, 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes (Deployment) se termine. (par exemple, 1 800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # matters only with several pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->3001/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/ping"     # 200
```

Connectez-vous ensuite à AnythingLLM et ouvrez un espace de travail : cela lit la base de données, ce qui prouve que le pod atteint toujours Cloud SQL via le proxy. Redis est désactivé sur ce module, sauf si vous l'avez activé dans le Lab 15.

`extra_service_ports` est une variable de câblage de plateforme sur ce module (Annexe) que le wrapper ne transmet pas, de sorte que le Service dispose toujours du port unique sur lequel AnythingLLM écoute.

La NetworkPolicy autorise explicitement les plages de l'équilibreur de charge et des sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les Google APIs, l'accès sortant (egress) vers l'adresse IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une montée de version : deux Pods se chevauchent brièvement. Avec NFS monté, c'est exactement la situation que l'élément `Recreate` déduit évite.
- `service_type` n'a aucun effet visible tant que la Gateway est active : le Service est de toute façon créé en tant que `ClusterIP` (Lab 19). Atteignez-le directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `enable_multi_cluster_service = true` crée un `ServiceExport` pour une utilisation à l'échelle de la flotte (fleet) ; cela nécessite une flotte dotée de Multi-Cluster Services, ce qu'un projet de lab ne possède pas. *Non testé sur ce module.*
- `namespace_name = "lab-shared"` (sur un déploiement récent) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- Activez la segmentation uniquement après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que le 443, un autre espace de noms) est bloqué.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** déplacer le stockage d'AnythingLLM du partage NFS partagé vers un disque persistant par pod en basculant la charge de travail vers un StatefulSet, et prouver que la base de connaissances survit au remplacement d'un pod.

**Vous allez :** désactiver NFS et activer un PVC HDD de 20 Gio sur le même chemin · voir le plan refuser les deux en même temps · importer un document, supprimer le pod, et retrouver le document ainsi que ses vecteurs sur le pod de remplacement.
**Durée :** 40 min · **Coût :** un disque persistant standard de 20 Gio (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun. **Le nouveau disque démarre vide :** les documents déjà présents sur le partage NFS ne y sont pas copiés.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans la spécification du StatefulSet pour le stockage persistant d'AnythingLLM. S'applique uniquement lorsque workload_type est défini sur 'StatefulSet'. Définir cette option sur true sélectionne automatiquement le type de charge de travail StatefulSet. |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. Minimum recommandé de 20Gi pour les données du stockage vectoriel d'AnythingLLM. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/app/server/storage"` | **Non** | Chemin du système de fichiers où le PVC par pod est monté. Utilisez /app/server/storage pour le répertoire de stockage d'AnythingLLM. (par exemple, '/app/server/storage') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. (par exemple, 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) parallèlement au StatefulSet pour des entrées DNS de pod stables. |
| `stateful_pod_management_policy` | `null` | Oui | Politique d'ordre de création des pods : 'OrderedReady' ou 'Parallel'. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour du StatefulSet : 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `1000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Kubernetes appliquera un chown sur le point de montage du PVC vers ce GID lors de l'attachement. Définissez sur 1000 pour correspondre à l'utilisateur du conteneur AnythingLLM. Définissez sur 0 pour laisser fsGroup non défini. |

**Sur ce module, le PVC remplace le partage NFS ; les deux s'excluent mutuellement.** Tous deux ont pour valeur par défaut
`/app/server/storage`, l'unique chemin qu'AnythingLLM peut utiliser (Lab 13), et un conteneur ne peut pas monter
deux volumes sur le même chemin. Vous devez donc désactiver `enable_nfs` lors de la même mise à jour. Une fois NFS désactivé, le
wrapper définit `STORAGE_DIR` sur `/app/server/storage`, qui correspond à l'emplacement où le PVC se monte.
`stateful_fs_group = 1000` rend le disque accessible en écriture par l'utilisateur non root `anythingllm` de l'image.
*Cette combinaison ne figure dans aucun enregistrement de test ;* le mécanisme est prouvé sur `App_GKE`.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_nfs                     = false            # required: the PVC takes over the same path
stateful_pvc_enabled           = true             # implies workload_type = "StatefulSet"
stateful_pvc_size              = "20Gi"
stateful_pvc_mount_path        = "/app/server/storage"
stateful_pvc_storage_class     = "rad-hdd-rwo"       # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_fs_group              = 1000
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `stateful_pvc_enabled` n'est pas update-safe. Le Deployment `$SERVICE` est
**détruit** et un StatefulSet `$SERVICE` est créé avec un nouveau disque vide. Attendez-vous donc à une courte
interruption et à une liste de documents vide. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; a Bound 20Gi rad-hdd-rwo PVC
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /app/server/storage; echo $STORAGE_DIR'   # a block device, /app/server/storage
```

Téléchargez à présent un document dans un espace de travail (Tâche 2, étape 5) et vectorisez-le, puis :

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /app/server/storage/lancedb
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /app/server/storage/lancedb   # the same table
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/ping"                         # 200
```

#### Pour aller plus loin {#explore-further-5}

- Conservez `enable_nfs = true` et définissez `stateful_pvc_enabled = true` : le plan échoue — *"enable_nfs and stateful_pvc_enabled are both true and both mount /app/server/storage. A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue, car un disque par pod nécessite un StatefulSet.

#### Points de vigilance {#watch-out-for-5}

- **Le basculement entre NFS et le PVC ne déplace pas les données.** Chaque basculement présente à AnythingLLM un dossier de stockage vide, tandis que la base de données répertorie toujours les documents des anciens espaces de travail. Copiez `/app/server/storage` au préalable (par exemple avec `kubectl cp` via votre poste de travail) avant de basculer si vous avez besoin du contenu.
- `stateful_fs_group` s'applique uniquement à la création sur un StatefulSet : le modifier ultérieurement affiche un apply vert mais ne change rien.
- La classe par défaut `standard-rwo` utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du provider). Le changement a généralement été appliqué : relancez **Apply** sans modification, et l'opération se terminera.

#### Rétablir {#revert-5}

```hcl
enable_nfs                     = true
stateful_pvc_enabled           = null
stateful_pvc_size              = "20Gi"
stateful_pvc_mount_path        = "/app/server/storage"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_fs_group              = 1000
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`) qui monte de nouveau
le partage NFS, avec les documents qui s'y trouvaient avant ce lab. **Les PVC ne sont pas supprimés avec le
StatefulSet** — supprimez le disque pour cesser de payer : `kubectl get pvc -n "$NS"`, puis
`kubectl delete pvc <name> -n "$NS"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** plafonner l'utilisation totale du CPU et de la mémoire par l'espace de noms d'AnythingLLM, dimensionné de sorte qu'un redémarrage et les jobs du module tiennent toujours dedans.

**Vous allez :** créer un ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à celui-ci · voir le plan rejeter une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées dans l'espace de noms. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées dans l'espace de noms. (ex. : '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes mémoire totales autorisées dans l'espace de noms. Doit utiliser un suffixe binaire (ex. : '8Gi'). |
| `quota_memory_limits` | `""` | Oui | Limites mémoire totales autorisées dans l'espace de noms. Doit utiliser un suffixe binaire (ex. : '16Gi'). |

**Sur ce module**, seuls les quatre champs de CPU et de mémoire figurent sur le formulaire. Les limites de
comptage d'objets (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) sont des variables de câblage de la plateforme que
le wrapper ne transmet pas, de sorte que les valeurs par défaut du socle s'appliquent lorsque le quota est actif (20 pods, entre autres). Le pod d'AnythingLLM demande
environ 2 vCPU / 4 Gio plus le sidecar proxy ; le job `db-init`, l'exportation nocturne et tous les jobs
que vous ajoutez dans le lab 11 comptent également.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "6"       # app + sidecar + a Job or two, with margin
quota_cpu_limits      = "12"
quota_memory_requests = "12Gi"    # binary suffix: "12Gi", never "12"
quota_memory_limits   = "24Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; le pod n'est pas affecté. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory, pods, …
```

Attendu : `Used` affiche le pod en cours d'exécution — application plus sidecar proxy — sous `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "12"` : le plan échoue lors de la validation des variables avant que quoi que ce soit ne change.
- Réduisez `quota_cpu_requests` juste au-dessus de l'utilisation actuelle, puis exécutez l'exportation à la demande (lab 17) : le pod du job est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`).

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (lab 11). Dimensionnez pour le pic, pas pour le régime permanent.
- Avec `Recreate` (la valeur par défaut ici), un redémarrage ne nécessite pas de marge de débordement (surge), mais passer à `RollingUpdate` en exige une : un quota qui correspond exactement à un pod provoque alors un interblocage (deadlock) du déploiement.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre de quelle protection contre les perturbations un AnythingLLM à réplica unique peut et ne peut pas bénéficier, et voir les mécanismes de PodDisruptionBudget et de répartition topologique sur la spécification du pod.

**Vous allez :** activer le PDB et voir le module l'ignorer pour un seul réplica · ajouter des contraintes de répartition topologique et les lire sur la spécification du pod · apprendre quelles valeurs de PDB bloquent indéfiniment les vidanges (drains).
**Durée :** 20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget Kubernetes limitant l'indisponibilité des pods lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles lors de perturbations volontaires. (ex. : '1', '50%') |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods uniformément entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Oui | Si vrai, utilise 'DoNotSchedule' si la répartition topologique ne peut pas être satisfaite. Utilisé uniquement lorsque enable_topology_spread est vrai. |

**AnythingLLM exécute un seul pod (lab 4), ce qui façonne tout ce groupe.** Le socle ignore le
PodDisruptionBudget chaque fois que `max_instance_count` vaut 1, car un budget 1 sur 1 bloquerait
chaque vidange de nœud et chaque mise à niveau GKE indéfiniment, et zéro perturbation autorisée est la seule autre option.
Une mise à niveau de nœud redémarre donc AnythingLLM avec une courte interruption ; le partage NFS conserve ses données.
La répartition topologique est de même enregistrée sur la spécification du pod, mais il n'y a rien à répartir. N'augmentez pas le
nombre de réplicas pour faire fonctionner ces éléments (lab 13, *Watch out for*).

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = true
topology_spread_strict       = false  # ScheduleAnyway
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Aucun PDB n'est créé ; le modèle de pod reçoit les contraintes de répartition, de sorte que le pod est
recréé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb -n "$NS"                                    # No resources found (max_instance_count is 1)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Lisez le raisonnement dans le plan : avec `enable_pod_disruption_budget = true`, le plan ne crée aucune ressource `kubernetes_pod_disruption_budget_v1`. Sur un module qui exécute plusieurs réplicas, le même paramètre crée `<PREFIX>-pdb`.
- `topology_spread_strict = true` avec un seul pod se planifie toujours ; la répartition stricte n'a d'importance qu'une fois qu'il y a plus de pods que de zones.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque vidange et mise à niveau GKE. C'est pourquoi le module refuse d'en créer un ici.
- Autopilot peut tout de même évincer le pod unique lors de la maintenance ; attendez-vous à une brève panne, et non à une perte de données.

#### Rétablir {#revert-7}

```hcl
enable_pod_disruption_budget = false
enable_topology_spread       = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** comprendre les sondes d'AnythingLLM et pourquoi son chemin de lvivacité (liveness) détermine si la Gateway le dessert, puis ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes en direct et la vérification de santé de la Gateway · voir quelles variables de sonde sont
actives sur ce module · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions du test de disponibilité) · **Prérequis / configuration externe :**
le paramètre `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). AnythingLLM utilise /api/ping. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). AnythingLLM nécessite une fenêtre de démarrage plus longue pour le chargement du modèle d'IA. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/ping", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage transmise à AnythingLLM_Common. AnythingLLM nécessite une fenêtre de démarrage plus longue pour le chargement du modèle d'IA. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/ping", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité transmise à AnythingLLM_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la
configuration d'AnythingLLM. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce
module. `liveness_probe` pilote les sondes de vivacité et de *readiness* (disponibilité) de kubelet et, comme le
socle la met en miroir dans le champ `HealthCheckPolicy` de la Gateway, la vérification de santé de l'équilibreur de charge
également. Cette vérification nécessite un **200 littéral**, tandis que kubelet accepte n'importe quel code 2xx ou 3xx.

- `startup_probe` : HTTP `/api/ping`, délai initial de 60 s, puis toutes les 10 s jusqu'à 30 échecs — environ
  six minutes pour que le point d'entrée (entrypoint) attende la base de données, applique les
  migrations et démarre le serveur.
- `liveness_probe` : HTTP `/api/ping`, délai initial de 30 s, toutes les 30 s, 3 échecs. Un test
  précédent a enregistré `/api/ping` répondant par un 200 littéral à l'IP du pod, de sorte que la vérification de la Gateway réussit.
- `/api/ping` prouve que le processus serveur répond ; il ne touche ni à la base de données ni au
  collecteur. C'est pourquoi la tâche 2 vérifie la connexion et un téléversement séparément.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/api/ping"   # answers a literal 200
  check_interval = "60s"                   # note the field name: check_interval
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

**Update**. Un test de disponibilité et une politique d'alerte sont créés ; le pod n'est pas modifié. ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /api/ping  /api/ping  /api/ping
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/ping

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/ping   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config` et appliquez : les sondes du pod et le champ `HealthCheckPolicy` ne changent pas
  — ce qui confirme quelle variable est active.
- Exécutez la sonde de la même manière que kubelet (tâche 2, étape 3) par rapport à `/` et `/api/ping` et
  comparez les codes d'état (le résultat `/` n'a pas été enregistré sur ce module).

#### Points de vigilance {#watch-out-for-8}

- **Conservez `liveness_probe.path` sur un chemin qui répond par un 200 littéral.** Un chemin qui redirige ou
  répond par 204 laisse le pod Ready (prêt) et `kubectl` sain, tandis que la Gateway renvoie une erreur 503. Vérifiez tout
  nouveau chemin avec la sonde IP du pod de la tâche 2, étape 3 avant de l'appliquer.
- L'alerte du test de disponibilité traite toute réponse autre que 2xx comme une panne, veillez donc à lui fournir le même type de chemin.
- Le test de disponibilité est créé car `min_instance_count = 1` ; il serait ignoré sur un module
  qui passe à l'échelle à zéro (scales to zero).
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; la réponse HTTP
  via la Gateway constitue le signal.

#### Rétablir {#revert-8}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire (sibling) que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (avec le remplacement équivalent de `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis le conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant le démarrage de l'application. Laissez vide pour utiliser le job db-init par défaut. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), ce qui vaut false par défaut ici ; un job dépendant est donc créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base avec une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative (retry) bornée. Sur Cloud Run, cela ne s'applique pas : les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées sous forme de CronJobs Kubernetes. |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires déployés aux côtés d'AnythingLLM. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: a job named db-init replaces the built-in one
    name             = "db-init"
    description      = "Create AnythingLLM Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../AnythingLLM_Common/scripts/create-db-and-user.sh"
    execute_on_apply = true           # user-supplied jobs default to false
    timeout_seconds  = 600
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

**Update**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('http').get(process.env.NGINX_URL,r=>console.log(r.statusCode))"
# 200
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous fournissez s'exécutent parallèlement au job `db-init` par défaut ; un job portant le même nom le **remplace**.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply inchangé laisse les jobs terminés tranquilles.
- Les pods auxiliaires sont facturés comme n'importe quel pod. AnythingLLM n'utilise en rien `NGINX_URL` ; cela illustre simplement le mécanisme.
- Le job `db-init` crée le rôle et la base de données d'AnythingLLM. Si votre propre `db-init` ne fait pas de même, un déploiement neuf n'a pas d'utilisateur de base de données et AnythingLLM ne peut pas démarrer.
- `create-db-and-user.sh` demande au proxy Cloud SQL de s'arrêter uniquement sur sa dernière ligne et ne comporte pas de piège de sortie (exit trap) ; ainsi, si une étape `psql` échoue, le script s'arrête prématurément, le proxy continue de tourner et le job peut rester `Running` jusqu'à son échéance au lieu d'échouer. Si `db-init` se bloque, consultez son journal (`kubectl logs -n "$NS" job/<name> --all-containers`).
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, voir ce que cela fait et ne fait pas, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster et la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un Personal Access Token GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build pour des builds et des déploiements automatiques depuis GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | Personal Access Token GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Fait basculer la CI/CD vers un pipeline Google Cloud Deploy géré. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse chaque image s'exécuter. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestations. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

**Le mode d'application (enforcement) est figé sur ce module.** `binauthz_evaluation_mode` est une variable
de raccordement de plateforme (Appendice) que le wrapper ne transmet pas ; la valeur
par défaut du socle `ALWAYS_ALLOW` (chaque image s'exécute) s'applique donc toujours.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire prévient : non update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster examine les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton (token), vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Lisez la politique importée (`gcloud container binauthz policy export --project="$PROJECT"`) : sa règle par défaut est `ALWAYS_ALLOW`, peu importe ce que vous avez défini dans `binauthz_evaluation_mode` sur ce module.
- Un build CI/CD recompile à partir de la version `application_version` ; par conséquent, un simple push ne met pas à jour AnythingLLM (Lab 3).

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : la durcir affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** voir où résident les fichiers d'AnythingLLM sur le partage NFS, comprendre pourquoi le chemin de montage doit rester sur `/app/server/storage` et prouver que les documents et les vecteurs survivent au remplacement d'un pod.

**Vous allez :** renommer le volume NFS et relire le montage · vérifier la disposition du stockage sur le partage · remplacer le pod et confirmer que l'espace de travail répond toujours à partir des mêmes documents · comparer `NFS_SERVER_IP` avec `REDIS_HOST`.
**Durée :** 25 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** un espace de travail avec un document téléchargé (tâche 2, étape 5).

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le NFS de la plateforme partagée dans le pod pour le stockage persistant d'AnythingLLM. REQUIS pour la base de connaissances et activé par défaut : AnythingLLM conserve son index vectoriel LanceDB sous STORAGE_DIR, qui correspond au disque ÉPHÉMÈRE du pod sans NFS — la base de connaissances est donc effacée silencieusement à chaque redémarrage / redéploiement de pod (les métadonnées des documents persistent dans Postgres, mais les vecteurs ont disparu). Lorsque le NFS est activé, anythingllm.tf pointe STORAGE_DIR vers nfs_mount_path pour que les vecteurs survivent. |
| `nfs_mount_path` | `"/app/server/storage"` | **Non** | Chemin du système de fichiers dans le conteneur où le volume NFS est monté. (par exemple, '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. À surcharger lors du montage d'un deuxième partage NFS en plus du premier. (par exemple, 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (par exemple, 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**C'est sur ce stockage qu'AnythingLLM s'appuie.** Le wrapper définit `STORAGE_DIR` sur
`nfs_mount_path` chaque fois que `enable_nfs` est activé, et AnythingLLM y écrit tout ce qui n'est pas une
ligne de base de données : `documents/` (fichiers analysés), `lancedb/` (l'index vectoriel) et ses autres
dossiers de travail. Le dossier de téléchargement du collecteur est dérivé de la même valeur
(`STORAGE_DIR/../../collector/hotdir`), qui se résout en `/app/collector/hotdir` uniquement lorsque
`STORAGE_DIR` est `/app/server/storage`. **Ne modifiez pas `nfs_mount_path`.** L'enregistrement
du 2026-09-09 en est la preuve : avec le partage à `/mnt/nfs`, chaque téléchargement multipart a échoué avec
`ENOENT` sur `/collector/hotdir/…` ; déplacer le montage vers `/app/server/storage` a résolu le problème.

Le partage explique également deux autres valeurs par défaut : le Deployment utilise la stratégie `Recreate` (deux
pods ne doivent jamais écrire dans les mêmes fichiers LanceDB), ainsi que `min_instance_count = max_instance_count = 1`
(lab 4).

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/app/server/storage"   # unchanged — see above
nfs_volume_name = "lab-nfs-vol"           # a visible, harmless change
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le pod est recréé (stratégie Recreate, entraînant une
courte interruption). Le contenu du partage n'est pas touché. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`* pour le mécanisme de montage ; la vérification de persistance d'AnythingLLM ci-dessous est celle qu'un enregistrement de test (un test antérieur et 203) a prouvée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /app/server/storage   lab-nfs-vol   (among the other mounts)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /app/server/storage; echo STORAGE_DIR=$STORAGE_DIR'
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /app/server/storage            # documents, lancedb, …

# Persistence across a pod replacement: what was there before is still there after
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -R /app/server/storage/documents | wc -l; ls /app/server/storage/lancedb'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -R /app/server/storage/documents | wc -l; ls /app/server/storage/lancedb'

# NFS would also carry Redis (empty REDIS_HOST unless Lab 15 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
```

Les nombres et les noms de tables LanceDB correspondent avant et après. Ouvrez ensuite l'espace de travail dans le
navigateur et posez une question sur le document que vous avez téléchargé : la réponse le cite. *Un test
antérieur a enregistré l'espace de travail, le document, `vectorCount: 1` et la table LanceDB survivant au remplacement
d'un pod ; pour répondre, un fournisseur de LLM configuré est nécessaire, ce qu'aucun enregistrement ne couvre.*

#### Pour aller plus loin {#explore-further-11}

- Découvrez pourquoi le chemin a de l'importance sans rien casser : `kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e "console.log(require('path').resolve(process.env.STORAGE_DIR,'../../collector/hotdir'))"` affiche `/app/collector/hotdir`. Remplacez `/mnt/nfs` par `process.env.STORAGE_DIR` pour observer le chemin `/collector/hotdir` sur lequel un test antérieur a échoué.
- Définissez `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS.

#### Points de vigilance {#watch-out-for-11}

- **`enable_nfs = false` place le stockage d'AnythingLLM sur le disque éphémère du pod.** `STORAGE_DIR` revient par défaut à `/app/server/storage` à l'intérieur du conteneur, de sorte que l'application s'exécute toujours — mais chaque document et vecteur est perdu lors du remplacement suivant du pod, tandis que la base de données les liste toujours. L'alternative prise en charge est un disque par pod au même chemin (lab 7).
- LanceDB est un magasin basé sur des fichiers. Le partage est sûr ici car un seul pod y écrit à la fois ; n'augmentez pas `max_instance_count` et ne basculez pas vers `RollingUpdate`.
- Les téléchargements passent par le collecteur, que le point d'entrée démarre à partir de `/app/collector`. Le texte collé le contourne, un collage fonctionnel ne prouve donc pas que les téléchargements fonctionnent.

#### Rétablir {#revert-11}

```hcl
nfs_volume_name = "nfs-data-volume"
```

Rien ne change sur le partage ; il est supprimé uniquement lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriétaire · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage pour l'application AnythingLLM. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse à monter via CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée des clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur les images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs à conserver dans Artifact Registry. Définir à 0 pour désactiver. (par exemple, 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce contexte — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définir à 0 pour désactiver. (par exemple, 30)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce contexte — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |

**AnythingLLM n'écrit pas dans ces buckets.** Le module crée `gcs-<service>-data` (la
valeur par défaut de `storage_buckets` pour ce module) et `gcs-<service>-docs` (depuis la configuration d'AnythingLLM),
et injecte le nom du bucket de documents sous la forme `GOOGLE_CLOUD_STORAGE_BUCKET_NAME`. Aucun des deux buckets n'est
monté, et aucun enregistrement de test ne montre qu'AnythingLLM lit cette variable : ses documents et vecteurs
résident sur le partage NFS (lab 13). Les buckets et les montages que vous ajoutez ici sont destinés à votre propre usage. Définir
`storage_buckets` remplace l'entrée `data` ; le bucket `docs` provient de la configuration
d'AnythingLLM et reste présent.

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
  # writable by AnythingLLM's non-root user (uid/gid 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et potentiellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et ne pas simplement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root, ce à quoi servent les options `uid`/`gid`. Le conteneur d'AnythingLLM s'exécute en tant qu'utilisateur non-root `anythingllm`, donc sans `uid=1000`/`gid=1000` l'écriture échoue avec `Permission denied`.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur une fondation Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les anneaux de clés KMS et les clés ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** `enable_nfs = true` (la valeur par défaut) ou `redis_host`, car l'hôte Redis par défaut est le serveur NFS.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis comme backend de cache. Non requis pour les fonctionnalités principales d'AnythingLLM. |
| `redis_host` | `null` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est défini sur true. (ex. : « 10.0.0.5 ») |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (ex. : « 6379 ») |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le Secret contenant les secrets explicites est mis à jour et le pod fait l'objet d'un retour arrière et d'un redémarrage progressif (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la référence, où Redis est désactivé et où aucune variable `REDIS_*` n'est présente. Sans `redis_auth`, la même commande affiche `REDIS_URL=redis://<nfs-ip>:6380` au lieu de `REDIS_AUTH`.

**Ce qu'AnythingLLM en fait.** La configuration d'AnythingLLM ne définit rien de spécifique à Redis, et la configuration AnythingLLM de ce module n'a pas été testée avec Redis activé. Considérez ce lab comme la lecture de la configuration injectée par le socle, et non comme l'activation d'un cache AnythingLLM.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C' దు parametrage idéal pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL afin de ne pas y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et n'échoue qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est active, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** adapter la connexion à la base de données aux noms de variables attendus par une application, comprendre quels paramètres de base de données sont inactifs ou dangereux, et effectuer une véritable rotation de mot de passe.

**Vous allez :** ajouter des variables d'environnement d'alias pour l'hôte, l'utilisateur, le nom, le port et le mot de passe · confirmer que `application_database_name`/`user` ne renomment rien · activer la rotation automatique des mots de passe, la déclencher et confirmer que l'application se reconnecte.
**Temps :** 40 min · **Coût :** faible (un job Cloud Run de rotation, un service de répartition et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Type de base de données Cloud SQL. AnythingLLM requiert PostgreSQL pour l'ORM Prisma. (ex. : « POSTGRES_15 ») |
| `application_database_name` | `"anythingllmdb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : « anythingllmdb ») REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux socles déduisent le vrai nom de la base de données du NOM DE SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INACTIF : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"anythingllmuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour AnythingLLM. (ex. : « anythingllmuser ») REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de la base de données. Les deux socles déduisent le véritable utilisateur du NOM DE SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INACTIF : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Il ne s'agit PAS du même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL. S'applique uniquement lorsque database_type est une variante de PostgreSQL. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. (ex. : ['uuid-ossp', 'vector']) |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation de plugins MySQL. S'applique uniquement lorsque database_type est une variante de MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données via un CronJob Kubernetes. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE. (ex. : 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Remarques spécifiques à AnythingLLM.**

- `database_type` est **actif** sur ce module : le wrapper l'intègre dans la configuration d'AnythingLLM, il détermine donc l'instance à laquelle le socle se connecte. Laissez-le sur `POSTGRES_15`. L'image est la version PostgreSQL d'AnythingLLM et le point d'entrée (entrypoint) construit une URL `postgresql://`, de sorte que `MYSQL` ou `NONE` produisent un pod incapable de démarrer. Le formulaire qualifie le champ d'update-safe et propose les deux ; ignorez cela.
- `application_database_name` et `application_database_user` sont **inactifs**, comme l'indiquent leurs descriptions : le socle nomme la base de données et l'utilisateur d'après le service et les injecte sous les noms `DB_NAME` et `DB_USER`, que le point d'entrée utilise.
- `enable_postgres_extensions` est désactivé et `postgres_extensions` est vide par défaut. AnythingLLM stocke ses vecteurs dans LanceDB sur le partage NFS, et non dans PostgreSQL, il n'a donc besoin d'aucune extension.
- `enable_mysql_plugins` et `mysql_plugins` ne s'appliquent pas.
- AnythingLLM n'a pas besoin des alias `DB_*` ; ceux ci-dessous illustrent uniquement le mécanisme.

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

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Le pod redémarre avec les nouvelles variables d'environnement ; le job de rotation, le répartiteur et le déclencheur sont créés. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

À présent, effectuez une vraie rotation du mot de passe, puis faites en sorte que l'application le prenne en compte :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "P1000|P1001|authentication failed" || echo "no Prisma auth errors"
```

Connectez-vous ensuite à AnythingLLM et ouvrez un espace de travail — cela lit la base de données avec le nouveau mot de passe (le point d'entrée l'a placé dans `DATABASE_URL` lors du démarrage du pod redémarré).

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)" | head -3
```

#### Pour aller plus loin {#explore-further-14}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` entraîne l'échec du plan (vérification propre à ce module) — lisez l'erreur, mais n'appliquez pas une configuration `NONE` fonctionnelle : AnythingLLM ne peut pas s'exécuter sans PostgreSQL.
- `enable_postgres_extensions = true` avec `database_type = "MYSQL"` entraîne l'échec du plan.

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit une nouvelle version de secret tandis que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — toutes les connexions échouent jusqu'à ce que `db-create` soit réexécuté. Utilisez plutôt la rotation.
- Après une rotation, les pods conservent le mot de passe avec lequel ils ont démarré. Les nouvelles connexions à la base de données émanant d'un pod non redémarré échouent dès que l'ancien mot de passe cesse de fonctionner ; redémarrez la charge de travail après l'intervalle de synchronisation (l'étape ci-dessus s'en charge).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent en `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume à l'adresse IP privée de l'instance — ne supposez pas qu'elles correspondent d'une plateforme à l'autre.

#### Rétablir {#revert-14}

```hcl
application_database_name     = "anythingllmdb"
application_database_user     = "anythingllmuser"
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
db_password_env_var_name      = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

Désactiver la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (ayant fait l'objet d'une rotation) reste valide.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Ce que vous allez faire :** modifier le planning et la conservation du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir quel fichier est lu lors d'une restauration.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare de sauvegarde d'exemple pour AnythingLLM.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'il fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planning cron de sauvegarde en UTC. (ex. : '0 2 * * *' pour tous les jours à 2h du matin) |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à importer. (ex. : 'backup.sql') |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'auto') |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**Ce que couvre une sauvegarde.** Le CronJob d'export sauvegarde uniquement la base de données **PostgreSQL** — utilisateurs, espaces de travail, discussions et enregistrements de documents. Les fichiers importés, les documents analysés et l'index vectoriel LanceDB d'AnythingLLM résident sur le partage NFS (Lab 13) et ne font **pas** partie de l'export. Une base de données restaurée sans le contenu du partage correspondant possède des espaces de travail qui pointent vers des documents et des vecteurs absents.

Sur ce module, le formulaire affiche `backup_file` (un nom de fichier nu dans `gs://gcs-$SERVICE-backups/`, avec `backup.sql` par défaut) et le wrapper le transmet, de sorte que `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/<backup_file>`. Rien ne prépare ce fichier pour AnythingLLM ; consultez la section *Pour aller plus loin*.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour.** Le planning du CronJob et le paramètre de conservation du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu.
- **Restauration (lecture dans le code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Les valeurs chiffrées par AnythingLLM dans un dump provenant d'un autre déploiement nécessitent les clés `SIG_KEY`/`SIG_SALT` de ce déploiement ; copiez également le contenu de son partage NFS.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'interrompt avec l'erreur *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas une URI `gs://`.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Retour arrière {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Ce que vous allez faire :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant le respect de l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'il fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont exécutés. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-16}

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

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez vos scripts réels pour qu'ils puissent être exécutés à nouveau sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quels cas le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera que le Job ne trouvera rien.

#### Retour arrière {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel AnythingLLM s'exécute déjà, le basculer sur votre propre domaine si vous en avez un, et contrôler son IP statique.

**Ce que vous allez faire :** inspecter la Gateway, le certificat et la sonde de santé créés par le socle · passer éventuellement à votre propre domaine · apprendre l'effet d'un renommage de l'IP statique.
**Temps :** 30 min · **Coût :** un équilibreur de charge applicatif externe global et une IP statique globale — déjà inclus dans le socle · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'il fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE pour les règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Kubernetes Ingress pour les noms d'hôtes définis dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress de l'application. (ex. : ['anythingllm.example.com']) |
| `reserve_static_ip` | `true` | Oui | Provisionne une IP externe statique globale pour l'équilibreur de charge. Recommandé pour le mappage DNS de production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laisser vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut d'AnythingLLM : le socle s'exécute déjà derrière la Gateway** (Tâche 1, étape 3), de sorte que les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, puis soit la déplacer vers votre propre domaine (`application_domains = ["ai.example.com"]`, puis un enregistrement `A` pointant vers l'IP de la Gateway), soit, dans la section *Pour aller plus loin*, la désactiver. AnythingLLM ne nécessite aucun paramètre d'URL propre pour cela : le module ne lui en fournit aucun, et les pages qu'il sert utilisent l'adresse appelée par le navigateur.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous définissez un domaine : **Mise à jour** (avertissement : `enable_custom_domain` n'est pas modifiable sans recréer). La passerelle `$PREFIX-gateway` (Gateway), HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/ping

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/ping"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

Un test précédent a enregistré `/api/ping` répondant par un code 200 littéral à l'IP du pod, ce que cette sonde de santé exige. Aucun enregistrement ne liste les objets Gateway eux-mêmes ; les commandes ci-dessus constituent la preuve `App_GKE`.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods en contournant IAP ou Cloud Armor. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un véritable `LoadBalancer` doté de sa propre IP et `GKE_SERVICE_URL` bascule sur la nouvelle adresse au prochain démarrage du pod. Les navigateurs accèdent alors à AnythingLLM en HTTP simple, ce qui fait circuler le mot de passe `AUTH_TOKEN` en clair sur le réseau — non testé sur ce module et déconseillé.
- **Renommage de l'IP statique (non modifiable sans recréer) :** `static_ip_name = "lab-gke-ip"` réattribue la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour AnythingLLM.

#### Points de vigilance {#watch-out-for-17}

- Modifier l'adresse publique invalide tout ce qui a enregistré l'ancienne : favoris, widgets de chat intégrés et clients API pointant vers celle-ci.
- `timeout_seconds` (Lab 4) correspond au délai d'attente (timeout) backend de la Gateway ; les transferts de documents volumineux et les réponses lentes des modèles nécessitent une valeur supérieure au défaut de 300 s.
- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également mais ne possède pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Retour arrière {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Il s'agit de l'état du socle. Si vous avez désactivé la Gateway, la réactiver crée une nouvelle IP globale, un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la Tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`. Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (dans la Console uniquement — la création programmatique est dépréciée) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. Recommandé pour les déploiements AnythingLLM de production. |
| `iap_authorized_users` | `[]` | Oui | Liste d'autorisations des utilisateurs IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Liste d'autorisations des groupes IAP. (ex. : ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. Recommandé lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour l'IAP. Recommandé lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth lorsque l'IAP est activé. (ex. : 'help@example.com') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet se trouve dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle associé pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page de mot de passe d'AnythingLLM (tâche 2, étape 4). Un utilisateur ne figurant pas sur la liste voit une page de refus d'accès IAP.

#### Pour aller plus loin {#explore-further-18}

- **L'IAP bloque également les widgets de chat intégrables et les appelants d'API d'AnythingLLM.** Tout ce qui appelle AnythingLLM sans identité Google se voit refuser l'accès, l'IAP convient donc à une instance interne d'AnythingLLM utilisée via le navigateur.
- Essayez `enable_cdn = true` avec l'IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/api/ping` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service backend de la Gateway · voir les sondes SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une politique de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration pour un accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (avertissement : `enable_cloud_armor` n'est pas modifiable sans recréer). Si la Gateway n'était pas déjà active (lab 19 ramené en arrière), elle est créée à présent avec un certificat `nip.io`, et l'IP de l'équilibreur de charge régional est libérée. ~10 minutes, plus le temps de délivrance du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/ping"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le service (lab 19 *Pour aller plus loin*) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée ; si aucune autre fonctionnalité des groupes 19 à 21 ne maintient la Gateway, celle-ci est supprimée et une IP d'équilibreur de charge régional est réservée à nouveau (relire `LB_IP`).

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le rôle d'administrateur d'Access Context Manager au niveau de l'organisation est requis pour le déployeur, `admin_ip_ranges` ne doit pas être vide et, pour un projet imbriqué dans un dossier, `organization_id` est nécessaire. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique des périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès au réseau VPC-SC. (ex. : ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque défini sur true, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement s'il est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

**Update** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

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

2. **Ne procédez pas à un scale-out.** AnythingLLM exécute exactement un pod (`min_instance_count = max_instance_count = 1`) car son index LanceDB et ses fichiers résident sur un dossier partagé unique (Lab 4, Lab 13). Le module gère la spécification de la charge de travail et le HPA, de sorte qu'un `kubectl scale` manuel est ignoré. Pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Reconstruire l'image** en modifiant `application_version` via **Update** ; une nouvelle image est compilée à partir de cette version d'AnythingLLM (Lab 3) et le pod est remplacé (Recreate, prévoyez donc une courte interruption). Effectuez une sauvegarde au préalable.

4. **Redémarrer les pods** pour prendre en compte des secrets renouvelés ou une image repoussée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -iE 'migration|error' | tail -5   # migration and connection errors
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # AnythingLLM server and collector output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="anythingllm"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requête, la latence et l'intégrité du backend. Les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques pérennes et modes de défaillance observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions antérieures considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à **l'arrêt par une sonde (probe kill)**, et non à une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du pod (Tâche 2, étape 3).
- **AnythingLLM affiche une erreur après la connexion, ou le journal indique Prisma `P1000`/`P1001` :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot à froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (ResourceQuota d'espace de noms, Lab 8), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un littéral `200`, tandis que le kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP traversant l'équilibreur de charge.
- **Un paramètre a été « applied » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle) et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur « Missing Resource Identity After Update » :** un bogue de fournisseur. Relancez **Update** sans modifier les paramètres ; lors des tests, la deuxième exécution est allé au bout dans les deux cas.
- **Échec de la compilation ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple suite à des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de suppression (**Delete**)) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la Gateway et les IP statiques, la politique Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs thématiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL préparé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique du projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à AnythingLLM pour les tâches 3 à 6 {#anythingllm-specific-notes-for-tasks-36}

- **Les données sont réparties à deux endroits.** PostgreSQL stocke les utilisateurs, les espaces de travail et les discussions ; le partage NFS situé à l'adresse `/app/server/storage` stocke les documents et les vecteurs LanceDB. Une sauvegarde de l'un sans l'autre restaure des espaces de travail qui pointent vers des documents manquants (Lab 17).
- **Faites une sauvegarde avant de modifier `application_version`.** La nouvelle version modifie la base de données au démarrage. Effectuez d'abord un export de la base de données et une copie du partage (Lab 3).
- **Les quatre secrets d'AnythingLLM ne doivent pas être renouvelés à la légère.** `AUTH_TOKEN` est le mot de passe de connexion, `JWT_SECRET` signe les sessions, et `SIG_KEY`/`SIG_SALT` protègent les valeurs stockées par AnythingLLM (Lab 2, étape 6).
- **Les téléchargements échouent avec l'erreur `ENOENT … hotdir`.** `STORAGE_DIR` n'est pas `/app/server/storage`, ou le collecteur n'a pas été démarré à partir de `/app/collector` ; vérifiez `nfs_mount_path` (Lab 13) ainsi que les lignes du collecteur en haut du journal du pod.
- **Les documents sont répertoriés mais les réponses les ignorent, après un redémarrage.** Le dossier de stockage n'est pas persistant — le service NFS a été désactivé sans PVC (Lab 13, *Attention*) — ou vous êtes passé de NFS à un PVC (ou l'inverse) sans copier le dossier (Lab 7).
- **Pod Ready mais la Gateway renvoie 503.** Le chemin de vivacité ne répond plus par un code 200 littéral — vérifiez `liveness_probe` (Lab 10) et `HealthCheckPolicy`.
- **Pod jamais Ready.** Lisez le journal du pod : une erreur de connexion Prisma indique le sidecar proxy ou le job `db-init` ; `OOMKilled` indique que `container_resources` est trop petit (augmentez-le comme dans le Lab 4).
- **Démantèlement (Tear-down).** La suppression du déploiement supprime la base de données AnythingLLM. Effectuez d'abord un export (Lab 17) et copiez `/app/server/storage` si vous risquez d'avoir à nouveau besoin des espaces de travail.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne s'affichent jamais sur le formulaire ; ils sont définis par la plateforme.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'UI. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'humain pour l'UI de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent fidèlement 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux (false) pour le chemin de déploiement automatisé : la machine virtuelle Compute Engine NFS+Redis gratuite (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'à vrai (true), le déploiement échoue au moment de l'évaluation (plan) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs chargés de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base de l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'identifiant de déploiement est ajouté en suffixe pour garantir l'unicité entre les déploiements. (par ex., 'app-sql') |
| `sql_instance_name` | voir `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou utiliser l'instance intégrée (inline) créée par ce déploiement. |
| `quota_max_pvcs` | voir `"5"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est à vrai (true) et que workload_type est défini sur 'StatefulSet'. (par ex., '5') |
| `quota_max_services` | voir `"10"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de services. Utilisé uniquement lorsque enable_resource_quota est à vrai (true). (par ex., '10') |
| `quota_max_pods` | voir `"20"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de pods. Utilisé uniquement lorsque enable_resource_quota est à vrai (true). (par ex., '20') |
| `gke_cluster_selection_mode` | voir `"primary"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Stratégie utilisée pour sélectionner le cluster GKE cible lorsque gke_cluster_name n'est pas défini. Utilisez 'primary' pour cibler le premier cluster géré par Services_GCP trouvé (recommandé pour les projets à cluster unique), 'round-robin' pour répartir les déploiements de manière équitable sur plusieurs clusters, ou 'explicit' pour exiger que gke_cluster_name soit défini. (par ex., 'explicit', 'round-robin' ou 'primary') |
| `prereq_gke_subnet_cidr` | voir `"10.201.0.0/24"` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Plage CIDR pour le sous-réseau GKE intégré (inline) créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par ex., '10.201.0.0/24') |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service créateur pour les attributions IAM. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | Adresse e-mail du compte de service à emprunter (impersonate) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | voir `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper — la valeur par défaut `ALWAYS_ALLOW` du socle s'applique** (Lab 12). |
| `explicit_secret_values` | voir `{}` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | voir `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Chemin d'accès au répertoire contenant les scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `job_execution_wait_timeout` | voir `900` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de base de données (db-create) se termine avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai externe du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Substitution pour le CIDR du sous-réseau primaire VPC intégré (inline). Lorsqu'il est vide (par défaut), le socle dérive un /24 unique par déploiement à partir de l'identifiant de déploiement aléatoire. Définissez-le sur la valeur précédemment appliquée (par ex., '10.200.0.0/24') sur les déploiements existants pour éviter le remplacement des ressources. |
| `extra_service_ports` | voir `[]` | Oui | **Non transmis par ce wrapper — le Service ne possède que le port principal** (Lab 6). |
| `prereq_gke_master_cidr_override` | voir `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Substitution pour la plage d'IP privées du plan de contrôle du cluster GKE intégré (inline) (requise par enable_private_nodes — les projets gérés par RAD refusent les IP externes sur les instances de VM, les nœuds du cluster doivent donc être privés). Lorsqu'elle est vide (par défaut), le socle dérive un /28 unique par déploiement à partir de l'identifiant de déploiement aléatoire au sein de 172.16.0.0/12. Définissez-le sur la valeur précédemment appliquée sur les déploiements existants pour éviter le remplacement du cluster GKE. |
| `job_active_deadline_seconds` | voir `3600` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Budget de temps horloge pour un job Kubernetes, mesuré à partir de la création du job. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminez les alertes de surveillance vers les équipes et apposez des labels d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Renommez l'application et observez ce que `application_version` modifie — et ne modifie pas — dans l'image |
| Lab 4 — Runtime & Scaling | Découvrez pourquoi AnythingLLM exécute un seul réplica (pod), dimensionnez-le, choisissez entre VPA et HPA, et observez un changement de CPU/mémoire remplacer le réplica (pod) |
| Lab 5 — Environment Variables & Secrets | Injectez des configurations en clair et des secrets Secret Manager dans le réplica (pod) — comme une clé de fournisseur LLM — et observez les valeurs ayant l'apparence de secrets être automatiquement déplacées dans un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Configurez le Service Kubernetes, la stratégie de déploiement et la période de grâce, et verrouillez l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Déplacez le stockage d'AnythingLLM du partage NFS vers un disque persistant par réplica (pod) et **prouvez** que la base de connaissances survit au remplacement d'un réplica (pod) |
| Lab 8 — Resource Quota | Plafonnez l'espace de noms avec un ResourceQuota dimensionné de manière à ce qu'un redémarrage et les jobs du module tiennent toujours |
| Lab 9 — Reliability | Découvrez pourquoi le module omet le PodDisruptionBudget pour le réplica (pod) unique d'AnythingLLM, et lisez la répartition topologique sur la spécification du réplica (pod) |
| Lab 10 — Observability | Lisez les sondes `/api/ping` d'AnythingLLM, comprenez pourquoi le chemin de vivacité doit renvoyer un code littéral 200 pour la Gateway, et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Ajoutez vos propres jobs aux côtés (ou à la place) de `db-init`, un CronJob planifié, et un service compagnon joint par le réplica (pod) d'AnythingLLM via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; étudiez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Identifiez l'emplacement du partage NFS et la raison pour laquelle il doit rester à `/app/server/storage`, puis prouvez que les documents et les vecteurs survivent au remplacement d'un réplica (pod) |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le réplica (pod) avec GCS Fuse, écrivez dedans en tant qu'utilisateur applicatif non root et chiffrez-le avec CMEK |
| Lab 15 — Redis Cache | Activez Redis et observez précisément quelles variables atteignent le réplica (pod) d'AnythingLLM, avec et sans mot de passe |
| Lab 16 — Database Backend | Découvrez quels paramètres de base de données nomment réellement la base de données d'AnythingLLM, ajoutez des alias de connexion et exécutez une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Programmez le CronJob d'export de base de données, exécutez une sauvegarde à la demande et identifiez le fichier réellement lu lors d'une restauration |
| Lab 18 — Custom SQL Scripts | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données d'AnythingLLM |
| Lab 19 — Access & Networking | Inspectez l'équilibreur de charge Gateway API derrière lequel AnythingLLM s'exécute déjà, déplacez-le vers votre propre domaine et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une authentification Google devant AnythingLLM grâce à IAP |
| Lab 21 — Cloud Armor & CDN | Attachez un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls & Audit Logging | Activez l'audit logging du projet ; étudiez un périmètre VPC Service Controls en mode simulation (dry-run) |
