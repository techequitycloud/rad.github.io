---
title: "Windmill sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Windmill sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Windmill_GKE.md @ ce7fdd13 sha256:60ebf137ee7c -->

# Windmill sur GKE Autopilot — Guide de lab {#windmill-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Windmill_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie à attendre le premier déploiement et le certificat ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 8 heures.

Windmill est une plateforme de développement open source pour les scripts, les flux, les plannings et les applications internes : vous écrivez un script en Python, TypeScript, Go, Bash ou SQL, et Windmill le transforme en API, en formulaire et en job planifié, exécuté par un pool de workers qui prennent les jobs dans une file d'attente sur PostgreSQL. Le module **Windmill on GKE** le déploie en tant que Kubernetes Deployment sur le cluster GKE Autopilot partagé, à l'écoute sur le port 8000, avec un sidecar Cloud SQL Auth Proxy vers Cloud SQL pour PostgreSQL 16. C'est une fine surcouche : les éléments spécifiques à Windmill proviennent de la configuration d'application Windmill partagée — une image personnalisée construite à partir de `ghcr.io/windmill-labs/windmill:<application_version>` dont le point d'entrée assemble les `DATABASE_URL` de Windmill à partir des variables `DB_*` de la plateforme, remplace le mot de passe par défaut du premier administrateur, puis exécute `windmill` ; les variables d'environnement `MODE=server,worker`, `NUM_WORKERS=3`, `WORKER_GROUP=default`, `DISABLE_NSJAIL=true`, `JSON_FMT=true` ; `BASE_INTERNAL_URL` défini sur l'adresse du Service dans le cluster et `BASE_URL` défini au démarrage sur l'adresse publique ; un job `db-init` qui crée l'utilisateur de base de données et la base de données **et lui accorde l'appartenance aux rôles `windmill_admin` et `windmill_user`** ; un bucket `data` ; et deux secrets générés (le mot de passe de l'administrateur et `WINDMILL_SMTP_PASS`, un espace réservé aléatoire). Tout le reste — la passerelle (Gateway) et le certificat, les secrets, les jobs, les sauvegardes, la sécurité et la surveillance — provient du module socle App_GKE.

Le serveur et les workers s'exécutent **dans le même conteneur**, de sorte que les pods constituent le pool de workers. Les valeurs par défaut maintiennent au moins un pod en cours d'exécution (`min_instance_count = 1`, jusqu'à 3 via le HPA) ; sur GKE, un pod en cours d'exécution dispose toujours de son processeur (CPU), de sorte que les écueils de la mise à l'échelle à zéro et de la limitation du processeur (CPU throttling) de la variante Cloud Run ne se posent pas ici — la référence du 2026-09-11 a utilisé cette variante comme témoin.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de script de Windmill. C'est de nombreux labs en un : tout le monde déploie et vérifie une référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployez une référence avec les valeurs par défaut et vérifiez-la, y compris la première connexion et une vérification que Windmill peut réellement créer des objets. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Les groupes 8 et 15 n'ont aucun paramètre dans ce module, il n'y a donc pas de Lab 8 ou 15. Après la référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Toutes les étapes n'ont pas été réexécutées sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Windmill avec les valeurs par défaut derrière une passerelle HTTPS, se connecter, prouver qu'il peut créer des scripts et trouver chaque ressource créée | 45–60 min | Référence (un pod, LB global) | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et étiqueter chaque ressource avec des libellés d'attribution des coûts, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence de secrets être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage/vivacité/disponibilité (qui pilotent également la vérification de santé de la passerelle), et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé (désactivé par défaut), prouver qu'un fichier survit à un redémarrage, et constater que le NFS héberge également le Redis par défaut | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Exposer la connexion à la base de données sous des noms de variables d'environnement supplémentaires, vérifier l'appartenance aux rôles de Windmill et faire pivoter le mot de passe sans perturber Windmill | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir quel fichier une restauration lit | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés à partir d'un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Placer Cloud Armor devant la passerelle et observer les sondes d'attaque se transformer en codes 403 ; découvrir ce qu'injectent les paramètres Redis | 35 min | Oui (politique Cloud Armor) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Windmill sur GKE depuis la plateforme RAD, vous connecter en HTTPS, prouver qu'il permet de créer des objets et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant la charge de travail (workload), le job, le bucket, le secret ou la règle (policy) déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que le `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="windmill"           # application_name (Group 3) — change if you chose another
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
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Trois autres variables proviennent du déploiement en cours d'exécution et sont définies dans les Tâches 1 et 2 : `HOST` (le nom d'hôte HTTPS public), `URL` et `TOKEN` (un jeton d'API Windmill).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sécurisée (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme update-safe peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce repère affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule : il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation lors de la planification fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifiez en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres ont affiché un succès (vert) sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence (baseline) utilise les valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod Windmill (limites de 2 vCPU / 2 Gio, plus le sidecar Cloud SQL Auth Proxy) mis à l'échelle automatiquement de 1 à 3 pods par un HPA ; un Deployment avec la stratégie `RollingUpdate` (aucun NFS n'est monté, `enable_nfs = false`) ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL 16 et un utilisateur nommés d'après le service ; les secrets database-password, administrator-password et `WINDMILL_SMTP_PASS` ; les buckets `gcs-<service>-data` et `gcs-<service>-backups` ; ainsi qu'un CronJob nocturne d'export de base de données. Pas de Redis, pas de PodDisruptionBudget (`enable_pod_disruption_budget = false`).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Windmill (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste par défaut. Si un service Windmill s'exécute déjà sur le même tenant dans ce projet — y compris la variante Cloud Run, qui partage les noms du tenant —, définissez `tenant_id` sur une autre valeur, telle que `gke`, et mettez à jour `TENANT` dans vos variables d'environnement pour que cela corresponde. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image Windmill avec Cloud Build (`FROM ghcr.io/windmill-labs/windmill:1.921.2` plus le wrapper de point d'entrée), crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute le job `db-init` (rôle, base de données et les deux appariements de rôles). Enfin, elle crée le Deployment — au premier démarrage, Windmill applique ses propres migrations de base de données et récupère son mot de passe administrateur avant que `/api/version` ne réponde — et la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod dont les deux conteneurs sont Ready, un job `…-db-init` terminé, un CronJob `…-db-export` et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. La section **Outputs** du déploiement affiche `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue l'unique point d'entrée public : lorsqu'elle est activée, le service Windmill est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, afin que rien ne puisse contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **Non** | ID du projet GCP où les ressources sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/api/version` répond sans qu'il soit nécessaire de se connecter. C'est le chemin des sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness), ainsi que du test de santé de la passerelle (Gateway), qui nécessite un littéral `200` :

   ```bash
   curl -s -w "\n%{http_code}\n" "${URL}/api/version"     # a version string, then 200
   ```

   *Dans la référence du 2026-09-11, avec une version plus ancienne, il répondait 200 avec
   `CE v1.809.0` ; attendez-vous au comportement de la version que vous exécutez.*

   > Un certificat géré par Google et une passerelle flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement
   > avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8000:80`, puis
   > `curl -s http://localhost:8000/api/version`.

2. **Connectez-vous et prouvez que Windmill peut créer du contenu.** Le super-administrateur est `admin@windmill.dev`. Avant
   que le serveur ne traite sa première requête, le script de démarrage remplace le mot de passe par défaut de Windmill par
   celui généré dans le secret `secret-<tenant><hash>-windmill-admin-password` (sortie
   `admin_password_secret`) ; sans cette modification, le site ne démarre pas. Lisez-le :

   ```bash
   ADMIN_PW=$(gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~windmill.*-admin-password" --format="value(name.basename())" --limit=1)")
   echo "$ADMIN_PW"
   ```

   Connectez-vous sur `$URL`. Si vous modifiez le mot de passe dans Windmill, un redémarrage ne le réinitialise pas, et le
   secret ne suit pas le changement.

   Exercez ensuite le parcours pour lequel le produit existe. Créer un espace de travail ne suffit **pas** — cela
   a réussi même lorsque les attributions de rôles étaient manquantes. Créez un espace de travail, puis créez-y et
   exécutez un petit script et un planning (schedule). Ou depuis votre shell :

   ```bash
   export TOKEN=$(curl -s "$URL/api/auth/login" -H 'Content-Type: application/json' \
     -d "$(ADMIN_PW="$ADMIN_PW" python3 -c 'import json,os; print(json.dumps({"email":"admin@windmill.dev","password":os.environ["ADMIN_PW"]}))')")
   curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" "$URL/api/workspaces/list"   # 200
   ```

   La connexion renvoie le jeton (token) sous forme de texte brut, et non de JSON. Une `400` avec
   `permission denied to set role "windmill_admin"` sur `workspaces/list` signifie que les attributions du rôle `db-init`
   n'ont pas eu lieu — consultez la Tâche 5.

3. **Voyez ce que le socle a provisionné.** Exécutez chaque commande et associez-la à la description de la Tâche 1 :

   ```bash
   # Workload, autoscaler, update strategy
   kubectl get deploy,hpa -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # RollingUpdate

   # Containers in the pod: Windmill plus the Cloud SQL Auth Proxy
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'

   # What Windmill was told (no secret values)
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in MODE NUM_WORKERS WORKER_GROUP DISABLE_NSJAIL BASE_INTERNAL_URL GKE_SERVICE_URL DB_HOST DB_NAME DB_USER; do echo "$v=$(printenv $v)"; done'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "Detected TCP connection|Set BASE_URL"

   # Buckets and secrets
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE} OR name~windmill" --format="value(name)"
   ```

   Attendu : `MODE=server,worker`, `NUM_WORKERS=3`, `BASE_INTERNAL_URL` =
   `http://$SERVICE.$NS.svc.cluster.local` (les workers appellent le serveur dessus), `GKE_SERVICE_URL` =
   votre URL `https://<a-b-c-d>.nip.io`, `DB_HOST=127.0.0.1` (le proxy sidecar), et `DB_NAME` et
   `DB_USER` égaux au nom du service avec des tirets bas (underscores) à la place des tirets (pas `windmill`). Les journaux (logs) affichent
   `Detected TCP connection: 127.0.0.1:5432` et `Set BASE_URL from GKE_SERVICE_URL: https://…` —
   `BASE_URL` est défini à l'intérieur du processus au démarrage, il n'apparaît donc pas dans la spécification du pod.
   Rien ne monte le seau (bucket) `data` ; Windmill ne l'utilise pas.

4. **Confirmez les attributions de rôles au niveau de la base de données.** Dans **Cloud SQL → votre instance → Cloud SQL Studio**,
   connectez-vous à la base de données `DB_NAME` en tant qu'utilisateur `DB_USER` avec le mot de passe provenant
   de `gcloud secrets versions access latest --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)" --project="$PROJECT"`,
   et exécutez `SET ROLE windmill_admin;` — attendez-vous à `SET`. *Ce résultat après la correction a été observé dans
   la référence du 2026-09-11.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce que fait ce paramètre |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Paires clé-valeur appliquées en tant que libellés sur toutes les ressources. (par ex., &#123; env = "prod", team = "engineering" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Windmill - GKE Dashboard (…)` (intitulé d'après `application_display_name`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/version" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent comporter des clés et des valeurs en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est figé · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le paramètre `support_users` du Lab 2 permet au tableau de bord d'exister, ce qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce que fait ce paramètre |
|---|---|---|---|
| `application_name` | `"windmill"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le déploiement Kubernetes, le dépôt Artifact Registry et les secrets Secret Manager. (par ex., 'windmill', 'windmill-prod') |
| `application_display_name` | `"Windmill"` | Oui | Nom convivial de l'application affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (par ex., 'Windmill', 'Windmill Production') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex., 'Windmill — open-source developer platform for scripts, flows, and apps') |
| `application_version` | `"latest"` | Oui | Version (release) de Windmill à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '1.921.2', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab GKE App"                       # shows up in the dashboard title
application_description  = "App_GKE lab deployment"            # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un tag exact publié pour l'image qui est plus récent que `1.921.2`. Surveillez **Cloud Build → History** pour voir un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — elle teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le socle utilise la stratégie **RollingUpdate** (aucun NFS n'est monté), de sorte que le nouveau pod démarre à côté de l'ancien. Tous deux se connectent à la même base de données, et la nouvelle version y effectue les migrations au démarrage ; l'ancien pod continue de servir l'ancien schéma pendant un court moment.
- `application_version` est le tag de l'image en amont que le Dockerfile intègre (inline) `FROM` (`ghcr.io/windmill-labs/windmill:<application_version>`), il doit donc y exister. Ne rétrogradez pas vers une version plus ancienne que celle vers laquelle la base de données a déjà migré : les migrations de Windmill ne vont que de l'avant.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Windmill"
application_description  = "Windmill — open-source developer platform for scripts, flows, and apps"
application_version      = "latest"     # means 1.921.2; leave a newer release in place, do not move back
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objective:** Contrôler le nombre de pods exécutés et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et comprendre quels paramètres de runtime ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** augmenter les seuils minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · observer le plan refuser le VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Défini sur true pour déployer l'application sur GKE. Si false, seules les ressources partagées (secrets, stockage, IAM) sont créées. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active le Vertical Pod Autoscaling (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. |
| `min_instance_count` | `1` | Yes | Nombre minimal de réplicas de pods à maintenir en cours d'exécution. Doit être inférieur ou égal à max_instance_count. (ex. : 1) |
| `max_instance_count` | `3` | Yes | Nombre maximal de réplicas de pods autorisés. Sert de plafond de coût et évite un scaling incontrôlé. (ex. : 3) |
| `timeout_seconds` | `300` | Yes | Délai d'expiration de la requête en secondes (0–3600). (ex. : 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un sidecar Cloud SQL Auth Proxy permettant des connexions sécurisées par socket Unix à Cloud SQL PostgreSQL. |
| `enable_image_mirroring` | `true` | **No** | Met l'image de conteneur en miroir dans Artifact Registry avant le déploiement. Recommandé en production pour éviter les limites de taux de ghcr.io. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource Kubernetes Service. (ex. : &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource Kubernetes Service. (ex. : &#123; category = "production" }) |
| `cpu_limit` | `"2000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. Les workers Windmill exécutent les scripts utilisateur dans le même processus ; 2 vCPUs recommandés pour la production. (ex. : '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. 2Gi est le minimum ; 4Gi sont recommandés pour les charges de travail de production. (ex. : '2Gi') |
| `container_port` | `8000` | Yes | Port TCP sur lequel Windmill écoute à l'intérieur du conteneur. Par défaut à 8000. (ex. : 8000) |
| `container_image_source` | `"custom"` | Yes | Détermine la provenance de l'image de conteneur. Utilisez 'custom' (par défaut) pour compiler avec le Dockerfile fourni et le shim de démarrage. (ex. : 'prebuilt' ou 'custom') |
| `container_image` | `""` | Yes | URI complet d'une image de conteneur précompilée à déployer. Laissez vide pour utiliser l'image Windmill par défaut. (ex. : 'us-docker.pkg.dev/my-project/my-repo/windmill:latest') |
| `container_resources` | `null` | Yes | Surcharge des limites et requêtes de ressources du conteneur. Lorsqu'il est défini, surcharge cpu_limit et memory_limit. Exemple : &#123; cpu_limit = '2000m', memory_limit = '2Gi' }. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"
  memory_limit = "4Gi"          # the pod is replaced with this size (see Verify); 2Gi is the minimum
  cpu_request  = "1000m"
  mem_request  = "2Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et redimensionne le Deployment à 2 pods en une ou deux minutes. ~5 minutes.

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

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` pendant que `min_instance_count = 2`. La mise à jour échoue au plan avec *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image précompilée :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez pour voir le message. Une véritable image précompilée doit écouter sur `container_port` et répondre au chemin de la sonde, sous quoi le déploiement ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont **uniquement applicables à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, pas de modification.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la bdd par pod doivent rester inférieures au paramètre `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 300
container_resources = null
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA repasse à un seul pod.

**`cpu_limit` et `memory_limit`** dans le tableau de ce groupe déterminent la taille réelle du
conteneur Windmill (`2000m` / `2Gi` ; le module recommande `4Gi` pour la production
car les scripts utilisateur s'exécutent dans le même conteneur). `container_resources`, lorsqu'il
est défini, les remplace. Modifier l'un ou l'autre sur un déploiement en cours
remplace les pods par la nouvelle taille.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objective:** Transmettre la configuration et les secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter comme variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées au moment de l'exécution. À utiliser pour la configuration de Windmill telle que les surcharges de NUM_WORKERS ou MODE. (ex. : &#123; NUM_WORKERS = '5' }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Yes | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/version"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les secrets Kubernetes sont mis à jour et le pod est redémarré (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/version / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/version
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un `secretKeyRef` irrésoluble empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double souligné (`LAB__KEY`) et observez le rejet par la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait pivoter (rotate) rien du tout — il planifie uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et comment elle se met à jour, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un second port de Service · commuter l'affinité de session · définir le délai de grâce et le délai d'expiration du déploiement · activer la segmentation réseau et prouver que l'application dessert toujours le trafic et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le maillage de services (service mesh) nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les plages CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (pas au chemin de socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après SIGTERM avant de tuer de force le conteneur. À augmenter pour permettre aux workers Windmill de terminer proprement les jobs en cours. Plage valide : 0 à 3600 (ex. : 60). |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du maillage de services Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). La valeur nulle sélectionne automatiquement le type en fonction de stateful_pvc_enabled. |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes restreignant le trafic de pod à pod au sein du même espace de noms. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP (ex. : 'gke-cluster-1'). |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de l'application. Laissez vide pour le générer automatiquement à partir de application_name et tenant_id (ex. : 'windmill-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site et ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. Utilisez 'ClientIP' pour des sessions persistantes ou 'None' pour une répartition de type tournant (round-robin). Windmill utilise des cookies pour l'authentification, donc 'None' fonctionne avec les déploiements sans état. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes (Deployment ou StatefulSet) se termine (ex. : 1800). |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (sans interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Une NetworkPolicy est créée, et la modification du modèle de pod déclenche un rollout. Environ 5 minutes.

Le lab de référence ajoute également un second port de Service avec `extra_service_ports`. Ce wrapper déclare cette variable mais la masque (groupe 0) et ne la transmet pas au Socle, de sorte qu'elle ne changerait rien ; de toute façon, Windmill sert tout sur le port 8000.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->8000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut anything off: external traffic and the database still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/version"                                        # 200 through the Gateway
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" "$URL/api/workspaces/list"   # 200: the database answered
```

La NetworkPolicy autorise explicitement l'équilibreur de charge et les plages de sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, le HTTPS sur le port 443 vers n'importe quelle adresse (dont les API Google ont besoin), le trafic sortant vers l'adresse IP privée réelle de Cloud SQL et, lorsque Redis est activé, vers l'hôte Redis. Exécutez ensuite un script Windmill qui récupère une URL HTTPS, et un autre qui installe un paquet Python : tous deux utilisent le port 443 et doivent continuer à fonctionner.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "Recreate"` et effectuez une montée de version : l'ancien pod s'arrête avant que le nouveau ne démarre, il y a donc une courte interruption mais jamais deux versions de Windmill en concurrence sur une même base de données. Ce paramètre **est** transmis au Socle, bien que sa description indique « Non référencé ».
- Avec la Gateway activée (valeur par défaut), le Service est déjà `ClusterIP`. Atteignez un pod directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8000:80`.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, le HTTPS sur le port 443 et l'équilibreur de charge ; tout le reste est bloqué. Pour Windmill, cela signifie que les **scripts** qui accèdent à une base de données sur les ports 5432/3306, à un serveur SMTP sur le port 587, à un hôte SSH ou à du HTTP en clair sur le port 80 échouent pendant l'exécution, tandis que l'application semble en bonne santé.
- `termination_grace_period_seconds` (valeur par défaut : 60) correspond au temps accordé à un worker pour terminer un job en cours lorsque son pod est remplacé. Une valeur plus courte interrompt les jobs longs.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec l'erreur `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "None"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survit au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC disque dur (HDD) de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active la revendication de volume persistant (PVC) pour le StatefulSet. Utilisé uniquement lorsque workload_type est défini sur 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet (ex. : '20Gi'). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC propre au pod est monté (ex. : '/data'). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. Pour GKE Autopilot, 'standard-rwo' est la valeur par défaut. |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless service) pour le StatefulSet afin de permettre des identités réseau stables. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés dans le StatefulSet. 'OrderedReady' ou 'Parallel'. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet : 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable, whatever the app's UID
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas modifiables sans risque. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. Environ 10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata   # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/version"   # still serving: 200
```

**Windmill n'a pas besoin de ce disque.** Son état persistant se trouve dans PostgreSQL ; le test du 11-09-2026 a révélé qu'il n'écrit que son cache de dépendances (`/tmp/windmill`) et ses fichiers de travail sur le disque propre du conteneur. Un PVC n'est utile que si vos scripts doivent conserver des fichiers par pod ; le lab prouve le mécanisme, et non une exigence de Windmill.

#### Pour aller plus loin {#explore-further-5}

- Avec NFS activé (Lab 13), essayez de définir `stateful_pvc_mount_path` égal à `nfs_mount_path` : le plan échoue — *« Un conteneur ne peut pas monter deux volumes sur le même chemin. »*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de concert avec les paramètres associés de taille et de chemin s'ils sont absents.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` soit prêt (Ready, `OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas du stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; un passage à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *« Missing Resource Identity After Update »* (un bug du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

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

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective:** Maintenir l'application active lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB (PodDisruptionBudget) qui autorise exactement une éviction · apprendre quelles valeurs de PDB bloquent les drains indéfiniment.
**Temps :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Déploie un PodDisruptionBudget garantissant qu'un nombre minimal de pods reste disponible lors de perturbations volontaires (par exemple, les mises à niveau du cluster). |
| `pdb_min_available` | `1` | Yes | Nombre minimal de pods qui doivent rester disponibles pendant une perturbation. Utilisé uniquement lorsque enable__pod_disruption_budget est à true. (par exemple, 1) |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

Le lab de référence active également les contraintes de répartition de topologie (topology spread constraints). Ce wrapper ne déclare pas
`enable_topology_spread` ou `topology_spread_strict`, ils ne sont donc pas disponibles ici.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est créé et le HPA met l'échelle à 2. ~5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous risquez de voir l'erreur du fournisseur "Missing Resource Identity" — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

Deux pods signifient six workers sur la même file d'attente ; la page **Workers** de Windmill liste les deux pods.

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` est `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les drains de nœuds.
- Exécutez `kubectl drain` sur un nœud hébergeant l'un des pods (uniquement sur un cluster de lab) : le PDB laisse passer une éviction et le job en cours d'exécution sur ce worker dispose de `termination_grace_period_seconds` (lab 6) pour se terminer.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et mise à niveau GKE. Gardez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count     = 1
max_instance_count     = 3
pdb_min_available      = 1
enable_pod_disruption_budget = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objective:** Ajuster les sondes qui décident du démarrage, de la vivacité et de la disponibilité d'un pod, et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** configurer les minutages des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.

**Quels paramètres de sonde sont actifs.** Les paramètres `health_check_config` et `startup_probe_config` de ce groupe
sont transmis au socle mais ne sont pas utilisés : le socle lit les sondes dans la configuration
Windmill, qui les récupère depuis **`startup_probe` et `liveness_probe`** dans le groupe 14 (leurs
descriptions les qualifient de "pour la compatibilité des jobs d'initialisation", mais ce sont celles qui atteignent
le pod). `liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness) et, via le
`HealthCheckPolicy`, la sonde de santé de la Gateway. Ce lab modifie les champs du groupe 14.
**Time:** 25 min · **Cost:** faible (exécutions de tests de disponibilité) · **Prerequisites / external setup:** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité Kubernetes. Windmill expose /api/version comme point de terminaison de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/version", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage Kubernetes. Windmill peut prendre plus de 30 secondes lors du premier démarrage pendant l'exécution des migrations de base de données. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/version", initial_delay_seconds = 10, timeout_seconds = 10, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité. Surveille la disponibilité du service et envoie des alertes. |
| `alert_policies` | `[]` | Yes | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe = {                 # Group 14 — strict object, all seven fields required
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/version"
  initial_delay_seconds = 20
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 30      # up to ~5 min: a fresh database runs every migration first
}
liveness_probe = {                # Group 14 — also feeds the Gateway health check
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/version"   # must return a literal 200
  initial_delay_seconds = 60
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/version"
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

**Update**. Le modèle de pod est modifié (un déploiement progressif / rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 60, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 20, timeoutSeconds 5, periodSeconds 10, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/version

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/version   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Surveillance → Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- Modifiez plutôt `health_check_config` et appliquez : rien ne change sur le pod ou sur `HealthCheckPolicy` — la preuve qu'il ne s'agit pas du champ actif.
- `/api/version` reste à 200 même lorsque Windmill ne peut pas utiliser ses rôles de base de données (le défaut de la vue d'ensemble), de sorte qu'un test de disponibilité sur celui-ci prouve que le serveur est actif, mais pas que la création fonctionne.
- Rompez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-7}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` sur HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde renvoyant 3xx ou 204 satisfait kubelet mais fait échouer la sonde de santé de la Gateway (qui nécessite un 200 littéral) dès que vous atteignez le lab 19.

#### Rétablir {#revert-7}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/version"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 10
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/version"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs d'installation ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init à côté de ceux du module · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation (par ex. configuration de base de données). IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est false ici. Un job dépendant est donc créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas : les jobs d'init s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Liste des CronJobs à déployer pour les tâches planifiées. |
| `additional_services` | `[]` | **Non** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Windmill (par ex. des sidecars utilitaires). La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

Le paramètre `db-init` propre au module (rôle, utilisateur, base de données et les deux attributions de rôles) s'exécute toujours ;
`initialization_jobs` y ajoute vos jobs.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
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

**Mise à jour**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif de l'application (elle obtient `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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
kubectl run lab-curl -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w "%{http_code}\n" "http://$SERVICE-nginx:80"    # 200
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le Job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` force Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle entraîne l'échec du plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- L'un de vos jobs nommé `db-init` **remplace** celui du module ; utilisez par conséquent d'autres noms. Sans cela, un déploiement initial ne comporte aucune attribution de rôle, et Windmill démarre correctement mais ne peut ni lister les espaces de travail ni créer de scripts (`permission denied to set role "windmill_admin"`).
- `db-init.sh` enregistre son piège d'arrêt du proxy Cloud SQL avant sa première sortie possible, afin qu'un échec précoce ne laisse pas le Job en cours d'exécution.
- Pour les tâches **d'application** récurrentes, préférez les planifications propres à Windmill : elles s'exécutent sur les workers de Windmill avec un historique d'exécution dans l'interface utilisateur. `cron_jobs` convient aux tâches de plateforme situées en dehors de l'application.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods auxiliaires sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []          # the module's own db-init stays
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter le paramètre du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt ; **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD ; **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur automatisé Cloud Build pour la CI/CD. Lorsqu'il est activé, les transferts (pushes) vers la branche main construisent et déplacent automatiquement l'application. |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée. Requis lorsque enable_cicd_trigger est à true (par ex. 'https://github.com/org/repo'). |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. Alternative à github_token pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build. Exemple : &#123; branch_pattern = "^main$", trigger_name = "deploy-main" }. |
| `enable_cloud_deploy` | `false` | **No** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes du pipeline Cloud Deploy. Par défaut : dev → staging → prod (prod nécessite une approbation). La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

Ce wrapper déclare `binauthz_evaluation_mode` mais le masque (groupe 0) et ne le transmet pas au
socle. Par conséquent, la valeur par défaut du socle, `ALWAYS_ALLOW` (chaque image s'exécute),
s'applique lorsque le module importe la politique.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestation **et** que le cluster vérifie les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** (Historique) compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la politique, retours arrière compris.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Rétablir {#revert-9}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS, vérifier que les fichiers survivent au remplacement d'un réplica (pod) et comprendre que la VM NFS héberge également le serveur Redis par défaut.

**Vous allez :** activer le NFS sur un chemin de votre choix · écrire, redémarrer, lire · trouver la VM NFS qui hébergerait également Redis.

**Windmill n'a pas besoin de NFS**, et le module définit par défaut `enable_nfs = false` : l'enregistrement du test du 2026-09-11 a écarté l'hypothèse selon laquelle ses chemins nécessiteraient un partage, car tout l'état persistant se trouve dans PostgreSQL. Un partage n'est utile que pour les fichiers que vos scripts souhaitent partager entre réplicas (pods).
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le réplica (pod) GKE en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (par ex. '/mnt/nfs'). |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume NFS. À remplacer lors du montage d'un deuxième partage NFS (par ex. 'nfs-data-volume'). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé (par ex. 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # where your scripts should write shared files
nfs_volume_name = "lab-nfs-vol"
```

`job_active_deadline_seconds`, que le lab de référence définit ici, est déclaré par ce wrapper mais masqué et non transmis au socle (Foundation), il est donc omis.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Le modèle de réplica (pod) change et le réplica est recréé ; avec le NFS monté, la stratégie inférée devient `Recreate`. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'      # Recreate

# The NFS VM is also the default Redis host (REDIS_HOST is injected only when enable_redis = true)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=${REDIS_HOST:-unset}'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-10}

- Définissez `enable_nfs = false` alors que `enable_redis = true` est activé et qu'aucun `redis_host` n'est défini : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS joue un rôle critique, même si le partage est vide.
- Écrivez un fichier à partir d'un script **Bash** Windmill (`date -u > /srv/shared/from-script.txt`) : les scripts s'exécutent à l'intérieur du conteneur de l'application (`DISABLE_NSJAIL=true`), ils voient donc le point de montage.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage sur un mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du réplica — seule une séquence écriture-redémarrage-lecture le prouve.
- Les magasins basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque dédié par réplica (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

La stratégie revient à `RollingUpdate`.

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le réplica (pod) avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec gestion des versions · le monter sur `/srv/gcs` avec les options de montage de propriété · écrire un fichier depuis le réplica et le retrouver dans le bucket · activer le CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. Définissez sur false lorsque les buckets sont gérés en externe. |
| `storage_buckets` | `[]` | **Non** | Liste de buckets GCS supplémentaires à provisionner pour l'application. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE via le pilote CSI (par ex. [&#123; name = 'data', bucket_name = null, mount_path = '/mnt/gcs' }]). |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) KMS CMEK et attribue au compte de service GCS le rôle Chiffreur/Déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry permettant le chiffrement CMEK des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver (par ex. 7). |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneurs sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : configurer 7 jours a laissé la politique du référentiel à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver (par ex. 30). REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : configurer 7 jours a laissé la politique du référentiel à la valeur de 30 jours de Services_GCP. |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) (transmise à Windmill_Common pour la compatibilité avec le job d'initialisation). |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) (transmise à Windmill_Common pour la compatibilité avec le job d'initialisation). |

#### Étape 1 — Configurer {#step-1--configure-11}

Trouvez d'abord l'utilisateur sous lequel le processus Windmill s'exécute (ce guide n'a pas vérifié l'image) :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id
```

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
  # writable by the process that writes — use the UID that `id -u` reports in the app container
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne peuvent pas être mis à jour en toute sécurité [not update-safe]). Un bucket et éventuellement une clé KMS sont créés, et le réplica (pod) est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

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

#### Pour aller plus loin {#explore-further-11}

- Supprimez les options `uid`/`gid`/mode et réessayez d'écrire. Sur un Deployment, le point de montage appartiendra alors à root, de sorte qu'un processus non-root obtiendra généralement l'erreur `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root. (Si `id` a indiqué l'uid 0, l'écriture réussit dans les deux cas.)
- Écrivez à partir d'un script **Bash** Windmill (`echo from-script > /srv/gcs/script.txt`) et lisez-le avec `gcloud storage cat` — les scripts s'exécutent dans le conteneur de l'application et voient le point de montage. (Sur un StatefulSet avec `stateful_fs_group` configuré, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le réplica après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

**`startup_probe` et `liveness_probe`** apparaissent dans le tableau de ce groupe, mais il s'agit des paramètres de sonde en direct (live probe) du module, utilisés dans le Lab 10. Ne les modifiez pas dans ce lab.

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** exposer la connexion à la base de données de Windmill sous des noms de variables d'environnement supplémentaires, confirmer les appartenances de rôles dont Windmill dépend, et faire pivoter le mot de passe sans interrompre Windmill.

**Vous allez :** ajouter des alias `WINDMILL_DB_*` ; vérifier `pg_auth_members` ; activer la rotation automatique et exécuter une rotation de bout en bout.
**Temps :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** `TOKEN` de la tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_16"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Windmill nécessite PostgreSQL 16 ou version ultérieure (par exemple, « POSTGRES_16 »). |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe d'utilisateur de base de données généré aléatoirement. Plage valide : 16–64 (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière (rollback). Chaque connexion à la base de données échoue alors jusqu'à ce que le job de création de base de données soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `db_name` | `"windmill"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL (par exemple, « windmill »). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"windmill"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application Windmill (par exemple, « windmill »). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer l'installation automatique des plugins MySQL. Non applicable pour Windmill (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable pour Windmill (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données utilisant Cloud Run et Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer l'application (par exemple, 90). |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "WINDMILL_DB_HOST_ALIAS"
db_port_env_var_name           = "WINDMILL_DB_PORT_ALIAS"
db_user_env_var_name           = "WINDMILL_DB_USER_ALIAS"
db_password_env_var_name       = "WINDMILL_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "WINDMILL_DB_NAME_ALIAS"
```

Windmill ne lit pas les alias — son point d'entrée construit `DATABASE_URL` à partir des variables canoniques
`DB_*` —, ils sont donc ici purement observables. Le lab de référence installe également des extensions
PostgreSQL ; ce wrapper déclare `enable_postgres_extensions` et `postgres_extensions` mais les masque
et ne les transmet pas au module socle, et Windmill n'en a pas besoin. **`db_name` et `db_user`**
(dans le tableau de ce groupe) ne nomment rien non plus : ils sont transmis dans la configuration
de Windmill, mais le module socle nomme toujours la base de données et l'utilisateur d'après le service.
**`enable_mysql_plugins` / `mysql_plugins`** ne s'appliquent pas à PostgreSQL.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`
et redémarre Windmill avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c 'echo "$DB_HOST=$WINDMILL_DB_HOST_ALIAS $DB_NAME=$WINDMILL_DB_NAME_ALIAS $DB_USER=$WINDMILL_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Dans **Cloud SQL Studio** (Tâche 2, étape 4), vérifiez les appartenances dont l'élément `SET ROLE` de Windmill a besoin :

```sql
SELECT r.rolname FROM pg_auth_members m
  JOIN pg_roles r ON r.oid = m.roleid
  JOIN pg_roles u ON u.oid = m.member
 WHERE u.rolname = '<DB_USER>';          -- expect windmill_admin and windmill_user
```

Exécutez maintenant une rotation de bout en bout :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-${SERVICE}$" \
  --format="value(name)" --limit=1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The job waited until the Kubernetes Secret had the new password; compare fingerprints, not values
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# The rotation job has already restarted Windmill on the new password; check that it reconnects
kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" "$URL/api/workspaces/list"   # 200
```

Le point d'entrée de Windmill construit `DATABASE_URL` à partir de `DB_PASSWORD` **une seule fois, au démarrage du conteneur**, de sorte
qu'après le redémarrage, Windmill se connecte avec le mot de passe pivoté. Exécutez également un script dans Windmill :
une exécution lit et écrit la file d'attente des jobs dans la base de données.

#### Pour aller plus loin {#explore-further-12}

- Lisez la ligne de démarrage `Constructed DATABASE_URL from DB_* variables` avec
  `kubectl logs -n "$NS" deploy/"$SERVICE" -c "$APP" | head -20` — l'URL elle-même n'est pas consignée dans les logs.
- Définissez `db_name = "labdb"` et appliquez : `printenv DB_NAME` dans le pod reste inchangé.

#### Points de vigilance {#watch-out-for-12}

- **Le job de rotation redémarre l'application.** Il attend que le Secret Kubernetes contienne le nouveau mot de passe, puis
  redémarre les pods (`App restarted on the new password` dans le journal du job). Jusqu'à ce redémarrage, de nouvelles
  connexions à la base de données peuvent échouer. Si les logs indiquent que le redémarrage ne s'est pas terminé, exécutez
  `kubectl rollout restart "$WL" -n "$NS"`.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit un nouveau mot de passe dans
  Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté. La rotation (ci-dessus) est la
  méthode prise en charge pour modifier le mot de passe.
- **Ne modifiez pas `database_type`.** Windmill prend en charge PostgreSQL uniquement : `db-init.sh` est un
  script `psql` et le point d'entrée construit une URL `postgres://`. `NONE` nécessiterait également
  `enable_cloudsql_volume = false` (une règle applicable au moment du plan) et laisserait Windmill sans base de données.
- Une rotation de mot de passe ne touche pas à l'appartenance aux rôles, de sorte que les attributions `SET ROLE` subsistent.

#### Rétablir {#revert-12}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe
actuel reste valide), les cinq `db_*_env_var_name` reviennent à `""`, et `db_name = "windmill"` si vous l'avez modifié.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning et la rétention du CronJob de sauvegarde · exécuter un export immédiat et trouver le fichier dans le bucket de sauvegarde · *(facultatif)* restaurer cet export.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Contrairement au module de référence, Windmill n'intègre **aucun** exemple `backup.sql` (son répertoire de scripts ne contient que `db-init.sh`, `entrypoint.sh` et le `Dockerfile`), une restauration nécessite donc un dump que vous uploadez vous-même.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planning Cron pour les sauvegardes automatisées de la base de données (UTC). Laissez vide pour désactiver (par exemple, '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde (par exemple, 7). |
| `enable_backup_import` | `false` | **Non** | Activer l'importation automatique de la sauvegarde de la base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation ne lit que le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz' ou 'zip'. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Uploadez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true (par exemple, 'backup.sql', '2024-01-15-dump.sql.gz'). |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

Laissez `enable_backup_import = false` pour l'instant : avec la valeur par défaut `backup_file = "backup.sql"` et aucun
fichier de ce type dans le bucket, une importation échouerait.

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

L'export contient l'intégralité de l'état de Windmill — les espaces de travail, les scripts, les flux, les plannings, l'historique des exécutions et
la file d'attente des jobs résident tous dans cette unique base de données.

#### Pour aller plus loin {#explore-further-13}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu — c'est le dump que vous restaureriez avec `backup_file = "<file>"`.
- **Restaurez-le dans un nouveau déploiement.** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site qui contient des données, l'importation s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Lisez `kubectl logs -n "$NS" job/"$SERVICE"-db-import --all-containers` à cet endroit, puis définissez `enable_backup_import = false`. La restauration d'un export provenant d'une version de Windmill **plus récente** vers une version plus ancienne n'est pas prise en charge par les migrations à sens unique de Windmill.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-13}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* (contient déjà … tables, la sauvegarde n'a donc pas été restaurée), et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez à nouveau la mise à jour.
- `backup_file` est un nom de fichier, pas une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-13}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce dernier.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://). Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe du chemin dans le bucket GCS pour les scripts SQL. Les scripts s'exécutent par ordre alphabétique. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. À activer uniquement pour les scripts nécessitant des privilèges élevés. |

#### Étape 1 — Configurer {#step-1--configure-14}

Préparez deux scripts où `02` échoue s'il s'exécute avant `01` :

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql   # lab_ prefix: keep clear of Windmill's own tables
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job des scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-14}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-14}

- Les scripts s'exécutent par ordre de **nom de fichier** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant l'update ; un préfixe manquant fait que le Job ne trouve rien.

#### Rétablir {#revert-14}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Puis supprimez le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Servir l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · voir le certificat géré devenir ACTIVE et naviguer sur `https://<a-b-c-d>.nip.io` · voir le test de santé de la Gateway refléter votre sonde de vivacité · comprendre l'effet d'un renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. Utilisées pour cibler les règles de pare-feu VPC (ex. : ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (ex. : ['windmill.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour une configuration de point de terminaison prévisible. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Windmill : le socle s'exécute déjà derrière la Gateway** (tâche 1, étape 4), donc les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, puis déplacez-la vers votre propre domaine (`application_domains = ["windmill.example.com"]`, et après l'apply, un enregistrement `A` pointant vers l'IP de la Gateway) ou, dans la section *Explore further*, désactivez-la.

#### Étape 2 — Appliquer {#step-2--apply-15}

Uniquement si vous définissez un domaine : **Update** (avertissement : `enable_custom_domain` n'est pas update-safe). Les objets ci-dessous existent déjà depuis le socle : une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy` et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse régionale `$SERVICE-lb-ip` est **libérée** (la Gateway possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Group 14), not health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/version

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/api/version"; echo      # Windmill's version string
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "Set BASE_URL"                        # Windmill's public URL follows GKE_SERVICE_URL
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre.

#### Pour aller plus loin {#explore-further-15}

- **Confirmer qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods concernant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- La Gateway étant active, ajoutez `uptime_check_config = { enabled = true, path = "/api/version" }` (Lab 10) : la vérification sonde `https://<a-b-c-d>.nip.io`.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un `LoadBalancer` avec une IP régionale, `GKE_SERVICE_URL` devient `http://<ip>.nip.io`, et après le redémarrage des pods, l'élément `BASE_URL` de Windmill suit le mouvement. Les URL de webhook et les liens générés précédemment par Windmill pointent toujours vers l'ancien hôte.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise).

#### Points de vigilance {#watch-out-for-15}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec point se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-15}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez désactivé la Gateway, la réactiver recrée la Gateway et le certificat sur une nouvelle IP globale — relisez `HOST` et `URL` (tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · constater qu'une requête anonyme est redirigée vers la connexion Google et qu'une session de navigateur autorisée aboutit.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (valeur par défaut, `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les contrôles au moment du plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification. Nécessite enable_custom_domain ou le type de service LoadBalancer. |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est défini sur true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet se trouve dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en substituant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle associé pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion propre à Windmill. Un utilisateur ne figurant pas sur la liste voit une page de refus d'accès IAP.

#### Pour aller plus loin {#explore-further-16}

- IAP se place également devant les **endpoints de webhook et d'API** de Windmill : `curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" "$URL/api/workspaces/list"` renvoie désormais 302 et non 200. Les systèmes externes qui déclenchent des scripts par webhook ne peuvent pas passer par une connexion Google, IAP convient donc à un déploiement strictement interne.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-16}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un Service `LoadBalancer` est créé sous le nom `ClusterIP`, il n'y a donc pas de deuxième adresse (voir le lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-16}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie de nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant la Gateway et comprendre exactement quelles variables Redis le module injecte, avec et sans mot de passe.

**Vous allez :** activer Cloud Armor et voir les sondes SQLi/XSS passer de 200 à 403 · modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître sous forme de secret.
**Durée :** 35 min (propagation des règles Armor ~5-10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels + par règle) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une stratégie de sécurité Cloud Armor au backend GKE Ingress, activant les règles WAF et la protection DDoS. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages d'adresses IP CIDR autorisées à contourner les restrictions réseau pour l'accès administratif (ex. : ['203.0.113.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours son propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune stratégie n'est associée. |
| `enable_cdn` | `false` | Oui | Activer Cloud CDN via GCPBackendPolicy pour une diffusion de contenu plus rapide. Nécessite enable_custom_domain ou service_type LoadBalancer. |
| `enable_redis` | `false` | Oui | Active l'intégration Redis. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, utilise par défaut l'IP du serveur NFS. Redis peut être utilisé pour alimenter les couches de file d'attente et de cache de Windmill. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est true (ex. : '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute (ex. : '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. La définition d'une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Cloud Armor et CDN (les quatre premiers paramètres de ce groupe).** `enable_cloud_armor = true` crée
la stratégie `<SERVICE>-waf-policy` (règles SQLi, XSS, LFI et RCE, interdiction basée sur le débit par client,
autorisation par défaut et règle d'autorisation pour `admin_ip_ranges`) et l'associe au backend de la Gateway
par l'intermédiaire du `GCPBackendPolicy`. `cloud_armor_policy_name` n'est **pas appliqué** : seule la propre
stratégie du module est toujours associée. `enable_cdn` est activé hors bande (ci-dessous). La Gateway est déjà
active dans la configuration de référence, Armor ne requiert donc pas de répartiteur de charge supplémentaire.

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
```

**Update** (attention : `enable_cloud_armor` n'est pas modifiable en toute sécurité), ~10 minutes, puis :

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"

curl -s -o /dev/null -w "normal: %{http_code}\n" "$URL/api/version"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "$URL/api/version?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "$URL/api/version?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Pour tester le CDN (uniquement avec IAP désactivé) : `gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn`.
Les réponses de l'API de Windmill sont dynamiques ; vérifiez qu'elles ne sont pas servies depuis le cache
(`curl -sI "$URL/api/version" | grep -i -E "age|cache"`). Armor et le CDN sont vérifiés sur `App_GKE` ; cette étape n'a pas été réexécutée sur ce module.

Attention : l'interdiction basée sur le débit compte les requêtes par IP client, de sorte qu'une rafale d'appels de webhooks provenant d'un système
déclenchant des scripts Windmill peut la déclencher. Réparez avec `enable_cloud_armor = false`,
`admin_ip_ranges = []` ; la stratégie est dissociée et supprimée et la Gateway reste en place.

**Redis (les paramètres restants).** **Windmill n'a pas besoin de Redis.** Sa file d'attente de jobs est une table dans
PostgreSQL, et la configuration de Windmill dans ce module ne définit aucune variable `REDIS_*` et n'en lit
aucune. La description `enable_redis` indique que Redis "peut être utilisé pour alimenter les couches de file d'attente et de cache de Windmill" ;
rien dans le module ne câble cela, et ce guide n'a pas vérifié si Windmill
lit `REDIS_URL` de quelque manière que ce soit. Les étapes ci-dessous inspectent ce que le socle injecte.

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Le Secret des secrets explicites est mis à jour et le pod fait l'objet d'un redémarrage progressif (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Avant de définir `redis_auth`, `REDIS_URL` est présent (l'adresse du serveur NFS avec le numéro de base de données de ce site ; un secret lorsque le Redis du tenant a un mot de passe) et `REDIS_AUTH` est absent. Dans la configuration de référence de Windmill (`enable_redis = false`), il n'y a aucune variable `REDIS_*` du tout.

#### Pour aller plus loin {#explore-further-17}

- Définir `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour Windmill.
- Pointer `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis managé.

#### Points de vigilance {#watch-out-for-17}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et échoue uniquement au sein de l'application. Lorsque la segmentation réseau (lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-17}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée (ou refuse honnêtement de créer) un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC (par ex. ['10.0.0.0/16']). |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour VPC-SC. Doit être défini explicitement pour les projets imbriqués sous un dossier. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés. Recommandé pour les environnements soumis à des exigences de conformité. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads its secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-18}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-18}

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6). Chaque pod ajoute trois workers (`NUM_WORKERS=3`) ; pour modifier le nombre par pod, définissez `NUM_WORKERS` dans `environment_variables` (Lab 5).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite à partir de ce tag amont et les pods sont remplacés (RollingUpdate par défaut), migrant la base de données au démarrage. Définissez le tag exact de la version et effectuez d'abord un export (Lab 17) : les migrations de Windmill ne font pas de retour arrière.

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

6. **Relancer le job de configuration de la base de données** (par exemple après un changement de mot de passe manuel, ou pour restaurer les appartenances aux rôles de Windmill) en le recréant à partir de sa définition. Il est idempotent :

   ```bash
   kubectl get job "$SERVICE-db-init" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-init-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-init-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la propre vue de l'application plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" "$URL/api/workspaces/list"   # 200: Windmill reads its DB
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Windmill server and worker log (JSON lines)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="windmill"` (votre `application_name`) pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Surveillance → Tableaux de bord → Windmill - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Tests de disponibilité** (Lab 10). La page **Kubernetes Engine → Workloads** affiche l'utilisation du processeur, de la mémoire et le nombre de redémarrages par pod.

3. **Vue propre à Windmill** — **Runs** dans l'interface utilisateur de Windmill liste chaque exécution de script et de flux avec ses journaux, et la page **Workers** affiche les trois workers de chaque pod et leur dernière activité.

4. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requête, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '...' was discovered ... but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde**, et non un problème de mémoire (qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du pod (Tâche 2, étape 3).
- **Windmill ne démarre pas ou journalise une erreur de base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que le Job `db-init` a réussi et que `$PREFIX-secrets` existe. Le point d'entrée consigne `Detected TCP connection: 127.0.0.1:5432` lorsqu'il a construit `DATABASE_URL` ; si `container_image_source`/`container_image` pointent vers l'image amont, ce wrapper est ignoré et il n'y a pas de `DATABASE_URL`. Avec la segmentation réseau activée (Lab 6), vérifiez la règle NetworkPolicy de Cloud SQL. Après une rotation de mot de passe dont le redémarrage ne s'est pas terminé, redémarrez les pods (Lab 16).
- **Le conteneur s'arrête avec `not starting` dans son journal :** le script de démarrage n'a pas pu définir ou vérifier le mot de passe de l'administrateur. Lisez les lignes situées au-dessus ; la base de données ou le secret `…-windmill-admin-password` en est généralement la cause.
- **`/api/version` est 200 mais Windmill ne peut rien créer :** `workspaces/list`, la création de script ou de planification échoue avec `permission denied to set role "windmill_admin"`. L'utilisateur de la base de données n'est pas membre des rôles de Windmill — par exemple parce qu'un job personnel nommé `db-init` a remplacé celui du module (Lab 11). Confirmez avec `SET ROLE windmill_admin;` dans Cloud SQL Studio, puis relancez `db-init` (Tâche 3, étape 6). La création d'un espace de travail réussit même dans cet état, ne le prenez donc pas comme une preuve.
- **Un script ne parvient pas à joindre un élément externe :** avec la segmentation réseau activée (Lab 6), seul le protocole HTTPS sur le port 443 quitte l'espace de noms ; les bases de données, le SMTP, le SSH et le HTTP en clair sont bloqués lors de l'exécution du script.
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint sa date limite d'activité (active deadline) signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget (ce wrapper ne transmet pas `job_active_deadline_seconds`, la valeur par défaut du socle s'applique donc). Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan plutôt que de s'exécuter silencieusement sans effet.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter), ou `FailedScaleUp` (quota processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification d'intégrité de la passerelle nécessite un code `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `health_check_config`/`startup_probe_config` (utilisez `liveness_probe`/`startup_probe`), `db_name`/`db_user`, `network_tags`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la seconde exécution a fonctionné dans les deux cas.
- **Échec de la génération ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la Gateway et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent derrière eux les labs thématiques — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clé dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL préparé (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet est exclusivement le vôtre |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

**Spécificité de Windmill :** la suppression du déploiement supprime la base de données, et avec elle tous les espaces de travail, scripts, flux, planifications, ressources, variables et runs détenus par Windmill. Exportez d'abord ce que vous souhaitez conserver — un dump `db-export` (Lab 17), ou l'exportation d'espace de travail propre à Windmill — et copiez-le hors de `gcs-$SERVICE-backups`, qui est également supprimé.

---

## Annexe — Variables de câblage de la plateforme Groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est activée (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_protocol` | voir `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Utilisez 'http1' (par défaut) ou 'h2c'. |
| `cloudsql_volume_mount_path` | voir `"/cloudsql"` | Oui | Chemin d'accès au système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté (par exemple, '/cloudsql'). |
| `backup_uri` | voir `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple situé dans le bucket de sauvegardes. Modifier ceci ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service utilisé par Terraform pour créer des ressources dans le projet de destination (par exemple, 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | voir `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `application_database_name` | voir `"gkeappdb"` | Oui | **Inerte** : la base de données est toujours nommée d'après `SERVICE`. |
| `application_database_user` | voir `"gkeappuser"` | Oui | **Inerte** : l'utilisateur est toujours nommé d'après `SERVICE`. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_postgres_extensions` | voir `false` | Oui | Permet l'installation des extensions PostgreSQL répertoriées dans postgres_extensions une fois la base de données approvisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (par exemple, 'POSTGRES', 'POSTGRES_17'). N'est pas référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante PostgreSQL lorsque défini sur true). La liste des extensions et l'indicateur d'activation sont injectés à partir de la configuration du module d'application lorsque ce module socle est appelé par un wrapper tel que Django_GKE ; définir cette variable lors du déploiement d'App_GKE en mode autonome n'a aucun effet. |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'abandonner, afin qu'un job bloqué échoue rapidement lors de l'apply au lieu de se suspendre jusqu'à l'expiration du délai externe du build. Définissez cette valeur au moins sur le temps d'exécution propre au job plus une marge. |
| `network_name` | voir `""` | Oui | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `postgres_extensions` | voir `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé à partir d'un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement d'App_GKE en mode autonome n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | Remplacement de sous-réseau VPC intégré. Intégré uniquement. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | voir `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | voir `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui gère plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa configuration n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | voir `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | voir `3600` | Oui | Budget de temps réel (wall-clock) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB (et non du démarrage du pod). Sur Autopilot, cette distinction a sonimportance : le cluster se réduit à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit approvisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le module socle ; main.tf ne le transmet pas, c'est donc la valeur par défaut propre à App_GKE qui s'applique — le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans modifier les noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence d'identifiants dans un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en un StatefulSet doté d'un disque persistant par pod et **prouver** la persistance via un cycle écriture-redémarrage-lecture |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds à l'aide d'un PodDisruptionBudget |
| Lab 10 — Observability | Ajuster les sondes de démarrage/vivacité/disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des Jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé (désactivé par défaut), prouver qu'un fichier survit à un redémarrage, et constater que NFS héberge également le service Redis par défaut |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer avec CMEK |
| Lab 16 — Database Backend | Exposer la connexion à la base de données sous des noms de variables d'environnement supplémentaires, vérifier les appartenances aux rôles Windmill et faire pivoter le mot de passe sans perturber Windmill |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande et identifier le fichier lu par une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 21 — Redis Cache | Placer Cloud Armor en amont de la Gateway et observer les sondes d'attaque renvoyer une erreur 403 ; voir ce que les paramètres Redis injectent |
| Lab 22 — VPC Service Controls & Audit Logging | Activer la journalisation d'audit du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) |
