---
title: "Vikunja on GKE Autopilot — Lab Guide"
description: "Hands-on lab: deploy Vikunja on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

<!-- translated-from: docs/labs/Vikunja_GKE.md @ ce7fdd13 sha256:643afc7a0061 -->

# Vikunja on GKE Autopilot — Lab Guide {#vikunja-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Vikunja_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 45 à 60 minutes, la plus grande partie consistant à attendre le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend 15 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 8 heures.

Vikunja est un gestionnaire de tâches et de projets auto-hébergé : tâches, projets, listes, tableaux Kanban, vues Gantt et tableau, libellés, rappels et pièces jointes. Le module **Vikunja sur GKE Autopilot** le déploie sous forme de **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, doté de son propre espace de noms, d'un sidecar Cloud SQL Auth Proxy vers PostgreSQL et d'un équilibreur de charge Gateway API avec un certificat HTTPS `nip.io`. Il s'agit d'une fine surcouche : les éléments spécifiques à Vikunja proviennent de la configuration de l'application Vikunja partagée —

- une image personnalisée construite à partir de l'image officielle `vikunja/vikunja` (`2.3.0` chaque fois que `application_version` vaut `latest`). L'image amont est basée sur `scratch` — seul le binaire Vikunja, pas de shell — de sorte que le build greffe un busybox statique à l'emplacement `/bin/busybox` et pré-crée `/app/vikunja/files` dont le propriétaire est l'UID 1000. Le point d'entrée de la surcouche mappe les variables `DB_*` de la plateforme vers les paramètres `VIKUNJA_DATABASE_*` de Vikunja (sur GKE : hôte `127.0.0.1`, le proxy, avec SSL désactivé), définit `VIKUNJA_SERVICE_PUBLICURL` à partir de `GKE_SERVICE_URL` injecté, et démarre Vikunja sur le port **3456** ;
- un job d'initialisation, `db-init`, qui crée la base de données et l'utilisateur PostgreSQL ;
- un secret généré, `VIKUNJA_SERVICE_JWTSECRET`, qui signe les jetons de connexion de Vikunja ;
- `VIKUNJA_FILES_BASEPATH`, défini sur le chemin de montage du PVC (`/data`), afin que les pièces jointes des tâches soient écrites sur le disque persistant du pod.

Tout le reste — espace de noms, Secrets Kubernetes synchronisés depuis Secret Manager, la Gateway, les sauvegardes, la sécurité et la surveillance — provient du socle App_GKE. Vikunja conserve les utilisateurs, les projets et les tâches dans PostgreSQL et les pièces jointes sur un PVC bloc de 10 Gio. Redis et NFS sont désactivés ; Vikunja n'a besoin ni de l'un ni de l'autre.

**Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée le compte `admin_username` (par défaut `siteadmin`) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` détermine ce comportement : `auto`, `open` ou `closed`. Pour ajouter des personnes, définissez `registration = "open"` jusqu'à ce qu'elles se soient inscrites, puis `closed`.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de gestion de tâches de Vikunja. Il regroupe plusieurs labs en un seul : tout le monde déploie et vérifie une référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployer une configuration de référence avec les valeurs par défaut et la vérifier, y compris la première connexion. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, apply, vérification, exploration et retour arrière.
- **Partie 3 — Exploitation, observation, dépannage et suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Vikunja avec les valeurs par défaut, y accéder en HTTPS, se connecter et identifier chaque ressource créée | 45–60 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et étiqueter chaque ressource pour l'attribution des coûts, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alertes/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version`, renommer ce que voient les opérateurs et comprendre quels champs d'identité sont immuables | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Comprendre pourquoi Vikunja s'exécute en tant que StatefulSet, le mettre à l'échelle avec le HPA et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une authentification Google devant Vikunja avec IAP, afin que seules les personnes désignées accèdent à sa page de connexion | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Configurer Vikunja via des variables d'environnement et des secrets, isoler son espace de noms avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement | 30 min | Non | Aucun |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspecter le disque par pod qui héberge les pièces jointes de Vikunja et **prouver** qu'une pièce jointe survit au remplacement d'un pod ; déplacer le calendrier des exportations | 30 min | Déjà inclus dans la référence (disque de 10 Gio) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms à l'aide d'un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes de Vikunja (ici `health_check_config` EST vivante), comprendre pourquoi le chemin de vivacité doit renvoyer un code 200 explicite pour la Gateway, et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Ajouter vos propres Jobs après le job intégré `db-init` de Vikunja, ajouter un CronJob et un service complémentaire | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS (que Vikunja n'utilise pas pour les pièces jointes) et prouver que les fichiers qu'il contient survivent à un redémarrage | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer les paramètres Redis du module et constater que Vikunja ignore les variables injectées | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier les paramètres de base de données qui nomment réellement la base de données de Vikunja et exécuter une véritable rotation de mot de passe | 35 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Effectuer une sauvegarde à la demande de la base de données et du disque des pièces jointes, et voir comment restaurer l'ensemble sur un nouveau site | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel Vikunja s'exécute déjà, le basculer vers votre propre domaine et contrôler son IP statique | 30 min | Oui (LB global + IP, déjà dans la référence) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer un WAF Cloud Armor qui bloque les attaques SQLi/XSS et applique une limitation de débit (rate-limiting), et observer le comportement de `enable_cdn` | 35 min | Oui (politique Armor, LB) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement des audits du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Vikunja sur GKE Autopilot depuis la plateforme RAD et identifier chaque ressource créée par le module.
- Accéder à Vikunja via HTTPS par l'intermédiaire de la Gateway et vous connecter avec le compte créé par le module.
- Expliquer où Vikunja conserve ses données — PostgreSQL pour les utilisateurs, les projets et les tâches, et un disque de blocs par pod pour les pièces jointes — et prouver que les pièces jointes survivent au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres à l'aide de **Update**, vérifier le changement sur les objets Kubernetes et Google Cloud en direct, puis le rétablir.
- Reconnaître les paramètres du formulaire de ce module qui n'ont aucun effet sur Vikunja.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que le `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Project Owner** (Propriétaire du projet) ou équivalent sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL, de Secret Manager et de Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des réglages des labs de fonctionnalités ci-dessous — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et chaque lab ci-dessous les réutilisent :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="vikunja"             # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # the baseline is a StatefulSet (Lab 7)
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` restent vides jusqu'à la fin du premier déploiement ; réexécutez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été rédigés pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la tâche 1 définit également `LB_IP` sur cette valeur.

L'image de Vikunja ne dispose **d'aucun shell sur son `PATH`** — il s'agit de l'image amont `scratch` augmentée d'un binaire statique busybox. Par conséquent, chaque `kubectl exec` de ce lab appelle explicitement `/bin/busybox` (`/bin/busybox sh -c '…'`, `/bin/busybox wget …`).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mises à jour sécurisées ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce drapeau affiche un avertissement avant toute modification, car le changement risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule : il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** en indiquant le nom des variables en erreur, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'1TP4Endpoint ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Une application réussie (verte) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod Vikunja (1 vCPU / 512 Mio) dans un **StatefulSet** — le `workload_type = null` par défaut se résout en un StatefulSet car `stateful_pvc_enabled = true` — avec un PVC `standard-rwo` de 10 Gio monté sur `/data` et `fsGroup 1000` ; un conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy permettant à Vikunja d'atteindre PostgreSQL sur `127.0.0.1` ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets `VIKUNJA_SERVICE_JWTSECRET` et de mot de passe de base de données dans Secret Manager ; le bucket `gcs-<service>-backups` du socle ainsi qu'un CronJob de sauvegarde nocturne (lab 17). Redis et NFS sont désactivés, et aucun bucket d'application n'est créé. La condition `max_instance_count = 1` faisant foi, le HPA fixe le nombre de réplicas à un et aucun PodDisruptionBudget n'est créé.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, sélectionnez **Vikunja (GKE)** dans la liste **Platform Modules**, puis choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez toutes les autres options sur leur valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet apporté par vos soins, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne le possède pas, puis construit l'image Vikunja avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et le bucket de sauvegarde, et exécute les jobs ponctuels (one-shot) : la configuration de la base de données du socle, puis le `db-init` de Vikunja. Enfin, elle crée le StatefulSet — Vikunja appliquant ses propres migrations de schéma lors de son premier démarrage — et la Gateway. Un premier déploiement prend généralement entre **25 et 40 minutes**.

   > Sur un cluster tout neuf, la première application peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement une seconde application compatible avec Kubernetes ; attendez-vous à voir deux phases d'application dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et recherchez l'adresse publique :

   ```bash
   kubectl get sts,pods,svc,hpa,pvc,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Vikunja est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, garantissant ainsi qu'aucun élément ne puisse contourner l'IAP (lab 5) ou Cloud Armor (lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser les connexions TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et le certificat `nip.io` met généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant d'effectuer un diagnostic.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |
| `project_id` | *(requis)* | **Non** | ID du projet GCP où les ressources sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé pour le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) — la limite supérieure est imposée par la restriction de GCP à 30 caractères pour les ID de comptes de service. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Vikunja fonctionne via la Gateway. Les sondes et le test de disponibilité de la Gateway utilisent tous les deux l'endpoint `/health` de Vikunja :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"     # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"           # the web app
   ```

   L'exécution du groupe du 2026-08-12 a enregistré le Service répondant avec 200 et le pod en état 2/2 Running ; les corps de réponse n'ont pas été enregistrés, donc ce lab ne les cite pas.

2. Vérifiez ce que le point d'entrée a résolu. Il journalise ses choix au démarrage — les paramètres de base de données n'existent qu'à l'intérieur du processus Vikunja, et non dans la spécification du pod :

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | head -6
   # Starting Vikunja...
   #   DB host   : 127.0.0.1           (the proxy sidecar)
   #   DB name   : <service name with underscores>
   #   DB user   : <service name with underscores>
   #   PublicURL : https://<ip-with-dashes>.nip.io
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- /bin/busybox sh -c 'echo $VIKUNJA_FILES_BASEPATH; /bin/busybox df -h /data'
   # /data, on its own block device
   ```

   Ces lignes de logs suivent le format imprimé par `vikunja-entrypoint.sh` ; les valeurs affichées sont celles dérivées par le code, et non une exécution enregistrée.

3. **Connectez-vous** (**Sign in**) en tant que `siteadmin` avec le mot de passe généré, puis modifiez-le :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~vikunja.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les personnes non enregistrées ne peuvent pas créer de compte. Pour ajouter des utilisateurs, configurez `registration = "open"` jusqu'à ce qu'ils soient inscrits, puis `closed`.

4. Voyez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~vikunja" --format="value(name)"
   # the DB password and …-vikunja-jwt-secret
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # …-backups only
   kubectl get pvc,jobs,cronjobs -n "$NS"
   ```

   **Ne faites pas pivoter `VIKUNJA_SERVICE_JWTSECRET` à la légère.** Il signe chaque jeton de connexion, donc son remplacement déconnecte tout le monde (et invalide les jetons API dérivés de celui-ci).

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels l'accès au projet et aux alertes de surveillance doit être accordé. |
| `resource_labels` | `{}` | Oui | Paires clé-valeur de libellés appliquées à toutes les ressources créées par ce module (par ex., &#123; environment = "dev", team = "platform" }). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur les objets namespace, Deployment, Service account et les buckets. Rien n'est remplacé. ~5 minutes.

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
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (rollback) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"vikunja"` | **Non** | Identifiant interne de l'application (par ex., 'vikunja', 'vikunja-analytics'). |
| `application_display_name` | `"Vikunja"` | Oui | Nom lisible par l'homme pour l'application (par ex., 'Vikunja', 'Vikunja Analytics'). |
| `application_description` | `"Vikunja task manager on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application (par ex., 'Vikunja on GKE'). |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur. Utilisez un tag préfixé par postgresql (par ex., 'latest', 'postgresql-v2.11.3'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab GKE App"                       # shows up in the dashboard title
application_description  = "App_GKE lab deployment"            # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucun changement de charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version = "2.3.0"` (le release `latest` le construit déjà). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, donc une image reconstruite sous un tag réutilisé est tout de même téléchargée.

#### Points de vigilance {#watch-out-for-1}

- `application_version` prend un tag de release Vikunja (par exemple `2.3.0`, la version vers laquelle `latest` se résout). La description de la variable demande un "tag préfixé par postgresql" — cela a été copié depuis un autre module et est incorrect pour Vikunja. Le tag devient également la version de base de l'image via l'argument de build `VIKUNJA_VERSION`, donc un tag jamais publié par Vikunja fera échouer le build.
- Une montée de version reconstruit l'image — elle teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le socle est un StatefulSet à un seul réplica (replica), donc un déploiement de version arrête l'ancien pod avant que le nouveau ne démarre — une brève interruption. Vikunja applique les migrations de schéma au premier démarrage de la nouvelle version ; effectuez d'abord un export (Lab 17).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Vikunja"
application_description  = "Vikunja task manager on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objective:** Contrôler le nombre de pods exécutés et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres de runtime ne sont appliqués qu'au moment de la création de la charge de travail.

**Vous allez :** augmenter les limites minimale et maximale du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille d'un pod et le voir remplacé · constater que le plan refuse le VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé selon ses demandes de CPU et de mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active le dimensionnement automatique vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'custom' (par défaut) pour builder une image wrapper via Cloud Build, ou 'prebuilt' pour déployer directement l'image officielle de Vikunja. |
| `min_instance_count` | `1` | Yes | Nombre minimal de réplicas de pods. Définit le champ minReplicas du HPA. (ex. : 1, 2) |
| `max_instance_count` | `1` | Yes | Nombre maximal autorisé de réplicas de pods. Définit le champ maxReplicas du HPA. (ex. : 10, 20) |
| `container_image` | `""` | Yes | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `3456` | Yes | Port TCP écouté par l'application à l'intérieur du conteneur. La valeur par défaut de Vikunja est 3456. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU et de mémoire pour le conteneur Vikunja. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | voir `variables.tf` | Yes | Configuration du build. Dockerfile/Context pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limitations de taux des registres. |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions sécurisées par socket Unix à Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. (ex. : '/cloudsql') |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Yes | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `null` | **No** | Type de contrôleur de charge de travail Kubernetes. Laissez non défini (null) pour une sélection automatique : lorsque stateful_pvc_enabled est défini sur true, le module socle résout cette valeur en 'StatefulSet'. VALEUR PAR DÉFAUT MODIFIÉE de 'Deployment' à null, car stateful_pvc_enabled est désormais par défaut à true et les deux ensemble violaient la précondition d'App_GKE — de manière correcte et explicite, ce qui prouve que la règle de sécurité fonctionne, mais cela signifiait que personne ne pouvait activer le PVC sans modifier deux variables. Vikunja a besoin du PVC pour les PIÈCES JOINTES aux tâches : il les écrit dans VIKUNJA_FILES_BASEPATH, que le wrapper lie à stateful_pvc_mount_path. |

**`workload_type` sur ce module.** Sa valeur par défaut est `null`, et le module socle résout `null` en
`StatefulSet` dès que `stateful_pvc_enabled = true` — ce qui est le comportement par défaut de Vikunja, car ses
pièces jointes ont besoin du disque (Lab 7). Définir `workload_type = "Deployment"` alors que le PVC est activé
provoque l'échec du plan ; le test du round-159 a modifié la valeur par défaut de `"Deployment"` à `null` pour exactement
cette raison. `container_image_source = "prebuilt"` est également proposé, mais l'image officielle n'a pas de
point d'entrée wrapper, de sorte que rien ne mapperait `DB_*` sur les paramètres de base de données de Vikunja — conservez `custom`.

**Maintenez Vikunja à un seul réplica.** Mettre à l'échelle un StatefulSet attribue à chaque nouveau pod son **propre** PVC, de sorte qu'une pièce jointe importée via le pod 0 ne se trouve pas sur le disque du pod 1. Ce lab passe à deux pods pour illustrer le mécanisme du HPA ; revenez-y rapidement. L'exécution de Vikunja sur plus d'un réplica n'a pas été testée.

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

**Update**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods,pvc -n "$NS" -l app="$APP"                           # $SERVICE-0 and $SERVICE-1, each with its own PVC

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la règle de sécurité du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au moment du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont **uniquement applicables lors de la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, pas de modification.
- Sur Autopilot, vous payez pour les **requêtes** (requests). Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` multiplié par les connexions BDD par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA revient à un seul pod. Le PVC du deuxième pod n'est **pas** supprimé : `kubectl delete pvc data-$SERVICE-1 -n "$NS"`.

---


---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objective:** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'un utilisateur n'accède à l'application.

**Vous allez :** créer un client OAuth · activer l'IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[External setup required]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (`enable_custom_domain = true` du Lab 19, ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Vikunja. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés à accéder via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | E-mail de support affiché sur l'écran de consentement IAP. Requis lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** : configurez-le (type *Internal* si votre projet se trouve dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisée `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en y substituant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client/le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et effectuez une **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la propre page de connexion de Vikunja — l'IAP se place devant les comptes de Vikunja, il ne les remplace pas. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé de l'IAP.

#### Pour aller plus loin {#explore-further-3}

- `curl -s "https://$HOST/whoami"` à partir d'une session de navigateur autorisée affiche `X-Goog-Iap-Jwt-Assertion` parmi les **noms** d'en-têtes — l'assertion d'identité signée qu'une application peut vérifier.
- Essayez `enable_cdn = true` avec l'IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-3}

- **Avec `registration = "open"`, l'IAP décide qui peut s'inscrire** : seules les identités que vous listez atteignent le formulaire. L'inscription est fermée sur un nouveau site, et son premier compte est créé avant que le site ne soit public.
- Les clients mobiles et de bureau de Vikunja communiquent directement avec l'API et ne peuvent pas effectuer de connexion par navigateur via l'IAP ; lorsque l'IAP est activé, utilisez l'application Web.
- L'IAP ne protège que le chemin de la **Gateway**. Lorsque la Gateway est activée, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir le Lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui ouvre également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-3}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie de nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---


---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** configurer Vikunja via des variables d'environnement et des secrets, isoler son
> espace de noms avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le chemin de la Gateway opérationnel.

**Vous allez :** définir un paramètre Vikunja via `environment_variables` et le voir dans le pod ; activer la segmentation réseau et prouver que Vikunja joint toujours Cloud SQL et la Gateway ; ajuster le délai de grâce et le délai d'expiration du déploiement.
**Temps :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. Multi-Cluster Services et le service mesh sont des fonctionnalités de plateforme optionnelles qui ne font pas partie de ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod à l'exécution. À utiliser pour les configurations Vikunja non sensibles (par ex. &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée comme une durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex. '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex. 30) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes dans lequel la charge de travail Vikunja est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et y restaurer une sauvegarde. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. (par ex. 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Oui | Affinité de session du Service Kubernetes. Utilisez 'None' pour le sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Oui | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Injecte les proxys sidecar d'Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Oui | Secondes pendant lesquelles Kubernetes attend que le pod se termine avant de le stopper de force. (par ex. 30) |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (par ex. 600) |
| `network_tags` | `[]` | Oui | Balises réseau GCE appliquées aux nœuds GKE du cluster. Utilisées pour les règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique des règles de NetworkPolicy Kubernetes pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interuption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant d'en démarrer un nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce que font les paramètres spécifiques au module dans ce groupe.**

- `environment_variables` — variables simples fusionnées dans l'environnement du conteneur Vikunja. Vikunja
  lit toute sa configuration à partir de variables `VIKUNJA_*`, c'est donc ainsi que vous définissez toute option Vikunja
  que le module n'expose pas (inscription, messagerie, fuseau horaire). L'exemple de la description,
  `DISABLE_TELEMETRY`, n'est pas un paramètre Vikunja.
- `secret_environment_variables` — associe un nom de variable d'environnement à un secret Secret Manager existant ; la
  valeur atteint le pod via le Secret Kubernetes synchronisé. Utilisez-le pour `VIKUNJA_MAILER_PASSWORD`
  et similaires.
- `protect_sensitive_environment_variables` — lorsqu'il est activé (par défaut), une variable simple dont le nom ressemble
  à un identifiant (`*PASSWORD*`, `*TOKEN*`, `*SECRET*`, `*KEY*`) est déplacée dans un Secret
  Kubernetes au lieu de résider dans la spécification du pod. Masqué dans les projets gérés par RAD.
- `secret_rotation_period` / `secret_propagation_delay` — le rappel de rotation sur les secrets
  du module et la pause après la création d'un secret avant sa lecture. Aucun des deux ne fait
  la rotation de `VIKUNJA_SERVICE_JWTSECRET` pour vous.
- `network_tags` — balises de nœud ; Autopilot gère ses propres nœuds et le socle n'applique pas
  cette liste à ces derniers, cela ne change donc rien ici.
- `deployment_strategy` — la stratégie de mise à jour d'un **Deployment**. La base est un StatefulSet,
  qui utilise `stateful_update_strategy` (Lab 7) à la place, elle n'a donc aucun effet à moins de désactiver le PVC. (Sa description indique « Non référencé » ; le wrapper le transmet tout de même au socle.)

#### Étape 1 — Configurer {#step-1--configure-3}

```hcl
environment_variables = {
  VIKUNJA_SERVICE_TIMEZONE           = "Europe/London"
}
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Crée une NetworkPolicy ; le modèle de pod change (environnement et délai de grâce), ce qui entraîne le redémarrage de Vikunja. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Vikunja still reaches the database through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                           # 200
kubectl logs -n "$NS" "$SERVICE-0" -c cloud-sql-proxy --tail=5                      # connections accepted, no errors
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- /bin/busybox sh -c 'echo $VIKUNJA_SERVICE_TIMEZONE'   # Europe/London
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge de Google et des sondes de santé, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre Vikunja directement — la requête doit expirer :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:3456/health`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible l'IP privée réelle de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne peuvent pas être modifiés sans risque : les modifier déplace
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous les épinglez un jour, épinglez-les sur les
  valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- Une variable définie dans `environment_variables` avec un nom ressemblant à un identifiant est déplacée dans un Secret Kubernetes (`protect_sensitive_environment_variables`) ; recherchez-la sous `valueFrom`, et non `value`.
- Vikunja lit sa configuration uniquement au démarrage ; chaque modification de l'environnement redémarre le pod.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme
  correspondante fait échouer l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`. Supprimez la ligne du fuseau horaire.

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** comprendre le disque par pod sur lequel résident les pièces jointes de Vikunja, prouver qu'une pièce jointe
> survit au remplacement d'un pod et déplacer le calendrier des sauvegardes.

**Vous allez :** inspecter le StatefulSet, le PVC, `fsGroup` et `VIKUNJA_FILES_BASEPATH` par rapport à la base
créée · importer une pièce jointe, remplacer le pod et la télécharger à nouveau · déplacer le calendrier
d'exportation et la rétention.
**Temps :** 30 min · **Coût :** le disque de 10 Gio fait déjà partie de la base · **Prérequis /
configuration externe :** votre compte Vikunja de la Tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job automatisé de sauvegarde de base de données. Laissez vide pour désactiver. (par ex. '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7, 30) |
| `stateful_pvc_enabled` | `true` | **Non** | Provisionne un PersistentVolumeClaim en mode bloc et le monte sur stateful_pvc_mount_path (/data), qui est également l'endroit où Vikunja est configuré pour écrire les pièces jointes de tâches (VIKUNJA_FILES_BASEPATH, défini par le wrapper à partir de ce même chemin). Vrai par défaut (TRUE). Les tâches, projets et utilisateurs résident dans Cloud SQL et sont en sécurité dans les deux cas, mais les PIÈCES JOINTES sont des fichiers : mesuré sur GKE le 2026-09-13 sans volume, une pièce jointe a pu être importée et téléchargée correctement, mais après un remplacement du pod, la tâche la listait toujours tandis que le téléchargement renvoyait une erreur HTTP 500 — la ligne de base de données survit aux octets, l'interface affiche donc un fichier qui ne peut pas être récupéré. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est à true. (par ex. '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. (par ex. '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) aux côtés du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par ex. 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `1000` | Oui | fsGroup numérique appliqué au pod du StatefulSet afin que le PersistentVolume monté soit inscriptible par le groupe. Doit être 1000, l'uid sous lequel Vikunja s'exécute. Un PVC fraîchement provisionné se monte avec root comme propriétaire, et App_GKE traite une valeur de 0 comme une absence totale de fsGroup. Par conséquent, avec la valeur par défaut précédente de 0, Vikunja bouclait sur erreur (crash-loop) dès que le PVC était activé. Le message d'erreur l'indique explicitement, ce qui constitue le moyen le plus rapide de confirmer la valeur : 'Could not init file handler: storage validation failed: failed to create test file: open /data/.vikunja-check-... permission denied [process uid=1000 gid=0, dir owner uid=0 gid=0]'. La valeur par défaut 0 n'était inoffensive que parce que stateful_pvc_enabled était désactivé par défaut, de sorte que rien n'était monté pour provoquer l'erreur — c'est la correction du stockage qui l'a mise en évidence. Les modules apparentés définissent la même chose sur leur propre uid d'application : Trilium et Chroma sur 1000, Emby et Filebrowser sur 3000. |

**Pourquoi Vikunja a besoin de ce disque.** Les utilisateurs, projets et tâches sont des lignes dans PostgreSQL ; une
**pièce jointe est un fichier**, écrit sous `VIKUNJA_FILES_BASEPATH`. Le wrapper définit cette variable
à partir de `stateful_pvc_mount_path`, de sorte que l'application et le volume ne peuvent pas être en désaccord. Avant le correctif de la révision 159, rien n'était monté : une pièce jointe s'importait et se téléchargeait correctement, et après un remplacement de pod,
la tâche la listait toujours tandis que le téléchargement renvoyait une erreur **HTTP 500** — la ligne de base de données survivait aux octets. `stateful_fs_group = 1000` a autant d'importance : un nouveau PVC se monte avec root comme propriétaire, et avec l'ancienne
valeur par défaut `0` (que le socle traite comme l'absence de fsGroup), Vikunja s'arrêtait au démarrage avec le message
*"storage validation failed: failed to create test file: open /data/.vikunja-check-… permission
denied"*.

**`backup_schedule` et `backup_retention_days`** se trouvent dans ce groupe sur ce formulaire, mais ils appartiennent
au domaine des sauvegardes (Lab 17) : le planning cron du CronJob `files-export`, qui sauvegarde la
base de données puis ce PVC, ainsi que la durée de rétention en jours après laquelle le job de sauvegarde supprime ses propres anciennes
archives (il conserve les trois plus récentes). Le CronJob `db-export` possède le même planning mais est
suspendu.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
# Attachment storage: these are the baseline values — nothing to change.
stateful_pvc_enabled       = true
stateful_pvc_size          = "10Gi"
stateful_pvc_mount_path    = "/data"
stateful_pvc_storage_class = "standard-rwo"
stateful_fs_group          = 1000      # the uid Vikunja runs as
# The one change in this lab:
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont modifiés sur place ; le
StatefulSet n'est pas touché. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Vikunja_GKE` lui-même* lors du test complet du 2026-09-13, qui a mesuré le PVC, le `fsGroup` et l'aller-retour de la pièce jointe ci-dessous ; la modification du planning
de sauvegarde est *vérifiée sur `App_GKE`*. Non
réexécuté pour ce lab.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi standard-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'      # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- /bin/busybox sh -c 'echo $VIKUNJA_FILES_BASEPATH; /bin/busybox df -h /data'
kubectl get cronjob "$SERVICE-files-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'       # 30 4 * * *
```

Prouvez à présent que la pièce jointe survit — selon le test utilisé précédemment :

1. Dans le navigateur, ouvrez n'importe quelle tâche, joignez un petit fichier et téléchargez-le une fois pour vérifier qu'il fonctionne.
2. Remplacez le pod et attendez qu'il soit prêt :

   ```bash
   kubectl delete pod "$SERVICE-0" -n "$NS"
   kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- /bin/busybox ls -la /data
   ```

3. Téléchargez à nouveau la pièce jointe. Lors d'un test précédent, le téléchargement a renvoyé un code **200 avec des octets identiques** ; avant le
   correctif, la même étape renvoyait une erreur 500.

#### Pour aller plus loin {#explore-further-5}

- `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- /bin/busybox ls -la /app/vikunja/files` — le répertoire
  propre (vide) des pièces jointes de l'image, l'endroit où allaient les fichiers avant le correctif. Rien ne devrait
  y être écrit désormais.
- Définissez `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) : rien ne change pour le disque existant —
  la classe s'applique uniquement aux nouveaux PVC, sans différence dans le plan (diff). Le type HDD consomme le quota le plus élevé `DISKS_TOTAL_GB`
  au lieu du plus petit `SSD_TOTAL_GB`. N'utilisez pas `standard` : un disque de cette classe ne peut pas faire l'objet
  de capture instantanée (snapshot), il n'est donc inclus dans aucune sauvegarde.

#### Points de vigilance {#watch-out-for-5}

- **Ne désactivez pas `stateful_pvc_enabled`.** Vikunja continue de s'exécuter, en écrivant désormais les pièces jointes sur
  le disque éphémère du pod, et chaque pièce jointe importée par la suite sera perdue lors du prochain remplacement
  de pod — bien que la tâche continue de la lister.
- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert mais ne change rien.
- Modifier `stateful_pvc_mount_path` déplace `VIKUNJA_FILES_BASEPATH` en même temps (même disque, nouveau
  chemin). Non testé.
- La suppression du StatefulSet ne supprime **pas** le PVC ; la suppression du déploiement (Tâche 6) le fait.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un
  bogue du fournisseur). La modification a généralement été appliquée : relancez **Apply** sans modification.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

Laissez les paramètres du PVC à leurs valeurs par défaut.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de CPU, de mémoire et de nombre d'objets que l'espace de noms peut utiliser, dimensionnés de sorte que les déploiements normaux tiennent toujours.

**Vous allez :** créer un ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à ce quota · voir le plan refuser une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas mettre de quota (ex. : « 4 », « 4000m »). |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas mettre de quota (ex. : « 8 », « 8000m »). |
| `quota_memory_requests` | `""` | Oui | Requêtes mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (ex. : « 4Gi », « 8192Mi »). |
| `quota_memory_limits` | `""` | Oui | Limites mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (ex. : « 8Gi », « 16384Mi »). |

#### Étape 1 — Configurer {#step-1--configure-5}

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

#### Étape 2 — Appliquer {#step-2--apply-5}

**Apply** (Mise à jour). Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` montre le ou les pods en cours d'exécution (l'application et le sidecar proxy) bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant que quoi que ce soit ne change.
- Serrez le quota juste au-dessus de l'utilisation actuelle (ex. : `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir le service de l'application malgré des perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les visualiser sur la spécification de pod · apprendre quels valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root. |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors de perturbations volontaires (ex. : « 1 », « 50% »). |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsque défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

**Deux types de paramètres partagent ce groupe.** Le PodDisruptionBudget et les paramètres de topologie protègent le pod. Les paramètres `custom_sql_scripts_*` exécutent vos propres fichiers `.sql` depuis un bucket GCS sur la base de données de Vikunja, une seule fois, après le job de base de données : `enable_custom_sql_scripts` l'active, `custom_sql_scripts_bucket` et `custom_sql_scripts_path` localisent les fichiers (exécutés par ordre alphabétique), et `custom_sql_scripts_use_root` les exécute en tant qu'utilisateur root de l'instance plutôt qu'en tant que Vikunja. Le lab de référence Odoo parcourt le flux des scripts SQL de bout en bout (Groupe 18 là-bas) ; ce lab ne le fait pas, car Vikunja crée son propre schéma et ne nécessite aucun SQL d'initialisation.

**Pour Vikunja spécifiquement**, deux réplicas signifient deux pods StatefulSet avec des disques d'attachement **séparés** (voir le Lab 4). Exécutez ce lab pour voir le PDB et les contraintes de répartition, puis revenez en arrière ; ne laissez pas Vikunja sur deux réplicas.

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

**Apply** (Mise à jour). Le PDB est mis à jour, le modèle de pod acquiert les contraintes de répartition (un déploiement progressif) et le HPA effectue un passage à l'échelle à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous pourriez voir l'erreur « Missing Resource Identity » du provider — relancez **Apply**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # $SERVICE-0 and $SERVICE-1; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, donc un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement toujours sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

Supprimez le disque du second pod : `kubectl delete pvc data-$SERVICE-1 -n "$NS"`.

---

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** comprendre les sondes de Vikunja et la raison pour laquelle le chemin de vivacité détermine si la Gateway dessert l'application, puis ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes en direct et la vérification de santé de la Gateway · voir quelles variables de sonde sont actives sur ce module · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (Liveness Probe). Vikunja expose /health pour les vérifications de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (Startup Probe). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (Uptime Check). Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs — l'inverse de la plupart des modules.** Ce wrapper mappe `startup_probe_config` dans la sonde de démarrage du module et **`health_check_config` dans sa sonde de vivacité**, de sorte que sur Vikunja, les deux sont actives. `health_check_config` pilote par conséquent la vivacité *et* la sonde de disponibilité (readiness) de kubelet et, parce que le socle la met en miroir dans le champ `HealthCheckPolicy` de la Gateway, la vérification de santé de l'équilibreur de charge également. Les deux utilisent par défaut HTTP `/health` sur le port du conteneur : la sonde de démarrage autorise 30 × 10 secondes après un délai initial de 30 secondes ; la sonde de vivacité vérifie toutes les 30 secondes. La vérification de la Gateway nécessite un **200 littéral**, tandis que kubelet accepte n'importe quel code 2xx ou 3xx.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"     # must return a literal 200 for the Gateway
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/health"
  check_interval = "60s"                # note the field name: check_interval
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

**Apply** (Mise à jour). Le modèle de pod change (nouveaux timings de sonde, entraînant le redémarrage du pod), et un test de disponibilité ainsi qu'une politique d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness: path /health, initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /health

# The probe the way kubelet calls it, from inside the pod (busybox wget does not follow to a pass on a 3xx)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- /bin/busybox wget -S -O /dev/null http://127.0.0.1:3456/health 2>&1 | head -1

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

La ligne d'état `/health` retournée par le pod n'a pas été enregistrée pour ce module ; l'exécution du groupe du 2026-08-12 enregistre uniquement le Service répondant par un code 200.

#### Pour aller plus loin {#explore-further-8}

- Interrompez intentionnellement la sonde de vivacité (`health_check_config.path = "/nope"`) : kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds` et la Gateway marque le backend comme non sain. Rétablissez rapidement la situation.
- Pointez le test de disponibilité sur `/` à la place et comparez — `/` dessert l'application web de Vikunja, une page plus lourde que `/health`.

#### Points de vigilance {#watch-out-for-8}

- **Ne définissez pas `health_check_config.path` sur un chemin qui redirige ou renvoie un code 204.** Le pod reste prêt (Ready) et `kubectl` a l'air sain, tandis que la Gateway renvoie une erreur 503.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur. Vérifiez l'orthographe.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte pas d'information utile ; la réponse HTTP traversant la Gateway constitue le signal.

#### Rétablir {#revert-8}

```hcl
health_check_config = { enabled = true, path = "/health" }
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire (sibling) que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (avec le remplacement équivalent du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs d'initialisation. Jobs Kubernetes à exécuter avant le démarrage de l'application. Vikunja initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. IMPORTANT sur GKE : depends_on_jobs ordonne la **création** des jobs, et non leur **achèvement** (COMPLETION). execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en parallèle. Mesuré : un job de base s'endormant 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées. (ex. : '0 2 * * *') |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée dotée d'un volume persistant (persistent_volume) supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Vikunja Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../Vikunja_Common/scripts/create-db-and-user.sh"
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
    execute_on_apply = true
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. Nouveaux Jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- /bin/busybox sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- /bin/busybox sh -c '/bin/busybox wget -q -O - "$NGINX_URL" | head -c 60'
# <!DOCTYPE html>...
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le Job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** du `db-init` intégré. Un job portant le même nom **remplace** le job intégré, il doit donc accomplir le même travail. Le `script_path` est résolu à partir du répertoire du socle, d'où la forme `../Vikunja_Common/…`.
- Vikunja n'utilise pas `NGINX_URL` ; le service auxiliaire montre uniquement le mécanisme.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods auxiliaires comptent pour un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer ce qu'il fait et ne fait pas, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé (push) sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **No** | Fait basculer le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit à true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes (stages) Cloud Deploy. Définit le pipeline de promotion. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter toutes les images. Les images ne sont refusées que lorsque le cluster les contrôle et que la politique du projet exige des attestations. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire prévient : non modifiable en toute sécurité / not update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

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

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster contrôle les images. Les deux sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez (push) un commit et observez **Cloud Build → History** compiler et déployer (rollout) une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la politique, y compris lors des retours arrière (rollbacks). `Services_GCP` possède son propre attestor, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. N'essayez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD (CI/CD trigger) est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base (base-namespace) n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers survit au remplacement d'un pod, et reconnaître que la machine virtuelle NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle GCE NFS existante à utiliser. Laissez vide pour la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la machine virtuelle GCE NFS intégrée. L'ID de déploiement est ajouté pour garantir l'unicité. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Vikunja n'utilise pas ce partage.** Sur GKE, le wrapper lie `VIKUNJA_FILES_BASEPATH` au chemin
du PVC (`/data`, Lab 7), et non à `nfs_mount_path`. Activer NFS vous donne donc un
répertoire partagé sain dans lequel Vikunja n'écrit jamais. Ses pièces jointes
restent sur le PVC. Ce lab illustre le mécanisme NFS ; ne l'utilisez que pour
les fichiers que vous y placez vous-même. (La variante Cloud Run, qui ne dispose
pas de disque de bloc, est celle qui lie les pièces jointes de Vikunja à NFS.)

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod change et le StatefulSet remplace son pod. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- /bin/busybox df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- /bin/busybox sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- /bin/busybox cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- /bin/busybox sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Définir `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que NFS joue un rôle critique même si le partage est vide.
- Confirmer que les pièces jointes de Vikunja sont toujours sur le PVC : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- /bin/busybox sh -c 'echo $VIKUNJA_FILES_BASEPATH'` affiche toujours `/data`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote GCS Fuse CSI, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec gestion des versions · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

**Vikunja lui-même n'a pas besoin de bucket.** Le module n'en crée aucun par défaut (`storage_buckets = []`) en dehors du bucket de sauvegarde du socle, et rien ne pointe Vikunja vers un montage GCS. Ce lab illustre le mécanisme avec un bucket que vous ajoutez.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Vikunja ne nécessite pas de stockage de fichiers ; laissez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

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
  # writable by Vikunja's non-root user (uid 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur d'accompagnement (sidecar) Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- /bin/busybox sh -c '/bin/busybox id; /bin/busybox ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non-root ; sur un StatefulSet avec `stateful_fs_group` défini — la référence de base de Vikunja —, le fsGroup rend le montage accessible en écriture pour le groupe à la place, ce qui correspond au comportement sur la référence. Non testé sur ce module.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---


---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** voir exactement ce que les paramètres Redis du module injectent, et constater que Vikunja ne
> les lit pas.

**Vous allez :** activer `enable_redis` et lire les variables `REDIS_*` dans le pod · comprendre pourquoi Vikunja
les ignore · apprendre comment configurer Vikunja pour qu'il pointe vers Redis à la place.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (avec `redis_host`
vide, l'hôte Redis par défaut est le serveur NFS partagé, ce lab active donc aussi NFS).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host` ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé comme un nombre au moment du plan. |

**Ces paramètres n'atteignent pas la configuration de Vikunja.** Le socle injecte `REDIS_HOST` et
`REDIS_PORT` ; Vikunja lit uniquement ses propres paramètres `VIKUNJA_REDIS_*` / `VIKUNJA_KEYVALUE_*`, et le
point d'entrée mappe les variables de base de données mais pas celles-ci. Avec `enable_redis = true`, Vikunja
continue donc d'utiliser son stockage en mémoire intégré. Il n'a pas besoin de Redis pour un seul réplica.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_nfs   = true          # with redis_host empty, the NFS server is the Redis host
enable_redis = true
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le partage NFS est monté et le pod redémarre avec les variables Redis. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. L'exécution du groupe du 2026-08-12 sur ce module a enregistré la même injection : avec `redis_host` vide, `REDIS_HOST` était l'IP interne de la VM NFS.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep -E "REDIS|NFS_SERVER"
# REDIS_HOST       10.x.x.x
# REDIS_PORT       6379
# NFS_SERVER_IP    10.x.x.x   (the same address)
```

#### Pour aller plus loin {#explore-further-13}

- Pour faire **utiliser** Redis à Vikunja, vous définiriez ses propres variables via `environment_variables`
  (Lab 6) — `VIKUNJA_REDIS_ENABLED`, `VIKUNJA_REDIS_HOST` (en tant que `host:port`) et
  `VIKUNJA_KEYVALUE_TYPE = "redis"`. Ce sont les clés de configuration de Vikunja ; cela n'a pas été testé sur
  ce module.
- Définissez `enable_nfs = false` alors que `enable_redis = true` et `redis_host` sont vides : le plan échoue,
  car l'hôte Redis par défaut est le serveur NFS.

#### Points de vigilance {#watch-out-for-13}

- La description de `enable_redis` indique qu'il configure Redis "pour l'application" — sur Vikunja,
  il injecte seulement des variables que personne ne lit.
- Faire pointer `redis_host` vers une adresse inexistante se déploie sans problème ; rien ne le remarque dans Vikunja.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** voir quels paramètres de base de données nomment réellement la base de données de Vikunja, et effectuer une rotation de son
> mot de passe sans interrompre Vikunja.

**Vous allez :** lire le nom réel de la base de données et de l'utilisateur · voir quels paramètres de ce groupe n'ont aucun effet
pour Vikunja · activer la rotation automatique et exécuter une rotation de bout en bout.
**Temps :** 35 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) ·
**Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Vikunja requiert PostgreSQL. (ex. : 'POSTGRES_15') |
| `application_database_name` | `"vikunja"` | Oui | Nom de la base de données à créer dans l'instance Cloud SQL. (ex. : 'vikunja') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données à partir du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"vikunja"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. (ex. : 'vikunja') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel à partir du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application. (ex. : ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL. Non applicable à Vikunja (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Non applicable à Vikunja (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Temps d'attente en secondes, après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager, avant de redémarrer les pods GKE. (ex. : 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Quels paramètres de ce groupe ont un effet pour Vikunja.**

- `database_type` est actif : le wrapper le transmet par-dessus le `POSTGRES_15` de la configuration elle-même, et
  `POSTGRES` sélectionne l'instance PostgreSQL partagée. `NONE` nécessiterait
  `enable_cloudsql_volume = false` (une règle applicable au moment du plan) et laisserait Vikunja sans base de données — le
  point d'entrée configure toujours PostgreSQL.
- `application_database_name` / `application_database_user` ne changent rien : la base de données et l'utilisateur
  sont toujours nommés d'après le service, avec des tirets remplacés par des underscores.
- `enable_postgres_extensions` / `postgres_extensions` fonctionnent, mais Vikunja ne nécessite aucune extension.
  `enable_mysql_plugins` / `mysql_plugins` n'ont aucun effet sur PostgreSQL.
- Les cinq paramètres `db_*_env_var_name` ajoutent des noms supplémentaires pour les valeurs de connexion. Vikunja n'en
  a pas besoin : le point d'entrée lit les noms standard `DB_*`.
- `database_password_length` — voir *Watch out for*.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-13}

Crée le job de rotation `<service>-pw-rotator` et le déclencheur Eventarc
`<service>-pw-rot-trigger`. Le pod n'est pas redémarré. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The real database name and user (both named after the service)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- /bin/busybox sh -c 'echo DB_NAME=$DB_NAME DB_USER=$DB_USER DB_HOST=$DB_HOST'
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep vikunja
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

# Restart Vikunja so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                              # 200
```

Le point d'entrée de Vikunja copie `DB_PASSWORD` dans `VIKUNJA_DATABASE_PASSWORD` à chaque démarrage, donc
après le redémarrage, Vikunja se connecte avec le mot de passe soumis à rotation.

#### Pour aller plus loin {#explore-further-14}

- Lisez les premières lignes de journal du redémarrage (`kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | head -6`) :
  le point d'entrée affiche l'hôte, la base de données et l'utilisateur qu'il a résolus — jamais le mot de passe.
- Essayez `postgres_extensions = ["not_a_real_ext"]` avec `enable_postgres_extensions = true` et lisez
  le journal du job d'extensions pour voir un échec signalé clairement.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien
  mot de passe désactivé, les nouvelles connexions à la base de données depuis ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit relancé. La rotation (ci-dessus) est la
  méthode prise en charge pour modifier le mot de passe.
- `application_database_name` / `application_database_user` ne changent rien ; la base de données et l'utilisateur
  sont toujours nommés d'après le service (`printenv DB_NAME` indique le nom réel).
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle applicable au moment du plan),
  et Vikunja ne peut pas s'exécuter sans PostgreSQL.

#### Rétablir {#revert-14}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel
reste valide).

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** effectuer à la demande une sauvegarde de la base de données et du disque de pièces jointes de Vikunja, et voir comment cette paire est restaurée sur un nouveau site.

**Ce que vous allez faire :** lancer une sauvegarde immédiate et récupérer les deux archives dans le bucket de sauvegarde · lire comment la paire est restaurée · comprendre pourquoi l'importation n'est pas activée sur un site en cours d'exécution.
**Durée :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Le planning de sauvegarde et la rétention se trouvent dans le groupe 7 du formulaire de ce module (Lab 7).

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |

**Ce module ne prépare aucune sauvegarde d'exemple.** Le socle ne copie un exemple `backup.sql` dans le bucket de sauvegarde que si la configuration de l'application en intègre un, ce qui n'est pas le cas pour Vikunja. La variable `backup_file = "backup.sql"` par défaut désigne donc un fichier qui n'existe pas : restaurez une sauvegarde que vous avez effectuée vous-même.

**Une sauvegarde est constituée d'une paire.** Un CronJob, `$SERVICE-files-export`, s'exécute selon un planning. Il sauvegarde d'abord la base de données (utilisateurs, projets et tâches), puis prend un instantané du disque `/data` (pièces jointes, Lab 7) et l'archive. Les deux archives portent le même nom : `backups/backup-TIME.tar.gz` et `disk-backups/backup-TIME.tar.gz`. Le CronJob `$SERVICE-db-export` est conservé mais suspendu ; un job créé manuellement à partir de celui-ci ne sauvegarde que la base de données. Le [guide App_GKE](../modules/App_GKE.md), Groupe 17, le décrit.

#### Step 1 — Take a backup {#step-1--take-a-backup}

```bash
kubectl get cronjob -n "$NS"          # …-files-export on the schedule; …-db-export with SUSPEND True
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/" "gs://gcs-$SERVICE-backups/disk-backups/"
# the same backup-TIME.tar.gz in both folders
```

Ne le lancez pas pendant qu'une exécution planifiée est en cours : les deux utilisent les mêmes noms fixes.

#### Étape 2 — Appliquer {#step-2--apply-14}

Rien à appliquer. **Ne définissez pas `enable_backup_import = true` sur ce site en cours d'exécution.** Le pod déclencherait une première étape `files-import`, qui ne s'extrait jamais par-dessus un disque contenant déjà des fichiers : il s'arrête avec une erreur et le pod ne démarre pas.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Testé en conditions réelles sur `Vaultwarden_GKE`, qui utilise le même code de socle : l'exécution a pris environ 2,5 minutes (base de données 35 s, instantané 40 s, archive 75 s), le pod de l'application n'a pas redémarré et, par la suite, seule la revendication (claim) de l'application a subsisté. Non exécuté sur Vikunja.*

```bash
kubectl get pvc -n "$NS"                                        # only data-$SERVICE-0
kubectl get pod "$SERVICE-0" -n "$NS"                           # RESTARTS unchanged
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"         # Vikunja still answers
```

**Restaurer sur un nouveau site** (lu dans le code du socle ; non exécuté sur Vikunja) :

1. Déployez un nouveau site avec `deploy_application = false`.
2. Copiez les deux archives dans son bucket de sauvegardes, chacune dans le même dossier : `backups/backup-TIME.tar.gz` et `disk-backups/backup-TIME.tar.gz`.
3. Mettez à jour avec `deploy_application = true`, `enable_backup_import = true`, `backup_format = "auto"` et `backup_file = "backups/backup-TIME.tar.gz"`. Le Job `$SERVICE-db-import` restaure la base de données ; la première étape du pod `files-import` restaure le disque à partir de l'archive portant le même nom, avant que Vikunja ne démarre.

Si l'archive du disque est manquante, le pod ne démarre pas et l'étape `files-import` l'indique. Un objet vide `disk-backups/backup-TIME.none` permet de poursuivre sans le disque de manière intentionnelle ; les pièces jointes vers lesquelles pointe la base de données seront alors manquantes.

#### Étape 4 — Désactiver l'importation {#step-4--switch-the-import-off}

Sur le site restauré, désactivez cette option lors de la prochaine mise à jour :

```hcl
enable_backup_import = false
```

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'archive de la base de données (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et examinez son contenu.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Une restauration s'effectue sur un **nouveau site**, jamais par-dessus un site en cours d'exécution.
- `backup_file` est un chemin à l'intérieur du bucket de sauvegardes, et non un URI `gs://`.
- Un job créé à partir de `$SERVICE-db-export` ne sauvegarde que la base de données : une telle sauvegarde ne comporte pas d'archive de disque.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre le load balancer Gateway API derrière lequel Vikunja s'exécute déjà, le basculer vers votre propre domaine si vous en possédez un, et contrôler son IP statique.

**Ce que vous allez faire :** inspecter la Gateway, le certificat et la sonde de santé créés par la configuration de base · passer éventuellement à votre propre domaine · comprendre l'impact du renommage de l'IP statique.
**Durée :** 30 min · **Coût :** un Application Load Balancer externe global et une IP statique globale — déjà inclus dans la configuration de base · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_domain` | `true` | **No** | Déploie une ressource Kubernetes Ingress pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true (par ex., ['analytics.example.com']). |
| `reserve_static_ip` | `true` | Yes | Déploie une adresse IP externe statique globale pour le load balancer. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **No** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Vikunja : la configuration de base s'exécute déjà derrière la Gateway** (Tâche 1, étape 3), donc les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, puis soit basculez-la vers votre propre domaine (`application_domains = ["tasks.example.com"]`, puis un enregistrement `A` pointant vers l'IP de la Gateway), soit, dans la section *Pour aller plus loin*, désactivez-la.

#### Étape 2 — Appliquer {#step-2--apply-15}

Uniquement si vous avez défini un domaine : **Update** (attention : `enable_custom_domain` n'est pas sécurisé contre les mises à jour). La Gateway `$PREFIX-gateway`, HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors health_check_config (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"                  # 200
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep PublicURL                     # https://<a-b-c-d>.nip.io
```

#### Pour aller plus loin {#explore-further-16}

- **Confirmer qu'il n'y a pas d'autre porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que rien ne parvient au pod en contournant IAP ou Cloud Armor. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un véritable `LoadBalancer` doté de sa propre IP, les navigateurs accèdent à Vikunja en HTTP non chiffré, et `GKE_SERVICE_URL` (et par conséquent l'URL publique de Vikunja) s'adapte à la nouvelle adresse au prochain démarrage du pod. Non testé sur ce module.
- **Renommage de l'IP statique (non sécurisé contre les mises à jour) :** `static_ip_name = "lab-gke-ip"` réattribue la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour Vikunja.
- `network_tags` se trouve dans le groupe 6 de ce formulaire et ne modifie rien sur les nœuds Autopilot.

#### Points de vigilance {#watch-out-for-16}

- Modifier l'adresse publique déplace également l'URL publique de Vikunja. Les liens contenus dans les e-mails de rappel déjà envoyés et dans les applications mobiles configurées avec l'ancienne adresse pointeront vers cette dernière.
- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également l'adresse mais ne dispose d'aucun certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Il s'agit de la configuration de base. Si vous avez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP globale, un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la Tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`. Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le Lab 19) · trouver la règle associée au service backend de la Gateway · observer les sondes SQLi/XSS passer de 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5 à 10 min) · ** coût :** une règle Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration. IP autorisées pour l'accès privilégié (par ex. ['203.0.113.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre règle `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement : `enable_cloud_armor` n'est pas update-safe). La Gateway du socle est déjà active, la règle est donc associée à son service backend. Environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-17}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre du module est toujours associée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (section *Explore further* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de passerelle GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est détachée et supprimée. La Gateway reste en place, car `enable_custom_domain = true` fait partie du socle de Vikunja.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · ** coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle Administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique des périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide (par ex. ['10.0.0.0/16']). |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont journalisées mais non bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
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

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/health" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-18}

- Dans **IAM & Admin → Journaux d'audit** (IAM & Admin → Audit Logs), consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant d'activer `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit s'appliquent **à l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-18}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, politique de perturbation (disruption budget) et volumes :

   ```bash
   kubectl get sts,pods,hpa,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que le scaling est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la mise à l'échelle en dessous d'un réplica, donc `min_instance_count = 0` ne met pas l'application en veilleuse ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page de détails du déploiement ; une nouvelle image est construite et le StatefulSet remplace son pod unique (prévoyez une courte interruption). Vikunja exécute ses migrations de schéma au premier démarrage de la nouvelle version.

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image redéployée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, files-export, db-export (suspended), your cron jobs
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

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue de l'application elle-même plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --tail=200 | grep -i -E "database|error" | tail -5
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — à partir de `kubectl` ou de l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Vikunja's own log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="vikunja"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge (load balancer)** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** indique le taux de requêtes, la latence et la santé des backends, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types d'erreurs observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son statut en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture du statut échoue. Les anciennes versions considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande exacte `gcloud … --impersonate-service-account` pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique un **arrêt par la sonde (probe kill)**, et non un dépassement de mémoire (qui indique `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code HTTP 200 littéral au niveau du pod (Task 2, étape 3).
- **Vikunja journalise une erreur de base de données au démarrage ou `/health` échoue :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les Jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un Job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement de nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne rien faire en silence.
- **Pod en attente (Pending pod) :** les événements `kubectl describe pod` en indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez) ou `FailedScaleUp` (quota CPU du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code HTTP `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte pas d'information utile ; fiez-vous à la réponse HTTP transitant par l'équilibreur de charge (LB).
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un module socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modifier les paramètres ; lors des tests, la deuxième tentative a fonctionné dans les deux cas.
- **Échec du build ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes associé via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce qui a été créé par le module : la charge de travail et l'espace de noms Kubernetes, la base de données et son utilisateur, les secrets Secret Manager, les buckets GCS, les Jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs fonctionnels laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques associés) si vous avez restauré l'état du StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, vérifiez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Vikunja pour les tâches 3 à 6 {#vikunja-specific-notes-for-tasks-36}

- **Mise à niveau de Vikunja.** Éinglez `application_version` sur un tag de version (Lab 3). L'image est reconstruite sur ce tag et Vikunja migre son schéma au démarrage du nouveau pod. Effectuez d'abord une export (Lab 17) : une migration ne peut pas être annulée par un retour arrière (rollback) de l'image.
- **« Could not init file handler: storage validation failed … permission denied ».** Le PVC est monté avec les privilèges root : `stateful_fs_group` n'est pas `1000`, ou le StatefulSet est antérieur à ce paramètre (il s'applique uniquement à la création — remplacez le StatefulSet).
- **Une pièce jointe est répertoriée sur une tâche mais renvoie une erreur 500 au téléchargement.** Le fichier a été écrit à un emplacement qui n'a pas survécu au remplacement d'un pod — vérifiez que `VIKUNJA_FILES_BASEPATH` est `/data` et que le PVC est lié (Lab 7). Les pièces jointes téléversées pendant que le PVC était désactivé sont perdues.
- **« SSL is not enabled on the server ».** Le point d'entrée exigeait SSL sur la boucle locale (loopback) du proxy, ce qui ne se produit que si `DB_IP`/`DB_HOST` ne sont pas `127.0.0.1` — confirmez que le sidecar `cloud-sql-proxy` est présent.
- **Pas de shell dans le conteneur.** Utilisez `/bin/busybox <command>` ; si vous avez besoin de plus d'outils, attachez un conteneur de débogage éphémère (`kubectl debug -it "$SERVICE-0" -n "$NS" --image=busybox:1.37 --target="$APP"`).
- **Les liens de connexion pointent vers le mauvais hôte.** L'URL publique a changé (Lab 19) ; redémarrez le pod pour que le point d'entrée prenne en compte le nouveau `GKE_SERVICE_URL`.
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Vikunja et le PVC des pièces jointes — soit l'ensemble des utilisateurs, projets, tâches et fichiers — ainsi que le bucket de sauvegardes avec ses archives. Effectuez d'abord une sauvegarde (Lab 17) et copiez les deux archives hors du bucket si vous en avez besoin.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'UI. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour la découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service (SA) du créateur. Liaisons IAM. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants du runner. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour la découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai global du build. Définissez-le au moins sur le temps d'exécution propre du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré (inline). Intégré (inline) uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transféré par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non du démarrage du pod. Sur Autopilot, cette distinction importe : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transfère pas, donc la valeur par défaut propre à App_GKE s'applique - le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Épingler `application_version`, renommer ce que voient les opérateurs, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Comprendre pourquoi Vikunja s'exécute en tant que StatefulSet, le mettre à l'échelle avec le HPA et apprendre quels paramètres d'exécution prennent effet uniquement à la création |
| Lab 5 — Identity-Aware Proxy | Exiger une connexion Google devant Vikunja avec IAP, afin que seules les personnes désignées accèdent à sa page de connexion |
| Lab 6 — GKE Backend & Cluster | Configurer Vikunja par le biais de variables d'environnement et de secrets, isoler son espace de noms avec une NetworkPolicy et ajuster le minutage des arrêts et des déploiements progressifs |
| Lab 7 — StatefulSet / PVC | Inspecter le disque propre à chaque pod sur lequel résident les pièces jointes de Vikunja et **prouver** qu'une pièce jointe survit au remplacement d'un pod ; déplacer le calendrier d'exportation |
| Lab 8 — Resource Quota | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné de sorte que les mises à jour progressives fonctionnent toujours |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observability | Lire les sondes de Vikunja (ici `health_check_config` EST vivante), comprendre pourquoi le chemin de vivacité doit renour un littéral 200 pour la Gateway, et ajouter un test de disponibilité et une alerte |
| Lab 11 — Workload Automation | Ajouter vos propres Jobs après le job intégré `db-init` de Vikunja, ajouter un CronJob et un service complémentaire |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé (que Vikunja n'utilise pas pour les pièces jointes) et prouver que les fichiers qui s'y trouvent survit à un redémarrage |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Activer les paramètres Redis du module et constater que Vikunja ignore les variables qu'ils injectent |
| Lab 16 — Database Backend | Découvrir quels paramètres de base de données nomment réellement la base de données de Vikunja et exécuter une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Effectuer une sauvegarde de la base de données et du disque des pièces jointes à la demande, et voir comment le tout est restauré dans un nouveau site |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel Vikunja s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 21 — Cloud Armor & CDN | Attacher un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et voir ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls & Audit Logging | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
