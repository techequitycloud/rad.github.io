---
title: "Wiki.js sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Wiki.js sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Wikijs_GKE.md @ ce7fdd13 sha256:fb10af126152 -->

# Wiki.js sur GKE Autopilot — Guide de lab {#wikijs-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Wikijs_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, l'essentiel de ce temps étant consacré à l'attente du build de l'image, du premier apply et du certificat de la Gateway ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 8 à 9 heures.

Wiki.js est un wiki open source pour les équipes : Markdown et édition visuelle, historique des pages, recherche et contrôle d'accès granulaire. Le module **Wiki.js on GKE Autopilot** compile une image personnalisée avec Cloud Build (`FROM requarks/wiki:2`, en ajoutant Chromium pour l'export PDF et un petit entrypoint) et l'exécute en tant que **Deployment** Kubernetes sur le cluster GKE Autopilot partagé, en écoutant sur le port **3000**, avec un HPA de 1 à 3 réplicas. Il s'appuie sur Cloud SQL pour **PostgreSQL 15** via un sidecar Cloud SQL Auth Proxy (l'application accède à la base de données sur `127.0.0.1`), et l'extension `pg_trgm` est installée dans sa base de données. Il est publié via une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. C'est un wrapper léger : les éléments spécifiques à Wiki.js (le Dockerfile et l'entrypoint, l'environnement `DB_TYPE=postgres` / `DB_SSL=false`, le job `db-init` qui crée le rôle et la base de données, et la requête `pg_trgm`) proviennent de la configuration d'application Wiki.js partagée, et tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

**Où Wiki.js conserve ses données.** Les pages, l'historique des pages, les ressources importées, les utilisateurs et les paramètres du site résident tous dans PostgreSQL. Le module monte également le partage **NFS** partagé sur `/mnt/nfs` (`enable_nfs = true`) et crée les buckets `gcs-<service>-data` et `gcs-<service>-storage`, mais rien dans le module ne pointe Wiki.js vers l'un d'eux, et le test du 2026-09-08 a révélé que le partage était totalement vide (voir *What was tested*). La variable d'environnement `HA_STORAGE_PATH = "/wiki-storage"` définie par le module n'est pas lue par Wiki.js et ce chemin n'existe pas dans le conteneur.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités d'édition de Wiki.js. C'est plusieurs labs en un : chacun déploie et vérifie une base de référence (baseline), puis choisit les labs de fonctionnalité qui l'intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Core (tâches 1 à 2).** Déployer une base de référence (baseline) avec les valeurs par défaut et la vérifier, y compris en vous connectant en tant qu'administrateur créé par le déploiement. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, apply, vérification, exploration et retour arrière. Ce module ne comporte pas de Groupe 8 (quota de ressources), il n'y a donc pas de Lab 8.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Wiki.js avec les valeurs par défaut, se connecter en HTTPS et identifier chaque ressource créée | 45–60 min | Baseline | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce (grace period), et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic | 30 min | Non | Aucun |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica (pod) et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir Wiki.js disponible pendant les mises à niveau de nœuds grâce à un PodDisruptionBudget, et apprendre quelles valeurs de PDB bloquent les drains | 20 min | Oui (un second réplica) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Constater que Wiki.js n'écrit rien sur le partage NFS qu'il monte, prouver que le partage lui-même persiste et évaluer l'opportunité de le désactiver | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis et observer exactement quelles variables atteignent le pod Wiki.js — lesquelles ne sont pas utilisées par Wiki.js lui-même | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre pourquoi `pg_trgm` ne peut pas être désactivé ici, identifier les paramètres de base de données inactifs, ajouter des alias de connexion et effectuer une véritable rotation de mot de passe | 40 min | Petit (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà Wiki.js, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Oui (LB global + IP, déjà dans la base de référence) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Wiki.js depuis la plateforme RAD, y accéder en HTTPS, vous connecter et localiser chaque ressource provisionnée dans le cluster et le projet.
- Expliquer où Wiki.js conserve ses données (PostgreSQL) et pourquoi le partage NFS ainsi que les buckets créés par le module n'en font pas partie.
- Modifier un groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la politique déployé.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module
  (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="wikijs"             # application_name (Group 3) — also the container name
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
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" \
  --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~secret-.*-${SERVICE}$" --format="value(name.basename())" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE  DBSecret=$DB_SECRET"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; relancez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). L'image Wiki.js est basée sur Node.js sur Alpine ; les vérifications au sein du pod ci-dessous utilisent uniquement `sh`, `wget` et `node` — ne comptez pas sur la présence de `python3` ou `psql` dans l'image.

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

Ce que les valeurs par défaut vous apportent : un pod Wiki.js (1 vCPU / 2 GiB) mis à l'échelle automatiquement de 1 à 3 pods par un HPA (`min_instance_count = 1`, `max_instance_count = 3`) ; un Deployment avec la stratégie de mise à jour `Recreate` (car NFS est monté) ; un sidecar Cloud SQL Auth Proxy ; une base de données PostgreSQL 15 et un utilisateur portant le nom du service, avec `pg_trgm` installé ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; le partage NFS monté sur `/mnt/nfs` ; les buckets `gcs-<service>-data` (valeur par défaut `storage_buckets` de ce module), `gcs-<service>-storage` (ajouté par la configuration de Wiki.js) et le bucket `gcs-<service>-backups` du socle, aucun d'eux n'étant monté ; le mot de passe de la base de données dans Secret Manager ; un CronJob nocturne d'export de base de données ; et un PodDisruptionBudget. Redis est désactivé.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Wiki.js (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste sur ses valeurs par défaut. Si un Wiki.js s'exécute déjà sur le même locataire (tenant) dans ce projet (par exemple la variante Cloud Run), attribuez à `tenant_id` une valeur différente — les deux variantes partagent un espace de noms sur un même locataire — et mettez à jour `TENANT` dans vos variables d'environnement de shell. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page de statut du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis build l'image Wiki.js avec Cloud Build, crée le secret du mot de passe de la base de données, l'espace de noms, les Kubernetes Secrets synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : les jobs `nfs-setup`, `db-create` et `db-extensions` du socle (`pg_trgm`), ainsi que le job `db-init` de Wiki.js (`postgres:15-alpine` exécutant `db-init.sh`, qui crée ou redéfinit le mot de passe du rôle et en fait le propriétaire de la base de données). Enfin, elle crée le Deployment et la Gateway. Wiki.js crée son propre schéma lors de sa première connexion. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de variables d'environnement de **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod (`2/2` : Wiki.js plus `cloud-sql-proxy`), aux jobs terminés `…-nfs-setup`, `…-db-create`, `…-db-extensions` et `…-db-init`, à un CronJob `…-db-export`, à un PDB et à une Gateway `${PREFIX}-gateway`. La section **Outputs** du déploiement affiche la même adresse que `service_url`.

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Wiki.js est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de poser un diagnostic.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID de projet d'un projet Google Cloud dans lequel le module GCP_Services a été déployé. Tous les noms de ressources, attributions IAM et activages d'API sont délimités à ce projet. (ex. : 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/healthz` sur le port 3000 est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness), ainsi que du test de santé de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"     # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"            # 200
   ```

   Vérifiez également le chemin de la sonde au niveau du pod, de la manière dont kubelet l'appelle (aucune redirection suivie) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "require('http').get('http://127.0.0.1:3000/healthz',r=>console.log(r.statusCode))"   # 200
   ```

   *La référence (baseline) du 2026-09-08 a enregistré la variante GKE comme saine, mais ne cite pas ces réponses ; c'est le fait que `/healthz` réponde aux sondes qui maintient le pod Ready et la Gateway active.* En attendant que le certificat soit `ACTIVE`, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`, puis `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/healthz`.

2. **Vérifiez les paramètres transmis à Wiki.js** (noms uniquement pour les secrets) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DB_TYPE DB_HOST DB_PORT DB_NAME DB_USER DB_SSL HA_STORAGE_PATH GKE_SERVICE_URL NFS_SERVER_IP REDIS_HOST; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^DB_PASS(WORD)?$"'
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'
   ```

   Attendu : `DB_TYPE=postgres`, `DB_HOST=127.0.0.1` (le sidecar proxy), `DB_PORT=5432`, `DB_NAME` et `DB_USER` égal au nom du service avec des tirets remplacés par des underscores (pas `wikijs` — les valeurs par défaut `DB_USER`/`DB_NAME` du module sont remplacées par celles du socle), `DB_SSL=false`, `GKE_SERVICE_URL` = votre URL `https://<a-b-c-d>.nip.io`, `REDIS_HOST` vide, et `DB_PASSWORD` parmi les noms. Wiki.js lit son mot de passe depuis `DB_PASS` ; le point d'entrée de l'image copie `DB_PASSWORD` dans `DB_PASS` au démarrage, de sorte que `DB_PASS` ne figure pas dans la spécification du pod (pod spec) — c'est le comportement attendu. Conteneurs : `wikijs` et `cloud-sql-proxy`.

3. **Connectez-vous en tant qu'administrateur.** Le déploiement a créé le compte avec l'e-mail indiqué dans `admin_email`. Lisez son mot de passe, puis ouvrez `$URL/login` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~wikijs-admin-password" --format="value(name)" | head -1)"
   ```

   Créez une page pour confirmer que les écritures fonctionnent.

4. **Prouvez que la page réside dans la base de données et non dans le pod.** Redémarrez la charge de travail et rechargez votre page :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls /mnt/nfs | wc -l; ls /wiki-storage 2>&1 | head -1'
   ```

   La page est toujours là et vous êtes toujours connecté ou pouvez vous reconnecter ; `/mnt/nfs` contient des entrées `0` et `/wiki-storage` n'existe pas. *C'est précisément ceci — une page créée via l'API GraphQL survivant à un redémarrage par rollover (rollout restart), un `/mnt/nfs` vide, et l'absence de `/wiki-storage` — qui a été observé dans la référence du 2026-09-08.*

5. **Consultez ce que la configuration de référence a provisionné :**

   ```bash
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
   kubectl get hpa,pdb -n "$NS"
   kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -5   # pg_trgm installed
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendez-vous à trouver les trois buckets listés dans la Tâche 1 (aucun d'eux n'est monté) et le secret du mot de passe de la base de données `secret-<instance>-$SERVICE`. Le mot de passe de l'administrateur se trouve dans le secret se terminant par `-wikijs-admin-password`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Destinataires des e-mails d'alerte Cloud Monitoring. Une liste non vide active également la surveillance : un canal de notification par e-mail par adresse, des alertes d'utilisation du CPU et de la mémoire, ainsi qu'un tableau de bord GKE. N'accorde aucun accès IAM. |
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

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord GKE dont le titre comporte le nom d'affichage de l'application. Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié le `App_GKE` (Groupe 2) ; non réexécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir les panneaux de requête et de processeur (CPU) bouger.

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

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** Le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"wikijs"` | **No** | Base de chaque nom associé à l'application (`SERVICE`, espace de noms, base de données, buckets, nom d'image). Sa modification crée un tout nouveau déploiement à côté de l'ancien avec une base de données vide. À définir uniquement lors de la création. |
| `application_display_name` | `"Wiki.js"` | Yes | Nom explicite de l'application. Affiché dans l'interface de la plateforme et les tableaux de bord de surveillance (ex. : « Customer Portal », « Wiki.js Knowledge Base »). |
| `application_description` | voir `variables.tf` | Oui | Description en texte libre pour la plateforme et la documentation. |
| `application_version` | `"2.5.311"` | Yes | Tag d'image. Avec `container_image_source = "custom"`, une nouvelle valeur déclenche un build Cloud Build et un déploiement (rollout). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Wiki.js (lab)"                     # shows up in the dashboard title
application_description  = "Wiki.js lab deployment"            # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Wiki.js (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Résultat attendu : le titre du tableau de bord contient `Wiki.js (lab)` ; la charge de travail est toujours `$SERVICE`. Le titre du site Wiki.js affiché dans le navigateur est défini dans l'onglet **Administration → General** de Wiki.js, et non par ce champ. *Vérifié le `App_GKE` (groupe 3) ; non re-exécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further-1}

- **Mise à jour de version (version bump) :** définissez `application_version = "2.5.312"` (n'importe quelle nouvelle valeur). Surveillez **Cloud Build → History** pour observer le nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. **La valeur nomme uniquement le tag d'image.** Le Dockerfile de Wiki.js est `FROM requarks/wiki:2` sans aucun argument de build, donc chaque build extrait la version amont `wiki:2` active à ce moment précis — `application_version` ne sélectionne pas une release de Wiki.js, et l'incrémenter peut mettre à niveau Wiki.js vers une version 2.x plus récente même si vous souhaitiez ne pas changer de version. Lisez la version en cours d'exécution sous **Administration → System Info** après le déploiement. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même extraite.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La configuration de base utilise la stratégie **Recreate** (NFS étant monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Wiki.js"
application_description  = "Wiki.js - The most powerful and extensible open source Wiki software"
application_version      = "2.5.311"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods Wiki.js en cours d'exécution ainsi que leur taille, et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le plancher et le plafond du HPA et observer l'apparition d'un second pod · modifier la taille du pod et voir son remplacement · apprendre quels champs d'exécution ce module affiche mais n'utilise pas.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | `false` provisionne l'infrastructure sous-jacente (base de données, stockage, espace de noms) sans la charge de travail. |
| `container_image_source` | `"custom"` | **Non** | `custom` compile (builds) avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue s'il est vide). |
| `min_instance_count` | `1` | Yes | HPA `minReplicas`. Le seuil minimal du HPA n'est jamais inférieur à 1 — `0` est traité comme 1 sur GKE. |
| `max_instance_count` | `3` | Oui | HPA `maxReplicas` ; également le plafond de coûts. Doit être ≥ min (vérification au moment du plan). |
| `container_image` | `"requarks/wiki:2"` | Yes | URI de l'image pour `prebuilt`, ou image source lors de la mise en miroir. |
| `container_port` | `3000` | Yes | Port sur lequel le conteneur écoute ; le Service le cible. Wiki.js écoute sur le port 3000. |
| `container_resources` | see `variables.tf` | Yes | Limites plus `cpu_request` optionnel, `mem_request` (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Par défaut, les requests sont égales aux limits. |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `true` | **No** | Copie une image externe dans Artifact Registry avant le déploiement (évite les limites de taux de Docker Hub). |
| `enable_cloudsql_volume` | `true` | Yes | Ajoute le sidecar Cloud SQL Auth Proxy ; l'application accède à la base de données sur `127.0.0.1`. Doit être `false` lorsque `database_type = "NONE"` (vérification au moment du plan). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre du chemin de socket (socket path). Sur GKE, le proxy écoute sur le TCP de boucle locale (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource Kubernetes Service. À utiliser pour une configuration avancée de GKE ou d'un équilibreur de charge qui n'est pas exposée comme un attribut Terraform direct (par ex. &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }). |
| `service_labels` | `{}` | Yes | Libellés (labels) personnalisés appliqués spécifiquement à la ressource Kubernetes Service. S'ajoutent à resource_labels et peuvent servir à l'imputation des coûts par service ou au regroupement opérationnel (par ex. &#123; category = "production", tier = "frontend" }). |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "3Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.* *Vérifié le `App_GKE` (groupe 4) ; non re-exécuté sur Wiki.js.*

**Plus d'un pod Wiki.js.** Le plafond par défaut du module est déjà de 3, mais il ne définit pas le paramètre `HA_ACTIVE` de Wiki.js, que la documentation amont de Wiki.js présente comme requis lorsque plusieurs instances partagent une même base de données (il leur permet d'échanger des modifications de configuration via PostgreSQL). Sans cela, un paramètre modifié par le biais d'un pod peut ne pas être visible par un autre tant que ce dernier n'a pas redémarré. Les pages elles-mêmes sont lues depuis la base de données partagée. Cela n'a **pas été mesuré** sur ce module ; lors d'un déploiement à plusieurs pods, vérifiez une modification de paramètre depuis une seconde session de navigateur, ou ajoutez `HA_ACTIVE = "true"` via `environment_variables` (Lab 5) et testez par vous-même.

#### Pour aller plus loin {#explore-further-2}

- **Absents de ce formulaire :** `enable_vertical_pod_autoscaling`, `timeout_seconds` (le délai d'attente du backend de l'équilibreur de charge) et `container_protocol` sont déclarés par ce module mais ne sont pas transmis au socle (voir l'annexe), de sorte que le VPA et le délai d'attente du backend restent aux valeurs par défaut du socle, quelle que soit la valeur définie.
- **Image pré-construite :** `container_image_source = "prebuilt"` avec `container_image = "requarks/wiki:2"` déploierait l'image amont mise en miroir dans Artifact Registry, sans le point d'entrée (entrypoint) de ce module. Cet entrypoint est celui qui copie `DB_PASSWORD` dans la variable `DB_PASS` lue par Wiki.js, de sorte que l'image amont démarrerait sans mot de passe de base de données. *Code uniquement — non exécuté.*

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- `container_port` doit rester `3000` : c'est l'emplacement où Wiki.js écoute et où pointent les sondes.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 3
container_resources = { cpu_limit = "1000m", memory_limit = "2Gi" }
```

L'HPA redimensionne le déploiement à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | see `variables.tf` | Yes | Variables d'environnement simples sur le conteneur de l'application. `$(GKE_SERVICE_URL)` à l'intérieur d'une valeur est remplacé par l'URL du service. |
| `secret_environment_variables` | `{}` | Yes | Nom de la variable d'environnement → **nom du secret** Secret Manager. La valeur est synchronisée dans le Secret de l'espace de noms `<PREFIX>-secrets` et injectée avec `secretKeyRef` ; le compte de service (SA) de la charge de travail se voit accorder l'accès à chaque secret nommé. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Yes | Nombre de secondes à attendre après la création ou la mise à jour d'un secret avant que les étapes dépendantes ne s'exécutent. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/healthz"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/healthz / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/healthz
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` non résoluble empêche un pod de démarrer. *Vérifié le `App_GKE` (groupe 5) ; non re-exécuté sur Wiki.js.*

**Les variables propres à Wiki.js survivent à votre table de correspondances.** La valeur par défaut `environment_variables` du module liste `DB_TYPE`, `DB_PORT`, `DB_USER`, `DB_NAME`, `DB_SSL` et `HA_STORAGE_PATH`, mais la configuration de Wiki.js fournit celles dont Wiki.js a besoin lui-même et fusionne votre table par-dessus, de sorte que le remplacement de la table par les trois clés `LAB_*` ne supprime pas `DB_TYPE=postgres`. Ne définissez pas `DB_TYPE`, `DB_HOST` ou `DB_SSL` ici à moins de vouloir modifier la façon dont Wiki.js se connecte.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}   # or restate the module default; Wiki.js's own keys come from its configuration either way
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** basculer l'affinité de session · définir le délai de grâce (grace period) · activer la segmentation réseau et prouver que Wiki.js dessert toujours les requêtes et accède toujours à sa base de données.
**Temps :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `service_type` | `"LoadBalancer"` | **No** | `LoadBalancer` (IP L4 externe), `ClusterIP` (interne), `NodePort`. Tant qu'une Gateway est utilisée (lab 19, CDN ou Cloud Armor), `LoadBalancer` est créé en tant que `ClusterIP`, faisant de la Gateway la seule entrée publique. |
| `workload_type` | `null` | **No** | `Deployment` ou `StatefulSet`. Voir le lab 7. |
| `termination_grace_period_seconds` | `30` | Yes | Période de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **No** | Crée la NetworkPolicy `<PREFIX>-namespace-isolation` restreignant le trafic entrant et sortant (ingress et egress). |
| `namespace_name` | `""` | **No** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : toute mise à jour qui le modifierait est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Yes | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
enable_network_segmentation      = true
```

`extra_service_ports` et `deployment_timeout` sont déclarés par ce module mais ne sont pas transmis au socle (voir l'annexe) : Wiki.js dessert tout sur un seul port, et le délai de déploiement (rollout timeout) reste à la valeur par défaut du socle.

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->3000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic and the database still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"            # 200
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                   # 200 — Wiki.js reconnected to PostgreSQL through the proxy
```

Connectez-vous ensuite à Wiki.js et ouvrez une page : cette lecture passe par le proxy Cloud SQL, ce qui prouve la règle de trafic sortant (egress) vers la base de données. La NetworkPolicy autorise explicitement les plages de l'équilibreur de charge et des sondes de santé, le trafic client sur le port du conteneur, le DNS, le protocole HTTPS vers les API Google, le trafic sortant vers l'IP privée réelle de Cloud SQL et vers un hôte Redis si un tel hôte est configuré. *Vérifié le `Odoo_GKE`, qui a ajouté les règles Cloud SQL et Redis ; non re-exécuté sur Wiki.js.*

**`deployment_strategy` fonctionne ici**, malgré sa description indiquant qu'il n'est pas référencé : le module le transmet au socle. Laissé `null`, la stratégie est `Recreate` car NFS est monté.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et redémarrez la charge de travail : deux pods se chevauchent brièvement. Wiki.js n'écrit rien sur le partage, de sorte que le chevauchement ne crée pas de conflits d'accès aux fichiers — `Recreate` est déduit uniquement parce qu'un partage est monté. Les deux pods utilisent toutefois la base de données simultanément ; évitez donc cette configuration lors d'une mise à niveau de version, moment où le nouveau pod migre le schéma.
- Tant que la Gateway est active (référence), `service_type` n'a aucun effet visible : un paramètre `LoadBalancer` est créé en tant que `ClusterIP`. Accédez directement au service avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `configure_service_mesh` est déclaré par ce module mais n'est pas transmis au socle, il n'y a donc pas d'option de maillage de services ici.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur à partir du pod de remplacement. Wiki.js n'a pas besoin de disque en soi — ses données sont dans PostgreSQL —, ce lab exerce donc la plateforme et non une exigence de Wiki.js.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | `true` ajoute un modèle de PVC par réplica (per-pod) et sélectionne automatiquement `StatefulSet` (le plan échoue si `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement où le PVC est monté — requis lorsqu'il est activé ; doit différer de `nfs_mount_path` et de tout montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez à null pour utiliser le StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée `<SERVICE>-headless` (`clusterIP: None`) pour un DNS stable par réplica. |
| `stateful_pod_management_policy` | `null` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` | Oui | `RollingUpdate` ou `OnDelete`. |
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup` : Kubernetes rend le groupe de volumes accessible en écriture pour ce GID et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application sans privilèges (non-root) d'écrire. |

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
stateful_fs_group              = 1000            # Wiki.js runs as uid 1000 (the image's USER); a non-zero GID makes the PVC writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthz"   # 200 — still serving
```

*Vérifié sur `Odoo_GKE` (StatefulSet + PVC HDD,
`stateful_fs_group` correspondant à l'UID de l'application) ; non réexécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *« Un conteneur ne peut pas monter deux volumes sur le même chemin. »*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas du stockage partagé. Les pages de Wiki.js ne sont affectées dans aucun des deux cas, car les deux pods lisent la même base de données.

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
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · apprendre quelles valeurs de PDB bloquent indéfiniment les drainages (drains).
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée le PDB `<PREFIX>-pdb`. Ignoré automatiquement lorsque `max_instance_count` vaut 1. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester actif. Un nombre doit être strictement inférieur à `max_instance_count` (vérification au moment du plan). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

`enable_topology_spread` et `topology_spread_strict` sont déclarés par ce module mais ne sont pas transmis
au socle (voir l'annexe), aucune contrainte de répartition n'est donc ajoutée ici.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est mis à jour et le HPA passe l'échelle à 2. Environ 5 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous risquez de voir l'erreur « Missing Resource Identity » du provider — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

La référence possède déjà un PDB (`enable_pod_disruption_budget = true` avec
`max_instance_count = 3`). *Vérifié sur `App_GKE` (Groupe 9) ; non réexécuté sur Wiki.js.* Lisez la note du lab 4 sur `HA_ACTIVE` avant de conserver deux pods Wiki.js.

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count = 1
max_instance_count = 3
pdb_min_available  = "1"
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | **Actif sur ce module.** Le wrapper le transmet à la configuration de Wiki.js en tant que sonde de vivacité, ce qui pilote les sondes de vivacité **et** de disponibilité (readiness) ainsi que la `HealthCheckPolicy` de la Gateway. Par défaut `HTTP /healthz`, 60/5/30/3 (délai initial / délai d'attente / période / seuil d'échec). |
| `startup_probe_config` | voir `variables.tf` | Oui | **Actif sur ce module** (transmis à la configuration de Wiki.js en tant que sonde de démarrage). Par défaut `HTTP /healthz`, 60/5/10/3. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Test de disponibilité Cloud Monitoring : `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Créé uniquement lorsqu'il y a un hôte public stable (voir Attention). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

Sur la plupart des wrappers, ces deux paramètres sont inactifs et un élément `liveness_probe` distinct pilote les sondes ;
sur Wiki.js, le wrapper mappe `health_check_config` sur la sonde de vivacité et
`startup_probe_config` sur la sonde de démarrage, les modifier ici modifie donc réellement le pod.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthz"
  initial_delay_seconds = 30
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 30, timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions. *Les temps des sondes atteignant le pod, le test de disponibilité et l'alerte ont été vérifiés sur `App_GKE` (Groupe 10) ; non réexécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further-7}

- Remplacez `uptime_check_config.path` par `/healthz` et comparez — sur GKE, cela réussit (contrairement à Cloud Run, où le frontal intercepte `/healthz`), mais un chemin de test (probe-only) prouve moins de choses qu'une vraie page.
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-7}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de test qui renvoie 3xx ou 204 maintient kubelet satisfait mais fait échouer le test de santé de la Gateway, qui nécessite un 200 littéral — et sur ce module, la Gateway est active dès le début, un mauvais chemin fait donc répondre le site par 503 derrière un pod Ready. Conservez `/healthz`.
- Ne raccourcissez pas trop le délai initial de la sonde de démarrage en dessous de la valeur par défaut : lors de son premier démarrage, Wiki.js crée son schéma dans PostgreSQL avant de répondre.

#### Rétablir {#revert-7}

```hcl
startup_probe_config = { enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 3 }
health_check_config  = { enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un sidecar `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs `<SERVICE>-<name>`. Champs : `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (par défaut true), `needs_secrets` (par défaut true). Vos jobs s'exécutent en parallèle des jobs intégrés ; un nom identique en remplace un. |
| `cron_jobs` | `[]` | Yes | CronJobs `<SERVICE>-<name>` : `schedule` (UTC), `image`, `command`, `args`, ressources, `concurrency_policy` (`Forbid`), limites d'historique, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **No** | Deployments + Services `<SERVICE>-<name>` supplémentaires dans l'espace de noms. L'application obtient `<NAME>_URL = http://<SERVICE>-<name>:<port>` (ou `output_env_var_name`). Les champs incluent `image`, `port`, `env_vars`, `secret_env_vars`, les ressources, le dimensionnement (scaling), `persistent_volume` et les sondes. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "db-init.sh"   # from the Wiki.js configuration's scripts folder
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60; echo'
# <!DOCTYPE html>...
```

*L'ordre, le CronJob et une URL de composant frère (sibling) injectée ont été vérifiés sur `App_GKE`
(Groupe 11) et une chaîne à trois niveaux fournie par l'appelant
sur `Odoo_GKE` ; non réexécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en même temps** que les éléments intégrés `db-init` et `wiki-prepare`. Un job portant le même nom **remplace** le job intégré et doit donc accomplir la même tâche.
- Les services frères et les Jobs supplémentaires ne sont pas des fonctionnalités de Wiki.js ; Wiki.js ne lit pas `NGINX_URL`.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods frères sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []    # empty restores Wiki.js's own db-init job
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Crée une connexion GitHub Cloud Build et un déclencheur (trigger) qui compile et déploie lors d'un push. Nécessite `github_repository_url` (vérification lors du plan). |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | PAT utilisé pour créer la connexion lors du premier apply ; stocké dans Secret Manager (`secret-<SERVICE>-github-token`) et réutilisé. |
| `github_app_installation_id` | `""` | Yes | Installation de l'application Cloud Build GitHub (recommandé pour les organisations). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **No** | Remplace les déploiements directs par un pipeline Cloud Deploy. Nécessite `enable_cicd_trigger` (vérification lors du plan). |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Stages : `name`, `target_name`, `namespace` (défaut `<SERVICE>-<stage>`), `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. La suppression d'un stage de la liste supprime la base de données et les buckets de ce stage. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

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

#### Pour aller plus loin {#explore-further-9}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-9}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Constater que Wiki.js n'écrit rien dans le partage NFS monté par le module, prouver que le partage lui-même persiste après un remplacement de pod, et décider si cette application en a besoin.

**Vous allez :** confirmer que le partage est monté et vide · prouver que le partage lui-même persiste après un remplacement de pod · voir ce que sa désactivation changerait pour Wiki.js.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Monte le partage NFS Services_GCP (sous-arbre délimité à l'application `/share/<SERVICE>`) dans le pod et les Jobs qui le demandent. Rend également l'hôte Redis par défaut disponible. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (vérification au moment de la planification). |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **No** | Utiliser une machine virtuelle NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour une VM NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

Examinez d'abord le partage de référence — Wiki.js s'exécute dessus depuis la tâche 1 :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /mnt/nfs; ls -A /mnt/nfs | wc -l'   # an NFS mount, 0 entries
```

Déplacez ensuite le point de montage pour observer le comportement de la plateforme :

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"
nfs_volume_name = "lab-nfs-vol"
```

`job_active_deadline_seconds` est déclaré par ce module mais n'est pas transmis au socle.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Nothing else uses it here: Redis is off
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty
```

*Un élément `/mnt/nfs` vide et une page survivant à un redémarrage par déploiement (rollout restart) avec les données dans PostgreSQL ont
été observés dans la référence du 2026-09-08 ; l'écriture, le redémarrage et la lecture
sur le partage lui-même sont vérifiés sur `Odoo_GKE`.*

#### Pour aller plus loin {#explore-further-10}

- **Désactivation du partage.** Sur Wiki.js avec Redis désactivé, rien ne dépend du partage, `enable_nfs = false` supprime donc un montage qui ne contient aucune donnée et la stratégie déduite devient `RollingUpdate` (vérifiez `.spec.strategy.type`). Cette opération n'est pas sûre pour les mises à jour : le pod est recréé. Le module le maintient actif par défaut ; l'enregistrement du 2026-09-08 l'a jugé superficiel mais inoffensif et l'a laissé intentionnellement. *Code uniquement sur Wiki.js.*
- Si vous activez également Redis (lab 15) sans `redis_host`, laissez NFS actif : l'hôte Redis par défaut **est** le serveur NFS.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
enable_nfs      = true
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Interrupteur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **No** | Buckets nommés `gcs-<SERVICE>-<name_suffix>` : `location`, `storage_class`, `force_destroy` (par défaut **true**), `versioning_enabled`, `lifecycle_rules`, `public_access_prevention`, `uniform_bucket_level_access`, `cors`. **La suppression d'une entrée détruit ce bucket et ses objets.** |
| `gcs_volumes` | `[]` | **No** | Montages GCS Fuse : `name`, `bucket_name` (vide = l'entrée `storage_buckets` dont le `name_suffix` est égal à `name`), `mount_path`, `readonly`, `mount_options` (par défaut `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). |
| `manage_storage_kms_iam` | `false` | **No** | Crée (ou réutilise) un trousseau KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit la CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé Artifact Registry ; elle s'applique uniquement à un registre que ce module crée lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Yes | Protection de rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Yes | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Yes | Même portée que ci-dessus. |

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
  # writable by Wiki.js's non-root user (uid 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE` (Groupe 14) ; non réexécuté sur Wiki.js.*

**Ce que Wiki.js fait avec un bucket.** Rien par défaut : les images et fichiers importés sont stockés dans
PostgreSQL, et aucun des buckets du module (`-data`, `-storage`, `-backups`) n'est monté ou fourni
à Wiki.js. Wiki.js peut synchroniser du contenu vers Google Cloud Storage via son propre module **Administration →
Storage** (Stockage), configuré dans l'interface utilisateur de Wiki.js avec des identifiants que vous fournissez ; cela ne relève pas de ce
module.

#### Pour aller plus loin {#explore-further-11}

- Supprimez les options `uid`/`gid`/mode et écrivez à nouveau. Sur un Deployment, le point de montage appartient alors à root et le processus Wiki.js (uid-1000) obtient généralement `Permission denied` — le pilote GKE FUSE ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root. (Sur un StatefulSet avec `stateful_fs_group` défini, le groupe fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # the module default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître sous forme de secret.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun. Wiki.js 2 n'utilise pas Redis, ce lab inspecte donc la configuration injectée par la plateforme ; il ne modifie en rien le comportement de Wiki.js.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis comme magasin de sessions applicatives et backend de cache. Lorsque la valeur est true, configurez redis_host et redis_port pour qu'ils pointent vers votre instance Redis. Recommandé pour les déploiements de production nécessitant des sessions persistantes ou du cache au niveau de l'application. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par l'application pour le stockage des sessions et le cache. Requis lorsque enable_redis est à true. Remplacez cette valeur par un hôte Redis externe tel qu'une instance Memorystore (par exemple, '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Yes | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le secret explicite est mis à jour et le pod est redémarré (rolling). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Dans la base de référence (`enable_redis = false`), aucune de ces variables n'existe. Avec `enable_redis = true` et sans mot de passe, le pod obtient `REDIS_HOST` (le serveur NFS), `REDIS_PORT` et `REDIS_URL` ; la définition de `redis_auth` remplace `REDIS_URL` par un secret `REDIS_AUTH`. *Vérifié sur `App_GKE` (Groupe 15) ; non réexécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_redis = false` (la valeur par défaut) : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour Wiki.js.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-12}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-12}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** Découvrir comment la base de données PostgreSQL de Wiki.js est câblée, quels paramètres de base de données sont inactifs ou verrouillés par la configuration de Wiki.js, et faire pivoter le mot de passe de la base de données sans perturber Wiki.js.

**Vous allez :** relire l'extension `pg_trgm` et comprendre pourquoi elle ne peut pas être désactivée · ajouter des alias de connexion · confirmer que `application_database_name`/`_user` ne renomment rien · activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run de rotation et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer l'application pour prendre en compte la nouvelle valeur du secret. Permet à la réplication Secret Manager de se terminer avant que l'application ne se reconnecte. (par ex., 90) |
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Utilisez 'POSTGRES' ou 'MYSQL' pour déployer la dernière version prise en charge, une version spécifique telle que 'POSTGRES_15' ou 'MYSQL_8_0' pour des déploiements épinglés à une version, ou 'NONE' pour ignorer entièrement le provisionnement de la base de données. |
| `application_database_name` | `"wikijs"` | Oui | **Inactif** : la base de données porte toujours le nom défini par `SERVICE`. |
| `application_database_user` | `"wikijs"` | Oui | **Inactif** : l'utilisateur porte toujours le nom défini par `SERVICE`. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe généré (16 à 64). **Le modifier sur un déploiement en cours d'exécution rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit relancé. |
| `enable_postgres_extensions` | `true` | Oui | Exécute le job `db-extensions`. **Ne peut pas être désactivé ici :** la configuration de Wiki.js demande également des extensions, et le socle effectue un OU logique entre les deux, de sorte que `false` ne change rien. |
| `postgres_extensions` | `["pg_trgm"]` | Oui | Extensions à créer dans la base de données de l'application. Une liste non vide remplace l'élément `["pg_trgm"]` de la configuration de Wiki.js ; une liste vide y recourt par défaut. Conservez `pg_trgm` dans toute liste que vous définissez. |
| `enable_mysql_plugins` | `false` | Yes | Active l'installation des plugins MySQL listés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de MySQL (ex. : 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_mysql_plugins est true et que database_type est une variante de MySQL (ex. : ['audit_log', 'validate_password']). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Comment Wiki.js obtient sa base de données.** Le job `db-create` du socle crée la base de données et le rôle
nommés d'après le service ; le job `db-init` de Wiki.js (ré)initialise ensuite le mot de passe du rôle à partir du secret
et en fait le propriétaire de la base de données ; `db-extensions` crée `pg_trgm`. Le pod obtient `DB_HOST=127.0.0.1`
(le sidecar proxy), `DB_PORT`, `DB_NAME`, `DB_USER` et `DB_PASSWORD` ; le point d'entrée de l'image
copie `DB_PASSWORD` dans `DB_PASS`, qui est le nom lu par Wiki.js, et `DB_TYPE=postgres` /
`DB_SSL=false` proviennent de la configuration de Wiki.js.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_postgres_extensions     = false               # try to switch the extension job off (see Verify)
db_host_env_var_name           = "WIKI_DB_HOST_ALIAS"
db_port_env_var_name           = "WIKI_DB_PORT_ALIAS"
db_user_env_var_name           = "WIKI_DB_USER_ALIAS"
db_password_env_var_name       = "WIKI_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "WIKI_DB_NAME_ALIAS"
application_database_name      = "labwikidb"         # set to prove it is inert
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

Wiki.js ne lit jamais lui-même les noms d'alias ; ils illustrent le mécanisme que vous utiliseriez pour une application qui
attend des noms de variables différents.

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le job de rotation `<service>-pw-rotator` et le déclencheur Eventarc
`<service>-pw-rot-trigger` sont créés, et Wiki.js redémarre avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# The extension job is still there and pg_trgm is still installed
kubectl get job "$SERVICE-db-extensions" -n "$NS"
kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -5

# Aliases equal the standard variables; DB_NAME is still the service name, not labwikidb
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
  'echo "$DB_HOST=$WIKI_DB_HOST_ALIAS $DB_NAME=$WIKI_DB_NAME_ALIAS $DB_USER=$WIKI_DB_USER_ALIAS"; [ "$DB_PASSWORD" = "$WIKI_DB_PASSWORD_ALIAS" ] && echo "password alias matches"'
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labwikidb   # 0

# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Résultat attendu : le job d'extensions existe toujours — `enable_postgres_extensions = false` est combiné (OU logique) avec l'élément `true` de la configuration
propre de Wiki.js, l'extension reste donc demandée ; il s'agit du code du module,
lu ici plutôt que mesuré. Les alias correspondent ; `labwikidb` n'a jamais été créé.

Exécutez maintenant une rotation complète :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Wiki.js so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                     # 200
```

Connectez-vous ensuite et ouvrez une page : une page lue après le redémarrage prouve que Wiki.js s'est authentifié avec le
mot de passe ayant subi une rotation. Le point d'entrée recopie `DB_PASSWORD` dans `DB_PASS` à chaque démarrage, de sorte qu'aucun
fichier de configuration Wiki.js ne doit être modifié. *Une rotation réelle suivie d'un redémarrage a été vérifiée
sur `Odoo_GKE` (Groupe 16) ; non
réexécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further-13}

- Définissez `postgres_extensions = ["pg_trgm", "unaccent"]` (conservez `pg_trgm`) et lisez le
  journal du job `db-extensions` pour les deux. Une liste vide ne supprime rien — elle revient par défaut à
  l'élément `["pg_trgm"]` de la configuration de Wiki.js. *Extensions sur GKE vérifiées sur `Odoo_GKE`.*
- Surveillez le journal de redémarrage pour y voir les lignes de connexion à la base de données de Wiki.js avec
  `kubectl logs -n "$NS" "$WL" -c "$APP" | head -40`.

#### Points de vigilance {#watch-out-for-13}

- **Redémarrer après une rotation.** Le pod en cours conserve le mot de passe avec lequel il a démarré ; dès que l'ancien
  mot de passe est désactivé, les nouvelles connexions à la base de données issues de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base échouent jusqu'à la réexécution du job de configuration de la base. La rotation (ci-dessus) constitue la
  méthode officielle pour renouveler le mot de passe.
- `application_database_name` / `application_database_user` ne changent rien ; la base de données et l'utilisateur
  sont toujours nommés d'après le service (`printenv DB_NAME` indique le nom réel). Les entrées `DB_USER` et
  `DB_NAME` dans la valeur par défaut `environment_variables` du module sont remplacées de la même manière.
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle de planification),
  et Wiki.js est configuré ici pour PostgreSQL uniquement (`DB_TYPE=postgres`). Les paramètres MySQL de
  ce groupe ne s'appliquent pas à lui.

#### Rétablir {#revert-13}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]
db_host_env_var_name           = ""
db_port_env_var_name           = ""
db_user_env_var_name           = ""
db_password_env_var_name       = ""
db_name_env_var_name           = ""
application_database_name      = "wikijs"
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

La désactivation de la rotation supprime le job et le déclencheur ; le mot de passe actuel (ayant subi la rotation) reste valide.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Programmer l'export de la base de données, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Ce que vous allez faire :** modifier la planification et la rétention du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · comprendre ce qu'implique une restauration.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment de la planification). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes (Oui) | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `backup_format` | `"sql"` | Yes | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données et de NFS s'exécute. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |

Étant donné que chaque page, ressource, utilisateur et paramètre de Wiki.js se trouve dans PostgreSQL, l'exportation de la base de données constitue une
sauvegarde complète du contenu du wiki.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Le calendrier, la rétention et l'exportation ont été vérifiés sur `Odoo_GKE`, Groupe 17 ; non réexécutés sur Wiki.js.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde réalisée par ce module contient la base de données, et avec elle l'intégralité du contenu du wiki : pages, ressources, utilisateurs et paramètres. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un deuxième déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   lance pas Wiki.js.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de Wiki.js :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et ouvrez la page que vous avez créée dans la tâche 2. Les mots de passe de l'ancien site s'appliquent, celui de l'administrateur aussi ; le mot de passe présent dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

L'URL du site (Site URL) est un paramètre de la base de données, il s'agit donc toujours de l'adresse de l'ancien site : modifiez-la sous **Administration → General**.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Wiki.js.*

#### Pour aller plus loin {#explore-further-14}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que le disque partagé (Wiki.js n'y conserve rien) sous `nfs_files/`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-14}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-14}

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

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute le Job `<SERVICE>-custom-sql-scripts`, en exécutant chaque fichier `.sql` situé sous le préfixe dans l'ordre lexicographique. Nécessite une base de données, un bucket et un chemin (vérifications au moment de la planification). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket contenant les scripts ; le module lui accorde `roles/storage.objectViewer` pour le compte de service de la charge de travail. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe à l'intérieur du bucket ; une valeur vide est refusée car elle n'exécuterait silencieusement rien. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter en tant qu'utilisateur de base de données racine (pour `CREATE EXTENSION`, les rôles, etc.) au lieu de l'utilisateur de l'application. |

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

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Vérifié sur `Odoo_GKE` (Groupe 18 — un correctif a ajouté l'attribution de bucket dédiée) ; non réexécuté sur Wiki.js.* Utilisez vos propres noms de table : Wiki.js possède les tables de cette base de données, et un script qui les modifie peut altérer le fonctionnement de Wiki.js lors de son prochain démarrage.

#### Pour aller plus loin {#explore-further-15}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS unaccent;` indiquent quand root est nécessaire (`pg_trgm` est déjà installé par le module).

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge global Gateway API par lequel Wiki.js est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le déplacer vers votre propre domaine.

**Vous allez :** relire la Gateway déjà créée par le socle · voir sa sonde de santé refléter la sonde de vivacité de Wiki.js · ajouter votre propre domaine et mettre à jour l'URL du site (Site URL) de Wiki.js · comprendre l'effet du renommage de l'IP statique.
**Temps :** 30 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale (déjà présents dans le socle) · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds et pods GKE. Utilisées pour cibler les règles de pare-feu VPC. La balise par défaut 'nfsserver' est requise pour la connectivité NFS lorsque enable_nfs est à true. Ajoutez des balises supplémentaires selon les besoins pour des règles de pare-feu personnalisées (par exemple, ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Active la passerelle (`gke-l7-global-external-managed`) avec des écouteurs HTTP et HTTPS ainsi qu'un certificat Certificate Manager. En l'absence de `application_domains`, l'hôte est l'adresse `<a-b-c-d>.nip.io` en minuscules avec tirets de l'IP de la passerelle. |
| `application_domains` | `[]` | **No** | Vos noms d'hôtes ; chacun nécessite un enregistrement DNS `A` pointant vers l'IP de la passerelle avant que le certificat ne puisse être émis. |
| `reserve_static_ip` | `true` | Oui | Réserve une IP statique : `<SERVICE>-lb-ip` (régionale) pour un LoadBalancer standard, `<SERVICE>-gateway-ip` (globale) pour la Gateway. |
| `static_ip_name` | `""` | **Non** | Remplace le nom de la ressource IP. Le renommage libère l'ancienne adresse et en réserve une **nouvelle** — l'IP et l'hôte `nip.io` changent. |

#### Étape 1 — Configurer {#step-1--configure-16}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["wiki.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Un certificat Certificate Manager pour votre domaine est ajouté à la table de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`). Une fois qu'il est résolu, modifiez **Site URL** dans Wiki.js sous **Administration → General** pour indiquer la nouvelle adresse : Wiki.js construit les liens à partir de l'URL que le déploiement a enregistrée sur le nouveau site, et non à partir de la requête.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *La Gateway, le certificat `nip.io`, la sonde de santé mise en miroir, les domaines personnalisés et le renommage d'IP statique ont été vérifiés sur `App_GKE` (Groupe 19) ; non réexécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further-16}

- **Confirmez qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactivez la Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP globale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée, et le Service devient un `LoadBalancer` de niveau 4 en HTTP simple. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`, et mettez à jour l'URL du site (Site URL) de Wiki.js en conséquence. Réactivez-la ensuite. *Code uniquement sur Wiki.js.*
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` n'affiche aucune nouvelle balise, NFS est toujours monté). Malgré sa description, la balise `nfsserver` n'est pas ce qui fait fonctionner NFS.

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP de l'équilibreur de charge régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS, les signets et l'URL du site (Site URL) de Wiki.js en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, un retour arrière réattribue une adresse à la Gateway (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (tâche 1, étape 3) et mettez à jour l'URL du site (Site URL). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (la valeur par défaut du socle, `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan (plan-time guards) s'activent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Wiki.js. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com' (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | Google Groups autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé (par ex., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth. Requis (vérification au moment du plan). |
| `iap_oauth_client_secret` | `""` | Oui | Stocké en tant que Secret Kubernetes `<SERVICE>-iap-oauth`. Requis (vérification au moment du plan). |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth lorsque les utilisateurs sont redirigés pour s'authentifier via IAP. Obligatoire lorsque enable_iap là à true. Doit être une adresse e-mail valide ou une adresse de groupe Google. (par ex., 'help@example.com') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez Wiki.js (sa page de connexion ou sa page d'accueil) — IAP est une seconde barrière, et non un remplacement des comptes Wiki.js. Un utilisateur ne figurant pas sur la liste voit s'afficher une page de refus d'accès IAP. IAP est le moyen le plus simple d'empêcher un inconnu d'atteindre l'assistant de configuration en premier. *Les vérifications au moment de l'apply (plan-time guards) ont été vérifiées sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20) ; non réexécuté sur Wiki.js.*

#### Pour aller plus loin {#explore-further-17}

- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.
- L'API GraphQL de Wiki.js (`/graphql`) ainsi que tous les webhooks ou appelants d'API se trouvent également derrière IAP ; les appelants ne disposant pas d'une identité Google figurant sur la liste se voient refuser l'accès.

#### Rétablir {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway exécutée par le socle · trouver la règle associée au service backend de la Gateway · observer les sondes SQLi/XSS passer du code 200 au code 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité de pare-feu d'application web (WAF) Cloud Armor frontée par un équilibreur de charge HTTPS global. Offre une protection contre les menaces du Top 10 de l'OWASP, une atténuation des attaques DDoS et des contrôles de liste blanche/noire d'IP. Une fois activé, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages d'adresses IP CIDR autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre sur liste blanche les plages IP de bureau ou de VPN pour un accès direct à l'application ou à Cloud SQL (par ex., ['203.0.113.0/24', '198.51.100.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | N'active que le chemin de la Gateway. Le `GCPBackendPolicy` ne comporte pas de champ CDN, de sorte que le service de backend conserve `enableCDN: false` tant que vous n'activez pas le CDN vous-même. S'exclut mutuellement avec IAP. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (attention : `enable_cloud_armor` ne gère pas les mises à jour sans risque). La Gateway est déjà active dans le socle, seule la stratégie est donc créée et attachée. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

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

*Vérifié sur `App_GKE` (Groupe 21) ; non réexécuté sur Wiki.js.* L'éditeur de Wiki.js publie du Markdown et du HTML qui peuvent ressembler à une tentative de sonde XSS pour le WAF ; si l'enregistrement d'une page renvoie 403, lisez le champ `enforcedSecurityPolicy` du journal des requêtes avant d'assouplir quoi que ce soit.

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-18}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée. La passerelle (Gateway) est conservée, car `enable_custom_domain = true` la maintient en place.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsque cette option est définie sur true, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, ce qui empêche l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journaliser les violations sans les bloquer. Conserver `true` jusqu'à ce que les journaux soient propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement ADMIN_WRITE par défaut. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-19}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée et les réplas sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une courte interruption). N'oubliez pas que le build démarre toujours à partir de l'amont `requarks/wiki:2` (Lab 3), et exportez d'abord la base de données (Lab 17) : Wiki.js migre son schéma au démarrage et il n'y a aucun moyen automatique de revenir en arrière.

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

7. **Inspectez la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc depuis gcloud et depuis la propre page **Administration → System Info** de Wiki.js plutôt que de vous connecter depuis votre station de travail :

   ```bash
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Wiki.js server log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="wikijs"` pour l'application seule, ou `severity>=ERROR` en cas d'échecs.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez le tableau de bord GKE nommé d'après le déploiement dans **Monitoring → Dashboards**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, plus votre alerte du Lab 10) ainsi que **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par réplica.

3. **Vue de l'équilibreur de charge** — la Gateway est active dans la base de référence (Lab 19), donc **Network services → Load balancing** affiche le taux de requêtes, la latence et la santé des backends, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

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
- **Wiki.js enregistre une erreur de connexion à la base de données ou la page affiche une erreur au lieu du wiki :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL du NetworkPolicy. Après une rotation de mot de passe, redémarrez les réplas (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending pod) :** les événements `kubectl describe pod` indiquent la raison — `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Une `Pending` de PVC sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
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

---

### Notes spécifiques à Wiki.js pour les tâches 3 à 6 {#wikijs-specific-notes-for-tasks-36}

- **Jour 2 : le contenu, c'est la base de données.** Un export de base de données (Lab 17) constitue la sauvegarde de chaque page,
  ressource, utilisateur et paramètre. Le partage NFS et les buckets `-data`/`-storage` ne contiennent rien
  qui appartienne à Wiki.js, il n'y a donc rien d'autre à sauvegarder.
- **Jour 2 : URL du site.** Wiki.js stocke l'URL du site ; le déploiement la définit sur un nouveau site. Chaque fois que
  l'adresse publique change (Lab 19 : domaine personnalisé, renommage d'IP statique, désactivation de la Gateway),
  mettez-la à jour sous **Administration → General**, sinon les liens et les redirections pointeront vers l'ancien hôte.
- **Jour 2 : mises à niveau.** L'image est reconstruite à partir de l'amont `requarks/wiki:2` chaque fois que
  `application_version` change (Lab 3), de sorte qu'une mise à niveau peut faire passer Wiki.js à une version 2.x plus récente.
  Exportez d'abord.
- **Dépannage : Wiki.js ne démarre pas et les journaux indiquent que des paramètres sont manquants.** Wiki.js est connecté à une base de données vide ou endommagée : vérifiez `DB_NAME` et `DB_HOST` dans le pod (Tâche 2, étape 2) et le journal du job `db-init`.
- **Dépannage : `password authentication failed` dans le journal de Wiki.js.** Le `DB_PASSWORD`
  du répla et la base de données ne sont pas synchronisés — généralement après une rotation sans redémarrage, ou après avoir modifié
  `database_password_length` (Lab 16). Redémarrez la charge de travail ; si cela ne suffit pas, relancez le
  job de configuration de la base de données (Tâche 3, étape 6) ou le job `db-init` de la même manière, ce qui réinitialise le
  mot de passe du rôle à partir du secret actuel.
- **Dépannage : Gateway 503 avec un répla Ready.** La sonde de santé de la Gateway appelle le chemin indiqué dans
  `health_check_config` et s'attend à un code 200 littéral ; sur Wiki.js, il s'agit de `/healthz`. Si vous l'avez modifié
  (Lab 10), remettez-le comme avant.
- **Suppression : conservez d'abord un export.** Les buckets du déploiement, y compris
  `gs://gcs-$SERVICE-backups/`, sont supprimés avec lui, et la base de données est détruite. Téléchargez tout
  export que vous souhaitez conserver avant de procéder à la suppression.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** (Non) | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Spécifiez les noms des modules dont dépend ce module. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `110` | **No** | Spécifiez le coût du module. |
| `require_credit_purchases` | `false` | **No** | Définissez sur true pour exiger l'achat de crédits. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. Doit disposer des autorisations IAM nécessaires dans le projet cible. Remplacez-le par un compte de service spécifique au projet pour les déploiements de production. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `enable_vertical_pod_autoscaling` | `false` | Oui | Active le scaling automatique vertical des pods (Vertical Pod Autoscaling - VPA), qui ajuste automatiquement les requêtes de CPU et de mémoire pour les pods en fonction de l'utilisation observée. Recommandé pour les clusters GKE Autopilot, qui facturent selon la consommation réelle des ressources — des requêtes correctes réduisent les coûts. Laissez à false pour gérer manuellement les requêtes de ressources via container_resources. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend avant de renvoyer une erreur de délai d'attente (timeout). À augmenter pour les opérations de longue durée telles que le traitement de fichiers ou les imports par lots. Plage valide : 0–3600. (ex. : 300) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le protocole standard HTTP/1.1 (par défaut pour la plupart des applications), ou 'h2c' pour HTTP/2 en clair (requis pour les services gRPC). Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (Multi-Cluster Services - MCS) en créant un ServiceExport pour l'application. Permet de consommer le service depuis d'autres clusters GKE du même parc (fleet). Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `configure_service_mesh` | `false` | Oui | Active l'injection de maillage de services Istio pour l'espace de noms de l'application. Lorsque défini sur true, le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel déployer l'application. Lorsqu'il est défini, cible directement ce cluster. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP à l'aide de gke_cluster_selection_mode, ou permettez au module de créer un cluster intégré (inline) s'il n'en existe aucun. (ex. : 'gke-cluster-1') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection du cluster. Stratégie de choix du cluster cible (par ex. 'explicit', 'round-robin' ou 'primary'). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes ou le StatefulSet termine son déploiement (rollout) lors d'un apply. À augmenter pour les clusters qui téléchargent de grandes images ou pour les pods ayant des temps de démarrage longs. (ex. : 1800) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Oui | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application, limitant le total de CPU, de mémoire et le nombre d'objets que l'application peut consommer. Empêche une charge de travail unique de monopoliser les ressources du cluster dans les environnements partagés. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes de CPU autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes de CPU. Utilisé uniquement lorsque enable__resource_quota est à true. Accepte la notation de quantité de CPU Kubernetes. (ex. : '4', '4000m') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Oui | Total des limites de CPU autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limites de CPU. Utilisé uniquement lorsque enable__resource_quota est à true. Doit être supérieur ou égal à quota_cpu_requests. (ex. : '8', '8000m') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes de mémoire. Utilisé uniquement lorsque enable_resource_quota est à true. Accepte la notation de quantité de mémoire Kubernetes. (ex. : '4Gi', '8192Mi') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limites de mémoire. Utilisé uniquement lorsque enable_resource_quota est à true. Doit être supérieur ou égal à quota_memory_requests. (ex. : '8Gi', '16384Mi') Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de pods. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (par ex. '20') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de services. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (par ex. '10') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est défini sur true et que workload_type est défini sur 'StatefulSet'. (par ex. '5') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'elle est définie, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou utiliser l'instance intégrée créée par ce déploiement. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée créée lorsqu'aucune instance existante n'est trouvée. L'identifiant de déploiement est ajouté pour garantir l'unicité entre les déploiements. (par ex. 'app-sql') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par ex. '10.201.0.0/24') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes TopologySpreadConstraints Kubernetes à la spécification du pod, répartissant les pods de manière équitable entre les zones de nœuds GKE. Améliore la disponibilité en évitant que tous les réplicas ne soient regroupés dans un seul domaine de défaillance. Recommandé pour les déploiements de production avec min_instance_count > 1. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique (topology spread constraint). Lorsque défini sur true, les pods sont rejetés avec « DoNotSchedule » si la contrainte de répartition ne peut pas être satisfaite. Lorsque défini sur false, utilise « ScheduleAnyway », permettant aux pods d'être placés même si la répartition est imparfaite. Utilisé uniquement lorsque enable_topology_spread est à true. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur vrai (true) et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, utilise le répertoire de scripts intégré au module si laissé vide. À surcharger lors de la fourniture de scripts personnalisés depuis un module wrapper. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Façonner le service Kubernetes (ports, affinité), la stratégie de déploiement progressif et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un enchaînement écriture-redémarrage-lecture |
| Lab 9 — Reliability | Maintenez Wiki.js disponible lors des mises à niveau de nœuds avec un PodDisruptionBudget, et apprenez quelles valeurs de PDB bloquent les drains |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Constatez que Wiki.js n'écrit rien sur le partage NFS qu'il monte, prouvez que le partage lui-même persiste, et pesez le pour et le contre de sa désactivation |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Redis Cache | Activez Redis et observez exactement quelles variables atteignent le répla Wiki.js — variables que Wiki.js n'utilise pas lui-même |
| Lab 16 — Database Backend | Comprenez pourquoi `pg_trgm` ne peut pas être désactivé ici, quels paramètres de base de données sont inertes, ajoutez des alias de connexion et effectuez une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Inspectez l'équilibreur de charge Gateway API derrière lequel Wiki.js s'exécute déjà, déplacez-le vers votre propre domaine et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
