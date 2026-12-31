---
title: "Cal.com sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Cal.com sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et suppression)."
---

<!-- translated-from: docs/labs/CalCom_GKE.md @ ce7fdd13 sha256:4bf232ce8820 -->

# Cal.com sur GKE Autopilot — Guide de lab {#calcom-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/CalCom_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le premier déploiement et le certificat `nip.io` ; chaque lab de fonctionnalité prend 15 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

Cal.com est une plateforme de planification open-source (une alternative auto-hébergée à Calendly) conçue avec Next.js et Prisma sur PostgreSQL. Le module **Cal.com sur GKE Autopilot** l'exécute en tant que Deployment Kubernetes sur le cluster GKE Autopilot partagé, en écoute sur le port 3000, avec un sidecar Cloud SQL Auth Proxy vers Cloud SQL pour PostgreSQL 15 et un équilibreur de charge Gateway API protégé par un certificat `nip.io` géré par Google. Les éléments spécifiques à Cal.com proviennent de la configuration d'application Cal.com partagée : une image personnalisée construite à partir de `calcom/cal.com` dont le point d'entrée (entrypoint) assemble le fichier `DATABASE_URL` de Prisma à partir des variables `DB_*` de la plateforme, remplace l'URL publique `localhost` de l'image par l'adresse réelle du déploiement, puis passe le relais au script de démarrage de l'image (qui applique les migrations Prisma et lance Next.js) ; le job `db-init` qui crée le rôle et la base de données ; le job `cal-prepare` qui crée le premier administrateur ; deux CronJobs qui exécutent les tâches de rappel et de nettoyage propres à Cal.com ; ainsi que des secrets générés pour `NEXTAUTH_SECRET`, `CALENDSO_ENCRYPTION_KEY`, le mot de passe de l'administrateur et la clé des CronJobs. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_GKE. Cal.com conserve son état dans PostgreSQL.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de planification de Cal.com. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle de base, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployez un socle avec les valeurs par défaut et vérifiez-le, y compris la première connexion. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, sa durée et ses prérequis, puis vous guide à travers les étapes suivantes : configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépannage et suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute des coûts ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Cal.com avec les valeurs par défaut, y accéder via HTTPS, vous connecter en tant qu'administrateur et répertorier chaque ressource créée | 45 à 60 min | Socle | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et appliquer des libellés d'attribution des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version`, définir l'URL publique de Cal.com et voir quels champs d'identité ce module ignore | 15 min | Non | URL personnalisée uniquement : un domaine que vous contrôlez |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Mettre à l'échelle Cal.com avec le HPA, comparer VPA et HPA, et redimensionner un pod en cours d'exécution | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence de secrets vers un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce (grace period), et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic | 30 min | Non | Le service mesh nécessite ASM (indisponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds à l'aide d'un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes de Cal.com, comprendre pourquoi le chemin de vivacité (liveness) doit renvoyer un code 200 littéral pour la Gateway, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Enchaîner vos propres jobs après le job `db-init` de Cal.com, ajouter un CronJob planifié et un service auxiliaire accessible par le pod de Cal.com via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build basé sur GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé (que Cal.com n'utilise pas directement) et prouver que les fichiers qu'il contient survè̀vent à un redémarrage | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire depuis le pod et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis et identifier précisément les variables qui atteignent le pod de Cal.com, avec et sans mot de passe | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Identifier les paramètres de base de données qui nomment réellement la base de Cal.com, lire ses extensions et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier le fichier réellement lu lors d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données Cal.com | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà Cal.com, le rattacher à votre propre domaine et contrôler son IP statique | 30 min | Oui (équilibreur global + IP, déjà inclus dans le socle) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de Cal.com avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS, applique des limites de taux (rate-limiting) et observer ce que `enable_cdn` fait ou ne fait pas | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Cal.com depuis la plateforme RAD, y accéder en HTTPS, vous y connecter en tant qu'administrateur et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la règle déployé.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, ainsi que ceux qui ne s'appliquent qu'à la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que le `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Les rôles IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="calcom"             # application_name (Group 3) — change if you chose another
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

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été rédigés pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la tâche 1 y affecte également `LB_IP`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments** (Déploiements), cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité de la mise à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** (Sécurisé pour la mise à jour) issue des métadonnées propres au module. Un champ marqué comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce repère affiche un avertissement avant que vous ne le modifiiez, car le changement risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe** (Appliquer la sécurité des mises à jour), les champs non marqués sont en lecture seule — il s'agit de la plateforme qui protège un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (« bring-your-own project »).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (Rétablir) (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifiez en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont affichés en vert sans rien modifier (ils sont signalés dans la section *Attention* (Watch out for) de chaque lab). Une application réussie (en vert) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Cal.com (2 vCPU / 2 Gio) mis à l'échelle automatiquement de 1 à 3 pods par un HPA (`min_instance_count = 0` continue de faire tourner un pod — le HPA ne descend jamais en dessous de 1) ; un Deployment avec la stratégie de mise à jour `Recreate` (car NFS est monté sur `/mnt/nfs`) ; un sidecar Cloud SQL Auth Proxy, permettant à l'application d'atteindre PostgreSQL sur `127.0.0.1` ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service, avec les extensions `vector` et `uuid-ossp` installées ; les secrets `NEXTAUTH_SECRET`, `CALENDSO_ENCRYPTION_KEY`, administrator-password, cron-key et database-password dans Secret Manager ; un bucket `gcs-<service>-data` et le composant `gcs-<service>-backups` du socle ; un CronJob nocturne d'export de base de données ainsi que les deux CronJobs de Cal.com ; et un PodDisruptionBudget. Redis est désactivé.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Cal.com (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie Services_GCP en premier si le projet ne l'a pas, puis construit l'image Cal.com avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels (one-shot) : les composants `nfs-setup`, `db-create` et l'installation d'extensions du socle, suivis des jobs `db-init` et `cal-prepare` de Cal.com (qui appliquent les migrations Prisma de Cal.com et créent le premier administrateur). Enfin, elle crée le Deployment et la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est active, le service Cal.com est créé en tant que `ClusterIP` même si `service_type` utilise la valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant d'effectuer le moindre diagnostic.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant à 30 caractères l'ID du compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, « us-central1 »). Utilisée comme solution de repli (fallback) lorsque la découverte du réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Cal.com fonctionne via la passerelle. Son `/` redirige vers les pages de connexion, vérifiez donc un chemin qui répond 200 :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/auth/providers"     # expect 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$URL/"    # expect 307
   ```

   Dans l'enregistrement du 11-09-2026, `/` a répondu **307** à `/auth/login` ; `/api/health` a répondu **404** ; `/api/auth/providers` a répondu **200**. `/api/auth/providers` renvoie la liste des fournisseurs NextAuth, ce qui prouve que Next.js est opérationnel et que sa couche d'authentification a démarré à partir de l'URL publique configurée ; aucun point de terminaison Cal.com basique ne prouve à lui seul la connectivité à la base de données — la première connexion ci-dessous le fait.

2. Vérifiez l'URL attribuée à Cal.com. Le module ne transmet aucune URL propre sur GKE (`webapp_url` est vide) ; le point d'entrée remplace le `http://localhost:3000` de l'image par le `GKE_SERVICE_URL` injecté :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER'
   ```

   Attendez-vous à ce que `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (identique à `$URL`), `DB_HOST=127.0.0.1` (le sidecar proxy) et `DB_NAME`/`DB_USER` soient égaux au nom du service avec des caractères soulignés. `DATABASE_URL` ne figure pas dans la spécification du pod : le point d'entrée le construit au démarrage avec `sslmode=disable`, ce qui est correct pour le proxy de bouclage (loopback).

3. Vérifiez le chemin de la sonde au niveau du pod, de la même manière que kubelet l'appelle :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "require('http').get('http://127.0.0.1:3000/api/auth/providers',r=>console.log(r.statusCode))"
   # 200
   ```

4. **Connectez-vous en tant qu'administrateur.** Le job `cal-prepare` a créé le compte avec l'adresse e-mail figurant dans `admin_email` (`admin@example.com`, sauf modification de votre part). Lisez son mot de passe, puis ouvrez `$URL` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~calcom-admin-password" --format="value(name)" | head -1)"
   ```

   Les visiteurs ne peuvent pas s'inscrire eux-mêmes ; c'est l'administrateur qui invite les utilisateurs. Cal.com n'ouvre ses pages d'administration qu'après l'activation de l'authentification à deux facteurs (**Settings → Security** [Paramètres → Sécurité]) et une nouvelle connexion. Un site qui comptait déjà des utilisateurs lors de sa mise à jour les conserve ainsi que leurs mots de passe.

5. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~calcom" --format="value(name)"
   # the DB password plus …-calcom-nextauth-secret, …-calcom-encryption-key,
   # …-calcom-admin-password and …-calcom-cron-api-key
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne pivotez jamais `CALENDSO_ENCRYPTION_KEY` ou `NEXTAUTH_SECRET` à la légère.** Le premier chiffre chiffre le calendrier et les identifiants d'application stockés par Cal.com ; le second signe les sessions. Remplacer le premier rend orphelin chaque calendrier connecté ; remplacer le second déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs se voyant accorder un accès IAM au projet et ajoutés en tant destinataires pour les alertes de surveillance et les notifications. (ex. : ['admin@example.com', 'ops@example.com']) |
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

Cliquez sur **Update** (Mettre à jour). Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur les objets de type espace de noms, Deployment, compte de service et buckets. Rien n'est remplacé. Environ 5 minutes.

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

Résultat attendu : les deux libellés présents sur les trois éléments ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/auth/providers" >/dev/null; done`) pour observer l'évolution des graphiques de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles de nommage des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner Cal.com de manière délibérée, lui attribuer l'URL publique qu'il doit utiliser et identifier les champs d'identité ignorés par ce module.

**Vous allez :** épingler `application_version` et observer un nouveau build et un nouveau déploiement · définir `webapp_url` et le relire depuis le pod · confirmer que `application_display_name` et `description` ne modifient rien.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `webapp_url` avec un domaine personnalisé nécessite que ce domaine soit préalablement routé vers ce déploiement (Lab 19).

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"calcom"` | **No** | Nom d'application utilisé pour le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (ex. : "gkeapp") |
| `application_display_name` | `"Cal.com"` | Yes | Nom d'application explicite à des fins d'affichage. (ex. : "GKE Application") |
| `application_version` | `"latest"` | Yes | Version de Cal.com à exécuter, sous forme de tag exact de son image. 'latest' correspond à la version testée 'v6.2.0', afin qu'un site ne se mette pas à jour de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez l'apply. |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif du déploiement CalCom. Remplit le champ de description de la charge de travail GKE et la documentation de la plateforme. (ex. : 'Cal.com - Open Source Scheduling (Calendly Alternative)') |
| `webapp_url` | `""` | Yes | URL publique de l'instance Cal.com (par exemple 'https://scheduling.example.com'). Utilisée pour NEXT_PUBLIC_WEBAPP_URL et les rappels NextAuth.js. Laissez vide pour utiliser par défaut l'URL de service déterministe ; définissez un domaine personnalisé une fois celui-ci connu. |
| `admin_email` | `"admin@example.com"` | Yes | E-mail de connexion du premier administrateur. Le mot de passe est généré et stocké dans Secret Manager (sortie `admin_password_secret`). Utilisé uniquement sur un nouveau site. |

**Ce que fait réellement chaque paramètre dans ce module.**

- `application_version` est le tag `calcom/cal.com` à partir duquel l'image est construite (l'argument de build `CALCOM_VERSION`). La valeur par défaut `latest` correspond à la version testée `v6.2.0`.
- `webapp_url` définit `NEXT_PUBLIC_WEBAPP_URL` et `NEXTAUTH_URL`. S'il est vide, le point d'entrée utilise le `GKE_SERVICE_URL` injecté (l'adresse `https://<ip>.nip.io` de la passerelle).
- `application_display_name` et `description` ne sont **pas utilisés** : la configuration de Cal.com transmet `application_name` comme nom d'affichage et ne définit aucune description, de sorte que le tableau de bord conserve le nom `calcom` quel que soit le texte saisi ici.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<a Cal.com release tag>"   # an exact tag published for calcom/cal.com; was "latest" (v6.2.0)
# webapp_url        = "https://scheduling.<your-domain>"   # only once that host reaches this deployment (Lab 19)
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le changement de version déclenche Cloud Build (environ 5 à 10 minutes pour l'image Cal.com), puis le pod est remplacé (Recreate, entraînant une courte interruption) ; lors de son premier démarrage, Cal.com applique les nouvelles migrations Prisma éventuelles.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/auth/providers"      # 200
```

Vos utilisateurs et types d'événements sont préservés : ils résident dans Cloud SQL et non dans le pod. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est toujours récupérée (pulled).

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_display_name = "Lab Cal.com"` et lancez l'apply : le titre du tableau de bord (Lab 2) reste inchangé, ce qui confirme que le champ est inerte sur ce module.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource ; toute modification crée un nouvel espace de noms, une nouvelle base de données et de nouveaux secrets — incluant un nouveau `CALENDSO_ENCRYPTION_KEY` — tout en rendant les précédents orphelins.
- Une mise à niveau de version reconstruit l'image ; si le build échoue, la charge de travail conserve l'image précédente.
- Les migrations Prisma ne s'exécutent pas en sens inverse ; effectuez une sauvegarde (Lab 17) avant de modifier la version.

#### Rétablir {#revert-1}

```hcl
webapp_url = ""
```

Laissez `application_version` sur la version vers laquelle vous avez migré. `latest` correspond à la version testée `v6.2.0` ; si vous avez migré vers une version plus récente, revenir en arrière constituerait une rétrogradation.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et redimensionner un pod en cours d'exécution.

**Vous allez :** augmenter les limites basse et haute du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'attente (timeout) de l'équilibreur de charge · redimensionner le pod en cours d'exécution et relire sa taille · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour les requêtes de CPU/mémoire demandées (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Défini sur true pour déployer l'infrastructure de l'application. Lorsque défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les demandes de ressources. (par ex., false) |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods (0-1000). Définissez sur 0 pour effectuer un scale-to-zero en cas d'inactivité (économique). |
| `max_instance_count` | `3` | Oui | HPA `maxReplicas` ; également le plafond de coûts. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `container_port` | `3000` | Oui | Port sur lequel écoute le conteneur ; le Service le cible. Doit correspondre à l'application (Cal.com écoute sur le port 3000). |
| `timeout_seconds` | `300` | Oui | Délai d'expiration de la requête en secondes (0-3600). Temps maximal qu'une requête peut prendre. (par ex., 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour la plupart des applications), ou 'h2c' pour le HTTP/2 en clair (requis pour les services gRPC). |
| `enable_image_mirroring` | `true` | Oui | Active la mise en miroir des images de conteneurs vers Artifact Registry. Lorsqu'elle est activée, l'image est récupérée de la source et poussée vers l'Artifact Registry du projet. Requis pour certaines applications afin de garantir la stabilité et la disponibilité. (par ex., true) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |
| `enable_cloudsql_volume` | `true` | Oui | Active le sidecar Cloud SQL Auth Proxy pour les connexions à la base de données. Lorsqu'il est activé, le Cloud SQL Auth Proxy s'exécute en tant que conteneur sidecar, permettant les connexions via localhost. (par ex., true) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage pour le socket UNIX Cloud SQL (par ex., '/cloudsql'). Utilisé uniquement lorsque enable_cloudsql_volume est défini sur true. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge qui n'est pas exposée en tant d'attribut Terraform de premier niveau. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués spécifiquement à la ressource Service Kubernetes. Ceux-ci s'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts au niveau du service ou pour le regroupement opérationnel. (par ex., &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur CalCom. Spécifiée en millicores (par ex., '1000m' = 1 vCPU) ou en nombres entiers (par ex., '2'). Les opérations de l'API CalCom et la transformation des ressources bénéficient d'au moins 1 vCPU. (par ex., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur CalCom. Spécifiée en Mi ou Gi (par ex., '512Mi', '2Gi'). CalCom nécessite au moins 512Mi ; 2Gi ou plus est recommandé pour les déploiements comportant des fichiers de ressources ou de nombreux utilisateurs d'API simultanés. (par ex., '1Gi', '2Gi') |

**Remarques spécifiques au module.** Sur ce module, `cpu_limit` et `memory_limit` sont les paramètres de taille active ; ils parviennent au pod via la configuration de Cal.com, et le paramètre `container_resources` du socle (ici une variable de câblage de la plateforme) est ignoré. Conservez `memory_limit` à 2 Gio ou plus pour Cal.com. `container_port` doit rester `3000`, là où Cal.com écoute.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"   # resizes the running pods
memory_limit       = "4Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et met à l'échelle le déploiement à 2 pods en une minute ou deux. La nouvelle taille remplace les pods, et avec la stratégie `Recreate`, le site est indisponible un instant. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. Cet enregistrement couvre le HPA ; il est antérieur à la manière dont les tailles de conteneurs sont appliquées aujourd'hui.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent la **nouvelle** taille, `3` de CPU / `4Gi` ; Autopilot peut arrondir les valeurs vers le haut.

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au moment du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : il s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found** (Aucune ressource trouvée).
- **Une nouvelle taille remplace les pods.** Le module compare la taille demandée avec celle en cours d'exécution et ne modifie la charge de travail que lorsqu'elles diffèrent, de sorte qu'appliquer à nouveau la même taille ne change rien.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un paramètre `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde (probe), sous peine de voir le déploiement (rollout) ne jamais passer à l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne sont pas modifiés sur un objet Service Kubernetes existant : l'apply s'effectue avec succès, sans diff. Ils atteignent bien le modèle de pod.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 3
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA revient à un seul pod, à la taille par défaut.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre la configuration et les secrets au pod en toute sécurité — les valeurs en clair en tant que variables d'environnement, les secrets de Secret Manager via la synchronisation Secret Manager de GKE, et les valeurs en clair d'apparence sensible retirées automatiquement de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application sous forme de paires clé-valeur (par ex., &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager (par ex., &#123;API_KEY='my-api-key-secret'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. Configure les notifications Pub/Sub. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |
| `secret_propagation_delay` | `30` | Oui | Nombre de secondes à attendre après la création/mise à jour d'un secret avant que les étapes dépendantes ne s'exécutent. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/auth/providers"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolled). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/auth/providers / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/auth/providers
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Cal.com ignore les variables `LAB_*` ; elles illustrent uniquement le mécanisme. Les véritables paramètres de Cal.com (par exemple ses variables SMTP) vont dans les mêmes deux maps.

Un pod dont les conteneurs sont tous `Running` constitue en soi une preuve ici : un élément `secretKeyRef` irrésoluble empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation de Secret Manager vers Kubernetes effectue une rotation environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double underscore (`LAB__KEY`) et observez la synchronisation le rejeter.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner (rotate) rien du todo — il planifie uniquement les notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée au sein du cluster et dont elle se déploie, et isoler l'espace de noms (namespace) avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un second port de Service · commuter l'affinité de session · définir le délai de grâce et le délai d'expiration du déploiement · activer la segmentation réseau et prouver que l'application répond toujours et accède toujours à sa base de données et à Redis.
**Temps :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (pas au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'un service mesh Istio pour l'espace de noms de l'application. Lorsque cette option est définie sur true, le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (par ex., 'ClusterIP' ou 'LoadBalancer') |
| `workload_type` | `"Deployment"` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). (par ex., 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `30` | Oui | Délai de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein du même espace de noms. (par ex., false) |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrêter complètement l'ancien Pod avant d'en démarrer un nouveau). Laissez vide pour inférer : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencée — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 3000          # Cal.com has a single port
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
# http 80->3000/TCP, metrics 9090->3000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/auth/providers"     # 200
```

Connectez-vous ensuite à Cal.com et ouvrez **Event Types** : cette page lit la base de données, ce qui prouve que le pod accède toujours à Cloud SQL via le proxy. Le port supplémentaire est présent uniquement sur le Service (la Gateway achemine le port 443 vers le port principal) et Redis est désactivé sur ce module sauf si vous l'avez activé lors du lab 15.

La NetworkPolicy autorise explicitement la plage du répartiteur de charge et des sondes de santé, le trafic client sur le port du conteneur (un répartiteur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les API Google, le trafic sortant vers l'IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une modification de version : deux pods se chevauchent brièvement. Avec NFS monté, c'est exactement la situation que l'élément inféré `Recreate` évite.
- `service_type` n'a aucun effet visible lorsque la Gateway est active : le Service est de toute façon créé en tant que `ClusterIP` (lab 19). Atteignez-le directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et le LB ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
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

> **Objectif :** Attribuer à chaque réplica son propre disque persistant par blocs en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet doté d'un PVC disque dur de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `false` | **Non** | Active la revendication de volume persistant (Persistent Volume Claim) pour le StatefulSet. Utilisé uniquement lorsque workload_type est défini sur 'StatefulSet'. (par ex., false) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsque l'option est activée (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement de montage du PVC — requis lorsque l'option est activée ; doit être différent de `nfs_mount_path` et de tout point de montage GCS (vérification au moment du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez vide pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `true` | **Non** | Crée un service sans tête (headless service) pour le StatefulSet afin de permettre des identités réseau stables. (par ex., true) |
| `stateful_pod_management_policy` | `"OrderedReady"` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `"RollingUpdate"` | Oui | `RollingUpdate` ou `OnDelete`. |

**Sur ce module, le PVC est un exercice de mécanisme uniquement.** Cal.com conserve ses données dans PostgreSQL
et n'écrit rien dans `/srv/appdata` ; le fichier marqueur ci-dessous est le vôtre.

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
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une brève interruption. ~10 minutes. Puis :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/auth/providers"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de concert avec les éléments associés de taille et de chemin s'ils sont absents.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'une fois que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas du stockage partagé (utilisez NFS, lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- Modifier ultérieurement `stateful_pvc_storage_class` n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence (diff) dans le plan.
- La classe par défaut est basée sur SSD et le quota régional `SSD_TOTAL_GB` est restreint sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue du fournisseur). Le changement a généralement bien eu lieu : relancez **Update** sans modification ; l'opération va à son terme.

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
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective :** maintenir l'application opérationnelle lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB (PodDisruptionBudget) qui autorise exactement une éviction · ajouter des contraintes de répartition par topologie (topology spread constraints) et les observer sur la spécification du pod · découvrir quels valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée le PDB `<PREFIX>-pdb`. Ignoré automatiquement lorsque `max_instance_count` vaut 1. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester opérationnel. Un nombre doit être strictement inférieur à `max_instance_count` (vérification lors du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute la zone et le nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester Pending) ; `false` = `ScheduleAnyway`. |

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

**Update**. Le PDB est mis à jour, le modèle de pod reçoit les contraintes de répartition (un rollout), et le HPA passe à 2. Comptez environ 5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), il est possible que vous rencontriez l'erreur "Missing Resource Identity" du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica est arrondi à l'unité supérieure, ce qui signifie qu'un seul pod ne peut jamais faire l'objet d'une éviction volontaire.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant que chaque réplica reste actif bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas parvient généralement à se planifier sur Autopilot ; si le nombre de réplicas dépasse celui des zones, surveillez la présence d'événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique n'autorise aucune perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count     = 0
max_instance_count     = 3
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objective :** comprendre les sondes de Cal.com et pourquoi son chemin de vivacité détermine si la Gateway l'expose, puis ajouter une surveillance synthétique et basée sur des métriques.

**You will :** lire les sondes en direct et la vérification de santé de la Gateway · voir quelles variables de sonde sont actives sur ce module · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Sondes de vivacité **et** de disponibilité (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque la Gateway est active (Labs 19–21), elle pilote également le composant `HealthCheckPolicy` de l'équilibreur de charge. Lorsque App_GKE est déployé directement, il s'agit de la variable active. |
| `startup_probe_config` | voir `variables.tf` | Oui | Sonde de démarrage (startup probe) : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service et envoie des alertes en cas d'échec. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (valeur par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes, qui détermine le moment où le conteneur CalCom est prêt à recevoir du trafic après son démarrage. Kubernetes ne redirigera pas de requêtes vers le pod tant que cette sonde n'aura pas réussi. Le point de terminaison '/' renvoie un code 307 (redirection vers /auth/login), ce que kubelet accepte -- toute réponse 2xx/3xx valide une sonde kubelet. Il est délibérément laissé sur '/' plutôt que d'être aligné sur liveness_probe : seule la sonde de vivacité (LIVENESS) est mise en miroir dans la Gateway HealthCheckPolicy, où l'exigence d'un code 200 littéral s'applique ; modifier ce paramètre n'aurait donc aucun effet tout en générant des modifications superflues. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes, qui vérifie périodiquement si le conteneur CalCom en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. Le point de terminaison '/api/auth/providers' renvoie la table des fournisseurs générée par NextAuth, ce qui confirme que le serveur Next.js est opérationnel et que la couche d'authentification a été initialisée. Cela ne prouve PAS la connectivité à la base de données — aucun point de terminaison CalCom simple ne le fait. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/auth/providers", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. App_GKE met cette sonde en miroir dans la Gateway HealthCheckPolicy, et le Backend Service GCP exige un code 200 LITTÉRAL, tandis que kubelet accepte n'importe quel code 2xx ou 3xx. Mesuré à l'adresse IP du pod : / -> 307 (vers /auth/login, qui redirige à son tour en 307 vers /auth/setup), /api/health -> 404, /favicon.ico -> 200, /api/auth/providers -> 200. Sonder / laissait la Gateway renvoyer indéfiniment une erreur 503 derrière un pod Ready 2/2. L'utilisation de /api/auth/providers est préférée à celle du fichier statique /favicon.ico car elle renvoie la table des fournisseurs générée par NextAuth, prouvant que la couche d'authentification a été initialisée avec l'URL de base résolue, et non simplement qu'un port est ouvert. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la configuration de Cal.com. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce module. `liveness_probe` pilote les sondes de vivacité (*liveness*) et de disponibilité (*readiness*) de kubelet et, comme le socle la met en miroir dans le composant `HealthCheckPolicy` de la Gateway, la vérification de santé de l'équilibreur de charge également. Cette vérification requiert un **code 200 littéral**, tandis que kubelet accepte n'importe quel code 2xx ou 3xx — ce qui explique pourquoi les valeurs par défaut diffèrent :

- `startup_probe` : HTTP `/`, auquel Cal.com répond par une redirection 307. Cela convient à kubelet et laisse aux migrations du premier démarrage jusqu'à 30 × 30 secondes.
- `liveness_probe` : HTTP `/api/auth/providers`, délai initial de 60 s. Le test du 2026-09-11 a révélé que le module sondait `/` : le pod était Ready tandis que la Gateway renvoyait indéfiniment une erreur **503**. Sonder `/api/auth/providers`, qui répond 200, a résolu le problème.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/api/auth/providers"   # answers 200; "/" redirects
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Un test de disponibilité et une règle d'alerte sont créés ; le pod n'est pas modifié. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /api/auth/providers  /api/auth/providers  /
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/auth/providers

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/auth/providers   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, la section **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- Modifiez `health_check_config` et appliquez les changements : les sondes du pod et le composant `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active.
- Exécutez la sonde de la même manière que le fait kubelet (Tâche 2, étape 3) sur `/` et `/api/auth/providers`, puis comparez les codes d'état.

#### Points de vigilance {#watch-out-for-7}

- **Ne rétablissez pas `liveness_probe.path` à `/`**, ni à aucun chemin qui effectue une redirection ou renvoie un code 204. Le pod reste Ready et `kubectl` semble sain, tandis que la Gateway renvoie une erreur 503.
- Un test de disponibilité sur `/` échoue pour la même raison.
- Le fait que `gcloud compute backend-services get-health` affiche `EMPTY` n'apporte aucune information utile ; seule la réponse HTTP transmise par la Gateway constitue le signal pertinent.

#### Rétablir {#revert-7}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs d'initialisation uniques dans un ordre contrôlé, un CronJob planifié et un service complémentaire (sibling) que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs à côté de ceux du module · ajouter un CronJob et l'exécuter à la demande · ajouter un service complémentaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation (init jobs). Jobs K8s à exécuter avant l'application. Exemple : [&#123; name = "db-setup", description = "", image = null, command = ["sh", "init.sh"], args = [], env_vars = &#123;}, secret_env_vars = &#123;}, cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 600, max_retries = 1, task_count = 1, execution_mode = "TASK", mount_nfs = false, mount_gcs_volumes = [], depends_on_jobs = [], execute_on_apply = false, script_path = null }]. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas : les init jobs s'y exécutent entièrement avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Jobs planifiés (cron) exécutés dans le cluster selon une programmation récurrente. |
| `additional_services` | `[]` | **Non** | Services compagnons supplémentaires déployés aux côtés de l'application. La suppression d'une entrée dotée d'un volume persistant (persistent_volume) supprime ce disque ainsi que ses données. |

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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('http').get(process.env.NGINX_URL,r=>console.log(r.statusCode))"
# 200
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seule `execute_on_apply = true` force Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Vos jobs sont ajoutés à ceux du module (`db-init`, `cal-prepare`), et vos CronJobs à `calcom-cron` et `calcom-cron-daily`. Ne réutilisez pas ces noms : un job portant le même nom remplace celui du module.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons sont facturés comme n'importe quel pod. Cal.com lui-même n'utilise pas `NGINX_URL` ; cela illustre uniquement le mécanisme.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Revenir en arrière {#revert-8}

```hcl
initialization_jobs = []           # the module's own jobs stay
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce que cette fonctionnalité fait ou ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (GitHub Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer le déclencheur Cloud Build automatisé pour la CI/CD. Lorsqu'il est activé, les transferts (pushes) vers la branche principale (main) créent et déploient automatiquement votre application (par ex., false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par ex., 'https://github.com/username/repo'). Requis lors de l'utilisation de déclencheurs Cloud Build pour des déploiements automatisés. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger a la valeur true. Pour le générer : https://github.com/settings/tokens -> Generate new token (classic). Portées (scopes) : repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. Pour le trouver, rendez-vous sur https://github.com/settings/installations -> Configure Google Cloud Build -> Copiez l'ID depuis l'URL (par ex., .../installations/12345678). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Configurez les motifs de branches, les fichiers inclus/ignorés et les paramètres de build. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Lorsqu'il est activé, Cloud Build crée une version (release) Cloud Deploy (déployant automatiquement sur l'environnement de développement) au lieu de déployer directement sur GKE. Effectuez la promotion vers l'intermédiaire (staging) et la production via la console Google Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. Chaque étape définit une cible d'espace de noms GKE et des contrôles de promotion optionnels. Les noms d'étapes deviennent des noms de profils Skaffold et doivent être uniques. Valeur par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire avertit qu'elle n'est pas sans risque). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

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

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), après quoi ils s'appliquent à tous les pods du cluster.

#### Guide pratique CI/CD (lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → Historique (History)** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la politique, retours arrière (rollbacks) compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour identifier les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est rejeté lors de la phase de plan — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Revenir en arrière {#revert-9}

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers survècant au remplacement d'un pod, et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job.
**Temps :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre propre à l'application `/share/<SERVICE>`) dans le pod et les jobs qui le demandent. Rend également disponible l'hôte Redis par défaut. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (contrôle au moment du plan). |
| `nfs_instance_name` | `""` | **Non** | Utilise une VM NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Cal.com n'utilise pas le partage.** Il conserve ses données dans PostgreSQL et la
configuration de Cal.com n'écrit rien sous `nfs_mount_path` ; le partage est monté car `enable_nfs`
a pour valeur par défaut `true`, ce qui explique également pourquoi le déploiement utilise la stratégie `Recreate`. Redis est
désactivé sur ce module, de sorte que le partage ne transporte pas non plus de cache — sauf si vous l'activez dans le lab 15,
où l'hôte Redis par défaut *est* ce serveur NFS. Le fichier marqueur ci-dessous est le vôtre.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-10}

- Définir `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est critique (load-bearing) même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou redirigé ailleurs), la stratégie déduite devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stores basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket pour l'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire depuis le pod, et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Interrupteur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à provisionner pour l'application — chaque entrée définit un suffixe de nom, un emplacement, une classe de stockage, le versionnement et les contrôles d'accès. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. Exemple : [&#123; name = "gcs-pvc", bucket_name = "my-bucket", mount_path = "/data", readonly = false, mount_options = "value" }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés (keyring) et `storage-key`, accorde l'accès à l'agent de service GCS, et définit CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle n'est appliquée qu'à un registre que ce module crée lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection de rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

**Cal.com ne lit ni n'écrit dans ces buckets.** Le bucket `data` par défaut est créé mais non
monté, et Cal.com conserve ses données dans PostgreSQL. Les buckets et les montages que vous ajoutez ici sont destinés à votre
propre usage.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # the default bucket: restate it, or it is deleted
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
  # writable by a non-root process (Cal.com's image runs as root, so it can write either way)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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

- Le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root, ce à quoi servent les options `uid`/`gid`. Le conteneur de Cal.com s'exécute en tant que root, donc sur ce module l'écriture réussit avec ou sans elles ; une application s'exécutant en tant qu'utilisateur non root obtiendrait `Permission denied` sans elles.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne changent rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC (contrôle au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # back to the default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `enable_nfs = true` (par défaut) ou `redis_host`, car l'hôte Redis par défaut est le serveur NFS.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis comme backend de cache et de sessions pour CalCom. Lorsqu'elle est définie sur true et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Recommandé pour les déploiements CalCom en production afin d'améliorer les temps de réponse de l'API et de prendre en charge les extensions de mise en cache. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par CalCom pour la mise en cache et le stockage des sessions. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est à true. Remplacez par un hôte Redis externe tel qu'une instance Cloud Memorystore. (ex. : '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis. CalCom l'utilise pour se connecter aux opérations de cache et de session. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le Socle injecte : tant qu'il est vide, le Socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le Socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement en clair et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour (Update)**. Le Secret explicite est mis à jour et le pod fait un rolling update. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code du Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la ligne de base (baseline), où Redis est désactivé et où aucune variable `REDIS_*` n'est présente. Sans `redis_auth`, la même commande affiche `REDIS_URL=redis://<nfs-ip>:6380` au lieu de `REDIS_AUTH`.

**Ce que Cal.com fait avec ces éléments.** La configuration de Cal.com ne définit rien de spécifique à Redis, et la configuration Cal.com de ce module n'a pas été testée avec Redis activé. Considérez ce lab comme une lecture de la configuration injectée par le socle, et non comme l'activation d'un cache Cal.com.

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis géré.

#### Points de vigilance {#watch-out-for-12}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et ne génère une erreur qu'à l'intérieur de l'application. Avec la segmentation réseau (Lab 6) activée, la NetworkPolicy autorise l'accès sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-12}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Configuration de la base de données (Groupe 16) {#lab-16--database-configuration-group-16}

> **Objectif :** adapter la connexion à la base de données aux noms de variables attendus par une application, comprendre quels paramètres de base de données sont inertes ou dangereux, et exécuter une rotation réelle des mots de passe.

**Vous allez :** ajouter des variables d'environnement alias pour l'hôte, l'utilisateur, le nom, le port et le mot de passe · lire les noms de la base de données et de son utilisateur · activer la rotation automatique des mots de passe, la déclencher et confirmer que l'application se reconnecte.
**Temps :** 40 min · **Coût :** faible (un Cloud Run Job de rotation, un service de répartition et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (ex. : 'MYSQL' ou 'POSTGRES') |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16 à 64). **La modifier sur un déploiement en cours rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit relancé. |
| `enable_postgres_extensions` | `true` | Oui | Active l'installation automatique des extensions PostgreSQL. Applicable uniquement lors de l'utilisation de bases de données PostgreSQL. (ex. : false) |
| `postgres_extensions` | `["vector", "uuid-ossp"]` | Oui | Liste des extensions PostgreSQL à installer (ex. : ['postgis', 'uuid-ossp', 'pg_trgm']). Extensions courantes : postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation automatique des plugins et composants MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL. (ex. : false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer (ex. : ['audit_log', 'validate_password']). Plugins courants : validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un Cloud Run Job de rotation `<SERVICE>-pw-rotator`, un service de répartition (dispatcher) et un déclencheur Eventarc déclenché par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes pendant lesquelles le rotateur attend après l'ajout de la nouvelle version du secret avant de désactiver l'ancienne. |
| `sql_instance_name` | `""` | **No** | Utilise une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `db_name` | `"calcom"` | Oui | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL pour CalCom. Injecté dans le conteneur CalCom en tant que variable d'environnement DB_DATABASE. — le renommage nécessite une migration manuelle des données. (ex. : 'calcom', 'calcom_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"calcom"` | Oui | Nom d'utilisateur de la base de données PostgreSQL créé pour CalCom. Injecté dans le conteneur CalCom en tant que variable d'environnement DB_USER. Le mot de passe est généré automatiquement, stocké dans Secret Manager et injecté sous le nom DB_PASSWORD. (ex. : 'calcom', 'calcom_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Remarques spécifiques à Cal.com.**

- `db_name` et `db_user` **ne sont pas utilisés pour le nommage** et ne figurent pas dans le formulaire. Le socle crée la base de données et l'utilisateur avec des noms dérivés du nom du service et les injecte en tant que `DB_NAME` et `DB_USER`, que le point d'entrée (entrypoint) de Cal.com utilise.
- `enable_postgres_extensions = true` avec `["vector", "uuid-ossp"]` constitue la configuration par défaut du module : le job d'extension du socle les installe tous les deux dans la base de données de Cal.com au moment du déploiement. Conservez-les.
- `enable_mysql_plugins` et `mysql_plugins` ne s'appliquent pas : Cal.com fonctionne uniquement sur PostgreSQL, et son point d'entrée construit une URL `postgresql://`. **Ne modifiez pas `database_type`.**
- Cal.com n'a pas besoin des alias `DB_*` ; ceux ci-dessous illustrent uniquement le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Le pod subit un rolling update avec les nouvelles variables d'environnement ; le job de rotation, le répartiteur (dispatcher) et le déclencheur sont créés. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# The database is named after the service, with underscores
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "${SERVICE//-/_}"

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
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "P1000|P1001|authentication" || echo "no Prisma auth errors"
```

Connectez-vous ensuite à Cal.com et ouvrez **Event Types** — cette page lit la base de données avec le nouveau mot de passe (le point d'entrée l'a placé dans `DATABASE_URL` lors du démarrage du pod redémarré).

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)" | head -3
```

#### Pour aller plus loin {#explore-further-13}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` fait échouer le plan (plan) — lisez l'erreur, mais n'appliquez pas un `NONE` fonctionnel : Cal.com ne peut pas fonctionner sans PostgreSQL.
- `enable_postgres_extensions = true` avec `database_type = "MYSQL"` fait échouer le plan.

#### Points de vigilance {#watch-out-for-13}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit une nouvelle version de secret alors que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — toutes les connexions échouent jusqu'à ce que `db-create` soit relancé. Utilisez plutôt la rotation.
- Après une rotation, les pods conservent le mot de passe avec lequel ils ont démarré. Les nouvelles connexions à la base de données provenant d'un pod non redémarré échouent dès que l'ancien mot de passe cesse de fonctionner ; redémarrez la charge de travail après l'intervalle de synchronisation (l'étape ci-dessus effectue cette opération).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent en `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume à l'IP privée de l'instance — ne supposez pas qu'elles correspondent d'une plateforme à l'autre.

#### Rétablir {#revert-13}

```hcl
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
db_password_env_var_name      = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

La désactivation de la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (ayant fait l'objet d'une rotation) reste valide.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier la planification du CronJob de sauvegarde et la rétention · lancer une exportation immédiate et trouver le fichier dans le bucket de sauvegarde · voir quel fichier une restauration lit.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare une sauvegarde d'exemple pour Cal.com.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées de la base de données et de NFS (par exemple, '0 2 * * *' pour tous les jours à 2 h du matin). Laissez vide pour désactiver les sauvegardes planifiées. |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique de la sauvegarde de la base de données lors du déploiement. Le fichier est lu depuis le bucket de sauvegardes. (par exemple, false) |
| `backup_source` | `"gcs"` | Yes | Laisser à `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip' ou 'auto'. Le format 'auto' le détecte à partir de l'extension de fichier. (par exemple, 'sql' ou 'tar') |
| `backup_uri` | `""` | **No** | Non utilisé. L'importation lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**`backup_uri` n'est pas utilisé.** L'importation lit le fichier nommé dans `backup_file` sur le formulaire (par défaut `backup.sql`)
provenant de `gs://gcs-$SERVICE-backups/`. Rien ne prépare
ce fichier pour Cal.com ; consultez *Pour aller plus loin*.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-14}

- Téléchargez l'exportation que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site qui contient des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Les identifiants de calendrier stockés sont chiffrés avec `CALENDSO_ENCRYPTION_KEY`, de sorte qu'une restauration dans un déploiement doté d'une clé différente s'arrête avant de modifier quoi que ce soit. Pour effectuer une restauration dans un nouveau déploiement, fournissez-lui l'ancienne clé avec `restore_data_keys` lors de son premier déploiement ; la sortie `data_key_secrets` nomme le secret qui détient la clé.

#### Points de vigilance {#watch-out-for-14}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-14}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire le journal du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce dernier.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Utile pour alimenter des données, créer des schémas supplémentaires ou exécuter du DDL personnalisé. (par exemple, false) |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://, par exemple 'my-bucket'). Utilisé uniquement lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL (par exemple, 'scripts/init/'). Les scripts seront exécutés par ordre alphabétique. Nommez les scripts avec des préfixes numériques pour les trier (par exemple, 001_schema.sql, 002_data.sql). Par exemple, 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. Activez cette option pour les scripts qui nécessitent des privilèges élevés (par exemple, la création d'utilisateurs ou l'installation d'extensions). (par exemple, false) |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM de bucket et le Job des scripts sont créés. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-15}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés en toute sécurité.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand l'utilisateur root est nécessaire.

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent par ordre de **nom de fichier** ; préfixez-les par `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel Cal.com s'exécute déjà, le déplacer vers votre propre domaine si vous en avez un et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et le test de santé créés par la ligne de base · passer optionnellement à votre propre domaine et y pointer l'URL publique de Cal.com · apprendre ce que fait le renommage de l'IP statique.
**Temps :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale — déjà inclus dans la ligne de base · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds et pods GKE. Utilisés pour cibler les règles de pare-feu VPC. Le tag par défaut 'nfsserver' est requis pour la connectivité NFS lorsque enable_nfs est défini sur true. Ajoutez des tags supplémentaires si nécessaire pour des règles de pare-feu personnalisées. (par exemple, ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Définir sur true pour activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. Lorsqu'il est activé, une Gateway avec une IP statique sera automatiquement provisionnée. (par exemple, false) |
| `application_domains` | `[]` | **No** | Liste des domaines personnalisés pour l'application (par exemple, ['app.example.com', 'www.example.com']). Si enable_custom_domain est défini sur true et que cette liste est vide, un domaine nip.io basé sur l'IP statique générée automatiquement sera utilisé pour les tests. |
| `reserve_static_ip` | `true` | Yes | Réserver une IP externe statique pour une configuration de point de terminaison prévisible (true/false). Recommandé pour la production. |
| `static_ip_name` | `""` | **No** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique à partir du préfixe de ressource. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Cal.com : la ligne de base s'exécute déjà derrière la Gateway** (Tâche 1, étape 3),
de sorte que leur application ne change rien. Utilisez ce lab pour inspecter la Gateway, puis soit la déplacer vers
votre propre domaine (`application_domains = ["scheduling.example.com"]`, puis un enregistrement `A` pointant
vers l'IP de la Gateway, et `webapp_url = "https://scheduling.example.com"` du Lab 3 afin que Cal.com
y construise ses liens et ses rappels de connexion), soit, dans *Pour aller plus loin*, la désactiver.

#### Étape 2 — Appliquer {#step-2--apply-16}

Uniquement si vous définissez un domaine : **Update** (avertissement : `enable_custom_domain` n'est pas update-safe). La
Gateway `$PREFIX-gateway`, l'HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale
`$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. Environ 10 minutes, puis jusqu'à
une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/auth/providers

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/auth/providers"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

Dans l'enregistrement du 2026-09-11, la Gateway a servi Cal.com une fois que la sonde de vivacité a répondu
200 ; avant cette correction, elle renvoyait 503.

#### Pour aller plus loin {#explore-further-16}

- **Confirmer qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme
  `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. `NodePort` n'est pas converti
  et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un véritable
  `LoadBalancer` avec sa propre IP et `GKE_SERVICE_URL` suit la nouvelle adresse au prochain démarrage
  de pod. Les liens et les rappels de connexion de Cal.com s'y adaptent, et les navigateurs y accèdent via du HTTP standard —
  non testé sur ce module.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réattribue la Gateway
  — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour Cal.com.

#### Points de vigilance {#watch-out-for-16}

- Modifier l'adresse publique déplace également l'URL propre de Cal.com. Les liens de réservation déjà envoyés et
  les URL de rappel du fournisseur de calendrier que vous avez enregistrées pointent vers l'ancienne adresse.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également mais n'a pas de
  certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Il s'agit de la ligne de base. Si vous avez désactivé la Gateway, la réactiver crée une nouvelle IP globale,
un hôte `nip.io` et un certificat : réexécutez la Tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`.
Supprimez tout enregistrement DNS que vous avez créé (et remettez `webapp_url` à vide).

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la page de connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (uniquement dans la console — la création programmatique est dépréciée) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 s'exécutent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification et l'autorisation via la Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit défini sur true. IAP offre une sécurité Zero Trust avec l'authentification Google, protégeant votre application avec un contrôle d'accès de niveau entreprise. (par ex., false) |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail d'utilisateurs autorisées à accéder via IAP (par ex., ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Les utilisateurs doivent posséder un compte Google. Les comptes de service peuvent être utilisés pour un accès automatisé. |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (par ex., ['group:engineering@example.com']). L'utilisation de groupes simplifie la gestion des accès. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est défini sur true. Créez-le dans Google Cloud Console > APIs & Services > Credentials. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est défini sur true. Créez-le dans Google Cloud Console > APIs & Services > Credentials. |
| `iap_support_email` | `""` | Oui | Contact de support pour l'écran de consentement. Requis (vérification au moment du plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** : configurez-le (type *Internal* si votre projet est dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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
```

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et effectuez un **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la propre page de connexion de Cal.com. Un utilisateur ne figurant pas dans la liste voit s'afficher une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-17}

- **IAP bloque également les pages de réservation publiques.** Toute personne ouvrant un lien de réservation doit passer par IAP, ce qui destine IAP à un Cal.com interne et non à un service prenant des réservations auprès du grand public.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-17}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir *Explore further* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui ouvre également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

`curl` vers `https://$HOST/api/auth/providers` renvoie à nouveau le code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service de backend de la Gateway · observer les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la politique `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; blocage basé sur le débit de 500 req/min par IP à la priorité 2000 ; autorisation par défaut) et l'associe via la `GCPBackendPolicy`. Active la Gateway. Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (par ex., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Avec Armor activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; avec Armor désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Définir sur true pour activer Cloud CDN via GCPBackendPolicy afin d'accélérer la diffusion de contenu à l'échelle mondiale. Configure automatiquement l'API Gateway avec les paramètres CDN. (par ex., false) |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_cloud_armor` n'est pas update-safe). Si la Gateway n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io` et l'adresse IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-18}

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

Activez vous-même le CDN (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-18}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/auth/providers"; done | sort | uniq -c`) — une fois que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors le code 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor protège uniquement la Gateway. Une IP externe L4 restante sur le Service (voir *Explore further* du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée ; si aucune autre fonctionnalité des labs 19 à 21 ne maintient la Gateway, celle-ci est supprimée et une IP de LB régionale est réservée à nouveau (relisez `LB_IP`).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module déploie — ou refuse honnêtement de déployer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Crée un périmètre classique doté de niveaux d'accès pour le VPC, les IP administratives, IAP et CI/CD. Ignore l'action avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que l'opérateur du déploiement n'a pas les permissions requises. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conserver `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume de journaux et les coûts de stockage Cloud Logging associés. |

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

**Update** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre : le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-19}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut perturber simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-19}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, réplicas (pods), autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne descend jamais en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et les réplicas (pods) sont remplacés (Recreate pendant que NFS est monté, attendez-vous donc à une courte interruption).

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

6. **Relancer un job de configuration de base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i prisma | tail -5   # migrations and connection errors
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Cal.com (Next.js) output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="calcom"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et les **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par réplica (pod).

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a aucune charge de travail (aucun espace de noms, aucun réplica/pod).** Le module découvre le cluster et lit son statut en effectuant un emprunt d'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture du statut échoue. Les versions précédentes considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Réplica (pod) non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde**, et non un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du réplica (pod) (Tâche 2, étape 3).
- **Cal.com affiche une page d'erreur après la connexion, ou le journal indique Prisma `P1000`/`P1001` :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL du NetworkPolicy. Après une rotation de mot de passe, redémarrez les réplicas (pods) (Lab 16).
- **Le job d'initialisation (init job) a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan plutôt que de ne pas s'exécuter silencieusement.
- **Réplica (pod) en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en expose aucun sur son formulaire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter) ou `FailedScaleUp` (quota processeur du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin d'intégrité au niveau du réplica (pod) — la vérification d'intégrité de la passerelle (Gateway health check) nécessite un code `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP via l'équilibreur de charge (LB).
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `service_annotations`/`service_labels` (non modifié sur un Service existant), `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution est allé à son terme dans les deux cas.
- **Échec de la compilation d'image ou de la mise en miroir :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le réplica (pod) s'exécute en tant que compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA les droits `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que les labs thématiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** (Sécurité → Gestion des clés) si nécessaire |
| Lab 18 | Votre bucket SQL intermédiaire | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

### Notes spécifiques à Cal.com pour les tâches 3 à 6 {#calcom-specific-notes-for-tasks-36}

- **Mise à niveau de Cal.com.** Définissez `application_version` sur le tag exact de la nouvelle version (Lab 3). L'image est re-buildée
  à partir de ce tag, et les migrations Prisma sont appliquées avant que la nouvelle version ne serve du trafic. Effectuez
  d'abord un export (Lab 17) : une migration ne peut pas être annulée par un retour arrière (rollback) de l'image.
- **Deux secrets Cal.com ne doivent pas être pivotés.** `CALENDSO_ENCRYPTION_KEY` chiffre les
  informations d'identification de calendrier et d'application stockées, et `NEXTAUTH_SECRET` signe les sessions (tâche 2, étape 5).
- **Pod Ready mais la passerelle renvoie 503.** Le chemin de vivacité ne répond plus par un 200 littéral —
  vérifiez `liveness_probe` (Lab 10) et `HealthCheckPolicy`.
- **Pod jamais Ready.** Lisez le journal du pod : *Invalid environment variables* (Variables d'environnement non valides) signifie que l'URL publique est
  erronée (vérifiez `GKE_SERVICE_URL` et `webapp_url`) ; `OOMKilled` signifie que `memory_limit` est inférieur à
  2 Gio ; une erreur de connexion Prisma signifie le conteneur secondaire (sidecar) proxy ou le job `db-init` ; *the site has no users yet* (le site n'a pas encore d'utilisateurs) signifie que le job `cal-prepare` n'a pas créé l'administrateur : lisez son journal et déployez
  à nouveau.
- **La connexion redirige vers le mauvais hôte.** L'URL publique a changé (Lab 19) ; redémarrez le pod pour que le
  point d'entrée prenne en compte le nouveau `GKE_SERVICE_URL`, ou définissez `webapp_url`.
- **Suppression.** La suppression du déploiement supprime la base de données Cal.com — tous les utilisateurs, types d'événements et
  réservations. Effectuez d'abord un export (Lab 17) et conservez-le avec la valeur `CALENDSO_ENCRYPTION_KEY`
  correspondante si vous prévoyez de le restaurer ailleurs.

## Annexe — Variables de câblage de la plateforme du Groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf en cas de personnalisation du module. (ex. : "Cal.com : Déployer l'application de planification open-source alternative à Calendly avec PostgreSQL géré et migrations Prisma automatisées.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://docs.radmodules.dev/docs/modules/CalCom_GKE') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP actuelles. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) pour décider quels bascules create_* de Services_GCP doivent être activées lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet cible. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux (false) pour le chemin de déploiement automatisé : la machine virtuelle Compute Engine NFS+Redis gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (ex. : ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (ex. : 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si vrai (true), les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez à vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux (false) le réserve aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie (true), le déploiement échoue au moment du plan (plan time) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `application_description` | `"Cal.com on GKE Autopilot"` | Oui | Brève description de l'application. Cette variable est présente pour des raisons de compatibilité d'interface mais n'est pas transmise à App_GKE — la variable `description` contrôle le champ de description de l'application et a priorité sur le point d'appel d'App_GKE. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Source de l'image de conteneur : 'prebuilt' (utiliser l'image existante du registre) ou 'custom' (builder à partir du Dockerfile). (ex. : 'prebuilt' ou 'custom') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | Image de conteneur pré-buildée (ex. : 'nginx:latest', 'us-docker.pkg.dev/cloudrun/container/hello'). Obligatoire lorsque container_image_source='prebuilt' sauf si l'on utilise un application_module. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources du conteneur. Spécifiez le processeur (ex. : '1000m' pour 1 CPU) et la mémoire (ex. : '512Mi', '2Gi'). Exemple : &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build de conteneur personnalisée. Obligatoire lorsque container_image_source='custom'. Fournissez le chemin ou le contenu du Dockerfile, le contexte de build et des arguments de build facultatifs. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Obligatoire lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (Multi-Cluster Services - MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé depuis d'autres clusters GKE dans le même parc (fleet). Nécessite que la fonctionnalité GKE Hub Multi-Cluster Services soit activée sur le cluster. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection du cluster. Stratégie de choix du cluster cible. (ex. : 'explicit', 'round-robin' ou 'primary') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Oui | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application, limitant le total de processeur, de mémoire et le nombre d'objets que l'application peut consommer. Empêche une seule charge de travail de monopoliser les ressources du cluster dans les environnements partagés. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes de processeur autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour n'appliquer aucun quota de requête de processeur. Utilisé uniquement lorsque enable_resource_quota est vrai (true). Accepte la notation de quantité CPU de Kubernetes. (ex. : '4', '4000m') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Oui | Total des limites de processeur autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour n'appliquer aucun quota de limite de processeur. Utilisé uniquement lorsque enable_resource_quota est vrai (true). Doit être supérieur ou égal à quota_cpu_requests. (ex. : '8', '8000m') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour n'appliquer aucun quota de requête de mémoire. Utilisé uniquement lorsque enable_resource_quota est vrai (true). Accepte la notation de quantité de mémoire Kubernetes. (ex. : '4Gi', '8192Mi') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour n'appliquer aucun quota de limite de mémoire. Utilisé uniquement lorsque enable_resource_quota est vrai (true). Doit être supérieur ou égal à quota_memory_requests. (ex. : '8Gi', '16384Mi') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour n'appliquer aucun quota de nombre de pods. Utilisé uniquement lorsque enable_resource_quota est vrai (true). (ex. : '20') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Laissez vide pour n'appliquer aucun quota de nombre de services. Utilisé uniquement lorsque enable_resource_quota est vrai (true). (ex. : '10') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour n'appliquer aucun quota de nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est vrai (true) et que workload_type est 'StatefulSet'. (ex. : '5') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (ex. : '10.201.0.0/24') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"calcomdb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_db', 'crm_production') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour la compatibilité et INERTE : la modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"calcomuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_user', 'crm_svc') Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour la compatibilité et INERTE : la modifier ne crée aucun utilisateur et ne renomme rien. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier à importer, dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, pointe vers le répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer lors de la fourniture de scripts personnalisés à partir d'un module wrapper. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_module` | `""` | Oui | Sélectionnez un module d'application préconfiguré pour une configuration automatique. Laissez vide ou à null pour une configuration manuelle. Lors de l'utilisation d'un module, l'image de conteneur, le port, le type de base de données, les limites de ressources et d'autres paramètres sont configurés automatiquement. Vous pouvez toujours remplacer n'importe quelle valeur de module en définissant explicitement la variable correspondante. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'à l'expiration du délai externe du build. Définissez-le au moins sur la propre durée d'exécution du job plus une marge. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, de sorte que sa définition n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel (wall-clock budget) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les nouvelles tentatives de backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, c'est donc la valeur par défaut d'App_GKE qui s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers les personnes concernées et apposez des labels d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes générées |
| Lab 3 — Identité de l'application | Épinglez `application_version`, définissez l'URL publique de Cal.com et observez quels champs d'identité ce module ignore |
| Lab 4 — Exécution et mise à l'échelle | Mettez à l'échelle Cal.com avec le HPA, choisissez entre VPA et HPA, et redimensionnez un pod en cours d'exécution |
| Lab 5 — Variables d'environnement et secrets | Injectez des configurations en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — Configuration du backend GKE | Façonnez le Service Kubernetes (ports, affinité), la stratégie de déploiement progressif et le délai de grâce (grace period), et sécurisez l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en StatefulSet avec un disque persistant par pod et **prouvez** la persistance grâce à un cycle écriture-redémarrage-lecture |
| Lab 9 — Fiabilité | Maintenez l'application disponible lors des mises à niveau des nœuds grâce à un PodDisruptionBudget et répartissez les réplicas entre les zones |
| Lab 10 — Observabilité | Lisez les sondes de Cal.com, comprenez pourquoi le chemin de vivacité doit renvoyer un code 200 littéral pour la Gateway, et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Enchaînez vos propres jobs après le `db-init` de Cal.com, ajoutez un CronJob planifié et un service auxiliaire que le pod de Cal.com atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; étudiez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Déplacez le montage NFS partagé (que Cal.com n'utilise pas lui-même) et prouvez que les fichiers qu'il contient survivent à un redémarrage |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y depuis le pod et chiffrez-le avec CMEK |
| Lab 15 — Cache Redis | Activez Redis et observez précisément quelles variables atteignent le pod de Cal.com, avec et sans mot de passe |
| Lab 16 — Configuration de la base de données | Découvrez quels paramètres de base de données nomment réellement celle de Cal.com, lisez ses extensions et exécutez une véritable rotation de mot de passe |
| Lab 17 — Sauvegarde et maintenance | Programmez le CronJob d'export de la base de données, exécutez une sauvegarde à la demande et identifiez le fichier qu'une restauration lit réellement |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données Cal.com |
| Lab 19 — Accès et mise en réseau | Inspectez l'équilibreur de charge Gateway API derrière lequel Cal.com s'exécute déjà, déplacez-le vers votre propre domaine et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google devant Cal.com avec IAP |
| Lab 21 — Cloud Armor & CDN | Associez un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et découvrez ce que le `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls & Journaux d'audit | Activez les journaux d'audit du projet ; étudiez un périmètre VPC Service Controls en mode simulation (dry-run) |
