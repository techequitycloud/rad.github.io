---
title: "PeerTube sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez PeerTube sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

# PeerTube sur GKE Autopilot — Guide de lab {#peertube-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/PeerTube_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie à attendre le premier
déploiement et le certificat ; chaque lab de fonctionnalité 15 à 40 minutes ; l'ensemble des labs de bout en bout environ 9 à 10 heures.

PeerTube est une plateforme d'hébergement vidéo open-source qui fédère via ActivityPub : les chaînes,
les vidéos et les commentaires d'une instance peuvent être suivis et visionnés depuis d'autres instances PeerTube.
Le module **PeerTube sur GKE** le déploie en tant que Deployment Kubernetes sur le cluster
GKE Autopilot partagé, à l'écoute sur le port 9000 et adossé à Cloud SQL pour PostgreSQL 15 via un sidecar Cloud SQL
Auth Proxy. C'est un wrapper léger : les éléments spécifiques à PeerTube proviennent de la configuration
partagée de l'application PeerTube —

- une **image personnalisée** construite à partir de `chocobozzz/peertube` (tag `v9.0.1` lorsque `application_version`
  est `latest`). Son point d'entrée (entrypoint) copie les éléments `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` de la plateforme vers les propres
  noms `PEERTUBE_REDIS_*` de PeerTube, déduit le nom d'hôte public de PeerTube à partir de
  `GKE_SERVICE_URL` lorsque `host` est vide, attend PostgreSQL, puis passe le relais au propre
  point d'entrée de l'image, qui démarre PeerTube en tant qu'utilisateur `peertube` (uid 999). PeerTube crée lui-même
  son schéma et l'administrateur `root` lors du premier démarrage ;
- le **job `db-init`**, qui crée le rôle de base de données, la base de données et les deux extensions
  dont PeerTube a besoin, `pg_trgm` et `unaccent` ;
- **quatre secrets générés** — `PEERTUBE_SECRET`, le mot de passe `root` `PT_INITIAL_ROOT_PASSWORD`,
  ainsi qu'une clé d'accès HMAC et un secret pour un compte de service de stockage dédié (`pt-store-…`) ;
- **deux buckets** : `gcs-$SERVICE-videos`, dans lequel PeerTube écrit via son client de stockage d'objets
  compatible S3 et qui est **public** afin que les navigateurs récupèrent les fichiers vidéo directement depuis celui-ci ;
  et `gcs-$SERVICE-data`, monté avec le pilote CSI GCS Fuse sur `/data` pour l'état local
  de PeerTube (plugins, journaux).

Tout le reste — la passerelle (Gateway), la synchronisation des secrets, les jobs, les sauvegardes, la sécurité et la surveillance — provient
du socle App_GKE. Trois éléments comptent tout au long du lab :

- **PeerTube est desservi par défaut via la passerelle** (`enable_custom_domain = true`) : un équilibreur de charge
  HTTPS global doté d'un certificat géré par Google pour un hôte `<ip-with-dashes>.nip.io`. Cet
  hôte est également celui que PeerTube inscrit dans chaque objet fédéré.
- **Redis est obligatoire.** La file d'attente de jobs de PeerTube (transcodage, distribution de la fédération, notifications)
  s'exécute sur Redis. Lorsque `redis_host` est vide, le socle pointe `REDIS_HOST` vers la
  VM du serveur NFS `Services_GCP`, qui exécute également Redis — c'est pourquoi `enable_nfs` a pour valeur par défaut `true`, bien que
  PeerTube n'écrive rien sur le partage NFS.
- **La base de données est accessible via le proxy sur `127.0.0.1`**, sans TLS
  (`PEERTUBE_DB_SSL = "false"`) ; le proxy chiffre la connexion vers Cloud SQL.

Le streaming en direct n'est pas accessible depuis l'extérieur : l'ingestion RTMP utilise les ports TCP 1935/1936, qui existent dans
le pod mais ne sont pas exposés par ce module.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités vidéo
de PeerTube. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez
les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris
  la première connexion. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière (revert).
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce
catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code
  de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer PeerTube avec les valeurs par défaut, se connecter en tant qu'administrateur `root` via la passerelle, et trouver toutes les ressources créées | 40–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les personnes concernées et étiqueter chaque ressource avec des libellés d'attribution des coûts, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Fixer (pin) le tag d'image PeerTube et tracer le nouveau build et le déploiement, et définir `host` et l'e-mail `root` avant qu'un contenu réel n'existe | 15–20 min | Non | Domaine personnalisé `host` uniquement : un domaine que vous contrôlez |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration textuelle et des secrets Secret Manager dans le pod, observer les valeurs ressemblant à des identifiants être déplacées dans un Secret Kubernetes, et fournir un serveur SMTP à PeerTube | 20 min | Négligeable | SMTP uniquement : un fournisseur de messagerie |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce (grace period), et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic | 30 min | Non | Le maillage de services (service mesh) nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Déplacer le dossier `/data` de PeerTube de GCS Fuse vers un disque persistant par pod avec un StatefulSet et **prouver** la persistance avec un test d'écriture, redémarrage et lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible lors des mises à niveau de nœuds avec un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes de PeerTube (qui pilotent également la vérification de santé de la passerelle), et ajouter un test de disponibilité (uptime check) sur `/api/v1/config` ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire (sibling) que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; consulter le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi PeerTube a besoin de NFS pour Redis bien qu'il n'y écrive rien | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Ajouter un bucket et un montage GCS Fuse sans perdre le montage `/data` de PeerTube, voir où vont réellement les vidéos, et chiffrer les buckets avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir les variables Redis dont dépend la file d'attente de jobs de PeerTube, et voir comment la définition d'un mot de passe les modifie | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Trouver l'identité de base de données de PeerTube, identifier les paramètres qui la nomment réellement, et exécuter une rotation de mot de passe réelle | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande, et voir quel fichier lit une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données PeerTube | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà PeerTube, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Déjà dans la base de référence | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant PeerTube avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes (rate-limiting), et voir ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

<!-- translated-from: docs/labs/PeerTube_GKE.md @ ce7fdd13 sha256:2d597ca2c07e -->

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer PeerTube depuis la plateforme RAD, vous connecter en tant qu'administrateur `root` via la Gateway et localiser toutes les ressources qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en consultant la charge de travail, le job, le bucket, le secret ou la règle déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, la VM du serveur NFS qui exécute également Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, pour pouvoir lire le cluster, Cloud SQL, Secret Manager et Surveillance. `kubectl` requiert au moins le rôle **Développeur Kubernetes Engine**.
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="peertube"           # application_name (Group 3) — change if you chose another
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
  --filter="name~${SERVICE}$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la Tâche 1. La Tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la Tâche 1 y affecte également `LB_IP`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Compatible avec la mise à jour ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce marquage affiche un avertissement avant sa modification, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifiez en lisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou un cycle écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (cela est signalé dans la section *Attention* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de référence (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous procurent : un pod PeerTube (2 vCPU / 2 Go) mis à l'échelle automatiquement de 1 à 3 pods par un HPA (`min_instance_count = 0` continue d'exécuter un pod — le HPA ne descend jamais en dessous de 1) ; un Deployment avec la stratégie de mise à jour `Recreate` (car NFS est monté sur `/mnt/nfs`) ; un conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy, permettant à PeerTube d'accéder à PostgreSQL sur `127.0.0.1` ; `gcs-<service>-data` monté sur `/data` via le pilote CSI GCS Fuse (en tant que uid/gid 999) ; une Gateway avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`
(`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service, avec `pg_trgm` et `unaccent` ; les quatre secrets PeerTube et le mot de passe de la base de données dans Secret Manager ; le bucket public `gcs-<service>-videos` et le `gcs-<service>-backups` du socle ; un CronJob nocturne d'export de base de données ; un PodDisruptionBudget ; et Redis sur la VM NFS partagée.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans le menu de navigation supérieur de la plateforme RAD, ouvrez **PeerTube (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

   Si vous possédez déjà le domaine sur lequel PeerTube sera hébergé, lisez les labs 3 et 19 avant de déployer : PeerTube écrit son nom d'hôte dans chaque objet fédéré dès la création de son premier contenu réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image PeerTube avec Cloud Build, crée les secrets, le compte de service de stockage et sa clé HMAC, les buckets, l'espace de noms et les secrets Kubernetes synchronisés depuis Secret Manager, et exécute les jobs ponctuels (one-shot) : les éléments `nfs-setup`, `db-create` et l'installation des extensions du socle, suivis du job `db-init` de PeerTube. Enfin, elle crée le Deployment — dont le premier démarrage crée le schéma de PeerTube et le compte `root` — ainsi que la Gateway. Dans un projet créé par RAD pour vous, l'apply lève également la politique de prévention d'accès public (public-access-prevention) du dossier pour ce projet et attend 90 secondes avant de rendre le bucket `videos` public. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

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

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est active, le service PeerTube est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner l'IAP
   (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et le certificat `nip.io` met généralement 10 à 60 minutes à devenir `ACTIVE` ; patientez avant d'effectuer un diagnostic.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant à 30 caractères l'ID du compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que PeerTube fonctionne via la Gateway. `/api/v1/config` est public, non authentifié et
   constitue le chemin de vivacité :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/config"     # expect 200
   curl -s "$URL/api/v1/config" | head -c 400; echo                  # PeerTube's instance config as JSON
   ```

   Dans l'enregistrement du 2026-08-12, ce chemin a répondu **200** depuis le Service et à travers la Gateway.

2. Vérifiez le nom d'hôte attribué à PeerTube. Lorsque `host` est vide, le point d'entrée le dérive à partir de
   la variable injectée `GKE_SERVICE_URL` et journalise le résultat :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB=$PEERTUBE_DB_HOSTNAME:$PEERTUBE_DB_PORT SSL=$PEERTUBE_DB_SSL; echo REDIS=$REDIS_HOST NFS=$NFS_SERVER_IP'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep "derived from platform service URL"
   ```

   Attendez-vous à ce que `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (le même que `$URL`), la base de données
   sur `127.0.0.1:5432` avec `SSL=false` (le sidecar proxy), `REDIS` égal à `NFS` (la
   VM partagée) et la ligne de log `PEERTUBE_WEBSERVER_HOSTNAME not set — derived from platform service URL: <ip-with-dashes>.nip.io`.

3. Vérifiez le chemin de sonde au niveau du pod, de la même manière que kubelet l'appelle. L'image du module ajoute `curl` :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:9000/api/v1/config
   # 200 — a literal 200 is what the Gateway health check needs
   ```

4. Lisez le mot de passe `root` et connectez-vous :

   ```bash
   ROOT_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~peertube-root-password" \
     --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ROOT_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL/login` et connectez-vous en tant qu'**`root`** avec ce mot de passe. PeerTube lit
   `PT_INITIAL_ROOT_PASSWORD` uniquement au premier démarrage, lorsqu'aucun utilisateur n'existe encore ; ensuite, le
   mot de passe réside dans la base de données de PeerTube, modifiez-le donc dans PeerTube et non dans Secret Manager. L'adresse
   e-mail du compte est `admin_email` (par défaut `admin@example.com` ; Lab 3).

5. Voyez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~peertube" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud storage managed-folders get-iam-policy "gs://gcs-$SERVICE-videos/web-videos/" --format=json | grep -A4 allUsers
   # roles/storage.legacyObjectReader for allUsers: anyone who has a file's address can read it, nobody can list
   curl -s -o /dev/null -w "%{http_code}\n" "https://storage.googleapis.com/gcs-$SERVICE-videos"   # expect 403
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[*].name}{"\n"}'
   ```

   **Certains dossiers du bucket `videos` sont publics par conception** (vidéos, listes de lecture,
   sous-titres, images, torrents) : le lecteur de PeerTube récupère ces fichiers directement depuis celui-ci.
   Quiconque connaît l'adresse d'un fichier peut le lire, y compris pour une vidéo marquée comme privée dans PeerTube. Les
   imports originaux, les exportations de données et les imports non terminés sont privés. **Ne renouvelez jamais `PEERTUBE_SECRET` à la légère** : il signe
   les jetons de PeerTube, et son remplacement déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** envoyer des alertes de surveillance à des personnes désignées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires pour les alertes de surveillance et les notifications. (par ex. ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Yes | Libellés fusionnés avec les libellés de chaque ressource (en plus des propres libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur les objets namespace, Deployment, Service account et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord GKE nommé d'après l'application (`peertube`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/v1/config" >/dev/null; done`) pour voir les panneaux de requêtes et de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonction de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner délibérément PeerTube, suivre un changement de version jusqu'à une nouvelle image et
> un nouveau déploiement (rollout), et fixer l'identité publique de PeerTube avant qu'un contenu réel n'existe.

**Vous allez :** épingler `application_version` et observer un nouveau build et un nouveau déploiement · voir quels champs
de nommage ce module utilise réellement · comprendre comment `host`, `admin_email`, l'inscription et la diffusion
en direct (streaming) atteignent PeerTube.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** un domaine `host` personnalisé nécessite un
domaine que vous contrôlez, routé vers ce déploiement en premier (Lab 19).

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"peertube"` | **No** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex. "gkeapp") |
| `application_display_name` | `"PeerTube"` | Yes | Nom d'application explicite à des fins d'affichage. (par ex. "GKE Application") |
| `application_version` | `"latest"` | Yes | Version (release) de PeerTube à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée 'v9.0.1', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que 'production' suit chaque nouvelle version sans test et n'est pas recommandé. |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif du déploiement PeerTube. Remplit le champ de description de la charge de travail GKE et la documentation de la plateforme. (par ex. 'PeerTube - Federated Video Hosting Platform') |
| `host` | `""` | Yes | Domaine public sur lequel PeerTube sera accessible (nom d'hôte nu, sans schéma — par ex. 'videos.example.com'). Intégré (inline) dans chaque URI d'acteur/objet ActivityPub local lors du tout premier démarrage du serveur avec des données réelles, et IMMUTABLE ensuite : PeerTube détecte une discordance de domaine au démarrage et ne se fédérera pas correctement tant que l'opérateur n'aura pas exécuté son script de maintenance `update-host`. Laissez vide pour permettre au point d'entrée de le dériver à partir de l'URL de service prédite par GKE au démarrage du conteneur. Remplacez-le par un domaine personnalisé réel avant une utilisation en production. |
| `admin_email` | `"admin@example.com"` | Yes | Adresse e-mail attribuée au compte administrateur 'root' créé automatiquement au premier démarrage. |
| `enable_open_registration` | `false` | Yes | Autoriser les nouveaux utilisateurs à s'inscrire eux-mêmes. Désactivé par défaut (false) — à activer délibérément pour une instance publique. |
| `enable_live_streaming` | `false` | Yes | Activer l'ingestion de diffusion en direct RTMP/RTMPS de PeerTube. L'ingestion RTMP (ports 1935/1936) est un protocole TCP brut hérité sous forme d'EXPOSEs sur l'image, mais les ports de service LoadBalancer supplémentaires nécessaires pour les atteindre réellement depuis l'extérieur du cluster ne sont PAS câblés par ce module dans cette passe — l'activer rend uniquement la fonctionnalité disponible pour les clients qui peuvent déjà atteindre le pod directement. Désactivé par défaut (false). |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `chocobozzz/peertube` à partir duquel l'image est construite (l'argument
  de build `PEERTUBE_VERSION`). `latest` se résout en la version exacte `v9.0.1` ; toute autre
  valeur est utilisée telle quelle.
- `application_display_name`, `application_description` et `description` ne sont **pas utilisés** : la
  configuration de PeerTube transmet `application_name` comme nom d'affichage et ne définit aucune description,
  de sorte que le tableau de bord conserve le nom `peertube` quel que soit ce que vous saisissez ici.
- `host` devient `PEERTUBE_WEBSERVER_HOSTNAME`. S'il est vide, le point d'entrée le dérive à partir de
  `GKE_SERVICE_URL` (l'hôte `nip.io` de la Gateway) à chaque démarrage (Tâche 2). PeerTube écrit ce
  nom d'hôte dans chaque acteur et objet ActivityPub local, **décidez-le donc avant qu'un contenu réel
  n'existe** : le modifier ultérieurement nécessite le propre script de maintenance `update-host` de PeerTube. Le wrapper
  définit toujours `PEERTUBE_WEBSERVER_HTTPS = "true"` et le port 443, ce qui correspond à la Gateway.
- `admin_email` devient `PEERTUBE_ADMIN_EMAIL`, l'adresse du compte `root`, appliquée lorsque PeerTube
  crée `root` au premier démarrage.
- `enable_open_registration` devient `PEERTUBE_SIGNUP_ENABLED`.
- `enable_live_streaming` devient `PEERTUBE_LIVE_ENABLED`. PeerTube propose alors des flux en direct, mais
  l'ingestion RTMP sur les ports 1935/1936 n'a pas de port de service ni de route Gateway, de sorte que les encodeurs situés en dehors du
  cluster ne peuvent pas l'atteindre.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version      = "<a PeerTube release tag>"   # a tag published for chocobozzz/peertube; was "latest"
enable_open_registration = true                          # lets visitors create accounts
# host                   = "videos.<your-domain>"        # only before real content, and once that host reaches this deployment (Lab 19)
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le changement de version exécute Cloud Build, puis le pod est remplacé (Recreate, ce qui entraîne une
courte interruption) ; lors de son premier démarrage, PeerTube applique ses propres migrations de base de données.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv PEERTUBE_SIGNUP_ENABLED PEERTUBE_ADMIN_EMAIL PEERTUBE_LIVE_ENABLED'
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/config"           # 200
```

Attendez-vous à une nouvelle référence d'image, un nouveau pod et `true` pour `PEERTUBE_SIGNUP_ENABLED`. La page de
connexion de PeerTube affiche désormais un lien **Create an account**. Vos vidéos et chaînes survivent : elles résident dans
Cloud SQL et les buckets, et non dans le pod. Les pods utilisent `imagePullPolicy: Always` pour les images
personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_display_name = "Lab PeerTube"` et faites un apply : le titre du tableau de bord (Lab 2) reste
  inchangé, ce qui confirme que le champ est inerte sur ce module.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés
  dans le nom de chaque ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données, de nouveaux buckets et secrets —
  notamment un nouveau mot de passe `root` et une nouvelle clé HMAC — et rend les anciens orphelins.
- **Définissez `host` uniquement sur un nom qui atteint déjà ce déploiement, et avant qu'un contenu réel
  n'existe.**
- Modifier `admin_email` après le premier démarrage modifie la variable, et non le compte `root`.
- Les migrations de PeerTube ne s'exécutent pas en sens inverse ; effectuez une sauvegarde (Lab 17) avant de modifier la version.

#### Rétablir {#revert-1}

```hcl
application_version      = "latest"
enable_open_registration = false
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres de runtime ne sont appliqués qu'au moment de la création de la charge de travail.

**Vous allez :** augmenter les seuils minimal et maximal du HPA et observer l'apparition d'un second pod · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA dont le minimum est supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour les requêtes de CPU/mémoire qu'il demande (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définir sur true pour déployer l'infrastructure de l'application. Lorsque la valeur est false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Activer l'autoscaling vertical (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex., false) |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods (0-1000). Définir sur 0 pour effectuer un passage à l'échelle à zéro (scale-to-zero) en cas d'inactivité (économique). |
| `max_instance_count` | `3` | Oui | HPA `maxReplicas` ; sert également de plafond de coût. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `container_port` | `9000` | Oui | Port TCP sur lequel l'application PeerTube écoute à l'intérieur du conteneur. Le Service Kubernetes achemine le trafic entrant vers ce port. Doit correspondre au port sur lequel PeerTube s'attache (PEERTUBE_LISTEN_PORT). Par défaut à 9000. |
| `timeout_seconds` | `300` | Oui | Délai d'expiration (timeout) des requêtes en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex., 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour la plupart des applications), ou 'h2c' pour HTTP/2 en clair (requis pour les services gRPC). |
| `enable_image_mirroring` | `true` | Oui | Activer la mise en miroir des images de conteneurs vers Artifact Registry. Lorsque cette option est activée, l'image est récupérée depuis la source et poussée vers l'Artifact Registry du projet. Requise pour certaines applications afin de garantir la stabilité et la disponibilité. (par ex., true) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |
| `enable_cloudsql_volume` | `true` | Oui | Activer le sidecar Cloud SQL Auth Proxy pour les connexions à la base de données. Lorsqu'il est activé, Cloud SQL Auth Proxy s'exécute en tant que conteneur sidecar, permettant les connexions via localhost. (par ex., true) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage pour la socket Unix Cloud SQL (par ex., '/cloudsql'). Utilisé uniquement lorsque enable_cloudsql_volume est à true. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge qui n'est pas exposée en tant d'attribut Terraform direct. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués spécifiquement à la ressource Service Kubernetes. Ceux-ci s'ajoutent à resource_labels et peuvent être utilisés pour l'imputation des coûts au niveau du service ou le regroupement opérationnel. (par ex., &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur PeerTube. Spécifiée en millicores (par ex., '1000m' = 1 vCPU) ou en nombres entiers (par ex., '2'). La FAQ officielle de PeerTube recommande jusqu'à 8 vCPU lorsque le transcodage s'exécute sur la même machine que le serveur — GKE Autopilot facture par requête de pod, dimensionnez donc en fonction de la charge réelle. (par ex., '2000m', '4000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur PeerTube. Spécifiée en Mi ou Gi (par ex., '512Mi', '2Gi'). La FAQ officielle de PeerTube recommande jusqu'à 8Gi lorsque le transcodage s'exécute sur la même machine que le serveur. (par ex., '2Gi', '4Gi') |

**Remarques spécifiques au module.** Sur ce module, `cpu_limit` et `memory_limit` sont les paramètres de taille en direct (par défaut 2 vCPU / 2 GiB) ; ils atteignent le pod via la configuration de PeerTube, et le paramètre `container_resources` du socle est ignoré. Le transcodage s'exécutant à l'intérieur du conteneur PeerTube, c'est le paramètre à augmenter en cas de transferts lourds. `container_port` doit rester `9000` : la configuration de PeerTube définit également `PEERTUBE_LISTEN_PORT` à partir de celui-ci.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "4000m"   # the pod is replaced with this size (see Verify)
memory_limit       = "4Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et fait passer le Deployment à 2 pods en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au moment du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : la modification s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image précompilée :** `container_image_source = "prebuilt"` avec un champ `container_image` vide entraîne l'échec du plan — essayez-le pour voir le message. Une véritable image précompilée doit écouter sur `container_port` et répondre au chemin de la sonde, sans quoi le déploiement n'atteint jamais l'état Ready. Sur ce module, conservez `custom` : l'image amont (upstream) ne possède pas le point d'entrée qui transmet à PeerTube son hôte Redis et son nom d'hôte public.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne sont pris en compte qu'à **la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucune modification.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` multiplié par le nombre de connexions à la base de données par pod doit rester inférieur au paramètre `max_connections` de Cloud SQL.
- **Plus d'un pod PeerTube n'a pas été testé.** Le plafond par défaut de 3 permet au HPA d'ajouter des pods sous charge CPU — ce que génère le transcodage. Chaque pod exécute ses propres workers de file d'attente de jobs face au Redis partagé et monte le même bucket `/data` via GCS Fuse. Si cela vous inquiète, définissez `max_instance_count = 1`.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 3
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redescend à un pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — des valeurs en clair sous forme de variables d'environnement, des secrets Secret Manager via la synchronisation Secret Manager de GKE, et des valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · voir une valeur nommée comme un jeton se transformer en un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application sous forme de paires clé-valeur (par ex., &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager (par ex., &#123;API_KEY='my-api-key-secret'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. Configure les notifications Pub/Sub. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret avant l'exécution des étapes dépendantes. |
| `smtp_host` | `""` | Oui | Nom d'hôte du serveur SMTP utilisé pour les e-mails sortants (par ex. 'smtp.sendgrid.net', 'smtp.mailgun.org'). Active la vérification par e-mail, la réinitialisation de mot de passe et l'e-mail de notification. Laissez vide pour désactiver la fonctionnalité de messagerie. |
| `smtp_port` | `587` | Oui | Port TCP du serveur SMTP. Utilisez 587 pour STARTTLS (recommandé) ou 465 pour TLS implicite. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_user` | `""` | Oui | Nom d'utilisateur pour l'authentification SMTP. Souvent identique à l'adresse e-mail de l'expéditeur. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_password` | `""` | Oui | Mot de passe pour l'authentification SMTP. S'il est laissé vide, une valeur aléatoire générée automatiquement est stockée dans Secret Manager. Fournissez une valeur explicite pour utiliser des identifiants SMTP existants (par ex. une clé API ou un mot de passe d'application). Traité comme sensible. |
| `smtp_secure_enabled` | `false` | Oui | Activer le TLS implicite sur la connexion SMTP. Définissez sur true lorsque smtp_port est 465. Laissez sur false pour le port 587 (STARTTLS est négocié automatiquement). |
| `mail_from` | `""` | Oui | Adresse e-mail de l'expéditeur affichée dans tous les e-mails sortants de PeerTube (par ex. 'noreply@videos.example.com'). Utilisé uniquement lorsque smtp_host est défini ; par défaut noreply@&lt;host> s'il est laissé vide. |

**Les paramètres de messagerie de PeerTube constituent leurs propres variables dans ce groupe, et c'est tout ou rien sur `smtp_host`.** Lorsque `smtp_host` est vide (par défaut), le module ne définit aucune variable de messagerie. Lorsqu'il est défini, PeerTube reçoit `PEERTUBE_SMTP_HOSTNAME`, `_PORT`, `_USERNAME`, `_TLS` (provenant de `smtp_secure_enabled`) et `_FROM` (`mail_from`, ou `noreply@<host>` lorsqu'il est vide — `noreply@example.com` tant que `host` est vide), ainsi que `PEERTUBE_SMTP_PASSWORD` provenant d'un secret Secret Manager. `smtp_password` vide ne signifie **pas** "pas de mot de passe" : le module en génère alors un aléatoire, que votre fournisseur rejettera.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant entraîne l'échec du déploiement). Épinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/v1/config"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/v1/config / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/v1/config
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

PeerTube ignore les variables `LAB_*` ; elles illustrent uniquement le mécanisme. Les clés que vous ajoutez sont fusionnées par-dessus les propres variables de la configuration de PeerTube, de sorte qu'une clé telle que `PEERTUBE_SIGNUP_ENABLED` ici remplace ce que le module a calculé.

Un pod dont tous les conteneurs sont `Running` constitue en soi une preuve ici : une variable `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes prend environ **120 s**, donc en l'espace de ~1 à 2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.
- **SMTP** (nécessite un fournisseur de messagerie ; non testé sur ce module) :

  ```hcl
  smtp_host           = "smtp.<your-provider>"
  smtp_port           = 587
  smtp_user           = "<smtp-user>"
  smtp_password       = "<smtp-password>"   # stored in Secret Manager, synced as PEERTUBE_SMTP_PASSWORD
  smtp_secure_enabled = false               # true for implicit TLS on port 465
  mail_from           = "noreply@<your-domain>"
  ```

  Lisez `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep ^PEERTUBE_SMTP_ | cut -d= -f1'` (noms uniquement), puis utilisez le formulaire de réinitialisation de mot de passe de PeerTube pour `root` et vérifiez la boîte de réception.
  Effacer `smtp_host` supprime à nouveau les variables et le secret de mot de passe.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- `secret_rotation_period` ne fait tourner aucune valeur — il planifie uniquement les notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se met à jour, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un deuxième port de Service · commuter l'affinité de session · définir le délai de grâce et le délai d'expiration du rollout · activer la segmentation réseau et prouver que l'application dessert toujours le trafic et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Lorsqu'elle est définie sur true, le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui pousse Istio à injecter un sidecar Envoy dans chaque pod. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (par ex. 'ClusterIP' ou 'LoadBalancer') |
| `workload_type` | `"Deployment"` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). (par ex. 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `30` | Oui | Délai de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein du même espace de noms. (par ex. false) |
| `gke_cluster_name` | `""` | Oui | Cluster cible ; vide = découvre le cluster Services_GCP. |
| `namespace_name` | `""` | Oui | Espace de noms explicite ; vide = `SERVICE`. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement (rollout). |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (sans interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 9000          # PeerTube's HTTP port
  protocol    = "TCP"
}]
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un rollout. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->9000/TCP, metrics 9090->9000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic through the Gateway, and Redis
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/config"     # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- bash -c 'exec 3<>/dev/tcp/$REDIS_HOST/$REDIS_PORT && echo redis reachable'
```

Connectez-vous ensuite à PeerTube et ouvrez **My library** (Ma bibliothèque) : cette page lit la base de données, ce qui prouve que le pod atteint toujours Cloud SQL via le proxy. Le port supplémentaire se trouve uniquement sur le Service (la Gateway achemine le port 443 vers le port principal).

**Non couvert par la règle :** le client de stockage objet de PeerTube communique avec `https://storage.googleapis.com`, ce qui correspond à du HTTPS vers les API Google et est autorisé ; la fédération avec d'autres instances est en HTTPS vers des hôtes arbitraires. Vérifiez `kubectl logs -n "$NS" "$WL" -c "$APP"` en cas d'erreurs de fédération après l'activation de la segmentation — cela n'a pas été testé sur ce module.

La NetworkPolicy autorise explicitement l'équilibreur de charge et les plages de sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, le HTTPS vers les API Google, l'egress vers l'IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- `service_type` n'a aucun effet visible lorsque la Gateway est active : le Service est créé de toute façon en tant que `ClusterIP` (Lab 19). Atteignez-le directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `deployment_strategy` **est** transmis au socle, bien que sa description indique qu'il n'est pas référencé. Laissez-le à `null` ici : avec NFS monté, le socle déduit `Recreate`, et deux pods PeerTube se chevauchant sur un seul bucket `/data` n'ont pas été testés.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- Activez la segmentation uniquement après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `extra_service_ports` doit rester exclusivement TCP sur un Service de type LoadBalancer — mélanger avec UDP bloque définitivement le Service.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
extra_service_ports              = []
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en migrant la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `false` | **Non** | Active la réclamation de volume persistant (PVC) pour le StatefulSet. Utilisé uniquement lorsque workload_type est défini sur 'StatefulSet'. (par ex. false) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | Oui | Emplacement de montage du PVC — requis lorsqu'il est activé ; doit différer de `nfs_mount_path` et de tout montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | Oui | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez à null pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `true` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (par ex. true) |
| `stateful_pod_management_policy` | `"OrderedReady"` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `"RollingUpdate"` | Oui | `RollingUpdate` ou `OnDelete`. |

**Sur ce module, le PVC remplace le montage `/data` de PeerTube.** Avec `stateful_pvc_enabled = true`, le wrapper désactive le volume GCS Fuse `/data` et le socle monte le PVC sur `stateful_pvc_mount_path`, qui utilise par défaut `/data` — l'état local de PeerTube (plugins, paramètres enregistrés, journaux, fichiers temporaires) bascule ainsi sur un véritable périphérique de blocs. Rien n'est copié : les fichiers déjà présents dans `gcs-$SERVICE-data` restent dans le bucket et le nouveau disque démarre vide, de sorte que les plugins et les paramètres enregistrés disparaissent, de même que les miniatures et avatars créés avant la version 9. Les vidéos et tout ce que la version 9 leur ajoute ne sont pas affectés (ils résident dans le bucket `videos`). Effectuez cette opération sur un déploiement neuf, ou acceptez la perte.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"         # PeerTube's local state; NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 999             # PeerTube runs as uid/gid 999
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 999
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/config"   # 200: still serving
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /data             # PeerTube recreated its directories
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."* (Un conteneur ne peut pas monter deux volumes sur le même chemin.)
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de même que les éléments associés de taille et de chemin s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est prêt (Ready) (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'étant pas un stockage partagé, les deux pods PeerTube disposeraient chacun de leur propre état local (non testé).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement à la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; réduire à zéro **conserve** les PVC.
- La mise à jour d'un StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du provider). La modification a généralement bien été appliquée : relancez **Update** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = false
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0                  # returning to Deployment restores the GCS Fuse /data
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser d'être facturé : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** maintenir l'application opérationnelle pendant des perturbations volontaires telles que les mises à niveau des nœuds Autopilot, et répartir les réplicas entre domaines de pannes.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quels valeurs de PDB bloquent indéfiniment les vidanges (drains).
**Temps :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée le PDB `<PREFIX>-pdb`. Ignoré automatiquement lorsque `max_instance_count` vaut 1. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester actif. Un nombre doit être strictement inférieur à `max_instance_count` (vérification au moment du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute la zone et le nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester en état Pending) ; `false` = `ScheduleAnyway`. |

Deux réplicas signifient deux pods PeerTube partageant Redis et le bucket `/data`, ce qui n'a pas été testé sur ce module (Lab 4). Le lab illustre néanmoins les mécanismes du PDB et de la répartition ; effectuez un retour arrière une fois terminé.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un rollout) et le HPA passe à 2. ~5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous pourriez rencontrer l'erreur « Missing Resource Identity » du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui fait appel au même code de module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica est arrondi à l'unité supérieure, ce qui signifie qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les vidanges de nœuds.
- `topology_spread_strict = true` avec deux réplicas parvient généralement tout de même à se planifier sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque toutes les vidanges et mises à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count     = 0
max_instance_count     = 3
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** comprendre les sondes de PeerTube et la raison pour laquelle son chemin de vivacité détermine si la Gateway le dessert, puis ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes en direct et le contrôle de santé de la Gateway · identifier les variables de sonde actives sur ce module · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une politique d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Sondes de vivacité **et** de disponibilité (readiness) (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque la Gateway est active (Labs 19 à 21), elle pilote également le `HealthCheckPolicy` de l'équilibreur de charge. Lorsque App_GKE est déployé directement, il s'agit de la variable active. |
| `startup_probe_config` | voir `variables.tf` | Oui | Sonde de démarrage (startup) : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service et envoie des alertes en cas de panne. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (valeur par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes, qui détermine à quel moment le conteneur PeerTube est prêt à recevoir du trafic après son démarrage. Kubernetes ne route pas de requêtes vers le pod tant que cette sonde n'a pas réussi. TCP par défaut : les migrations de base de données/Redis et le premier amorçage administrateur propres à PeerTube s'exécutent au sein du processus avant que le serveur HTTP ne commence à accepter proprement les requêtes ; une sonde TCP (qui réussit dès que le port est lié) constitue donc un garde-fou plus sûr. Exemple : &#123; enabled = true, type = "TCP", path = "/api/v1/config", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes, qui vérifie périodiquement si le conteneur PeerTube en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. Utilise l'endpoint public et non authentifié '/api/v1/config' de PeerTube. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/config", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod par le biais de la configuration PeerTube. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce module. `liveness_probe` pilote les sondes de vivacité *et* de disponibilité (readiness) de kubelet et, comme le socle la met en miroir dans le `HealthCheckPolicy` de la Gateway, le contrôle de santé de l'équilibreur de charge également. Ce contrôle requiert un **200 explicite** :

- `startup_probe` : **TCP** sur le port 9000, toutes les 15 s, jusqu'à 20 échecs (environ cinq minutes), car PeerTube migre son schéma et crée `root` avant de desservir correctement le HTTP. Le `path` qu'il contient est ignoré tant que le type est TCP.
- `liveness_probe` : HTTP `/api/v1/config`, délai initial de 60 s, toutes les 30 s. Cet endpoint est public et renvoie 200, ce sur quoi s'appuyait l'enregistrement du 2026-08-12 pour la Gateway.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/config"   # answers 200
  check_interval = "60s"              # note the field name: check_interval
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

**Update**. Un test de disponibilité et une politique d'alerte sont créés ; le pod reste inchangé. ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui fait appel au même code de module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.tcpSocket.port}{"\n"}'
# /api/v1/config  /api/v1/config  9000
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/v1/config

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/config   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- Modifiez `health_check_config` et appliquez : les sondes du pod et le `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active.
- Téléchargez une vidéo et observez `lab-cpu-limit` : le transcodage est l'opération la plus gourmande en CPU sur PeerTube.

#### Points de vigilance {#watch-out-for-7}

- **Maintenez `liveness_probe.path` sur un endpoint qui renvoie un 200 explicite.** Un chemin qui redirige ou renvoie 204 maintient le pod à l'état Ready alors que la Gateway renvoie des 503.
- Ne basculez pas `startup_probe` en HTTP avec un budget trop court : le premier démarrage exécute des migrations.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; la réponse HTTP via la Gateway constitue le signal pertinent.

#### Rétablir {#revert-7}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service complémentaire que l'application contacte via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (avec un remplacement équivalent du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service complémentaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Résistant aux modifications | Ce qu'il fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation. Jobs K8s à exécuter avant l'application. Exemple : [&#123; name = "db-setup", description = "", image = null, command = ["sh", "init.sh"], args = [], env_vars = &#123;}, secret_env_vars = &#123;}, cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 600, max_retries = 1, task_count = 1, execution_mode = "TASK", mount_nfs = false, mount_gcs_volumes = [], depends_on_jobs = [], execute_on_apply = false, script_path = null }]. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Jobs planifiés (cron) exécutés dans le cluster selon un calendrier récurrent. |
| `additional_services` | `[]` | Oui | Services d'accompagnement supplémentaires déployés aux côtés de l'application. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create PeerTube Database, User, and required Postgres extensions (pg_trgm, unaccent)"
    image            = "postgres:15-alpine"
    script_path      = "../PeerTube_Common/scripts/peertube/db-init.sh"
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'
# 200
```

#### Pour aller plus loin {#explore-further-8}

- Retirez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **aux côtés** du `db-init` intégré. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer la même tâche.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans changement laisse les jobs terminés tranquilles.
- Les pods compagnons sont facturés comme n'importe quel pod. PeerTube n'utilise pas `NGINX_URL` ; cela sert uniquement à illustrer le mécanisme.
- Le job `db-init` crée le rôle, la base de données et les extensions de PeerTube. Une liste sans ce job laisse un nouveau déploiement sans utilisateur de base de données, et PeerTube ne peut pas démarrer.
- Un `script_path` relatif est résolu à partir du répertoire du socle (`modules/App_GKE`), c'est pourquoi le `db-init` de l'exemple pointe vers `../PeerTube_Common/…`.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Revenir en arrière {#revert-8}

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer son fonctionnement, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres CI/CD et Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Résistant aux modifications | Ce qu'il fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur automatisé Cloud Build pour la CI/CD. Lorsqu'il est activé, les pushes sur la branche main builderont et déploieront automatiquement votre application (par ex. false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par ex. 'https://github.com/username/repo'). Obligatoire lors de l'utilisation de déclencheurs Cloud Build pour des déploiements automatisés. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Obligatoire lorsque enable_cicd_trigger est défini sur true. Pour le générer : https://github.com/settings/tokens -> Generate new token (classic). Portées (scopes) : repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. Pour le trouver, rendez-vous sur https://github.com/settings/installations -> Configure Google Cloud Build -> Copiez l'ID depuis l'URL (par ex. .../installations/12345678). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Configurez les motifs de branches, les fichiers inclus/ignorés et les paramètres de build. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | Oui | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy (déployant automatiquement en dev) au lieu de déployer directement sur GKE. Effectuez la promotion vers staging et prod via la console Google Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | Oui | Liste ordonnée des étapes du pipeline Cloud Deploy. Chaque étape définit une cible d'espace de noms GKE et des contrôles de promotion optionnels. Les noms d'étapes deviennent des noms de profils Skaffold et doivent être uniques. Valeur par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire prévient : non résistant aux modifications). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Guide pratique de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** builder et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image n'ayant pas été signée par chaque attestor de la politique, y compris lors des retours arrière. `Services_GCP` dispose de son propre attestor, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. N'essayez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour identifier les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment de la planification — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Revenir en arrière {#revert-9}

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** monter le partage NFS partagé où l'application écrit, prouver que les fichiers survit au remplacement d'un pod, et reconnaître que la machine virtuelle NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Monte le partage NFS de Services_GCP (sous-arbre délimité à l'application `/share/<SERVICE>`) dans le pod et les jobs qui le demandent. Rend également disponible l'hôte Redis par défaut. |
| `nfs_mount_path` | `"/mnt/nfs"` | Yes | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (vérification au moment du plan). |
| `nfs_instance_name` | `""` | Yes | Utilise une machine virtuelle NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour une machine virtuelle NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

**PeerTube n'utilise pas le partage.** Il conserve ses fichiers dans les deux buckets et n'écrit rien
sous `nfs_mount_path`. Le partage est monté parce que `enable_nfs` a pour valeur par défaut `true` — ce qui
explique également pourquoi le déploiement utilise la stratégie `Recreate` — et il **est** critique : l'hôte Redis par défaut
est ce serveur NFS, et la file d'attente de jobs de PeerTube ne peut pas fonctionner sans Redis. Le fichier
témoin ci-dessous vous appartient.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). ~5 minutes.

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

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-10}

- Définir `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Ne contournez pas le problème en désactivant Redis : PeerTube en a besoin. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` identiques signifient que le NFS est critique même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou redirigé ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphemère du pod — seule une séquence écriture-redémarrage-lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier témoin reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** ajouter un bucket et un montage GCS Fuse sans perdre le montage `/data` propre à PeerTube, voir
> où PeerTube conserve ses vidéos et son état local, et chiffrer les buckets avec une clé gérée par le client.

**Vous allez :** ajouter un bucket `assets` avec le versionnement activé · le monter sur `/srv/gcs` à côté du montage `data` du
module · écrire un fichier depuis le pod et le retrouver dans le bucket · relire les deux
buckets de PeerTube · activer CMEK.
**Durée :** 30 min · **Coût :** faible (stockage dans un bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Commutateur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | Buckets Cloud Storage à provisionner pour l'application — chaque entrée définit un suffixe de nom, un emplacement, une classe de stockage, le versionnement et les contrôles d'accès. |
| `gcs_volumes` | `[]` | Yes | Volumes GCS Fuse. Monte des buckets GCS via CSI. Exemple : [&#123; name = "gcs-pvc", bucket_name = "my-bucket", mount_path = "/data", readonly = false, mount_options = "value" }]. |
| `manage_storage_kms_iam` | `false` | **No** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé Artifact Registry ; elle n'est appliquée qu'à un registre que ce module crée lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Yes | Protection de la rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé de Services_GCP. |
| `delete_untagged_images` | `true` | Yes | Même périmètre que ci-dessus. |
| `image_retention_days` | `30` | Yes | Même périmètre que ci-dessus. |

**Où PeerTube conserve ses données.** Cloud SQL contient les utilisateurs, les chaînes, les métadonnées vidéo et l'état
de fédération. `gcs-$SERVICE-videos` contient les vidéos, les images et les autres fichiers, écrits par le client
compatible S3 de PeerTube à l'aide de la clé HMAC du compte de stockage, chaque type dans son propre dossier. Les
dossiers depuis lesquels les lecteurs récupèrent les données sont publics et le bucket dispose d'une règle CORS pour eux. `gcs-$SERVICE-data` est monté sur `/data` tandis que
`enable_gcs_storage_volume = true` (la valeur par défaut) contient l'état local de PeerTube ; le montage définit
`uid=999,gid=999`, l'utilisateur de PeerTube.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # keep the default entry
  { name_suffix = "assets", versioning_enabled = true },   # -> gs://gcs-<SERVICE>-assets
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "assets".
  # mount_options REPLACES the defaults, so restate them; uid/gid make it writable by uid 999
  { name = "assets", mount_path = "/srv/gcs", readonly = false,
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"] },
]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. ~8 minutes.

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

Ensuite, lisez les propres buckets de PeerTube :

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\n"}{end}'   # /data is still there
gcloud storage ls "gs://gcs-$SERVICE-data/"      # PeerTube's local-state directories
gcloud storage ls "gs://gcs-$SERVICE-videos/"    # empty until a video is uploaded
```

Téléchargez une courte vidéo dans PeerTube (connecté en tant que `root`), attendez le traitement et listez à nouveau le
bucket `videos` : des objets apparaissent sous les préfixes ci-dessus. Ce téléchargement n'a pas été exécuté sur
ce module ; la structure est lue à partir du code du module.

#### Pour aller plus loin {#explore-further-11}

- Le pilote GKE Fuse n'attribue pas par défaut un propriétaire accessible en écriture aux utilisateurs non root, ce à quoi servent les options `uid`/`gid`. PeerTube s'exécute en tant qu'uid 999, donc son propre montage `data` en a également besoin.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- **Ne nommez pas une entrée `gcs_volumes` de la même façon que `data`.** Vos entrées sont ajoutées au propre montage `/data` du module, et seule une entrée portant ce nom le remplace. Avec un autre chemin, ou sans les options `uid`/`gid`, PeerTube ne peut pas y conserver son état local.
- **Ne redéfinissez pas `videos` dans `storage_buckets`.** Votre entrée l'emporte sur celle du module, et la valeur par défaut de la variable `public_access_prevention = "enforced"` bloquerait l'autorisation publique dont dépend le lecteur de PeerTube.
- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée que vous avez ajoutée supprime le bucket **avec son contenu**. `data` et `videos` proviennent de la configuration de PeerTube, les omettre ne les supprime donc pas.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | Oui | Active Redis comme backend de file d'attente de jobs BullMQ pour PeerTube. Redis est OBLIGATOIRE pour PeerTube (le transcodage, la livraison par fédération et les notifications transitent tous par BullMQ) — PeerTube ne dispose d'aucun mécanisme de secours en mémoire. Lorsqu'elle est définie sur true et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par PeerTube pour le cache et le stockage des sessions. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est défini sur true. Remplacez-le par un hôte Redis externe tel qu'une instance Cloud Memorystore. (ex. : '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis. PeerTube l'utilise pour se connecter aux opérations de cache et de session. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH enabled), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle (Foundation) injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Redis est obligatoire pour PeerTube** — le transcodage, la livraison par fédération et les notifications transitent par sa file d'attente basée sur Redis. Conservez `enable_redis = true`. PeerTube ne lit pas `REDIS_URL` : le point d'entrée copie `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH` dans `PEERTUBE_REDIS_HOSTNAME`, `PEERTUBE_REDIS_PORT` et `PEERTUBE_REDIS_AUTH` au démarrage. Le Redis partagé écoute sur le port 6379 sans mot de passe, par conséquent **les deux modifications ci-dessous cassent la file d'attente de PeerTube** jusqu'à ce que vous les annuliez ; appliquez, lisez les variables et annulez immédiatement.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le secret explicit-secrets est mis à jour et le pod redémarre (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la référence, où `REDIS_URL=redis://<nfs-ip>:6379` était présent et `REDIS_AUTH` absent. Les propres copies de PeerTube suivent :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'cat /proc/1/environ | tr "\0" "\n" | grep ^PEERTUBE_REDIS_ | cut -d= -f1'
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i redis     # connection errors while the lab values are set
```

#### Pour aller plus loin {#explore-further-12}

- Ne définissez **pas** `enable_redis = false` sur ce module : la file d'attente de jobs de PeerTube n'aurait nulle où aller.
- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis managé.

#### Points de vigilance {#watch-out-for-12}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et n'échoue qu'au sein de l'application. Avec la segmentation réseau (Lab 6) activée, la NetworkPolicy autorise l'égresse vers l'hôte Redis configuré.

#### Rétablir {#revert-12}

```hcl
redis_port = "6379"
redis_auth = ""
```

---

### Lab 16 — Configuration de la base de données (Groupe 16) {#lab-16--database-configuration-group-16}

> **Objectif :** voir comment la connexion à la base de données de PeerTube est câblée, comprendre quels paramètres de base de données sont inertes ou dangereux, et exécuter une véritable rotation de mot de passe.

**Vous allez :** lire les paramètres de base de données reçus par PeerTube · confirmer que `db_name`/`db_user` ne renomment rien · activer la rotation automatique des mots de passe, la déclencher et confirmer que PeerTube se reconnecte.
**Durée :** 40 min · **Coût :** faible (un Cloud Run Job de rotation, un service de répartition et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | Oui | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou des versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (ex. : 'MYSQL' ou 'POSTGRES') |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). **Modifier cette valeur sur un déploiement en cours d'exécution rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit réexécuté. |
| `enable_postgres_extensions` | `true` | Oui | Active l'installation automatique des extensions PostgreSQL. Applicable uniquement lors de l'utilisation de bases de données PostgreSQL. (ex. : false) |
| `postgres_extensions` | `["pg_trgm", "unaccent"]` | Oui | Liste des extensions PostgreSQL à installer (ex. : ['pg_trgm', 'unaccent']). Extensions courantes : postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation automatique des plugins et composants MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL. (ex. : false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer (ex. : ['audit_log', 'validate_password']). Plugins courants : validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un Cloud Run Job de rotation `<SERVICE>-pw-rotator`, un service de répartition (dispatcher) et un déclencheur Eventarc activé par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Oui | Temps d'attente en secondes après qu'un nouveau mot de passe de base de données a été écrit dans Secret Manager avant de redémarrer les pods GKE. Permet à la réplication globale de Secret Manager de se terminer afin que le nouveau mot de passe soit disponible pour tous les pods avant que l'ancien ne soit invalidé. Utilisé uniquement lorsque enable_auto_password_rotation est défini sur true. (ex. : 90) |
| `sql_instance_name` | `""` | Oui | Utilise une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `db_name` | `"peertube"` | Oui | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL pour PeerTube. Injecté dans le conteneur PeerTube en tant que PEERTUBE_DB_NAME. — le renommage nécessite une migration manuelle des données. (ex. : 'peertube', 'peertube_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"peertube"` | Oui | Nom d'utilisateur de la base de données PostgreSQL créé pour PeerTube. Injecté dans le conteneur PeerTube en tant que PEERTUBE_DB_USERNAME. Le mot de passe est généré automatiquement, stocké dans Secret Manager et injecté en tant que PEERTUBE_DB_PASSWORD. (ex. : 'peertube', 'peertube_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_gcs_storage_volume` | `true` | Oui | Monte le bucket GCS 'data' via FUSE sur /data. L'état local de PeerTube (hors stockage d'objets) — plugins, logs, tmp/cache — réside toujours sous /data, que le stockage d'objets soit activé ou non pour le contenu vidéo. Désactivé automatiquement lorsque stateful_pvc_enabled est défini sur true (le PVC en mode bloc prend le même chemin de montage à la place) pour éviter un double montage. |

**Notes spécifiques à PeerTube.**

- `db_name` et `db_user` ne sont **pas utilisés pour le nommage**. Leurs descriptions indiquent qu'ils sont injectés sous les noms `PEERTUBE_DB_NAME` et `PEERTUBE_DB_USERNAME` ; en réalité, le socle crée la base de données et l'utilisateur avec des noms dérivés du nom du service et les injecte — sous les noms de PeerTube, car `main.tf` corrige les alias vers `PEERTUBE_DB_HOSTNAME`/`_PORT`/`_USERNAME`/`_NAME`/`_PASSWORD`. Les variables `db_*_env_var_name` de l'annexe ne les modifient pas.
- `enable_postgres_extensions` et `postgres_extensions` (`pg_trgm`, `unaccent`) pilotent le job d'extension du socle. Le propre mécanisme `db-init` de PeerTube crée les deux mêmes, ils existent donc dans les deux cas. Conservez-les.
- `enable_mysql_plugins` et `mysql_plugins` ne s'appliquent pas : PeerTube fonctionne uniquement sur PostgreSQL. **Ne modifiez pas `database_type`.**
- `enable_gcs_storage_volume` (valeur par défaut `true`) monte `gcs-$SERVICE-data` sur `/data` (Lab 14). Le wrapper le désactive de force lorsque `stateful_pvc_enabled` est actif, car le PVC prend `/data` (Lab 7). Le désactiver de son propre chef laisse l'état local de PeerTube sur le disque éphémère du pod, perdu à chaque redémarrage.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
db_name                        = "labgkedb"          # set to prove it is inert
db_user                        = "labgkeuser"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Le pod redémarre avec les nouvelles variables d'environnement ; le job de rotation, le répartiteur et le déclencheur sont créés. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# PeerTube's database settings are the foundation's values under PeerTube's names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOSTNAME PORT USERNAME NAME; do echo "$v: $(printenv PEERTUBE_DB_$v)"; done; echo "DB_NAME=$DB_NAME"'
# HOSTNAME: 127.0.0.1, PORT: 5432, USERNAME/NAME: the service name with underscores (not labgkedb)

# db_name/db_user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

À présent, effectuez une véritable rotation du mot de passe, puis faites en sorte que PeerTube le prenne en compte (après le redémarrage, connectez-vous et ouvrez **My library** (Ma bibliothèque), qui lit la base de données) :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "password authentication|sequelize.*error" || echo "no DB auth errors"
```

#### Pour aller plus loin {#explore-further-13}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` fait échouer le plan — lisez l'erreur, mais n'appliquez pas un `NONE` fonctionnel : PeerTube ne peut pas s'exécuter sans PostgreSQL.
- `enable_postgres_extensions = true` avec `database_type = "MYSQL"` fait échouer le plan.

#### Points de vigilance {#watch-out-for-13}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit une nouvelle version de secret tandis que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — chaque connexion échoue jusqu'à ce que `db-create` soit réexécuté. Utilisez plutôt la rotation.
- Après une rotation, les pods conservent le mot de passe avec lequel ils ont démarré. Les nouvelles connexions à la base de données provenant d'un pod non redémarré échouent dès que l'ancien mot de passe cesse de fonctionner ; redémarrez la charge de travail après l'intervalle de synchronisation (l'étape ci-dessus effectue cette opération).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent en `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume à l'IP privée de l'instance — ne supposez pas qu'ils correspondent d'une plateforme à l'autre.

#### Rétablir {#revert-13}

```hcl
db_name                       = "peertube"
db_user                       = "peertube"
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

La désactivation de la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (ayant subi la rotation) reste valide.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'export de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Ce que vous allez faire :** modifier le planning et la rétention du CronJob de sauvegarde · lancer un export immédiat et trouver le fichier dans le bucket de sauvegarde · voir quel fichier est lu lors d'une restauration.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare de sauvegarde d'exemple pour PeerTube.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées de la base de données et de NFS (par exemple, '0 2 * * *' pour tous les jours à 2 h). Laissez vide pour désactiver les sauvegardes planifiées. |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Ne constitue pas une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique de la sauvegarde de la base de données lors du déploiement. Le fichier est lu depuis le bucket de sauvegardes. (par exemple, false) |
| `backup_source` | `"gcs"` | Yes | Conserver sur `gcs` : sur GKE, l'importation ne lit que le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip' ou 'auto'. Le format 'auto' le détecte à partir de l'extension du fichier. (par exemple, 'sql' ou 'tar') |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par exemple, 'backup.sql', '2024-01-15-dump.sql.gz') |

**`backup_file` est le fichier lu par une restauration**, sous forme de nom de fichier simple dans `gs://gcs-$SERVICE-backups/`
(par défaut `backup.sql`). Rien ne prépare ce fichier pour PeerTube ; consultez la section *Pour aller plus loin*. La sauvegarde
ne couvre que **la base de données uniquement** : les fichiers vidéo dans `gcs-$SERVICE-videos` et l'état local de PeerTube dans
`gcs-$SERVICE-data` n'y figurent pas.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. Environ 3 minutes.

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
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'injecte que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. PeerTube applique toutes les migrations plus récentes lors de son prochain démarrage.
- Pour conserver également les vidéos, copiez le bucket : `gcloud storage cp -r "gs://gcs-$SERVICE-videos/*" gs://<your-archive-bucket>/`.

#### Points de vigilance {#watch-out-for-14}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* ("contient déjà … tables, la sauvegarde n'a donc pas été restaurée"), et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- Une base de données restaurée sans le contenu correspondant du bucket `videos` et `data` répertorie des vidéos dont les fichiers sont introuvables.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-14}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données PeerTube lors du déploiement.

**Ce que vous allez faire :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du job pour prouver le respect de l'ordre.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Utile pour injecter des données initiales (seeding), créer des schémas supplémentaires ou exécuter du DDL personnalisé. (par exemple, false) |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://, par exemple 'my-bucket'). Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL (par exemple, 'scripts/init/'). Les scripts seront exécutés par ordre alphabétique. Nommez les scripts avec des préfixes numériques pour définir l'ordre (par exemple, 001_schema.sql, 002_data.sql). Par exemple, 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données plutôt qu'en tant qu'utilisateur de l'application. Activez cette option pour les scripts nécessitant des privilèges élevés (par exemple, la création d'utilisateurs ou l'installation d'extensions). (par exemple, false) |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur un bucket et le job de scripts sont créés. Environ 5 minutes.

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

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque afin que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez vos scripts réels de manière à ce qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quels cas le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Ne modifiez pas les tables internes de PeerTube de cette manière : ses propres migrations gèrent ce schéma.
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant amène le job à ne rien trouver.

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel PeerTube s'exécute déjà, le déplacer vers votre propre domaine si vous en avez un et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par le socle · éventuellement passer à votre propre domaine et y pointer l'élément `host` de PeerTube · apprendre l'effet d'un renommage de l'IP statique.
**Durée :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale — déjà inclus dans le socle · **Prérequis / configuration externe :** aucun pour l'élément `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable | Fonction |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Utilisés pour cibler les règles de pare-feu VPC. Le tag par défaut 'nfsserver' est requis pour la connectivité NFS lorsque enable_nfs est défini sur true. Ajoutez des tags supplémentaires selon les besoins pour des règles de pare-feu personnalisées (ex. : ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet, le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Définissez ce paramètre sur true pour activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. Lorsqu'il est activé, une Gateway dotée d'une IP statique est automatiquement provisionnée (ex. : false). |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (ex. : ['app.example.com', 'www.example.com']). Si enable_custom_domain est sur true et que cette liste est vide, un domaine nip.io basé sur l'IP statique générée automatiquement sera utilisé pour les tests. |
| `reserve_static_ip` | `true` | Oui | Réserve une IP externe statique pour une configuration de point de terminaison prévisible (true/false). Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique à partir du préfixe de ressource. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de PeerTube : le socle s'exécute déjà derrière la Gateway** (tâche 1, étape 3), donc leur application ne change rien. Utilisez ce lab pour inspecter la Gateway, puis — avant que du contenu réel n'existe — déplacez-la vers votre propre domaine : `application_domains = ["videos.example.com"]`, un enregistrement `A` pointant vers l'IP de la Gateway, et l'élément `host = "videos.example.com"` du lab 3 pour que PeerTube y construise ses liens et ses adresses de fédération.

#### Étape 2 — Apply {#step-2--apply-16}

Uniquement si vous définissez un domaine : **Update** (attention : `enable_custom_domain` n'est pas modifiable). La Gateway `$PREFIX-gateway`, l'objet HTTPRoute, les éléments `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. Environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/config

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/config"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'      # https://<a-b-c-d>.nip.io
```

Dans l'enregistrement du 2026-08-12, la Gateway a répondu 200 sur l'élément `/api/v1/config`. Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période.

#### Explorer plus loin {#explore-further-16}

- **Confirmer qu'il n'y a pas de seconde porte.** L'élément `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec l'élément `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP de niveau 4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. L'élément `NodePort` n'est pas converti et ses ports de nœud ne sont pas situés derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Renommage de l'IP statique (non modifiable) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et, si `host` est vide, nouveau nom d'hôte PeerTube. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` n'affiche aucun nouveau tag, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-16}

- **Modifier l'adresse publique change l'identité de PeerTube tant que `host` est vide.** Chaque objet fédéré créé sous l'ancien hôte `nip.io` continue d'y pointer. Éinglez l'élément `host` (lab 3) avant qu'un contenu réel n'existe si l'adresse est susceptible de changer.
- Désactiver la Gateway (`enable_custom_domain = false`) transforme le Service en un simple élément `LoadBalancer` en HTTP, tandis que PeerTube continue d'annoncer `https` sur le port 443 — non testé sur ce module.
- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également le nom mais ne possède pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Restaurer {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Il s'agit du socle de base. Si vous êtes passé à un domaine, supprimez l'enregistrement DNS que vous avez créé ; si vous avez modifié l'élément `static_ip_name`, réexécutez la tâche 1, étape 3 pour actualiser les éléments `HOST`, `URL` et `LB_IP`.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · constater qu'une requête anonyme est redirigée vers la page de connexion Google et qu'une session de navigateur autorisée aboutit.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (console uniquement — la création programmatique est dépréciée) ; la Gateway active (élément `enable_custom_domain = true` du lab 19 ou élément `enable_cloud_armor = true` du lab 21) ; élément `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan (plan-time) de l'étape 2 s'exécutent sans cela.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable | Fonction |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour l'authentification et l'autorisation via la Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit défini sur true. IAP offre une sécurité de type Zero Trust avec une authentification Google, protégeant votre application avec un contrôle d'accès de niveau entreprise (ex. : false). |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail des utilisateurs autorisés à accéder via IAP (ex. : ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Les utilisateurs doivent posséder un compte Google. Les comptes de service peuvent être utilisés pour un accès automatisé. |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (ex. : ['group:engineering@example.com']). L'utilisation de groupes simplifie la gestion des accès. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est sur true. Créez-le dans Google Cloud Console > APIs & Services > Credentials (API et services > Identifiants). |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est sur true. Créez-le dans Google Cloud Console > APIs & Services > Credentials (API et services > Identifiants). |
| `iap_support_email` | `""` | Oui | Adresse e-mail de support affichée sur l'écran de consentement OAuth lorsque les utilisateurs sont redirigés pour s'authentifier via IAP. Requis lorsque enable_iap est sur true. Doit être une adresse e-mail valide ou une adresse de groupe Google (ex. : 'help@example.com'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen (API et services → Écran de consentement OAuth)** : configurez-le (type *Internal* si votre projet se trouve au sein d'une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID (API et services → Identifiants → Créer des identifiants → ID client OAuth)**, sélectionnez le type **Web application (Application Web)**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle complémentaire pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez l'élément `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à PeerTube. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par IAP.

#### Explorer plus loin {#explore-further-17}

- **IAP ferme PeerTube au Fediverse.** D'autres instances récupèrent des acteurs et des vidéos sans identité Google, de sorte que la fédération s'arrête lorsque IAP est activé. Les fichiers vidéo du bucket public `videos` restent lisibles dans les deux cas : IAP ne couvre pas le bucket.
- Essayez d'activer l'élément `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-17}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un Service `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte qu'il n'y a pas de seconde adresse (voir la section *Explorer plus loin* du lab 19) ; l'élément `service_type = "NodePort"` n'est pas converti et ne se situe pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui permet également d'ouvrir d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisation vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Restaurer {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

Le passage de l'élément `curl` à l'élément `https://$HOST/api/v1/config` renvoie à nouveau le code 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique attachée au service de backend de la Gateway · observer le passage des sondes SQLi/XSS de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la politique `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; blocage basé sur le débit à 500 req/min par IP à la priorité 2000 ; autorisation par défaut) et l'attache via le `GCPBackendPolicy`. Active la Gateway. Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (par ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est attachée. |
| `enable_cdn` | `false` | Oui | Définir sur true pour activer Cloud CDN via GCPBackendPolicy pour une diffusion de contenu plus rapide à l'échelle mondiale. Configure automatiquement l'API Gateway avec les paramètres CDN. (par ex. false) |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (avertissement : `enable_cloud_armor` n'est pas update-safe). Si la Gateway n'était pas déjà active (lab 19 ramené en arrière), elle est créée maintenant avec un certificat `nip.io`, et l'IP de l'équilibreur de charge régional est libérée. ~10 minutes, plus le temps de délivrance du certificat.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/config"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours attachée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (lab 19 *Explore further*) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée ; si aucune autre fonctionnalité des labs 19 à 21 ne maintient la Gateway, celle-ci est supprimée et une IP d'équilibreur de charge régional est à nouveau réservée (relisez `LB_IP`).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet, et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les relire · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le propre rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'agent de déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Crée un périmètre standard avec des niveaux d'accès pour le VPC, les IP admin, IAP et CI/CD. Ignore l'action avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que l'agent de déploiement n'a pas les permissions. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` jusqu'à ce que les journaux soient propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/api/v1/config" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-19}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation, examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation peut perturber immédiatement les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-19}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Task 3 — Opérer et maintenir en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, réplicas (pods), autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne gare pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est construite et les réplicas (pods) sont remplacés (Recreate lorsque le service NFS est monté, attendez-vous donc à une courte interruption).

4. **Redémarrer les réplicas (pods)** pour prendre en compte des secrets pivotés ou une image repoussée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la perspective propre de l'application plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "migrat|sequelize|error" | tail -5
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # PeerTube (Node.js) output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="peertube"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** (Charges de travail) affiche le nombre de réplicas, l'utilisation du CPU et de la mémoire ainsi que le nombre de redémarrages par réplica (pod).

3. **Vue de l'équilibreur de charge (load-balancer)** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** (Services réseau → Équilibrage de charge) affiche le taux de requêtes, la latence et l'état de santé du backend. Les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Résoudre les problèmes et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de réplicas).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Réplica (Pod) non prêt / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde**, et non un dépassement de mémoire (qui indique `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du réplica (pod) (Tâche 2, étape 3).
- **PeerTube affiche une page d'erreur, ou le journal indique des erreurs de connexion Sequelize :** confirmez que le conteneur secondaire (sidecar) `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les réplicas (pods) (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement de nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne rien exécuter silencieusement.
- **Réplica (Pod) en attente (Pending) :** les événements `kubectl describe pod` en indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en expose pas sur son formulaire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de CPU du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du réplica (pod) — la vérification de santé de la Gateway nécessite un littéral `200`, tandis que le kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP transitant par l'équilibreur de charge (LB).
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Attention à* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement lors de la création), `network_tags`, `db_name`/`db_user`, `application_display_name`/`description`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), ainsi que les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bogue de fournisseur. Exécutez de nouveau **Update** (Mettre à jour) sans modification ; lors des tests, la deuxième exécution a abouti dans les deux cas.
- **Échec de la construction ou de la mise en miroir de l'image :** examinez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission de la part de l'application :** le réplica (pod) s'exécute en tant que compte de service Kubernetes (SA) lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA un accès de type `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les spécificités propres à chaque paramètre.

---

## Task 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données et son utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle (Gateway) et les IP statiques, la règle Cloud Armor ainsi que les objets de surveillance. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Tâche 1 | Dans un projet créé par RAD pour vous, la substitution au niveau du projet de `storage.publicAccessPrevention` | Supprimé par la destruction elle-même |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (API et services → Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service de backend lorsque la passerelle (Gateway) est supprimée |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

### Remarques spécifiques à PeerTube pour les tâches 3 à 6 {#peertube-specific-notes-for-tasks-36}

- **Mise à niveau de PeerTube.** Épinglez `application_version` à un tag de release (lab 3). L'image est re-buildée à partir de ce tag et PeerTube applique ses migrations au démarrage du nouveau pod. Effectuez d'abord un export (lab 17) : une migration ne peut pas être annulée par un retour arrière de l'image.
- **Pod Ready mais la passerelle renvoie 503.** Le chemin de vivacité ne répond plus par un 200 littéral — vérifiez `liveness_probe` (lab 10) et `HealthCheckPolicy`.
- **Le pod n'est jamais Ready.** Lisez les logs du pod : `Waiting for database...` se terminant par `Database connection
  timeout` signifie que le sidecar proxy ou `db-init` ; une erreur nommant Redis signifie que la VM NFS/Redis ne tourne pas ou que `redis_host` est incorrect (lab 15).
- **Les liens ou la fédération pointent vers le mauvais hôte.** Le nom d'hôte de PeerTube provient de `host`, ou de `GKE_SERVICE_URL` lorsque `host` est vide (tâche 2). Une fois que du contenu réel existe, une modification nécessite le script de maintenance `update-host` de PeerTube.
- **L'upload ou la lecture de vidéos échoue avec une erreur d'accès.** Le compte de stockage a besoin de `roles/storage.objectAdmin` sur `gcs-$SERVICE-videos` et `allUsers` a besoin de `roles/storage.legacyObjectReader` sur ses dossiers (lecture) : `gcloud storage managed-folders get-iam-policy "gs://gcs-$SERVICE-videos/web-videos/"`.
  La prévention de l'accès public sur ce bucket doit être `inherited`, et non `enforced`.
- **Suppression (tear-down).** La suppression du déploiement supprime la base de données PeerTube ainsi que **les deux buckets contenant toutes les vidéos** (`force_destroy` est activé). Exportez la base de données (lab 17) et copiez d'abord `gcs-$SERVICE-videos` et `gcs-$SERVICE-data` si vous risquez d'en avoir besoin. Exécuter à la fois `PeerTube_CloudRun` et `PeerTube_GKE` dans un même projet créé par RAD partage une règle de contournement au niveau du projet : détruire l'un la supprime pour les deux.

## Annexe — Variables de câblage de la plateforme pour le groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées dans le formulaire ; la plateforme les définit. Sur ce module, les lignes `db_*_env_var_name` **ne sont pas utilisées** : `main.tf` corrige les alias de base de données pour utiliser les noms `PEERTUBE_DB_*` de PeerTube.

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier sauf en cas de personnalisation du module. (ex. : « PeerTube : Déployez un hébergement vidéo fédéré PeerTube sur Google Kubernetes Engine avec PostgreSQL géré, Redis et Cloud Storage compatible S3. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://docs.radmodules.dev/docs/modules/PeerTube_GKE') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'humain pour l'UI de confirmation de déploiement) pour décider quels indicateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP (1:1). create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (ex. : ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (ex. : 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si vrai, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez à vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le réserve aux utilisateurs autorisés uniquement. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez à faux pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'application. Cette variable est présente pour la compatibilité des interfaces mais n'est pas transmise à App_GKE — la variable `description` contrôle le champ de description de l'application et a priorité au point d'appel d'App_GKE. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Source de l'image de conteneur : 'prebuilt' (utiliser l'image existante du registre) ou 'custom' (builder à partir d'un Dockerfile). (ex. : 'prebuilt' ou 'custom') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | Image de conteneur pré-buildée (ex. : 'nginx:latest', 'us-docker.pkg.dev/cloudrun/container/hello'). Requis lorsque container_image_source='prebuilt' à moins d'utiliser un application_module. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources du conteneur. Spécifiez le CPU (ex. : '1000m' pour 1 CPU) et la mémoire (ex. : '512Mi', '2Gi'). Exemple : &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build de conteneur personnalisée. Requis lorsque container_image_source='custom'. Fournissez le chemin ou le contenu du Dockerfile, le contexte de build et des arguments de build facultatifs. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé depuis d'autres clusters GKE du même parc (fleet). Nécessite que la fonctionnalité GKE Hub Multi-Cluster Services soit activée sur le cluster. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection du cluster. Stratégie de choix du cluster cible. (ex. : 'explicit', 'round-robin' ou 'primary') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Oui | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application, limitant le total de CPU, de mémoire et le nombre d'objets que l'application peut consommer. Empêche une seule charge de travail de monopoliser les ressources du cluster dans des environnements partagés. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes CPU. Utilisé uniquement lorsque enable_resource_quota est vrai. Accepte la notation de quantité CPU de Kubernetes. (ex. : '4', '4000m') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Oui | Limites de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limite CPU. Utilisé uniquement lorsque enable_resource_quota est vrai. Doit être supérieur ou égal à quota_cpu_requests. (ex. : '8', '8000m') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes mémoire. Utilisé uniquement lorsque enable_resource_quota est vrai. Accepte la notation de quantité mémoire de Kubernetes. (ex. : '4Gi', '8192Mi') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limite mémoire. Utilisé uniquement lorsque enable_resource_quota est vrai. Doit être supérieur ou égal à quota_memory_requests. (ex. : '8Gi', '16384Mi') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de pods. Utilisé uniquement lorsque enable_resource_quota est vrai. (ex. : '20') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de services. Utilisé uniquement lorsque enable_resource_quota est vrai. (ex. : '10') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est vrai et que workload_type est 'StatefulSet'. (ex. : '5') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (ex. : '10.201.0.0/24') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"peertubedb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_db', 'crm_production') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur NE nomme PAS la base de données. Les deux modules socles (Foundations) dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"peertubeuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_user', 'crm_svc') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur NE nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, pointe vers le répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer lors de la fourniture de scripts personnalisés à partir d'un module conteneur (wrapper). Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier simple situé dans le bucket de sauvegardes. Modifier ceci ne change rien ; la variable est conservée pour que les configurations existantes continuent d'être analysées. |
| `application_module` | `""` | Oui | Sélectionnez un module d'application préconfiguré pour une configuration automatique. Laissez vide ou à null pour une configuration manuelle. Lors de l'utilisation d'un module, l'image du conteneur, le port, le type de base de données, les limites de ressources et d'autres paramètres sont configurés automatiquement. Vous pouvez toujours remplacer n'importe quelle valeur de module en définissant explicitement la variable correspondante. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire transportant l'utilisateur de la base de données. |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP depuis des scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où le runner Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants du runner. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'abandonner, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'à l'expiration du timeout global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `guardrails_admin_identity_email` | `""` | **Non** | Compte de service dont l'identité doit être empruntée uniquement pour le contournement storage.publicAccessPrevention au niveau du projet (voir provider-auth.tf). Laissez vide pour ignorer complètement ce contournement. L'appelant doit déjà détenir le rôle roles/iam.serviceAccountTokenCreator sur cette identité. (ex. : 'rad-guardrails-admin@host-project.iam.gserviceaccount.com') |
| `is_self_serve_project` | `false` | **Non** | Indique si le projet de ce déploiement est un projet GCP en libre-service géré par RAD. Injecté par le serveur ; ne définissez jamais ceci manuellement. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Kubernetes pour le montage. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Contournement du sous-réseau VPC intégré. Intégré uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de conventions ; déclaré mais NON transmis par ce module, donc le définir n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps (wall-clock) pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre d'App_GKE s'applique - le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers les destinataires et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Application Identity | Fixer le tag de l'image PeerTube et suivre le nouveau build et le déploiement, puis configurer `host` et l'e-mail `root` avant qu'un vrai contenu n'existe |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, comparer VPA et HPA, et identifier les paramètres d'exécution qui ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, observer la conversion des valeurs sensibles en Secret Kubernetes, et configurer un serveur SMTP pour PeerTube |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Migrer le stockage `/data` de PeerTube de GCS Fuse vers un disque persistant par pod avec un StatefulSet et **prouver** la persistance via un test d'écriture, de redémarrage et de lecture |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds à l'aide d'un PodDisruptionBudget et répartir les réplicas entre plusieurs zones |
| Lab 10 — Observability | Lire les sondes de PeerTube (qui alimentent également la vérification de santé de la Gateway), et ajouter un test de disponibilité sur `/api/v1/config` ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application contacte via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et consulter la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi PeerTube a besoin de NFS pour Redis bien qu'il n'y écrive rien |
| Lab 14 — Cloud Storage | Ajouter un bucket et un montage GCS Fuse sans perdre le montage `/data` de PeerTube, observer l'emplacement réel des vidéos et chiffrer les buckets avec des clés CMEK |
| Lab 15 — Redis Cache | Examiner les variables Redis dont dépend la file d'attente de jobs de PeerTube, et voir comment la définition d'un mot de passe les modifie |
| Lab 16 — Database Configuration | Trouver l'identité de la base de données de PeerTube, identifier les paramètres qui la définissent réellement, et exécuter une rotation de mot de passe en conditions réelles |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier le fichier lu lors d'une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données PeerTube |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel tourne déjà PeerTube, le rattacher à votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de PeerTube à l'aide d'IAP |
| Lab 21 — Cloud Armor & CDN | Associer un pare-feu applicatif (WAF) Cloud Armor bloquant les injections SQL et les failles XSS avec limitation de débit, et observer ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls & Audit Logging | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) |
