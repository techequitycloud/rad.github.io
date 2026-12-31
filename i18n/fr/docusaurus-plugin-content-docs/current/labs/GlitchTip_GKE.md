---
title: "GlitchTip sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez GlitchTip sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, exploitation, observabilité et suppression)."
---

<!-- translated-from: docs/labs/GlitchTip_GKE.md @ 3ab7d334 sha256:bfc2642a5a98 -->

# GlitchTip sur GKE Autopilot — Guide de lab {#glitchtip-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/GlitchTip_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 45 à 60 minutes, dont une grande partie d'attente pour le premier déploiement et le certificat `nip.io` ; chaque lab de fonctionnalité prend entre 15 et 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

GlitchTip est une plateforme de suivi des erreurs open source compatible avec Sentry : vos applications lui envoient des exceptions à l'aide d'un SDK Sentry ordinaire, et GlitchTip les regroupe, les stocke et émet des alertes. Il s'agit d'une application Django dont le pilote de base de données est `gt_rust`. Le module **GlitchTip on GKE Autopilot** l'exécute en tant que Deployment Kubernetes sur le cluster GKE Autopilot partagé, en écoute sur le port 8080, avec un sidecar Cloud SQL Auth Proxy relié à Cloud SQL pour PostgreSQL 15 et un équilibreur de charge Gateway API protégé par un certificat `nip.io` géré par Google. Les éléments spécifiques à GlitchTip proviennent de la configuration partagée de l'application GlitchTip : une fine image personnalisée construite à partir de `glitchtip/glitchtip` dont le point d'entrée assemble `DATABASE_URL` à partir des variables `DB_*` de la plateforme, désactive Valkey/Redis (`VALKEY_URL=""`, de sorte que la file d'attente de tâches et le cache résident dans PostgreSQL), définit `GLITCHTIP_DOMAIN` sur l'URL publique du déploiement et délègue l'exécution à l'instruction `./bin/start.sh` de l'image ; `SERVER_ROLE=all_in_one`, de sorte qu'un seul conteneur exécute le serveur web, le worker de tâches et le planificateur (scheduler) de tâches ; deux jobs, `db-init` (rôle et base de données) et `glitchtip-migrate` (migrations Django et premier superutilisateur) ; et deux secrets générés, la `SECRET_KEY` Django et le mot de passe du superutilisateur. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_GKE. GlitchTip conserve son état dans PostgreSQL.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de suivi des erreurs de GlitchTip. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploiter, observer, dépannner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajout de coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer GlitchTip avec les valeurs par défaut, y accéder via HTTPS, se connecter en tant que superutilisateur initialisé et retrouver chaque ressource créée | 45 à 60 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les équipes et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte / tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, épingler une autre `application_version` GlitchTip et observer la recompilation, et apprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Mettre à l'échelle GlitchTip avec le HPA (chaque pod exécute également un worker de tâches et un beat), choisir entre VPA et HPA, et observer le remplacement du pod suite à une modification du processeur ou de la mémoire | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer la conversion automatique des valeurs sensibles en Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms GlitchTip avec une NetworkPolicy, ajuster les délais d'arrêt et de déploiement, et maintenir le fonctionnement du chemin Gateway | 30 min | Non | Le maillage de services requiert ASM (indisponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod (exercice technique : GlitchTip conserve ses données dans PostgreSQL) et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un second pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Déplacer les sondes de GlitchTip de `/` vers `/_health/`, comprendre pourquoi le chemin de vivacité doit renvoyer un code 200 littéral pour la Gateway, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Enchaîner vos propres jobs après `db-init` et `glitchtip-migrate` de GlitchTip, ajouter un CronJob planifié et un service auxiliaire que le pod atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé (aucun élément du module ne pointe GlitchTip vers celui-ci) et prouver que les fichiers qu'il contient survivent à un redémarrage | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket (GlitchTip n'utilise aucun de ses buckets), le monter dans le pod avec GCS Fuse, y écrire des données et les chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis et observer quelles variables atteignent le pod de GlitchTip — et pourquoi GlitchTip continue de mettre en file d'attente dans PostgreSQL | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Découvrir quels paramètres de base de données nomment réellement la base de GlitchTip, pourquoi son DSN est construit au démarrage, et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Programmer le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande et identifier le fichier réellement lu par une restauration | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données GlitchTip | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel GlitchTip s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Oui (équilibreur de charge global + IP, déjà présent dans la base de référence) | Domaine personnel facultatif (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant GlitchTip avec IAP, et comprendre pourquoi cela bloque également l'ingestion d'événements par le SDK | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et XSS ainsi que le trafic abusif (rate-limiting), et observer ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (règle Cloud Armor, équilibreur de charge) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC requiert une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer GlitchTip depuis la plateforme RAD, y accéder en HTTPS, vous connecter en tant que superutilisateur initialisé, et identifier chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant l'objet Kubernetes déployé, le job, le bucket, le secret ou la règle correspondants.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, plus `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (**Kubernetes Engine Developer**).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir un code de vérification], d'exécuter les commandes indiquées en tant que Propriétaire du projet, puis de cliquer sur **Verify** [Vérifier]) et d'accorder le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Chaque autre paramètre — y compris l'ensemble des réglages des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="glitchtip"          # application_name (Group 3) — change if you chose another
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

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` restent vides jusqu'à la fin du premier déploiement ; réexécutez le bloc après la Tâche 1. La Tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la Tâche 1 définit également `LB_IP` avec cette valeur.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des propres métadonnées du module. Un champ marqué comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce drapeau affiche un avertissement avant sa modification, car le changement risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ce point est signalé dans la section *Watch out for* de chaque lab). Un apply réussi (vert) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez obligatoirement configurer ; il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod GlitchTip (2 vCPU / 4 GiB) et un HPA dont le minimum et le maximum sont tous deux fixés à 1 (chaque pod exécute le planificateur de tâches de GlitchTip, donc avec plus d'un pod, chaque tâche périodique s'exécuterait une fois par pod ; n'augmentez `max_instance_count` que si vous l'acceptez) ; un Deployment doté de la stratégie de mise à jour `Recreate` (car NFS est monté sur `/opt/glitchtip/storage`) ; un conteneur secondaire (sidecar) Cloud SQL Auth Proxy, permettant à l'application d'atteindre PostgreSQL sur `127.0.0.1` ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets `SECRET_KEY`, superuser-password et database-password dans Secret Manager ; deux buckets, `gcs-<service>-data` (issu de la valeur par défaut `storage_buckets` du module) et `gcs-<service>-storage` (issu de la configuration GlitchTip), ainsi que le `gcs-<service>-backups` du socle ; et un CronJob nocturne d'export de base de données. Il n'y a pas de PodDisruptionBudget : le module n'en crée un que lorsque `max_instance_count` est supérieur à 1. Redis est désactivé, et GlitchTip est configuré pour ne pas l'utiliser.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **GlitchTip (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tous les autres paramètres à leur valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie Services_GCP en premier si le projet ne l'a pas, puis construit l'image GlitchTip avec Cloud Build (`FROM glitchtip/glitchtip:7.0.3` par défaut), crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : le `nfs-setup` et le `db-create` du socle, puis le `db-init` de GlitchTip (rôle et base de données) et, après lui, le `glitchtip-migrate` (migrations Django, puis superutilisateur). Enfin, elle crée le Deployment et la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service GlitchTip est créé en tant que `ClusterIP` bien que `service_type` utilise par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de poser un diagnostic.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |
| `project_id` | *(requis)* | **Non** | ID du projet GCP où les ressources sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé dans le nommage des ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (ex. prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirm GlitchTip is up through the Gateway:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/_health/"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"           # expect 200 (the web UI)
   ```

   `/_health/` est l'endpoint de santé non authentifié de GlitchTip. Dans l'enregistrement round-76 (variante Cloud Run, même image), les deux ont répondu **200**. Un code 200 de l'un ou l'autre prouve que le processus web est actif ; cela ne prouve pas que la base de données fonctionne, car le shell de l'UI s'affiche avant toute requête. Le job `glitchtip-migrate` (étape 3) et la première connexion (étape 4) le font.

2. Vérifiez ce qui a été fourni au pod. Le DSN de la base de données ne figure pas dans la spec du pod — l'entrypoint le construit au démarrage :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo SERVER_ROLE=$SERVER_ROLE'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep cloud-entrypoint
   ```

   Attendez-vous à ce que `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (le même que `$URL`), `DB_HOST=127.0.0.1` (le sidecar proxy), `DB_NAME`/`DB_USER` égal au nom du service avec des underscores, et `SERVER_ROLE=all_in_one`. Les lignes de journal de l'entrypoint indiquent `DATABASE_URL: loopback proxy TCP (127.0.0.1:5432)` et affichent `GLITCHTIP_DOMAIN` défini sur l'URL du service. Sur GKE, la branche de bouclage (loopback) est utilisée, sans SSL (le proxy chiffre vers Cloud SQL) ; la branche forcée IP privée `sslmode=require`, qui existe parce que `gt_rust` ne peut pas utiliser de socket Unix Cloud SQL, n'importe que sur Cloud Run.

3. Confirmez que les deux jobs GlitchTip sont terminés et lisez le superutilisateur qu'ils ont créé :

   ```bash
   kubectl get jobs -n "$NS"                                    # …-db-init and …-glitchtip-migrate: 1/1
   kubectl logs -n "$NS" job/"$SERVICE"-glitchtip-migrate --all-containers | tail -5
   kubectl get job "$SERVICE"-glitchtip-migrate -n "$NS" \
     -o jsonpath='{range .spec.template.spec.containers[0].env[?(@.name=="SUPERUSER_EMAIL")]}{.value}{"\n"}{end}'
   ```

   Attendez-vous à `Migration complete.` et soit `Administrator … created.`, soit, lors d'une réexécution, `There is an
   administrator already, nothing to do.`. La dernière commande affiche l'e-mail du superutilisateur (`SUPERUSER_EMAIL`) ; le module le corrige — le wrapper ne pouvant pas le modifier —, lisez-le plutôt que de le deviner.

4. Récupérez le mot de passe du superutilisateur et connectez-vous à `$URL` :

   ```bash
   PW_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~$APP AND name~superuser-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$PW_SECRET" --project="$PROJECT"
   ```

   Connectez-vous avec cet e-mail et ce mot de passe, créez une organisation et un projet, puis copiez le DSN du projet dans un SDK Sentry pour envoyer un événement de test. L'inscription en libre-service est désactivée (`ENABLE_OPEN_USER_REGISTRATION=false`), le superutilisateur est donc le seul moyen d'entrer tant que vous n'avez pas invité d'autres utilisateurs. L'enregistrement du 2026-09-10 a confirmé `Superuser created.` sur Cloud Run ; une connexion sur cette variante GKE n'a pas été enregistrée.

5. Voyez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # the DB password plus …-glitchtip-secret-key and …-glitchtip-superuser-password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get cronjobs -n "$NS"
   ```

   **Ne faites jamais pivoter la variable `SECRET_KEY` de Django à la légère.** Elle signe les sessions et les tokens ; la remplacer déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte/tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs auxquels l'accès au projet et aux alertes de surveillance doit être accordé. |
| `resource_labels` | `{}` | Yes | Paires clé-valeur de libellés appliquées à toutes les ressources. (par ex., &#123; environment = "dev", team = "support" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur les objets namespace, Deployment, Service account et les buckets. Rien n'est remplacé. ~5 minutes.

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

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/_health/" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent comporter des clés/valeurs en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient concernant GlitchTip sans perturber aucun nom de ressource, versionner l'image de manière délibérée et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est fixe · épingler une `application_version` différente et observer un nouveau build et un nouveau rollout.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"glitchtip"` | **No** | Identifiant interne de l'application. Doit être en minuscules. (par ex., 'glitchtip') |
| `application_display_name` | `"GlitchTip Error Tracking"` | Yes | Nom lisible par l'homme pour l'application. (par ex., 'GlitchTip Error Tracking') |
| `application_description` | voir `variables.tf` | Yes | Brève description de l'application. (par ex., 'GlitchTip error tracking on GKE Autopilot') |
| `application_version` | `"7.0.3"` | Yes | Tag de version GlitchTip. À incrémenter pour déclencher un nouveau build d'image. (par ex., '6.4.1') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `glitchtip/glitchtip` à partir duquel l'image est construite (l'argument de build `APP_VERSION` du Dockerfile du wrapper léger). La valeur par défaut est épinglée à `7.0.3`, et non à `latest`.
- `application_display_name` et `application_description` sont passés à la fois au socle et à la configuration de GlitchTip. Ils étiquettent le tableau de bord et décrivent le déploiement ; ils ne renomment rien.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab GlitchTip"                     # shows up in the dashboard title
application_description  = "GlitchTip lab deployment"          # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour en place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GlitchTip"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un autre tag `glitchtip/glitchtip` publié (par exemple, une version 6.x plus récente). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; un changement crée un nouvel espace de noms, une nouvelle base de données et de nouveaux secrets — incluant un nouveau `SECRET_KEY` et un nouveau mot de passe superutilisateur — et rend les anciens orphelins.
- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Les migrations Django d'une nouvelle version sont appliquées par le propre démarrage du pod et, lors d'un apply initial, par le job `glitchtip-migrate`. Les migrations ne rétrogradent pas ; effectuez une sauvegarde (Lab 17) avant de modifier la version.
- Le socle utilise la stratégie **Recreate** (NFS est monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "GlitchTip Error Tracking"
application_description  = "GlitchTip Open-source Error Tracking on GKE Autopilot"
application_version      = "7.0.3"     # only if you bumped it; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et voir un second pod apparaître · allonger le délai d'attente de l'équilibreur de charge · modifier la taille du pod et observer son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé selon ses demandes de processeur/mémoire (Autopilot facture les demandes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical des pods (Vertical Pod Autoscaling) pour l'ajustement automatique des demandes de processeur et de mémoire. |
| `container_image_source` | `"custom"` | **No** | Détermine l'origine de l'image de conteneur. 'prebuilt' ou 'custom'. |
| `min_instance_count` | `1` | Yes | Nombre minimal de réplicas de pods. (par ex., 1) |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods. Par défaut 1 : chaque conteneur exécute le planificateur de tâches de GlitchTip (beat). Par conséquent, avec plus d'un réplica, chaque tâche périodique s'exécute une fois par conteneur. Augmentez cette valeur uniquement si vous l'acceptez. (par ex., 1) |
| `container_image` | `""` | Yes | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image compilée ou par défaut. |
| `container_port` | `8080` | Yes | Port TCP sur lequel GlitchTip écoute à l'intérieur du conteneur. GlitchTip s'exécute via Granian, qui écoute par défaut sur le port 8080. Sur GKE, la variable d'environnement PORT n'est PAS injectée (contrairement à Cloud Run). Granian utilise donc sa valeur par défaut 8080 — le port du conteneur (container_port) et les sondes Kubernetes DOIVENT par conséquent être configurés sur 8080, sous peine de cibler un port inactif et d'empêcher le pod d'atteindre l'état Ready, même si l'application est saine. |
| `container_resources` | voir `variables.tf` | Yes | Limites et requêtes de processeur et de mémoire pour le conteneur GlitchTip. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pour la réponse d'un pod backend. (par ex., 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP pour le backend du service Kubernetes. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry. Toujours activé pour GlitchTip (image Docker Hub). |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un conteneur secondaire (sidecar) Cloud SQL Auth Proxy pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin d'accès pour le socket Unix de Cloud SQL Auth Proxy. (par ex., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource de service Kubernetes. |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués à la ressource de service Kubernetes. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap — opt-in, the default is 1 (see "Watch out for")
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "3000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "6Gi"
  cpu_request  = "1000m"
  mem_request  = "2Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour en place et met à l'échelle le Deployment à 2 pods en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur supérieure autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** configurez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found**.
- **Image préconstituée :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez pour voir le message. Une véritable image préconstituée doit écouter sur `container_port` et répondre au chemin de sonde, sous peine de voir le déploiement échouer à atteindre l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent qu'à la **création** sur un déploiement en cours d'exécution : apply réussi, aucun diff, aucune modification.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas de requêtes, elles sont automatiquement égales aux limites.
- Le produit `max_instance_count` × le nombre de connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- **Chaque pod GlitchTip exécute le serveur web, un worker de tâches et le planificateur de tâches**
  (`SERVER_ROLE=all_in_one`). Avec deux pods ou plus, il y a deux planificateurs beat ou plus. Par conséquent,
  chaque tâche périodique s'exécute une fois par pod. C'est pourquoi `max_instance_count` a pour valeur par défaut 1. Ce lab
  l'augmente intentionnellement ; le retour arrière la rétablit.
- `container_port` doit rester `8080` : sur GKE, aucun `PORT` n'est injecté. Granian écoute donc sur son port par défaut 8080
  et les sondes ciblent ce port.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne le déploiement à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre de manière sécurisée la configuration et les secrets au pod — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants extraites automatiquement de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques injectées dans le conteneur GlitchTip. (par ex., &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Yes | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… vers le secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Yes | Calendrier de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création ou la mise à jour d'un secret. (par ex., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/_health/"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au composant SecretSync, les secrets Kubernetes sont mis à jour et le pod est redémarré (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/_health/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/_health/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

GlitchTip ignore les variables `LAB_*` ; elles illustrent uniquement le mécanisme. Les véritables paramètres de GlitchTip
(par exemple ses paramètres de messagerie) se trouvent dans ces mêmes deux maps. Le point d'entrée respecte trois valeurs
que vous définissez ici plutôt que les siennes : `GLITCHTIP_DOMAIN` (l'URL publique que GlitchTip intègre dans les liens et
les DSN — définissez-la lorsque vous migrez vers votre propre domaine), `VALKEY_URL` (laissée vide, GlitchTip met en file d'attente dans
PostgreSQL ; voir le Lab 15) et `DATABASE_URL` (si définie, le point d'entrée ne génère pas la sienne).

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**. Par conséquent, en ~1 à 2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double souligné (`LAB__KEY`) et observez son rejet par la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exiger d'exister avant la mise à jour ; dans le cas contraire, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner aucun secret — il programme uniquement des notifications.
- Les valeurs mises à jour atteignent le secret Kubernetes en ~2 minutes environ, mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms GlitchTip avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le chemin du répartiteur de charge (load balancer) opérationnel.

**Vous allez :** activer la segmentation réseau ; prouver que GlitchTip accède toujours à Cloud SQL et que le chemin de la Gateway fonctionne toujours ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Temps :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Active Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Active l'injection d'Istio service mesh pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes. (par exemple, 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Nombre de secondes pendant lesquelles Kubernetes attend après l'envoi d'un signal SIGTERM avant de terminer de force le conteneur. (par exemple, 60) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par exemple, 1800) |
| `deployment_strategy` | `null` | **No** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), donc GlitchTip redémarre. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The Gateway path still works, and the pod still reaches the proxy listener
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_health/"                          # 200
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- python3 -c \
  "import socket; socket.create_connection(('127.0.0.1',5432),5); print('proxy reachable')"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du répartiteur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis. La ligne `proxy reachable` n'affiche que les réponses du sidecar ; connectez-vous à GlitchTip et ouvrez les incidents (issues) d'une organisation pour prouver le chemin de la base de données de bout en bout (le proxy lui-même contacte l'IP privée de Cloud SQL, ce que la règle autorise). L'image GlitchTip possède `python3` mais pas `psql`, et un shell exécuté (exec'd) ne voit pas `DATABASE_URL`, que seul le processus du point d'entrée (entrypoint) possède.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre GlitchTip directement — cela devrait expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/_health/`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible la vraie IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour les mises à jour (update-safe) : les modifier relocalise l'application (et recrée la Gateway ainsi que son IP réservée). Si vous devez les fixer (pin), fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` **est** transmis au socle, quelle que soit sa description (« Non référencé » est incorrect dans ce module). `deployment_strategy = "RollingUpdate"` exécute brièvement deux pods GlitchTip sur le même partage NFS et la même base de données lors d'une mise à jour. Le paramètre déduit `Recreate` évite précisément cela ; ne le surchargez que si vous acceptez le chevauchement. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente échoue lors de l'apply ou ne fait rien d'utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à chaque réplica son propre disque persistant par blocs en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

**Sur ce module, le PVC est uniquement un exercice de manipulation.** GlitchTip conserve ses données dans PostgreSQL, et rien dans la configuration de GlitchTip ne l'oriente vers le chemin du PVC (le chemin par défaut `/data`, ou `/srv/appdata` ci-dessous) ; le fichier marqueur vous appartient.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active les modèles de PVC dans la spécification du StatefulSet. Utilise la logique intégrée du module par défaut si null. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour chaque PVC du StatefulSet. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin à l'intérieur du pod où le PVC propre à chaque pod est monté. (par exemple, '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass pour les PVC du StatefulSet. (par exemple, 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables. Utilise la logique intégrée du module par défaut si null. |
| `stateful_pod_management_policy` | `null` | Yes | Contrôle l'ordre de création des pods dans le StatefulSet. Utilise 'OrderedReady' par défaut si null. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour pour le StatefulSet. Utilise la logique intégrée du module par défaut si null. |
| `stateful_fs_group` | `0` | Yes | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définir à 0 pour laisser non défini. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /opt/glitchtip/storage (the NFS path) — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # the GlitchTip wrapper image runs as root, so this is not needed to write
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas sécurisés pour les mises à jour (update-safe). Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /opt/glitchtip/storage   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/_health/"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/opt/glitchtip/storage"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les paramètres compagnons de taille/chemin s'ils sont manquants.
- Augmentez `min_instance_count` et `max_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` soit Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas du stockage partagé (utilisez NFS, Lab 13, pour cela). Les deux pods exécutent également le planificateur de tâches de GlitchTip, de sorte que chaque tâche périodique s'exécute deux fois (Lab 4).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement affiche un plan vert (apply) mais ne change rien.
- Modifier `stateful_pvc_storage_class` par la suite n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; réduire le nombre d'instances à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue du provider). Le changement a généralement bien eu lieu : exécutez **Update** à nouveau sans modification ; l'opération se termine.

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

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour éviter de continuer à payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements normaux.

**Ce que vous allez faire :** créer une ResourceQuota avec une marge de sécurité · consulter l'utilisation réelle par rapport à celle-ci · constater que le plan rejette une valeur de mémoire sous forme d'entier simple.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes CPU autorisées pour l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Total des limites CPU autorisées pour l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées pour l'ensemble des pods (doit utiliser un suffixe binaire, par ex. '4Gi'). |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées pour l'ensemble des pods (doit utiliser un suffixe binaire, par ex. '8Gi'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "6"       # GlitchTip asks 2 vCPU + the proxy sidecar; the migrate job 1 vCPU,
quota_cpu_limits      = "10"      # so leave room for a Job or a second pod
quota_memory_requests = "12Gi"    # binary suffix: "12Gi", never "12" (pod 4Gi, migrate job 2Gi)
quota_memory_limits   = "20Gi"
```

Le formulaire de ce module ne comporte que les quatre champs CPU/mémoire ; les limites de pods, de services et de PVC de la fondation ne sont pas déclarées ici, de sorte que le quota ne plafonne que la puissance de calcul.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de fondation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` indique que le ou les pods en cours d'exécution — l'application ainsi que le proxy sidecar — se situent largement sous `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant toute modification.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et augmentez `min_instance_count` et `max_instance_count` à 2 (Lab 4) : le second pod est refusé. (Le Deployment de ce module utilise `Recreate`, donc un redémarrage simple ne provoque pas de pic ; avec une stratégie RollingUpdate, le pod de surtension est refusé de la même manière) (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les déploiements par roulement.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Permettre à l'application de continuer à servir pendant les interruptions volontaires telles que les mises à niveau des nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Ce que vous allez faire :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drainages.
**Temps :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité simultanée des pods. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors d'interruptions volontaires (par ex. '1', '50%'). |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir uniformément les pods entre les zones. |
| `topology_spread_strict` | `false` | Oui | Si vrai (true), utilise 'DoNotSchedule' pour whenUnsatisfiable. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5      # opt-in, the default is 1: each periodic task now runs once per pod
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un déploiement par roulement), et le HPA passe l'échelle à 2. ~5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de rencontrer l'erreur du fournisseur "Missing Resource Identity" — réexécutez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de fondation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplicas bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas s'exécute généralement encore sur Autopilot ; si le nombre de réplicas est supérieur au nombre de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro interruption ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.
- **La ligne de base de ce module n'a pas de PDB** : `max_instance_count` a pour valeur par défaut 1, car chaque pod exécute le planificateur de tâches de GlitchTip. Le module ignore donc le PDB et un drainage de nœud redémarre le pod unique. Pour rester opérationnel lors des drainages, exécutez deux réplicas en acceptant que chaque tâche périodique s'exécute alors une fois par pod (Lab 4).

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** comprendre les sondes de GlitchTip et pourquoi son chemin de liguette (liveness) détermine si la passerelle (Gateway) transmet le trafic vers l'application, les déplacer vers le propre point de terminaison de santé de GlitchTip, et ajouter une surveillance synthétique et basée sur les métriques.

**Ce que vous allez faire :** lire les sondes actives et la vérification de santé de la passerelle · identifier quelles variables de sonde sont actives sur ce module · pointer les sondes vers `/_health/` · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` · ajouter une politique d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes pour GlitchTip. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes pour GlitchTip. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la configuration de GlitchTip. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce module. `liveness_probe` pilote les sondes de vivacité *et* de disponibilité (readiness) du kubelet et, comme la fondation le met en miroir dans le champ `HealthCheckPolicy` de la passerelle, la vérification de santé de l'équilibreur de charge également. Cette vérification nécessite un **code 200 littéral**, tandis que le kubelet accepte n'importe quel code 2xx ou 3xx. La configuration de GlitchTip définit également une sonde de disponibilité sur `/_health/`, mais la fondation ne la lit pas : la disponibilité (readiness) reflète toujours `liveness_probe`.

Les valeurs par défaut du module sont des sondes HTTP sur `/` :

- `startup_probe` : `/`, délai initial de 60 s, puis 30 × 15 s — environ 8 minutes pour le premier démarrage.
- `liveness_probe` : `/`, délai initial de 60 s, période de 30 s, 3 échecs.

`/` correspond à l'interface web de GlitchTip. Dans l'enregistrement de la version 76 (Cloud Run, même image), elle a répondu **200**, tout comme `/_health/`. La passerelle l'accepte donc et la ligne de base a renvoyé 200. `/_health/` est le point de terminaison fourni par GlitchTip à cet effet et celui documenté par la configuration de GlitchTip elle-même ; le lab y déplace les sondes. Le champ `type` est obligatoire dans les deux objets — renseignez chaque champ.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/_health/"   # GlitchTip's unauthenticated health endpoint
  initial_delay_seconds = 60
  timeout_seconds       = 10
  period_seconds        = 15
  failure_threshold     = 30            # ~8 minutes for first-boot work
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/_health/"   # must return a literal 200: it is also the Gateway check
  initial_delay_seconds = 60
  timeout_seconds       = 5
  period_seconds        = 30
  failure_threshold     = 3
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

**Update**. Le modèle de pod est modifié (un déploiement par roulement ; `Recreate`, d'où une courte interruption), le `HealthCheckPolicy` est mis à jour, et un test de disponibilité ainsi qu'une politique d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de fondation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /_health/  /_health/  /_health/
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /_health/

# The probe path at the pod, the way kubelet calls it (no redirects followed)
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import http.client; c=http.client.HTTPConnection('127.0.0.1',8080,timeout=5); c.request('GET','/_health/'); print(c.getresponse().status)"
# 200

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, la section **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config` et appliquez : les sondes du pod et le `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active.
- Exécutez la vérification depuis l'intérieur du pod ci-dessus sur `/` et `/_health/` et comparez les codes d'état ; `http.client` ne suit pas les redirections, un code 3xx s'afficherait donc tel quel.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, `kubectl get pods` indique une augmentation des redémarrages, et la passerelle commence à répondre par des 503. Rétablissez la situation sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (sondé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé, ou la passerelle avec `enable_custom_domain = true`. Sur une adresse IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont supprimées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie un code 3xx ou 204 maintient le kubelet satisfait mais échoue à la vérification de santé de la passerelle (qui nécessite un 200 littéral) : le pod reste prêt (Ready) tandis que la passerelle renvoie des erreurs 503.
- Un `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; la réponse HTTP traversant la passerelle constitue le signal.
- `startup_probe` entraîne un premier démarrage lent d'environ 8 minutes ; réduire ce délai peut tuer un pod qui est encore en cours de démarrage.

#### Rétablir {#revert-8}

```hcl
startup_probe  = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 15, failure_threshold = 30 }
liveness_probe = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

Conserver `/_health/` est également acceptable — il s'agit d'une meilleure sonde ; la restauration (revert) ne fait que rétablir les valeurs par défaut.

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application contacte via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (avec le remplacement équivalent de l'élément `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas : les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou d'assistance déployés aux côtés de GlitchTip. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in job with an equal one
    name             = "db-init"
    description      = "Creates the GlitchTip PostgreSQL database and role (idempotent)"
    image            = "postgres:15-alpine"
    script_path      = "../GlitchTip_Common/scripts/db-init.sh"
    max_retries      = 3
    timeout_seconds  = 600
    execute_on_apply = true
  },
  {
    name             = "glitchtip-migrate"   # Django migrations + the first superuser
    script_path      = "../GlitchTip_Common/scripts/glitchtip-migrate.sh"
    memory_limit     = "2Gi"
    max_retries      = 3
    depends_on_jobs  = ["db-init"]
    execute_on_apply = true
    env_vars         = { SUPERUSER_EMAIL = "<the email Task 2 printed>" }
    secret_env_vars  = {
      SECRET_KEY         = "<the …-glitchtip-secret-key secret name>"
      SUPERUSER_PASSWORD = "<the …-glitchtip-superuser-password secret name>"
    }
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

Les noms de secrets pour `glitchtip-migrate` proviennent de
`gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"` (Tâche 2).
`script_path` est résolu à partir du répertoire du socle, d'où le préfixe `../GlitchTip_Common/`.
Le champ `image` de `glitchtip-migrate` est volontairement omis : l'absence d'image désigne l'image GlitchTip compilée, qui est l'endroit où réside `manage.py`.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour (Update)**. Nouveaux Jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (elle gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

- Supprimez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son champ `args` afin que le Job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` pousse Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle entraîne l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en même temps que** les éléments intégrés `db-init` et `glitchtip-migrate`. Un job portant le même nom **remplace** celui intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les Jobs terminés tranquilles.
- Les pods auxiliaires comptent dans un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod. GlitchTip lui-même n'utilise pas `NGINX_URL` ; il illustre uniquement le mécanisme.
- `db-init` crée le rôle et la base de données de GlitchTip, tandis que `glitchtip-migrate` génère le schéma et le superutilisateur. Une liste dépourvue de ces éléments laisse un déploiement neuf sans utilisateur de base de données ni schéma.
- `glitchtip-migrate` crée le superutilisateur uniquement tant que le site n'en a aucun, et échoue s'il ne le peut pas.
- Supprimez les Jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []           # back to GlitchTip's own db-init and glitchtip-migrate
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer ses actions (et ce qu'il ne fait pas), et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres CI/CD et Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur (Advanced Trigger Config) — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

Ce module ne transmet pas `binauthz_evaluation_mode` (il s'agit ici d'une variable masquée et inutilisée), de sorte que
la valeur par défaut du socle, `ALWAYS_ALLOW` (toutes les images s'exécutent), s'applique systématiquement.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour (Update)** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$REGION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster examine les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (delivery pipeline) (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la politique, retours arrière (rollbacks) compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas également signée. N'essayez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail (workloads) de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers survivre à un remplacement de pod, et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance (deadline) du job.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

GlitchTip conserve les source maps et les fichiers de débogage importés sur le partage, sous
`/opt/glitchtip/storage/uploads` : le module définit `MEDIA_ROOT` sur le chemin de montage. Ses erreurs,
incidents et utilisateurs résident dans PostgreSQL. Le partage est également la raison pour laquelle le Deployment utilise la stratégie `Recreate`.
Redis est désactivé sur ce module, de sorte que le
partage ne transporte pas non plus de cache — sauf si vous l'activez dans le Lab 15, où l'hôte Redis
par défaut *est* ce serveur NFS. Le fichier marqueur ci-dessous est le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes de GlitchTip. |
| `nfs_mount_path` | `"/opt/glitchtip/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (par exemple, '/opt/glitchtip/storage'). |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (inline) (par exemple, 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

Le paramètre `job_active_deadline_seconds` du socle (Foundation), que la version générique de ce lab définit ici,
est une variable cachée dans ce module et n'est pas transmis, de sorte que la valeur par défaut du socle s'applique.

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS would also carry Redis (empty REDIS_HOST unless Lab 15 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Définissez `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS joue un rôle critique, même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou pointé ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Pour voir les fichiers propres à GlitchTip, importez une source map avec `sentry-cli` et listez le partage : `kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -laR /opt/glitchtip/storage`. Modifier `nfs_mount_path` déplace le paramètre avec lui ; les fichiers restent sur le partage.
- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
nfs_mount_path              = "/opt/glitchtip/storage"
nfs_volume_name             = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root, et le chiffrer avec une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

**GlitchTip ne lit ni n'écrit dans ces buckets.** La base crée `gcs-<service>-data`
(la valeur par défaut `storage_buckets` de ce module) et `gcs-<service>-storage` (ajouté par la
configuration GlitchTip), mais aucun n'est monté et la configuration GlitchTip ne définit aucun bucket à
utiliser. Les buckets et montages que vous ajoutez ici sont destinés à votre propre usage.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Contrôle si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry (par exemple, 7). |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, de sorte que cette valeur n'a AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry (par exemple, 30). REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, de sorte que cette valeur n'a AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # restate the default: this list replaces it
  {
    name_suffix        = "assets"      # -> gs://gcs-<SERVICE>-assets
    versioning_enabled = true
  }
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by a non-root process (the GlitchTip wrapper image runs as root, so it can write either way)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur d'accompagnement (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

- Le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root, ce à quoi servent les options `uid`/`gid`. L'image wrapper GlitchTip bascule vers `root` et ne revient jamais en arrière, de sorte que sur ce module, l'écriture réussit avec ou sans elles ; une application s'exécutant en tant qu'utilisateur non-root obtiendrait `Permission denied` sans elles.
- Importez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache de stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**. Votre liste remplace la valeur par défaut `data` du module, tandis que le bucket `storage` de la configuration GlitchTip est toujours ajouté.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Activer Redis et voir exactement quelles variables atteignent le pod de GlitchTip, avec et sans mot de passe — et pourquoi GlitchTip continue d'utiliser PostgreSQL de toute façon.

**Vous allez :** activer Redis et changer son port · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret · confirmer que le `VALKEY_URL` propre à GlitchTip reste vide.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

**GlitchTip n'utilise pas ces variables de lui-même.** Le point d'entrée de GlitchTip définit
`VALKEY_URL` à une valeur vide sauf si vous en fournissez une, et un `VALKEY_URL` vide est ce qui maintient
la file d'attente, le cache et les sessions de GlitchTip dans PostgreSQL. Activer Redis ici ne fait qu'injecter
des variables `REDIS_*` à côté ; ce lab examine cette configuration. Déplacer GlitchTip vers Redis
nécessiterait également de définir `VALKEY_URL` via `environment_variables` (Lab 5) — non testé sur ce
module.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Laissez à false : GlitchTip conserve sa file d'attente et son cache dans PostgreSQL et ne lit pas ce paramètre. Pour utiliser un serveur Redis, définissez VALKEY_URL dans environment_variables. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Apply**. Le Secret contenant les secrets explicites est mis à jour et le pod fait l'objet d'un redémarrage progressif (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Dans la configuration de base (`enable_redis = false`), rien de tout cela n'existe. Avec Redis activé et sans mot de passe,
`REDIS_URL=redis://<nfs-ip>:<port>` apparaît à la place de `REDIS_AUTH`. Dans les deux cas, le propre paramètre de
GlitchTip reste inchangé :

```bash
kubectl logs -n "$NS" "$WL" -c "$APP" | grep 'cloud-entrypoint.*VALKEY'   # VALKEY= (empty)
```

#### Pour aller plus loin {#explore-further-13}

- Définir `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour GlitchTip, qui ne les utilise pas.
- Pointer `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- `enable_redis = true` nécessite soit `redis_host` soit `enable_nfs = true` (le serveur NFS est l'hôte Redis par défaut) ; le plan rejette la combinaison sans aucun des deux.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et échoue uniquement au sein de l'application. Si la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** voir quels paramètres de base de données nomment réellement la base de données de GlitchTip, installer une extension, exposer la connexion sous des noms de variables d'environnement supplémentaires, et effectuer une rotation du mot de passe sans perturber GlitchTip.

**Vous allez :** installer `pg_trgm` ; ajouter des alias `GT_DB_*` ; activer la rotation automatique et exécuter une rotation de bout en bout.
**Temps :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. GlitchTip requiert PostgreSQL 15+. (par ex., 'POSTGRES_15') |
| `application_database_name` | `"glitchtip"` | Oui | Nom de la base de données PostgreSQL pour GlitchTip. (par ex., 'glitchtip') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données uniquement à partir du NOM DU SERVICE (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"glitchtip"` | Oui | Utilisateur PostgreSQL pour GlitchTip. (par ex., 'glitchtip') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel uniquement à partir du NOM DU SERVICE (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier ceci sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière (rollback). Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur n'inclut aucune étape de propagation. Définissez ce paramètre une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL après le provisioning. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par GlitchTip (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par GlitchTip. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE. (par ex., 90) |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la BD. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la BD (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la BD. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la BD. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la BD. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
database_type                  = "POSTGRES_15"            # keep it: see Watch out for
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]              # GlitchTip needs none; this shows the mechanism
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "GT_DB_HOST_ALIAS"
db_port_env_var_name           = "GT_DB_PORT_ALIAS"
db_user_env_var_name           = "GT_DB_USER_ALIAS"
db_password_env_var_name       = "GT_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "GT_DB_NAME_ALIAS"
```

GlitchTip lui-même ne lit aucun des alias : son point d'entrée construit `DATABASE_URL` à partir des variables standard `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` et `DB_PASSWORD`. Les alias sont destinés à un conteneur d'accompagnement (sidecar) ou à un outil qui attend d'autres noms.

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`, et redémarre GlitchTip avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Extensions: the GlitchTip image has no psql, so read the extensions job instead
kubectl get job "$SERVICE"-db-extensions -n "$NS"                        # COMPLETIONS 1/1
kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -5
# Aliases equal the standard variables
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c 'echo "$DB_HOST=$GT_DB_HOST_ALIAS $DB_NAME=$GT_DB_NAME_ALIAS $DB_USER=$GT_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation de bout en bout :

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

# Restart GlitchTip so it reads the new password, then check it reconnects
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_health/"                           # 200
```

Le point d'entrée de GlitchTip reconstruit `DATABASE_URL` à partir de `DB_PASSWORD` à chaque démarrage (en encodant le mot de passe pour l'URL), de sorte qu'après le redémarrage, il se connecte avec le mot de passe mis en rotation. Le fait que `/_health/` réponde 200 ne prouve pas que la base de données fonctionne ; connectez-vous et ouvrez les tickets d'un projet pour en être sûr.

#### Pour aller plus loin {#explore-further-14}

- Observez la ligne de journal de redémarrage `[cloud-entrypoint] DATABASE_URL: loopback proxy TCP (127.0.0.1:5432)` avec
  `kubectl logs -n "$NS" deploy/"$SERVICE" -c "$APP" | head -20`.
- Essayez `postgres_extensions = ["not_a_real_ext"]` et lisez le journal du job d'extensions pour voir un échec rapporté clairement.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois que l'ancien mot de passe est désactivé, les nouvelles connexions à la base de données provenant de ce pod peuvent échouer jusqu'à ce qu'il redémarre.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté. La rotation (ci-dessus) est la méthode prise en charge pour changer le mot de passe.
- `application_database_name` / `application_database_user` ne modifient rien ; la base de données et l'utilisateur sont toujours nommés d'après le service (`printenv DB_NAME` indique le nom réel).
- **Conservez `database_type = "POSTGRES_15"`.** Le formulaire propose également `POSTGRES`, mais la vérification inhérente au plan du module n'accepte que `POSTGRES_13`, `POSTGRES_14`, `POSTGRES_15` et `NONE`, de sorte que choisir `POSTGRES` fait échouer le plan. `NONE` nécessiterait également `enable_cloudsql_volume = false` (une autre règle applicable lors du plan), et GlitchTip ne peut pas fonctionner sans PostgreSQL.
- Les champs `enable_mysql_plugins` / `mysql_plugins` n'ont aucun effet pour GlitchTip.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), les cinq variables `db_*_env_var_name` remises à `""`.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'export de la base de données, effectuer une sauvegarde à la demande et savoir quel fichier une restauration lit.

**Vous allez :** modifier le planning CronJob et la rétention des sauvegardes · lancer un export immédiat et trouver le fichier dans le bucket de sauvegarde · voir quel fichier une restauration lit.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare une sauvegarde d'exemple pour GlitchTip.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable en toute sécurité | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planning Cron pour les sauvegardes automatisées de la base de données. (par ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (par ex., 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de base de données lors du déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**`backup_uri` n'est pas utilisé.** L'importation lit le fichier nommé dans `backup_file` sur le formulaire (par défaut `backup.sql`)
provenant de `gs://gcs-$SERVICE-backups/`. Rien ne prépare ce fichier pour GlitchTip ; consultez
*Explore further*.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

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

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu : les incidents, événements, utilisateurs de GlitchTip et sa file d'attente de tâches basée sur PostgreSQL y figurent tous.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'importation s'arrête et ne modifie rien. Effectuez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Les sessions et les tokens d'un dump provenant d'un autre déploiement ont été signés avec le `SECRET_KEY` de ce déploiement.

#### Points de vigilance {#watch-out-for-15}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'interrompt avec l'erreur *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Avec `max_event_life_days` réglé sur sa valeur par défaut de 90 (corrigée dans la configuration de GlitchTip), GlitchTip purge lui-même les événements de plus de 90 jours ; une sauvegarde constitue la seule copie de tout élément plus ancien.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable en toute sécurité | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. |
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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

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

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés en toute sécurité.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent à quel moment les privilèges root sont nécessaires.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel GlitchTip s'exécute déjà, le déplacer vers votre propre domaine si vous en avez un, et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par la configuration de base · passer éventuellement à votre propre domaine et voir l'URL publique de GlitchTip s'adapter · comprendre l'effet du renommage de l'IP statique.
**Temps :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale — déjà inclus dans la configuration de base · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable en toute sécurité | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de GlitchTip : la configuration de base s'exécute déjà derrière la Gateway** (Tâche 1, étape 3),
de sorte que leur application ne change rien. Utilisez ce lab pour inspecter la Gateway, puis déplacez-la soit vers
votre propre domaine (`application_domains = ["errors.example.com"]`, puis un enregistrement `A` pointant vers
l'IP de la Gateway), soit, dans la section *Explore further*, désactivez-la. Le `GKE_SERVICE_URL` du socle
devient `https://` plus votre domaine, et le point d'entrée de GlitchTip le copie dans `GLITCHTIP_DOMAIN`
au prochain démarrage du pod, de sorte que les liens et les DSN de GlitchTip suivent sans paramètre supplémentaire.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous définissez un domaine : **Update** (avertissement : `enable_custom_domain` n'est pas modifiable en toute sécurité). La
Gateway `$PREFIX-gateway`, l'HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale
`$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath / (the default)

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/_health/"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
kubectl logs -n "$NS" "$WL" -c "$APP" | grep GLITCHTIP_DOMAIN          # the same URL
```

L'enregistrement de test du 2026-08-12 indique que GlitchTip répond 200 via ce chemin avec les groupes 20,
21 et 22 (IAP, Cloud Armor, VPC-SC) testés.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas de deuxième porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé en tant
  que `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. `NodePort` n'est pas converti
  et ses ports de nœud ne sont pas derrière la Gateway — à éviter avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un véritable
  `LoadBalancer` avec sa propre IP (`reserve_static_ip = true` la maintient stable) et `GKE_SERVICE_URL`
  suit la nouvelle adresse, en HTTP simple, au prochain démarrage du pod — non testé sur ce module.
- **Renommage de l'IP statique (non modifiable en toute sécurité) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway
  — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour GlitchTip.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change : le socle
  calcule la liste des tags mais rien ne la lit, et NFS se monte sans elle.

#### Points de vigilance {#watch-out-for-17}

- **Modifier l'adresse publique rompt tous les SDK Sentry qui envoient déjà des données à GlitchTip.** Le
  DSN d'un projet contient l'hôte sous lequel il a été émis ; après un déplacement, mettez à jour le DSN dans chaque application
  (recopiez-le depuis les paramètres du projet).
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points se résout également mais n'a pas de
  certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

C'est la configuration de base. Si vous avez désactivé la Gateway, sa réactivation crée une nouvelle IP
globale, un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la Tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`.
Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant d'accéder à GlitchTip — et comprendre l'impact sur les SDK Sentry qui envoient des événements.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans configuration externe — les gardes de plan du Étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans recréer (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy pour l'authentification d'identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth pour IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet appartient à une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (the baseline default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Saisissez-les ensuite et cliquez sur **Update**. Comptez ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page de connexion de GlitchTip, où le superutilisateur (tâche 2) doit encore s'identifier. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-18}

- Dans la session de navigateur autorisée, ouvrez l'onglet Réseau des outils de développement : les requêtes transportent le cookie de session d'IAP, et GlitchTip applique toujours sa propre authentification par-dessus.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir le point *Pour aller plus loin* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui expose également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.
- **IAP se place également devant l'API d'ingestion d'événements de GlitchTip.** Un SDK Sentry dans une autre application envoie des événements à l'hôte DSN sans identité Google. Par conséquent, avec IAP activé, ces requêtes sont redirigées vers la connexion Google au lieu d'être stockées. Non testé sur ce module ; n'utilisez IAP que lorsqu'aucun élément externe n'a besoin d'envoyer des événements, ou acheminez-les via un chemin que vous avez prévu.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/_health/` renvoie à nouveau un code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le taux de requêtes des clients, et observer précisément le comportement de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service backend de la Gateway · observer les sondes d'attaque SQLi/XSS passer du code 200 au code 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5-10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans recréer (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre règle `<SERVICE>-waf-policy` ; lorsqu'Armor est désactivé, aucune règle n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend de l'Ingress GKE. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (avertissement : `enable_cloud_armor` n'est pas modifiable sans recréer). La Gateway de référence est déjà active, la règle est donc attachée à son backend ; ce n'est que si vous avez désactivé la Gateway dans le lab 19 qu'elle est créée maintenant, avec un certificat `nip.io`. Comptez ~10 minutes, plus le délai d'obtention du certificat s'il est nouveau.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/_health/"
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

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/_health/"; done | sort | uniq -c`) — dès que la règle de limitation de débit se déclenche, les réponses passent au code `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors un code 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est toujours attachée.
- Armor protège uniquement la Gateway. Une adresse IP L4 externe restante sur le service (voir le point *Pour aller plus loin* du lab 19) n'est pas protégée.
- Les événements du SDK Sentry contiennent des traces de pile et des données de requête, qui peuvent inclure du texte ressemblant à du SQL ou à un script. Le WAF les évalue comme n'importe quelle requête ; le blocage ou non du trafic d'ingestion légitime de GlitchTip n'a pas été mesuré sur ce module — surveillez les journaux de la règle après l'avoir activée.
- Ne mettez pas en cache les pages ou l'API de GlitchTip sur un CDN : elles sont personnalisées par utilisateur et authentifiées.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est détachée et supprimée. La Gateway est conservée, car `enable_custom_domain = true` (la référence) la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit des accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont journalisées mais non bloquées. |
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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/_health/" >/dev/null     # generate traffic; secret reads appear on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le log d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre : le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de logs de violation avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les logs de simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne descend jamais en dessous d'un réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6). Le maximum est de 1 par défaut : chaque pod exécute le planificateur de tâches de GlitchTip, donc avec plus d'un, chaque tâche périodique s'exécute une fois par pod.

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée et les pods sont remplacés (Recreate tant que NFS est monté, prévoyez donc une courte interruption).

4. **Redémarrer les pods** pour prendre en compte des secrets pivotés ou une image repoussée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis l'interface propre de GlitchTip plutôt qu'en vous connectant depuis votre station de travail : connectez-vous et ouvrez les problèmes d'un projet (ce qui lit PostgreSQL), et vérifiez l'instance elle-même :

   ```bash
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=5        # recent proxy connections
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # web server, task worker and beat, all in one container
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="glitchtip"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez **Surveillance (Monitoring) → Tableaux de bord → App_GKE Application - GKE Dashboard**, et consultez **Alertes (Alerting) → Politiques (Policies)** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et les **Tests de disponibilité (Uptime checks)** (Lab 10). La page **Kubernetes Engine → Charges de travail (Workloads)** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Services réseau (Network services) → Équilibrage de charge (Load balancing)** affiche le taux de requêtes, la latence et l'état de santé du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est une **interruption par sonde (probe kill)**, et non un dépassement de mémoire (qui indique `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code littéral 200 au niveau du pod (Tâche 2, étape 3).
- **Erreurs GlitchTip à la connexion ou sur n'importe quelle page lisant des données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL du NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan plutôt que de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé sur le pod — la vérification de santé de la passerelle nécessite un code littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP à travers l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution s'est déroulée avec succès à chaque fois.
- **Échec du build ou de la mise en miroir de l'image :** consultez **Cloud Build → Historique (History)** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle (Gateway) et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources détenues par **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs fonctionnels laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** (Sécurité → Gestion des clés) si nécessaire |
| Lab 18 | Votre bucket SQL mis en scène | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (API et services → Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; règle de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à GlitchTip pour les tâches 3 à 6 {#glitchtip-specific-notes-for-tasks-36}

- **Mise à niveau de GlitchTip.** Modifiez `application_version` pour utiliser un autre tag `glitchtip/glitchtip`
  (Lab 3). L'image est reconstruite à partir de ce tag ; les migrations Django s'exécutent au démarrage du nouveau pod et,
  lors d'un premier apply, dans le job `glitchtip-migrate`. Effectuez d'abord un export (Lab 17) : une migration
  ne peut pas être annulée par un retour arrière (rollback) de l'image.
- **Erreurs de connexion à la base de données.** La ligne de journal du point d'entrée indique la branche choisie. Sur GKE,
  ce doit être `DATABASE_URL: loopback proxy TCP (127.0.0.1:5432)` ; si elle indique `private-IP TCP with
  sslmode=require`, `DB_HOST` n'était pas la boucle locale du proxy (vérifiez `enable_cloudsql_volume`, qui
  doit rester `true`). Le pilote `gt_rust` de GlitchTip ne peut pas du tout utiliser de socket Unix Cloud SQL, ne le pointez donc jamais vers l'un d'eux.
- **`glitchtip-migrate` a échoué ou le superutilisateur ne peut pas se connecter.** Lisez les journaux du job (Task 2,
  étape 3). Si le superutilisateur n'a pas pu être créé, le job échoue et les lignes ci-dessus en expliquent la raison. L'e-mail du superutilisateur est défini par le module ; lisez `SUPERUSER_EMAIL` depuis le job plutôt
  que de le deviner.
- **Blocage du travail d'arrière-plan (notifications, nettoyage).** Le worker de tâches et beat s'exécutent à l'intérieur du
  pod web ; si le pod redémarre ou est remplacé, ils redémarrent avec lui. Ils nécessitent au moins un pod en
  permanence, ce que garantit le HPA.
- **Arrêt de la réception des événements SDK après un changement d'adresse.** Le DSN contient l'hôte ; copiez-le à nouveau
  depuis les paramètres du projet (Lab 19). Avec IAP activé, les SDKs ne peuvent pas atteindre l'API d'ingestion (Lab 20).
- **Pod Ready mais la Gateway renvoie une erreur 503.** Le chemin de vivacité ne répond plus par un 200 littéral —
  vérifiez `liveness_probe` (Lab 10) et `HealthCheckPolicy`.
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données GlitchTip — chaque organisation,
  projet, problème et événement. Effectuez d'abord un export (Lab 17) si vous risquez d'en avoir besoin.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Catalogue explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit ce catalogue (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : c'est la machine virtuelle Compute Engine NFS+Redis gratuite (create_network_filesystem) que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est vraie, le déploiement échoue au moment de l'apply avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile/Context pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Oui | Compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP depuis des scripts shell. |
| `network_name` | `""` | Oui | Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisé dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | `""` | Oui | Nombre maximal de services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | CIDR pour le sous-réseau GKE intégré (inline). Non référencé dans ce module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier à importer dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes. Non référencé dans ce module. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts. Dérivé de module.glitchtip_app.path et transmis au module socle (foundation). |
| `elasticsearch_url` | `""` | Oui | Non utilisé : GlitchTip effectue ses recherches dans sa propre base de données PostgreSQL et ne peut pas utiliser Elasticsearch. Ce paramètre ne modifie rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `elasticsearch_username` | `""` | Oui | Non utilisé : GlitchTip effectue ses recherches dans sa propre base de données PostgreSQL et ne peut pas utiliser Elasticsearch. Ce paramètre ne modifie rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `ingress_settings` | `"all"` | Oui | Paramètres d'entrée (Ingress). Non référencé — l'entrée GKE est gérée par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Paramètre de sortie (egress) VPC. Non référencé dans les modules GKE. |
| `display_name` | `"GlitchTip Error Tracking"` | Oui | Nom d'affichage lisible par l'homme. Non référencé dans ce module GKE. |
| `description` | voir `variables.tf` | Oui | Description de l'application. Non référencé dans ce module GKE. |
| `elasticsearch_password_secret` | `""` | Oui | Non utilisé : GlitchTip effectue ses recherches dans sa propre base de données PostgreSQL et ne peut pas utiliser Elasticsearch. Ce paramètre ne modifie rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du proxy sidecar (mis en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le service est ciblé par l'objet HTTPRoute de la Gateway. Une seule étape est desservie par la Gateway à la fois. La valeur par défaut "dev" est l'étape que Terraform provisionne toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est faux. (par exemple, 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement de plage de pods de cluster intégré (inline). Intégré uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement de plage de services de cluster intégré (inline). Intégré uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment de l'apply). |
| `service_port` | `80` | Yes | Port exposé sur le service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Yes | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc le configurer n'a aucun effet ici. Par défaut à une liste vide, ce qui génère exactement le même service que ce module générait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job suivant une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter Foundation ; main.tf ne le transmet pas, de sorte que la valeur par défaut d'App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminer les alertes de surveillance vers les équipes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs, épingler une image GlitchTip `application_version` différente et observer le rebuild, puis apprendre quels champs d'identité sont immuables |
| Lab 4 — Exécution et mise à l'échelle (Runtime & Scaling) | Mettre à l'échelle GlitchTip avec le HPA (chaque réplica exécute également un worker de tâches et un beat), choisir entre VPA et HPA, et observer le remplacement d'un réplica lors d'un changement de CPU/mémoire |
| Lab 5 — Variables d'environnement et secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le réplica, et observer le déplacement automatique des valeurs ayant l'apparence de secrets vers un secret Kubernetes |
| Lab 6 — Backend GKE et cluster | Verrouiller l'espace de noms GlitchTip avec une NetworkPolicy, ajuster les délais d'arrêt et de déploiement, et maintenir le fonctionnement du chemin de la Gateway |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en un StatefulSet doté d'un disque persistant par réplica (exercice technique : GlitchTip conserve ses données dans PostgreSQL) et **prouver** la persistance avec une opération écriture-redémarrage-lecture |
| Lab 8 — Quota de ressources | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée de manière à ce que les mises à jour progressives continuent de fonctionner |
| Lab 9 — Fiabilité | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observabilité | Déplacer les sondes de GlitchTip de `/` vers `/_health/`, comprendre pourquoi le chemin de vivacité doit renvoyer un code 200 littéral pour la Gateway, et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Enchaîner vos propres jobs à côté des éléments `db-init` et `glitchtip-migrate` de GlitchTip, ajouter un CronJob planifié et un service auxiliaire que le réplica joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Déplacer le montage NFS partagé (aucun élément du module ne pointe GlitchTip vers celui-ci) et prouver que les fichiers qu'il contient survivent à un redémarrage |
| Lab 14 — Cloud Storage | Provisionner un bucket (GlitchTip n'utilise aucun de ses buckets), le monter dans le réplica avec GCS Fuse, y écrire des données et les chiffrer avec CMEK |
| Lab 15 — Cache Redis | Activer Redis et observer quelles variables atteignent le réplica de GlitchTip — et pourquoi GlitchTip continue de mettre en file d'attente dans PostgreSQL |
| Lab 16 — Backend de base de données | Découvrir quels paramètres de base de données nomment réellement la base de données de GlitchTip, pourquoi sa DSN est construite au démarrage, et exécuter une véritable rotation de mot de passe |
| Lab 17 — Sauvegarde et maintenance | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 18 — Scripts SQL personnalisés | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données GlitchTip |
| Lab 19 — Accès et mise en réseau | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà GlitchTip, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant GlitchTip avec IAP et comprendre pourquoi cela bloque également l'ingestion d'événements du SDK |
| Lab 21 — Cloud Armor et CDN | Joindre un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et observer ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
