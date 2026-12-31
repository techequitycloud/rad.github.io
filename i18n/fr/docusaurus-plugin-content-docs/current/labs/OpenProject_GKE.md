---
title: "OpenProject sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez OpenProject sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/OpenProject_GKE.md @ ce7fdd13 sha256:7b7cafbad226 -->

# OpenProject sur GKE Autopilot — Guide de lab {#openproject-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenProject_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 50 à 70 minutes, dont la majeure partie passée à attendre le premier déploiement (la migration de base de données d'OpenProject et l'initialisation s'exécutent sous forme de job pouvant durer jusqu'à 30 minutes) et le certificat `nip.io` ; chaque lab de fonctionnalité prend 15 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

OpenProject est une suite open-source de gestion de projets et de collaboration d'équipe : packages de travail, chronologies de Gantt, tableaux agiles, wikis, suivi du temps et budgets. Il s'agit d'une application Ruby on Rails sur PostgreSQL. Le module **OpenProject sur GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, avec un sidecar Cloud SQL Auth Proxy connecté à Cloud SQL pour PostgreSQL 15, un partage NFS pour les pièces jointes et un équilibreur de charge Gateway API avec un certificat géré par Google `nip.io` en façade. Les éléments spécifiques à OpenProject proviennent de la configuration partagée de l'application OpenProject :

- une image personnalisée légère buildée `FROM openproject/openproject` (release `16.6.10` lorsque `application_version`
  est `latest`). Son point d'entrée compose le fichier `DATABASE_URL` de Rails à partir des variables `DB_*`
  de la plateforme, définit `OPENPROJECT_HOST__NAME` à partir de l'URL de service injectée, efface l'autorisation d'hôte Rails, puis lance le **processus web uniquement** (`./docker/prod/web`, Puma sur le port 8080). Le worker d'arrière-plan propre à OpenProject s'exécute à côté dans le même conteneur ; il n'y a pas d'Apache, pas de memcached et pas de Redis ;
- deux init jobs : `db-init` (crée le rôle et la base de données, accorde `cloudsqlsuperuser`, installe `pg_trgm` et `btree_gist` dans `pg_catalog`) et `db-migrate` (exécute `rake db:migrate db:seed`
  avec la propre image de l'application, ce qui crée le schéma et l'administrateur par défaut) ;
- un secret généré, `SECRET_KEY_BASE`, qui signe les sessions et chiffre les colonnes et ne doit jamais changer après le premier démarrage ;
- `OPENPROJECT_ATTACHMENTS__STORAGE__PATH`, pointé vers le montage NFS afin que les pièces jointes survivent au remplacement des pods.

Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de gestion de projet d'OpenProject. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris la première connexion. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3–6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer OpenProject avec les valeurs par défaut, y accéder en HTTPS, vous connecter en tant qu'administrateur initialisé et trouver toutes les ressources créées | 50–70 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des étiquettes d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs et comprendre quels champs d'identité et de version ne doivent pas changer sur un déploiement contenant des données | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms d'OpenProject avec une NetworkPolicy, ajuster les délais d'arrêt et de déploiement, et comprendre pourquoi NFS conserve la stratégie `Recreate` | 25 min | Non | Service mesh / MCS optionnel (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives fonctionnent toujours | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes d'OpenProject, comprendre pourquoi le chemin de vivacité doit renvoyer un code 200 littéral pour la passerelle (Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Lire les init jobs ordonnés d'OpenProject (et comprendre pourquoi il ne faut pas les remplacer), ajouter un CronJob planifié et un service connexe que le pod atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le partage de pièces jointes d'OpenProject, observer le chemin des pièces jointes le suivre et prouver que les fichiers survivent au remplacement d'un pod | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec une CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis (OpenProject ne l'utilise pas) et voir exactement quelles variables atteignent le pod, avec et sans mot de passe | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier les paramètres de base de données qui nomment réellement la base d'OpenProject, lire les extensions installées par ses init jobs et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande et identifier le fichier lu lors d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà OpenProject, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Oui (LB global + IP, déjà dans la base de référence) | Domaine propre optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont d'OpenProject avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et observer ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (politique Armor, LB) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer OpenProject depuis la plateforme RAD, y accéder en HTTPS, vous connecter en tant qu'administrateur initial et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant l'objet Kubernetes, le job, le compartiment (bucket), le secret ou la règle déployé(e).
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'à la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toute autre saisie — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="openproject"        # application_name (Group 3) — also the container name
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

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

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la tâche 1 définit également `LB_IP` sur celle-ci. OpenProject redirige le HTTP simple vers HTTPS, utilisez donc `$URL/health_checks/default` partout où vous souhaitez un code 200 rapide.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres nommés par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sécurisée ou non (Update-safe).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des propres métadonnées du module. Un champ marqué comme sûr pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marqueur affiche un avertissement avant sa modification, car le changement peut détruire ou remplacer une ressource (un compartiment, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec un erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifiez en lisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'ademarque de terminaison (endpoint), ou une opération écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Une application réussie (verte) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod OpenProject (2 vCPU / 4 Gio) mis à l'échelle automatiquement de 1 à 5 pods par un HPA ; un Deployment doté de la stratégie de mise à jour `Recreate` (car NFS est monté) ; un conteneur d'accompagnement Cloud SQL Auth Proxy, permettant à OpenProject d'atteindre PostgreSQL sur `127.0.0.1` ; le partage NFS monté sur `/opt/openproject/storage` et `OPENPROJECT_ATTACHMENTS__STORAGE__PATH` défini sur le même chemin ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`), qui définit également `OPENPROJECT_HTTPS=true` ; une base de données PostgreSQL 15 et un utilisateur nommé d'après le service ; les secrets `SECRET_KEY_BASE` et de mot de passe de base de données dans Secret Manager ; un compartiment `gcs-<service>-data` (provenant du `storage_buckets` par défaut ; OpenProject ne l'utilise pas) et le `gcs-<service>-backups` du socle ; un CronJob nocturne d'export de base de données ; ainsi qu'un PodDisruptionBudget. Redis est désactivé — OpenProject conserve sa file d'attente de jobs dans PostgreSQL.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **OpenProject (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image OpenProject avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les compartiments, et exécute les jobs uniques : le `db-create` du socle, puis `db-init` et `db-migrate` (`rake db:migrate db:seed`, dotés de 2 vCPU / 2 Gio et d'un délai maximal de 30 minutes). L'application (apply) attend les deux. C'est seulement ensuite que le Deployment est créé, afin que Puma démarre sur un schéma déjà migré ; si la migration avait échoué, Rails refuserait de démarrer en présence de migrations en attente et le déploiement échouerait bruyamment. Enfin, la Gateway est créée. Un premier déploiement prend environ **30 à 45 minutes**.

   > Sur un cluster tout neuf, la première application peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement une seconde application compatible Kubernetes ; attendez-vous à deux phases d'application dans les logs.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et recherchez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service OpenProject est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner l'IAP (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et le certificat `nip.io` prend généralement de 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de diagnostiquer quoi que ce soit.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (ex. 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (ex. prod, dev, t1) — la limite est fixée par la contrainte de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez qu'OpenProject fonctionne via la passerelle (Gateway). L'endpoint de santé d'OpenProject ne répond qu'une fois que
   Rails a démarré et s'est connecté à PostgreSQL ; `/` redirige :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health_checks/default"     # expect 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$URL/"      # a redirect
   ```

   Dans l'enregistrement du 12-09-2026, `/health_checks/default` a répondu **200** et `/` a répondu **301** vers
   HTTPS lors d'appels à l'intérieur du cluster en HTTP simple. Via la passerelle HTTPS, `/` vous dirige
   vers la page de connexion ; la cible de redirection exacte n'a pas été enregistrée.

2. Vérifiez ce que le point d'entrée a déduit. `DATABASE_URL` ne figure pas dans la spécification du pod ; il est généré au
   démarrage :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" | head -20
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo OPENPROJECT_HTTPS=$OPENPROJECT_HTTPS; echo ATTACH=$OPENPROJECT_ATTACHMENTS__STORAGE__PATH; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER'
   ```

   Attendez-vous aux lignes de log `[cloud-entrypoint] DATABASE_URL: TCP loopback 127.0.0.1:5432` et
   `[cloud-entrypoint] Installed allow-all-hosts initializer`, ainsi qu'à un bloc de configuration dont
   `OPENPROJECT_HOST__NAME` est votre nom d'hôte `nip.io`. Dans le pod, `GKE_SERVICE_URL` est égal à
   `$URL`, `OPENPROJECT_HTTPS=true`, `ATTACH=/opt/openproject/storage`, `DB_HOST=127.0.0.1`
   (le sidecar proxy), et `DB_NAME`/`DB_USER` sont les noms que le socle a déduits du
   nom du service.

3. Vérifiez le chemin de la sonde sur le pod, de la même manière que kubelet l'appelle (Host = l'IP du pod). L'image est
   basée sur Ruby, utilisez donc `ruby` :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ruby -rnet/http -e \
     'puts Net::HTTP.get_response(URI("http://127.0.0.1:8080/health_checks/default")).code'
   # 200
   ```

   C'est le chemin utilisé par le test de santé de la passerelle (lab 10). Il doit renvoyer un code 200 littéral.

4. Confirmez que les jobs d'initialisation se sont terminés et que le seeder s'est exécuté :

   ```bash
   kubectl get jobs -n "$NS"                                  # db-init and db-migrate COMPLETIONS 1/1
   kubectl logs -n "$NS" job/"$SERVICE"-db-migrate --all-containers | tail -20
   ```

5. **Première connexion.** Ouvrez `$URL` dans un navigateur. Le seeder d'OpenProject (`db:seed`, exécuté par
   `db-migrate`) crée le compte **`admin`** avec le mot de passe généré par le déploiement
   (`gcloud secrets versions access latest --secret=<admin_password_secret>` ; le nom du secret se trouve
   dans les sorties du déploiement) et demande d'en définir un nouveau lors de la première connexion. Créez ensuite un projet et un
   élément de travail (work package) pour confirmer que les écritures atteignent la base de données.

6. **Les pièces jointes atterrissent sur le NFS.** Attachez un petit fichier à l'élément de travail (work package), puis recherchez-le sur le
   partage :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /opt/openproject/storage; find /opt/openproject/storage -type f | head'
   ```

   L'enregistrement du 12-09-2026 a prouvé la liaison lorsqu'OpenProject a créé son propre répertoire `files/` sur
   le partage ; un import via l'interface utilisateur n'a pas été testé à cet endroit.

Ce que le socle a provisionné, en un coup d'œil :

```bash
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~$PREFIX" --format="value(name)"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" | grep -i "${APP}"
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à toutes les ressources créées par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant se voir accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Paires clé-valeur de libellés appliquées à toutes les ressources (par ex. &#123; environment = "dev", team = "support" }). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur les objets de type espace de noms (namespace), Deployment, compte de service (service account) et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health_checks/default" >/dev/null; done`) pour observer l'évolution des graphiques de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement à l'envoi d'alertes. L'accès à l'application est contrôlé par l'IAP (lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier les informations affichées aux opérateurs concernant OpenProject sans perturber aucun nom de ressource, et identifier quels champs d'identité et de version ne doivent pas être modifiés sur un déploiement contenant des données.

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils s'affichent · comprendre pourquoi `application_name` est fixe · observer l'effet de `application_version` sur ce build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le paramètre `support_users` du lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"openproject"` | **Non** | Identifiant interne de l'application. Doit être en minuscules (par ex. 'openproject'). |
| `application_display_name` | `"OpenProject"` | Oui | Nom lisible par l'humain pour l'application (par ex. 'OpenProject'). |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'application (par ex. 'OpenProject project management on GKE Autopilot'). |
| `application_version` | `"latest"` | Oui | Version d'OpenProject à exécuter, sous forme de tag exact de son image. 'latest' correspond à la version testée '16.6.10', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que '16' suit chaque nouvelle version sans test préalable et n'est pas recommandé. |

**Ce que fait `application_version` sur ce module.** Il s'agit du tag `openproject/openproject` avec lequel l'image est construite `FROM` (l'argument de build `OPENPROJECT_VERSION`) et du tag attribué à l'image construite.
OpenProject publie des tags numériques (`16`, `16.6.10`, etc.) et **aucun** tag `latest`, le module associe donc la valeur par défaut `latest` à la version exacte `16.6.10`. Saisissez une version complète publiée, jamais une chaîne arbitraire : un tag qui n'existe pas fera échouer Cloud Build.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab OpenProject"                   # shows up in the dashboard title
application_description  = "OpenProject lab deployment"        # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail (workload). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Lisez la version et effectuez un export avant de la modifier.** Confirmez le tag actuel avec `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'` (il se termine par `:16.6.10`). **`db-migrate` s'exécute à nouveau lorsque son image change, et préserve vos données.** Le job est recréé chaque fois que sa définition ou son image change, et son image transporte `application_version`. Il commence par compter les utilisateurs : seule une base de données dépourvue de tout utilisateur (une première installation qui n'a jamais abouti) est effacée. Sur un site déjà installé, il conserve tout et applique les migrations de la nouvelle version. Ce comportement est déduit du code ; il n'a pas été testé en conditions réelles. Les migrations ne pouvant pas être annulées, effectuez d'abord un export (lab 17).

#### Points de vigilance {#watch-out-for-1}

- Une mise à jour de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un nouvel espace de noms (namespace), une nouvelle base de données et de nouveaux secrets — incluant un nouveau `SECRET_KEY_BASE` — et rend les anciens orphelins.
- Les migrations d'OpenProject ne peuvent pas être rétrogradées ; ne passez jamais à une version majeure antérieure.
- Un changement de version reconstruit l'image et recrée le job `db-migrate`, qui applique les migrations de la nouvelle version tout en conservant vos données (voir *Explore further*). Effectuez d'abord un export (lab 17).
- Le socle utilise la stratégie **Recreate** (le stockage NFS est monté), ce qui signifie qu'un déploiement de version entraîne une brève interruption pendant l'arrêt de l'ancien pod avant le démarrage du nouveau.

#### Rétablir {#revert-1}

```hcl
application_display_name = "OpenProject"
application_description  = "OpenProject - Open-source project management and team collaboration platform on GKE Autopilot"
application_version      = "latest"     # only if you changed it (throwaway deployments only)
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de réplicas de pods exécutés et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres d'exécution sont appliqués uniquement lors de la création de la charge de travail.

**Vous allez :** augmenter le minimum et le maximum du HPA et observer l'apparition d'un second pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA dont le minimum est supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans risque (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical de pods (VPA) pour l'ajustement automatique des demandes de CPU et de mémoire. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur ('prebuilt' ou 'custom'). |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. (par exemple, 1) |
| `max_instance_count` | `5` | Oui | Nombre maximal de réplicas de pods. (par exemple, 5) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image compilée ou par défaut. |
| `container_port` | `8080` | Oui | Port TCP sur lequel OpenProject écoute à l'intérieur du conteneur. Par défaut, 8080 (le port d'écoute par défaut de Puma — ce module exécute Puma directement via docker/prod/web, en contournant le proxy Apache de l'image tout-en-un sur le port 80). |
| `container_resources` | voir `variables.tf` | Oui | Limites et requêtes de CPU/mémoire pour le conteneur OpenProject. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un pod backend. (par exemple, 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du service Kubernetes. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry. Toujours activé pour OpenProject (image Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du socket Unix de Cloud SQL Auth Proxy. (par exemple, '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource de service Kubernetes. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "6Gi"          # OpenProject's default is 4Gi; do not go below it
  cpu_request  = "1000m"
  mem_request  = "4Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à deux pods en une à deux minutes. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec le message *'enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED'*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found** (Aucune ressource trouvée).
- **Image précompilée :** `container_image_source = "prebuilt"` avec un paramètre `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image précompilée doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucune modification.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous laissez les requêtes indéfinies, elles prennent la valeur des limites.
- Le produit `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL. Chaque pod OpenProject ouvre jusqu'à `RAILS_MAX_THREADS` (5) connexions, plus celles de son worker d'arrière-plan.
- Chaque pod OpenProject exécute sa propre part de jobs d'arrière-plan dans un worker situé aux côtés du serveur web, de sorte que la mise à l'échelle horizontale augmente également le traitement des jobs.
- `container_port` doit rester `8080` : le module exécute Puma directement et Puma écoute sur le port 8080. Le port 80 correspond à l'Apache de l'image tout-en-un, que ce module ne démarre pas.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 5
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA réduit l'échelle à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable sans risque (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur OpenProject. (par exemple, &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… vers le secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par exemple, '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret. (par exemple, 30) |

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

**Update**. Le secret est ajouté au SecretSync, les secrets Kubernetes sont mis à jour et le pod est redéployé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<ip-with-dashes>.nip.io/db / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<ip-with-dashes>.nip.io/db
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : une variable `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes s'effectue environ toutes les **120 s**, donc en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner aucun secret — il programme uniquement des notifications.
- OpenProject lit un grand ensemble de variables `OPENPROJECT_*` (les doubles soulignés marquent l'imbrication, par exemple `OPENPROJECT_ATTACHMENTS__STORAGE__PATH`). Celles-ci fonctionnent en tant que variables `environment_variables` en clair ; en tant que `secret_environment_variables`, le double souligné est rejeté par la synchronisation. Veillez donc à conserver les secrets sous des noms à simple souligné.
- **N'insérez jamais `SECRET_KEY_BASE` ici.** Le module l'injecte déjà à partir de son propre secret ; le modifier rendrait chaque session et chaque colonne chiffrée illisibles.
- Les valeurs mises en rotation atteignent le secret Kubernetes en 2 minutes environ, mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms OpenProject avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de l'équilibreur de charge.

**Vous allez :** activer la segmentation réseau ; prouver qu'OpenProject accède toujours à Cloud SQL et que le chemin de la Gateway fonctionne toujours ; ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. (par ex., 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer le conteneur de force. (par ex., 60) |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par ex., 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : `RollingUpdate` ou `Recreate`. Null déduit `Recreate` lorsque NFS est monté, `RollingUpdate` sinon. **Ce module le transmet** au socle, bien que la description de son formulaire indique toujours "Not referenced". |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 90      # default 60; let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"   # created as ClusterIP while the Gateway is on
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), donc OpenProject redémarre (Recreate : une brève interruption). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# OpenProject can still reach the database through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health_checks/default"            # 200
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- bash -c \
  'PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -U "$DB_USER" -d "$DB_NAME" -tAc "select 1"'   # 1
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 90
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre OpenProject directement — cela devrait expirer (délai dépassé) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health_checks/default`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas update-safe : les modifier déplace l'application (et recrée la Gateway ainsi que son IP réservée). Si vous les fixez jamais, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` exécute brièvement deux pods OpenProject sur le même partage NFS et la même base de données lors d'une mise à jour, tous deux exécutant des jobs d'arrière-plan. Le paramètre `Recreate` déduit évite précisément cela ; ne le surchargez que si vous acceptez le chevauchement. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente fait échouer l'apply ou ne fait rien d'utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à chaque réplica son propre disque de bloc persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le remplaçant.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans la spécification du StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. (par ex., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin à l'intérieur du pod où le PVC par pod est monté. (par ex., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass pour les PVC du StatefulSet. (par ex., 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables. Utilise par défaut la logique intégrée du module lorsqu'il est null. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création des pods dans le StatefulSet. Valeur par défaut 'OrderedReady' lorsqu'il est null. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est null. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définir à 0 pour laisser non défini. |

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
stateful_fs_group              = 1000            # OpenProject's web process runs as the image's non-root `app` user
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une brève interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health_checks/default"   # 200 — still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les compagnons de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas du stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement affiche un apply vert et ne change rien.
- Modifier `stateful_pvc_storage_class` par la suite n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut repose sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec *"Missing Resource Identity After Update"* (un bug du provider). Le changement a généralement pris effet : lancez **Update** à nouveau sans modification ; il se termine.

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

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour arrêter de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner la quantité totale de CPU, de mémoire et d'objets que l'espace de noms peut consommer, avec une marge suffisante pour absorber les déploiements normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · consulter l'utilisation en direct par rapport à ce quota · constater le refus par le plan d'une valeur de mémoire exprimée en nombre entier simple.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un objet ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, par ex. « 4Gi »). |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, par ex. « 8Gi »). |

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

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Résultat attendu : `Used` indique que le ou les pods en cours d'exécution — l'application et le sidecar proxy — se situent largement sous la limite `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant toute modification.
- Servez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Prévoyez une taille adaptée au pic et non à l'état stable.
- Un quota ajusté exactement à l'ensemble des pods en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Permettre à l'application de continuer à répondre lors d'interruptions volontaires, telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec une PDB (PodDisruptionBudget) autorisant exactement une seule éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · identifier quelles valeurs de PDB bloquent définitivement les drainages de nœuds.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un objet Kubernetes PodDisruptionBudget pour limiter l'indisponibilité simultanée des pods. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors d'interruptions volontaires (par ex., « 1 », « 50% »). |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes TopologySpreadConstraints pour répartir uniformément les pods entre les zones. |
| `topology_spread_strict` | `false` | Oui | Lorsque défini sur true, utilise « DoNotSchedule » pour whenUnsatisfiable. |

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

**Update**. La PDB est mise à jour, le modèle de pod intègre les contraintes de répartition (ce qui déclenche un déploiement), et le HPA effectue un passage à l'échelle de 2. Environ 5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous pourriez rencontrer l'erreur « Missing Resource Identity » du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica est arrondi à l'entier supérieur (soit un), ce qui fait qu'un pod unique ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — une PDB exigeant tous les réplicas bloquerait définitivement les drainages de nœuds.
- `topology_spread_strict = true` avec deux réplicas parvient généralement à se planifier sur Autopilot ; avec plus de réplicas que de zones, surveillez l'apparition d'événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Une PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro interruption ; c'est pourquoi le module ignore la PDB lorsque `max_instance_count` est égal à 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 5
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent le démarrage, la vivacité et la disponibilité d'un pod, et ajouter une surveillance synthétique ainsi qu'à base de métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** la ressource `support_users` du Lab 2 si vous souhaitez que les alertes notifient un destinataire.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage : **TCP** sur le port du conteneur, délai initial de 30 s, toutes les 15 s, jusqu'à 30 échecs (environ 8 minutes). Vérifie uniquement que Puma est à l'écoute. Les migrations s'exécutent dans le job `db-migrate`, et non au démarrage. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité *et* de disponibilité (readiness), ainsi que la vérification de santé de la Gateway : **HTTP** `/health_checks/default`, délai initial de 90 s, délai d'attente (timeout) de 5 s, toutes les 30 s, 3 échecs. Mesuré à l'adresse IP du pod : `/` → 301, `/health_checks/default` → 200. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la configuration d'OpenProject. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce module. `liveness_probe` pilote les sondes de vivacité et de disponibilité (readiness) de kubelet et, comme le socle la réplique dans la configuration `HealthCheckPolicy` de la Gateway, alimente également la vérification de santé du répartiteur de charge (load balancer). Cette vérification requiert un **code HTTP 200 strict**, tandis que kubelet accepte n'importe quel code 2xx ou 3xx — c'est pourquoi le chemin de vivacité est `/health_checks/default` et non `/` (qui répond par un code 301). La sonde de démarrage utilise le protocole **TCP** et le conserve : elle attend simplement que Puma soit à l'écoute.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health_checks/default"   # must return a literal 200
  initial_delay_seconds = 90
  timeout_seconds       = 10                         # was 5
  period_seconds        = 30
  failure_threshold     = 5                          # was 3
}
uptime_check_config = {
  enabled        = true
  path           = "/health_checks/default"   # answers 200; "/" redirects
  check_interval = "60s"                      # note the field name: check_interval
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

**Update**. Le modèle de pod est modifié (déclencheur de déploiement de type Recreate, entraînant une brève interruption), l'élément `HealthCheckPolicy` est mis à jour, et un test de disponibilité ainsi qu'une politique d'alerte sont créés. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /health_checks/default, timeoutSeconds 10, failureThreshold 5
# startup:            tcpSocket port 8080
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /health_checks/default

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health_checks/default   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, la section **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config` et appliquez les changements : les sondes du pod et l'élément `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active.
- Exécutez la sonde de la même manière que kubelet (Tâche 2, étape 3) sur `/` et `/health_checks/default`, puis comparez les codes de statut.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, `kubectl get pods` indique une augmentation des redémarrages, et la Gateway commence à renvoyer des erreurs 503. Rétablissez la situation sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable : un service de type LoadBalancer avec `reserve_static_ip = true` (testé via HTTP à l'adresse `<ip>.nip.io`), un domaine personnalisé, ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans générer d'erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- **N'attribuez pas à `liveness_probe.path` la valeur `/`**, ni aucun autre chemin qui redirige ou répond par 204. Le pod reste à l'état Ready et `kubectl` semble en bonne santé, tandis que la Gateway renvoie des codes 503. Le comportement est identique avec une sonde de vivacité TCP : la Gateway se replie sur `GET /`, auquel OpenProject répond par 301.
- Ne réduisez pas excessivement le budget de la sonde de démarrage : le premier démarrage de Puma prend un certain temps, même si le schéma de base de données a déjà été migré.
- L'affichage `gcloud compute backend-services get-health` indiquant `EMPTY` n'apporte pas d'information utile ; c'est la réponse HTTP renvoyée à travers la Gateway qui constitue le véritable signal.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health_checks/default",
  initial_delay_seconds = 90, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** lire les propres jobs d'initialisation ordonnés d'OpenProject, et ajouter un CronJob planifié ainsi qu'un service associé que l'application atteint via une URL injectée.

**Vous allez :** lire la chaîne `db-init` → `db-migrate` exécutée par le module · ajouter un CronJob et l'exécuter à la demande · ajouter un service associé `nginx` et l'appeler depuis l'intérieur du conteneur de l'application · découvrir ce que fait `db-migrate` lorsqu'il s'exécute à nouveau.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est false ici, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45s et son dépendant ont tous deux affiché active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires déployés aux côtés d'OpenProject. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

**Propres jobs d'init d'OpenProject.** Le module en fournit deux : `db-init` (image client PostgreSQL ; crée le rôle, la base de données et les extensions `pg_trgm`/`btree_gist`) et `db-migrate` (l'image de l'application ; `rake db:migrate db:seed`), que `depends_on_jobs = ["db-init"]`. Tous deux ont `execute_on_apply = true`, de sorte que l'apply attend que chacun soit terminé avant de poursuivre, et le Deployment n'est créé qu'une fois les deux achevés.

**`db-migrate` s'exécute à nouveau lorsque son image change, tout en conservant vos données.** Le Job est recréé chaque fois que sa définition ou son image change, et son image intègre `application_version`. Il commence par compter les utilisateurs : seule une base de données dépourvue de tout utilisateur (une première installation qui n'a jamais abouti) est nettoyée. Sur un site installé, il conserve tout et applique les migrations de la nouvelle version. Cela se lit dans le code ; cela n'a pas été testé lors des essais.

Vos propres `initialization_jobs` s'exécutent à côté de ces deux jobs. Ne nommez pas l'un de vos jobs `db-init` ou `db-migrate` : il remplacerait celui intégré. Ce lab laisse `initialization_jobs` intact.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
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

**Mise à jour**. Un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif d'OpenProject (il gagne `NGINX_URL` ; Recreate, d'où une courte interruption). ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# OpenProject's own chain: db-migrate started after db-init completed
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- ruby -rnet/http -e \
  'puts Net::HTTP.get_response(URI(ENV["NGINX_URL"])).code'
# 200
```

Confirmez que l'apply n'a pas recréé les jobs d'OpenProject : leurs temps `START` sont toujours ceux du premier déploiement.

#### Pour aller plus loin {#explore-further-9}

- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.
- Un CronJob constitue un bon emplacement pour la maintenance d'OpenProject que le module ne planifie pas, à condition qu'il utilise une image disposant des éléments nécessaires. L'image `curlimages/curl` par défaut ne comprend pas Rails.
- Lisez la règle d'ordre dans le tableau ci-dessus : `depends_on_jobs` ordonne la **création** des jobs ; seule la configuration `execute_on_apply = true` sur le prédécesseur amène Terraform à attendre son **achèvement**. Le job `db-init` d'OpenProject en dispose, ce qui explique pourquoi `db-migrate` ne le devance jamais en concurrence.

#### Points de vigilance {#watch-out-for-9}

- **Ne nommez jamais l'un de vos propres jobs `db-init` ou `db-migrate`** (voir ci-dessus).
- Les pods associés comptent dans le cadre d'un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod. OpenProject lui-même n'utilise pas `NGINX_URL` ; il illustre uniquement le mécanisme.
- Les CronJobs se voient adjoindre un sidecar proxy Cloud SQL dès lors que le module en utilise un, même si le CronJob ne touche jamais à la base de données.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer ce qu'elle fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire la configuration du cluster ainsi que la règle du projet ; constater que la règle par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée des déclencheurs — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la règle par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la règle du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La règle du projet reste inchangée. ~5-8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la règle par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la règle du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), après quoi ils s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une règle qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la règle, y compris lors des retours arrière. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La règle Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Déplacer le partage des pièces jointes d'OpenProject, vérifier que le chemin des pièces jointes suit le point de montage et prouver que les fichiers survivent au remplacement d'un pod.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · observer `OPENPROJECT_ATTACHMENTS__STORAGE__PATH` le suivre · écrire, redémarrer, lire · confirmer que le partage ne sert pas aussi Redis ici.

**Comment OpenProject utilise le partage.** Le module définit `OPENPROJECT_ATTACHMENTS__STORAGE__PATH` sur
`nfs_mount_path` lorsque `enable_nfs = true`, de sorte qu'OpenProject écrit les pièces jointes (sous
`files/`) sur le partage. Avant le correctif du 12/09/2026, le partage était monté mais cette variable n'était pas
définie, et les pièces jointes allaient sur le propre disque du pod et disparaissaient à chaque remplacement de pod.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes d'OpenProject. |
| `nfs_mount_path` | `"/opt/openproject/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/opt/openproject/storage') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/openproject-files"   # the attachment path follows it
nfs_volume_name = "lab-nfs-vol"
```

Le partage lui-même ne change pas — seul son point de montage dans le pod change — de sorte que les pièces jointes existantes
y restent et qu'OpenProject les retrouve sous le nouveau chemin.

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/openproject-files   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $OPENPROJECT_ATTACHMENTS__STORAGE__PATH; df -h /srv/openproject-files; ls -la /srv/openproject-files'
# /srv/openproject-files, an NFS filesystem (server:/share/<SERVICE>), and OpenProject's files/ directory

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/openproject-files/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/openproject-files/marker.txt   # lab13-marker

# The share is not the Redis broker on this module
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=${REDIS_HOST:-unset}'   # REDIS unset
```

Une pièce jointe téléchargée lors de la tâche 2 doit toujours s'ouvrir dans le package de travail après le redémarrage.

#### Pour aller plus loin {#explore-further-11}

- Avec `enable_nfs = false`, le module cesse de définir `OPENPROJECT_ATTACHMENTS__STORAGE__PATH`, OpenProject revient à sa valeur par défaut d'image `/var/openproject/assets/files` sur le propre disque du pod, et la stratégie inférée devient `RollingUpdate` (vérifiez `.spec.strategy.type`). Chaque pièce jointe est alors perdue lors du remplacement de pod suivant — ne faites cela que dans un déploiement jetable.
- Dans l'enregistrement du 12/09/2026, `REDIS_HOST` n'était pas défini et seul `NFS_SERVER_IP` était présent, de sorte que sur ce module, le partage ne contient que des pièces jointes et rien d'autre.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve. Sur ce module, le chemin des pièces jointes est lié au montage, de sorte que les deux ne peuvent pas diverger ; ne définissez pas non plus `OPENPROJECT_ATTACHMENTS__STORAGE__PATH` dans `environment_variables`.
- `enable_nfs` n'est pas modifiable sans recréation : le désactiver supprime le volume du pod.
- `job_active_deadline_seconds` (Annexe) n'est pas transmis par ce module, le délai d'expiration (deadline) du job du socle s'applique donc.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
nfs_mount_path  = "/opt/openproject/storage"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec gestion des versions · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsque défini sur true, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Lorsque défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet là-bas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet là-bas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 de Services_GCP. |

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
  # writable by OpenProject's non-root `app` user — read its uid first:
  #   kubectl exec -n "$NS" "$WL" -c "$APP" -- id app
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<app-uid>", "gid=<app-gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas modifiables sans recréation). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/sh app -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. `kubectl exec` s'exécute en tant que root dans cette image, l'écriture est donc effectuée en tant que `app` (l'utilisateur sous lequel Puma s'exécute) pour prouver ce qu'OpenProject lui-même pourrait faire.

**Ce qu'OpenProject en fait.** Rien par défaut : OpenProject conserve les pièces jointes sur le partage NFS (Lab 13) et le bucket par défaut `gcs-<service>-data` n'est pas monté. Un montage GCS est un emplacement vers lequel vous pouvez pointer d'autres chemins, et non un remplacement pour le partage de pièces jointes.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et écrivez à nouveau en tant que `app`. Sur un Deployment, le montage appartient alors à root et l'utilisateur non-root obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non-root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend accessible en écriture pour le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** modifiable sans recréation et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC (vérification au moment de la planification).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et observer la disparition de `REDIS_URL` et l'apparition de `REDIS_AUTH` en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `enable_nfs = true` (valeur par défaut) ou `redis_host`, car l'hôte Redis par défaut est le serveur NFS. OpenProject n'utilise pas Redis (sa file d'attente de jobs réside dans PostgreSQL), ce lab examine donc la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis. OpenProject ne requiert PAS Redis (good_job gère sa file d'attente de tâches d'arrière-plan sur PostgreSQL), cette valeur est donc fausse par défaut. Ne l'activez qu'pour ajouter un magasin de cache Rails optionnel. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si aucun n'est requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicit-secrets est mis à jour et le pod redémarre. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la ligne de base, où Redis est désactivé et où aucune variable `REDIS_*` n'est présente. Sans `redis_auth`, la même commande affiche `REDIS_URL=redis://<nfs-ip>:6380` au lieu de `REDIS_AUTH`.

**Ce qu'OpenProject en fait.** Rien : la configuration d'OpenProject ne définit aucun magasin de cache Redis, et la configuration OpenProject de ce module n'a pas été testée avec Redis activé. Considérez ce lab comme la lecture de la configuration injectée par le socle, et non comme l'activation d'un cache OpenProject.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le comportement attendu pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL afin de ne pas y inclure le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et échoue uniquement au sein de l'application. Lorsque la segmentation réseau (Lab 6) est active, la NetworkPolicy autorise l'accès sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** identifier quels paramètres de base de données nomment réellement celle d'OpenProject, lire les extensions installées par ses jobs d'initialisation, exposer la connexion sous des noms de variables d'environnement supplémentaires et faire pivoter le mot de passe sans perturber OpenProject.

**Vous allez :** lire les extensions installées par `db-init` et ajouter `unaccent` ; ajouter des alias `LAB_DB_*` ; activer la rotation automatique et exécuter un cycle de rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. OpenProject nécessite PostgreSQL 15+ (ex. 'POSTGRES_15'). |
| `application_database_name` | `"openproject"` | Oui | Nom de la base de données PostgreSQL pour OpenProject (ex. 'openproject'). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données à partir du seul NOM DE SERVICE (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"openproject"` | Oui | Utilisateur PostgreSQL pour OpenProject (ex. 'openproject'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel à partir du seul NOM DE SERVICE (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16 à 64 (ex. 32). AVERTISSEMENT : modifier ce paramètre sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est pas le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL après le provisionnement. Désactivé par défaut car le propre mécanisme `db-init` d'OpenProject installe `pg_trgm` et `btree_gist` dans le schéma requis par OpenProject. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par OpenProject (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par OpenProject. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE (ex. 90). |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-14}

**Quels paramètres nomment réellement la base de données.** La base de données et l'utilisateur portent toujours le nom du service (`DB_NAME`/`DB_USER` dans le pod) ; `application_database_name` et `application_database_user` ne modifient rien. OpenProject ne lit aucun des alias ci-dessous — il utilise l'URL `DATABASE_URL` que son point d'entrée construit à partir de `DB_*` — ils servent donc uniquement à illustrer le mécanisme.

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["unaccent"]   # NOT pg_trgm or btree_gist — see Watch out for
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST"
db_port_env_var_name           = "LAB_DB_PORT"
db_user_env_var_name           = "LAB_DB_USER"
db_password_env_var_name       = "LAB_DB_PASSWORD"
db_name_env_var_name           = "LAB_DB_NAME"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger` et redémarre OpenProject avec les variables d'environnement d'alias (Recreate : une brève interruption). 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Extensions and their schemas, checked from inside OpenProject through the proxy
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- bash -c \
  'PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -U "$DB_USER" -d "$DB_NAME" -tAc "select extname, extnamespace::regnamespace from pg_extension order by 1"'
# btree_gist|pg_catalog, pg_trgm|pg_catalog (from db-init), plpgsql, unaccent
# Aliases equal the standard variables
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST $DB_NAME=$LAB_DB_NAME $DB_USER=$LAB_DB_USER"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant un cycle de rotation de bout en bout :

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

# Restart OpenProject so it reads the new password, then check it reconnects
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health_checks/default"              # 200
```

Le point d'entrée d'OpenProject reconstruit `DATABASE_URL` à partir de `DB_PASSWORD` à chaque démarrage, si bien qu'après le redémarrage, OpenProject se connecte avec le mot de passe pivoté. `/health_checks/default` atteint la base de données, un code 200 ici constitue donc la preuve concrète que le nouveau mot de passe fonctionne.

#### Pour aller plus loin {#explore-further-14}

- Observez la ligne de log de redémarrage `[cloud-entrypoint] DATABASE_URL: TCP loopback 127.0.0.1:5432` avec `kubectl logs -n "$NS" deploy/"$SERVICE" -c "$APP" | head -40`.
- Essayez `postgres_extensions = ["not_a_real_ext"]` et lisez le journal du job d'extensions pour voir une erreur signalée clairement.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions à la base de données provenant de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit relancé. La rotation (ci-dessus) est la méthode préconisée pour modifier le mot de passe.
- `application_database_name` / `application_database_user` ne modifient rien ; la base de données et l'utilisateur portent toujours le nom du service (`printenv DB_NAME` affiche le nom réel).
- **Ne listez pas `pg_trgm` ou `btree_gist` dans `postgres_extensions`.** Le schéma d'OpenProject requiert les deux dans le schéma `pg_catalog`, qui est l'emplacement où `db-init` et `db-migrate` les placent. Le job d'extension du socle crée des extensions dans le schéma par défaut ; sur un déploiement neuf, cela peut s'exécuter en premier, et le propre mécanisme `CREATE EXTENSION IF NOT EXISTS … WITH SCHEMA pg_catalog` d'OpenProject ne fait alors rien, laissant `gin_trgm_ops` invisible pour la migration (`operator class
  "gin_trgm_ops" does not exist`). Sur un déploiement existant, ce paramètre est une opération sans effet (no-op) inoffensive.
- `database_type` n'accepte que PostgreSQL ici (une règle au moment du plan rejette MySQL). `"NONE"` nécessiterait également `enable_cloudsql_volume = false`, et OpenProject ne peut pas fonctionner sans PostgreSQL.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), les cinq variables `db_*_env_var_name` remises à `""`.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'export de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier la planification CronJob et la rétention des sauvegardes · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir quel fichier lit une restauration.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare de sauvegarde de démonstration pour OpenProject.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification cron pour les sauvegardes automatisées de la base de données (par ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde (par ex. 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'importation unique de la base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser à `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à restaurer dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true (par ex. 'backup.sql', '2024-01-15-dump.sql.gz'). |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

L'importation lit `backup_file`, un nom de fichier simple dans `gs://gcs-$SERVICE-backups/` ; avec la valeur par défaut
`backup.sql`, `enable_backup_import = true` restaurerait `gs://gcs-$SERVICE-backups/backup.sql`.
Rien ne prépare ce fichier pour OpenProject (l'élément `backup.sql` d'exemple du socle n'est pas copié pour
ce module) ; voir la section *Pour aller plus loin*.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu : c'est le dump que vous restaureriez avec `backup_file = "<file>"`.
- **Restauration (lue depuis le code, non exécutée sur ce module).** Une sauvegarde ne s'applique que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Un dump provenant d'un autre déploiement n'est entièrement lisible qu'avec la `SECRET_KEY_BASE` de ce déploiement, car OpenProject chiffre certaines colonnes avec celle-ci.
- L'export ne couvre que **la base de données**. Les pièces jointes résident sur le partage NFS (Lab 13) et nécessitent
  leur propre copie.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre d'exécution.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce dernier.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent. Concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS unaccent;` montrent quand l'utilisateur root est nécessaire. (Pas `pg_trgm` : OpenProject a besoin de celui-ci dans `pg_catalog`, voir le Lab 16.)
- Maintenez les tables de lab à l'écart d'OpenProject : elles résident dans le même schéma `public` que les tables propres d'OpenProject. Supprimez `lab_order_check` lorsque vous avez terminé.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera en sorte que le Job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** inspecter la Gateway que la baseline a déjà créée (`enable_custom_domain = true`, sans domaine) · lire le certificat géré et la sonde de santé qui reflète la sonde de vivacité d'OpenProject · comprendre l'impact d'un domaine personnalisé et d'un renommage d'IP statique sur le nom d'hôte d'OpenProject.
**Temps :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une IP externe statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laisser vide pour un auto-génération. |

**Sur ce module, la baseline possède déjà la Gateway.** `enable_custom_domain` prend par défaut la valeur
`true`, de sorte que la Tâche 1 a créé l'IP globale, la Gateway, le certificat et l'hôte
`<a-b-c-d>.nip.io`. Ce même paramètre pilote également l'hôte `OPENPROJECT_HTTPS` d'OpenProject : avec la Gateway
activée, OpenProject génère des liens `https://` et redirige le HTTP simple vers HTTPS ; lorsqu'elle est désactivée,
il sert du HTTP simple sur l'équilibreur de charge régional.

#### Étape 1 — Configurer {#step-1--configure-17}

Rien à modifier pour le chemin `nip.io` ; relisez-le à l'étape 3. Pour utiliser votre propre domaine à la place :

```hcl
enable_custom_domain = true
application_domains  = ["openproject.<your-domain>"]
reserve_static_ip    = true
```

Après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway. OpenProject récupère son nom
d'hôte à partir de `GKE_SERVICE_URL` au démarrage. Par conséquent, après le changement de domaine, le pod doit redémarrer une fois
(l'apply effectue un redémarrage progressif) avant que les liens n'utilisent le nouveau nom d'hôte.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous avez défini un domaine : **Update** (avertissement : `application_domains` n'est pas update-safe). Attendez-vous à voir un nouveau certificat géré par Google pour votre domaine aux côtés de l'IP globale `$SERVICE-gateway-ip` existante, de la Gateway `$PREFIX-gateway`, de l'HTTPRoute `$PREFIX-route`, de `HealthCheckPolicy` et de `GCPBackendPolicy`. ~10 minutes, puis jusqu'une heure pour le certificat une fois que le DNS pointe vers l'IP.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (not health_check_config)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health_checks/default

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health_checks/default"   # 200
curl -s -o /dev/null -w "%{http_code}\n" "http://$HOST/"                         # a redirect to https
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
kubectl logs -n "$NS" "$WL" -c "$APP" | grep OPENPROJECT_HOST__NAME              # <a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et l'obtention du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période.

#### Pour aller plus loin {#explore-further-17}

- **Confirmez l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que rien n'atteint les pods concernant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Avec la Gateway active, un test de disponibilité (Lab 10) sonde `https://<a-b-c-d>.nip.io` ; donnez-lui `path = "/health_checks/default"`, car `/` effectue une redirection.
- **Gateway désactivée (`enable_custom_domain = false`) :** le module configure également `OPENPROJECT_HTTPS=false`, de sorte qu'OpenProject cesse de rediriger vers HTTPS et sert du HTTP simple sur une IP de LoadBalancer régional. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`. Sans ce couplage, chaque requête renverrait une redirection 301 vers une adresse HTTPS sans aucun écouteur.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-17}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence — et le propre nom d'hôte d'OpenProject change en même temps lors du prochain démarrage, de sorte que les liens dans les anciens e-mails de notification pointent vers l'ancienne adresse.
- Utilisez la forme **avec tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Ce sont les valeurs par défaut. Par conséquent, si vous avez uniquement inspecté le chemin `nip.io`, rien n'est appliqué. Si vous avez défini
un domaine, la réversion supprime son certificat et OpenProject revient à l'hôte `nip.io` après le
déploiement progressif. Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend du Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; le Gateway actif (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy pour l'authentification d'identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs auxquels l'accès est accordé via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google auxquels l'accès est accordé via IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth pour IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (API et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet est dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (API et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est défini sur true, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, IAP est désactivé silencieusement et l'application est exposée sans authentification.), ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et effectuez un **Update** (Mettre à jour). ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la propre page de connexion d'OpenProject — IAP ajoute une barrière devant OpenProject, il ne remplace pas les comptes d'OpenProject. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-18}

- La sonde de santé (health check) du Gateway n'est pas affectée par IAP : `kubectl get healthcheckpolicy -n "$NS"` affiche toujours `/health_checks/default`, et le backend reste sain pendant que les utilisateurs anonymes sont redirigés.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin du **Gateway**. Lorsque le Gateway est actif, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir *Explore further* (Explorer plus en détail) du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health_checks/default"` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur le Gateway que la base exécute déjà · trouver la politique associée au service backend du Gateway · voir les sondes SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une politique de sécurité Cloud Armor au backend GKE Ingress. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Avec Armor activé, le module crée et attache toujours son propre `<SERVICE>-waf-policy` ; avec Armor désactivé, aucune politique n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend GKE Ingress. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (Mettre à jour) (avertissement : `enable_cloud_armor` n'est pas modifiable sans recréation). Le Gateway existe déjà dans la base, seule la politique est donc créée et attachée. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health_checks/default"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/health_checks/default?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/health_checks/default?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health_checks/default"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- Les règles préconfigurées SQLi/XSS inspectent chaque requête, y compris les propres formulaires et appels d'API d'OpenProject. Les descriptions de lots de travaux en texte enrichi ou les pages wiki contenant du code peuvent les déclencher et renvoyer 403 ; consultez les journaux de l'équilibreur de charge (`jsonPayload.enforcedSecurityPolicy`) avant de rejeter la faute sur OpenProject.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la propre politique du module est toujours attachée.
- Armor protège uniquement le Gateway. Une adresse IP L4 externe restante sur le Service (*Explore further* (Explorer plus en détail) du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors du réalignement du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée. Le Gateway reste, car `enable_custom_domain = true` (la base) le maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée (ou refuse honnêtement de créer) un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR du sous-réseau VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP. |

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

*Vérifié sur `App_GKE`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"    # a pod start reads its secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre : le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut perturber immédiatement les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne descend jamais en dessous de 1 réplica, `min_instance_count = 0` ne met donc pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et les pods sont remplacés (Recreate tant que NFS est monté, prévoyez donc une courte interruption). Un changement de version recrée le job `db-migrate`, qui applique les migrations de la nouvelle version et conserve vos données (Lab 3). Exportez d'abord (Lab 17).

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image redéployée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- bash -c \
     'PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -U "$DB_USER" -d "$DB_NAME" -tAc "select count(*) from projects; select version from schema_migrations order by version desc limit 1"'
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Rails/Puma log (RAILS_LOG_TO_STDOUT)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="openproject"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'état des serveurs backend, et les décisions Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types d'incidents observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique une **interruption par sonde (probe kill)**, et non une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du pod (Tâche 2, étape 3).
- **`/health_checks/default` ne renvoie pas 200, ou le journal indique des erreurs de base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation (init job) a échoué ou ne s'est pas exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne rien exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP via l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du provider. Exécutez à nouveau **Update** sans modification ; lors des tests, la deuxième exécution a réussi dans les deux cas.
- **La compilation d'image ou la mise en miroir a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA l'accès `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle (Gateway) et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs pratiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Troussier de clés (keyring) KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL mis en scène (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lorsque la passerelle est supprimée |
| Lab 12 | Attestor Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à OpenProject pour les tâches 3 à 6 {#openproject-specific-notes-for-tasks-36}

- **`You have N pending migrations` et les redémarrages de pods.** Rails refuse de démarrer Puma tant
  que des migrations sont en attente, et ce module n'exécute les migrations que dans le job `db-migrate`. Vérifiez
  `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/"$SERVICE"-db-migrate --all-containers`.
  Le job est auto-vérifié : en cas d'échec, le déploiement progressif (rollout) échoue au lieu de livrer une base de
  données vide.
- **`operator class "gin_trgm_ops" does not exist` dans le journal `db-migrate`.** `pg_trgm` existe mais
  pas dans `pg_catalog`. Le job recrée les deux extensions dans `pg_catalog` à chaque tentative, ce qui
  indique donc une extension créée dans `public` par autre chose (Lab 16, *Attention à*).
- **Une mise à jour avec une nouvelle version échoue dans `db-migrate`.** Lisez son journal avec
  `kubectl logs -n "$NS" job/"$SERVICE"-db-migrate --all-containers`. Sur un site installé, il indique
  `installed site (N users), keeping data` avant de migrer. Votre exportation (Lab 17) constitue la solution de repli.
- **`relation "projects" already exists`.** Une migration précédente a été interrompue en cours de route.
  `db-init` détecte cette signature (tables présentes, pas de `schema_migrations`) et réinitialise le schéma
  lors de la prochaine exécution ; une base de données saine n'est jamais touchée.
- **Chaque page répond par 503 via la passerelle (Gateway) alors que le pod est Ready.** Le chemin de vérification de santé ne
  renvoie pas un code 200 littéral — généralement, `liveness_probe.path` a changé pour `/` (Lab 10).
- **Les liens et les e-mails pointent vers le mauvais hôte.** OpenProject extrait son nom d'hôte de
  `GKE_SERVICE_URL` au démarrage. Définissez `OPENPROJECT_HOST__NAME` dans `environment_variables` pour
  l'ignorer, ou redémarrez le pod après un changement d'adresse.
- **Ne faites jamais pivoter ni ne supprimez le secret `SECRET_KEY_BASE`.** Les sessions et les colonnes chiffrées deviendraient
  illisibles. Il ne fait pas partie de la rotation des mots de passe (Lab 16).
- **Les pièces jointes se trouvent sur NFS et non dans l'exportation.** Une exportation de base de données (Lab 17) ne les inclut pas.
  La suppression du déploiement supprime le contenu du partage en même temps que la base de données.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL vers la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent en miroir 1:1 les noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendance automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile/Contexte pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Oui | Compte de service à emprunter (impersonate) lors de l'appel des API GCP depuis des scripts shell. |
| `network_name` | `""` | Oui | Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | CIDR pour le sous-réseau GKE intégré (inline). Non référencé dans ce module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier nu dans le bucket de sauvegardes. Modifier ceci ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes. Non référencé dans ce module. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts. Dérivé de module.openproject_app.path et transmis au module socle. |
| `elasticsearch_url` | `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche en texte intégral d'OpenProject. Définissez-le sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est faux (false). |
| `ingress_settings` | `"all"` | Oui | Paramètres d'entrée (Ingress). Non référencé — l'ingress GKE est géré par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Paramètre de sortie VPC (egress). Non référencé dans les modules GKE. |
| `display_name` | `"OpenProject"` | Oui | Nom d'affichage lisible par l'homme. Non référencé dans ce module GKE. |
| `description` | voir `variables.tf` | Oui | Description de l'application. Non référencé dans ce module GKE. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté sous forme de ELASTICSEARCH_PASSWORD et le socle accorde secretAccessor au SA de la charge de travail. Laissez vide pour un cluster non authentifié. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du proxy sidecar (mis en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la passerelle. Une seule étape est desservie par la passerelle à la fois. La valeur par défaut 'dev' est l'étape que Terraform provisionne toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est faux (false). (par exemple, 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'à l'expiration du délai externe du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement de plage de pods de cluster intégré (inline). Intégré uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement de plage de services de cluster intégré (inline). Intégré uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Oui | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, de sorte que sa définition n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps (wall-clock budget) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction importe : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit approvisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

**Non utilisés par ce module, quelles que soient leurs descriptions :** `elasticsearch_url`,
`elasticsearch_username` et `elasticsearch_password_secret` (rien ne les transmet ; OpenProject
ne reçoit aucun paramètre Elasticsearch ni aucun `ELASTICSEARCH_PASSWORD`), `display_name` et `description`
(les versions `application_*` du Groupe 3 sont les versions actives), `backup_uri`, `ingress_settings`,
`vpc_egress_setting`, `container_build_config`, `extra_service_ports` et
`job_active_deadline_seconds`.

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers des personnes et apposer des labels d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs et comprendre quels champs d'identité et de version ne doivent pas changer sur un déploiement comportant des données |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence d'identifiants migrées automatiquement vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isoler l'espace de noms d'OpenProject à l'aide d'une NetworkPolicy, ajuster le minutage d'arrêt et de déploiement, et comprendre pourquoi NFS conserve la stratégie `Recreate` |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica et **prouver** la persistance grâce à un cycle écriture-redémarrage-lecture |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives continuent de fonctionner |
| Lab 9 — Reliability | Maintenir l'application disponible lors des mises à niveau de nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observability | Lire les sondes d'OpenProject, comprendre pourquoi le chemin de vivacité doit renvoyer un littéral 200 pour la Gateway, et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Lire les jobs d'initialisation ordonnés d'OpenProject (et pourquoi ne pas les remplacer), ajouter un CronJob planifié, ainsi qu'un service compagnon que le pod joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Déplacer le partage de pièces jointes d'OpenProject, observer le chemin des pièces jointes le suivre, et prouver que les fichiers survivent au remplacement d'un pod |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non root de l'application, et le chiffrer avec des clés CMEK |
| Lab 15 — Redis Cache | Activer Redis (qu'OpenProject n'utilise pas) et observer exactement quelles variables atteignent le pod, avec et sans mot de passe |
| Lab 16 — Database Backend | Découvrir quels paramètres de base de données nomment réellement celle d'OpenProject, lire les extensions que ses jobs d'initialisation installent, et exécuter une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande, et identifier le fichier lu par une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel OpenProject s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant OpenProject grâce à IAP |
| Lab 21 — Cloud Armor & CDN | Attacher un WAF Cloud Armor qui bloque les injections SQL et XSS ainsi que le trafic abusif (rate-limiting), et observer ce que fait (et ne fait pas) `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit des logs du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
