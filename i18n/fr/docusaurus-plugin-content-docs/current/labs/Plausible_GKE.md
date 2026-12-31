---
title: "Plausible Analytics sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Plausible Analytics sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Plausible_GKE.md @ ce7fdd13 sha256:1d2092dde105 -->

# Plausible sur GKE Autopilot — Guide de lab {#plausible-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Plausible_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 60 à 90 minutes, la plus grande partie consistant à attendre deux déploiements (ClickHouse d'abord, puis Plausible), le build d'image et le certificat `nip.io` ; chaque lab de fonctionnalités 10 à 40 minutes ; chaque lab de bout en bout environ 8 à 9 heures.

Plausible Analytics Community Edition (CE) est une plateforme d'analyse Web open source, sans cookies et respectueuse de la vie privée. Le module **Plausible sur GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, à l'écoute sur le port **8000** (`HTTP_PORT`), avec un sidecar Cloud SQL Auth Proxy vers Cloud SQL pour PostgreSQL et un équilibreur de charge Gateway API avec un certificat `nip.io` géré par Google en amont.

Plausible possède **deux datastores**, et un seul d'entre eux provient de ce module :

- **PostgreSQL** (Cloud SQL, provisionné ici) héberge les comptes, les sites et les paramètres.
- **ClickHouse** héberge chaque affichage de page et chaque événement. Il n'est **pas** créé par ce module : vous déployez d'abord le module **ClickHouse_GKE** et transmettez son point de terminaison, sa base de données, son utilisateur et son secret de mot de passe (`clickhouse_url`, `clickhouse_db`, `clickhouse_user`, `clickhouse_password_secret`). Une vérification au moment du plan refuse l'apply si `clickhouse_url` est vide.

Les éléments spécifiques à Plausible proviennent de la configuration de l'application Plausible partagée : une image wrapper légère construite avec Cloud Build `FROM ghcr.io/plausible/community-edition:<tag>` (la version CE ne publie pas de tag `latest`, donc `application_version = "latest"` est épinglé à **`v3.2.1`** via l'argument de build `PLAUSIBLE_VERSION`) ; un point d'entrée cloud qui, à chaque démarrage, construit `DATABASE_URL` à partir des variables `DB_*` de la plateforme et `CLICKHOUSE_DATABASE_URL` à partir des variables `PLATFORM_CLICKHOUSE_*` plus le secret `CLICKHOUSE_PASSWORD` injecté (en encodant les deux mots de passe pour les URL), définit `BASE_URL` (votre `base_url`, sinon le secret `GKE_SERVICE_URL` injecté), exécute les commandes `db createdb` et `db migrate` de la version CE, crée le premier utilisateur s'il n'en existe aucun, puis démarre le serveur ; un job `db-init` (`postgres:15-alpine`) qui crée le rôle de base de données et la base de données ; et trois secrets générés, `SECRET_KEY_BASE` (64 caractères, signe les sessions), `TOTP_VAULT_KEY` (32 octets aléatoires, chiffre les secrets d'authentification multifacteur des utilisateurs) et le mot de passe initial de `admin@example.com`. Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités d'analyse de Plausible. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployez ClickHouse_GKE, puis une base de référence Plausible avec les valeurs par défaut qui y sont reliées, et vérifiez-la, y compris en vous connectant en tant qu'administrateur. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Le formulaire de ce module ordonne certains groupes différemment des autres modules GKE (l'IAP est le Groupe 5, les variables d'environnement se trouvent dans le Groupe 6, le calendrier des sauvegardes dans le Groupe 7, les scripts SQL personnalisés dans le Groupe 9), les labs suivent donc la numérotation de ce module. Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → annuler (rollback).
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer ClickHouse_GKE, puis Plausible avec les valeurs par défaut reliées, se connecter en tant qu'administrateur et identifier chaque ressource créée | 60 à 90 min | Base de référence | Aucun (ClickHouse_GKE est déployé lors de la Tâche 1) |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Petit | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Injecter la configuration Plausible et les secrets Secret Manager, affiner la temporisation d'arrêt et de déploiement, et comprendre pourquoi la segmentation réseau par espace de noms couperait Plausible de ClickHouse | 30 min | Négligeable | Le service mesh ou le multi-cluster nécessite des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir le Deployment Plausible sans état en un StatefulSet avec un disque par pod, **prouver** la persistance avec une séquence écriture-redémarrage-lecture, et comprendre pourquoi Plausible n'en a pas besoin | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir Plausible disponible pendant les mises à niveau de nœuds avec un PodDisruptionBudget, répartir les réplicas entre les zones et exécuter vos propres scripts SQL sur sa base de données | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi Plausible n'y écrit jamais | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Découvrir comment les connexions PostgreSQL et ClickHouse de Plausible sont câblées, ajouter des extensions et des alias `DB_*`, et exécuter une rotation complète de mot de passe de base de données | 40 min | Faible (un job de rotation et un déclencheur) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Programmer le CronJob d'export PostgreSQL, exécuter une sauvegarde à la demande, comprendre ce qu'une restauration nécessite et ce que l'export ne couvre pas (ClickHouse) | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer ClickHouse_GKE et Plausible depuis la plateforme RAD dans le bon ordre, relier les sorties de ClickHouse à Plausible, se connecter en tant qu'administrateur et localiser chaque ressource provisionnée par le module dans le cluster et le projet.
- Expliquer quelle partie des données de Plausible réside dans Cloud SQL PostgreSQL et laquelle réside dans ClickHouse, et ce que cela implique pour les sondes, les sauvegardes, les politiques réseau et la suppression.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont les deux modules dépendent). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- **ClickHouse_GKE**, déployé dans le même projet et le même cluster **avant** Plausible (tâche 1, étape 1). Plausible ne peut pas démarrer sans lui.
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
export APP="plausible"          # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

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

# The ClickHouse deployment (Task 1, step 1) — its namespace starts with "clickhouse"
export CH_NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^clickhouse${TENANT}[0-9a-f]{8}$" | head -1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE  ClickHouse=$CH_NS"
```

`NS`, `SERVICE`, `PREFIX`, `DB_SECRET` et `CH_NS` sont vides tant que les déploiements n'existent pas ; relancez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour la forme générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la tâche 1 y affecte également `LB_IP`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La référence de base correspond aux valeurs par défaut du module plus les quatre valeurs ClickHouse. Le groupe 1 (`project_id`, `tenant_id`, `region`, `clickhouse_url`) est le seul groupe que vous devez définir ; il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Plausible (limite de 1 vCPU / 512 MiB) mis à l'échelle automatiquement de 1 à 10 pods par un HPA ; un Deployment (`workload_type = "Deployment"`) avec la stratégie `RollingUpdate` déduite, car aucun partage NFS n'est monté (`enable_nfs = false`) ; un sidecar Cloud SQL Auth Proxy, permettant à Plausible d'atteindre PostgreSQL sur `127.0.0.1` ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets `SECRET_KEY_BASE`, `TOTP_VAULT_KEY` et le mot de passe de la base de données dans Secret Manager ; `CLICKHOUSE_PASSWORD` injecté à partir du secret créé par ClickHouse_GKE ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`, `reserve_static_ip = true`) ; le bucket `gcs-<service>-backups` du socle ainsi qu'un CronJob nocturne d'export de base de données ; et un PodDisruptionBudget. Plausible ne nécessite aucun bucket d'application et n'utilise jamais Redis.

1. **Déployez d'abord ClickHouse_GKE.** Ouvrez **Solutions → Solution Catalog → RAD modules**, ouvrez **ClickHouse (GKE)**, choisissez **Configuration Form**, définissez `project_id` ainsi que le **même** `tenant_id` que vous attribuerez à Plausible, laissez `application_version` sur sa valeur par défaut épinglée (ce module rejette `latest`), puis déployez-le. Attendez qu'il soit opérationnel :

   ```bash
   # re-run the Prerequisites block so CH_NS is set, then:
   kubectl get pods -n "$CH_NS"                                  # 1/1 Running
   kubectl run ch-ping -n "$CH_NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
     curl -s "http://$(kubectl get svc -n "$CH_NS" -o jsonpath='{.items[0].metadata.name}'):8123/ping"
   # Ok.
   ```

   Ouvrez la section **Outputs** du déploiement ClickHouse et notez quatre valeurs : `clickhouse_internal_endpoint`, `clickhouse_database`, `clickhouse_username` et `clickhouse_password_secret_id`. Utilisez l'endpoint **interne** (`http://<service>.<namespace>.svc.cluster.local:8123`) : les deux applications s'exécutent dans le même cluster, et c'est la configuration utilisée lors de l'exécution du 18-08-2026. Le Service propre à ClickHouse écoute sur les ports 8123/9000, et non sur le port 80.

   > Déployer la solution **product-analytics** au lieu des deux modules un par un effectue ce câblage pour vous (ClickHouse constitue la vagues 1, Plausible la vague 3, et les quatre valeurs sont transmises entre eux).

2. **Déployez Plausible.** Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Plausible (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, `tenant_id` et `clickhouse_url` ; puis, sous **Enable advanced mode**, configurez `clickhouse_password_secret`, `clickhouse_db` et `clickhouse_user` (groupe 16) à partir des sorties (outputs) de ClickHouse. Conservez toutes les autres valeurs par défaut, cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

   ```hcl
   clickhouse_url             = "http://<clickhouse-service>.<clickhouse-namespace>.svc.cluster.local:8123"
   clickhouse_password_secret = "<clickhouse_password_secret_id output>"
   clickhouse_db              = "plausible_events_db"     # clickhouse_database output
   clickhouse_user            = "plausible"               # clickhouse_username output
   ```

   `clickhouse_url` doit être un `http(s)://host[:port]` brut — le formulaire rejette les identifiants ou un chemin d'accès. S'il est vide, le plan s'arrête avec le message *"clickhouse_url must be set — Plausible cannot run without its ClickHouse event store."* et rien n'est créé.

3. La plateforme déploie d'abord Services_GCP si le projet ne le possède pas, puis construit l'image wrapper de Plausible avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager ainsi que le bucket de sauvegarde, et exécute les jobs ponctuels : `db-create` du socle, puis `db-init` de Plausible. Enfin, elle crée le Deployment — dont le premier démarrage exécute `db createdb` (la base de données d'événements ClickHouse, si elle est absente) et `db migrate` (les migrations PostgreSQL et ClickHouse) et crée le premier utilisateur avant que le serveur n'écoute — ainsi que la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

4. Lorsque le déploiement indique qu'il a réussi, relancez le bloc de variables d'environnement (shell-variable) issu des **Prerequisites**, puis listez le contenu de l'espace de noms et recherchez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` doté d'un pod `2/2` (Plausible plus `cloud-sql-proxy`), d'un HPA `1/10`, de Jobs `db-create` et `db-init` terminés, d'un CronJob `$SERVICE-db-export` et d'une Gateway `${PREFIX}-gateway`. La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le Service Plausible est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 5) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de poser un diagnostic. Si la Gateway n'obtient jamais d'adresse, vérifiez le quota `IN_USE_ADDRESSES` du projet — c'est ce qui avait bloqué lors de l'exécution du 18-08-2026.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `clickhouse_url` | `""` | Oui | Point de terminaison HTTP de base du serveur ClickHouse SANS les identifiants ni le chemin de la base de données — la sortie clickhouse_internal_endpoint (même cluster, recommandé) ou clickhouse_endpoint (LoadBalancer) de ClickHouse_GKE. REQUIS. (par ex., 'http://clickhouse-svc.ns.svc.cluster.local:8123') |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Plausible est accessible via la Gateway. `/` effectue des redirections, vérifiez donc le chemin de santé (health path), qui répond par 200 sans authentification :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"                  # expect 200
   curl -s "$URL/api/health"; echo                                              # a small JSON body
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$URL/"         # expect 302
   ```

   L'enregistrement du 18/08/2026 a mesuré `/api/health` **200** et `/` **302** (via l'équilibreur de charge Service, et non la Gateway). Un code 200 est nécessaire, mais non suffisant : la première connexion ci-dessous prouve que PostgreSQL fonctionne, et la première consultation de page enregistrée (étape 5) prouve que ClickHouse fonctionne.

2. Vérifiez les paramètres transmis au point d'entrée et ce qu'il a généré. `DATABASE_URL` et
   `CLICKHOUSE_DATABASE_URL` ne figurent pas dans la spécification du pod — le point d'entrée les compose au démarrage
   et journalise les hôtes (jamais les mots de passe) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo CH=$PLATFORM_CLICKHOUSE_URL DB=$PLATFORM_CLICKHOUSE_DB USER=$PLATFORM_CLICKHOUSE_USER; echo GKE_SERVICE_URL=$GKE_SERVICE_URL; printenv CLICKHOUSE_PASSWORD | wc -c'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A3 'plausible-entrypoint'
   ```

   Attendez-vous à `DB_HOST=127.0.0.1` (le proxy sidecar), `DB_NAME`/`DB_USER` égaux au nom du service
   avec des underscores, vos valeurs ClickHouse, `GKE_SERVICE_URL` = `$URL`, une longueur de mot de passe non nulle, et des lignes de journal `DATABASE_URL host`, `CLICKHOUSE host`, `BASE_URL` suivies de `Running db
   createdb + db migrate...`. `BASE_URL` doit être égal à `$URL` : Plausible l'écrit dans l'extrait de suivi et les liens des e-mails, et son serveur Phoenix vérifie le `Origin` de chaque WebSocket du navigateur par rapport à cette valeur.

3. Vérifiez le chemin de la sonde au niveau du pod, de la même manière que kubelet l'appelle (avec l'IP du pod, et sans suivre les redirections). Utilisez un pod jetable `curl` plutôt que de compter sur les outils intégrés à l'image Plausible :

   ```bash
   POD_IP=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}')
   kubectl run probe-check -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
     curl -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:8000/api/health"
   # 200 — a literal 200 is what the Gateway health check requires
   ```

4. **Connectez-vous en tant qu'administrateur.** Lors de son premier démarrage, avant que le site ne soit public, le conteneur crée l'utilisateur `admin@example.com` avec un mot de passe généré. Les **Sorties** (Outputs) du déploiement affichent
   `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous avec ce mot de passe. Vous pourrez ensuite le modifier dans Plausible.
   L'inscription reste ouverte jusqu'à ce que vous la fermiez (Lab 6) : toute personne trouvant l'adresse `nip.io` peut
   créer un compte ordinaire. Placez IAP en amont (Lab 5) si l'adresse peut être vue par d'autres. Ouvrez
   la console de développement du navigateur lors de votre connexion : il ne devrait y avoir aucune erreur `403` sur `/live/websocket`
   (voir la Tâche 5).

5. Ajoutez un site dans l'interface (n'importe quel nom de domaine que vous contrôlez ou un espace réservé). Plausible affiche
   l'extrait de suivi ; son hôte `src` est `BASE_URL`, il doit donc afficher
   `<script defer data-domain="<your-domain>" src="https://<ip-with-dashes>.nip.io/js/script.js">`.
   Chargez une page contenant cet extrait (ou utilisez la vérification d'installation du site) et confirmez qu'une visite
   apparaît sur le tableau de bord : cet événement a été écrit dans **ClickHouse** ; seuls votre compte et la
   définition du site se trouvent dans PostgreSQL.

6. Voyez ce que la base de référence a également créé :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # the DB password plus …-plausible-secret-key-base, …-plausible-totp-vault-key and …-plausible-admin-password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # …-backups only
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne modifiez jamais `SECRET_KEY_BASE` ou `TOTP_VAULT_KEY` à la légère.** Le premier signe les sessions —
   le remplacer déconnecte tout le monde ; le second chiffre le secret à double facteur de chaque utilisateur — le remplacer
   invalide tous les authentificateurs enregistrés. Tous deux sont générés une seule fois et maintenus stables par le module.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. (par ex., &#123; environment = "dev", team = "platform" }) |
| `base_url` | `""` | Oui | URL de base publique de cette instance Plausible (BASE_URL) — détermine l'extrait du script de suivi et les liens dans les e-mails. Laissez vide pour utiliser l'URL de service prédite par la plateforme. (par ex. 'https://plausible.example.com') |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

Attendu : les deux libellés sont présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/health" >/dev/null; done`) pour observer les mouvements des panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 5) et par
  les comptes propres à Plausible, et non par cette liste.

#### Également dans ce groupe : `base_url` {#also-in-this-group-base_url}

`base_url` est spécifique à Plausible. Il devient la variable d'environnement `BASE_URL` ; lorsqu'il est vide,
le point d'entrée utilise la valeur injectée `GKE_SERVICE_URL` (l'adresse `https://<ip-with-dashes>.nip.io`
de la Gateway). Plausible utilise `BASE_URL` pour le `src` du script de suivi, les liens dans les e-mails et la
vérification `Origin` sur les WebSockets du navigateur, il doit donc s'agir de l'adresse réellement utilisée par les utilisateurs. Ne le définissez qu'une fois
qu'un domaine personnalisé atteint ce déploiement (Lab 19) :

```hcl
base_url = "https://analytics.<your-domain>"   # only after that host serves this deployment
```

Vérifiez avec `kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv BASE_URL` et l'extrait affiché pour un
site. Un `base_url` qui ne correspond pas à l'adresse dans le navigateur provoque l'échec des
mises à jour en direct du tableau de bord avec des erreurs WebSocket 403, tandis que les chargements de pages ordinaires continuent de fonctionner. *Code présent uniquement sur ce module ;
la solution de repli vers `GKE_SERVICE_URL` est celle utilisée par la version de référence du 18/08/2026.*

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
| `application_name` | `"plausible"` | **Non** | Identifiant interne de l'application. (par ex. 'plausible', 'plausible-analytics') |
| `application_display_name` | `"Plausible"` | Oui | Nom lisible par l'homme pour l'application. (par ex. 'Plausible', 'Plausible Analytics') |
| `application_description` | `"Plausible Analytics on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application. (par ex. 'Plausible sur GKE') |
| `application_version` | `"latest"` | Oui | Tag d'image Plausible CE (ghcr.io/plausible/community-edition). CE ne publie aucun tag 'latest' — 'latest' est épinglé à une version stable connue au moment du build. (par ex. 'v3.2.1') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Plausible (lab)"                   # shows up in the dashboard title
application_description  = "Plausible lab deployment"          # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Plausible (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un tag de version Plausible CE exact issu de `ghcr.io/plausible/community-edition` (par exemple le tag épinglé `v3.2.1` ou un tag plus récent `v…`). Il est transmis au build du wrapper sous le nom `PLAUSIBLE_VERSION` — et non `APP_VERSION`, que le socle définit lui-même — de sorte que le tag que vous choisissez est le tag que vous obtenez. Surveillez l'historique **Cloud Build → History** pour le build, puis confirmez la nouvelle image : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Lors de son premier démarrage, la nouvelle version exécute `db migrate` sur PostgreSQL et ClickHouse ; effectuez d'abord un export (Lab 17), car il n'existe pas de chemin de retour arrière pour les données migrées. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La référence déduit la stratégie **RollingUpdate** (aucun système NFS n'est monté), de sorte qu'un nouveau pod démarre et exécute ses migrations pendant que l'ancien continue de servir. La commande `db migrate` du point d'entrée est la commande propre à l'image CE ; deux pods démarrant ensemble (par exemple avec `min_instance_count = 2`) l'exécutent tous les deux.
- `latest` n'existe pas pour Plausible CE ; le module le mappe vers `v3.2.1`. Un tag qui n'existe pas fait échouer le build et la charge de travail conserve l'image précédente.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Plausible"
application_description  = "Plausible Analytics on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; rebuilds v3.2.1 — a downgrade after migrations is not supported
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **No** | Détermine l'origine de l'image de conteneur. Utilisez 'custom' (par défaut) pour builder une image wrapper via Cloud Build, ou 'prebuilt' pour déployer directement l'image officielle de Plausible. |
| `min_instance_count` | `1` | Yes | Nombre minimal de répliques de pods. Définit le champ minReplicas du HPA (par exemple, 1, 2). |
| `max_instance_count` | `10` | Oui | Nombre maximal de réplicas de pods autorisés. Définit le champ maxReplicas du HPA. (par ex., 10, 20) |
| `container_image` | `""` | Yes | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `8000` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Plausible CE utilise 8000 par défaut (HTTP_PORT). |
| `container_resources` | voir `variables.tf` | Oui | Limites CPU/mémoire pour le conteneur Plausible. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build. Dockerfile / contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de débit des registres. |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions par socket Unix sécurisées vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **No** | Type de contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour les charges de travail sans état (par défaut pour Plausible). |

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

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- **`workload_type`** est dans ce groupe sur ce module et est défini de manière figée à `"Deployment"`, ce qui
  convient à Plausible : le pod ne conserve aucun état sur disque. Comme cette valeur est définie explicitement, l'activation d'un
  disque par pod (`stateful_pvc_enabled = true`, lab 7) sans définir également
  `workload_type = "StatefulSet"` fait échouer le plan au lieu de convertir la charge de travail.
- **`container_image_source = "prebuilt"`** exécuterait directement l'image en amont, **sans** le
  point d'entrée wrapper qui construit `DATABASE_URL` et `CLICKHOUSE_DATABASE_URL` et exécute les
  migrations, et avec `application_version = "latest"`, il rechercherait un tag que Plausible CE ne
  publie pas. Conservez `custom` (code uniquement — non testé sur un module).
- `enable_cloudsql_volume` doit rester `true` sur ce module : c'est ce qui ajoute le sidecar proxy vers
  lequel `DB_HOST=127.0.0.1` pointe.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 10
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

L'HPA redimensionne le déploiement à un seul pod.

---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Plausible. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | E-mail de support affiché sur l'écran de consentement IAP. Recommandé lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

*Code uniquement :* IAP nécessite un client OAuth, donc sur `App_GKE`, seules les trois vérifications au moment de la planification ont été exécutées (toutes se sont déclenchées) ; la connexion de bout en bout n'a été exécutée sur aucun module.

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de Plausible — IAP est une barrière supplémentaire placée devant les comptes de Plausible, et non un remplacement de ceux-ci. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-3}

- **Suivi avec IAP activé :** les navigateurs des visiteurs chargent `/js/script.js` et envoient des requêtes à `/api/event` sur ce même hôte. Par conséquent, avec IAP en amont, ces requêtes anonymes sont redirigées vers la connexion Google et **aucune page vue n'est enregistrée** depuis les sites que vous suivez. IAP convient à un Plausible utilisé uniquement pour consulter des tableaux de bord de données collectées ailleurs ; pour un collecteur public, désactivez IAP et appuyez-vous sur les propres comptes de Plausible ainsi que sur l'enregistrement fermé (lab 6).
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-3}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-3}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** transmettre la configuration et les secrets de Plausible au pod, affiner les délais d'arrêt et de déploiement, et comprendre pourquoi le NetworkPolicy de l'espace de noms n'est pas adapté à cette application.

**Vous allez :** fermer l'enregistrement ouvert de Plausible à l'aide d'une variable d'environnement · injecter un secret Secret Manager et observer une valeur en clair d'apparence confidentielle se transformer en Secret Kubernetes · augmenter la période de grâce et le délai d'expiration du déploiement · lire les règles de trafic sortant (egress) du NetworkPolicy et constater qu'il n'en existe aucune pour ClickHouse.
**Durée :** 30 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1. Multi-Cluster Services nécessite une flotte enregistrée ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas utilisés ici.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution. À utiliser pour la configuration de Plausible non sensible (par exemple, &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes dans lequel la charge de travail Plausible est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifierait est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. (ex. : 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Affinité de session du Service Kubernetes. Utilisez 'None' pour un service sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Yes | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Yes | Secondes pendant lesquelles Kubernetes attend la fin de l'exécution du pod avant de le supprimer de force (kill). (ex. : 30) |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (ex. : 600) |
| `network_tags` | `[]` | Oui | Balises réseau GCE appliquées aux nœuds GKE du cluster. Utilisées pour les règles de pare-feu. Non affichées dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique des règles Kubernetes NetworkPolicy pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `environment_variables` atteignent le conteneur Plausible tels quels et sont fusionnés **après** ceux
  propres au module (`HTTP_PORT`, `PLATFORM_CLICKHOUSE_*`, `BASE_URL`), de sorte qu'une clé définie ici l'emporte.
  Les paramètres utiles de Plausible CE incluent `DISABLE_REGISTRATION` (`true` ou `invite_only`) et la
  famille `MAILER_*`/`SMTP_*` pour les e-mails sortants.
- `secret_environment_variables` associe un nom de variable d'environnement à un nom de secret Secret Manager ; le secret
  est synchronisé dans l'espace de noms et l'identité de charge de travail obtient `secretAccessor` sur celui-ci.
- `protect_sensitive_environment_variables` (par défaut `true`) déplace toute entrée `environment_variables` en clair
  dont le nom ressemble à un identifiant vers le Secret Kubernetes `<PREFIX>-explicit-secrets`.
  Cette option est masquée dans le formulaire des projets gérés par RAD.
- `secret_rotation_period` programme uniquement des **notifications** de rotation pour Secret Manager ; il ne fait
  aucune rotation. `secret_propagation_delay` est un temps d'attente après la création du secret, rien de plus.
- `network_tags` est transmis mais ne modifie rien sur la charge de travail en cours d'exécution (voir le lab 19).
- `deployment_strategy` est transmis au socle (depuis le 18/11/2026 ; sa description
  indique toujours *"Not referenced"*, ce qui est obsolète). Laissé à `null`, il est déduit : `RollingUpdate` ici,
  car aucun NFS n'est monté.
- `enable_network_segmentation` crée un NetworkPolicy de refus par défaut (default-deny) dont les règles de trafic sortant autorisent le DNS,
  HTTPS sur le port 443, l'espace de noms lui-même, le serveur de métadonnées, l'IP privée Cloud SQL, Redis (6379)
  et NFS (2049) — et **rien d'autre**. ClickHouse s'exécute dans un autre espace de noms sur le port 8123. Par conséquent,
  avec la segmentation activée, Plausible perdrait son magasin d'événements (ainsi que le serveur SMTP sortant).
  C'est pourquoi ce lab lit la politique plutôt que de l'appliquer à Plausible.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Limitez le réplica à
votre région — les projets gérés par RAD refusent les secrets répliqués à l'échelle globale :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  DISABLE_REGISTRATION = "invite_only"     # Plausible: no more open sign-up
  LAB_API_TOKEN        = "not-really-secret"   # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"          # env name -> Secret Manager secret name
}                                          # use single underscores: the sync rejects "__"
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots run migrations
session_affinity                 = "ClientIP"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté à la synchronisation Secret Manager, les Secrets Kubernetes sont mis à jour
et le pod est redémarré (RollingUpdate). Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv DISABLE_REGISTRATION LAB_API_KEY LAB_API_TOKEN'
# invite_only / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(DISABLE_REGISTRATION|LAB_)"
# DISABLE_REGISTRATION  invite_only
# LAB_API_KEY           <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN         <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.sessionAffinity}{"\n"}'                            # ClientIP
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                           # RollingUpdate

# Plausible itself: open sign-up is gone
curl -s "$URL/register" | grep -i -c "invitation"      # non-zero: the page now asks for an invitation
```

Un pod qui est `2/2 Running` constitue une preuve en soi : un objet `secretKeyRef` non résoluble empêche un pod de démarrer. Le test `invite_only` lit le texte de la page de Plausible, qui peut changer entre les versions ; la relecture des variables d'environnement ci-dessus constitue la preuve fiable.

#### Pour aller plus loin {#explore-further-4}

- **Lire la NetworkPolicy sans perturber Plausible.** La politique du socle se trouve dans `App_GKE/network_policy.tf` ; ses règles d'egress sont listées ci-dessus. Si vous souhaitez en observer l'effet, faites-le uniquement dans un déploiement jetable : avec `enable_network_segmentation = true`, une requête du pod Plausible vers `$PLATFORM_CLICKHOUSE_URL/ping` doit expirer (timeout), tandis que `$URL/api/health` peut toujours répondre depuis le pod. *Lecture de code seule — non exécutée sur un module doté d'une dépendance inter-espace de noms.*
- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). En deux minutes environ, le Secret Kubernetes affiche `v2` ; le processus en cours d'exécution conserve l'ancienne valeur jusqu'à `kubectl rollout restart "$WL" -n "$NS"`.

#### Points de vigilance {#watch-out-for-4}

- **N'activez pas `enable_network_segmentation` sur Plausible** à moins d'avoir ajouté votre propre chemin d'egress vers ClickHouse : la politique du module ne comporte aucune règle pour cela, l'apply passe au vert et Plausible perd son magasin d'événements.
- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- Le secret référencé doit exister avant la mise à jour ; les valeurs pivotées n'atteignent le pod qu'en cas de redémarrage.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

```hcl
environment_variables            = {}       # re-opens registration; keep DISABLE_REGISTRATION if you want it closed
secret_environment_variables     = {}
termination_grace_period_seconds = 30
deployment_timeout               = 1800
session_affinity                 = "None"
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque à blocs persistant en migrant la charge de travail vers un StatefulSet, prouver que les données survit au remplacement d'un pod et comprendre pourquoi Plausible n'en a pas besoin.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job automatisé de sauvegarde de base de données. Laissez vide pour désactiver. (par exemple, '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PersistentVolumeClaim (PVC) dans la spécification du StatefulSet. Inutile pour Plausible (sans état). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. (par exemple, '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. (par exemple, 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) en plus du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par exemple, 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

**Ce qui s'applique ici.** Plausible ne conserve rien sur son propre disque — les comptes et les sites sont dans PostgreSQL, les événements dans ClickHouse — de sorte que le module le déploie sous forme de `Deployment` et que `stateful_pvc_enabled` n'est pas défini. Ce lab illustre le mécanisme sur Plausible avec un chemin temporaire ; ce n'est pas un besoin inhérent à Plausible. `workload_type` se trouve dans le groupe 4 de ce formulaire et est défini de manière figée sur `"Deployment"`, vous devez donc le modifier **en même temps que** vous activez le PVC. Les deux champs de sauvegarde de ce groupe (`backup_schedule`, `backup_retention_days`) concernent l'export de base de données et sont abordés dans le Lab 17.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
workload_type                  = "StatefulSet"   # Group 4 field; required here, the module hard-sets "Deployment"
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # a scratch path Plausible itself never uses
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # Plausible runs as uid 999 (wrapper Dockerfile); a non-zero fsGroup makes the PVC group-writable
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_GKE`*, le module de référence PostgreSQL, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"   # 200 — still serving
```

#### Pour aller plus loin {#explore-further-5}

- NFS étant également activé (Lab 13), essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` et laissez `workload_type = "Deployment"` (la valeur par défaut de ce module) : le plan échoue en mentionnant les deux variables.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"       # back to the module default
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

> **Objectif :** Plafonner les totaux de processeurs, de mémoire et d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements progressifs (rollouts) normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites totales de CPU autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (par exemple, '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '8Gi', '16384Mi'). |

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

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit opéré.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuez une modification de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surcapacité (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services additionnels (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les déploiements progressifs (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective :** Maintenir le service Plausible actif lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, répartir les répliques entre les domaines de défaillance et exécuter vos propres scripts SQL sur sa base de données PostgreSQL (ce module place le SQL personnalisé dans le même groupe).

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être simultanément indisponibles lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsque défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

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

**Update**. Le PDB est mis à jour, le modèle de pod reçoit les contraintes de répartition (un rollout), et le HPA passe à 2. ~5-10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous pouvez rencontrer l'erreur du provider "Missing Resource Identity" — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement encore sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 10
pdb_min_available      = "1"
enable_topology_spread = false
```

#### Également dans ce groupe : scripts SQL personnalisés {#also-in-this-group-custom-sql-scripts}

Les quatre champs `custom_sql_scripts*` exécutent chaque fichier `.sql` situé sous un préfixe de bucket, par ordre lexicographique, sur la base de données **PostgreSQL** de Plausible sous forme de Job (`<SERVICE>-custom-sql-scripts`). Ils ne touchent jamais à ClickHouse. Utilisez une table qui vous est propre — ne modifiez jamais les tables de Plausible, qui sont gérées par ses migrations.

```bash
export SQL_BUCKET="<your-bucket>"
gcloud storage buckets create "gs://${SQL_BUCKET}" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_marker (id serial primary key, note text, at timestamptz default now());\n' \
  | gcloud storage cp - "gs://${SQL_BUCKET}/sql/01-create.sql"
printf "INSERT INTO lab_marker (note) VALUES ('group 9 ran');\n" \
  | gcloud storage cp - "gs://${SQL_BUCKET}/sql/02-insert.sql"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"
custom_sql_scripts_path     = "sql"
custom_sql_scripts_use_root = false   # run as the app user, so it owns the new table
```

**Mise à jour** (attention : `enable_custom_sql_scripts` ne gère pas la mise à jour de manière sécurisée). Le module accorde à son identité de charge de travail (workload identity) un accès en lecture à votre bucket et exécute le Job. Ensuite :

*Vérifié sur `Odoo_GKE`*, le module de référence PostgreSQL, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl logs -n "$NS" job/"${SERVICE}-custom-sql-scripts" --all-containers | grep -E 'Found|\.sql|CREATE|INSERT'
# Found 2 SQL script(s); 01-create.sql before 02-insert.sql; CREATE TABLE; INSERT 0 1
```

L'image Plausible ne dispose d'aucun `psql`, le journal (log) du Job sert donc ici de relecture. Le simple fait de téléverser un nouveau contenu de script ne relance pas le Job ; il s'exécute à nouveau lorsque sa définition change. Rédigez des scripts qui peuvent être exécutés deux fois sans risque. `custom_sql_scripts_use_root = true` s'exécute en tant que `postgres`, et les objets qu'il crée appartiennent à cet utilisateur. Rétablissez la situation en remettant `enable_custom_sql_scripts = false` et les trois autres champs à leurs valeurs par défaut ; supprimez le bucket à la tâche 6.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Plausible expose /api/health pour les contrôles de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (Startup Probe). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (Uptime Check). Exemple : &#123; enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 30      # up to ~4 min: every start runs db createdb + db migrate first
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/health" # Plausible's "/" answers 302, which an uptime check counts as a failure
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

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 30

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Pointez `uptime_check_config.path` vers `/` et observez l'échec du test : Plausible répond `/` avec une redirection 302 vers sa page de connexion.
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie du 3xx ou du 204 satisfait kubelet mais fait échouer le contrôle de santé de la Gateway (qui exige un code 200 littéral). Le code `/` de Plausible est un 302, ne le sondez donc jamais.
- **Sur ce module, les variables de sondes dynamiques sont `health_check_config` (vivacité, disponibilité [readiness] et contrôle de santé de la Gateway) et `startup_probe_config`.** Le wrapper les mappe vers les sondes que la configuration de Plausible transmet au socle ; il n'y a pas de champs `liveness_probe`/`startup_probe` séparés, contrairement à la plupart des modules GKE.
- Le budget de démarrage doit couvrir `db createdb` + `db migrate` à chaque démarrage ; une mise à niveau de version comportant de longues migrations nécessite un paramètre `failure_threshold` plus élevé, sous peine de voir kubelet tuer le pod en plein milieu de la migration.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, path = "/api/health" }
health_check_config  = { enabled = true, path = "/api/health" }
uptime_check_config  = { enabled = false, path = "/api/health" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (en plus du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un pod compagnon `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation (Init Jobs). Jobs Kubernetes à exécuter avant le démarrage de l'application. Plausible exécute automatiquement les migrations Prisma au démarrage ; cette liste est utilisée pour le job db-init qui précrée la base de données et l'utilisateur. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION du job et non sa FIN d'exécution. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), ce qui vaut false par ici, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 secondes et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par ex., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: a job named db-init replaces the built-in one
    name             = "db-init"
    description      = "Create Plausible PostgreSQL database and user"
    image            = "postgres:15-alpine"
    script_path      = "../Plausible_Common/scripts/create-db-and-user.sh"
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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_GKE`*, le module de référence PostgreSQL, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv NGINX_URL                # http://<SERVICE>-nginx:80
kubectl run nginx-check -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"      # 200
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous fournissez s'exécutent aux côtés du `db-init` par défaut ; un job portant le même nom le **remplace**.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods frères comptent pour un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod. Plausible n'utilise pas `NGINX_URL` en soi ; il illustre uniquement le mécanisme. L'image de Plausible ne contenant ni Python ni Node, l'appel est effectué depuis un pod jetable `curl` dans le même espace de noms.
- Le job `db-init` crée le rôle et la base de données de Plausible. Un remplacement doit faire de même. Son `script_path` est résolu depuis le répertoire du socle, d'où la forme `../Plausible_Common/…`.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []           # only the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit défini sur true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes Cloud Deploy (Cloud Deploy Stages). Définit le pipeline de promotion. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

*Code uniquement — nécessite un dépôt GitHub ; ne s'exécute sur aucun module.* Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par environnement ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé, prouver que les fichiers survit à un remplacement de pod et constater que Plausible n'a rien à y placer.

**Vous allez :** monter le partage sur un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` à `REDIS_HOST` · voir la stratégie de déploiement passer à `Recreate`.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

**Ce qui s'applique ici.** Plausible n'écrivant rien sur un partage de fichiers, `enable_nfs` est désactivé par défaut et ce lab démontre uniquement le mécanisme. La VM NFS de Services_GCP importe toujours pour ce module d'une manière : l'injection Redis du socle est activée (ce wrapper déclare `enable_redis` mais ne le transmet pas, le `true` par défaut du socle s'applique donc) et pointe `REDIS_HOST` vers cette VM. Plausible CE ne lit pas `REDIS_*`. `job_active_deadline_seconds`, que la version générique de ce lab définit ici, est déclaré mais non transmis par ce module (voir l'annexe), il est donc omis.

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # a scratch path; Plausible never writes here
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `enable_nfs` ne gère pas les mises à jour sans risque). Le modèle de pod change et, le NFS étant désormais monté, la stratégie inférée devient `Recreate` : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_GKE`*, le module de référence PostgreSQL, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal (Plausible ignores REDIS_*)
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'             # Recreate
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Avant ce lab (NFS désactivé), `REDIS_HOST` était déjà défini sur l'adresse de la VM NFS : le socle découvre la VM NFS de Services_GCP même lorsqu'aucun montage n'est actif. C'est pourquoi l'élément `requires_services` de ce module interroge Services_GCP pour obtenir la VM NFS (`create_network_filesystem = true`) bien que Plausible n'y stocke rien.
- Après le retour arrière, la stratégie déduite redevient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Plausible ne requiert pas de stockage de fichiers ; conservez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition de 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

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
  # writable by Plausible's non-root user (uid 999, set by the wrapper Dockerfile)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_GKE`*, le module de référence PostgreSQL, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un Deployment, le point de montage appartient alors à root et le processus uid-999 obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre comment les deux connexions de base de données de Plausible sont câblées, étendre sa base de données PostgreSQL avec des extensions, exposer la connexion sous des noms de variables d'environnement supplémentaires et faire pivoter son mot de passe sans perturber Plausible.

**Vous allez :** relire les deux connexions ; installer `pg_trgm` et `unaccent` ; ajouter les alias `PLAUSIBLE_DB_*` ; activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Plausible requiert PostgreSQL. (par ex. 'POSTGRES_15') |
| `application_database_name` | `"plausible"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (par ex. 'plausible') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"plausible"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. (par ex. 'plausible') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application (par ex. ['uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation de plugins MySQL. Non applicable à Plausible (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Non applicable à Plausible (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Yes | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE (par ex. 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |
| `clickhouse_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe de l'utilisateur ClickHouse — la sortie clickhouse_password_secret_id de ClickHouse_GKE. Le socle accorde l'accès au SA de la charge de travail et l'injecte sous la forme CLICKHOUSE_PASSWORD. |
| `clickhouse_db` | `"plausible_events_db"` | Oui | Base de données ClickHouse contenant les événements de Plausible — la sortie clickhouse_database de ClickHouse_GKE. (par ex. 'plausible_events_db') |
| `clickhouse_user` | `"plausible"` | Yes | Utilisateur ClickHouse — la sortie clickhouse_username de ClickHouse_GKE. (p. ex. 'plausible') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `database_type = "POSTGRES"` fournit à Plausible sa base de données PostgreSQL (la configuration de Plausible
  demande `POSTGRES_15` ; la valeur du formulaire remplace cette dernière). Plausible ne peut pas tourner sur `"NONE"` — il
  a besoin de PostgreSQL pour les comptes et les sites — et `"NONE"` avec `enable_cloudsql_volume = true` est
  refusé au moment du plan.
- `application_database_name` / `application_database_user` ne changent rien : la base de données et
  l'utilisateur portent toujours le nom du service (`printenv DB_NAME` indique le vrai nom).
- Les trois champs **ClickHouse** (`clickhouse_password_secret`, `clickhouse_db`,
  `clickhouse_user`), avec `clickhouse_url` du Groupe 1, sont ceux de Plausible. Ils deviennent
  `PLATFORM_CLICKHOUSE_DB`, `PLATFORM_CLICKHOUSE_USER` et, depuis le secret, `CLICKHOUSE_PASSWORD` ;
  le socle accorde l'identité de charge de travail `secretAccessor` sur ce secret, qui appartient au
  déploiement ClickHouse_GKE. Le point d'entrée assemble `CLICKHOUSE_DATABASE_URL` à partir de ceux-ci au
  démarrage. Si `clickhouse_password_secret` est laissé vide, l'URL est construite **sans** mot de passe.
  Ces champs résistent aux mises à jour, mais ils ne prennent effet qu'au redémarrage du pod, et ils doivent
  toujours décrire le ClickHouse qui détient réellement vos événements : y pointer autre chose fait
  afficher aux tableaux de bord un historique vide.
- Les extensions, les alias et la rotation sont les fonctionnalités PostgreSQL du socle. Plausible n'a pas
  besoin de `pg_trgm` ou `unaccent` ; ils sont utilisés ici uniquement parce qu'ils constituent l'exemple éprouvé.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
database_type                  = "POSTGRES"
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm", "unaccent"]   # demonstration only — Plausible does not use them
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "PLAUSIBLE_DB_HOST_ALIAS"
db_port_env_var_name           = "PLAUSIBLE_DB_PORT_ALIAS"
db_user_env_var_name           = "PLAUSIBLE_DB_USER_ALIAS"
db_password_env_var_name       = "PLAUSIBLE_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "PLAUSIBLE_DB_NAME_ALIAS"
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc
`<service>-pw-rot-trigger`, et redémarre Plausible avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, le module de référence PostgreSQL, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Both connections, as the entrypoint logged them
kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "DATABASE_URL host|CLICKHOUSE host"
# Extensions — the Plausible image has no psql, so read the extensions job's log
kubectl get jobs -n "$NS" | grep -i ext
kubectl logs -n "$NS" job/<the extensions job above> --all-containers | tail -5
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$PLAUSIBLE_DB_HOST_ALIAS $DB_NAME=$PLAUSIBLE_DB_NAME_ALIAS $DB_USER=$PLAUSIBLE_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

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

# Restart Plausible so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"                          # 200
```

Le point d'entrée de Plausible reconstruit `DATABASE_URL` à partir de `DB_PASSWORD` à chaque démarrage, de sorte qu'après le
redémarrage, il se connecte avec le mot de passe pivoté. Connectez-vous au tableau de bord pour confirmer de bout en bout le chemin
de la base de données. Le mot de passe ClickHouse n'est pas touché par cette rotation — il appartient au
déploiement ClickHouse_GKE.

#### Pour aller plus loin {#explore-further-13}

- Observez le redémarrage relancer les migrations : `kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A2 'db createdb'`.
- Testez `postgres_extensions = ["not_a_real_ext"]` et consultez le journal du job d'extensions pour voir l'échec
  clairement rapporté.

#### Points de vigilance {#watch-out-for-13}

- **Redémarrer après une rotation.** Le pod en cours conserve le mot de passe avec lequel il a démarré ; dès que l'ancien
  mot de passe est désactivé, les nouvelles connexions à la base de données issues de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base échouent jusqu'à la réexécution du job de configuration de la base. La rotation (ci-dessus) constitue la
  méthode officielle pour renouveler le mot de passe.
- **Modifier les champs ClickHouse ne déplace pas les données.** Les événements déjà écrits restent dans le
  ClickHouse où ils ont été écrits.

#### Rétablir {#revert-13}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la
base — sans incidence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ;
le mot de passe actuel reste valide), et réinitialisez les cinq `db_*_env_var_name` à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'export PostgreSQL, effectuer une sauvegarde à la demande, et savoir ce que l'export ne contient pas ainsi que la manière d'en restaurer un.

**Vous allez :** modifier la planification et la rétention du CronJob de sauvegarde · exécuter une exportation immédiate et trouver le fichier dans le bucket de sauvegarde · comprendre ce qu'une restauration nécessite et quelle clé est requise.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (Étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment de la planification). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à importer. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. 'sql', 'tar', 'gz', 'auto'). |

**Ce que couvre l'export.** Le CronJob dump la base de données **PostgreSQL** de Plausible — comptes,
sites, objectifs et paramètres. Vos pages vues et vos événements résident dans **ClickHouse** et ne figurent pas dans cet
export ; protégez-les du côté de ClickHouse_GKE. `backup_schedule` et `backup_retention_days`
se trouvent dans le Groupe 7 sur le formulaire de ce module ; les quatre autres champs sont dans ce groupe.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-13}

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

*Planning, rétention et export vérifiés le `Odoo_GKE`, Groupe 17 ; non réexécutés sur Plausible.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde réalisée par ce module contient la base de données PostgreSQL : comptes, sites, objectifs et paramètres. Les pages vues et les événements sont dans ClickHouse et n'y figurent pas. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'import s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement, et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

**La clé ne se trouve pas dans la sauvegarde.** Plausible stocke les secrets d'authentification à deux facteurs des comptes sous la clé `TOTP_VAULT_KEY`. Le nouveau site doit l'obtenir lors de son **premier** déploiement ; sur un site existant, le paramètre ne change rien. Avec une autre clé, l'import s'arrête avant de modifier quoi que ce soit. La sortie `data_key_secrets` de l'ancien déploiement nomme le secret ; lisez la valeur avec `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un deuxième déploiement avec **un(e) autre `application_name`**, le/la `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   lance pas Plausible. Connectez-le à la même base de données ClickHouse si les anciennes statistiques doivent s'y trouver.
   Donnez-lui l'ancienne clé dès à présent :

   ```hcl
   restore_data_keys = { TOTP_VAULT_KEY = "<the old key>" }
   ```

3. Copiez le fichier d'un bucket à l'autre (conservant ainsi sa note relative à la clé). `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant que Plausible ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site, et ouvrez le tableau de bord de l'un de vos sites. Les mots de passe de l'ancien
   site s'appliquent, celui de l'administrateur également ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Plausible.*

#### Pour aller plus loin {#explore-further-14}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-14}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.
- Restaurer PostgreSQL ne restaure pas ClickHouse. Le nouveau site affiche les événements de la base de données ClickHouse à laquelle il est connecté ; une sauvegarde PostgreSQL plus ancienne face à des données ClickHouse plus récentes peut laisser des sites dont les événements sont manquants, ou des événements pour des sites qui n'existent plus. Deux sites sur une même base de données ClickHouse partagent ses événements.

#### Rétablir {#revert-14}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Relire l'équilibreur de charge Gateway API par l'intermédiaire duquel Plausible est publié par défaut — son certificat `nip.io` et sa sonde de santé — ajouter votre propre domaine et contrôler son IP statique.

**Vous allez :** confirmer la Gateway dont dispose déjà la baseline (`enable_custom_domain = true`, sans domaine) · lire le certificat géré et parcourir `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la Gateway refléter `health_check_config` · apprendre ce que font un domaine personnalisé et le renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaines personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (ex. : ['analytics.example.com']) |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Il s'agit des valeurs de référence, ce premier apply ne modifie donc rien sur un déploiement neuf ; c'est le point de départ pour l'étape sur le domaine personnalisé dans *Explorer plus loin*. Pour utiliser votre propre domaine à la place, définissez `application_domains = ["analytics.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway — définissez ensuite `base_url` (lab 2) sur la même adresse, sans quoi l'extrait (snippet) de Plausible et la vérification d'origine WebSocket continueront d'utiliser l'hôte `nip.io`.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour** (uniquement si vous avez modifié quelque chose ; `enable_custom_domain` n'est pas sécurisé pour les mises à jour). Les références disposent déjà d'une IP globale `$SERVICE-gateway-ip`, d'une Gateway `$PREFIX-gateway`, d'un HTTPRoute `$PREFIX-route`, d'un `HealthCheckPolicy`, d'un `GCPBackendPolicy` et d'objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. Un changement de domaine ajoute un certificat, ce qui peut prendre jusqu'à une heure.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                # 302 to Plausible's sign-in page
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL; printenv BASE_URL'   # https://<a-b-c-d>.nip.io twice
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module durant cette période.

#### Pour aller plus loin {#explore-further-15}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Une fois la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/api/health" }` (Lab 10) : la vérification sonde `https://<a-b-c-d>.nip.io/api/health`.
- **Pourquoi `reserve_static_ip` reste `true` :** lorsqu'elle est désactivée, l'URL du service attribuée au pod lors du rendu peut retomber sur le DNS interne du cluster, `BASE_URL` la suit, et Plausible rejette tous les WebSockets du navigateur (403 `/live/websocket`) tandis que les pages ordinaires continuent de se charger (problème découvert et corrigé lors d'une campagne précédente).
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-15}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Chaque modification d'adresse publique (renommage d'IP statique, désactivation/activation de la Gateway, nouveau domaine) modifie l'hôte que Plausible doit utiliser : mettez à jour `base_url` et les extraits de suivi sur vos sites.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-15}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = []
```

Il s'agit des valeurs de référence ; si vous avez renommé l'IP statique, la Gateway se déplace à nouveau vers une nouvelle adresse — relisez `HOST`, `URL` et `LB_IP` (tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway que les références possèdent déjà · trouver la politique associée au service backend de la Gateway · observer les sondes SQLi/XSS passer d'une réponse normale à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas sécurisé pour les mises à jour). La Gateway est déjà active sur ce module, seule la politique est donc créée et attachée. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/api/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/api/health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-16}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- **Attention au tracker.** Chaque visiteur de chaque site que vous suivez envoie des requêtes à `/api/event` sur cet hôte. Une interdiction basée sur le débit indexée sur l'IP du client convient aux visiteurs individuels, mais un grand bureau ou un proxy partageant la même adresse peut déclencher cette règle et perdre silencieusement des pages vues.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-16}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-16}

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

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads its secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-17}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` par un tag Plausible CE exact via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (RollingUpdate par défaut — Recreate uniquement tant que NFS est monté). La nouvelle version migre PostgreSQL et ClickHouse lors de son premier démarrage, effectuez donc d'abord un export (lab 17).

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

7. **Inspectez les bases de données** — l'instance Cloud SQL partagée utilise une IP privée, vérifiez-la donc du point de vue de l'application elle-même plutôt qu'en vous connectant depuis votre station de travail, et vérifiez également du côté de ClickHouse :

   ```bash
   curl -s "$URL/api/health"; echo
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   kubectl get pods -n "$CH_NS"                         # the event store must stay Running
   ```

8. **Fermez l'inscription** une fois que votre équipe dispose d'un compte : définissez `DISABLE_REGISTRATION = "invite_only"` (ou `"true"`) dans `environment_variables` (lab 6). Invitez d'autres utilisateurs depuis les paramètres de Plausible.

9. **Maintenez ClickHouse en cours d'exécution.** Plausible ne dispose d'aucun mécanisme de secours lorsque son magasin d'événements est inactif : le pod ne peut pas terminer `db migrate` lors d'un redémarrage, et les pages vues envoyées pendant cette interruption sont perdues. Ne suspendez pas et ne mettez pas ClickHouse_GKE à l'échelle zéro tant que Plausible est actif.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Plausible (Phoenix) log, including the entrypoint lines
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="plausible"` (le `application_name`) pour l'application uniquement, ou `severity>=ERROR` en cas d'échecs. Répétez l'opération avec l'espace de noms ClickHouse pour observer le côté du magasin d'événements.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** indique l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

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
- **Boucle de plantage (crash-loop) du pod avec `[plausible-entrypoint] ERROR: PLATFORM_CLICKHOUSE_URL is empty` :** `clickhouse_url` n'a pas atteint le pod — le plan refuse normalement cela, vérifiez donc que `environment_variables` n'a pas écrasé `PLATFORM_CLICKHOUSE_URL` par une valeur vide.
- **Le pod ne devient jamais Ready et les journaux s'arrêtent après `Running db createdb + db migrate...` :** Plausible ne parvient pas à joindre l'une de ses bases de données. Vérifiez d'abord ClickHouse (`kubectl get pods -n "$CH_NS"`, puis la vérification `/ping` de la tâche 1), puis assurez-vous que `clickhouse_url` désigne toujours le service ClickHouse actif et que `clickhouse_password_secret` est le secret créé par ClickHouse_GKE (un mauvais mot de passe entraîne un échec d'authentification). Si vous avez activé la segmentation réseau (lab 6), cela suffit à bloquer ClickHouse. Pour PostgreSQL, confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Après une rotation de mot de passe, redémarrez les pods (lab 16). La sonde de vivacité (liveness probe) accorde environ cinq minutes (`failure_threshold = 30`) pour ces étapes.
- **Les pages se chargent mais le tableau de bord ne se met jamais à jour, et la console du navigateur affiche `403` sur `/live/websocket` :** `BASE_URL` ne correspond pas à l'adresse dans le navigateur. Vérifiez `kubectl exec … -- printenv BASE_URL` par rapport à `$URL` ; définissez `base_url` (lab 2) lorsque vous utilisez un domaine personnalisé, et conservez `reserve_static_ip = true` (lab 19).
- **Les visites n'apparaissent pas :** l'hôte de l'extrait de suivi `src` doit être `BASE_URL` ; IAP (lab 5) ou une règle de débit Cloud Armor agressive (lab 21) placée devant `/api/event` supprime les visites de manière silencieuse.
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans Plausible.

- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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
| Lab 6 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 9 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 5 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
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

**Ordre de suppression spécifique à Plausible.** Supprimez **Plausible d'abord**, attendez qu'il se termine, puis supprimez le déploiement **ClickHouse**. Supprimer ClickHouse en premier laisse Plausible en boucle de plantage (crash-looping) face à un magasin d'événements disparu. Supprimer ClickHouse est ce qui supprime votre historique de pages vues (il réside sur le disque de ClickHouse) ; supprimer Plausible supprime sa base de données PostgreSQL — comptes, sites et objectifs — et ses secrets `SECRET_KEY_BASE`/`TOTP_VAULT_KEY`. Exportez d'abord tout ce que vous souhaitez conserver (Lab 17 pour PostgreSQL ; les données de ClickHouse sont en dehors de ce module). Retirez le snippet de suivi de vos sites, sans quoi ils continuent d'envoyer des requêtes vers une adresse qui ne répond plus.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP", "ClickHouse_GKE"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `110` | **No** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur (Creator SA). Attributions IAM. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Yes | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `enable_redis` | `true` | Oui | Déclaré mais **non transmis** par ce module, donc sa modification ne change rien ; la valeur par défaut du socle (`true`) s'applique et injecte `REDIS_HOST`/`REDIS_PORT`/`REDIS_URL` pointant vers la VM NFS Services_GCP. Plausible CE ne les lit pas. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | Déclaré mais non transmis par ce module ; aucun effet. |
| `redis_port` | `"6379"` | Oui | Déclaré mais non transmis par ce module ; aucun effet. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | **Déclaré mais non transmis par ce module — aucun effet ici.** Budget calendaire pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB (et non du démarrage du pod). Sur Autopilot, cette distinction importe : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — le même motif inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 6 — GKE Backend & Cluster | Injecter la configuration Plausible et les secrets Secret Manager, affiner les délais d'arrêt et de déploiement (rollout), et voir pourquoi la segmentation réseau par espace de noms couperait Plausible de ClickHouse |
| Lab 7 — StatefulSet / PVC | Convertir le Deployment Plausible sans état en un StatefulSet avec un disque par pod, **prouver** la persistance avec une séquence écriture–redémarrage–lecture, et voir pourquoi Plausible n'en a pas besoin |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Maintenir Plausible disponible lors des mises à niveau de nœuds avec un PodDisruptionBudget, répartir les réplicas entre les zones, et exécuter vos propres scripts SQL sur sa base de données |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et voir pourquoi Plausible n'écrit jamais dessus |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 16 — Database Backend | Découvrir comment les connexions PostgreSQL et ClickHouse de Plausible sont câblées, ajouter des extensions et des alias `DB_*`, et exécuter une rotation de mot de passe de base de données de bout en bout |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'export PostgreSQL, exécuter une sauvegarde à la demande, voir ce dont une restauration a besoin, et savoir ce que l'export ne couvre pas (ClickHouse) |
| Lab 19 — Accès et réseau | Placez l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôlez son IP statique |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
