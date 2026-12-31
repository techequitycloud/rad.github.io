---
title: "Plane sur GKE Autopilot — Guide du lab"
description: "Lab pratique : déployer Plane sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Plane_GKE.md @ 3ab7d334 sha256:22532541ef94 -->

# Plane sur GKE Autopilot — Guide du lab {#plane-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Plane_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 et 2) environ 45 à 60 minutes, la plus grande partie consistant à attendre le premier déploiement et le certificat du Gateway ; chaque lab de fonctionnalité prend 15 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

Plane est un outil de gestion de projets open-source : espaces de travail, projets, tickets, cycles et modules, accessibles via une interface web et une API REST. Le module **Plane sur GKE Autopilot** le déploie sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, adossé à Cloud SQL pour PostgreSQL 15 via un sidecar Cloud SQL Auth Proxy, avec un Gateway, un certificat géré par Google et un nom d'hôte `nip.io` en façade. Il s'agit d'une surcouche légère. Les éléments spécifiques à Plane proviennent de la configuration de l'application Plane partagée :

- une image personnalisée construite `FROM makeplane/plane-aio-community` (le tag `v1.5.3` lorsque `application_version` est `latest`). Il s'agit de l'image **tout-en-un** de Plane : un conteneur exécute les front-ends web, l'API Django avec Gunicorn, le serveur live, les workers Celery et Celery beat sous supervisord, avec Caddy en façade à l'écoute sur le port **80**. Le module ajoute un script de démarrage qui compose `DATABASE_URL`, `REDIS_URL` et `AMQP_URL` à partir des variables de la plateforme, définit l'URL publique de Plane à partir de la valeur `GKE_SERVICE_URL` résolue par la plateforme, et passe le relais au script `/app/start.sh` propre à l'image ;
- **RabbitMQ**, le broker Celery de Plane, en tant que service compagnon nommé `mq` (`rabbitmq:3.13-management-alpine`, 0,5 vCPU / 512 Mio, exactement un réplica), accessible à l'adresse `<service>-mq.<namespace>.svc.cluster.local:5672`. Il conserve ses files d'attente sur le disque temporaire du pod ;
- Redis, accessible via le serveur Redis exécuté par la machine virtuelle NFS partagée (Plane le lit en tant que `REDIS_URL`) ;
- deux jobs d'initialisation : `db-init` (crée le rôle et la base de données) et `migrate` (exécute les migrations Django de Plane jusqu'à leur terme, puis crée le premier administrateur d'instance) ;
- quatre secrets générés : le mot de passe initial de l'administrateur `admin@example.com`, la clé secrète Django `SECRET_KEY`, le secret du serveur live `LIVE_SERVER_SECRET_KEY` et le mot de passe RabbitMQ partagé par l'application et `mq`.

Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE. **Les transferts de fichiers sont désactivés par défaut**, de sorte que les pièces jointes et les images sont refusées tant que vous ne définissez pas `enable_file_uploads = true` (lab 5). Les tickets, projets et cycles fonctionnent sans eux.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de gestion de projet de Plane. C'est un lab multiple en un seul : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris en vous connectant en tant qu'administrateur d'instance de Plane. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté selon le groupe (lab 4 = groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploitation, observation, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objective (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Plane avec les valeurs par défaut, vous connecter en tant qu'administrateur d'instance et trouver toutes les ressources créées | 45–60 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et appliquer des libellés d'attribution des coûts sur toutes les ressources, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte / tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, épingler la version de Plane et comprendre quels champs d'identité sont immuables | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod, comprendre pourquoi plusieurs répliques de Plane dupliquent le planificateur, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, activer les transferts de fichiers et voir ce qui prime sur les valeurs du module | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service, le délai de grâce (grace period) et la stratégie de déploiement, et verrouiller l'espace de noms avec une NetworkPolicy sans couper Plane de RabbitMQ | 30 min | Non | Le service mesh nécessite ASM (indisponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Comprendre ce qu'un StatefulSet avec un disque par pod apporterait ou n'apporterait pas à Plane | 15 min | Non (en lecture seule) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Identifier quelles variables de sonde sont dynamiques (elles se trouvent dans le groupe 14) et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Lire la chaîne `db-init` → `migrate` et le service compagnon `mq`, et ajouter vos propres jobs, CronJob et service compagnon sans les perdre | 30 min | Faible (un pod supplémentaire) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Constatez que Plane n'écrit rien sur le partage NFS et pourquoi il doit tout de même rester monté | 15 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Lire le câblage du stockage, monter un bucket dans le pod avec GCS Fuse et ajuster les sondes de vivacité de ce groupe | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Trouver la base de données et les identifiants de Plane, ajouter des alias de variables d'environnement et exécuter une rotation automatique des mots de passe de bout en bout | 30 min | Faible | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir quel fichier lit une restauration | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter le Gateway, le certificat HTTPS `nip.io` et l'IP statique derrière lesquels s'exécute la base de référence, puis la migrer vers votre propre domaine | 40 min | Oui (équilibreur de charge global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en façade de Plane avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Attacher un WAF Cloud Armor, et voir d'où vient la valeur `REDIS_URL` de Plane et ce que fait `redis_auth` sur celle-ci | 35 min | Oui (politique Armor) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement des audits du projet ; lire un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Yes (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Plane depuis la plateforme RAD, vous connecter en tant qu'administrateur de l'instance et localiser toutes les ressources qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant la charge de travail déployée, le job, le bucket, le secret ou la règle correspondants.
- Identifier les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Redis/NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que le `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Les droits IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de l'agent de déploiement RAD. Un projet créé pour vous par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Toute autre saisie — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont compris dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="plane"              # application_name (Group 3) — change if you chose another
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

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; relancez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été rédigés pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la tâche 1 définit également `LB_IP` sur cette valeur.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable sans risque ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ signalé comme modifiable sans risque (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **ne comportant pas** ce repère affiche un avertissement avant sa modification, car le changement risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec un message d'erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifiez en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *À surveiller* (*Watch out for*) de chaque lab). Un apply réussi (vert) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod Plane (2 vCPU / 4 Gio) doté d'un HPA dont le minimum et le maximum sont tous deux fixés à 1 (chaque pod exécutant le planificateur de tâches de Plane, la valeur par défaut est d'un pod) ; un Deployment avec la stratégie de mise à jour `Recreate` (en raison du montage NFS sur `/mnt/nfs`) ; un conteneur secondaire (sidecar) Cloud SQL Auth Proxy, permettant à Plane d'accéder à PostgreSQL sur `127.0.0.1` ; le Deployment et le Service RabbitMQ `mq` ; une Gateway avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les trois secrets de Plane et le mot de passe de la base de données dans Secret Manager ; le bucket `gcs-<service>-storage` (créé, non monté) et le composant `gcs-<service>-backups` du socle ; un CronJob nocturne d'export de base de données ; et `REDIS_URL` pointant vers le serveur Redis de la machine virtuelle NFS.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Plane (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel (**Conversational Assistant**) si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Si un déploiement de Plane s'exécute déjà sur le même tenant dans ce projet — y compris la variante Cloud Run, qui partage les noms du tenant —, attribuez à `tenant_id` une valeur distincte et mettez à jour `TENANT` dans vos variables d'environnement. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet apporté, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Plane avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : les composants `nfs-setup` et `db-create` du socle, suivis de `db-init` et `migrate` de Plane. Elle crée le Deployment Plane, le Deployment `mq` et la Gateway. La sonde de vivacité (startup probe) laisse environ cinq minutes et demie au conteneur tout-en-un pour répondre à `/health`. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

   > Les deux jobs Plane disposent de `execute_on_apply = true`, de sorte que Terraform patiente jusqu'à leur terme et ne crée le Deployment Plane qu'une fois `migrate` terminé.

3. Lorsque le déploiement indique un succès, relancez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis répertoriez le contenu de l'espace de noms et recherchez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   Attendez-vous à voir `deploy/$SERVICE` (pod 2/2) et `deploy/$SERVICE-mq`, des Services pour les deux, les Jobs `…-db-init` et `…-migrate` terminés, ainsi que le CronJob d'export. La Gateway constitue l'unique point d'entrée public : lorsqu'elle est activée, le Service Plane est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`. Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant d'effectuer le moindre diagnostic.

Paramètres du groupe 1 (affichés dans le formulaire, configurés au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée en repli lorsque la découverte réseau ne parvient pas à déterminer la région. |
| `project_id` | *(obligatoire)* | **Non** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Vous devez accorder le rôle Propriétaire (Owner) au compte de service de l'agent du projet GCP RAD lors d'un déploiement dans un projet externe. (par exemple, 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple prod, dev, t1) — la limite est fixée par la contrainte de 128 caractères (ou 30 caractères pour l'ID du compte de service) de GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Plane fonctionne via la passerelle (Gateway). `/health` est le chemin de la sonde et donc le test de disponibilité (readiness) de la passerelle, qui attend un 200 littéral :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"     # the probe path
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"           # expect 200
   ```

   L'historique précédent montre que `/` renvoie **200**.

2. Vérifiez avec quels paramètres Plane s'exécute réellement. La spécification du pod contient les valeurs de la plateforme ; le script de démarrage en réécrit certaines, lisez donc également le processus en cours d'exécution :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo WEB_URL=$WEB_URL; echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST; echo REDIS_HOST=$REDIS_HOST NFS=$NFS_SERVER_IP; echo RABBITMQ_HOST=$RABBITMQ_HOST'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     "tr '\0' '\n' < /proc/1/environ | grep -E '^(WEB_URL|DOMAIN_NAME|REDIS_URL)=|^AMQP_URL=amqp://plane:' | sed 's#plane:[^@]*@#plane:***@#'"
   ```

   Attendu, lu dans le code : dans la spécification du pod, `WEB_URL` est l'adresse au sein du cluster `http://<service>.<namespace>.svc.cluster.local` tandis que `GKE_SERVICE_URL` est `https://<ip-with-dashes>.nip.io` ; `DB_HOST=127.0.0.1` (le sidecar proxy) ; `REDIS_HOST` égal à `NFS_SERVER_IP` ; `RABBITMQ_HOST=<service>-mq.<namespace>.svc.cluster.local`. Dans le processus en cours d'exécution, `WEB_URL` et `DOMAIN_NAME` suivent `GKE_SERVICE_URL` (une découverte précédente), `REDIS_URL` est `redis://<NFS VM IP>:6379`, et `AMQP_URL` pointe vers le service `mq`, vhost `plane`. `kubectl exec` sur `$WL` (le déploiement) sélectionne l'un de ses pods pour vous.

3. **Connectez-vous en tant qu'administrateur d'instance.** Le job `migrate` crée l'administrateur d'instance `admin@example.com` avec un mot de passe généré avant que le déploiement de Plane ne soit créé. Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL/god-mode/` dans un navigateur (le panneau d'administration d'instance de Plane) et connectez-vous avec ce mot de passe. Ouvrez ensuite `$URL/`, connectez-vous avec le même compte, puis créez un espace de travail (workspace) et un projet comportant un ticket. Vous pourrez ensuite modifier le mot de passe dans Plane.

   Le module applique un correctif au proxy de Plane afin que `/god-mode` sans la barre oblique de fin redirige (308) vers `/god-mode/`. L'historique précédent n'inclut pas cette connexion ; il est lu à partir du code.

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~plane" --format="value(name)"
   # the DB password plus …-plane-key, …-plane-live-key, …-plane-rabbitmq-password and …-plane-admin-password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get deploy,svc -n "$NS" | grep -- "-mq"
   ```

   **Ne faites pas pivoter le secret `…-plane-key`** à la légère : il s'agit de la clé secrète Django de Plane (`SECRET_KEY`) ; une nouvelle clé déconnecte tous les utilisateurs.

5. **Imports (Uploads).** Essayez de joindre un fichier à votre ticket. Attendez-vous à ce que cela échoue : le client S3 ne dispose d'aucun identifiant accepté par GCS (Vue d'ensemble). Le lab 5 montre comment les fournir.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un déploiement et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte/de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant se voir accorder l'accès au projet Google Cloud et aux alertes de surveillance. (ex. : ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Paires clé-valeur de libellés appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le déploiement, les objets de compte de service et les buckets. Rien n'est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "Plane"
```

Attendu : les deux libellés présents sur les trois éléments ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord nommé d'après `display_name` (`Plane - Document Management System …`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Surveillance → Tableaux de bord** (**Monitoring → Dashboards**) et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent comporter des clés et des valeurs en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressources GCP qui le rejette.
- `support_users` sert uniquement à l'envoi d'alertes. L'accès à l'application est contrôlé par IAP (Lab 20) et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de Plane sans perturber aucun nom de ressource, épingler la version release de Plane à partir de laquelle l'image est construite, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · épingler `application_version` et retracer le build et le déploiement · comprendre pourquoi `application_name` est fixe.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** Le paramètre `support_users` du lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"plane"` | **Non** | Identifiant interne de l'application. Doit être en minuscules, commencer par une lettre et ne contenir aucun espace. (ex. : 'plane', 'plane-prod') |
| `display_name` | `"Plane - Project Management"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme. (ex. : 'Plane PM') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Plane - Open-source project management tool') |
| `application_version` | `"v1.5.3"` | Oui | Version release de Plane à exécuter, sous la forme d'un tag exact de son image. 'latest' désigne la version testée 'v1.5.3', de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que 'stable' suit chaque nouvelle release sans test et n'est pas recommandé. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `display_name` nomme le tableau de bord de surveillance du déploiement ; `description` est enregistré sur la charge de travail. `application_display_name` et `application_description` (Annexe) ne sont pas transmis et ne modifient rien.
- `application_version` choisit la release de Plane. La configuration de Plane la transmet au Dockerfile en tant qu'argument de build `APPLICATION_VERSION`, que la ligne `FROM` utilise : `makeplane/plane-aio-community:<version>`. La valeur par défaut est `v1.5.3`, et `latest` est également converti en `v1.5.3`, une release exacte. C'est également le tag de l'image, et toute modification déclenche un build et un déploiement.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Plane GKE (lab)"               # shows up in the dashboard title
description         = "Plane GKE lab walkthrough"
application_version = "<a Plane release tag>"         # an exact tag published for plane-aio-community
```

Choisissez un tag qui existe sur Docker Hub pour `makeplane/plane-aio-community` ; la valeur par défaut `v1.5.3` est la version testée.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le tableau de bord est mis à jour sur place ; le changement de version exécute un build Cloud Build et remplace le pod Plane (avec `Recreate`, l'ancien pod s'arrête d'abord). ~8–12 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Plane GKE (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/plane:<your tag>
```

L'étape `FROM` du journal de build (Cloud Build → History) nomme `makeplane/plane-aio-community:<your tag>`. Les images personnalisées sont récupérées avec `imagePullPolicy: Always`, si bien qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource, y compris le bucket de stockage, les secrets et le service `mq`.
- Le tag mobile `stable` peut toujours être défini manuellement, mais n'importe quel nouveau build peut alors récupérer une version plus récente de Plane, dont les migrations s'exécutent ensuite sur votre base de données. Effectuez une sauvegarde (Lab 17) avant toute modification de version, et conservez une release exacte pour tout ce qui vous importe. La stratégie `Recreate` entraîne également une courte interruption de service lors de chaque déploiement.

#### Rétablir {#revert-1}

```hcl
display_name        = "Plane - Project Management"
description         = "Plane - Open-source project management tool (Jira/Linear alternative) for issues, cycles, modules and roadmaps"
application_version = "v1.5.3"     # the default, an exact release
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod Plane, comprendre pourquoi plusieurs réplicas de Plane dupliquent leur planificateur, et apprendre quels paramètres d'exécution ne s'appliquent qu'à la création de la charge de travail.

**Vous allez :** lire le HPA et la taille réelle du pod · modifier la taille du pod et observer son remplacement · allonger le délai d'expiration (timeout) de l'équilibreur de charge · voir le plan refuser un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous fassiez un retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Défini sur true pour déployer l'infrastructure de l'application. Lorsque défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (Vertical Pod Autoscaling ou VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définissez-le sur 1 ou plus pour garantir la disponibilité permanente de Plane. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coût. Doit être >= min_instance_count. Par défaut 1 : chaque conteneur exécute le planificateur de tâches (beat) de Plane, donc avec plusieurs conteneurs, chaque tâche périodique s'exécute une fois par conteneur. Ne l'augmentez que si vous l'acceptez. (par ex., 1) |
| `timeout_seconds` | `300` | Oui | Délai d'expiration (timeout) des requêtes en secondes (0-3600). (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy dans le pod GKE, permettant des connexions sécurisées par socket Unix vers Cloud SQL. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU pour chaque instance de conteneur. (par ex., '2000m' = 2 vCPU) |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire pour chaque instance de conteneur. (par ex., '4Gi') |
| `container_port` | `80` | Oui | Port TCP sur lequel le proxy inverse interne de Plane (Caddy) écoute à l'intérieur du conteneur tout-en-un. Par défaut à 80. |
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget pour garantir une disponibilité minimale des pods lors de la maintenance des nœuds. |
| `pdb_min_available` | `1` | Oui | Nombre minimal de pods qui doivent rester disponibles pendant les perturbations. Utilisé uniquement lorsque enable_pod_disruption_budget est défini sur true. (par ex., 1) |

**Notes spécifiques au module.** Sur ce module, `cpu_limit` et `memory_limit` sont les paramètres de taille en direct ; ils atteignent le pod par le biais de la configuration de Plane, et la variable de liaison de la plateforme `container_resources` du socle est ignorée. `container_port` doit rester `80`, là où Caddy écoute. `enable_pod_disruption_budget` crée un PodDisruptionBudget (`<PREFIX>-pdb`) exigeant `pdb_min_available` pods lors des perturbations volontaires ; le socle le crée uniquement lorsque `max_instance_count` est supérieur à 1, et non avec la valeur par défaut de 1. La taille du Deployment `mq` et son réplica unique sont figés dans le wrapper.

**Plus d'un pod Plane duplique le planificateur, la valeur par défaut est donc un (`max_instance_count = 1`).** Chaque pod Plane exécute ses propres workers Celery **ainsi que son propre Celery beat**. Les sessions et les données sont partagées (PostgreSQL), et tous les pods partagent le même broker `mq`, donc des workers supplémentaires ne posent pas de problème — mais d'après le code, chaque pod supplémentaire envoie également chaque tâche périodique à nouveau (une mesure précédente a compté un `stack_email_notification` toutes les cinq minutes avec un seul pod). Avec un plafond plus élevé, le HPA ajoute des pods sous charge CPU, ce qui se produirait donc sans qu'aucun paramètre ne soit modifié. Non mesuré. N'augmentez `max_instance_count` que si vous acceptez cela (les notifications en double sont le symptôme probable).

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
max_instance_count = 1          # the default — one Plane pod: one scheduler
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"    # the pod is replaced with this size (see Verify)
memory_limit       = "6Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place ; la règle de backend de la Gateway prend en compte le délai d'expiration. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600

# The size of the running pod
kubectl get "$WL" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.template.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.template.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique un maximum de 1 et le délai d'expiration est de 600. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-1}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Avec `min_instance_count = 1`, l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un déploiement en cours d'exécution : apply réussi, aucun diff, aucun changement.
- `enable_cloudsql_volume` doit rester `true` : il s'agit du sidecar proxy par lequel Plane accède à la base de données (`DB_HOST=127.0.0.1`).
- Avec la stratégie `Recreate` (montage NFS), un rollout arrête chaque pod avant d'en démarrer de nouveaux, de sorte qu'un PodDisruptionBudget protège contre le drainage des nœuds, mais pas contre vos propres rollouts.
- Sur Autopilot, vous payez pour les **requêtes (requests)**. Ne pas définir de requêtes les rend égales aux limites.

#### Rétablir {#revert-2}

```hcl
max_instance_count = 1          # the default
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "4Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre la configuration et les secrets au pod en toute sécurité — valeurs en clair en tant que variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton (token) se transformer en un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application Plane sous forme de paires clé-valeur. (par ex., &#123;LOG_LEVEL='INFO', WEB_API_CORS_ALLOW_ORIGINS='*'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. (par ex., &#123;OPENAI_API_KEY='my-openai-key'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps en secondes à attendre après la création d'un secret avant de continuer. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. (par ex., '2592000s' pour 30 jours) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<ip-with-dashes>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<ip-with-dashes>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Plane ignore les variables `LAB_*` ; elles illustrent uniquement le mécanisme. Une valeur que vous définissez dans `environment_variables` remplace la propre valeur de la configuration de Plane pour le même nom — à une exception près : le script de démarrage réinitialise `WEB_URL`, `CORS_ALLOWED_ORIGINS` et `DOMAIN_NAME` à partir de `GKE_SERVICE_URL` à chaque démarrage, donc définir ces valeurs ici n'a aucun effet. `DATABASE_URL`, `REDIS_URL` et `AMQP_URL` définis ici sont utilisés tels quels (le script compose chacun d'eux uniquement lorsqu'il n'est pas défini).

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-2}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, donc en ~1 à 2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double underscore (`LAB__KEY`) et observez le rejet par la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il programme uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Uploads: letting people attach files {#uploads-letting-people-attach-files}

Les transferts de fichiers (uploads) sont désactivés par défaut. Essayez d'abord de joindre un fichier à un ticket : Plane signale une erreur. Définissez ensuite

```hcl
enable_file_uploads = true
```

et appliquez. Le module crée un compte de service (`plane-files-…`) et une clé de stockage pour celui-ci. Ce compte peut utiliser le bucket `gcs-$SERVICE-storage` et rien d'autre. Joignez à nouveau le fichier et consultez-le dans le bucket :

```bash
gcloud storage ls "gs://gcs-$SERVICE-storage/**" --project="$PROJECT"
gcloud storage hmac list --project="$PROJECT" --format="value(serviceAccountEmail,state)"
```

**La clé n'expire pas.** Elle réside dans Secret Manager et dans l'état (state) du déploiement. Pour la remplacer, désactivez le paramètre, appliquez, réactivez-le et appliquez ; les fichiers ne peuvent pas être ouverts entre-temps.

#### Rétablir {#revert-3}

```hcl
enable_file_uploads          = false
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée au sein du cluster et dont elle se met à jour, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** basculer l'affinité de session · définir le délai de grâce et le délai d'expiration de la mise à jour · activer la segmentation réseau et prouver que Plane dessert toujours ses clients et accède toujours à sa base de données, à Redis et à RabbitMQ.
**Temps :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le maillage de services nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les plages CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Active l'injection du maillage de services Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). |
| `termination_grace_period_seconds` | `60` | Yes | Nombre de secondes pendant lesquelles Kubernetes attend après un SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. (par ex. 60) |
| `enable_network_segmentation` | `false` | **No** | Active les objets NetworkPolicy de Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod. |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. (par ex. 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour les ressources de déploiement. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session : 'ClientIP' pour acheminer les requêtes d'un même client vers le même pod, ou 'None' pour une répartition de type Round Robin. |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes pendant lesquelles Terraform attend que la mise à jour Kubernetes se termine. (par ex. 1800) |
| `deployment_strategy` | `null` | **No** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (sans interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour en place, une NetworkPolicy est créée et la modification du modèle de pod déclenche une mise à jour. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# one port to 80, sessionAffinity None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                    # 200 through the Gateway
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,socket; s=socket.create_connection((os.environ['REDIS_HOST'],int(os.environ['REDIS_PORT'])),5); print('redis reachable')"
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,socket; s=socket.create_connection((os.environ['RABBITMQ_HOST'],5672),5); print('rabbitmq reachable')"
```

La NetworkPolicy autorise explicitement l'équilibreur de charge et les plages de sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 conserve l'adresse IP du client), le DNS, HTTPS vers les API Google, l'accès sortant vers l'adresse IP privée réelle de Cloud SQL et vers l'hôte Redis, ainsi que tout le trafic entre les pods de l'espace de noms — ce qui permet à Plane et à `mq` de continuer à communiquer. L'exécution de `python3` à l'intérieur du conteneur de Plane suppose que le Python de l'image (l'API de Plane est en Django) se trouve dans le PATH ; cela n'a pas été vérifié pour ce guide.

#### Pour aller plus loin {#explore-further-3}

- `deployment_strategy` est transmis au socle depuis le 18/11/2026 (la référence de base lui est antérieure). Définir `"RollingUpdate"` fait en sorte que deux pods Plane se chevauchent lors d'une mise à jour — deux planificateurs pendant un court instant (Lab 4). La valeur déduite `Recreate` évite cela.
- `service_type` n'a d'importance que lorsque la passerelle (Gateway) est désactivée (Lab 19) : tant que la passerelle est active, le Service est `ClusterIP` peu importe ce que vous définissez. Un `kubectl port-forward` permet d'atteindre Plane, mais le `WEB_URL` de Plane indique toujours l'adresse de la passerelle ; utilisez-la donc pour l'API ou une sonde de santé, et non pour vous connecter.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google, l'équilibreur de charge et l'espace de noms lui-même ; tout le reste (un serveur SMTP sur le port 587, une cible de webhook sur un port autre que 443, un autre espace de noms) est bloqué.
- `extra_service_ports` est déclaré sur ce module mais **n'est pas transmis**, il ne modifie donc rien ici.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors du apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Comprendre ce que le passage de Plane à un StatefulSet doté d'un disque par pod lui apporterait ou non, avant d'y consacrer un disque.

**Vous allez :** découvrir où réside réellement l'état de Plane · comprendre pourquoi le chemin de monté par défaut aboutirait à un disque dans lequel rien n'écrit · lire les vérifications de sécurité du plan par rapport au type de charge de travail.
**Temps :** 15 min · **Coût :** aucun (en lecture seule) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active la réclamation de volume persistant (Persistent Volume Claim) pour le StatefulSet. Utilisé uniquement lorsque workload_type est défini sur 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est à true. (par ex. '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur de chaque pod où le PVC par pod est monté. (par ex. '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Laissez à null pour utiliser la classe par défaut du cluster. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Crée un service sans tête (headless service) pour le StatefulSet afin de permettre des identités réseau stables. |
| `stateful_pod_management_policy` | `null` | Yes | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. Utilisez 'OrderedReady' pour démarrer et arrêter les pods de manière séquentielle. Utilisez 'Parallel' pour démarrer tous les pods simultanément. Vaut par défaut 'OrderedReady' lorsqu'il est mis à null. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour remplacer automatiquement les pods un par un. Utilisez 'OnDelete' pour mettre à jour les pods uniquement lorsqu'ils sont supprimés manuellement. Vaut par défaut 'RollingUpdate' lorsqu'il est mis à null. |
| `stateful_fs_group` | `0` | Yes | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Kubernetes appliquera un chown sur le point de montage du PVC vers ce GID lors de l'attachement. Définissez sur 0 pour laisser fsGroup non défini. |

**Plane n'a rien à stocker sur un disque par pod.** Son état durable se trouve dans PostgreSQL (espaces de travail, projets, tickets) et, une fois les téléversements configurés (Lab 5), dans le compartiment `storage` via S3. Le broker `mq` s'exécute dans son propre Deployment, et non dans le pod Plane ; par conséquent, un disque sur la charge de travail Plane ne rendrait pas non plus les files d'attente durables. De plus, `stateful_pvc_mount_path` a pour valeur par défaut `/data`, qui n'est pas un chemin valide pour Plane : avec ce réglage, un StatefulSet provisionnerait et monterait un disque dans lequel absolument rien n'écrit. La description que fait le module lui-même de `stateful_pvc_enabled` ne formule aucune revendication spécifique à Plane. Une exécution précédente utilisait le Deployment par défaut.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à appliquer. Lisez ce que le pod écrit localement :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h / /mnt/nfs; ls /data 2>/dev/null || echo "no /data"'
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.volumes[*]}{.name}{"\n"}{end}'
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Aucune mise à jour.

#### Étape 3 — Vérifier {#step-3--verify-5}

Résultat attendu : `/` est la superposition (overlay) du conteneur, `/mnt/nfs` le partage NFS (vide, Lab 13), pas de `/data`, et des volumes pour le partage NFS, les secrets synchronisés et la socket du proxy — aucun disque persistant. La conversion en StatefulSet et les vérifications des PVC font partie du code du socle, vérifié sur App_GKE.

#### Pour aller plus loin {#explore-further-4}

- **Lire les vérifications sans les appliquer :** `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` entraîne l'échec du plan, et `stateful_pvc_mount_path = "/mnt/nfs"` avec NFS activé le fait également échouer (deux volumes sur un même chemin).
- **Ce qu'un StatefulSet coûterait à Plane.** Basculer `workload_type` détruit le Deployment et crée un StatefulSet (entraînant une courte interruption), et chaque réplica obtient son propre disque, conservé même lorsque vous passez l'échelle à zéro — le tout pour aucune donnée que Plane n'y conserve.

#### Points de vigilance {#watch-out-for-5}

- Si vous essayez tout de même, configurez `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) : la classe SSD par défaut consomme le quota régional réduit `SSD_TOTAL_GB`, et la suppression du StatefulSet **ne** supprime **pas** le PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur) ; exécutez à nouveau **Update** sans modifier les paramètres.

#### Rétablir {#revert-5}

Rien à annuler.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajoutez une surveillance synthétique et basée sur des métriques, et apprenez quels paramètres de sonde de ce groupe sont sans effet sur ce module.

**Vous allez :** créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une règle d'alerte personnalisée · constater que `startup_probe_config` et `health_check_config` ne modifient rien ici.
**Durée :** 20 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs.** Sur ce module, les sondes du pod et la vérification de santé de la Gateway qui les reflète proviennent de `liveness_probe` et `startup_probe` via la configuration Plane — et sur ce module, ces deux variables sont rattachées au **Groupe 14** (Cloud Storage) dans le formulaire, et non à ce groupe ; vous les trouverez donc dans le Lab 14. `startup_probe_config` et `health_check_config` dans ce groupe ne sont **pas utilisées**, quelles que soient leurs descriptions ; les modifier applique le vert et ne change rien.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/health"         # the probe path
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

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour (Update)**. Un test de disponibilité et une règle d'alerte sont créés ; pas de redéploiement (rollout). ~3–5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <ip-with-dashes>.nip.io   /health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-5}

- Définissez `health_check_config = { enabled = true, path = "/nope" }` et appliquez : les sondes du pod et la `HealthCheckPolicy` restent sur `/health` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}'`).
  Remettez-les en place ensuite.

#### Points de vigilance {#watch-out-for-6}

- Un test de disponibilité n'est créé que lorsque l'point de terminaison possède un hôte public stable ; la Gateway de référence configurée avec `enable_custom_domain = true` remplit cette condition.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée.
- `/health` prouve que Caddy et l'API répondent, mais pas que Celery beat ou `mq` fonctionnent ; les lignes de journal du planificateur (Tâche 4) en apportent la preuve.

#### Rétablir {#revert-6}

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Lisez la chaîne `db-init` → `migrate` et le service complémentaire (sibling) `mq` fournis par le module, et ajoutez vos propres jobs, un CronJob et un service complémentaire sans les perdre.

**Vous allez :** lire les jobs par défaut et le service du broker ; enchaîner un job à la suite de ces derniers ; ajouter un CronJob et l'exécuter à la demande ; ajouter un service complémentaire `nginx` à côté de `mq`.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation (par exemple, configuration de la base de données). Plane exécute ses propres migrations au démarrage ; utilisez cette option pour des tâches supplémentaires. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut est false ici. Par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Liste des CronJobs à déployer. |
| `additional_services` | `[]` | **Non** | Liste des services Kubernetes supplémentaires à déployer aux côtés de Plane. La suppression d'une entrée associée à un volume persistant (persistent_volume) supprime ce disque ainsi que ses données. |

**Ce que le module exécute par défaut.**

- `db-init` — image `postgres:15-alpine`, script `db-init.sh` de la configuration Plane. Il crée le rôle ou réinitialise son mot de passe avec le secret actuel, accorde le rôle à `postgres`, crée ou réattribue la base de données, et accorde les privilèges sur le schéma `public`. Son piège (trap) `EXIT` demande au conteneur secondaire (sidecar) proxy de s'arrêter (avec nouvelles tentatives), de sorte que le Job atteint le statut `Complete`.
- `migrate` — l'image propre de Plane, `/platform-entrypoint.sh migrate-only`, 1 vCPU / 1 Go, `depends_on_jobs = ["db-init"]`, exécutant le système de migration Django de Plane jusqu'à son terme, puis créant le premier administrateur d'instance s'il n'en existe aucun.
- `mq` — non pas un job, mais une entrée `additional_services` : RabbitMQ, un réplica, port 5672, son mot de passe provenant du secret RabbitMQ de Plane. **Vos `additional_services` sont ajoutés après ce dernier**, de sorte que le passage d'une liste ne supprime pas `mq`.

**Les jobs que vous transmettez s'exécutent en parallèle des deux éléments par défaut.** Le socle (foundation) fusionne les jobs par leur nom, de sorte qu'un job nommé `db-init` ou `migrate` remplace celui intégré. Un job `migrate` qui vous est propre nécessite également `secret_env_vars = { ADMIN_PASSWORD = "<admin_password_secret>" }`, sous peine de ne pas pouvoir créer le premier administrateur. Ne transmettez que votre propre job, comme indiqué ci-dessous. Sur GKE, `depends_on_jobs` ordonne la création du job ; seul `execute_on_apply = true` sur le prédécesseur oblige Terraform à attendre qu'il soit terminé.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
initialization_jobs = [
  {
    name            = "lab-after-migrate"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo after migrate"]
    depends_on_jobs = ["migrate"]
    needs_db        = false           # no Cloud SQL proxy / DB env needed
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -s -o /dev/null -w 'plane answered %{http_code}' http://<service>.<namespace>.svc.cluster.local/health"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

Insérez vos valeurs `$SERVICE` et `$NS` dans l'URL du CronJob.

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour (Update)**. Nouveaux Jobs, un CronJob, un déploiement et un service pour `nginx`, ainsi qu'un redéploiement (rollout) du pod Plane (qui gagne `NGINX_URL`). ~8–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
kubectl logs -n "$NS" job/"$SERVICE"-migrate --all-containers | grep -i "migrate-only"
kubectl get deploy,svc -n "$NS" | grep -E -- "-mq|-nginx"                # both siblings

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # plane answered 200

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
```

Attendu : `db-init`, `migrate` et `lab-after-migrate` se terminent tous, le journal `migrate` commençant par la ligne `migrate-only mode` du module ; `mq` toujours présent aux côtés de `nginx`. L'enregistrement précédent montre la chaîne par défaut s'achevant sur la configuration de référence ; le troisième job et les services complémentaires sont les vôtres.

#### Pour aller plus loin {#explore-further-6}

- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle provoque l'échec de la planification (plan) en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.
- `kubectl get deploy "$SERVICE-mq" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env}'` montre que `RABBITMQ_DEFAULT_PASS` provient d'un Secret et non d'une valeur littérale.

#### Points de vigilance {#watch-out-for-7}

- **Un job nommé `db-init` ou `migrate` dans `initialization_jobs` remplace celui intégré** (voir ci-dessus).
- Le broker `mq` conserve ses files d'attente sur le disque temporaire du pod : un redémarrage de `mq` entraîne la perte des tâches en file d'attente (le fichier README du module répertorie les files d'attente durables comme une tâche future - TODO).
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les Jobs terminés tranquilles.
- Supprimez les Jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-7}

```hcl
initialization_jobs = []      # the two default jobs stay
cron_jobs           = []
additional_services = []      # mq stays: it is the module's own
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce que cette fonctionnalité bloque ou non, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Ce que vous allez faire :** activer Binary Authorization et consulter le paramètre du cluster ainsi que la stratégie du projet · constater que la stratégie par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer le déclencheur Cloud Build automatisé pour la CI/CD. |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée. (par ex. 'https://github.com/username/repo') |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. (par ex. '12345678') |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. |
| `enable_cloud_deploy` | `false` | **Non** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la stratégie par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque le cluster les vérifie et que la stratégie du projet exige des attestation (attestations). Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update** (le formulaire met en garde : non modifiable sans risque). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La stratégie du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la stratégie par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la stratégie du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-7}

- Une stratégie qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor (attestateur) de la stratégie, retours arrière compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas également signée. N'essayez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-8}

- La stratégie Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan (plan) — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-8}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Constater que Plane n'écrit rien dans le partage NFS, et comprendre pourquoi le partage doit tout de même rester monté.

**Ce que vous allez faire :** lister le partage vide · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · lire la garde de plan (plan guard) qui lie Redis au NFS.
**Temps :** 15 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. Requis lorsque enable_redis est vrai (true) sans redis_host externe. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est vrai (true). (par ex. '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (par ex. 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la machine virtuelle GCE NFS intégrée (inline). (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Pourquoi Plane utilise-t-il le NFS.** Plane ne stocke rien sur le partage : ses données se trouvent dans PostgreSQL et (une fois les téléversements configurés) dans le bucket `storage`. `enable_nfs` est activé car la machine virtuelle NFS exécute également le serveur Redis utilisé par Plane : `REDIS_HOST` nomme `NFS_SERVER_IP`. Une exécution précédente a montré que `/mnt/nfs` était monté (nfs4) et contenait **zéro** fichier, et a été conservé précisément pour cette raison. Un partage vide est ici attendu, ce n'est pas un gaspillage. `nfs_instance_name` et `nfs_instance_base_name` sélectionnent le serveur NFS ; laissez ces deux paramètres sur leurs valeurs par défaut sur un socle `Services_GCP`. Le NFS étant monté, le socle déduit la stratégie de déploiement `Recreate` (Lab 6).

#### Étape 1 — Configurer {#step-1--configure-9}

Rien à appliquer. Lisez le partage et le câblage Redis :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /mnt/nfs; ls -A /mnt/nfs | wc -l'
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # same IP
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" \
  --format="table(name,status,networkInterfaces[0].networkIP)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                          # Recreate
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Aucune mise à jour.

#### Étape 3 — Vérifier {#step-3--verify-9}

Attendu : un système de fichiers NFS à `/mnt/nfs` vide (ou presque) ; `REDIS_HOST` égal à `NFS_SERVER_IP` et à l'IP interne de la machine virtuelle NFS ; `Recreate`. Le montage et la découverte NFS font partie du code du socle, vérifiés sur Odoo_GKE ; le partage vide et l'égalité des IP correspondent à ce que montre l'historique précédent.

#### Pour aller plus loin {#explore-further-8}

- **La garde de plan (plan guard).** `enable_redis = true` sans `redis_host` et avec `enable_nfs = false` fait échouer le plan **uniquement lorsqu'aucun serveur NFS n'est détectable** ; si un serveur NFS `Services_GCP` est présent, le plan réussit. Pointez `redis_host` vers une instance Memorystore avant d'envisager de désactiver le NFS.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs` pour "récupérer" le partage vide** tant que Redis dépend de la machine virtuelle NFS.
- Si vous montez le partage ailleurs (`nfs_mount_path`), rien dans Plane n'en tient compte ; cela ne concerne que vos propres outils.

#### Rétablir {#revert-9}

Rien à annuler.

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** lire le câblage de stockage utilisé par le client S3 de Plane, ajouter un bucket et un point de montage GCS FUSE, et ajuster les sondes de santé (que ce module place dans ce groupe), qui pilotent également la vérification de santé de la Gateway.

**Vous allez :** lire les paramètres du bucket de stockage et S3 · ajouter un bucket `assets` et le monter · écrire depuis le pod et le retrouver dans le bucket · allonger la sonde de démarrage et la relire.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Contrôle si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à créer. |
| `gcs_volumes` | `[]` | **Non** | Points de montage de volume GCS FUSE via le pilote CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur Vrai, crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur Vrai, active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur Vrai, supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (par ex. 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage pour Plane. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité pour Plane. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Où vont les fichiers de Plane.** Plane stocke les pièces jointes par l'intermédiaire de son client S3 :
`AWS_S3_BUCKET_NAME = gcs-<service>-storage`, `AWS_S3_ENDPOINT_URL =
https://storage.googleapis.com`. Le module crée ce bucket (`public_access_prevention =
"inherited"`, `force_destroy = true`) mais ne le monte pas, et les envois échouent tant que vous ne fournissez pas d'identifiants S3 (Lab 5). La configuration de Plane ne fournit **aucun** montage GCS propre, de sorte qu'une liste `gcs_volumes` ajoute des montages sans en supprimer aucun.

**`liveness_probe` et `startup_probe` sont les paramètres des sondes de santé, et ils se trouvent dans ce grupo.**
Ils atteignent le pod via la configuration de Plane, et le socle met en miroir `liveness_probe` dans le `HealthCheckPolicy` de la Gateway, qui attend un code 200 explicite. Les deux utilisent HTTP par défaut sur `/health` : démarrage après 30 s, toutes les 10 s, 30 échecs autorisés (environ cinq minutes et demie) ; vivacité toutes les 30 s, trois échecs. Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.

#### Étape 1 — Configurer {#step-1--configure-10}

Trouvez d'abord l'utilisateur sous lequel l'application s'exécute ; le pilote GKE Fuse ne configure pas par défaut un propriétaire inscriptible pour un processus non root :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id        # use these uid/gid values below
```

```hcl
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets; the storage bucket stays regardless
  versioning_enabled = true
}]
gcs_volumes = [{
  name = "assets", bucket_name = "", mount_path = "/srv/gcs", readonly = false   # bucket derived from name_suffix
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s", "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
startup_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 60   # ~10 min for a slow upgrade
}
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas modifiables en toute sécurité). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le montage. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/gcs among the mounts
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'   # 60
kubectl get healthcheckpolicy -n "$NS" -o yaml | grep -A3 requestPath       # /health — follows liveness_probe

gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key)"                  # versioning enabled, a storage-key
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-9}

- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Lisez les paramètres S3 utilisés par Plane : `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $AWS_S3_BUCKET_NAME $AWS_S3_ENDPOINT_URL'`.

#### Points de vigilance {#watch-out-for-10}

- `storage_buckets` n'est **pas** modifiable en toute sécurité et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée que vous avez ajoutée supprime ce bucket **avec son contenu**. Le bucket `storage` appartient à la configuration de Plane et n'est pas affecté par cette liste — mais il est lui-même `force_destroy`, il est donc lié au déploiement (Tâche 6).
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Un chemin de vivacité qui répond par 3xx ou 204 satisfait kubelet mais laisse la Gateway renvoyer des erreurs 503. Conservez `/health`.

#### Rétablir {#revert-10}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
startup_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30
}
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** trouver l'identité PostgreSQL de Plane, l'exposer sous des noms de variables d'environnement supplémentaires, et faire pivoter son mot de passe sans interrompre Plane.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à l'intérieur du pod · ajouter des alias `LAB_DB_*` · activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable en toute sécurité | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16–64. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `db_name` | `"plane_db"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL. (par ex. 'plane_db') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"plane_user"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Plane. (par ex. 'plane_user') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation automatique des plugins MySQL. Uniquement applicable lors de l'utilisation de bases de données MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer l'application. (par ex. 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Ce que fait réellement chaque paramètre ici.** Plane n'a besoin d'aucun alias : son script de démarrage construit `DATABASE_URL` (et les variables `POSTGRES_*`) à partir des éléments canoniques `DB_IP` ou `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` et `DB_PASSWORD`, avec `sslmode=disable` pour le conteneur secondaire (sidecar) du proxy sur `127.0.0.1` et `sslmode=require` pour tout autre hôte. Il compose `DATABASE_URL` uniquement lorsqu'il n'est pas défini, de sorte qu'un paramètre `DATABASE_URL` défini au Lab 5 l'emporte. Les cinq paramètres `db_*_env_var_name` ajoutent des copies supplémentaires sous d'autres noms pour les outils qui les attendent. `db_name` et `db_user` ne nomment rien : la base de données et l'utilisateur portent toujours le nom du service (les tirets deviennent des underscores). `enable_mysql_plugins` et `mysql_plugins` s'appliquent uniquement à MySQL ; Plane a besoin de PostgreSQL.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST_ALIAS"
db_port_env_var_name           = "LAB_DB_PORT_ALIAS"
db_user_env_var_name           = "LAB_DB_USER_ALIAS"
db_password_env_var_name       = "LAB_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "LAB_DB_NAME_ALIAS"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`, et redémarre Plane avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST_ALIAS $DB_NAME=$LAB_DB_NAME_ALIAS $DB_USER=$LAB_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Plane so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                                   # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "password authentication|OperationalError"   # nothing
```

Connectez-vous et ouvrez les tickets (issues) du projet de votre Tâche 2 — cela interroge la base de données.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : `kubectl exec … printenv DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-11}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré, de même que le `DATABASE_URL` construit par le script de démarrage à partir de celui-ci. Le job `migrate` de Plane lit également le mot de passe, attendez donc qu'une rotation soit terminée avant toute mise à jour qui réexécute des jobs.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien ; les connexions échouent jusqu'à ce que le job de base de données soit réexécuté (Tâche 3). La rotation est la méthode recommandée pour modifier le mot de passe.

#### Rétablir {#revert-11}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide) et les cinq paramètres `db_*_env_var_name` ramenés à `""`.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'export de la base de données, effectuer une sauvegarde à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning du CronJob de sauvegarde et la rétention · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir quel fichier lit une restauration.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun ; une restauration nécessite un dump personnel dans le bucket de sauvegardes.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planning Cron pour les sauvegardes automatisées de la base de données et de NFS. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **No** | Activer l'import automatique de la sauvegarde de la base de données lors du déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'import ne lit que le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. (ex. : 'sql' ou 'tar') |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, sans URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

**Il n'y a pas d'exemple de dump pour Plane.** `backup_file` nomme un fichier situé dans
`gs://gcs-<SERVICE>-backups/`, et rien n'en prépare un, donc activer `enable_backup_import`
sans avoir préalablement téléchargé de dump produit un job d'import sans fichier à lire. La restauration n'a pas été exécutée
sur ce module.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-11}

- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'injecte que dans une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-12}

- Le dump de la base de données n'inclut pas les pièces jointes : une fois les transferts configurés (Lab 5), ce sont
  des objets stockés dans `gs://gcs-$SERVICE-storage`. Copiez également ce bucket, depuis le même instantané.
- Un dump provenant d'une version de Plane plus récente que celle en cours d'exécution risque de ne pas se charger, et restaurer un ancien
  dump sous une image plus récente entraîne sa mise à niveau par le `migrate` job suivant.
- Les files d'attente RabbitMQ ne sont pas sauvegardées : elles résident sur le disque temporaire du pod `mq`.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-12}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre a de l'importance · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre d'exécution.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce dernier.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://). |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-12}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent à quel moment le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-13}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera ne rien trouver au Job.
- Utilisez vos propres tables, et non celles de Plane : les migrations Django de Plane gèrent ce schéma, et une modification apportée
  à leurs tables peut faire échouer le `migrate` job suivant.

#### Rétablir {#revert-13}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre la Gateway que la ligne de base exécute déjà, déplacer Plane vers votre propre domaine et voir comment l'URL publique de Plane s'y adapte.

**Vous allez :** lire la Gateway, le certificat et la sonde de santé · voir l'URL unique que Plane utilise pour
les liens et CORS · (optionnellement) ajouter votre propre domaine et observer Plane basculer vers celui-ci.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** la ligne de base paie déjà pour un équilibreur de charge applicatif externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour la lecture ; un domaine et la capacité à créer un enregistrement DNS `A` pour l'acheminement.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds et pods GKE. Le tag par défaut 'nfsserver' est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; c'est le cluster qui détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Activer la configuration d'un domaine personnalisé via l'API Kubernetes Gateway avec des certificats SSL. |
| `application_domains` | `[]` | **No** | Liste des domaines personnalisés pour l'application. (ex. : ['plane.example.com']) |
| `reserve_static_ip` | `true` | Yes | Réserver une IP externe statique pour une configuration de point de terminaison prévisible. Recommandé pour la production. |
| `static_ip_name` | `""` | **No** | Nom de l'IP statique réservée. Laisser vide pour générer automatiquement à partir du préfixe de ressource. |

**La ligne de base dispose déjà de ceci.** `enable_custom_domain = true` sans `application_domains`
fournit une Gateway sur une IP globale réservée dotée d'un certificat pour `<ip-with-dashes>.nip.io`. Le
socle injecte cette adresse en tant que `GKE_SERVICE_URL`, et le script de démarrage de Plane la copie dans
`WEB_URL`, `CORS_ALLOWED_ORIGINS` et `DOMAIN_NAME` à chaque démarrage. Lorsque `application_domains`
est défini, `GKE_SERVICE_URL` devient `https://<first domain>`, de sorte que Plane suit le **premier** domaine
et uniquement celui-ci : l'hôte `nip.io` et tout autre domaine ultérieur ne constituent plus l'origine de Plane.
Le script écrasant ces trois variables, vous ne pouvez pas ajouter d'origines par le biais
de `environment_variables`. `network_tags` ne modifie rien : la valeur est calculée mais jamais appliquée
à quoi que ce soit.

#### Step 1 — Configure (own domain only) {#step-1--configure-own-domain-only}

```hcl
enable_custom_domain = true
application_domains  = ["plane.<your-domain>"]
reserve_static_ip    = true
```

Après l'apply, créez un enregistrement `A` pour `plane.<your-domain>` pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Un certificat pour votre domaine est ajouté à la carte de certificats, et le pod redémarre avec
le nouveau `GKE_SERVICE_URL`. ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 14)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

curl -s -o /dev/null -w "%{http_code}\n" "https://plane.<your-domain>/health"   # 200 once the certificate is ACTIVE
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c "echo \$GKE_SERVICE_URL; tr '\0' '\n' < /proc/1/environ | grep -E '^(WEB_URL|CORS_ALLOWED_ORIGINS|DOMAIN_NAME)='"
```

Attendu, d'après le code : les quatre valeurs nomment `plane.<your-domain>`. Connectez-vous ensuite sur
`https://plane.<your-domain>/` dans un navigateur. Non testé sur ce module.

#### Pour aller plus loin {#explore-further-13}

- **Confirmer l'absence de seconde porte.** `kubectl get svc "$SERVICE" -n "$NS"` indique `ClusterIP`
  sans IP externe tant que la Gateway est active.
- **Renommage d'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la
  Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat — et l'URL de Plane s'y conforme au prochain
  démarrage.

#### Points de vigilance {#watch-out-for-14}

- Utilisez la forme avec **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de
  certificat, et ce n'est pas l'origine de Plane.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la Gateway ; Plane utilise déjà le nouveau domaine entre-temps, l'application est donc injoignable par
  son nom tant qu'elle n'est pas `ACTIVE`.
- Désactiver `enable_custom_domain` supprime la Gateway et attribue à Plane une adresse L4 régionale
  en HTTP pur (`reserve_static_ip = true` la maintient stable), et l'URL de Plane s'y adapte. Le HTTP pur
  transmet les mots de passe en clair ; à n'utiliser que dans un lab.

#### Rétablir {#revert-14}

```hcl
enable_custom_domain  = true
application_domains   = []
static_ip_name        = ""
```

Supprimez tout enregistrement DNS que vous avez créé.

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (celle du Lab 19 `enable_custom_domain = true` ou du Lab 21 `enable_cloud_armor = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe : les vérifications au moment du plan de l'étape 2 s'exécutent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour l'authentification via la Gateway Kubernetes. Nécessite que enable_custom_domain soit défini à true. |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail d'utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (par ex., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est défini à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est défini à true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet se trouve dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisée `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion de Plane. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-14}

- Les clients API utilisant un jeton Plane doivent désormais également passer par IAP ; prévoyez-le avant de l'activer sur une instance appelée par d'autres systèmes.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-15}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir le lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-15}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** Comprendre d'où provient le paramètre `REDIS_URL` de Plane et ce que fait le réglage `redis_auth`, et attacher un WAF Cloud Armor à la Gateway.

**Vous allez :** lire les variables Redis injectées et l'URL que Plane compose · comprendre pourquoi un mot de passe Redis ne parvient pas jusqu'à Plane aujourd'hui · activer Cloud Armor et prouver que les sondes XSS et d'injection SQL sont bloquées.
**Temps :** 35 min · **Coût :** une règle Cloud Armor · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge Redis en co-implantation ; la Gateway est déjà active).

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages d'adresses IP CIDR autorisées pour l'accès administratif (par ex., ['203.0.113.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre règle `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge. |
| `enable_redis` | `true` | Oui | Active Redis comme backend de file d'attente de tâches Celery et de cache pour Plane. Requis pour le traitement des tâches d'arrière-plan de Plane. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, utilise par défaut l'adresse IP du serveur NFS. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS (par ex., '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification du serveur Redis. Laissez vide si l'authentification n'est pas requise. Traité comme sensible. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent la construire lui-même avec le mot de passe intégré. |

**Ce que Plane utilise.** Le broker Celery de Plane est **RabbitMQ** (le service `mq`), et non Redis, quoi qu'en dise la description de `enable_redis`. Plane lit Redis via `REDIS_URL`. Lorsque `redis_auth` est vide, le socle injecte `REDIS_URL = redis://<redis_host or the NFS VM>:<redis_port>`, et le script de démarrage le conserve. Le Redis de la VM NFS partagée n'a pas de mot de passe.

**Ce que fait `redis_auth`, lu dans le code.** Une fois que `redis_auth` est défini, le socle cesse d'injecter `REDIS_URL` et injecte le mot de passe sous forme de `REDIS_AUTH` depuis un Secret Kubernetes, s'attendant à ce que le module construise l'URL lui-même. Le script de démarrage de Plane construit bien `REDIS_URL` lorsqu'il est absent — mais il récupère le mot de passe depuis `REDIS_PASSWORD`, que rien ne définit. Le résultat est `redis://<host>:<port>/0` **sans** le mot de passe, et un Redis qui en exige un rejette Plane. Non testé sur ce module ; jusqu'à ce que le script lise `REDIS_AUTH`, fournissez à Plane un Redis protégé par mot de passe en configurant vous-même l'URL entière en tant que secret (`secret_environment_variables = { REDIS_URL = "<a secret holding redis://:<password>@<host>:6379/0>" }`), que le script laisse ensuite intacte.

**Deux déploiements de Plane sur un même locataire partagent ce Redis**, dans la base de données 0. Leurs files d'attente de tâches ne se croisent pas (chacune a son propre `mq`), mais tout ce que Plane conserve dans Redis se trouve dans le même espace de clés. Non mesuré ; donnez à un second Plane son propre Redis avec `redis_host`, ou un locataire distinct.

**Les paramètres Cloud Armor** se trouvent également dans ce groupe. `enable_cloud_armor` crée la règle propre au module, `<SERVICE>-waf-policy`, et l'attache au backend de la Gateway (`cloud_armor_policy_name` n'est pas appliqué) ; `admin_ip_ranges` liste les plages sources que la règle autorise toujours ; `enable_cdn` active Cloud CDN pour le backend (il ne peut pas être combiné avec IAP, Lab 20).

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis       = true
enable_cloud_armor = true
admin_ip_ranges    = []                  # add "<your-ip>/32" to always allow yourself
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. La règle Cloud Armor est créée ou réutilisée et attachée au backend via `GCPBackendPolicy`. Environ 5 minutes ; les règles ont pris environ 7 minutes pour s'appliquer en périphérie lors du test de référence.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep -E "^REDIS|^NFS_SERVER_IP"'
# REDIS_HOST = NFS_SERVER_IP, REDIS_PORT=6379, REDIS_URL=redis://<ip>:6379
kubectl get gcpbackendpolicy -n "$NS" -o yaml | grep -i -A2 securityPolicy

curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                                            # 200
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health?q=%3Cscript%3Ealert(1)%3C/script%3E"        # 403
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health?id=1%27%20OR%20%271%27=%271"                # 403
```

| `redis_auth` | Ce que le pod Plane reçoit |
|---|---|
| vide (par défaut) | `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` (sans mot de passe) — Plane utilise `REDIS_URL` |
| défini | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` provenant d'un Secret Kubernetes — **pas de `REDIS_URL`** ; le script de démarrage en compose une sans le mot de passe |

#### Pour aller plus loin {#explore-further-15}

- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore pour détacher Plane du Redis partagé de la VM NFS ; avec AUTH activé, passez l'URL `REDIS_URL` complète en tant que secret (voir ci-dessus).
- Examinez les règles de la règle : `gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT"`.

#### Points de vigilance {#watch-out-for-16}

- Ne définissez pas `enable_redis = false` sans pointer vous-même `REDIS_URL` vers un autre endroit : Plane ne recevrait aucune URL Redis du socle.
- Le WAF inspecte également les envois de formulaires (form posts) et les appels API ; un titre de problème (issue) ou un commentaire qui ressemble à du SQL ou à un script peut être bloqué avec le code 403.

#### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
redis_auth         = ""
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée (ou, pour être franc, refuse de créer) un périmètre VPC Service Controls.

**Ce que vous allez faire :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur d'Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable en sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont consignées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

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

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/health" >/dev/null     # generate traffic; secret reads appear on the next pod start
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-16}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation, examinez une journée de journaux de violation avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation peut interrompre simultanément les pulls d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). La limite maximale par défaut est 1 : chaque pod exécute le planificateur de tâches de Plane (beat), donc avec plus d'un, chaque tâche périodique s'exécute une fois par pod. Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille prolongée ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et les pods sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une courte interruption).

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image rediffusée :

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

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB=$DB_NAME@$DB_HOST'
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # supervisord: Caddy, API, Celery worker and beat, live server
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="plane"` (le `application_name`) pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

   **Le planificateur (scheduler) est-il en cours d'exécution ?** Celery beat journalise chaque tâche périodique qu'il envoie ; une exécution précédente utilisait
   `stack_email_notification`, envoyé toutes les cinq minutes :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --since=30m | grep -c "Scheduler: Sending due task"
   kubectl logs -n "$NS" deploy/"$SERVICE"-mq --tail=20      # the RabbitMQ broker
   ```

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez **Surveillance → Tableaux de bord → le tableau de bord nommé d'après `display_name`**, et examinez **Alertes → Règles** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Tests de disponibilité** (Lab 10). La page **Kubernetes Engine → Charges de travail** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Services réseau → Équilibrage de charge** affiche le taux de requêtes, la latence et l'intégrité des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types d'erreurs observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde**, et non un problème de mémoire insuffisante (qui signale `OOMKilled`). Vérifiez que le chemin de la sonde (`/health`) renvoie un code 200 littéral via la passerelle (Tâche 2, étape 1).
- **Plane renvoie 500 ou le pod ne devient jamais prêt avec des erreurs de base de données dans son journal :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`, `db-init` et `migrate` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation (init job) a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement sans effet.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP transitant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **L'échec de la mise à jour du StatefulSet avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** à l'identique ; lors des tests, la deuxième exécution a abouti dans les deux cas.
- **Échec de la compilation ou de la mise en miroir de l'image :** consultez **Cloud Build → Historique** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA l'accès `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques aux paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la Gateway et les IP statiques, la politique Cloud Armor et les objets de surveillance. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clé dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL préparé (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre de 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore en cours d'utilisation, patientez et réessayez.

---

### Notes spécifiques à Plane {#plane-specific-notes}

- **Jour 2 — mises à niveau.** L'image est construite à partir de `makeplane/plane-aio-community:<application_version>`, et l'élément `v1.5.3` par défaut est une release exacte (Lab 3), donc un rebuild ne met pas à niveau Plane. Pour effectuer une mise à niveau, définissez le tag exact de la release plus récente ; le job `migrate` met ensuite à niveau le schéma. Effectuez d'abord un export de base de données (Lab 17).
- **Jour 2 — conserver un seul pod Plane.** Chaque pod exécute son propre Celery beat, le plafond par défaut du HPA est donc de un ; un paramètre `max_instance_count` plus élevé peut envoyer des tâches périodiques plusieurs fois (Lab 4).
- **Jour 2 — le broker n'est pas durable.** Le redémarrage de `$SERVICE-mq` fait perdre les tâches en file d'attente ; les workers continuent avec les nouvelles.
- **Résolution des problèmes — page blanche avec seulement le logo.** Le front-end de Plane a reçu une URL différente de celle du navigateur. Vérifiez `WEB_URL` dans `/proc/1/environ` par rapport à l'adresse que vous avez ouverte (Tâche 2, Lab 19).
- **Résolution des problèmes — le travail en arrière-plan ne s'exécute jamais** (notifications, imports). Vérifiez le planificateur et le broker (Tâche 4), et assurez-vous que `AMQP_URL` nomme le service `mq` (Tâche 2).
- **Résolution des problèmes — lecture de l'environnement.** `kubectl exec … printenv` affiche la spécification du pod (pod spec) ; `/proc/1/environ` montre ce que le script de démarrage a transmis à Plane (Tâche 2).
- **Résolution des problèmes — les pièces jointes échouent.** C'est attendu jusqu'à `enable_file_uploads = true` (Lab 5).
- **Résolution des problèmes — Gateway 503 derrière un pod prêt (ready).** Vérifiez que `/health` répond par un 200 littéral et que l'élément `HealthCheckPolicy` le nomme (Lab 14).
- **Suppression.** La suppression du déploiement supprime le bucket `storage` (`force_destroy`) et la base de données ; exportez les deux au préalable si vous avez besoin des données.

## Annexe — Variables de câblage de plateforme du Groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Catalogue explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit ce catalogue (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP selon un ratio de 1:1. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `300` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque cette valeur est vraie, le déploiement échoue au moment du plan (plan time) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-la sur faux pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité (impersonation) lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Définir ceci ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `application_database_name` | `"gkeappdb"` | Oui | **Inerte** : la base de données est toujours nommée d'après `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Oui | **Inerte** : l'utilisateur est toujours nommé d'après `SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description en texte libre pour la plateforme et la documentation. |
| `application_display_name` | `"App_GKE Application"` | Oui | Nom lisible par l'homme utilisé dans le titre du tableau de bord de surveillance et la description de l'IP statique. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre de chemin de socket. Sur GKE, le proxy écoute sur la boucle TCP locale (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_image` | `""` | Oui | URI d'image pour `prebuilt`, ou image source lors de la mise en miroir. |
| `container_image_source` | `"custom"` | Yes | `custom` effectue les builds avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue s'il est vide). |
| `container_protocol` | `"http1"` | Yes | `h2c` annonce `appProtocol: kubernetes.io/h2c` sur le port de service pour que les backends de la Gateway parlent HTTP/2 en clair (gRPC). |
| `container_resources` | voir `variables.tf` | Yes | Limites plus `cpu_request` facultatif, `mem_request` (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Les requêtes ont par défaut les valeurs des limites. |
| `database_type` | `"POSTGRES"` | **Non** | `POSTGRES`, `MYSQL`, une version épinglée (pinned) telle que `POSTGRES_17`, ou `NONE`. `NONE` nécessite également `enable_cloudsql_volume = false` (vérification au moment du plan). Changer de moteur par la suite pointe l'application vers une autre base de données vide. |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (par ex., 'POSTGRES', 'POSTGRES_17'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (valide que database_type est une variante PostgreSQL lorsque la valeur est vraie). La liste des extensions et l'indicateur d'activation sont injectés depuis la configuration du module d'application lorsque ce module socle est appelé à partir d'un wrapper tel que Django_GKE ; définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Réglez-le au moins sur la propre durée d'exécution du job plus une marge. |
| `network_name` | `""` | Yes | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `postgres_extensions` | `[]` | **Non** | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non directement à partir de cette variable. Définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Substitution de sous-réseau VPC intégré (inline). Intégré uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | `[]` | Yes | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON acheminé par ce module, sa modification n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps (wall-clock budget) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, donc la propre valeur par défaut d'App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers des personnes et apposer des labels d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs, épingler la version release de Plane et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner le pod, comprendre pourquoi plus d'un réplica de Plane duplique le planificateur et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, activer les transferts de fichiers et voir ce qui prime sur les valeurs du module |
| Lab 6 — GKE Backend Config | Configurer le Service, la période de grâce et la stratégie de déploiement, et verrouiller l'espace de noms avec une NetworkPolicy sans couper Plane de RabbitMQ |
| Lab 7 — StatefulSet / PVC | Comprendre ce qu'un StatefulSet avec un disque par pod apporterait ou n'apporterait pas à Plane |
| Lab 10 — Observability | Trouver quelles variables de sonde sont dynamiques (elles se trouvent dans le groupe 14) et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Lire la chaîne `db-init` → `migrate` et le composant pair `mq`, et ajouter des jobs, un CronJob et un composant pair de votre choix sans les perdre |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Constater que Plane n'écrit rien dans le partage NFS et comprendre pourquoi il doit tout de même rester monté |
| Lab 14 — Cloud Storage | Lire le câblage du stockage, monter un bucket dans le pod avec GCS Fuse et ajuster les sondes dynamiques que porte ce groupe |
| Lab 16 — Database Backend | Trouver la base de données et les identifiants de Plane, ajouter des alias de variables d'environnement et exécuter une rotation automatique de mot de passe de bout en bout |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir quel fichier lit une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Inspecter la Gateway, le certificat HTTPS `nip.io` et l'adresse IP statique derrière lesquels tourne la base, puis la déplacer vers votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant Plane avec IAP |
| Lab 21 — Redis Cache | Attacher un WAF Cloud Armor et voir d'où provient `REDIS_URL` de Plane et ce que `redis_auth` lui fait |
| Lab 22 — VPC Service Controls & Audit Logging | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
