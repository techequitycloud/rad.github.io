---
title: "Moodle sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Moodle sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Moodle_GKE.md @ ce7fdd13 sha256:bf155e45862e -->

# Moodle sur GKE Autopilot — Guide de lab {#moodle-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Moodle_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 50 à 70 minutes, principalement en attente du premier
déploiement et du certificat `nip.io` ; chaque lab de fonctionnalité 15 à 40 minutes ; l'ensemble des labs de bout en bout environ
9 à 10 heures.

Moodle est un système de gestion d'apprentissage open source (cours, devoirs, quiz, carnets de notes).
Le module **Moodle on GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le cluster GKE
Autopilot partagé, en écoute sur le port 8080, avec un sidecar Cloud SQL Auth Proxy vers Cloud SQL pour
PostgreSQL 15 (avec l'extension `pg_trgm`), le partage NFS partagé monté sur `/mnt/nfs` en tant
que `moodledata` de Moodle, des sessions stockées dans Redis, et un équilibreur de charge Gateway API avec un
certificat `nip.io` géré par Google en façade. Les éléments spécifiques à Moodle proviennent de la configuration
partagée de l'application Moodle : une **image personnalisée** construite par Cloud Build à partir de `ubuntu:24.04`
avec PHP 8.3, Apache, `cron` et `tini`, qui télécharge la version de Moodle étiquetée
`v<application_version>` (par défaut `4.5.17`) depuis GitHub et intègre un `config.php` qui lit
chaque paramètre à partir de variables d'environnement ; un job `db-init` (rôle de base de données, base de données et
`pg_trgm`) ; un job `nfs-init` ; un job `moodle-install` qui installe Moodle et crée
l'administrateur ; des mots de passe générés pour l'administrateur, le cron et le SMTP ; un bucket `moodle-data` ; et, dans
ce wrapper, un job Cloud Scheduler qui appelle `admin/cron.php` chaque minute. Tout le reste —
mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

> **Moodle est installé pour vous.** Lors du premier déploiement, le job `moodle-install` installe Moodle dans
> la base de données vide et crée l'administrateur : nom d'utilisateur `admin`, avec un mot de passe généré dans
> le secret Secret Manager `secret-moodle-…-moodle-admin-password` (la sortie
> `admin_password_secret` l'indique). Il n'y a pas d'installateur web à terminer : le pod attend le
> job et ne sert pas Moodle tant que l'installation n'est pas terminée. Un site installé précédemment
> par le biais de l'installateur web conserve son propre administrateur et son propre mot de passe.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités
pédagogiques de Moodle. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous
choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris
  la première connexion. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → revenir en arrière.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3–6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce
catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Moodle avec les valeurs par défaut, y accéder via HTTPS, vous connecter en tant qu'administrateur généré et trouver chaque ressource créée | 60–75 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version`, tracer le build et le déploiement progressif, et voir quels champs d'identité ce module ignore | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Mettre à l'échelle Moodle avec le HPA, choisir entre VPA et HPA, et observer le remplacement du pod suite à une modification de CPU/mémoire | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et voir les valeurs ressemblant à des identifiants être automatiquement déplacées dans un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives fonctionnent toujours | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau de nœuds avec un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes de Moodle, comprendre pourquoi son `/health.php` statique maintient la passerelle en bonne santé, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Chaîner vos propres jobs après les jobs d'initialisation de Moodle, ajouter un CronJob planifié et un service auxiliaire que le pod de Moodle atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Vérifier que le partage NFS est le `moodledata` de Moodle, et prouver qu'un fichier de cours importé survit au remplacement d'un pod | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis le gestionnaire de session de Moodle lit, et comment `redis_auth` l'atteint | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Identifier les paramètres de base de données qui nomment réellement la base de données de Moodle, lire son extension `pg_trgm` et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de base de données, exécuter une sauvegarde à la demande et voir quel fichier une restauration lit réellement | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données Moodle | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel Moodle s'exécute déjà, le déplacer (ainsi que le `wwwroot` de Moodle) vers votre propre domaine et contrôler son IP statique | 30 min | Oui (équilibreur de charge global + IP, déjà présent dans la base de référence) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de Moodle avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher une WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et voir ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Moodle depuis la plateforme RAD, y accéder en HTTPS, vous y connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant l'objet Kubernetes, le job, le bucket, le secret ou la règle de sécurité déployé.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore NFS, Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Les rôles IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par vous par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque paramètre des labs de fonctionnalités ci-dessous — est modifié ultérieurement via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont compris dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="moodle"             # application_name (Group 3) — change if you chose another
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

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides jusqu'à ce que le premier déploiement soit terminé ; réexécutez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la tâche 1 définit également `LB_IP` sur cette adresse.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mises à jour sécurisées ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sécurisé pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce fanion (flag) affiche un avertissement avant que vous ne le modifiiez, car la modification peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifiez en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Moodle (2 vCPU / 4 GiB) mis à l'échelle automatiquement de 1 à 5 pods par un HPA (`min_instance_count = 0` exécute toujours un pod — le HPA ne descend jamais en dessous de 1) ; un Deployment avec la stratégie de mise à jour `Recreate` (car NFS est monté sur `/mnt/nfs`, qui est également le répertoire `dataroot` de Moodle) ; un sidecar Cloud SQL Auth Proxy, de sorte que l'application accède à PostgreSQL sur `127.0.0.1` ; des sondes de démarrage et de vivacité HTTP sur le chemin statique `/health.php` ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service, avec l'extension `pg_trgm` ; des sessions Redis sur le Redis de la VM du serveur NFS (`enable_redis = true`) ; les secrets database-password, administrator-password, cron-password et SMTP-password dans Secret Manager ; les buckets `gcs-<service>-moodle-data` et `gcs-<service>-data` ainsi que le bucket `gcs-<service>-backups` du socle ; un CronJob nocturne d'export de base de données ; un PodDisruptionBudget ; et un job Cloud Scheduler appelant `admin/cron.php` chaque minute.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Moodle (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Moodle avec Cloud Build (elle télécharge l'archive de publication de Moodle), crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : `nfs-setup`, `db-create` et l'installation d'extensions du socle, suivis des jobs `db-init`, `nfs-init` et `moodle-install` de Moodle, qui installe Moodle et prend plusieurs minutes.
   Elle crée également le Deployment, la Gateway et le job cron Cloud Scheduler. Le pod démarre à côté des jobs et attend que `moodle-install` se termine avant de démarrer Apache sur le port 8080, il n'est donc pas prêt (Ready) avant cela. Un premier déploiement prend environ **25 à 45 minutes**.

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

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Moodle est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`, afin que rien ne puisse contourner IAP (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et le certificat `nip.io` met typiquement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de poser un diagnostic.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple, prod, dev, t1) — la limite supérieure est fixée par la contrainte de GCP limitant à 30 caractères l'ID du compte de service. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Moodle fonctionne via la passerelle (Gateway) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health.php"                  # expect 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$URL/"         # the front page, no redirect to /admin/index.php
   ```

   `/health.php` est un fichier statique qui renvoie toujours `200 OK` : il prouve
   que qu'Apache, PHP et le chemin de la passerelle fonctionnent, mais pas
   que Moodle ou sa base de données fonctionnent. La deuxième ligne le fait : le pod
   démarre Apache uniquement une fois Moodle installé.

2. Vérifiez comment le module a câblé Moodle :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo MOODLE_DATA_DIR=$MOODLE_DATA_DIR; env | grep ^MOODLE_REDIS'
   ```

   Attendez-vous à ce que `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (identique à `$URL`) — le
   `config.php` de Moodle l'utilise comme `wwwroot`, car le module ne définit ni
   `APP_URL` ni d'URL Cloud Run ici ; `DB_HOST=127.0.0.1` (le sidecar proxy) ;
   `DB_NAME`/`DB_USER` égaux au nom du service avec des traits de soulignement ;
   `MOODLE_DATA_DIR=/mnt/nfs` ; et `MOODLE_REDIS_ENABLED=true` avec un hôte Redis sur le serveur NFS.

3. Vérifiez le chemin de la sonde au niveau du pod, de la même manière que kubelet l'appelle (l'image contient `curl`) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/health.php
   # 200
   ```

4. **Connectez-vous en tant qu'administrateur.** Lisez le mot de passe généré, puis ouvrez `$URL/login/index.php` et connectez-vous en tant qu'`admin` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~moodle.*-admin-password$" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Si le projet contient plusieurs déploiements Moodle, récupérez plutôt le nom du secret à partir de la sortie `admin_password_secret`. Modifiez le mot de passe et l'adresse `admin@example.com` dans le profil de l'administrateur. Le secret ne contient que le premier mot de passe : il n'est pas mis à jour lorsque vous le modifiez dans Moodle, et un **Update** ultérieur ne le remet pas en place.

5. Voyez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~moodle" --format="value(name)"
   # the DB password plus …-admin-password, …-cron-password and …-smtp-password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --filter="name~moodle-cron"
   ```

   Le job du planificateur (scheduler) envoie `POST $URL/admin/cron.php` avec le mot de passe cron dans le corps de la requête, de sorte que le mot de passe n'apparaît pas dans les journaux de requêtes.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications (par ex., ['admin@example.com', 'ops@example.com']). |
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

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les compartiments. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health.php" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles de nommage des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner Moodle de manière délibérée, suivre une montée de version jusqu'à un nouveau build et un nouveau pod, et savoir quels champs d'identité ce module ignore.

**Vous allez :** épingler `application_version` et observer un nouveau build, la mise à niveau de la base de données et le déploiement (rollout) · confirmer que `application_display_name`, `application_description` et `description` ne changent rien.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"moodle"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex., "gkeapp") |
| `application_display_name` | `"Moodle LMS"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (par ex., "GKE Application") |
| `application_description` | voir `variables.tf` | Oui | Brève description de votre application. (par ex., "Application d'exemple pour présenter les fonctionnalités de GKE Autopilot") |
| `application_version` | `"4.5.17"` | Oui | Tag d'image. Avec `container_image_source = "custom"`, une nouvelle valeur déclenche un Cloud Build et un rollout. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement Moodle. Remplit le champ de description de la charge de travail GKE et la documentation de la plateforme. (par ex., 'Moodle LMS - Plateforme d'apprentissage en ligne et de gestion des cours') |

**Ce que fait réellement chaque paramètre dans ce module.**

- `application_version` est transmis au build de l'image en tant qu'argument `MOODLE_VERSION` ; le Dockerfile télécharge l'archive GitHub pour le tag `v<application_version>`, de sorte que la valeur sélectionne la version de Moodle (par défaut `4.5.17` ; `latest` est associé à `4.5.17`, car GitHub n'a pas d'archive `vlatest`). Il étiquette également l'image. Une version sans tag correspondant fait échouer Cloud Build.
- `application_display_name`, `application_description` et `description` ne sont **pas utilisés**. Les deux premiers ne configurent que l'application d'exemple intégrée du socle. `description` atteint la configuration de Moodle, et le socle le copie dans une valeur interne que rien ne lit. Le tableau de bord de surveillance tire son titre de la configuration de l'application, qui ne définit aucun nom d'affichage, il conserve donc la valeur par défaut du socle `GKE Application`.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<moodle-release>"   # a Moodle release newer than the default 4.5.17
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le changement de version exécute Cloud Build (environ 5 à 10 minutes ; il télécharge et décompresse l'archive Moodle), puis le job `moodle-install` met à niveau la base de données, et le pod est remplacé (Recreate, entraînant une courte interruption). Les visiteurs voient une page de maintenance entre-temps ; lors du test du 24/12/2026, le site a été indisponible un peu plus de deux minutes. **Effectuez d'abord un export** (Lab 17). Les migrations au sein de la version 4.5 ont été testées ; une version 5.x ne l'a pas été.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health.php"               # 200
```

Vos cours et vos utilisateurs survivent : ils résident dans Cloud SQL, et les fichiers importés résident dans `moodledata` sur le partage NFS, et non dans le pod. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée. *Administration du site → Notifications* affiche la version de Moodle désormais en cours d'exécution.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_display_name = "Lab Moodle"` et appliquez : le titre du tableau de bord (Lab 2) reste tel qu'il était, ce qui confirme que le champ est inerte sur ce module.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données, de nouveaux secrets et un nouveau répertoire NFS, et rend les anciens orphelins.
- Une montée de version reconstruit l'image ; si le build échoue, la charge de travail conserve l'image précédente.
- Moodle ne peut pas être rétrogadé (downgrade) : le job `moodle-install` refuse une version `application_version` plus ancienne que la base de données et ne modifie rien. Effectuez une sauvegarde (Lab 17) avant de changer de version.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Moodle LMS"
application_description  = "Moodle Learning Management System on GKE Autopilot"
# leave application_version at the release you chose: an older one is refused
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de réplicas de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres de runtime ne sont appliqués qu'au moment de la création de la charge de travail.

**Vous allez :** augmenter le minimum et le maximum du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses requêtes CPU/mémoire demandées (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Lorsque cette valeur est fausse, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical de pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex., false) |
| `container_image_source` | `"custom"` | **Non** | Source de l'image de conteneur : 'prebuilt' (utiliser une image existante du registre) ou 'custom' (compiler à partir d'un Dockerfile). (par ex., 'prebuilt' ou 'custom') |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods (0-1000). Définissez sur 0 pour réduire à zéro en cas d'inactivité (économique). |
| `max_instance_count` | `5` | Oui | HPA `maxReplicas` ; également le plafond de coût. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `container_image` | `""` | Oui | Image de conteneur pré-construite (par ex., 'nginx:latest', 'us-docker.pkg.dev/my-project/moodle:4.5'). Requis lorsque container_image_source='prebuilt' sauf si vous utilisez un application_module. Laissez vide pour utiliser l'image personnalisée. |
| `container_port` | `8080` | Oui | Port sur lequel le conteneur écoute ; le Service le cible. Doit correspondre à l'application (le gunicorn de l'exemple écoute sur le port 8080). |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources du conteneur. Spécifiez le CPU (par ex., '1000m' pour 1 vCPU) et la mémoire (par ex., '512Mi', '2Gi'). Exemple : &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Oui | Délai d'attente de la requête en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex., 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le HTTP/1.1 standard (par défaut pour la plupart des applications), ou 'h2c' pour le HTTP/2 cleartext (requis pour les services gRPC). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration personnalisée de build du conteneur. Requis lorsque container_image_source='custom'. Fournissez le chemin ou le contenu du Dockerfile, le contexte de build et des arguments de build optionnels. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **Non** | Active la mise en miroir de l'image de conteneur vers Artifact Registry. Lorsqu'elle est activée, l'image est récupérée depuis la source et poussée vers l'Artifact Registry du projet. Requis pour certaines applications afin de garantir la stabilité et la disponibilité. (par ex., true) |
| `enable_cloudsql_volume` | `true` | Oui | Active le sidecar Cloud SQL Auth Proxy pour les connexions à la base de données. Lorsqu'il est activé, le Cloud SQL Auth Proxy s'exécute en tant que conteneur sidecar, permettant les connexions via localhost. (par ex., true) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage pour le socket Unix Cloud SQL (par ex., '/cloudsql'). Utilisé uniquement lorsque enable_cloudsql_volume est à true. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du sidecar proxy (mise en miroir dans Artifact Registry). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge non exposée en tant d'attribut Terraform direct. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués spécifiquement à la ressource Service Kubernetes. Ils s'ajoutent à resource_labels et peuvent être utilisés pour l'imputation des coûts au niveau du service ou le regroupement opérationnel. (par ex., &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur Moodle. Spécifiée en millicores (par ex., '1000m' = 1 vCPU) ou en nombres entiers (par ex., '2'). Le rendu des cours Moodle et le traitement des questionnaires bénéficient d'au moins 2 vCPUs sous charge concurrente. (par ex., '2000m', '4000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur Moodle. Spécifiée en Mi ou Gi (par ex., '512Mi', '4Gi'). Moodle nécessite au moins 2Gi pour un fonctionnement stable ; 4Gi ou plus sont recommandés pour les déploiements comportant des fichiers de cours volumineux ou de nombreux utilisateurs simultanés. (par ex., '2Gi', '4Gi') |

**Remarques spécifiques au module.** Sur ce module, `cpu_limit` et `memory_limit` sont les paramètres de taille en direct ; ils atteignent le pod par le biais de la configuration de Moodle, et le paramètre `container_resources` du socle (ici une variable de câblage de la plateforme) est ignoré. Les valeurs par défaut sont 2 vCPU et 4 Gio ; les recommandations du module préconisent au moins 2 Gio. `container_port` doit rester `8080` : le script de démarrage lie Apache à `PORT` ou, lorsque cela n'est pas défini, à 8080, et rien ne définit `PORT` sur GKE.
Plusieurs pods peuvent fonctionner sans problème pour Moodle ici : ils partagent `moodledata` sur NFS et les sessions dans Redis.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"   # the pod is replaced with this size (see Verify)
memory_limit       = "6Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Preuve de la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` indique `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image pré-construite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image pré-construite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne sont pris en compte qu'**au moment de la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, pas de modification.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas de requêtes, elles deviennent égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- Les tâches planifiées ne dépendent pas du nombre de pods : un job Cloud Scheduler appelle le cron de Moodle chaque minute (Lab 11).

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 5
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "4Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne le nombre de pods à un seul.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — des valeurs textuelles sous forme de variables d'environnement, des secrets Secret Manager via la synchronisation Secret Manager de GKE, et des valeurs textuelles ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement textuelles · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application sous forme de paires clé-valeur (par ex., &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager (par ex., &#123;API_KEY='my-api-key-secret'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret avant l'exécution des étapes dépendantes. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifié sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours). |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite, dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health.php"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod fait l'objet d'un retour arrière/redémarrage (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/health.php / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health.php
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Moodle ignore les variables `LAB_*` ; elles servent uniquement à illustrer le mécanisme. Une variable d'environnement ne modifie Moodle que si son `config.php` la lit, et ce fichier ne lit que la base de données, `MOODLE_DATA_DIR`, `MOODLE_REDIS_*`, `MOODLE_THEME_DIR`, `MOODLE_PLUGIN_DIR`, `MOODLE_CRON_PASSWORD`, `ENABLE_REVERSE_PROXY`, le `RAD_REDIS_*` de la plateforme et les variables d'URL de service (`APP_URL`, `GKE_SERVICE_URL`). Les variables `MOODLE_SMTP_*`, `MOODLE_SITE_*`, `MOODLE_ADMIN_*` et `LANGUAGE` du pod ne modifient pas un site en cours d'exécution, c'est pourquoi les e-mails sortants se configurent dans les pages d'administration de Moodle (*Administration du site → Serveur → Courriel*), et non ici.

Un pod dont tous les conteneurs sont `Running` constitue en soi un indice ici : un `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, de sorte qu'en ~1 à 2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double tiret bas (`LAB__KEY`) et observez le rejet par la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait l'objet d'aucune rotation — il planifie uniquement des notifications.
- Les valeurs ayant fait l'objet d'une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée au sein du cluster et la façon dont elle se déploie, et isoler l'espace de noms à l'aide d'une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un deuxième port de Service · changer l'affinité de session · définir le délai de grâce et le délai d'attente du déploiement · activer la segmentation réseau et prouver que l'application dessert toujours le trafic et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'une infrastructure de services (service mesh) Istio pour l'espace de noms de l'application. Lorsqu'elle est définie sur true, le module ajoute l'étiquette 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. Un 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés (par ex., 'ClusterIP' ou 'LoadBalancer'). |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état) (par ex., 'Deployment' ou 'StatefulSet'). |
| `termination_grace_period_seconds` | `30` | Oui | Période de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein du même espace de noms (par ex., false). |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvre le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (persistante par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé depuis d'autres clusters GKE du même parc (fleet). Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection du cluster. Stratégie de choix du cluster cible (par ex., 'explicit', 'round-robin' ou 'primary'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Sous-réseau de cluster intégré. Clusters intégrés uniquement ; ne jamais modifier après la création. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Substitution du sous-réseau VPC intégré. Intégré uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Substitution de la plage de pods du cluster intégré. Intégré uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Substitution de la plage de services du cluster intégré. Intégré uniquement ; les trois substitutions doivent être définies ensemble (vérification au moment du plan). |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**`enable_multi_cluster_service`** se trouve également dans ce groupe, mais il est **inerte** : le wrapper le transmet au socle, qui déclare la variable sans jamais l'utiliser, de sorte qu'aucun `ServiceExport` n'est créé quel que soit votre paramétrage. Ce lab ne le modifie pas.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 8080          # Moodle (Apache) has a single port
  protocol    = "TCP"
}]
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->8080/TCP, metrics 9090->8080/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health.php"     # 200
```

Connectez-vous ensuite à Moodle et ouvrez un cours : la connexion prouve que le pod atteint toujours Redis (sessions) et la page prouve qu'il atteint toujours Cloud SQL via le proxy. Le port supplémentaire se trouve uniquement sur le Service (la Gateway achemine le port 443 vers le port principal).

La NetworkPolicy autorise explicitement les plages de l'équilibreur de charge et des sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 conserve l'adresse IP du client), le DNS, HTTPS vers les API Google, l'accès sortant vers l'IP privée Cloud SQL réelle et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une montée de version : deux pods se chevauchent brièvement. Avec NFS monté, c'est précisément la situation que l'élément `Recreate` déduit évite.
- `service_type` n'a aucun effet visible lorsque la Gateway est active : le Service est créé en tant que `ClusterIP` de toute façon (Lab 19). Accédez-y directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- Activez la segmentation uniquement après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que le 443, un autre espace de noms) est bloqué. Pour Moodle, cela inclut les e-mails sortants sur le port 587 ou 25 une fois que vous configurez SMTP, ainsi que les téléchargements de plugins ou de packs de langues à partir d'hôtes non-Google — déduit des règles de politique, non testé.
- `extra_service_ports` doit rester en mode TCP uniquement sur un Service LoadBalancer — mélanger UDP bloque définitivement le Service.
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

> **Objectif :** attribuer à chaque réplica son propre disque de bloc persistant en basculant la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, puis relire le marqueur depuis le réplica de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active le Persistent Volume Claim pour le StatefulSet. Utilisé uniquement lorsque workoad_type est défini sur 'StatefulSet'. (par ex. false) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement de montage du PVC — requis lorsqu'il est activé ; doit être différent de `nfs_mount_path` et de tout point de montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | Kubernetes StorageClass utilisé pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez vide pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (par ex. true) |
| `stateful_pod_management_policy` | `null` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` | Oui | `RollingUpdate` ou `OnDelete`. |
| `stateful_fs_group` | `0` | Oui | Pod `fsGroup` : Kubernetes rend le volume accessible en écriture pour ce groupe (GID) et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application sans privilèges root d'écrire. |

**Sur ce module, le PVC constitue uniquement un exercice sur les mécanismes.** Le composant `moodledata` de Moodle suit
`MOODLE_DATA_DIR`, que le wrapper lie à `nfs_mount_path` (`/mnt/nfs`), de sorte que Moodle n'écrit
rien dans `/srv/appdata` ; le fichier marqueur ci-dessous est le vôtre. Des disques par pod ne constitueraient pas non plus la bonne
destination pour `moodledata`, que chaque pod doit partager.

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
stateful_fs_group              = 1000            # kubectl exec runs as root, so the marker writes either way
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas sécurisés pour les mises à jour (update-safe). Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une brève interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health.php"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue avec les compagnons de taille/chemin s'ils sont absents.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` démarre uniquement une fois que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez le NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement à la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert (apply) mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut s'appuie sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue du provider). Le changement a généralement été appliqué : relancez **Apply** à l'identique ; l'opération se termine.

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

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut utiliser, avec un dimensionnement permettant aux déploiements normaux de tenir.

**Vous allez :** créer un ResourceQuota avec de la marge · lire l'utilisation en direct par rapport à celui-ci · constater que le plan rejette une valeur mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée le ResourceQuota `app-quota` dans l'espace de noms. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes (requests) CPU pour l'ensemble des pods (vide = pas de limite). |
| `quota_cpu_limits` | `""` | Oui | Total des limites (limits) CPU ; ≥ requêtes. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes mémoire. **Suffixe binaire requis** — un entier brut représente des octets et est rejeté au moment du plan. |
| `quota_memory_limits` | `""` | Oui | Total des limites mémoire ; ≥ requêtes. Suffixe binaire requis. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods (inclut les pods Job et CronJob). |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "6"       # >= 2x what Moodle (2 vCPU) + sidecar + jobs request,
quota_cpu_limits      = "12"      # so a surge pod or a Job can still be admitted
quota_memory_requests = "12Gi"    # binary suffix: "12Gi", never "12"; Moodle's pod is 4Gi
quota_memory_limits   = "24Gi"
quota_max_pods        = "20"
quota_max_services    = "10"
quota_max_pvcs        = "5"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Apply**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` affiche le ou les pods en cours d'exécution — application plus sidecar proxy — largement en dessous de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant que quoi que ce soit ne change.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les Jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective :** Maintenir l'application accessible lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre domaines de pannes.

**Vous allez :** exécuter deux réplicas avec un PDB autorisant exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification des pods · découvrir quelles valeurs de PDB bloquent définitivement les vidanges (drains).
**Temps :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée le PDB `<PREFIX>-pdb`. Ignoré automatiquement lorsque `max_instance_count` vaut 1. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester actif. Un nombre doit être strictement inférieur à `max_instance_count` (vérification au moment du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes de zone et de nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester en attente [Pending]) ; `false` = `ScheduleAnyway`. |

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

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un rollout) et le HPA passe à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous pouvez rencontrer l'erreur du fournisseur "Missing Resource Identity" — relancez **Update**.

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

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica s'arrondit à un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les vidanges de nœuds.
- `topology_spread_strict = true` avec deux réplicas parvient généralement à se planifier sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque toutes les vidanges et mises à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 0
max_instance_count     = 5
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objective :** comprendre les sondes de Moodle et pourquoi son chemin de vivacité détermine si la Gateway le dessert, voir ce que son fichier de santé statique prouve et ne prouve pas, puis ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes en direct et le bilan de santé de la Gateway · voir quelles variables de sonde sont
actives sur ce module · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :**
l'élément `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Sondes de vivacité **et** de disponibilité (readiness) (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque la Gateway est active (labs 19 à 21), elle pilote également l'élément `HealthCheckPolicy` de l'équilibreur de charge. Lorsque App_GKE est déployé directement, il s'agit de la variable active. |
| `startup_probe_config` | voir `variables.tf` | Oui | Sonde de démarrage (startup probe) : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Surveille la disponibilité du service et envoie des alertes en cas d'échec. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes, qui détermine à quel moment le conteneur Moodle est prêt à recevoir du trafic après son démarrage. Kubernetes ne route pas de requêtes vers le pod tant que cette sonde n'a pas réussi. Moodle nécessite un failure_threshold élevé pour laisser le temps aux mises à niveau du schéma de base de données et à l'initialisation du cache lors du premier démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/health.php", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes, qui vérifie périodiquement si le conteneur Moodle en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. Le point de terminaison '/health.php' confirme que Moodle et sa connexion à la base de données sont opérationnels. Exemple : &#123; enabled = true, type = "HTTP", path = "/health.php", initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod par le biais de la configuration Moodle. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce module. `liveness_probe` pilote les sondes de vivacité *et* de disponibilité (readiness) de kubelet et, comme le socle la reflète dans l'élément `HealthCheckPolicy` de la Gateway, la sonde de santé de l'équilibreur de charge également. Cette vérification exige un **code 200 littéral**, tandis que kubelet accepte n'importe quel code 2xx ou 3xx — d'où l'importance du chemin d'accès :

- `startup_probe` : HTTP `/health.php`, immédiatement, toutes les 30 s, 20 échecs autorisés (environ dix minutes). Lors d'un premier déploiement, elle échoue jusqu'à ce que le job `moodle-install` soit terminé ; le pod peut être redémarré une fois entre-temps, ce qui ne pose aucun problème.
- `liveness_probe` : HTTP `/health.php`, délai initial de 120 s, toutes les 60 s, trois échecs.

`/health.php` est un fichier PHP statique qui renvoie toujours `200 OK`, de sorte que la sonde de santé de la Gateway reçoit son code 200 littéral. Les pages de Moodle ne conviendraient pas : elles redirigent lorsqu'elles sont interrogées sous un autre nom d'hôte que `wwwroot`, comme le fait une sonde. Le revers de la médaille est que ni les sondes ni la Gateway ne remarquent lorsque Moodle lui-même est défaillant (pas de base de données, pas de Redis, `moodledata` saturé) : les descriptions des deux variables de sonde affirment que le chemin reflète l'état de la base de données, ce qui n'est pas le cas. L'élément `config.php` de Moodle répond également à toute requête dont l'agent utilisateur (user agent) contient `GoogleHC` par un simple `ok`, mais `/health.php` ne charge pas `config.php`, de sorte que cette branche n'est pas ce qui maintient la Gateway en bonne santé ici.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/health.php"           # answers 200 on every host name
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

**Update**. Un test de disponibilité et une règle d'alerte sont créés ; le pod n'est pas modifié. ~3–5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /health.php  /health.php  /health.php
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /health.php

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health.php   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config` et appliquez : les sondes du pod et l'élément `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active.
- Exécutez la sonde de la même manière que kubelet (tâche 2, étape 3) sur `/` et `/health.php` et comparez les codes d'état.
- Une page Moodle telle que `/login/index.php` constituerait un test de disponibilité plus robuste ; confirmez avec `curl` via `$URL` qu'elle renvoie 200 (et non une redirection) avant de l'utiliser. Conservez la sonde de **vivacité** sur `/health.php` : Moodle répond par une erreur 503 sur ses propres pages lors des mises à niveau, ce qui entraînerait le redémarrage du pod.

#### Points de vigilance {#watch-out-for-8}

- **Ne définissez pas `liveness_probe.path` sur `/`**, ni sur aucun chemin qui redirige ou renvoie 204. Le pod reste prêt (Ready) et l'élément `kubectl` a l'air sain, tandis que la Gateway renvoie une erreur 503.
- Un test de disponibilité n'accepte que les codes 2xx. Son élément `uptime_check_config.path` par défaut est `/` ; `/health.php` est le chemin qui ne dépend pas des propres redirections de Moodle.
- Voir `gcloud compute backend-services get-health` afficher `EMPTY` n'apporte aucune information utile ; seule la réponse HTTP via la Gateway constitue le signal pertinent.

#### Rétablir {#revert-8}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objective :** exécutez des jobs d'installation ponctuels dans un ordre contrôlé, un CronJob planifié et un service complémentaire (sibling) que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs à côté des jobs par défaut (`db-init` et `nfs-init` sont illustrés dans l'exemple) · ajouter un CronJob et l'exécuter à la demande · ajouter un service complémentaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation ponctuels exécutés avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), ce qui équivaut à false par défaut ici ; ainsi, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, sans attendre que ce dernier réussisse — les deux pods s'exécutent alors en concurrence. Mesuré : un job de base effectuant une pause (sleep) de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Jobs planifiés (cron) exécutés dans le cluster selon une périodicité récurrente. |
| `additional_services` | `[]` | **Non** | Services compagnons supplémentaires déployés aux côtés de l'application. Supprimer une entrée disposant d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in job of this name
    name             = "db-init"
    description      = "Initialize Moodle Database"
    image            = "postgres:15-alpine"
    script_path      = "../Moodle_Common/scripts/db-init.sh"
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
    execute_on_apply = true
    max_retries      = 3
    timeout_seconds  = 600
  },
  {                                   # optional: replaces the built-in job of this name
    name             = "nfs-init"
    description      = "Initialize NFS Permissions"
    image            = "ubuntu:24.04"
    script_path      = "../Moodle_Common/scripts/nfs-init.sh"
    mount_nfs        = true
    needs_db         = false
    execute_on_apply = true
    max_retries      = 3
    timeout_seconds  = 300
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

**Mise à jour**. Nouveaux jobs, CronJob, Deployment + Service pour `nginx`, et déploiement progressif (rollout) de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** du job ; seul `execute_on_apply = true` oblige Terraform à attendre son **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle provoque un échec du plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les éléments `db-init`, `nfs-init` et `moodle-install` propres au module s'exécutent toujours, que vous les listiez ou non. Un job personnel portant le même nom **remplace** celui intégré, modifiez donc ces entrées avec précaution. Un job personnel sans `depends_on_jobs` est créé après `db-init` et `nfs-init` ; nommez `moodle-install` à cet endroit s'il nécessite un Moodle installé.
- Le cron Moodle propre au module n'est pas une entrée `cron_jobs` : il s'agit d'un job Cloud Scheduler (`…-moodle-cron`, chaque minute, `POST $URL/admin/cron.php` avec le mot de passe du cron dans le corps de la requête) qu'aucune variable ne contrôle. C'est ce qui exécute les tâches planifiées de Moodle : l'élément `config.php` de l'image active le cron web et configure son mot de passe, il n'y a donc rien à paramétrer dans Moodle. L'image possède également sa propre entrée `cron` horaire, mais celle-ci est lancée sans les paramètres de base de données ; ne vous y fiez donc pas (d'après le code ; non testé).
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons sont facturés comme n'importe quel pod. Moodle lui-même n'utilise pas `NGINX_URL` ; cela illustre uniquement le mécanisme.
- Le job `db-init` crée le rôle, la base de données et `pg_trgm` de Moodle, et applique les attributions de propriété et de schéma. Un job personnel nommé `db-init` doit faire de même.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []           # back to the module's own definitions
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objective :** activez Binary Authorization pour cette application, observez ce qu'elle fait et ne fait pas, et comprenez comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour le CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour le CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour le CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer le déclencheur Cloud Build automatisé pour la CI/CD. Lorsqu'il est activé, les pushes vers la branche main compileront et déploieront automatiquement votre application (par ex., false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par ex., 'https://github.com/username/repo'). Requis lors de l'utilisation de déclencheurs Cloud Build pour des déploiements automatisés. |
| `github_token` | `""` | Oui | Token d'accès personnel (PAT) GitHub. Requis lorsque enable_cicd_trigger est défini sur true. Pour le générer : https://github.com/settings/tokens -> Generate new token (classic). Portées (scopes) : repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. Pour le trouver, rendez-vous sur https://github.com/settings/installations -> Configure Google Cloud Build -> Copiez l'ID depuis l'URL (par ex., .../installations/12345678). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Configurez les expressions régulières de branches, les fichiers inclus/ignorés et les paramètres de build. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy (effectuant un déploiement en dev automatiquement) au lieu de déployer directement sur GKE. Effectuez la promotion vers staging et prod via la console Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes (stages) du pipeline Cloud Deploy. Chaque étape définit une cible d'espace de noms GKE et des contrôles de promotion optionnels. Les noms des étapes deviennent des noms de profils Skaffold et doivent être uniques. Valeur par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images sont refusées uniquement lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (l'interface avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image n'ayant pas été signée par chaque attestor de la politique, retours arrière (rollbacks) compris. `Services_GCP` possède son propre attestor, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Testez ceci uniquement dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Constater que le partage NFS constitue la solution `moodledata` de Moodle, prouver qu'un fichier de cours importé survit au remplacement d'un réplica, et comprendre que la VM NFS héberge également le serveur Redis de Moodle.

**Ce que vous allez faire :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume et observer `moodledata` suivre le mouvement · importer, redémarrer, lire · comparer `NFS_SERVER_IP` avec l'hôte Redis · définir le délai d'expiration du job.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre délimité à l'application `/share/<SERVICE>`) dans le réplica et les jobs qui le demandent. Rend également disponible l'hôte Redis par défaut. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (vérification au moment du plan). |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Utiliser une VM NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

**Le partage est l'élément `moodledata` de Moodle.** La configuration `config.php` de Moodle définit `dataroot` à partir de `MOODLE_DATA_DIR`, et le wrapper lie cette valeur à `nfs_mount_path` (valeur par défaut : `/mnt/nfs`). Ainsi, les fichiers importés, les caches et les fichiers temporaires de chaque réplica résident sur le partage, et `dataroot` suit le point de montage partout où vous le déplacez. Le répertoire du partage sur le serveur ne dépend pas du chemin de montage ; déplacer le point de montage conserve donc les mêmes fichiers. C'est également la raison pour laquelle le Deployment utilise la stratégie `Recreate`, et la VM du serveur NFS héberge le service Redis qui détient les sessions de Moodle (Lab 15). À chaque démarrage, le point d'entrée de l'image parcourt `moodledata` à la recherche de fichiers ayant un autre propriétaire et les attribue à `www-data`. Sur un site important, cela allonge le démarrage, ce qui est pris en compte par l'enveloppe de la sonde de disponibilité (readiness) de dix minutes.

Le job `nfs-init` crée `filedir`, `temp`, `cache` et `localcache` sous `nfs_mount_path` sur le partage et les attribue à l'utilisateur du serveur web.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/moodledata"    # MOODLE_DATA_DIR (dataroot) follows it
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour (Update)**. Le modèle de réplica (pod template) change et le réplica est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/moodledata   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $MOODLE_DATA_DIR; df -h "$MOODLE_DATA_DIR"; ls "$MOODLE_DATA_DIR"'
# /srv/moodledata, an NFS filesystem (server:/share/<SERVICE>), Moodle's filedir, cache, …

# Persistence across a pod replacement: upload a small file to a course as the administrator
# (a File resource), then:
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
# reopen the course in the browser and download the file — it must still be there

# NFS also carries Moodle's Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST MOODLE_REDIS=$MOODLE_REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Définir `enable_nfs = false` : le plan échoue, car Moodle n'aurait aucun endroit où stocker ses fichiers (et l'hôte Redis par défaut **est** le serveur NFS).
- Explorer le contenu de `moodledata` avec `kubectl exec … -- du -sh "$MOODLE_DATA_DIR"/*` pour voir quelles parties augmentent (`filedir` stocke les fichiers importés par hachage de contenu).

#### Points de vigilance {#watch-out-for-11}

- **`enable_nfs` ne peut pas être désactivé sur Moodle** : le plan le refuse (*"Moodle keeps its uploaded files in nfs_mount_path, and nothing is mounted there"*).
- Le déploiement (rollout) consécutif à une modification de montage attend la vérification des propriétaires et les sondes ; patientez avant de conclure qu'il est bloqué.

#### Rétablir {#revert-11}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Les fichiers de Moodle restent sur le partage (`/share/<SERVICE>`) pendant toute la durée ; ils sont supprimés lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket applicatif, le monter dans le réplica à l'aide du pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif sans privilèges (non-root), et le chiffrer à l'aide d'une clé gérée par le client.

**Ce que vous allez faire :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le réplica et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à provisionner pour l'application — chaque entrée définit un suffixe de nom, un emplacement, une classe de stockage, le versionnement et les contrôles d'accès. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE. Spécifiez le nom du volume, le nom du bucket (null pour une création automatique), le chemin de montage, le mode lecture seule et les options de montage. Exemple : [&#123; name = "value", bucket_name = null, mount_path = "value", readonly = false, mount_options = "value" }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS, et définit CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle n'est appliquée qu'à un registre créé par ce module lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection de rétention d'image — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

**Moodle ne lit ni n'écrit dans ces buckets par défaut.** Le bucket par défaut `data` et le bucket `moodle-data` de la configuration de Moodle sont créés mais non montés ; Moodle conserve ses lignes dans PostgreSQL et ses fichiers dans `moodledata` sur NFS (Lab 13). L'élément `config.php` de Moodle peut charger des thèmes ou des plugins à partir d'un bucket monté si vous définissez `MOODLE_THEME_DIR` ou `MOODLE_PLUGIN_DIR` (Lab 5) sur le chemin de montage. Ne pointez jamais `moodledata` vers un bucket : Moodle nécessite un verrouillage de fichiers que le stockage d'objets ne fournit pas.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # keep the default bucket
  {
    name_suffix        = "assets"      # -> gs://gcs-<SERVICE>-assets
    versioning_enabled = true
  },
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid 33 is www-data,
  # the user Apache (and so Moodle) runs as
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=33", "gid=33", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour (Update)** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas protégés contre les mises à jour). Un bucket et potentiellement une clé KMS sont créés, et le réplica est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket** et ne pas se limiter à réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs sans privilèges (non-root), ce à quoi servent les options `uid`/`gid`. `kubectl exec` s'exécute en tant que root, de sorte que l'écriture de la sonde ci-dessus réussit dans les deux cas ; le code PHP propre à Moodle s'exécute en tant que `www-data` (UID 33) sous Apache et nécessite `uid=33`/`gid=33` pour écrire. Vérifiez avec `kubectl exec … -- su -s /bin/sh www-data -c 'touch /srv/gcs/www.txt'`.
- Importez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et répertoriez-le depuis le réplica après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** sécurisé contre les mises à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Découvrir quelles variables Redis sont lues par le gestionnaire de sessions de Moodle, celles que le module socle ajoute en plus, et comment un mot de passe parvient jusqu'à Moodle.

**Vous allez :** lire les variables Redis de Moodle et du socle dans le pod · prouver que les sessions fonctionnent de bout en bout · voir (sans appliquer les modifications sur le serveur Redis partagé) ce que changeraient `redis_port` et `redis_auth`.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `enable_nfs = true` (par défaut) ou `redis_host`, car l'hôte Redis par défaut est le serveur NFS.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | Oui | Active Redis comme magasin de sessions et cache d'application pour Moodle. Lorsqu'elle est activée et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Fortement recommandé pour les déploiements de production avec plusieurs instances afin de garantir un traitement cohérent des sessions entre les révisions de Cloud Run. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Moodle pour le stockage des sessions et le cache. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est vrai. Remplacez-le par un hôte Redis externe tel qu'une instance Memorystore (ex. : '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis. Moodle l'utilise pour se connecter lors des opérations de session et de cache (ex. : '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée (AUTH), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform ; restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

Conservez les valeurs par défaut — Redis est déjà actif pour Moodle, hébergé par la VM du serveur NFS :

```hcl
enable_redis = true
redis_host   = ""          # empty = the NFS server VM
redis_port   = "6379"
redis_auth   = ""
```

**Ce que Moodle fait avec Redis ici.** Sessions uniquement : le paramètre `config.php` de Moodle bascule sur le gestionnaire de sessions Redis lorsque `MOODLE_REDIS_ENABLED` est défini sur `true`, en utilisant `MOODLE_REDIS_HOST`, `MOODLE_REDIS_PORT` et `MOODLE_REDIS_PASSWORD`. Cela ne configure pas le cache d'application de Moodle (MUC) ; celui-ci se paramètre dans les pages d'administration de Moodle. Le wrapper définit `MOODLE_REDIS_HOST` sur `redis_host`, ou sur `$(NFS_SERVER_IP)` si cette dernière est vide, ce que Kubernetes développe à partir de la variable `NFS_SERVER_IP` du pod (et que le point d'entrée de l'image résout en repli). Le Redis par défaut écoute sur le port 6379. Sur un nouveau locataire (tenant), il demande un mot de passe ; la plateforme transmet d'elle-même le mot de passe du locataire à Moodle (`RAD_REDIS_PASSWORD`), vous pouvez donc laisser `redis_auth` vide. Modifier `redis_port` ou `redis_auth` par rapport au Redis par défaut interrompt toutes les connexions tant que les sondes restent au vert. Ne les modifiez qu'en faisant pointer `redis_host` vers un serveur Redis qui utilise réellement ces valeurs.

#### Étape 2 — Appliquer {#step-2--apply-13}

Rien à appliquer si les valeurs sont inchangées ; sinon, cliquez sur **Update** (le pod redémarre, environ 5 minutes).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# MOODLE_REDIS_ENABLED  true
# MOODLE_REDIS_HOST     $(NFS_SERVER_IP)   (expanded by Kubernetes in the running pod)
# MOODLE_REDIS_PORT     6379
# REDIS_HOST            10.x.x.x           (foundation; Moodle does not read it)
# REDIS_PORT / REDIS_URL                   (foundation; Moodle does not read them)
# RAD_REDIS_*                              (only when the tenant's Redis has a password; Moodle reads it)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo MOODLE_REDIS_HOST=$MOODLE_REDIS_HOST NFS_SERVER_IP=$NFS_SERVER_IP'
```

Vérifiez que `MOODLE_REDIS_HOST` est égal à `NFS_SERVER_IP` à l'intérieur du pod. Connectez-vous ensuite à Moodle et ouvrez une deuxième page : rester connecté — y compris après `kubectl rollout restart "$WL" -n "$NS"` — prouve que les sessions résident dans Redis et non dans le pod.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : `MOODLE_REDIS_ENABLED` devient `false`, les variables `REDIS_*` du socle disparaissent, tous les utilisateurs sont déconnectés une fois, et Moodle conserve les nouvelles sessions sous forme de fichiers dans `moodledata` sur le partage NFS (ce qui fonctionne toujours entre les pods).
- Faites pointer `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis managé. Avec un mot de passe, `redis_auth` parvient à Moodle sous la forme `MOODLE_REDIS_PASSWORD` via le Secret explicite du module (et le socle bascule `REDIS_URL` en `REDIS_AUTH`). Lu à partir du code ; non testé.

#### Points de vigilance {#watch-out-for-13}

- Une panne de Redis interrompt toutes les connexions pendant que `/health.php`, les sondes et la Gateway restent opérationnels.
- Faire pointer `redis_host` vers une adresse inexistante se déploie correctement et échoue uniquement au sein de l'application. Si la segmentation réseau (Lab 6) est active, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = true
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Configuration de la base de données (Groupe 16) {#lab-16--database-configuration-group-16}

> **Objectif :** Adapter la connexion à la base de données aux noms de variables attendus par une application, comprendre quelles configurations de base de données sont inactives ou dangereuses, et exécuter une rotation réelle de mot de passe.

**Vous allez :** ajouter des variables d'environnement alias pour l'hôte, l'utilisateur, le nom, le port et le mot de passe · confirmer que `application_database_name`/`user` ne renomment rien · activer la rotation automatique des mots de passe, la déclencher et confirmer que l'application se reconnecte.
**Durée :** 40 min · **Coût :** faible (un Cloud Run Job de rotation, un service de répartition et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **Non** | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou des versions spécifiques telles que MYSQL_8_0, POSTGRES_15) (ex. : 'MYSQL' ou 'POSTGRES'). |
| `application_database_name` | `"gkeapp"` | Oui | Nom de la base de données de l'application. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets bas (1 à 63 caractères). Le nom réel de la base de données inclut l'ID du locataire et l'ID de déploiement pour garantir l'unicité (ex. : "gkeapp"). REMARQUE : cette valeur ne sert PAS à nommer la base de données. Les deux socles déduisent le nom réel de la base de données du NOM DU SERVICE uniquement (database_name_full, avec les tirets remplacés par des tirets bas), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée pour des raisons de compatibilité et INACTIVE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"gkeapp"` | Oui | Utilisateur de la base de données de l'application. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets bas (1 à 32 caractères). L'utilisateur réel de la base de données inclut l'ID du locataire et l'ID de déploiement pour garantir l'unicité (ex. : "gkeapp"). REMARQUE : cette valeur ne sert PAS à nommer l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel du NOM DU SERVICE uniquement (database_user_full, avec les tirets remplacés par des tirets bas), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservée pour des raisons de compatibilité et INACTIVE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16 à 64). **La modifier sur un déploiement en cours d'exécution rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit réexécuté. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation automatique des extensions PostgreSQL. Applicable uniquement lors de l'utilisation de bases de données PostgreSQL (ex. : false). |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer (ex. : ['postgis', 'uuid-ossp', 'pg_trgm']). Extensions courantes : postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation automatique des plugins et composants MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL (ex. : false). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer (ex. : ['audit_log', 'validate_password']). Plugins courants : validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation des mots de passe de base de données. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer la charge de travail pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte (ex. : 90). |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `db_name` | `"moodle"` | Oui | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL pour Moodle. Injecté dans Moodle en tant que paramètre de connexion à la base de données (ex. : 'moodle', 'moodle_prod'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `db_user` | `"moodle"` | Oui | Nom d'utilisateur de la base de données PostgreSQL créé pour Moodle. Injecté dans l'application Moodle pour l'authentification à la base de données (ex. : 'moodle', 'moodle_svc'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Notes spécifiques à Moodle.**

- `db_name` et `db_user` ne sont **pas utilisés pour le nommage** : le socle crée la base de données et l'utilisateur sous des noms dérivés du nom du service et les injecte en tant que `DB_NAME` et `DB_USER`, que lit le fichier de configuration `config.php` de Moodle. L'étape ci-dessous prouve que `db_name`/`db_user` ne créent rien.
- Moodle se connecte à `DB_HOST` = `127.0.0.1`, le sidecar Cloud SQL Auth Proxy (le wrapper force `enable_cloudsql_volume = true`), sur le port `DB_PORT`.
- `pg_trgm` est installé par le module lui-même : la configuration de Moodle active le job d'extension du socle via `["pg_trgm"]` (les champs `enable_postgres_extensions = false` et `postgres_extensions` vide du formulaire y sont simplement ajoutés), et `db-init` le crée également. Pour le voir, exécutez `SELECT extname FROM pg_extension;` sur la base de données de l'application dans Cloud SQL Studio.
- `database_type` est **inactif** : le socle récupère le moteur à partir de la configuration de Moodle (`POSTGRES_15`), et `config.php` force en dur `dbtype = 'pgsql'`. `enable_mysql_plugins` et `mysql_plugins` ne s'appliquent pas.
- Moodle n'a pas besoin des alias `DB_*` ; ceux présentés ci-dessous illustrent uniquement le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
db_name                        = "labgkedb"          # set to prove it is inert
db_user                        = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Le pod redémarre avec les nouvelles variables d'environnement ; le job de rotation, le répartiteur et le déclencheur sont créés. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

À présent, effectuez une rotation réelle du mot de passe, puis faites en sorte que l'application le prenne en compte :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
curl -s "$URL/login/index.php" | grep -i -E "error reading from database|database connection failed" || echo "no Moodle DB error"
```

Connectez-vous ensuite à Moodle et ouvrez un cours — cette page interroge la base de données avec le nouveau mot de passe, que `config.php` lit à partir de `DB_PASSWORD` dans le pod redémarré. `/health.php` n'interagit pas avec la base de données, son code 200 ne prouve donc rien ici.

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)" | head -3
```

#### Pour aller plus loin {#explore-further-14}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` provoque l'échec du plan — lisez l'erreur ; rien n'est modifié.
- `enable_postgres_extensions = true` avec `database_type = "MYSQL"` provoque l'échec du plan.

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit une nouvelle version de secret alors que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — toutes les connexions échouent jusqu'à ce que `db-create` soit réexécuté. Utilisez plutôt la rotation.
- Après une rotation, les pods conservent le mot de passe avec lequel ils ont démarré. Les nouvelles connexions à la base de données provenant d'un pod non redémarré échouent dès que l'ancien mot de passe cesse de fonctionner ; redémarrez la charge de travail après l'intervalle de synchronisation (l'étape ci-dessus s'en charge).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent en `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume à l'adresse IP privée de l'instance — ne présumez pas qu'elles correspondent d'une plateforme à l'autre.

#### Rétablir {#revert-14}

```hcl
db_name                       = "moodle"
db_user                       = "moodle"
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
db_password_env_var_name      = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

La désactivation de la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (ayant subi la rotation) reste valide.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'export de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning et la rétention du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir quel fichier une restauration lit.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare une sauvegarde d'exemple pour Moodle.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatiques de la base de données et de NFS (par exemple, '0 2 * * *' pour tous les jours à 2 h du matin). Laissez vide pour désactiver les sauvegardes planifiées. |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique de la sauvegarde de la base de données pendant le déploiement. Le fichier est lu depuis le bucket de sauvegardes. (par exemple, false) |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip' ou 'auto'. Le format 'auto' le détecte à partir de l'extension du fichier. (par exemple, 'sql' ou 'tar') |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas un URI gs:// : le module construit lui-même l'URI. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est défini sur true. (par exemple, 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**Quel fichier une restauration lit.** L'importation lit `backup_file`, un nom de fichier simple situé dans
`gs://gcs-$SERVICE-backups/` (par défaut `backup.sql`), que ce module affiche sur le formulaire ; un URI
`gs://` complet à cet endroit est incorrect. Rien ne prépare ce fichier pour Moodle ; voir la section *Pour aller plus loin*. L'export
ne contient que la base de données de Moodle (cours, utilisateurs, notes et *métadonnées* de fichiers). Les fichiers proprement dits
se trouvent dans `moodledata` sur le partage NFS et n'y figurent pas ; par conséquent, une base de données restaurée sans son
partage `moodledata` correspondant affichera des fichiers manquants.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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
- **Restauration (lu dans le code, non exécuté sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec d'autres valeurs pour `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement en configurant `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Moodle vérifie la version de la base de données au chargement de la page suivante ; un dump provenant d'une version de Moodle plus récente que celle de l'image ne s'exécutera pas.

#### Points de vigilance {#watch-out-for-15}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* (contient déjà des tables, la sauvegarde n'a donc pas été restaurée) et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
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

**Vous allez :** préparer deux scripts dont l'ordre a de l'importance · les exécuter en tant qu'utilisateur de l'application · lire les journaux du Job prouvant le respect de l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Utile pour initialiser des données, créer des schémas supplémentaires ou exécuter du DDL personnalisé. (par exemple, false) |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://, par exemple 'my-bucket'). Utilisé uniquement lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL (par exemple, 'scripts/init/'). Les scripts seront exécutés par ordre alphabétique. Nommez les scripts avec des préfixes numériques pour définir l'ordre (par exemple, 001_schema.sql, 002_data.sql). Par exemple, 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. Activez cette option pour les scripts qui nécessitent des privilèges élevés (par exemple, la création d'utilisateurs ou l'installation d'extensions). (par exemple, false) |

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

*Vérifié sur `Odoo_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque de sorte que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez vos scripts réels de manière à ce qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quels cas le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera en sorte que le Job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre le load balancer de l'API Gateway derrière lequel Moodle s'exécute déjà, le déplacer (ainsi que la variable `wwwroot` de Moodle) vers votre propre domaine si vous en avez un, et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et le test de santé créés par le socle · éventuellement basculer sur votre propre domaine et voir la variable `wwwroot` de Moodle suivre ce changement · apprendre l'effet d'un renommage de l'IP statique.
**Durée :** 30 min · **Coût :** un Application Load Balancer externe global et une IP statique globale — déjà inclus dans le socle · **Prérequis / configuration externe :** aucun pour la variable `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Utilisés pour cibler les règles de pare-feu VPC. Le tag par défaut « nfsserver » est requis pour la connectivité NFS lorsque enable_nfs est défini sur true. Ajoutez des tags supplémentaires si nécessaire pour des règles de pare-feu personnalisées (par ex., ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Définissez sur true pour activer la configuration d'un domaine personnalisé via l'API Kubernetes Gateway avec des certificats SSL. Lorsque cette option est activée, une Gateway dotée d'une IP statique est automatiquement provisionnée (par ex., false). |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (par ex., ['app.example.com', 'www.example.com']). Si enable_custom_domain est défini sur true et que cette liste est vide, un domaine nip.io basé sur l'IP statique générée automatiquement sera utilisé pour les tests. |
| `reserve_static_ip` | `true` | Oui | Réserve une IP externe statique pour une configuration de point de terminaison prévisible (true/false). Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique à partir du préfixe de la ressource. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy vers laquelle la Gateway route le trafic ; ignoré si Cloud Deploy n'est pas utilisé. |
| `network_name` | `""` | Oui | VPC à utiliser ; requis uniquement si plusieurs réseaux Services_GCP existent. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Moodle : le socle s'exécute déjà derrière la Gateway** (Tâche 1, étape 3), de sorte que leur application ne change rien. Utilisez ce lab pour inspecter la Gateway, puis soit la déplacer vers votre propre domaine (en configurant `application_domains = ["learn.example.com"]`, puis un enregistrement `A` pointant vers l'IP de la Gateway), soit, dans la section *Explore further*, la désactiver.

**Comment l'adresse de Moodle suit la Gateway.** La variable `wwwroot` de Moodle correspond à `GKE_SERVICE_URL`, que le socle définit sur `https://<first application domain>` (ou l'hôte `nip.io`). Par conséquent, un nouveau domaine déplace les liens de Moodle avec lui lors du prochain démarrage des pods, et Moodle redirige vers lui les requêtes destinées à tout autre hôte. Lorsqu'un domaine est défini, le wrapper configure également `ENABLE_REVERSE_PROXY = TRUE`, ce qui active le mode `reverseproxy` de Moodle. **Attendez-vous à ce que cela casse le site :** le cœur de Moodle refuse les requêtes dont l'hôte est égal à `wwwroot` lorsque `reverseproxy` est activé (*« Reverse proxy enabled so the server cannot be accessed directly »* — c'est ce qu'indique le commentaire `config.php` du module), or ici la Gateway transmet précisément cet hôte. Cela découle du code et n'a pas été testé ; si vous voyez ce message, définissez `environment_variables = { ENABLE_REVERSE_PROXY = "FALSE" }` et vérifiez dans le pod que la modification a bien pris effet, car la fusion de ces valeurs n'a pas non plus été vérifiée.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous avez défini un domaine : **Update** (attention : `enable_custom_domain` n'est pas update-safe). La Gateway `$PREFIX-gateway`, la ressource HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine y est ajouté. Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health.php

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health.php"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $ENABLE_REVERSE_PROXY'   # https://<a-b-c-d>.nip.io FALSE
```

L'enregistrement de test du 12/08/2026 a atteint l'application à travers cette Gateway ; avec `/health.php` comme chemin de sonde, le test de disponibilité obtient bien son code 200 littéral.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas de seconde porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods via IAP ou Cloud Armor. L'élément `NodePort` n'est pas converti et ses node ports ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** à l'aide de `enable_custom_domain = false` : le Service devient un véritable `LoadBalancer` doté de sa propre IP, et `GKE_SERVICE_URL` suit la nouvelle adresse au prochain démarrage des pods. La variable `wwwroot` de Moodle suit le mouvement, et les navigateurs y accèdent en HTTP simple (`sslproxy` est alors désactivé, car `config.php` ne l'active que pour un `https` `wwwroot`) — non testé sur ce module.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour Moodle.

#### Points de vigilance {#watch-out-for-17}

- La modification de l'adresse publique déplace la variable `wwwroot` de Moodle en même temps qu'elle. Les liens déjà présents dans le contenu des cours, les e-mails et les exportations de calendrier pointent vers l'ancienne adresse ; l'outil d'administration *Rechercher et remplacer* de Moodle permet de corriger les liens stockés.
- Le job cron Cloud Scheduler est créé avec l'URL du service au moment de l'apply ; après un changement d'adresse, vérifiez sa cible avec `gcloud scheduler jobs describe` (Lab 11).
- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec point résout également le nom mais ne possède pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Il s'agit de l'état du socle. Si vous avez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP globale, un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la Tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`. Supprimez tout enregistrement DNS que vous auriez créé (ainsi que toute variable `ENABLE_REVERSE_PROXY`).

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** exiger une connexion Google, restreinte à des utilisateurs ou groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · observer une requête anonyme redirigée vers la connexion Google et la réussite d'une session de navigateur autorisée.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (via la console uniquement — la création programmatique est dépréciée) ; la Gateway active (variable `enable_custom_domain = true` du Lab 19 ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 se déclencheront dans le cas contraire.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification et l'autorisation via la Kubernetes Gateway. Nécessite que enable_custom_domain ou enable_cdn soit défini sur true. IAP fournit une sécurité Zero Trust avec l'authentification Google, protégeant votre application avec un contrôle d'accès de niveau entreprise (par ex., false). |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail des utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Les utilisateurs doivent posséder un compte Google. Les comptes de service peuvent être utilisés pour un accès automatisé. |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (par ex., ['group:engineering@example.com']). L'utilisation de groupes simplifie la gestion des accès. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est défini sur true. Créez-le dans la console Google Cloud > APIs & Services > Credentials. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est défini sur true. Créez-le dans la console Google Cloud > APIs & Services > Credentials. |
| `iap_support_email` | `""` | Oui | Adresse e-mail du support affichée sur l'écran de consentement OAuth lorsque les utilisateurs sont redirigés pour s'authentifier via IAP. Requis lorsque enable_iap est défini sur true. Doit être une adresse e-mail valide ou une adresse de groupe Google (par ex., 'help@example.com'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** : configurez-le (sélectionnez *Internal* si votre projet se trouve au sein d'une organisation, sinon *External*), en y indiquant votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, sélectionnez **Web application**. Créez-le, puis modifiez-le pour ajouter l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant l'ID client par le nouveau).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *« When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication. »* — ainsi que le contrôle associé recherchant une identité autorisée. Renseignez-les ensuite et cliquez sur **Update**. Comptez 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez l'URL `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à la propre page de connexion de Moodle. Un utilisateur ne figurant pas sur la liste se voit présenter une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-18}

- **IAP bloque toute personne ne disposant pas d'une identité Google figurant sur la liste**, y compris les étudiants et les invités. IAP convient donc à un Moodle interne, et non à un Moodle ouvert au public.
- Le job cron Cloud Scheduler appelle la Gateway sans informations d'identification IAP. Par conséquent, lorsque IAP est activé, ses appels sont rejetés et les tâches planifiées de Moodle s'interrompent. Cela découle du code ; non testé.
- Essayez de définir `enable_cdn = true` avec IAP activé : le plan échoue — *« Cloud CDN and IAP cannot be enabled together. »*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un Service `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte qu'il n'y a pas de seconde adresse (voir la section *Explore further* du Lab 19) ; l'élément `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui ouvre également aux mêmes personnes les autres applications protégées par IAP dans le même projet.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de risquer de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

La transition de `curl` à `https://$HOST/health.php` permet à nouveau de recevoir le code 200. Supprimez le client OAuth dans la console si vous n'en avez plus l'utilité.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le comportement de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle (Gateway) avec un certificat `nip.io` même sans le lab 19) · trouver la règle (policy) associée au service backend de la passerelle · observer les sondes SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une règle Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge mondial (global load balancer) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la règle `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; blocage basé sur le débit à 500 req/min par IP à la priorité 2000 ; autorisation par défaut) et l'associe via la `GCPBackendPolicy`. Active la passerelle (Gateway). Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour autoriser (allowlist) des plages IP de bureaux ou de VPN pour un accès direct aux services ou à Cloud SQL. (par ex., ['203.0.113.0/24', '198.51.100.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Cloud Armor est activé, le module crée et attache toujours sa propre `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune règle n'est attachée. |
| `enable_cdn` | `false` | Oui | Définissez sur true pour activer Cloud CDN via GCPBackendPolicy afin d'accélérer la diffusion de contenu à l'échelle mondiale. Configure automatiquement l'API Gateway avec les paramètres CDN. (par ex., false) |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour (Update)** (attention : `enable_cloud_armor` n'est pas update-safe). Si la passerelle n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP de l'équilibreur de charge régional est libérée. ~10 minutes, plus le temps de délivrance du certificat.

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

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health.php"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est systématiquement attachée.
- Cloud Armor protège uniquement la passerelle (Gateway). Une IP L4 externe restante sur le Service (*Explore further* du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle de GKE, qui peut le réinitialiser lors d'une réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est détachée et supprimée ; si aucune autre fonctionnalité des groupes 19 à 21 ne maintient la passerelle, celle-ci est supprimée et une IP d'équilibreur de charge régional est à nouveau réservée (relisez `LB_IP`).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour le projet, et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsque défini sur true, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, empêchant ainsi l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements sensibles soumis à des exigences de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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

**Mise à jour (Update)** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application (apply) contient un avertissement lorsque le périmètre est ignoré, et les sorties (outputs) de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut perturber simultanément les téléchargements d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload** — controller, pods, autoscaler, disruption budget and volumes:

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, le mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne descend jamais en dessous de 1 réplica, `min_instance_count = 0` ne gare donc pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6).

3. **Update the application version** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée et les pods sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une courte interruption).

4. **Restart pods** pour appliquer des secrets pivotés ou une image re-poussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Re-run a database setup job** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspect the database** — l'instance partagée utilise une IP privée, vérifiez-la donc depuis la vue propre de l'application plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "error|redis|apache" | tail -10   # start-up and PHP errors
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de logs (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Moodle (Apache access and error logs)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de logs (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="moodle"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Load-balancer view** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'état de santé du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes du répartiteur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **The apply succeeded but there is no workload (no namespace, no pods).** Le module découvre le cluster et lit son statut en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture du statut échoue. Les anciennes versions considéraient cela comme "pas de cluster" et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff:** inspectez les événements et les logs :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **kill de sonde** (probe kill), et non une erreur de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (Task 2, étape 3).
- **Moodle shows `Error reading from database` or `Database connection failed`:** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement.
- **Pending pod:** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en expose pas sur son formulaire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** attendez 5 à 15 minutes après le `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP transitant par le répartiteur de charge (LB).
- **A setting "applied" but nothing changed:** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **StatefulSet update fails with "Missing Resource Identity After Update":** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la seconde exécution est allé au bout les deux fois.
- **Image build or mirror failed:** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **403 / permission errors from the app:** le pod s'exécute en tant que compte de service Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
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

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Moodle pour les tâches 3 à 6 {#moodle-specific-notes-for-tasks-36}

- **The pod does not become Ready, and its log says `Waiting for the moodle-install job to finish`.**
  L'installation ne s'est pas terminée. Lisez le log du job :
  `kubectl logs -n "$NS" job/"$SERVICE"-moodle-install --all-containers`. Après une première
  installation interrompue, le job signale une base de données partiellement remplie et ne modifie rien ; videz la base de données (ou
  supprimez le déploiement) et relancez-le.
- **Administrator password.** Utilisateur `admin`, mot de passe dans le secret `…-admin-password` (tâche 2). Il s'agit
  uniquement du premier mot de passe ; le secret n'est pas mis à jour lorsque vous le modifiez dans Moodle.
- **Upgrading Moodle.** Effectuez d'abord un export (lab 17), puis définissez `application_version` sur une version
  plus récente (lab 3). L'image est reconstruite à partir de ce tag GitHub et le job `moodle-install` met à jour
  la base de données ; les visiteurs voient une page de maintenance pendant ce temps. Une version plus ancienne est refusée.
- **Healthy pod and Gateway, broken Moodle.** `/health.php` est statique, de sorte que les sondes et la
  Gateway restent au vert lorsque la base de données, Redis ou `moodledata` est injoignable. Vérifiez une vraie page
  (`$URL/login/index.php`) et le log du pod.
- **Every sign-in fails or loops.** Les sessions se trouvent dans Redis sur la machine virtuelle (VM) serveur NFS (lab 15) : vérifiez que la
  VM est `RUNNING` et que `MOODLE_REDIS_HOST` dans le pod est égal à `NFS_SERVER_IP`.
- **"Reverse proxy enabled so the server cannot be accessed directly".** `ENABLE_REVERSE_PROXY` est
  `TRUE` parce que `application_domains` est défini, tandis que `wwwroot` est ce même domaine (lab 19).
- **Pages redirect to an old address.** Moodle redirige vers `wwwroot` (`GKE_SERVICE_URL`) ; après un
  changement de Gateway ou de domaine, redémarrez le pod pour qu'il lise la nouvelle valeur (lab 19).
- **Scheduled tasks never run.** L'appel du planificateur chaque minute les exécute (lab 11). Il est rejeté
  lorsque l'IAP est activé (lab 20), et il se dirige vers l'ancienne adresse après un changement d'adresse (lab 19). Vérifiez
  *Site administration → Server → Tasks → Scheduled tasks* pour la valeur *Last run* de chaque tâche.
- **Uploaded files missing.** Ils se trouvent sur le partage NFS (lab 13) : confirmez que la VM du serveur NFS est
  `RUNNING` et que le partage est monté sur `nfs_mount_path`.
- **Pod slow to become Ready.** À chaque démarrage, le point d'entrée vérifie le propriétaire des fichiers dans
  `moodledata` et attend jusqu'à cinq minutes qu'une mise à jour de base de données en attente se termine ; la sonde de vivacité (liveness) autorise
  environ dix minutes.
- **Tear-down.** La suppression du déploiement supprime la base de données Moodle — chaque cours, utilisateur et note
  — et `moodledata` sur le partage NFS disparaît avec le répertoire de partage de l'application. Effectuez d'abord un export
  (lab 17) et copiez `moodledata` hors du partage si vous prévoyez de le restaurer ailleurs.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ces éléments ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | La description du module. (ex. : "Moodle : déployer un système de gestion de l'apprentissage (LMS) évolutif sur Google Kubernetes Engine (GKE) Autopilot avec PostgreSQL 15 et un stockage GCS Fuse pour les supports de cours. Conçu pour les établissements d'enseignement afin de prendre en charge des milliers d'étudiants simultanés avec une infrastructure à mise à l'échelle automatique. Dispose de PHP 8.3/Apache, d'une installation automatisée, d'une optimisation de recherche pg_trgm, d'une gestion des sessions Redis, de tâches cron automatisées, de la prise en charge des annotations PDF et d'une optimisation des tests de santé. Inclut des sauvegardes automatisées pour les données de cours, des options de déploiement mondial et une diffusion de contenu haute performance. Idéal pour les écoles, les universités, la formation en entreprise et les plateformes d'apprentissage en ligne.") |
| `module_documentation` | see `variables.tf` | **No** | L'URL de la documentation du module (ex. : 'https://docs.radmodules.dev/docs/modules/Moodle_GKE'). |
| `module_dependency` | `["Services_GCP"]` | **No** | Spécifiez les noms des modules dont ce module dépend, dans l'ordre où ils doivent être déployés. (ex. : ["Services_GCP"]) |
| `requires_services` | see `variables.tf` | **No** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander d'elle-même. |
| `module_services` | see `variables.tf` | **No** | Spécifiez les services du module. (ex. : ["GKE Autopilot", "Kubernetes Deployments", "Kubernetes Services", "Cloud Build", "Artifact Registry", "Cloud Storage", "GCS Fuse CSI Driver", "Cloud SQL", "Cloud SQL Auth Proxy", "Filestore (NFS)", "VPC Network", "Secret Manager", "Workload Identity", "Cloud IAM", "Cloud Logging", "Cloud Monitoring", "Uptime Checks"]). |
| `credit_cost` | `175` | **No** | Spécifiez le coût du module. (ex. : 100) |
| `require_credit_purchases` | `false` | **No** | Définissez sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **No** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **No** | Définissez sur true pour permettre au module d'être disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **No** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées. |
| `shared_users` | `[]` | **No** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **No** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `impersonation_service_account` | `""` | Yes | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où le runner Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants du runner. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `resource_creator_identity` | see `variables.tf` | Yes | Le compte de service Terraform utilisé pour créer des ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes à injecter directement dans les Secret Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Yes | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, utilise le répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer lors de la fourniture de scripts personnalisés à partir d'un module wrapper. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **No** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le compartiment (bucket) de sauvegardes. Définir ceci ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes qu'un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai global du build. Définissez-le au moins à la durée d'exécution propre du job plus une marge. |
| `extra_service_ports` | `[]` | Yes | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, de sorte que sa définition n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Plan de contrôle du cluster intégré `/28`. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non du démarrage du pod. Sur Autopilot, cette distinction importe : le cluster se met à l'échelle à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, de sorte que la valeur par défaut propre à App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés |
| Lab 3 — Application Identity | Épingler `application_version`, tracer le build et le déploiement, et observer quels champs d'identité ce module ignore |
| Lab 4 — Runtime & Scaling | Mettre à l'échelle Moodle avec le HPA, comparer VPA et HPA, et observer le remplacement du pod suite à une modification de CPU ou de mémoire |
| Lab 5 — Environment Variables & Secrets | Injecter des configurations en clair et des secrets Secret Manager dans le pod, et constater que les valeurs ayant l'apparence de secrets sont automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, puis restreindre l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance via un cycle écriture-redémarrage-lecture |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms à l'aide d'un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner |
| Lab 9 — Reliability | Garantir la disponibilité de l'application pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas sur plusieurs zones |
| Lab 10 — Observability | Lire les sondes de Moodle, comprendre pourquoi sa statique `/health.php` maintient la passerelle en bonne santé, et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Enchaîner vos propres jobs après les jobs d'initialisation de Moodle, ajouter un CronJob planifié et un service auxiliaire que le pod de Moodle atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Constater que le partage NFS correspond à `moodledata` de Moodle, et prouver qu'un fichier de cours importé survit au remplacement d'un pod |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non root de l'application et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Identifier les variables Redis lues par le gestionnaire de sessions de Moodle et la manière dont `redis_auth` y accède |
| Lab 16 — Database Configuration | Identifier les paramètres de base de données qui nomment réellement la base de Moodle, lire son extension `pg_trgm` et effectuer une rotation réelle des mots de passe |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données Moodle |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel Moodle s'exécute déjà, le déplacer (ainsi que `wwwroot` de Moodle) vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de Moodle grâce à IAP |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor pour bloquer les injections SQL/XSS et limiter le taux de requêtes, et observer le rôle exact de `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit des journaux du projet et examiner un périmètre VPC Service Controls en mode simulation (dry-run) |
