---
title: "Passbolt on GKE Autopilot — Lab Guide"
description: "Lab pratique : déployer Passbolt sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Passbolt_GKE.md @ 3ab7d334 sha256:c0f2f40d4496 -->

# Passbolt sur GKE Autopilot — Guide de lab {#passbolt-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Passbolt_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 50 à 70 minutes, incluant le premier déploiement, le
certificat `nip.io` et la configuration de l'extension de navigateur pour le compte administrateur ; chaque lab de fonctionnalité
15 à 40 minutes ; l'ensemble des labs de bout en bout environ 9 à 10 heures.

Passbolt est un gestionnaire de mots de passe d'équipe open source. Chaque secret est chiffré avec OpenPGP dans
l'extension de navigateur de l'utilisateur, et le serveur détient sa propre paire de clés GPG utilisée pour s'authentifier
auprès des clients. Il s'agit d'une application PHP (CakePHP) sur MySQL. Le module **Passbolt sur GKE Autopilot**
exécute l'image officielle `passbolt/passbolt` (préconstruite, mise en miroir dans Artifact Registry) en tant que
Deployment Kubernetes sur le cluster GKE Autopilot partagé, avec un side-car Cloud SQL Auth Proxy vers
Cloud SQL pour MySQL 8.0 et un équilibreur de charge Gateway API avec un certificat `nip.io` géré par Google
en façade. Les éléments spécifiques à Passbolt proviennent de la configuration partagée de l'application Passbolt :

- la commande du conteneur est encapsulée de sorte que `APP_FULL_BASE_URL` soit défini à partir de l'URL du service
  injectée avant que le point d'entrée du fournisseur (`/docker-entrypoint.sh`) ne démarre nginx, php-fpm et cron ;
- les paramètres de base de données sont injectés sous les noms lus par Passbolt —
  `DATASOURCES_DEFAULT_HOST`, `_USERNAME`, `_DATABASE` et `_PASSWORD` — à côté des variables de la plateforme
  `DB_*` ;
- **trois emplacements persistants** : les fichiers de clés GPG protégés du serveur sur un volume GCS Fuse à
  `/etc/passbolt/gpg` (bucket `gcs-<service>-storage`), la paire de clés JWT sur un deuxième volume GCS Fuse
  à `/etc/passbolt/jwt` (bucket `gcs-<service>-jwt`), et le répertoire home `www-data` avec le
  trousseau GnuPG et le cache CakePHP sur le partage NFS à `/var/lib/passbolt` ;
- deux jobs d'initialisation : `db-init` (crée la base de données et l'utilisateur MySQL) et `admin-bootstrap` (génère
  ou importe la clé du serveur, installe le schéma et enregistre le premier administrateur à partir de
  `admin_email`, `admin_first_name` et `admin_last_name`).

Il n'y a aucun mot de passe administrateur nulle part dans le module : l'administrateur termine la configuration de son propre compte dans
l'extension de navigateur Passbolt via un lien à usage unique (tâche 2). Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

**Pourquoi le stockage des clés est important.** Si les fichiers de clés GPG du serveur disparaissent, le point d'entrée de
Passbolt génère silencieusement une nouvelle paire de clés et démarre de manière saine — et chaque client qui faisait confiance à l'ancienne
clé la refuse. Les labs 7, 13 et 14 traitent par conséquent `/etc/passbolt/gpg` et `/var/lib/passbolt`
comme des données qui ne doivent jamais être vidées, et la tâche 2 montre comment lire l'empreinte du serveur à
`/auth/verify.json` afin de prouver qu'elle ne change jamais.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de partage de mots de passe de
Passbolt. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis
vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut, la vérifier et terminer la
  configuration de l'administrateur. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce
catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de
  socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Passbolt avec les valeurs par défaut, l'atteindre en HTTPS, terminer la configuration de l'administrateur dans l'extension de navigateur et trouver chaque ressource créée | 50–70 min | Base de référence | **Extension de navigateur Passbolt** |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des étiquettes d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, enregistrer un deuxième administrateur via les paramètres de bootstrap et apprendre quels champs d'identité sont immuables | 20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner Passbolt avec `cpu_limit`/`memory_limit`, comprendre pourquoi il exécute un seul pod et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 25 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et voir les valeurs ayant l'apparence de secrets être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms de Passbolt avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement sans le couper de MySQL | 25 min | Non | Service mesh / MCS optionnel (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod, prouver la persistance avec une séquence écriture–redémarrage–lecture et conserver la clé du serveur là où elle est | 35 min | Oui (un disque de 10 Go par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les rollouts continuent de fonctionner | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de Passbolt sur `/healthcheck/status.json` (qui pilotent également la vérification de santé de la Gateway) et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Lire la chaîne `db-init` → `admin-bootstrap` de Passbolt, ajouter un CronJob planifié et un service auxiliaire que le pod joint par une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Voir ce que Passbolt conserve sur NFS (le trousseau GnuPG), prouver qu'il survit au remplacement d'un pod et comprendre pourquoi le point de montage ne doit pas bouger | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Lire les deux volumes de clés GCS Fuse de Passbolt, ajouter votre propre montage de bucket accessible en écriture par `www-data` et chiffrer les buckets avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis (Passbolt ne l'utilise pas) et voir exactement quelles variables atteignent le pod, avec et sans mot de passe | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Voir comment Passbolt reçoit ses paramètres MySQL, ajouter un alias de port et exécuter une rotation de mot de passe suivie du redémarrage dont Passbolt a besoin | 35 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande et comprendre pourquoi une sauvegarde Passbolt nécessite également la clé du serveur | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel Passbolt s'exécute déjà et le déplacer vers votre propre domaine sans casser l'extension de navigateur | 30 min | Oui (LB global + IP, déjà dans la base de référence) | Domaine propre optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de Passbolt avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et XSS ainsi que le trafic abusif, et observer ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (politique Armor, LB) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement des audits du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Passbolt depuis la plateforme RAD, y accéder en HTTPS, terminer la configuration du premier administrateur dans l'extension de navigateur et localiser chaque ressource qu'il provisionne.
- Prouver que la clé GPG du serveur survit au remplacement d'un pod et identifier chaque modification susceptible de la remplacer.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la stratégie déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'à la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le module existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` requiert au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- L'**extension de navigateur Passbolt** (Chrome, Firefox ou Edge) depuis
  [passbolt.com/download](https://www.passbolt.com/download), pour terminer la configuration de l'administrateur lors de la tâche 2.
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation de déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de champs (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifient ensuite à l'aide de **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="passbolt"           # application_name (Group 3) — also the container name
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` restent vides jusqu'à la fin du premier déploiement ; relancez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique) et définit `LB_IP` sur l'adresse de la Gateway, qui est le nom utilisé par les commandes de base génériques ci-dessous.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour.** Ouvrez le déploiement depuis la page **Déploiements** (**Deployments**), cliquez sur **Mettre à jour** (**Update**), cochez **Activer le mode avancé** (**Enable advanced mode**) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Compatibilité avec la mise à jour (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Mise à jour sécurisée** (**Update-safe**) issue des métadonnées du module. Un champ marqué comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce repère affiche un avertissement avant sa modification, car le changement risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Appliquer la mise à jour sécurisée** (**Enforce Update Safe**), les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces sections dans un projet personnel (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue lors du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Retour arrière** (**Revert**) (ou conservez les modifications si un lab suivant indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès sans rien modifier (ils sont signalés dans la section *Attention* (*Watch out for*) de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle (baseline) correspond aux valeurs par défaut du module ainsi qu'aux informations de l'administrateur. Le groupe 1 (`project_id`,
`tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous fournissent : exactement un pod Passbolt (`min_instance_count = max_instance_count =
1` ; 1 vCPU / 2 GiB issus de `cpu_limit`/`memory_limit`) ; un Deployment avec la stratégie de mise à jour `Recreate` (en raison du montage NFS) ; un sidecar Cloud SQL Auth Proxy, permettant à Passbolt d'atteindre MySQL sur `127.0.0.1` ; le partage NFS sur `/var/lib/passbolt` ; deux volumes GCS Fuse sur `/etc/passbolt/gpg`
et `/etc/passbolt/jwt`, possédés par l'uid/gid 33 (`www-data`) ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`
(`enable_custom_domain = true`, qui définit également `HTTPS=on` dans le conteneur) ; une base de données MySQL 8.0 et un utilisateur nommés d'après le service ; le secret du mot de passe de la base de données dans Secret Manager ; les buckets `gcs-<service>-storage`, `gcs-<service>-jwt`, `gcs-<service>-data` (issus du paramètre par défaut `storage_buckets` ; Passbolt ne l'utilise pas) et le bucket `gcs-<service>-backups` du socle ; ainsi qu'un CronJob d'export de base de données nocturne. Avec un réplica unique, aucun PodDisruptionBudget n'est créé, et Redis est désactivé.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Passbolt (GKE)** depuis la liste **Platform Modules**, et choisissez **Formulaire de configuration** (**Configuration Form**) sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, et dans le Groupe 3, définissez `admin_email` sur `<your-admin-email>` et `admin_first_name`/`admin_last_name` sur votre nom — le compte administrateur est enregistré à partir de ces informations, et `admin@example.com` (la valeur par défaut) n'est pas une adresse sur laquelle vous pouvez recevoir du courrier. Laissez tous les autres paramètres à leur valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet personnel, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie Services_GCP en premier si le projet ne l'a pas, met en miroir
   `passbolt/passbolt:5.19.0-1-ce` dans Artifact Registry, crée les buckets et l'espace de noms, exécute
   le `db-create` du socle, puis `db-init`, puis `admin-bootstrap` (l'apply attend la fin de chacun),
   et crée le Deployment et la Gateway. Un premier déploiement prend environ **20 à 35 minutes**.
   Le pod indique l'état Ready uniquement après le délai initial de 300 secondes de la sonde de disponibilité (readiness) (Lab 10).

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, relancez le bloc de variables d'environnement de la section **Prerequisites** afin que
   `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et
   recherchez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est active, le service Passbolt est créé en tant que
   `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`. Une nouvelle Gateway peut renvoyer
   `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io`
   met typiquement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de diagnostiquer quoi que ce soit.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **Non** | L'ID de projet d'un projet Google Cloud dans lequel le module GCP_Services a été déployé. Tous les noms de ressources, attributions IAM et activations d'API sont limités à ce projet (ex. : 'my-project-123'). |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (ex. : 'us-central1'). Utilisée en secours lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (ex. : prod, dev, t1) — la limite est fixée par la restriction de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Passbolt est actif. Son chemin de sonde est un point de terminaison de statut public :

   ```bash
   curl -s "$URL/healthcheck/status.json"; echo
   ```

   Le module indique que ce point de terminaison renvoie un code 200 sans authentification avec un corps `OK` une fois que
   Passbolt est prêt.

2. **Enregistrez l'empreinte de la clé du serveur.** Passbolt la publie ; c'est la valeur qui ne doit
   jamais changer pendant toute la durée de vie du déploiement :

   ```bash
   curl -s "$URL/auth/verify.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["body"]["fingerprint"])'
   export FPR=$(curl -s "$URL/auth/verify.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["body"]["fingerprint"])')
   ```

   Dans l'enregistrement du 15/09/2026, cette empreinte était identique avant et après la suppression du pod.

3. Vérifiez les trois emplacements persistants depuis l'intérieur du pod :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /var/lib/passbolt /etc/passbolt/gpg /etc/passbolt/jwt; ls -l /etc/passbolt/gpg /etc/passbolt/jwt'
   ```

   Attendez-vous à un système de fichiers NFS sur `/var/lib/passbolt` et à deux systèmes de fichiers GCS Fuse, avec
   `serverkey.asc` et `serverkey_private.asc` sous `/etc/passbolt/gpg`.

4. **Obtenez le lien de configuration à usage unique de l'administrateur.** `admin-bootstrap` a enregistré l'administrateur et a affiché le
   lien dans ses logs :

   ```bash
   kubectl get jobs -n "$NS"                                                # db-init and admin-bootstrap COMPLETIONS 1/1
   kubectl logs -n "$NS" job/"$SERVICE"-admin-bootstrap --all-containers | grep '/setup/'
   ```

   Le lien a la forme `<scheme>://<host>/setup/start/<user-id>/<token>` (les versions plus récentes de Passbolt
   peuvent afficher `/setup/install/...`). Si son schéma et son hôte ne sont pas `$URL` — le job ne s'exécute pas
   avec l'URL de service du pod — conservez le chemin et le jeton et placez `$URL` devant. Si le pod du job
   a déjà été nettoyé et que les logs ont disparu, consultez la tâche 5.

5. **Terminez la configuration dans le navigateur.** Ouvrez le lien dans un navigateur doté de l'extension
   Passbolt. L'extension crée *votre* paire de clés personnelle (différente de la clé du serveur),
   demande une phrase de passe qui ne quitte jamais le navigateur et enregistre votre clé publique auprès du
   serveur. Vous êtes alors connecté en tant qu'administrateur depuis `admin_email`. Ce parcours dans le navigateur n'a pas
   été testé dans les enregistrements de test.

6. Confirmez que l'administrateur est actif :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/bash www-data -c '/usr/share/php/passbolt/bin/cake passbolt users_index'
   ```

   Avant l'étape 5, l'administrateur apparaît comme non actif (comme dans l'enregistrement du 15/09/2026) ; après, il est actif.

Ce que le socle a provisionné, en un coup d'œil :

```bash
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~$PREFIX" --format="value(name)"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" | grep -i "${APP}"
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** envoyer des alertes de surveillance à des personnes nommées et appliquer des étiquettes d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte/tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Destinataires des e-mails d'alerte Cloud Monitoring. Une liste non vide active également la surveillance : un canal de notification par e-mail par adresse, des alertes d'utilisation du processeur et de la mémoire, et un tableau de bord GKE. N'accorde aucun accès IAM. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques de balisage de l'organisation telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (par ex. &#123; environment = "dev", team = "platform" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les étiquettes soient **mises à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/healthcheck/status.json" >/dev/null; done`) pour observer l'évolution des graphiques de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les étiquettes doivent être des clés/valeurs en minuscules (règles des étiquettes GCP). Une étiquette non valide fait échouer l'apply sur la première ressource GCP qui la rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** l'élément `support_users` du Lab 2 permet d'afficher le tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"passbolt"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le déploiement Kubernetes, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules, commencer par une lettre et ne contenir aucun espace. (par ex. 'passbolt', 'passbolt-prod') |
| `application_display_name` | `"Passbolt"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme et les tableaux de bord de surveillance. (par ex. 'Passbolt', 'Passbolt Production') |
| `application_description` | `"Passbolt team password manager on GKE"` | Oui | Brève description de l'objectif de l'application. Remplit les annotations du déploiement Kubernetes et la documentation de la plateforme. (par ex. 'Passbolt team password manager on GKE') |
| `application_version` | `"latest"` | Oui | Version de Passbolt à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '5.19.0-1-ce', de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez l'apply. |
| `admin_email` | `"admin@example.com"` | Oui | Adresse e-mail du compte administrateur Passbolt enregistré au premier démarrage. Récupérez le lien de configuration dans la sortie Cloud Logging du job d'initialisation admin-bootstrap après le premier déploiement. (par ex. 'admin@example.com') |
| `admin_first_name` | `"Admin"` | Oui | Prénom du compte administrateur Passbolt enregistré au premier démarrage. |
| `admin_last_name` | `"User"` | Oui | Nom de famille du compte administrateur Passbolt enregistré au premier démarrage. |
| `enable_gcs_storage_volume` | `true` | **Non** | Injecte le bucket GCS de stockage de Passbolt en tant que volume GCS FUSE sur /etc/passbolt/gpg. À définir sur false lorsqu'un PVC StatefulSet est utilisé sur le même chemin. |

**Les propres paramètres du module dans ce groupe.**

- `admin_email`, `admin_first_name`, `admin_last_name` sont écrits dans la commande du job
  `admin-bootstrap`. La modification de l'un d'eux modifie la définition du job, de sorte que le **Update** suivant
  recrée et réexécute le job : il importe la clé de serveur existante (il n'en génère pas de nouvelle
  tant que les fichiers de clés existent), exécute l'étape d'installation du fournisseur et enregistre un utilisateur avec les nouvelles
  informations en tant qu'administrateur **supplémentaire**. Une adresse déjà enregistrée est considérée comme un succès.
  Les administrateurs existants ne sont jamais modifiés ni supprimés.
- `enable_gcs_storage_volume` (par défaut `true`) monte le bucket `gcs-<service>-storage` sur
  `/etc/passbolt/gpg` et `gcs-<service>-jwt` sur `/etc/passbolt/jwt`. **Il s'agit du seul stockage
  de la clé du serveur.** La désactiver sur un déploiement en cours laisse les fichiers de clés sur le
  disque propre du pod, et le démarrage du pod suivant n'en trouve aucun et génère une nouvelle paire de clés. Ne la définissez sur `false` que sur
  un nouveau déploiement qui place à la place un PVC StatefulSet sur `/etc/passbolt/gpg`.
- `application_version` est le tag `passbolt/passbolt` (`latest` signifie `5.19.0-1-ce`). Une modification met en miroir une
  nouvelle image, redémarre le pod et réexécute `admin-bootstrap` (son image est `passbolt/passbolt` avec le
  même tag).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Passbolt"                      # shows up in the dashboard title
application_description  = "Passbolt lab deployment"           # documentation only
admin_email              = "<a-second-admin-email>"            # registers an ADDITIONAL admin
admin_first_name         = "Second"
admin_last_name          = "Admin"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le tableau de bord est mis à jour sur place et le job `admin-bootstrap` est recréé et exécuté
une fois de plus. Le pod Passbolt lui-même n'est pas redémarré. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Passbolt"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl logs -n "$NS" job/"$SERVICE"-admin-bootstrap --all-containers | grep '/setup/'   # a link for the second admin
kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/bash www-data -c '/usr/share/php/passbolt/bin/cake passbolt users_index'
curl -s "$URL/auth/verify.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["body"]["fingerprint"])'   # still $FPR
```

La réexécution du job est un comportement déduit du code du module ; elle n'a pas été testée lors des essais. La
vérification de l'empreinte est celle qui compte : une réexécution de `admin-bootstrap` ne doit jamais la modifier.

#### Pour aller plus loin {#explore-further-1}

- Ouvrez le lien de configuration du deuxième administrateur dans un autre profil de navigateur doté de l'extension, puis supprimez cet utilisateur dans la page **Users** de Passbolt — le module ne supprime jamais les utilisateurs.
- **Épinglage de version (version pin) :** définissez `application_version` sur un tag publié spécifique au lieu de `latest`. L'image est mise en miroir dans Artifact Registry sous ce tag (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). Exportez d'abord la base de données (Lab 17) ; Passbolt met à jour son schéma vers l'avant et jamais vers l'arrière.

#### Points de vigilance {#watch-out-for-1}

- Il s'agit d'une image pré-construite : un changement de version met en miroir un tag différent ; rien n'est compilé.
- Le socle utilise la stratégie **Recreate** (le NFS est monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données et de nouveaux buckets — **y compris des buckets de clés vides, ce qui entraîne une nouvelle clé de serveur** — et isole les anciens.
- Ne définissez pas `enable_gcs_storage_volume = false` sur un déploiement en cours (voir ci-dessus).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Passbolt"
application_description  = "Passbolt team password manager on GKE"
application_version      = "latest"     # only if you changed it
admin_email              = "<your-admin-email>"   # setting it back re-runs admin-bootstrap once more (harmless)
admin_first_name         = "<your-first-name>"
admin_last_name          = "<your-last-name>"
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objective :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres d'exécution ne sont appliqués qu'au moment de la création de la charge de travail.

**Vous allez :** augmenter les limites inférieure et supérieure du HPA et voir un second pod apparaître · allonger le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille du pod et observer son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | `false` provisionne l'infrastructure sous-jacente (base de données, stockage, espace de noms) sans la charge de travail. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical de pods (VPA), qui ajuste automatiquement les requêtes de CPU et de mémoire des pods en fonction de l'utilisation observée. Recommandé pour les clusters GKE Autopilot, qui facturent selon la consommation réelle des ressources ; des requêtes correctes réduisent les coûts. Laissez à false pour gérer manuellement les requêtes de ressources via container_resources. |
| `container_image_source` | `"prebuilt"` | **No** | Détermine l'origine de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement l'image officielle passbolt/passbolt, ou 'custom' pour compiler l'image à partir des sources à l'aide de Cloud Build. Valeur par défaut : 'prebuilt' — Passbolt ne prend en charge que l'image officielle. (par exemple, 'prebuilt' ou 'custom') |
| `min_instance_count` | `1` | Yes | HPA `minReplicas`. Le plancher du HPA n'est jamais inférieur à 1 — `0` est traité comme 1 sur GKE. |
| `max_instance_count` | `1` | Yes | HPA `maxReplicas` ; également le plafond de coût. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `container_image` | `""` | Yes | Remplacement de l'URI de l'image de conteneur. Laissez vide pour utiliser l'image officielle passbolt/passbolt avec le tag application_version. À remplacer uniquement si vous construisez votre propre image. (par exemple, 'passbolt/passbolt:latest') |
| `container_port` | `80` | Yes | Port sur lequel le conteneur écoute ; le Service le cible. Doit correspondre à l'application : le serveur nginx de l'image Passbolt écoute sur le port 80. |
| `container_resources` | `null` | Yes | Requêtes et limites de ressources (CPU, mémoire et stockage éphemère optionnel) pour le conteneur. Les limites plafonnent les ressources maximales qu'un conteneur peut consommer ; les requêtes informent la planification et la facturation GKE Autopilot. Remplace les valeurs par défaut de l'application. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi", cpu_request = "500m", mem_request = "1Gi" }. |
| `timeout_seconds` | `300` | Yes | Délai d'attente (timeout) du backend écrit dans la `GCPBackendPolicy` (`timeoutSec`) de la Gateway. Prend effet dès que la Gateway existe (labs 19 à 21). |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 standard (par défaut pour la plupart des applications), ou 'h2c' pour HTTP/2 en clair (requis pour les services gRPC). |
| `container_build_config` | voir `variables.tf` | Yes | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `true` | **No** | Copie une image externe dans Artifact Registry avant le déploiement (évite les limites de taux de Docker Hub). |
| `enable_cloudsql_volume` | `true` | Yes | Ajoute le sidecar Cloud SQL Auth Proxy ; l'application accède à la base de données sur `127.0.0.1`. Doit être `false` lorsque `database_type = "NONE"` (vérification au moment du plan). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Paramètre du chemin de socket. Sur GKE, le proxy écoute sur le protocole TCP de boucle locale (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou d'un équilibreur de charge non exposée en tant d'attribut Terraform direct. (par exemple, &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Labels personnalisés appliqués spécifiquement à la ressource Service Kubernetes. Ils s'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts au niveau du service ou le regroupement opérationnel. (par exemple, &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur Passbolt. Spécifiée en millicores (par exemple, '1000m' = 1 vCPU) ou en nombres entiers (par exemple, '2'). À augmenter pour les déploiements à fort trafic. (par exemple, '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur Passbolt. Spécifiée en Mi ou Gi (par exemple, '512Mi', '2Gi'). Passbolt nécessite généralement au moins 512Mi ; à augmenter pour les déploiements à haute concurrence. (par exemple, '2Gi', '4Gi') |

**Comment Passbolt est dimensionné.** `container_resources` prend par défaut la valeur `null` ici ; la taille du pod provient des propres paramètres `cpu_limit` (1000m) et `memory_limit` (2Gi) du module. Définir `container_resources` remplace les deux. Quoi qu'il en soit, une modification de la taille entraîne le remplacement du pod.

**Pourquoi un seul pod.** `min_instance_count` et `max_instance_count` ont tous deux 1 pour valeur par défaut. Chaque pod Passbolt exécute son propre cron (qui envoie les e-mails en file d'attente), et l'exécution de plusieurs pods Passbolt avec un même trousseau de clés (keyring) et une même base de données n'a pas été testée sur ce module. Ce lab augmente donc uniquement le plafond, afin que le HPA *puisse* ajouter un pod en cas de charge, et laisse le plancher à 1.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
max_instance_count = 2          # HPA ceiling / cost cap; the floor stays 1
timeout_seconds    = 600        # LB backend timeout on the Gateway
cpu_limit          = "2000m"    # the pod is replaced with this size (see Verify)
memory_limit       = "3Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA et la politique de backend de la Gateway sont mis à jour sur place. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 2  REPLICAS 1
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : le HPA affiche `1/2` et un seul pod s'exécute. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** configurez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found**.
- **Image préconstruite :** Passbolt est déjà préconstruit. `container_image` est vide par défaut, ce qui signifie `passbolt/passbolt` sur `application_version` ; un remplacement doit être une image Passbolt qui écoute sur le port 80 et répond à `/healthcheck/status.json`.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent qu'au **moment de la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, pas de modification.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas les requêtes, elles deviennent égales aux limites.
- `max_instance_count` multiplié par le nombre de connexions à la base de données par pod doit rester inférieur à la limite Cloud SQL `max_connections`.
- Avec `max_instance_count = 1` (la valeur par défaut), aucun PodDisruptionBudget n'est créé, de sorte qu'une mise à niveau de nœud redémarre Passbolt avec une brève interruption.

#### Rétablir {#revert-2}

```hcl
max_instance_count = 1
timeout_seconds    = 300
cpu_limit          = "1000m"
memory_limit       = "2Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objective :** Transmettre des configurations et des secrets au pod en toute sécurité — les valeurs en clair sous forme de variables d'environnement, les secrets Secret Manager via la synchronisation GKE Secret Manager, et les valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en clair sur le conteneur de l'application. `$(GKE_SERVICE_URL)` à l'intérieur d'une valeur est remplacé par l'URL du service. |
| `secret_environment_variables` | `{}` | Yes | Nom de variable d'environnement → **nom de secret** Secret Manager. La valeur est synchronisée dans le Secret `<PREFIX>-secrets` de l'espace de noms et injectée avec `secretKeyRef` ; le compte de service de la charge de travail se voit accorder l'accès à chaque secret nommé. |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de notification de rotation sur les secrets gérés par le module (le suffixe `s` est requis). Publie une notification ; ne fait pivoter aucun élément par lui-même — consultez le lab 16 pour la rotation réelle des mots de passe de base de données. |
| `secret_propagation_delay` | `30` | Yes | Nombre de secondes à attendre après la création ou la mise à jour d'un secret avant que les étapes dépendantes ne s'exécutent. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Fixez la réplique à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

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

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). Environ 5 minutes.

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

Un pod qui est `2/2 Running` constitue ici une preuve en soi : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes prend environ **120 s**, donc en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en cours d'**exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait pivoter aucun élément — il programme uniquement des notifications.
- Passbolt est configuré presque entièrement par l'intermédiaire des variables d'environnement `PASSBOLT_*` (par exemple, les paramètres `EMAIL_TRANSPORT_DEFAULT_*` pour les e-mails sortants). Placez les valeurs en clair dans `environment_variables` et le mot de passe SMTP dans `secret_environment_variables` ; une valeur dont le nom évoque un identifiant dans `environment_variables` est de toute façon déplacée dans le Secret Kubernetes (étape de vérification de ce lab).
- Ne définissez pas `APP_FULL_BASE_URL` ici : la commande de conteneur du module la définit à partir de l'URL du service à chaque démarrage et écraserait la vôtre.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms Passbolt avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de l'équilibreur de charge.

**Vous allez :** activer la segmentation réseau ; prouver que Passbolt accède toujours à Cloud SQL et que le chemin de la Gateway fonctionne toujours ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active les Multi-Cluster Services (MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé depuis d'autres clusters GKE du même fleet. Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'un service mesh Istio pour l'espace de noms de l'application. Lorsque défini sur true, le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | `LoadBalancer` (IP L4 externe), `ClusterIP` (interne), `NodePort`. Lorsqu'une Gateway est utilisée (Lab 19, CDN ou Cloud Armor), `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que la Gateway soit le seul point d'entrée public. |
| `workload_type` | `null` | **Non** | `Deployment` ou `StatefulSet`. Voir le Lab 7. |
| `termination_grace_period_seconds` | `30` | Oui | Période de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Crée la NetworkPolicy `<PREFIX>-namespace-isolation` restreignant l'ingress et l'egress. |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (sticky par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : `RollingUpdate` ou `Recreate`. Null déduit `Recreate` lorsque NFS est monté, `RollingUpdate` sinon. **Ce module transmet bien cette valeur** au socle, bien que la description de son formulaire indique toujours "Non référencé". |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"   # created as ClusterIP while the Gateway is on
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), ce qui entraîne le redémarrage de Passbolt (Recreate : un court intervalle, et le délai de 300 secondes de la sonde de disponibilité (readiness)). 10–15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Passbolt can still reach MySQL through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck/status.json"          # 200
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- bash -c \
  'echo > /dev/tcp/127.0.0.1/3306 && echo "proxy port open"'
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- su -s /bin/bash www-data -c \
  '/usr/share/php/passbolt/bin/cake passbolt users_index' | head -5       # reads the database
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Passbolt directement — la requête doit expirer :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/healthcheck/status.json`.
- Lisez les règles d'egress et notez que la règle Cloud SQL cible la vraie IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas update-safe : les modifier déplace l'application (et recrée la Gateway ainsi que son IP réservée). Si vous devez les fixer, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` exécute brièvement deux pods Passbolt sur le même partage de trousseau de clés, les mêmes volumes de clés et la même base de données lors d'une mise à jour. L'option `Recreate` déduite évite précisément cela ; ne la surchargez que si vous acceptez le chevauchement. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente entraîne l'échec de l'apply ou n'a aucun effet utile.
- Avec la segmentation activée, les e-mails sortants de Passbolt ne vont que là où la règle l'autorise (HTTPS vers les API Google, DNS, la base de données, NFS). Un serveur SMTP sur les ports 25, 465 ou 587 en dehors de l'espace de noms est bloqué ; vérifiez la distribution des e-mails après l'avoir activée.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Donner à chaque réplica son propre disque de blocs persistant en faisant basculer la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service headless · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | `true` ajoute un modèle de PVC par pod et sélectionne automatiquement `StatefulSet` (le plan échoue si `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement de montage du PVC — requis lorsqu'il est activé ; doit être différent de `nfs_mount_path` et de tout montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez à null pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée `<SERVICE>-headless` (`clusterIP: None`) pour un DNS stable par pod. |
| `stateful_pod_management_policy` | `null` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` | Oui | `RollingUpdate` ou `OnDelete`. |
| `stateful_fs_group` | `0` | Oui | Pod `fsGroup` : Kubernetes rend le volume accessible en écriture pour ce GID et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application non-root d'écrire. |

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
stateful_fs_group              = 33              # www-data, the user PHP runs as
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /var/lib/passbolt /etc/passbolt/gpg   # block device, NFS, GCS Fuse

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s "$URL/auth/verify.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["body"]["fingerprint"])'   # still $FPR
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/var/lib/passbolt"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les éléments compagnons de taille/chemin s'ils sont manquants.
- Le stockage par pod n'est pas du stockage partagé : un second réplica obtiendrait **son propre** PVC. C'est l'une des raisons pour lesquelles les clés de Passbolt restent sur les volumes partagés GCS et NFS, que cette conversion laisse en place — la vérification de l'empreinte ci-dessus prouve que la clé du serveur n'a pas changé.
- `/srv/appdata` ne contient que votre fichier marqueur ; Passbolt n'y écrit pas. Déplacer la clé du serveur sur un PVC (`stateful_pvc_mount_path = "/etc/passbolt/gpg"` avec `enable_gcs_storage_volume = false`) est réservé à un **nouveau** déploiement : sur celui-ci, le PVC démarrerait vide et Passbolt générerait une nouvelle clé.

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement à la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan mais ne change rien.
- Modifier `stateful_pvc_storage_class` par la suite n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut s'appuie sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue du provider). Le changement a généralement bien pris effet : exécutez **Update** à nouveau sans modifier les paramètres ; l'opération se termine.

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

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total des vCPU, de la mémoire et du nombre d'objets que l'espace de noms peut utiliser, avec un dimensionnement suffisant pour permettre les déploiements normaux (rollouts).

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à ce quota · constater que le plan rejette une valeur de mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée le ResourceQuota `app-quota` dans l'espace de noms. |
| `quota_cpu_requests` | `""` | Oui | Total des demandes de vCPU (requests) sur l'ensemble des pods (vide = pas de limite). |
| `quota_cpu_limits` | `""` | Oui | Total des limites de vCPU (limits) ; ≥ requests. |
| `quota_memory_requests` | `""` | Oui | Total des demandes de mémoire. **Suffixe binaire requis** — un entier brut représente des octets et est rejeté lors de la phase de plan. |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire ; ≥ requests. Suffis binaire requis. |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` affiche le ou les pods en cours d'exécution — l'application ainsi que le sidecar proxy — largement en dessous de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation de la variable avant que quoi que ce soit ne change.
- Réduire le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuer une augmentation de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension (surge pod) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble des pods en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application en service malgré les perturbations volontaires telles que les mises à niveau des nœuds Autopilot, et répartir les réplicas entre les domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur le spec du pod · apprendre quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Settings in এই group {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires telles que les mises à niveau de nœuds ou la maintenance du cluster. Empêche l'application de devenir totalement hors ligne lors d'opérations progressives. Désactivé par défaut car la valeur par défaut de max_instance_count est 1, et un PDB dont le paramètre min_available est égal au nombre de réplicas bloque définitivement les drainages de nœuds. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage de pods qui doivent rester actifs. Un nombre doit être strictement inférieur à `max_instance_count` (vérification lors du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute la zone et le nœud `topologySpreadConstraints` au spec du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester en attente/Pending) ; `false` = `ScheduleAnyway`. |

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

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un rollout) et le HPA passe l'échelle à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de voir l'erreur du fournisseur « Missing Resource Identity » — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définir `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définir `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplicas bloquerait définitivement les drainages de nœuds.
- `topology_spread_strict = true` avec deux réplicas parvient généralement à être planifié sur Autopilot ; si vous utilisez plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un seul réplica n'autorise aucune perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant (liveness) et prêt (readiness), et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les minutages des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) par rapport à l'hôte `nip.io` par défaut · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | **Non utilisé par ce module.** Les sondes de Passbolt proviennent de `liveness_probe` ci-dessous. |
| `startup_probe_config` | voir `variables.tf` | Oui | **Non utilisé par ce module.** La sonde de démarrage de Passbolt provient de `startup_probe` ci-dessous. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Test de disponibilité Cloud Monitoring : `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Créé uniquement lorsqu'il existe un hôte public stable (voir Watch out). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage (startup) : HTTP `/healthcheck/status.json`, délai initial 20 s, délai d'expiration (timeout) 10 s, toutes les 15 s, jusqu'à 20 échecs (environ 5 minutes). |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité (liveness) **et** sonde de disponibilité (readiness), ainsi que la vérification de santé (health check) de la Gateway : HTTP `/healthcheck/status.json`, délai initial **300 s**, délai d'expiration 60 s, toutes les 60 s, 3 échecs. (L'exemple du formulaire indique 60/10/30/3 ; la valeur par défaut est la plus lente.) |

**Quels paramètres de sonde sont pris en compte en direct.** `startup_probe` et `liveness_probe` atteignent le pod via la
configuration de Passbolt ; `startup_probe_config` et `health_check_config` non. `liveness_probe`
pilote les sondes de vivacité et de disponibilité du kubelet et, comme le socle la reflète dans la
propriété `HealthCheckPolicy` de la Gateway, elle pilote également le test de santé du répartiteur de charge (load balancer), qui exige un code HTTP 200 littéral.
Son délai initial de 300 secondes explique pourquoi un nouveau pod Passbolt n'est pas Ready — et ne reçoit aucun trafic — pendant
cinq minutes après son démarrage, même si la sonde de démarrage a réussi bien avant. Tous les champs des deux objets sont obligatoires.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthcheck/status.json"   # must return a literal 200
  initial_delay_seconds = 60       # was 300: the pod becomes Ready sooner
  timeout_seconds       = 10
  period_seconds        = 30
  failure_threshold     = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/healthcheck/status.json"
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

**Update**. Le modèle de pod est modifié (un rollout ; Recreate, entraînant une courte interruption), la ressource `HealthCheckPolicy` est mise à jour, et un test de disponibilité ainsi qu'une politique d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /healthcheck/status.json, initialDelaySeconds 60, timeoutSeconds 10, periodSeconds 30
# startup:            httpGet /healthcheck/status.json, initialDelaySeconds 20, periodSeconds 15, failureThreshold 20
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthcheck/status.json

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /healthcheck/status.json   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, le menu **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Chronométrer un redémarrage avant et après la modification : `kubectl rollout restart "$WL" -n "$NS"` et observer `kubectl get pods -n "$NS" -w` — avec le délai de 300 secondes, le nouveau pod reste `0/2` Ready pendant cinq minutes.
- Modifier `health_check_config` et appliquer : les sondes du pod et la ressource `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active en direct.
- Provoquer intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, `kubectl get pods` montre l'augmentation des redémarrages, et la Gateway commence à renvoyer des erreurs 503. Rétablissez la situation sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé, ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans générer d'erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie du 3xx ou du 204 maintient le kubelet satisfait mais fait échouer le test de santé de la Gateway, qui exige un code 200 littéral. Conservez `/healthcheck/status.json` ; le chemin `/` de Passbolt vous redirige vers sa page de connexion.
- Le conteneur de Passbolt est géré par supervisord, de sorte qu'un conteneur tué par une sonde peut donner l'apparence d'une sortie propre (clean exit) ; surveillez `restartCount`, et non le code de sortie.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck/status.json",
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Lire les propres jobs d'initialisation ordonnés de Passbolt et ajouter un CronJob planifié ainsi qu'un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** lire la chaîne `db-init` → `admin-bootstrap` exécutée par le module · ajouter un CronJob et l'exécuter à la demande · ajouter un compagnon `nginx` et l'appeler depuis l'intérieur du conteneur Passbolt · comprendre pourquoi ce lab ne remplace pas `initialization_jobs`.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes `<SERVICE>-<name>`. Champs : `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (par défaut true), `needs_secrets` (par défaut true). **Une liste que vous fournissez remplace la valeur par défaut.** |
| `cron_jobs` | `[]` | Oui | CronJobs `<SERVICE>-<name>` : `schedule` (UTC), `image`, `command`, `args`, ressources, `concurrency_policy` (`Forbid`), limites d'historique, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **Non** | Deployments + Services `<SERVICE>-<name>` supplémentaires dans l'espace de noms. L'application obtient `<NAME>_URL = http://<SERVICE>-<name>:<port>` (ou `output_env_var_name`). Les champs incluent `image`, `port`, `env_vars`, `secret_env_vars`, les ressources, la mise à l'échelle, `persistent_volume`, les sondes. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

**Propres jobs d'initialisation de Passbolt.** Le module en fournit deux : `db-init` (une image client MySQL ; crée la
base de données et l'utilisateur, et gère la connexion MySQL 8 via `caching_sha2_password` sur le bouclage du proxy)
et `admin-bootstrap` (l'image `passbolt/passbolt` ; monte les volumes GCS `storage` et `jwt`,
génère la clé du serveur uniquement si les fichiers de clés sont absents, installe le schéma et enregistre
l'administrateur), ce que `depends_on_jobs = ["db-init"]`. Tous deux ont `execute_on_apply = true`, de sorte que l'apply
attend chacun d'eux avant de continuer.

Vos propres `initialization_jobs` s'exécutent à côté d'eux. N'utilisez pas les noms `db-init` ou
`admin-bootstrap` pour l'un de vos jobs : cela remplacerait celui intégré, et un nouveau déploiement
se retrouverait alors sans schéma ou sans administrateur. Ce lab laisse `initialization_jobs` tranquille. Essayez la partie sur les jobs enchaînés du lab App_GKE sur un déploiement jetable.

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

**Mise à jour**. Un CronJob, un Deployment + Service pour `nginx` et un déploiement progressif (rollout) de Passbolt (il intègre `NGINX_URL` ; Recreate plus le délai de disponibilité de 300 secondes). Environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Passbolt's own chain: admin-bootstrap started after db-init completed
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r 'echo substr(file_get_contents(getenv("NGINX_URL")),0,60), PHP_EOL;'
# <!DOCTYPE html>...
```

#### Pour aller plus loin {#explore-further-9}

- Le travail planifié propre à Passbolt n'utilise pas de CronJob : l'image exécute `cron` à l'intérieur du conteneur Passbolt (aux côtés de nginx et php-fpm), ce qui envoie les e-mails en file d'attente chaque minute. `kubectl exec -n "$NS" "$WL" -c "$APP" -- ps aux | grep -E 'cron|php-fpm|nginx'` affiche les trois.
- Définissez `suspend = true` sur le CronJob du lab et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### À surveiller {#watch-out-for-9}

- **Ne définissez pas `initialization_jobs` sur ce module** (voir ci-dessus).
- Les pods compagnons comptent dans un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod. Passbolt lui-même n'utilise pas `NGINX_URL` ; il illustre uniquement le mécanisme.
- Les CronJobs obtiennent un sidecar proxy Cloud SQL chaque fois que le module en utilise un, même si le CronJob ne touche jamais à la base de données.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Revenir en arrière {#revert-9}

```hcl
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce qu'elle fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build et un déclencheur (trigger) qui compile et déploie lors d'un push. Nécessite `github_repository_url` (vérification au moment du plan). |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | PAT utilisé pour créer la connexion lors du premier apply ; stocké dans Secret Manager (`secret-<SERVICE>-github-token`) et réutilisé. |
| `github_app_installation_id` | `""` | Oui | Installation de l'application GitHub Cloud Build (recommandé pour les organisations). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Remplace les déploiements directs par un pipeline Cloud Deploy. Nécessite `enable_cicd_trigger` (vérification au moment du plan). |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Stages : `name`, `target_name`, `namespace` (par défaut `<SERVICE>-<stage>`), `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. La suppression d'un stage de la liste supprime la base de données et les buckets de ce stage. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images sont refusées uniquement lorsque le cluster les vérifie et que la politique du projet exige des attestation (attestations). Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non modifiable sans risque). Attendez-vous à ce que l'attestor, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Parcours CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par stage ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, configurée dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la politique, retours arrière compris. `Services_GCP` possède son propre attestor, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### À surveiller {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte chaque charge de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD (CI/CD trigger) est refusé au moment du plan — les livraisons (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque stage.

#### Revenir en arrière {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** voir ce que Passbolt conserve sur le partage NFS, prouver que cela survit au remplacement d'un pod et comprendre pourquoi ce point de montage doit rester là où il est.

**Vous allez :** lire le trousseau GnuPG sur le partage · renommer le volume Kubernetes (une modification sans risque) · écrire, redémarrer, lire · confirmer que l'empreinte du serveur reste inchangée.

**Ce qui se trouve sur le partage.** `/var/lib/passbolt` est le répertoire personnel de `www-data`, l'utilisateur sous lequel s'exécute PHP. Il contient le trousseau GnuPG actif (`.gnupg/`, où `gpg-agent` s'exécute) et le cache CakePHP. Les fichiers de clé de serveur blindée se trouvent séparément sur le volume GCS FUSE à `/etc/passbolt/gpg` (lab 14). Dans l'enregistrement du 2026-09-09, le trousseau a été trouvé ici et a survécu au remplacement d'un pod. **Ne déplacez pas `nfs_mount_path`** : le chemin est figé par l'image (c'est le dossier personnel de `www-data`), de sorte qu'un chemin de montage différent laisserait le trousseau sur le propre disque du pod.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre lié à l'application `/share/<SERVICE>`) dans le pod et les jobs qui le demandent. Rend également disponible l'hôte Redis par défaut. |
| `nfs_mount_path` | `"/var/lib/passbolt"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Dossier personnel www-data de Passbolt : le trousseau GnuPG KEYRING réside dans /var/lib/passbolt/.gnupg (private-keys-v1.d, pubring.kbx, trustdb.gpg) aux côtés du cache CakePHP dans tmp/. Il ne s'agit pas des fichiers d'envoi — les avatars sont stockés dans la base de données et la copie webroot est un cache régénérable. Distinct de armored serverkey&#123;,_private}.asc, qui persistent séparément sur le volume GCS FUSE à /etc/passbolt/gpg. Utilisé uniquement lorsque enable_nfs est à true. (par ex., '/var/lib/passbolt') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Utiliser une machine virtuelle NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une machine virtuelle NFS intégrée (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/var/lib/passbolt"    # unchanged — see above
nfs_volume_name = "lab-nfs-vol"          # only the Kubernetes volume name changes
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /var/lib/passbolt   lab-nfs-vol   (plus /etc/passbolt/gpg and /etc/passbolt/jwt)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /var/lib/passbolt; ls -la /var/lib/passbolt/.gnupg'
# an NFS filesystem; private-keys-v1.d, pubring.kbx, trustdb.gpg

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /var/lib/passbolt/lab13-marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /var/lib/passbolt/lab13-marker.txt   # lab13-marker
curl -s "$URL/auth/verify.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["body"]["fingerprint"])'   # still $FPR
```

#### Pour aller plus loin {#explore-further-11}

- Lire les horodatages : `kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -la --time-style=full-iso /var/lib/passbolt/.gnupg` affiche des fichiers plus anciens que le pod — ils proviennent du partage et non de ce démarrage.
- Redis est désactivé sur ce module, le partage ne transporte donc rien d'autre ; `REDIS_HOST` n'est pas défini.

#### Points de vigilance {#watch-out-for-11}

- Monter le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- **Ne définissez jamais `enable_nfs = false` sur un Passbolt en cours d'exécution.** Le trousseau se déplacerait sur le propre disque du pod et serait reconstruit à chaque démarrage ; l'empreinte du serveur est la vérification qui vous indique si quelque chose a changé.
- Supprimez votre fichier marqueur par la suite (`rm /var/lib/passbolt/lab13-marker.txt`) ; ne supprimez jamais rien d'autre sur ce partage.
- `job_active_deadline_seconds` (Annexe) n'est pas transmis par ce module.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage en bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets nommés `gcs-<SERVICE>-<name_suffix>` : `location`, `storage_class`, `force_destroy` (par défaut **true**), `versioning_enabled`, `lifecycle_rules`, `public_access_prevention`, `uniform_bucket_level_access`, `cors`. **La suppression d'une entrée détruit ce bucket et ses objets.** |
| `gcs_volumes` | `[]` | **Non** | Montages GCS Fuse : `name`, `bucket_name` (vide = l'entrée `storage_buckets` dont `name_suffix` est égal à `name`), `mount_path`, `readonly`, `mount_options` (par défaut `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle s'applique uniquement à un registre que ce module crée lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection de la rétention d'images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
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
  # mount_options REPLACES the defaults, so restate them; uid/gid 33 is www-data,
  # the user Passbolt's PHP runs as (the module's own key volumes use the same)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=33", "gid=33", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/sh www-data -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

**Volumes GCS propres à Passbolt.** Le module monte déjà deux buckets de la même manière, avec les mêmes options `uid=33,gid=33` : `gcs-<service>-storage` sur `/etc/passbolt/gpg` (la paire de clés de serveur blindée) et `gcs-<service>-jwt` sur `/etc/passbolt/jwt`. Lisez-les, mais n'y écrivez jamais et n'y supprimez rien :

```bash
gcloud storage ls "gs://gcs-$SERVICE-storage/" "gs://gcs-$SERVICE-jwt/"
# serverkey.asc  serverkey_private.asc  /  the JWT key files
```

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et réécrivez en tant qu'`www-data`. Sur un Deployment, le montage appartient alors à root et l'utilisateur non root obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

- Le bucket de clé de serveur est protégé uniquement par son contenu : **n'activez pas** de nettoyages de style `force_destroy` ou de règles de cycle de vie sur `gcs-<service>-storage` ou `gcs-<service>-jwt`. Un bucket de clé vide signifie une nouvelle clé de serveur au prochain démarrage.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** `enable_nfs = true` (par défaut) ou `redis_host`, car l'hôte Redis par défaut est le serveur NFS. Passbolt n'utilise pas Redis dans ce module, ce lab examine donc la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis. Passbolt ne dispose d'aucune intégration Redis native utilisée par ce module — cette valeur est fausse par défaut. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par l'application pour la mise en cache. Requis lorsque enable_redis est à true. Laissez vide pour utiliser la configuration Redis par défaut. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex., '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis. L'application l'utilise pour s'y connecter pour les opérations de cache (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification du serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform ; restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Le Secret des secrets explicites est mis à jour et le pod subit un redémarrage progressif (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la ligne de base, où Redis est désactivé et où aucune variable `REDIS_*` n'est présente. Sans `redis_auth`, la même commande affiche `REDIS_URL=redis://<nfs-ip>:6380` au lieu de `REDIS_AUTH`.
Passbolt n'en lit aucun.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et n'échoue qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise l'accès sortant vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** voir comment Passbolt reçoit ses paramètres MySQL, exposer le port sous un nom supplémentaire et faire pivoter le mot de passe de la base de données — avec le redémarrage dont Passbolt a besoin par la suite.

**Vous allez :** lire les variables `DATASOURCES_DEFAULT_*` · ajouter un alias de port · activer la rotation automatique, exécuter une rotation et redémarrer Passbolt.
**Temps :** 35 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Passbolt utilise MySQL. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements épinglés à une version, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `application_database_name` | `"passbolt"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans Passbolt en tant que variable d'environnement DB_DATABASE. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'passbolt', 'passbolt_production'). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données à partir du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores) ; la base de données porte donc toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"passbolt"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Passbolt. Injecté dans l'application en tant que variable d'environnement DB_USERNAME. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'passbolt', 'passbolt_svc'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel à partir du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores) ; l'utilisateur porte donc toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). **Le modifier sur un déploiement en cours d'exécution rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit réexécuté. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante PostgreSQL (par ex., 'POSTGRES', 'POSTGRES_15'). |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_postgres_extensions est à true et que database_type est une variante PostgreSQL (par ex., ['postgis', 'uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL listés dans mysql_plugins après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante MySQL (par ex., 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_mysql_plugins est à true et que database_type est une variante MySQL (par ex., ['audit_log', 'validate_password']). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job Cloud Run de rotation `<SERVICE>-pw-rotator`, un service de répartition (dispatcher) et un déclencheur Eventarc déclenché par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Oui | Temps d'attente en secondes après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE. Permet à la réplication globale de Secret Manager de se terminer afin que le nouveau mot de passe soit disponible pour tous les pods avant que l'ancien ne soit invalidé. Utilisé uniquement lorsque enable_auto_password_rotation est à true (par ex., 90). |

**Ce que Passbolt lit.** Passbolt (CakePHP) lit `DATASOURCES_DEFAULT_HOST`, `DATASOURCES_DEFAULT_USERNAME`, `DATASOURCES_DEFAULT_DATABASE` et `DATASOURCES_DEFAULT_PASSWORD`.
Le module corrige lui-même ces quatre noms d'alias, de sorte que le socle injecte chacun d'eux à côté de `DB_HOST`, `DB_USER`, `DB_NAME` et `DB_PASSWORD`. Les paramètres `db_host`, `db_user`, `db_name` et `db_password` de `_env_var_name` (Annexe) ne changent donc rien sur ce module ; seul `db_port_env_var_name` est transmis. `application_database_name` et `application_database_user` ne nomment rien non plus : la base de données et l'utilisateur tirent leur nom du service. `postgres_extensions` est réservé à PostgreSQL, et Passbolt n'a besoin d'aucun `mysql_plugins`.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
db_port_env_var_name           = "DATASOURCES_DEFAULT_PORT"   # the one alias this module forwards
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Ajoute l'alias de port (un déploiement progressif, avec le délai de disponibilité de 300 secondes) et crée le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service dédié au rotateur. Environ 10 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Wordpress_GKE`* ([lab de référence MySQL](Wordpress_GKE.md)), qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The aliases Passbolt reads equal the standard variables (the proxy sidecar on GKE)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$DATASOURCES_DEFAULT_HOST $DB_NAME=$DATASOURCES_DEFAULT_DATABASE $DB_USER=$DATASOURCES_DEFAULT_USERNAME $DB_PORT=$DATASOURCES_DEFAULT_PORT"'
# 127.0.0.1=127.0.0.1 <db>=<db> <user>=<user> 3306=3306
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED
```

**Le rotateur ne redémarre pas les charges de travail GKE.** Il modifie le mot de passe dans MySQL et Secret Manager ; le Secret Kubernetes suit en l'espace d'environ deux minutes, mais le conteneur Passbolt en cours d'exécution conserve le mot de passe qu'il a lu au moment de son démarrage. Sur `Wordpress_GKE`, le site a échoué jusqu'à ce que le conteneur soit redémarré. La question de savoir si le mécanisme `/healthcheck/status.json` de Passbolt détecte une perte de connexion à la base de données et redémarre ainsi le conteneur de lui-même n'a **pas** été mesurée — redémarrez-le donc vous-même :

```bash
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/bash www-data -c '/usr/share/php/passbolt/bin/cake passbolt users_index' | head -5
```

Une liste d'utilisateurs signifie que Passbolt s'est connecté avec le nouveau mot de passe.

#### Pour aller plus loin {#explore-further-14}

- Comparez les empreintes (fingerprints), et non les valeurs, pour voir le Secret Kubernetes suivre Secret Manager : `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum` par rapport à la clé de mot de passe du Secret synchronisé (`kubectl get secret -n "$NS"`).
- La rotation s'exécute également selon le calendrier Eventarc, avec le même besoin de redémarrage.

#### Points de vigilance {#watch-out-for-14}

- **Une rotation perturbe Passbolt jusqu'au redémarrage du conteneur.** Prévoyez un redémarrage ou désactivez la rotation.
- Le formulaire décrit `rotation_propagation_delay_sec` comme une attente « avant de redémarrer les pods GKE » ; le rotateur ne redémarre rien sur GKE. Le délai correspond uniquement à la durée pendant laquelle l'ancien mot de passe reste actif.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que MySQL conserve l'ancien ; les connexions échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté (Tâche 3). La rotation est la méthode prise en charge pour modifier le mot de passe.
- **Ne modifiez pas `database_type`.** Passbolt s'exécute ici sur MySQL.
- La modification du mot de passe de la base de données ne touche pas à la clé GPG du serveur ; l'empreinte reste `$FPR`.

#### Rétablir {#revert-14}

```hcl
db_port_env_var_name          = ""
enable_auto_password_rotation = false
```

Le job de rotation, le répartiteur, le déclencheur et le compte de service du rotateur sont supprimés ; la base de données conserve le mot de passe actuel.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'export de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning et la rétention du CronJob de sauvegarde · lancer un export immédiat et récupérer le fichier dans le bucket de sauvegarde · copier la clé serveur que l'export ne contient pas.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare de sauvegarde d'exemple pour Passbolt.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Cron (UTC) du CronJob d'export `<SERVICE>-db-export`. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et ne garde que les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie de bucket. |
| `enable_backup_import` | `false` | **Non** | Lance le Job d'import `<SERVICE>-db-import` pour restaurer `backup_file` **par-dessus la base de données active**. Nécessite une base de données et un `backup_file` (vérifications lors de la phase de plan). |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors de la phase de plan. |
| `backup_file` | `"backup.sql"` | Oui | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `backup_format` | `"sql"` | Oui | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

L'import lit `backup_file`, un nom de fichier simple dans `gs://gcs-$SERVICE-backups/`. Rien n'y prépare
de fichier pour Passbolt ; voir la section *Explore further*.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Apply** (mise à jour). Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Wordpress_GKE`* ([lab de référence MySQL](Wordpress_GKE.md)), qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

**Une sauvegarde Passbolt comprend la base de données *et* la clé serveur.** L'export contient les utilisateurs, les groupes et les secrets chiffrés ; il ne contient pas la paire de clés du serveur. Copiez le bucket de clés en même temps :

```bash
mkdir -p passbolt-key-backup
gcloud storage cp "gs://gcs-$SERVICE-storage/*" passbolt-key-backup/
ls passbolt-key-backup        # serverkey.asc  serverkey_private.asc
```

Conservez cette copie avec autant de soin qu'un mot de passe : `serverkey_private.asc` est la clé privée du serveur.

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu — il s'agit du dump que vous restaureriez avec `backup_file = "<file>"`.
- **Restauration via le module (non exécutée sur ce module).** Téléversez un dump MySQL vers `gs://gcs-$SERVICE-backups/`, définissez `backup_file` avec son nom et `enable_backup_import = true`, puis lancez un apply ; remettez immédiatement le paramètre à `false`. Cela effectue une restauration par-dessus la base de données active. Les clients ne feront confiance au déploiement restauré que s'il possède également la clé serveur avec laquelle le dump a été réalisé.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais de lui-même les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"*, et la mise à jour échoue. Restaurez les données dans un nouveau site. Pour remplacer intentionnellement les données, activez l'autorisation unique mentionnée par l'erreur ; tout ce qui a été enregistré depuis la sauvegarde sera alors perdu. Un même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegardes l'interdit. Définissez `enable_backup_import = false` une fois la restauration effectuée.
- Un import **restaura par-dessus la base de données active**. Effectuez d'abord un export.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

Supprimez votre dossier local `passbolt-key-backup` si vous n'avez pas l'intention de le conserver dans un endroit sûr.

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job pour prouver le respect de l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Lance le Job `<SERVICE>-custom-sql-scripts`, exécutant chaque fichier `.sql` situé sous le préfixe dans l'ordre lexicographique. Nécessite une base de données, un bucket et un chemin (vérifications lors de la phase de plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket contenant les scripts ; le module accorde `roles/storage.objectViewer` sur celui-ci au compte de service de la charge de travail. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe à l'intérieur du bucket ; une valeur vide est refusée car elle n'exécuterait silencieusement aucun script. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter en tant qu'utilisateur de base de données root (pour `CREATE EXTENSION`, les rôles, etc.) au lieu de l'utilisateur de l'application. |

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

**Apply** (avec un avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur un bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `Wordpress_GKE`* ([lab de référence MySQL](Wordpress_GKE.md)), qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql then 02-insert.sql, each ✓ executed successfully
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être exécutés plusieurs fois sans risque.
- Ajoutez `03-user.sql` avec `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` et exécutez-le avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Les tables du lab résident dans la propre base de données de Passbolt. Supprimez `lab_order_check` lorsque vous avez terminé, et ne modifiez jamais les tables de Passbolt avec du SQL — les secrets sont chiffrés par utilisateur et seuls les clients peuvent les rechiffrer.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`, etc.
- Si le job attend la base de données puis échoue avec `ERROR 2061 … Authentication requires secure connection`, il s'agit de la limitation `caching_sha2_password` de MySQL 8 sur la boucle de bouclage (proxy loopback) (voir le lab WordPress).
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant amènera le Job à ne rien trouver.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API (avec un certificat `nip.io` sans configuration ou votre propre domaine) et contrôler son IP statique.

**Vous allez :** inspecter la Gateway déjà créée par le socle (`enable_custom_domain = true`, sans domaine) · lire le certificat géré et la sonde de santé qui reflète `liveness_probe` · comprendre l'impact d'un domaine personnalisé sur l'URL de base de Passbolt et l'extension de navigateur.
**Durée :** 30 min · **Coût :** un équilibreur de charge applicatif externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. Utilisées pour cibler les règles de pare-feu VPC. La balise par défaut « nfsserver » est requise pour la connectivité NFS lorsque enable_nfs est défini sur true. Ajoutez des balises supplémentaires selon vos besoins pour des règles de pare-feu personnalisées. (par exemple, ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Active la Gateway (`gke-l7-global-external-managed`) avec des écouteurs HTTP et HTTPS ainsi qu'un certificat Certificate Manager. En l'absence de `application_domains`, l'hôte correspond au format tirets `<a-b-c-d>.nip.io` de l'IP de la Gateway. |
| `application_domains` | `[]` | **Non** | Vos noms d'hôte ; chacun nécessite un enregistrement DNS `A` pointant vers l'IP de la Gateway avant que le certificat ne puisse être émis. |
| `reserve_static_ip` | `true` | Oui | Réserve une IP statique : `<SERVICE>-lb-ip` (régionale) pour un LoadBalancer standard, `<SERVICE>-gateway-ip` (globale) pour la Gateway. |
| `static_ip_name` | `""` | **Non** | Remplace le nom de la ressource IP. Le renommer libère l'ancienne adresse et en réserve une **nouvelle** — l'IP et l'hôte `nip.io` changent. |

**Sur ce module, le socle intègre déjà la Gateway.** `enable_custom_domain` a pour valeur par défaut
`true`, si bien que la tâche 1 a créé l'IP globale, la Gateway, le certificat et
l'hôte `<a-b-c-d>.nip.io`. Ce même paramètre définit `HTTPS=on` dans le conteneur, et la commande
du conteneur configure `APP_FULL_BASE_URL` à partir de `GKE_SERVICE_URL` à chaque démarrage, de sorte que l'URL
de base de Passbolt soit l'adresse HTTPS de la Gateway.

#### Étape 1 — Configurer {#step-1--configure-17}

Rien à modifier pour le chemin `nip.io` ; relisez-le à l'étape 3. Pour utiliser votre propre domaine à la place :

```hcl
enable_custom_domain = true
application_domains  = ["vault.<your-domain>"]
reserve_static_ip    = true
```

Après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway. **Choisissez l'adresse
définitive avant que les utilisateurs ne configurent leurs extensions :** chaque extension de navigateur est liée à l'URL
pour laquelle elle a été initialisée, de sorte que déplacer Passbolt vers une nouvelle adresse oblige chaque utilisateur à récupérer
son compte sur la nouvelle.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous avez défini un domaine : **Update** (attention : `application_domains` n'est pas update-safe). Attendez-vous à voir apparaître un nouveau certificat géré par Google pour votre domaine aux côtés de l'IP globale existante `$SERVICE-gateway-ip`, de la Gateway `$PREFIX-gateway`, de l'objet HTTPRoute `$PREFIX-route`, de `HealthCheckPolicy` et de `GCPBackendPolicy`. Comptez environ 10 minutes, puis jusqu'une heure pour le certificat une fois que le DNS pointe vers l'IP.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (not health_check_config)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthcheck/status.json

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthcheck/status.json"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN $HTTPS'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io on
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le trafic TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période.

#### Pour aller plus loin {#explore-further-17}

- **Confirmez l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : lorsque la Gateway est active, un paramètre `LoadBalancer` est créé en tant que `ClusterIP`, empêchant tout accès direct aux pods en contournant IAP ou Cloud Armor. L'ancienne IP de niveau 4 est libérée lors de l'activation de la Gateway, et une nouvelle lui est attribuée en cas de désactivation. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Une fois la Gateway active, un test de disponibilité (Lab 10) sonde `https://<a-b-c-d>.nip.io` ; accordez-lui `path = "/healthcheck/status.json"`.
- **Gateway désactivée (`enable_custom_domain = false`) :** le module définit `HTTPS=off` et Passbolt est servi en HTTP standard sur une IP de LoadBalancer régional. L'extension de navigateur s'attend à du HTTPS en dehors des tests locaux, considérez donc cette configuration comme non prise en charge pour un usage réel.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réattribue la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` n'affiche aucune nouvelle balise, le NFS reste monté).

#### Points de vigilance {#watch-out-for-17}

- Activer ou désactiver la Gateway, ou modifier le domaine, change l'adresse publique et l'URL de base de Passbolt. Les configurations d'extension existantes sont liées à l'ancienne adresse ; les e-mails de configuration et de récupération envoyés avant la modification y font également référence.
- Utilisez la forme avec **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également l'adresse mais ne dispose pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Il s'agit des valeurs par défaut, de sorte que si vous avez uniquement inspecté le chemin `nip.io`, aucune modification n'est appliquée. Si vous avez défini
un domaine, la suppression de celui-ci retire son certificat et Passbolt revient à l'adresse `nip.io` après le
déploiement. Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, restreinte à des utilisateurs ou groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · observer une requête anonyme redirigée vers la connexion Google et la réussite d'une session de navigateur autorisée.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (uniquement via la console — la création programmatique est dépréciée) ; la Gateway active (`enable_custom_domain = true` du Lab 19 ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 s'exécutent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Ajoute `iap` à `GCPBackendPolicy` et accorde `roles/iap.httpsResourceAccessor` au niveau du **projet** aux identités listées (ainsi qu'à l'identité qui procède au déploiement). |
| `iap_authorized_users` | `[]` | Oui | `user:…` ou `serviceAccount:…` (une adresse e-mail simple se voit adjoindre `user:`). |
| `iap_authorized_groups` | `[]` | Oui | `group:…`. Au moins un utilisateur ou groupe est requis (vérification au moment du plan). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth. Requis (vérification au moment du plan). |
| `iap_oauth_client_secret` | `""` | Oui | Stocké en tant que secret Kubernetes `<SERVICE>-iap-oauth`. Requis (vérification au moment du plan). |
| `iap_support_email` | `""` | Oui | Adresse e-mail de support affichée sur l'écran de consentement OAuth lorsque les utilisateurs sont redirigés pour s'authentifier via IAP. Requise lorsque enable_iap est défini sur true. Doit être une adresse e-mail valide ou un groupe Google. (par exemple, 'help@example.com') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (API et services > Écran de consentement OAuth) : configurez-le (sélectionnez *Internal* [Interne] si votre projet se trouve dans une organisation, sinon *External* [Externe]), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (API et services > Identifiants > Créer des identifiants > ID client OAuth), sélectionnez le type **Web application** (Application Web). Créez-le, puis modifiez-le pour y ajouter l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec l'erreur *« When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication. »* (Lorsque enable_iap est défini sur true, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, IAP est désactivé silencieusement et l'application est exposée sans authentification), accompagnée de la vérification de la présence d'une identité autorisée. Renseignez-les ensuite et lancez **Update**. Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google via IAP, vous arrivez sur la page de connexion propre à Passbolt, qui requiert toujours l'extension de navigateur et votre phrase secrète — IAP ajoute une barrière en amont, il ne remplace pas l'authentification de Passbolt. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-18}

- Vérifiez que l'extension fonctionne toujours derrière IAP : elle appelle le même hôte HTTPS depuis le navigateur, lequel transporte le cookie de session IAP. Cette combinaison n'a pas été testée ; si l'extension signale une erreur de connexion alors que la page Web se charge, effectuez un test avec IAP désactivé avant de incriminer Passbolt.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *« Cloud CDN and IAP cannot be enabled together. »* (Cloud CDN et IAP ne peuvent pas être activés en même temps).

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé sous le nom `ClusterIP`, de sorte qu'il n'y a pas de seconde adresse (voir la section *Explore further* du Lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui ouvre également aux mêmes personnes les autres applications protégées par IAP au sein du même projet.
- Une liste d'autorisations vide est rejetée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthcheck/status.json"` renvoie à nouveau le code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus l'utilité.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway exécutée par la baseline · trouver la politique rattachée au service de backend de la Gateway · voir les sondes d'attaques SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (mensuel + frais par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la politique `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; interdiction basée sur le débit de 500 req/min par IP à 2000 ; autorisation par défaut) et la rattache via le `GCPBackendPolicy`. Active la Gateway. Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | CIDR autorisés à la priorité 100, avant les règles du WAF. Également utilisés comme niveau d'accès administrateur VPC-SC (Lab 22). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et rattache toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est rattachée. |
| `enable_cdn` | `false` | Oui | Active uniquement le chemin de la Gateway. Le `GCPBackendPolicy` ne possède pas de champ CDN, le service de backend conserve donc `enableCDN: false` tant que vous n'activez pas le CDN vous-même. Exclusif avec IAP. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas modifiable en toute sécurité). La Gateway existe déjà dans la baseline, seule la politique est donc créée et rattachée. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/healthcheck/status.json"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/healthcheck/status.json?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/healthcheck/status.json?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthcheck/status.json"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- Le WAF inspecte également les appels API de l'extension de navigateur. Leurs corps sont principalement du texte chiffré PGP, que les règles préconfigurées peuvent confondre avec une attaque ; si les utilisateurs rencontrent des erreurs lors de l'enregistrement de secrets, vérifiez les logs de l'équilibreur de charge (`jsonPayload.enforcedSecurityPolicy`) pour y trouver des erreurs 403 avant de rejeter la faute sur Passbolt.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre au module est rattachée.
- Armor protège uniquement la Gateway. Une IP externe L4 restante sur le service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée. La Gateway reste en place, car `enable_custom_domain = true` (la baseline) la conserve.

---

### Lab 22 — VPC Service Controls & Journaux d'audit (Group 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Crée un périmètre standard avec des niveaux d'accès pour le VPC, les IP d'administration, IAP et CI/CD. Ignore l'action avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que l'opérateur manque de permissions. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` jusqu'à ce que les logs soient propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans des dossiers ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements soumis à des exigences de conformité. Augmente le volume de logs et les coûts de stockage Cloud Logging associés. |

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

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"    # a pod start reads its secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le log d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM & Admin → Journaux d'audit** (Audit Logs), consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de logs de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les logs en mode simulation (dry-run) peut perturber immédiatement les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload** — contrôleur, pods, autoscaler, disruption budget et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** (mettre à l'échelle) en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification de la charge de travail et le HPA, de sorte que le scaling est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne descend jamais en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veilleuse. Pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; le nouveau tag `passbolt/passbolt` est mis en miroir, `admin-bootstrap` s'exécute à nouveau avec celui-ci, et le pod est remplacé (Recreate, puis le délai de disponibilité de 300 secondes). Exportez d'abord (Lab 17) et comparez l'empreinte avec `$FPR` ensuite.

4. **Redémarrer les pods** pour appliquer les secrets pivotés ou une image repoussée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc depuis la propre vue de l'application plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/bash www-data -c '/usr/share/php/passbolt/bin/cake passbolt users_index' | head -5
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de logs (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # supervisord, nginx, php-fpm and cron output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de logs (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="passbolt"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du CPU et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'état de santé du backend. Les décisions de Cloud Armor apparaissent dans les logs de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (aucun espace de noms, aucun pod).** Le module découvre le cluster et lit son statut en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt est refusé, la lecture du statut échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient chaque ressource Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les logs :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est une **interruption par sonde (probe kill)**, et non un dépassement de mémoire (qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du pod (Tâche 2, étape 3).
- **`/healthcheck/status.json` ne renvoie pas 200, ou `users_index` échoue :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les Jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un Job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota CPU du projet — réduisez la taille d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP traversant l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Attention à (Watch out for)* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **Le build ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute sous le compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Pièges de configuration (Configuration Pitfalls)* du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Troupeau de clés (keyring) KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lorsque la passerelle est supprimée |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore en cours d'utilisation, patientez et réessayez.

### Notes propres à Passbolt pour les tâches 3 à 6 {#passbolt-specific-notes-for-tasks-36}

- **Vérifiez l'empreinte du serveur après chaque modification.** `curl -s "$URL/auth/verify.json"` doit
  continuer d'afficher `$FPR`. Une nouvelle empreinte avec un pod sain signifie que les fichiers de clés n'ont pas été trouvés et
  que Passbolt en a généré de nouveaux : les extensions de navigateur refusent alors le serveur. Vérifiez d'abord le
  bucket `gcs-<service>-storage` et le point de montage GCS Fuse à `/etc/passbolt/gpg`.
- **Le lien de configuration administrateur a disparu.** Le log du pod `admin-bootstrap` est le seul endroit où il est affiché.
  Pour en obtenir un nouveau, recréez le job à partir de sa propre définition :

  ```bash
  kubectl get job "$SERVICE-admin-bootstrap" -n "$NS" -o json \
    | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); [s['template']['metadata'].get('labels',{}).pop(k,None) for k in ('controller-uid','batch.kubernetes.io/controller-uid')]; j.pop('status',None); print(json.dumps(j))" \
    | kubectl apply -n "$NS" -f -
  kubectl logs -n "$NS" job/"$SERVICE"-admin-bootstrap-rerun --all-containers -f | grep '/setup/'
  kubectl delete job "$SERVICE-admin-bootstrap-rerun" -n "$NS"
  ```

  Un administrateur existant est traité comme un succès ; le fait que le job affiche ou non un nouveau lien pour un
  utilisateur existant mais pas encore actif n'a pas été testé. La fonction **Resend invitation** (Renvoyer l'invitation) propre à Passbolt dans la page Users (Utilisateurs) constitue l'alternative une fois qu'un administrateur est actif.
- **Le pod est Running mais pas Ready pendant cinq minutes après chaque démarrage.** C'est le comportement attendu avec le
  délai initial par défaut `liveness_probe` de 300 secondes (Lab 10).
- **Les e-mails ne sont pas envoyés.** Aucun serveur SMTP n'est configuré par le module ; définissez les variables
  `EMAIL_TRANSPORT_DEFAULT_*` et `EMAIL_DEFAULT_FROM` de Passbolt (Lab 5). Le cron intégré au conteneur
  envoie la file d'attente chaque minute.
- **`ERROR 2061 … Authentication requires secure connection`** dans `db-init` ou un job SQL : `caching_sha2_password` de MySQL 8
  via la boucle de retour (loopback) du proxy (Lab 18).
- **Le démontage (teardown) supprime la clé du serveur.** Les buckets de clés sont créés avec `force_destroy`, donc
  la suppression du déploiement supprime `serverkey_private.asc` avec eux. Copiez-la au préalable (Lab 17) si
  les données risquent de devoir être lues à nouveau un jour.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'UI. À modifier uniquement lors de la personnalisation du module pour votre organisation. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Cartographie explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables propres à Services_GCP. La plateforme lit cette cartographie (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'auto-approvisionnement ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester à false pour le parcours de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; passer à Cloud Memorystore / Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si défini sur true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le réserve aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Exige que le module Services_GCP soit déployé avant ce module. Lorsque défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour permettre un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs pouvant afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. Doit disposer des autorisations IAM nécessaires dans le projet cible. Remplacez-le par un compte de service spécifique au projet pour les déploiements de production. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel aux API GCP depuis des scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas d'autorisations directes sur le projet. Laissez vide pour utiliser les identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secret Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Pointe par défaut vers le répertoire de scripts intégré au module si laissé vide. À remplacer lors de la fourniture de scripts personnalisés à partir d'un module wrapper. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection de cluster. Stratégie de choix du cluster cible. (par ex., 'explicit', 'round-robin' ou 'primary') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de pods. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (par ex., '20') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Service Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de services. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (par ex., '10') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est défini sur true et que workload_type vaut 'StatefulSet'. (par ex., '5') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou utiliser l'instance intégrée (inline) créée par ce déploiement. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base de l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité entre les déploiements. (par ex., 'app-sql') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline) créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par ex., '10.201.0.0/24') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour le verrouillage. Utilisé uniquement lorsque enable_binary_authorization est défini sur true et que Services_GCP n'a pas préconfiguré la politique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la BD (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la BD. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la BD. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la BD. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la BD. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai externe du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget temporel pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non du démarrage du pod. Sur Autopilot, cette distinction importe : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit approvisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, c'est donc la valeur par défaut propre à App_GKE qui s'applique — le même schéma inerte que job_execution_wait_timeout. |

**Non utilisés par ce module, quelles que soient leurs descriptions :** `health_check_config` et
`startup_probe_config` (Lab 10), les paramètres `db_host`, `db_user`, `db_name` et `db_password`
`_env_var_name` (le module les fixe aux noms `DATASOURCES_DEFAULT_*` — Lab 16),
`extra_service_ports` et `job_active_deadline_seconds`.

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminer les alertes de surveillance vers les destinataires et attribuer des labels de répartition des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs, enregistrer un second administrateur via les paramètres de bootstrap, et identifier les champs d'identité immuables |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner Passbolt avec `cpu_limit`/`memory_limit`, comprendre pourquoi il s'exécute sur un seul pod, et identifier les paramètres d'exécution qui ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injecter de la configuration en clair et des secrets de Secret Manager dans le pod, et observer la relocalisation automatique des valeurs apparentes de type identifiant dans un Secret Kubernetes |
| Lab 6 — Backend GKE et cluster | Isoler l'espace de noms de Passbolt à l'aide d'une NetworkPolicy et ajuster les délais d'arrêt et de déploiement sans l'isoler de MySQL |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet doté d'un disque persistant par pod, prouver la persistance via un test d'écriture, de redémarrage et de lecture, et conserver la clé de serveur en l'état |
| Lab 8 — Quota de ressources | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour permettre le bon déroulement des mises à jour progressives |
| Lab 9 — Fiabilité | Assurer la disponibilité de l'application pendant les mises à niveau des nœuds à l'aide d'un PodDisruptionBudget et répartir les réplicas sur plusieurs zones |
| Lab 10 — Observabilité | Ajuster les sondes de Passbolt sur `/healthcheck/status.json` (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Consulter la chaîne `db-init` → `admin-bootstrap` de Passbolt, ajouter un CronJob planifié ainsi qu'un service associé que le pod atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et consulter la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Observer ce que Passbolt stocke sur NFS (le trousseau de clés GnuPG), vérifier sa persistance après le remplacement d'un pod, et comprendre pourquoi le point de montage ne doit pas changer |
| Lab 14 — Cloud Storage | Consulter les deux volumes de clés GCS Fuse de Passbolt, ajouter votre propre montage de bucket accessible en écriture par `www-data`, et chiffrer les buckets avec CMEK |
| Lab 15 — Cache Redis | Activer Redis (que Passbolt n'utilise pas) et identifier précisément les variables transmises au pod, avec et sans mot de passe |
| Lab 16 — Backend de base de données | Voir comment Passbolt reçoit ses paramètres MySQL, ajouter un alias de port, et exécuter une rotation de mot de passe suivie du redémarrage requis par Passbolt |
| Lab 17 — Sauvegarde et maintenance | Planifier le CronJob d'export de la base de données, lancer une sauvegarde à la demande, et comprendre pourquoi une sauvegarde de Passbolt nécessite également la clé de serveur |
| Lab 18 — Scripts SQL personnalisés | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Accès et réseau | Inspecter l'équilibreur de charge Gateway API derrière lequel Passbolt s'exécute déjà, et le basculer sur votre propre domaine sans perturber l'extension de navigateur |
| Lab 20 — Identity-Aware Proxy | Imposer une authentification Google en amont de Passbolt avec IAP |
| Lab 21 — Cloud Armor & CDN | Associer un pare-appli web (WAF) Cloud Armor pour bloquer les injections SQL et les failles XSS et appliquer une limitation de débit (rate-limiting), et observer le rôle exact de `enable_cdn` |
| Lab 22 — VPC Service Controls & Journalisation des audits | Activer la journalisation des audits du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
