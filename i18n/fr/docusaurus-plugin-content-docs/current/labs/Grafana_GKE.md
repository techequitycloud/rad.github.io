---
title: "Grafana sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Grafana sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Grafana_GKE.md @ ce7fdd13 sha256:866456405313 -->

# Grafana sur GKE Autopilot — Guide de lab {#grafana-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Grafana_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie est consacrée à l'attente de la compilation de l'image, de Cloud SQL et du certificat du Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 8 à 9 heures.

Grafana est une plateforme open source d'observabilité et de création de tableaux de bord : elle interroge des sources de données telles que Prometheus, Cloud Monitoring, Loki ou des bases de données SQL et restitue des tableaux de bord et des alertes. Le module **Grafana on GKE Autopilot** crée une image de surcouche légère avec Cloud Build (`FROM grafana/grafana:<application_version>`, par défaut `13.4.1`, en y ajoutant `bash`, `curl` et `jq` ainsi qu'un script de démarrage) et l'exécute en tant que **Deployment** sur le cluster GKE Autopilot partagé, à l'écoute sur le port **3000**, avec un réplica que le HPA peut faire passer à cinq. La surcouche définit `GF_DATABASE_TYPE=postgres`, et le script de démarrage fait correspondre les variables `DB_*` de la plateforme aux variables `GF_DATABASE_HOST`, `GF_DATABASE_NAME`, `GF_DATABASE_USER` et `GF_DATABASE_PASSWORD` de Grafana avant de passer le relais au point d'entrée propre de l'image (`/run.sh`). Les tableaux de bord, les utilisateurs, les sources de données et les règles d'alerte résident donc dans **Cloud SQL for PostgreSQL**, accessible via un sidecar Cloud SQL Auth Proxy sur `127.0.0.1` ; Grafana crée et migre son propre schéma au démarrage, de sorte qu'il n'y a pas de job de configuration de base de données en dehors de `db-create` du socle. L'application est publiée par le biais d'un Gateway doté d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'une surcouche légère : les éléments spécifiques à Grafana (le Dockerfile, le script de démarrage, les sondes `/api/health` et un bucket `grafana-data`) proviennent de la configuration de l'application Grafana partagée, et tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_GKE.

> **Administrateur.** Le module génère le premier mot de passe de l'utilisateur `admin` et le conserve dans Secret Manager. La tâche 2 permet de le lire.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de Grafana. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut, vérifiez qu'elle utilise PostgreSQL et sécurisez le compte administrateur. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre.
- **Partie 3 — Exploitation, observation, dépannage et suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Grafana avec les valeurs par défaut, confirmer qu'il stocke son état dans PostgreSQL, modifier le mot de passe administrateur et identifier toutes les ressources créées | 45–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et appliquer des libellés d'attribution des coûts sur chaque ressource, puis afficher le tableau de bord et les alertes générés | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Attribuer à Grafana sa véritable URL publique et un mot de passe administrateur provenant de Secret Manager, et voir les valeurs ayant l'apparence de secrets être déplacées automatiquement vers un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy tout en permettant à Grafana d'accéder à sa base de données, et ajuster les délais d'arrêt et de déploiement | 25 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir Grafana en StatefulSet avec un disque par pod à `/var/lib/grafana` et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives fonctionnent toujours | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible lors des mises à niveau des nœuds à l'aide d'un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé du Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé dans Grafana, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod Grafana avec GCS Fuse, y écrire en tant qu'utilisateur Grafana et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis le module injecte, pourquoi Grafana les ignore, et ce dont Grafana a réellement besoin pour utiliser Redis | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Ajouter des extensions PostgreSQL et des alias de connexion à la base de données de Grafana et exécuter une véritable rotation de mot de passe que Grafana tolère | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Récupérer l'équilibreur de charge Gateway par lequel Grafana est publié par défaut (certificat `nip.io`, vérification de santé, IP statique) et le déplacer vers votre propre domaine | 40 min | Oui (équilibreur de charge global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et applique une limitation de débit, et voir ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Grafana depuis la plateforme RAD, vérifier qu'il stocke son état dans Cloud SQL plutôt que dans un fichier SQLite local, sécuriser le compte administrateur et localiser chaque ressource provisionnée par le module dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant la charge de travail déployée, le job, le bucket, le secret ou la politique.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Les rôles IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="grafana"            # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # a Deployment by default; Lab 7 switches it to sts/$SERVICE
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la tâche 1, une fois l'espace de noms créé. Trois variables supplémentaires proviennent du déploiement en cours d'exécution et sont définies dans les tâches 1 et 2 : `HOST` (le nom d'hôte HTTPS public), `URL` et `GF_PW` (le mot de passe administrateur de votre choix).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les fragments HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme sécurisé pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marqueur affiche un avertissement avant la modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (vert) sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous offrent : un pod Grafana (1 vCPU / 2 Go) dans un **Deployment**, avec un HPA compris entre 1 et 5 réplicas ; un sidecar Cloud SQL Auth Proxy connecté à l'instance PostgreSQL partagée, avec une base de données et un utilisateur nommés d'après le service ; une passerelle (Gateway) dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; le secret du mot de passe de la base de données dans Secret Manager, synchronisé dans l'espace de noms ; un bucket `grafana-data` et un bucket de sauvegardes ; un CronJob nocturne d'export de la base de données ; et aucun disque persistant, aucun NFS ni aucun Redis.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Grafana (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Si un Grafana s'exécute déjà sur le même tenant dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `grafana-lab`, et mettez à jour `APP` dans vos variables d'environnement en conséquence. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Grafana avec Cloud Build, crée les secrets, l'espace de noms et les secrets Kubernetes synchronisés depuis Secret Manager, exécute le job `db-create` du socle (base de données et utilisateur), et crée le Deployment et la Gateway. Grafana initialise son schéma au premier démarrage. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod (`2/2` : Grafana plus le proxy), un HPA 1–5, un job terminé `…-db-create`, un CronJob `…-db-export` et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les **Outputs** du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est active, le service Grafana est créé en tant que `ClusterIP` bien que `service_type` utilise par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite est imposée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/api/health` est public et renvoie la vérification de la propre base de données de Grafana. C'est le chemin
   des sondes de démarrage et de vivacité (liveness), et donc de la sonde de santé du Gateway, qui nécessite un
   littéral `200` :

   ```bash
   curl -s -w "\n%{http_code}\n" "${URL}/api/health"   # {"database":"ok","version":"13.4.1",...}  200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/"   # 302 .../login
   ```

   *Le `302` sur `/` a été observé lors du test du groupe GKE du 2026-08-12 ; le corps `/api/health` est la réponse documentée de Grafana, et non une sortie enregistrée.*

   > Un certificat géré par Google et un Gateway flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement
   > avant de répondre en HTTPS, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:3000`, puis
   > `curl -s http://localhost:3000/api/health`.

2. **Sign in.** Le module a généré le mot de passe de l'utilisateur `admin`. Lisez-le :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~grafana-admin-password" --format="value(name)" | head -1)
   export GF_PW="$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")"; echo "$GF_PW"
   printf 'user = "admin:%s"' "$GF_PW" | curl -s -o /dev/null -w "%{http_code}\n" -K - "$URL/api/user"     # 200
   ```

   Ouvrez ensuite `$URL` dans un navigateur, connectez-vous en tant que `admin` et modifiez le mot de passe dans votre profil. La
   sortie `admin_password_secret` nomme le même secret. Il ne contient que le *premier* mot de passe : Grafana
   le lit lorsqu'il crée l'utilisateur dans une base de données vide. Ensuite, le mot de passe se trouve dans PostgreSQL,
   ce qui lui permet de survivre aux redémarrages et aux remplacements de pods.

3. **Confirm Grafana is using PostgreSQL, not SQLite.** Grafana se replie sur un fichier
   `grafana.db` SQLite local — perdu avec le pod — si aucune base de données ne lui est indiquée :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv GF_DATABASE_TYPE; ls -la /var/lib/grafana'
   # postgres ; no grafana.db in the listing
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DB_HOST DB_PORT DB_NAME DB_USER; do echo "$v=$(printenv $v)"; done'
   ```

   Attendu : `DB_HOST=127.0.0.1`, `DB_PORT=5432`, et `DB_NAME` / `DB_USER` égaux au nom
   du service avec des tirets remplacés par des underscores. Le script de démarrage exporte lui-même `GF_DATABASE_HOST` et ses congénères
   au démarrage, de sorte qu'ils n'apparaissent pas dans `printenv` issu de `kubectl exec` ; le `database: ok` dans
   `/api/health` est la propre vérification de connexion de Grafana.

4. **See what the baseline provisioned:**

   ```bash
   kubectl get pods -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # grafana, cloud-sql-proxy
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Deux buckets apparaissent : `gcs-$SERVICE-backups` (exports de bases de données) et `gcs-$SERVICE-grafana-data`.
   Rien ne monte ni n'écrit dans le bucket `grafana-data` par défaut ; le lab 14 montre comment monter un
   bucket si vous en souhaitez un.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès et des alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Libellés clé-valeur appliqués à toutes les ressources. (ex. : &#123; environment = "dev" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service (service account) et les buckets. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `GKE Application - GKE Dashboard (…)` (le module Grafana ne transmettant pas de nom d'affichage au socle, le nom générique est utilisé — voir le lab 3). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Groupe 2 ; non rejoué sur Grafana.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/login" >/dev/null; done`) pour voir bouger les panneaux de requête et de processeur (CPU).

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles de nommage des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La rétrogradation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et comprendre quels champs d'identité du formulaire de Grafana ont réellement un effet.

**Vous allez :** définir la description transmise au socle · constater que le nom d'affichage (display name) n'atteint pas le tableau de bord sur ce module · comprendre pourquoi `application_name` est figé · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du lab 2 permet l'existence du tableau de bord.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"grafana"` | **Non** | Identifiant interne de l'application. Doit être en minuscules et commencer par une lettre. (ex. : 'grafana') |
| `application_display_name` | `"Grafana Dashboards"` | Oui | Nom convivial affiché dans l'interface utilisateur de la plateforme et dans les tableaux de bord de surveillance. (ex. : 'Grafana Dashboards') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Grafana sur GKE Autopilot') |
| `application_version` | `"13.4.1"` | Oui | Tag de version de Grafana. Incrémentez-le pour déclencher un nouveau build d'image et un déploiement progressif. (ex. : '13.4.1') |
| `description` | voir `variables.tf` | Oui | Brève description du déploiement de Grafana. |

**Ce qui s'applique ici.** Le formulaire de Grafana comporte deux champs de description. `description` est fusionné dans
la configuration de l'application Grafana et devient la description d'application du socle.
`application_description` et `application_display_name` sont transmis au socle en tant que variables
simples, mais le socle récupère l'un et l'autre directement depuis la configuration de l'application, et la
configuration de Grafana ne définit aucun nom d'affichage — par conséquent, sur ce module, **`application_display_name` et
`application_description` ne modifient rien**, et le tableau de bord conserve le titre générique
`GKE Application - GKE Dashboard (…)`. Aucun de ces champs ne modifie le nom d'une ressource.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
description              = "Grafana lab deployment"   # reaches the foundation's application description
application_display_name = "Lab Grafana"              # inert on this module — watch it not appear
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Aucune modification de la charge de travail (workload). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
# GKE Application - GKE Dashboard (<deployment id>)     — not "Lab Grafana"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Code uniquement : lu depuis `Grafana_GKE/grafana.tf` et `App_GKE/modules.tf` ; le comportement
du nom d'affichage est vérifié pour les modules qui le transmettent sur `App_GKE`
(Groupe 3).*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur une version de Grafana plus récente publiée sous
  le nom de `grafana/grafana:<version>` sur Docker Hub (vérifiez d'abord que le tag existe — le build échoue si le
  tag est manquant). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag :
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Grafana
  effectue la migration de son schéma PostgreSQL lors du premier démarrage de la nouvelle version ; `/api/health` indique le
  nouvel `version`.

#### Points de vigilance {#watch-out-for-1}

- **Ne rétrogradez pas (do not downgrade).** Les migrations de schéma de Grafana ne vont que de l'avant ; définir un
  `application_version` plus ancien sur une base de données vers laquelle une version plus récente de Grafana a migré peut l'empêcher de démarrer.
  Effectuez d'abord un export (lab 17) avant toute modification de version.
- `application_name` n'est pas update-safe : il fait partie de chaque nom de ressource (espace de noms, Service,
  base de données, secrets). Le modifier déploie un deuxième Grafana, vide.
- L'image personnalisée réutilise son tag lorsque vous reconstruisez la même version ; les pods utilisent
  `imagePullPolicy: Always`, de sorte qu'un redémarrage extrait l'image reconstruite.

#### Rétablir {#revert-1}

```hcl
description              = "Grafana observability platform on GKE Autopilot"
application_display_name = "Grafana Dashboards"
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres d'exécution ne s'appliquent qu'au moment de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un second pod · allonger le délai d'attente de l'équilibreur de charge · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Contrôle si la charge de travail Kubernetes est déployée. Définissez sur false pour un provisionnement axé uniquement sur l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (Vertical Pod Autoscaling) pour ajuster automatiquement les demandes de CPU et de mémoire. Recommandé pour GKE Autopilot. |
| `container_image_source` | `"custom"` | Oui | Mode d'obtention de l'image de conteneur : 'prebuilt' pour déployer un URI existant, 'custom' pour compiler à partir du Dockerfile du module. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définit minReplicas pour le HPA. (par ex., 1) |
| `max_instance_count` | `5` | Oui | Nombre maximal de réplicas de pods. Définit maxReplicas pour le HPA. (par ex., 5) |
| `container_image` | `""` | Oui | URI de l'image de conteneur. Laissez vide pour utiliser l'image Grafana par défaut. (par ex., 'us-docker.pkg.dev/my-project/my-repo/grafana:13.4.1') |
| `container_port` | `3000` | Oui | Port TCP sur lequel Grafana écoute à l'intérieur du conteneur. Par défaut : 3000. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources CPU et mémoire pour le conteneur Grafana. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (par ex., 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. (par ex., 'http1' ou 'h2c') |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour des connexions sécurisées par socket Unix à Cloud SQL PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Service Kubernetes. |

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

**Update**. Le HPA est mis à jour sur place et redimensionne le Deployment à 2 pods en une à deux minutes. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lecture depuis le code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

*Vérifié le `App_GKE`, Groupe 4 ; non re-exécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` indique `$SERVICE-vpa` et `kubectl get hpa -n "$NS"` indique **No resources found**.
- **Image pré-construite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image pré-construite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement (rollout) ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas les requêtes, elles deviennent égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à `max_connections` de Cloud SQL.
- **Plus d'un réplica Grafana duplique les notifications d'alerte** à moins que la haute disponibilité des alertes de Grafana ne soit configurée (`GF_UNIFIED_ALERTING_HA_PEERS` et paramètres associés, Lab 5) : chaque réplica évalue les règles d'alerte qu'il lit dans la base de données partagée et envoie ses propres notifications. Le plafond HPA par défaut de 5 permet cela sous charge. Si vous utilisez les alertes Grafana et ne configurez pas la haute disponibilité, définissez `max_instance_count = 1`. *Comportement documenté par Grafana ; non mesuré sur ce module.*
- Les tableaux de bord, les utilisateurs et les sessions se trouvent dans PostgreSQL, de sorte que n'importe quel réplica peut servir n'importe quel utilisateur.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 5
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne à nouveau pour revenir à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Configurer Grafana via des variables d'environnement — sa véritable URL publique et un mot de passe administrateur conservé dans Secret Manager — et voir comment chaque valeur est transmise au pod.

**Vous allez :** définir `GF_SERVER_ROOT_URL` à partir de l'URL du service · injecter un secret Secret Manager en tant que `GF_SECURITY_ADMIN_PASSWORD` · observer le déplacement d'une valeur en clair d'apparence sensible vers un Secret Kubernetes · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur. À utiliser pour les paramètres non sensibles GF_* de Grafana. (par ex., &#123; GF_SERVER_ROOT_URL = "https://grafana.example.com" }) |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. (par ex., &#123; GF_SECURITY_ADMIN_PASSWORD = "grafana-admin-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création du secret avant de continuer. (par ex., 30) |

**Ce qui s'applique ici.** Grafana lit chaque paramètre à partir des variables d'environnement `GF_<SECTION>_<KEY>`, ce groupe est donc la méthode pour configurer Grafana lui-même. Deux d'entre eux sont utilisés ici à titre d'exemple : `GF_SERVER_ROOT_URL`, l'adresse pour les liens absolus (notifications d'alerte, liens partagés, redirections OAuth), que le module définit déjà sur l'adresse du site ; et `GF_SECURITY_ADMIN_PASSWORD`, pour lequel le module génère son propre secret. Ne définissez pas `GF_DATABASE_*` : le script de démarrage les écrase avec les variables `DB_*` de la plateforme.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf '%s' "$GF_PW" | gcloud secrets create lab-grafana-admin --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  GF_SERVER_ROOT_URL = "$(GKE_SERVICE_URL)/"   # sentinel replaced with https://<a-b-c-d>.nip.io
  GF_USERS_ALLOW_SIGN_UP = "false"
  LAB_API_TOKEN      = "not-really-secret"     # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  GF_SECURITY_ADMIN_PASSWORD = "lab-grafana-admin"   # env name -> Secret Manager secret name
}                                                    # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# How each value is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(GF_|LAB_)"
# GF_DATABASE_TYPE            postgres
# GF_SERVER_ROOT_URL          https://<a-b-c-d>.nip.io/
# GF_USERS_ALLOW_SIGN_UP      false
# GF_SECURITY_ADMIN_PASSWORD  <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN               <PREFIX>-explicit-secrets   (moved out of plain text)

# Grafana's own view of its settings (admin only)
curl -s -u "admin:$GF_PW" "$URL/api/admin/settings" | python3 -c 'import sys,json; s=json.load(sys.stdin); print(s["server"]["root_url"], s["users"]["allow_sign_up"])'
# https://<a-b-c-d>.nip.io/ false
gcloud secrets get-iam-policy lab-grafana-admin --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod qui est `2/2 Running` constitue ici une preuve en soi : un `secretKeyRef` impossible à résoudre empêche un pod de démarrer. *La distribution des secrets, la protection des noms `_TOKEN` et la sentinelle `$(GKE_SERVICE_URL)` sont vérifiées sur `App_GKE` (Groupe 5) ; la relecture des paramètres Grafana relève uniquement du code.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret et redémarrez le pod. Le mot de passe administrateur ne change **pas** : Grafana applique `GF_SECURITY_ADMIN_PASSWORD` uniquement lors de la création de l'utilisateur administrateur dans une base de données vide. Sur un déploiement existant, modifiez-le dans l'interface utilisateur, sous votre profil.
- Envoyez une notification de test depuis **Alerting → Contact points** avec un point de contact par e-mail ou webhook et vérifiez que ses liens utilisent l'hôte `nip.io` plutôt que `localhost:3000`.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- `secret_rotation_period` ne fait rien pivoter — il programme uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'en cas de redémarrage.
- Si vous déplacez ultérieurement Grafana vers votre propre domaine (Lab 19), définissez `GF_SERVER_ROOT_URL` sur cet hôte : la sentinelle suit l'URL de service du module, qui reste l'hôte `nip.io`.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Il est recommandé de conserver `GF_SERVER_ROOT_URL`. Si vous supprimez le secret administrateur, supprimez-le ensuite : `gcloud secrets delete lab-grafana-admin --project="$PROJECT" --quiet` — le mot de passe déjà présent dans la base de données n'est pas affecté.

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms Grafana avec une NetworkPolicy et ajuster les délais de terminaison et de déploiement, tout en maintenant le chemin du répartiteur de charge opérationnel.

**Vous allez :** activer la segmentation réseau ; prouver que Grafana accède toujours à Cloud SQL et que le chemin vers Internet fonctionne toujours ; voir l'impact de la politique sur les sources de données de Grafana ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services en créant un ServiceExport. Nécessite la fonctionnalité GKE Hub MCS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes. (par ex., 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes : 'Deployment' ou 'StatefulSet'. Utilisez 'StatefulSet' lorsque stateful_pvc_enabled est défini sur true. |
| `termination_grace_period_seconds` | `30` | Oui | Secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. (par ex., 30) |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic des pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une auto-découverte. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour une auto-génération. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session : 'ClientIP' pour des sessions persistantes ou 'None' pour une répartition de typeround-robin. |
| `deployment_timeout` | `1800` | Oui | Secondes maximales pendant lesquelles Terraform attend que le déploiement GKE se termine. (par ex., 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), ce qui entraîne le redémarrage de Grafana. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Grafana still reaches the database through the proxy, and the LB path still works
curl -s "${URL}/api/health"; echo                    # "database": "ok" is Grafana's own connection check
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du répartiteur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis. L'image Grafana n'a pas de `psql`, la vérification de la base de données est donc assurée par le mécanisme de `/api/health` propre à Grafana.

*Vérifié sur `Odoo_GKE`, Groupe 6 ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Grafana directement — la connexion doit expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:3000/api/health`.
- **Vérifiez vos sources de données.** Le rôle de Grafana est d'interroger d'autres systèmes. La segmentation étant activée, ajoutez une source de données pointant vers une cible extérieure aux destinations autorisées et utilisez **Save & test** : si la requête expire, c'est que la NetworkPolicy la bloque. *Code uniquement : les flux sortants (egress) laissés ouverts par la politique au-delà des destinations listées n'ont pas été mesurés avec une source de données Grafana.*
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible l'IP privée réelle de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour les mises à jour (update-safe) : les modifier déplace l'application (et recrée la Gateway ainsi que son IP réservée). Si vous devez les fixer, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` est déduit comme étant `RollingUpdate` pour Grafana (pas de NFS). Deux pods Grafana partagent brièvement la base de données lors d'une mise à jour, ce que Grafana prend en charge. Sa description indique qu'il n'est jamais référencé ; le socle le lit toutefois pour les Deployments. Vérifiez avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente entraîne l'échec de l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** convertir Grafana en StatefulSet avec un disque persistant par pod à `/var/lib/grafana` et prouver la persistance via un cycle écriture-redémarrage-lecture.

**Vous allez :** basculer la charge de travail vers un StatefulSet · confirmer que le disque est accessible en écriture par l'utilisateur de Grafana via `fsGroup` 472 · écrire, remplacer le pod, relire · comprendre ce que Grafana conserve sur ce disque et ce qu'il n'y stocke pas.
**Durée :** 35 min · **Coût :** un disque de 10 Gio par pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans le StatefulSet. Requis pour les déploiements Grafana qui persistent des données localement. Définissez workload_type = 'StatefulSet' lors de l'activation. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. (par ex., '10Gi') |
| `stateful_pvc_mount_path` | `"/var/lib/grafana"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC est monté. Pour Grafana, il s'agit généralement de '/var/lib/grafana'. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. Laissez null pour utiliser la valeur par défaut du cluster. (par ex., 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans têtes (headless) pour le StatefulSet, donnant à chaque pod une entrée DNS stable. Utilise la logique du module par défaut si défini sur null. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création/suppression des pods dans le StatefulSet. (par ex., 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour du StatefulSet : 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `472` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Grafana s'exécute avec l'UID/GID 472 — définissez cette valeur sur 472 pour vous assurer que le conteneur peut écrire dans le point de montage du PVC. Définissez sur 0 pour laisser fsGroup non défini. |

**Ce qui s'applique ici.** PostgreSQL étant configuré, Grafana conserve les tableaux de bord, les utilisateurs, les sources de données et les règles d'alerte dans la base de données, de sorte que la configuration de base ne perd rien d'important lorsqu'un pod est remplacé. `/var/lib/grafana` contient ce que Grafana conserve sur le disque local : les plugins installés au moment de l'exécution, les images rendues et d'autres fichiers. Un disque à cet endroit ne vaut la peine que si vous installez des plugins depuis l'interface utilisateur ou la CLI. Les valeurs par défaut du module pointent déjà vers le bon chemin (`/var/lib/grafana`) et le bon groupe (`472`, l'utilisateur Grafana) ; le PVC est désactivé par défaut.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/lib/grafana"
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free (the default is SSD)
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 472             # Grafana's user; makes the disk writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit que `workload_type` et `stateful_pvc_enabled` ne sont pas sécurisés pour les mises à jour. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé ; attendez-vous donc à une brève interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 472
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/lib/grafana     # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; echo lab7-marker > /var/lib/grafana/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/lib/grafana/marker.txt   # lab7-marker
curl -s "$URL/api/health"; echo                   # still serving, database ok
```

*La conversion en StatefulSet et le cycle écriture-redémarrage-lecture sont vérifiés sur `App_GKE` (Groupe 7) ; non réexécutés sur Grafana. Le fichier `config/deploy.tfvars` inclus dans le dépôt pour ce module active également le PVC, cette configuration a donc été appliquée, mais aucun résultat de persistance n'est enregistré pour celle-ci.*

#### Pour aller plus loin {#explore-further-5}

- Installez un plugin dans le pod en cours d'exécution (`kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- grafana cli plugins install grafana-clock-panel`), supprimez le pod et vérifiez `ls /var/lib/grafana/plugins` après son redémarrage : le plugin est toujours présent. Sans le PVC, il aurait disparu. *Code uniquement.* Pour les plugins dont vous avez toujours besoin, préférez `GF_INSTALL_PLUGINS` (Lab 5), qui les réinstalle à chaque démarrage et ne nécessite aucun disque.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'une fois que `-0` est prêt (Ready) (`OrderedReady`) et obtient **son propre** PVC `data-$SERVICE-1`, si bien qu'un plugin installé via un pod sera absent sur l'autre.

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert (apply) mais ne change rien.
- Le `stateful_pvc_storage_class` par défaut du module est `standard-rwo` (SSD), et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; réduire à zéro (scaling to zero) **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug du fournisseur). Le changement a généralement bien eu lieu : relancez **Update** à l'identique, l'opération se terminera.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour éviter de continuer à payer :
`kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total des vCPU, de la mémoire et du nombre d'objets que l'espace de noms peut consommer, avec une taille suffisante pour que les déploiements normaux passent toujours.

**Vous allez :** créer un ResourceQuota avec de la marge · lire l'utilisation en direct par rapport à ce quota · voir le plan refuser une valeur de mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms. |
| `quota_cpu_requests` | `""` | Oui | Total des demandes de CPU autorisées sur l'ensemble des pods. Utilisé uniquement lorsque enable_resource_quota est true. (par ex., '4') |
| `quota_cpu_limits` | `""` | Oui | Total des limites de CPU autorisées sur l'ensemble des pods. Utilisé uniquement lorsque enable_resource_quota est true. (par ex., '8') |
| `quota_memory_requests` | `""` | Oui | Total des demandes de mémoire autorisées sur l'ensemble des pods. Doit utiliser des suffixes d'unités binaires. Utilisé uniquement lorsque enable_resource_quota est true. (par ex., '4Gi') |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods. Doit utiliser des suffixes d'unités binaires. Utilisé uniquement lorsque enable_resource_quota est true. (par ex., '8Gi') |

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

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` affiche le ou les pods en cours d'exécution (l'application plus le sidecar proxy) bien en dessous de `Hard`.

*Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation de la variable avant toute modification.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex., `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir le service de l'application lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre les domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité simultanée des pods pendant la maintenance du cluster. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles pendant les perturbations volontaires. (par ex., '1', '50%') |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir uniformément les pods entre les zones de nœuds GKE. Recommandé pour la production avec min_instance_count > 1. |
| `topology_spread_strict` | `false` | Oui | Si défini sur true, les pods sont rejetés si la répartition topologique ne peut pas être satisfaite. Utilisé uniquement lorsque enable_topology_spread est true. |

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

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un rollout) et le HPA passe à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous pouvez rencontrer l'erreur "Missing Resource Identity" du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`, Groupe 9 ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica est arrondi à l'entier supérieur (soit un), de sorte qu'un pod unique ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplicas est généralement planifié sans problème sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 5
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent le démarrage, la vivacité et la disponibilité d'un pod, et ajouter une surveillance synthétique et basée sur des métriques.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** Le `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Grafana expose /api/health. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage Kubernetes transmise à la configuration Grafana_Common. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité Kubernetes transmise à la configuration Grafana_Common. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Sur Grafana, `startup_probe` et `liveness_probe` sont les paramètres actifs.** Le wrapper les transmet dans la configuration de l'application Grafana, que le socle lit pour la sonde de démarrage et pour les sondes de vivacité et de disponibilité (et par conséquent pour le test de santé de la Gateway). `startup_probe_config` et `health_check_config` sont également transmis, mais le socle les ignore lorsque l'application fournit ses propres sondes, de sorte que leur modification ne change rien. Les deux sondes actives ont pour valeur par défaut `/api/health`, qui renvoie littéralement 200.

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
liveness_probe = {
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
  path           = "/login"      # a real page that returns 200 (/ redirects)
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

**Update**. Le modèle de pod est modifié (un rollout), un test de disponibilité et une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /login   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

*Vérifié sur `App_GKE`, Groupe 10 ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-8}

- Modifiez `uptime_check_config.path` en `/api/health` : cela rapporte également le test de base de données de Grafana, ce que `/login` ne fait pas.
- Définissez `health_check_config.path = "/nope"` et appliquez : les sondes du pod ne changent pas — preuve que le champ est ignoré sur ce module.
- Interrompez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'end-point dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé, ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont supprimées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde renvoyant 3xx ou 204 maintient le kubelet satisfait mais fait échouer le test de santé de la Gateway (qui nécessite un 200 littéral). Le `/` de Grafana renvoie 302 — ne l'utilisez jamais comme chemin de sonde ; conservez `/api/health`.
- Conservez un budget généreux pour le démarrage : lors d'un changement de version, Grafana exécute ses migrations de schéma avant que `/api/health` ne réponde.

#### Rétablir {#revert-8}

```hcl
startup_probe        = { enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }
liveness_probe       = { enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
health_check_config  = { enabled = true, path = "/api/health" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire (sibling) que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs init (Grafana n'a pas de job init par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION du job, et non sa FIN d'exécution. execute_on_apply contrôle aussi si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative (retry) bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées utilisant des CronJobs Kubernetes. |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires déployés aux côtés du conteneur Grafana principal. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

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

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. Nouveaux Jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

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
# 200          (the wrapper image adds curl; it has no python3)
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son `args` pour que le Job soit recréé). Les deux Jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** du job ; seul `execute_on_apply = true` fait en sorte que Terraform attende la **fin**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Grafana ne fournit aucun job init, votre liste est donc ajoutée à côté du propre `db-create` du socle ; rien n'a besoin d'être redéfini. Grafana crée son schéma lui-même au démarrage.
- Les Jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les Jobs terminés tranquilles.
- Les pods auxiliaires comptent pour un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les Jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce qu'elle fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build pour des builds automatisés lors d'un push sur GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini à true. |
| `github_token` | `""` | Yes | Token d'accès personnel GitHub. Requis lorsque enable_cicd_trigger est défini à true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestation (attestations). Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste telle quelle. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestation **et** que le cluster vérifie les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et comptent alors pour chaque pod du cluster.

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Grafana.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique exigeant des attestation (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestor, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les versions (releases) proviennent uniquement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS dans Grafana, prouver que les fichiers qu'il contient surviennent au remplacement d'un réplica, et comprendre pourquoi le NFS fournit également Redis.

**Vous allez :** activer le NFS sur un chemin de votre choix · écrire, redémarrer et lire à travers · comparer `NFS_SERVER_IP` et `REDIS_HOST`.
**Durée :** 20 min · **Coût :** nul (le serveur NFS est partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. Utile pour partager des tableaux de bord et des plugins entre réplicas. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce qui s'applique ici.** `enable_nfs` est désactivé par défaut et Grafana n'en a pas besoin : son état se trouve dans PostgreSQL. Un partage n'est utile que pour les fichiers que vous souhaitez voir sur chaque réplica, comme un répertoire de plugins (`GF_PATHS_PLUGINS`, Lab 5) ou des fichiers de provisioning. La description du champ indique que le NFS est utile pour le "partage de tableaux de bord" — sur ce module, les tableaux de bord sont dans la base de données et déjà partagés.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/mnt/nfs"           # the default; Grafana does not read it unless told to
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et la stratégie devient `Recreate` (les applications basées sur NFS ne superposent jamais deux pods sur un même partage). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /mnt/nfs            # an NFS filesystem (server:/share/<SERVICE>)
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

# Persistence across a pod replacement (as Grafana's user)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; echo lab13-marker > /mnt/nfs/marker.txt && echo WRITE-OK'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
```

*Le montage NFS ainsi que ses opérations d'écriture, de redémarrage et de lecture sont vérifiés sur `App_GKE` (Groupe 13) ; ils ne sont pas réexécutés sur Grafana.* Grafana s'exécute en tant qu'uid 472 et non en root ; si l'écriture est refusée avec `Permission denied`, le partage n'est pas accessible en écriture pour cet utilisateur — non mesuré sur ce module.

#### Pour aller plus loin {#explore-further-11}

- Définissez `enable_redis = true` avec `enable_nfs = true` et sans `redis_host` : `REDIS_HOST` est désormais égal à `NFS_SERVER_IP`, car la VM NFS exécute également Redis.
- Désactivez à nouveau le NFS avec `enable_redis = true` et sans `redis_host` : le plan échoue — c'est la constatation du Groupe 15 issue d'un test précédent.

#### Points de vigilance {#watch-out-for-11}

- Ne **montez pas** le partage sur `/var/lib/grafana` pendant que la PVC (Lab 7) est active — deux volumes sur un même chemin font échouer le plan.
- Montez le partage là où Grafana **lit réellement** : un point de montage inutilisé est un partage sain et vide.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket pour l'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root, et le chiffrer à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. Définissez à false lorsque les buckets sont gérés en externe. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS Fuse via CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle d'chiffreur/déchiffreur (encrypter/decrypter). |
| `enable_artifact_registry_cmek` | `false` | **Non** | Active le chiffrement CMEK pour les images de conteneurs Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez à 0 pour désactiver. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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
  # writable by Grafana's user (uid 472, group 0)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=472", "gid=0", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas sécurisés pour les mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

*Vérifié sur `App_GKE`, Groupe 14 ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et réessayez d'écrire. Sur un Deployment, le point de montage appartiendra alors à root et Grafana (uid 472) obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root. *Non mesuré sur Grafana.*
- Le module crée déjà un bucket `grafana-data` (`gcs-$SERVICE-grafana-data`) sur lequel rien n'est monté ; vous pouvez l'utiliser ici au lieu de créer le vôtre. Ne placez pas le fichier SQLite de Grafana ni le répertoire de plugins sur un bucket — le stockage d'objets ne peut pas fournir le verrouillage de fichiers dont ils ont besoin.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** sécurisé pour les mises à jour et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` ainsi que les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur une fondation Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être identique au chemin de montage de la PVC (vérification au moment du plan).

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

**Vous allez :** modifier le port Redis · définir `redis_auth` et observer la disparition de `REDIS_URL` et l'apparition de `REDIS_AUTH` sous forme de secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. Grafana ne lit pas les variables `REDIS_*` injectées par le module ; ce lab les inspecte et montre ce dont Grafana a besoin à la place.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis pour le stockage des sessions ou le cache de Grafana. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est à true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

Le NFS est désactivé par défaut, de sorte que `enable_redis = true` seul fait échouer le plan — l'hôte Redis par défaut est le serveur NFS. Fournissez un hôte explicite (un test précédent a rencontré exactement ce cas) :

```hcl
enable_redis = true
redis_host   = "10.0.0.10"                 # your Redis / Memorystore private IP
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicit-secrets est mis à jour et le pod fait l'objet d'un redémarrage progressif (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

La ligne de base ne comportait aucun de ces éléments. Grafana les ignore tous : son cache distant est configuré avec
`GF_REMOTE_CACHE_TYPE=redis` et `GF_REMOTE_CACHE_CONNSTR=addr=<host>:<port>,password=<pw>`
(Lab 5). La description du champ (« Active Redis pour le stockage des sessions ou le cache de Grafana ») est par conséquent trompeuse en soi. *Vérifié sur `App_GKE` (Groupe 15) pour les variables injectées ; l'utilisation qu'en fait Grafana relève uniquement du code.*

#### Pour aller plus loin {#explore-further-13}

- Définir `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le réglage approprié pour les applications qui n'utilisent pas Redis.
- Pointer `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Activer `enable_redis` ne modifie rien dans Grafana par lui-même. Pour utiliser Redis, ajoutez les deux variables `GF_REMOTE_CACHE_*` du Lab 5, avec le mot de passe comme variable d'environnement secrète. Les sessions de Grafana résident dans PostgreSQL dans les deux cas.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et n'échoue qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** étendre la base de données PostgreSQL de Grafana avec une extension, exposer sa connexion sous des noms de variables d'environnement supplémentaires, et exécuter une véritable rotation de mot de passe que Grafana supporte sans interruption.

**Vous allez :** installer `pg_trgm` · ajouter des alias `LAB_DB_*` · activer la rotation automatique, exécuter une rotation de bout en bout et redémarrer Grafana avec le nouveau mot de passe.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Grafana requiert PostgreSQL (par ex. 'POSTGRES_15', 'NONE'). |
| `application_database_name` | `"grafana"` | Oui | Nom de la base de données PostgreSQL créée pour Grafana (par ex. 'grafana'). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données du NOM DE SERVICE uniquement (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"grafana"` | Oui | Nom d'utilisateur de la base de données créé pour Grafana (par ex. 'grafana'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel du NOM DE SERVICE uniquement (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16–64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer (par ex. ['pg_trgm', 'uuid-ossp']). |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non applicable pour les déploiements Grafana sur PostgreSQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Non applicable pour les déploiements Grafana sur PostgreSQL. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données via un CronJob Kubernetes et Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE (par ex. 90). |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** Grafana se connecte avec les paramètres `DB_HOST`, `DB_NAME`, `DB_USER` et
`DB_PASSWORD` de la plateforme, que son script de démarrage convertit en `GF_DATABASE_*` à chaque démarrage, si bien que les alias ci-dessous sont des copies supplémentaires que Grafana ne lit pas. Grafana ne requiert aucune extension PostgreSQL ;
`pg_trgm` n'est qu'un exercice. `application_database_name` et `application_database_user`
ne modifient rien : la base de données et l'utilisateur sont toujours nommés d'après le service.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
database_type                  = "POSTGRES_15"
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST"
db_port_env_var_name           = "LAB_DB_PORT"
db_user_env_var_name           = "LAB_DB_USER"
db_password_env_var_name       = "LAB_DB_PASSWORD"
db_name_env_var_name           = "LAB_DB_NAME"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc
`<service>-pw-rot-trigger`, et effectue un redémarrage progressif du pod avec les variables d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get jobs -n "$NS" | grep -i ext
kubectl logs -n "$NS" job/"$(kubectl get jobs -n "$NS" -o name | grep -i ext | head -1 | cut -d/ -f2)" --all-containers | tail -5
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST $DB_NAME=$LAB_DB_NAME $DB_USER=$LAB_DB_USER"'
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

L'image Grafana ne dispose pas de `psql`, lisez donc l'extension dans les journaux du job. Exécutez à présent une rotation de bout en bout :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

sleep 150    # the Kubernetes Secret follows within ~2 minutes
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s "$URL/api/health"; echo                      # "database": "ok"
```

*Extensions, alias et rotation vérifiés sur `Odoo_GKE` (Groupe 16) ; non re-exécuté sur Grafana. Le Groupe 16 figurait également parmi les groupes ayant réussi lors du test des groupes GKE du 12-08-2026.*

#### Pour aller plus loin {#explore-further-14}

- Observez le redémarrage : `kubectl logs -n "$NS" "$WL" -c "$APP" | grep -i -E "database|migrat" | head`
  montre Grafana en train de se connecter et de vérifier ses migrations.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Les pods en cours d'exécution conservent le mot de passe avec lequel ils ont démarré ; une fois l'ancienne version désactivée, les nouvelles connexions échouent jusqu'à ce que les pods redémarrent. Rien ne les redémarre automatiquement à votre place.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien ; les connexions échouent jusqu'à ce que le job de configuration de la base de données soit relancé. Utilisez plutôt la rotation.
- **`database_type = "NONE"` ne vous donne pas un Grafana sur SQLite.** Le wrapper définit toujours
  `GF_DATABASE_TYPE=postgres`, de sorte qu'en l'absence de base de données, Grafana tente d'utiliser PostgreSQL sur son port par défaut
  `localhost:5432` et échoue au démarrage (`NONE` requiert également `enable_cloudsql_volume = false`).
  *Code uniquement.*
- `"POSTGRES"` et `"POSTGRES_15"` sélectionnent tous deux PostgreSQL. Les paramètres des plugins MySQL n'ont aucun effet.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (l'extension installée demeure dans
la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ;
le mot de passe actuel reste valide), et réinitialisation des cinq variables `db_*_env_var_name` à `""`.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'export de la base de données, effectuer une sauvegarde à la demande et savoir comment en restaurer une.

**Vous allez :** modifier le planning et la rétention du CronJob de sauvegarde · lancer un export immédiat et trouver le fichier dans le bucket de sauvegarde · voir ce qu'une restauration nécessite et quelle est la clé.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planning cron des sauvegardes en UTC (ex. '0 2 * * *' pour tous les jours à 2h du matin). |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde (ex. 7). |
| `enable_backup_import` | `false` | **No** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. Il refuse une base de données qui contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment du plan). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'import ne lit que le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (ex. 'sql', 'tar', 'gz'). |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Planning, rétention et export vérifiés sur `App_GKE`, Groupe 17 ; non réexécuté sur Grafana.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données : tableaux de bord, utilisateurs, sources de données et règles d'alerte. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'import s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

**La clé n'est pas dans la sauvegarde.** Grafana stocke les mots de passe enregistrés dans les sources de données, les points de contact et les fournisseurs de connexion sous la clé `GRAFANA_OWN_KEY`. Le nouveau site doit l'obtenir lors de son **premier** déploiement ; sur un site existant, le paramètre ne change rien. Avec une autre clé, Grafana ne démarre pas et ses logs indiquent quelle clé manque. Une sauvegarde d'un site plus ancien qui utilise encore la clé intégrée à Grafana n'a pas besoin de cela ; les logs du conteneur nomment la clé utilisée (`[grafana-key]`). La sortie `data_key_secrets` de l'ancien déploiement nomme le secret ; lisez la valeur avec `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Trouvez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas Grafana.
   Fournissez-lui l'ancienne clé dès maintenant :

   ```hcl
   restore_data_keys = { GRAFANA_OWN_KEY = "<the old key>" }
   ```

3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant que Grafana ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site, ouvrez un tableau de bord et testez une source de données qui possède un mot de passe enregistré. Les mots de passe de l'ancien site s'appliquent, ceux de l'administrateur aussi ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Une sauvegarde d'un site Grafana a été restaurée dans un nouveau site sur GKE avec sa clé : le mot de passe enregistré fonctionnait et le tableau de bord était identique à l'original.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et visualisez son contenu (`tar tzf <file>`) : `database.sql`. Les tables de Grafana (`dashboard`, `user`, `data_source`, `alert_rule`, …) y figurent toutes, avec le hash du mot de passe administrateur : traitez les exports comme des secrets.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* (contient déjà … tables, la sauvegarde n'a donc pas été restaurée) et la mise à jour échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- `backup_file` est un nom de fichier, pas une URI `gs://`.
- Supprimez votre job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.
- `backup_uri` n'a aucun effet sur ce module : l'import ne lit que `backup_file`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du job prouvant l'ordre d'exécution.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données Grafana. |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL en tant qu'utilisateur racine de la base de données. À activer uniquement lorsque des privilèges élevés sont nécessaires. |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le job de scripts sont créés. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Vérifié sur `App_GKE`, Groupe 18 ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script pour que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés en toute sécurité.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quel cas le rôle root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre alphabétique des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera en sorte que le job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre le répartiteur de charge global Gateway API par lequel Grafana est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le basculer vers votre propre domaine.

**Vous allez :** relire la passerelle (Gateway) déjà créée par le socle · voir sa sonde de santé refléter la sonde de vivacité Grafana `/api/health` · ajouter votre propre domaine · apprendre l'effet d'un renommage de l'IP statique et de la désactivation de la passerelle.
**Durée :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un Application Load Balancer externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds GKE pour les règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Provisionne un Ingress Kubernetes pour la terminaison SSL d'un domaine personnalisé. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress. Le DNS doit pointer vers l'IP du LB. (ex. : ['grafana.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisionne une IP externe statique globale pour le répartiteur de charge. Recommandé pour la production. |
| `static_ip_name` | `""` | **No** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

Le socle a déjà la passerelle activée (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), commencez donc par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["grafana.example.com"]   # your domain
reserve_static_ip    = true
```

Définissez également `GF_SERVER_ROOT_URL = "https://grafana.example.com/"` dans le Lab 5, afin que les liens de Grafana utilisent
le nouvel hôte.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update**. Un certificat Certificate Manager pour votre domaine est ajouté à la table de certificats de la passerelle ; l'IP de la passerelle ne change pas. Après l'apply, créez un enregistrement `A` pour le
domaine pointant vers l'IP de la passerelle (`$GW_IP`).

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors liveness_probe
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

curl -s "https://$HOST/api/health"; echo     # "database": "ok"
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Une nouvelle passerelle peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé
`PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. *Le composant `/` du socle a répondu
via ce chemin par défaut lors du test du groupe GKE du 12-08-2026 ; les domaines personnalisés et le renommage d'IP statique sont
vérifiés sur `App_GKE` (Groupe 19).*

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>`.
- **Désactiver la passerelle** (`enable_custom_domain = false`) : la passerelle, le certificat et l'IP
  globale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée, et le Service devient un
  `LoadBalancer` de niveau 4 en HTTP clair — les connexions à Grafana traversent donc Internet sans chiffrement. Réactivez-la ensuite. *Code sur Grafana uniquement.*
- **Renommage d'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la
  passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.

#### Points de vigilance {#watch-out-for-17}

- L'activation ou la désactivation de la passerelle modifie l'adresse publique, et `GF_SERVER_ROOT_URL` (Lab 5)
  doit suivre ce changement.
- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également mais n'a pas de
  certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la
  passerelle.
- Grafana Live (flux de panneaux en temps réel) utilise des WebSockets via ce répartiteur de charge, limités par le
  délai d'attente (timeout) du backend (`timeout_seconds`, Lab 4). Non mesuré sur ce module.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
```

Si vous avez renommé l'IP statique, le retour arrière (revert) réadresse à nouveau la passerelle — relisez `HOST` et `URL`
(Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant d'accéder à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du Lab 19 ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications de plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google. Recommandé pour les déploiements Grafana internes. |
| `iap_authorized_users` | `[]` | Yes | Liste blanche d'utilisateurs IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Liste blanche de groupes IAP. (ex. : ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour IAP. Recommandé lorsque enable_iap est défini à true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Recommandé lorsque enable_iap est défini à true. |
| `iap_support_email` | `""` | Yes | E-mail de support affiché sur l'écran de consentement OAuth. Recommandé lorsque enable_iap est défini à true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → Écran de consentement OAuth** (OAuth consent screen) : configurez-le (type *Interne* si votre projet est dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs & Services → Identifiants (Credentials) → Créer des identifiants (Create credentials) → ID client OAuth** (OAuth client ID), type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et effectuez un **Update**. ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de Grafana, les utilisateurs se connectent donc deux fois. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

*Vérifié sur `App_GKE`, Groupe 20 ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-18}

- Pour connecter les utilisateurs à Grafana avec leur identité Google, le proxy d'authentification de Grafana peut lire l'en-tête ajouté par IAP (`GF_AUTH_PROXY_ENABLED=true`, `GF_AUTH_PROXY_HEADER_NAME=X-Goog-Authenticated-User-Email`, Lab 5). La valeur de l'en-tête comporte un préfixe `accounts.google.com:`, vérifiez donc comment Grafana nomme les utilisateurs qu'il crée. *Code uniquement.*
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **passerelle**. Lorsque la passerelle est active, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir Lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste blanche vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` à `https://$HOST/` rétablit le comportement `302` à `/login` de Grafana. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle attachée au service de backend de la Gateway · observer les sondes SQLi/XSS passer de 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une règle Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration pour un accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours son propre `<SERVICE>-waf-policy` ; lorsqu'Armor est désactivé, aucune règle n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend de l'Ingress GKE. Ne s'applique que lorsque enable_custom_domain est à true. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Apply {#step-2--apply-18}

**Mise à jour** (avertissement : `enable_cloud_armor` n'est pas modifiable en toute sécurité). La Gateway est déjà active dans le socle, la règle est donc attachée à son backend. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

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
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `App_GKE`, Groupe 21 ; non re-exécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** à se propager ; un 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la propre règle du module est toujours attachée.
- Armor protège uniquement la Gateway. Si vous désactivez la Gateway (Lab 19 *Pour aller plus loin*), l'IP du service L4 n'est pas protégée.
- Un tableau de bord Grafana génère de nombreuses requêtes API par affichage de page, et chaque visualiseur derrière un même NAT d'entreprise compte comme un client unique pour la règle basée sur le débit. Ajoutez la plage de l'entreprise à `admin_ip_ranges` si les tableaux de bord commencent à renvoyer `429`. *Code uniquement sur Grafana.*
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle (Gateway controller) de GKE, qui peut le réinitialiser lors de sa réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est détachée et supprimée ; la Gateway reste présente, car `enable_custom_domain = true` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet, et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** augmentation du volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle Administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont enregistrées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-19}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Apply {#step-2--apply-19}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # the restarted pod reads its secrets again, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non re-exécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation (disruption budget) et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne réduit jamais la taille en dessous de 1 réplica, `min_instance_count = 0` ne gare donc pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page de détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (une mise à jour continue par défaut ; Recreate lorsque NFS est monté). Grafana migre son schéma au premier démarrage d'une nouvelle version, et les rétrogadages ne sont pas pris en charge — effectuez d'abord un export (Lab 17).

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

7. **Inspecter la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc depuis la propre vue de l'application plutôt que de vous y connecter depuis votre poste de travail :

   ```bash
   curl -s "$URL/api/health"; echo             # "database": "ok" means Grafana's own connection works
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — à partir de `kubectl` ou de l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Grafana's logfmt log (logger=, msg=)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="grafana"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche les décomptes de processeur, de mémoire et de redémarrage par pod.

3. **Vue du balanceur de charge** — une fois la Gateway active (Labs 19 à 21), **Network services → Load balancing** (Services réseau → Équilibrage de charge) affiche le taux de requêtes, la latence et l'état des serveurs principaux, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes du balanceur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *« Cluster '...' was discovered ... but its status could not be read »* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du pod (Task 2, étape 3).
- **Grafana fonctionne mais tout est perdu au redémarrage, ou `/var/lib/grafana/grafana.db` existe :** Grafana utilise SQLite. Vérifiez `GF_DATABASE_TYPE=postgres` dans la spécification du pod et assurez-vous que `DB_HOST` est défini (Task 2, étape 3).
- **`/api/health` signale `"database": "failing"` ou le journal affiche `password authentication failed` :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Les liens dans les notifications d'alerte pointent vers une autre adresse :** le module fournit à Grafana l'adresse du site ; `GF_SERVER_ROOT_URL` (Lab 5) la surcharge. La ligne de journal `[grafana-address]` indique celle qui est utilisée.
- **Notifications d'alerte en double :** plusieurs réplicas sans la haute disponibilité (HA) des alertes Grafana (Lab 4).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot à froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement sans effet.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota processeur du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP passant par le balanceur de charge.
- **Un paramètre a été « applied » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modifier les paramètres ; lors des tests, la deuxième tentative a réussi dans les deux cas.
- **Le build ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes associé via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service l'autorisation `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données et son utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la Gateway et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-le vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-grafana-admin` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant de le supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL mis en scène (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son balanceur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

**Remarques sur la suppression spécifique à Grafana.** Exportez tout ce que vous souhaitez conserver avant la suppression : l'exportation nocturne dans `gs://gcs-$SERVICE-backups/` est supprimée avec le déploiement. Les tableaux de bord peuvent également être sauvegardés individuellement au format JSON depuis l'interface utilisateur (**Share → Export**). Supprimez le secret `lab-grafana-admin` si vous l'avez créé dans le Lab 5.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Elles ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL vers la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer quels bascules create_* de Services_GCP doivent être activées lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet cible. Les clés reflètent en miroir 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile/contexte pour les builds personnalisés. Non référencé dans ce module. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du SA (compte de service) créateur pour les liaisons IAM. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | Compte de service à emprunter lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les identifiants de l'exécuteur. |
| `gke_cluster_selection_mode` | voir `"primary"` | Oui | Stratégie pour choisir le cluster GKE cible. Non référencé dans ce module. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé dans ce module. |
| `display_name` | voir `"Grafana Dashboards"` | Oui | Nom d'affichage lisible par l'homme pour Grafana. Non référencé dans ce module. |
| `ingress_settings` | voir `"all"` | Oui | Non référencé — aucun effet dans ce module GKE. |
| `vpc_egress_setting` | voir `"PRIVATE_RANGES_ONLY"` | Oui | Non référencé — aucun effet dans ce module GKE. |
| `backup_file` | voir `"backup.sql"` | Oui | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'abandonner, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'au délai d'expiration externe du build. Définissez cette valeur au moins à la durée d'exécution propre du job plus une marge. |
| `network_name` | voir `""` | Oui | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | Remplacement de sous-réseau VPC intégré. Intégré uniquement. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | voir `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | voir `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | voir `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | voir `3600` | Oui | Budget calendaire pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non du démarrage du pod. Sur Autopilot, cette distinction importe : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit approvisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis visualisez le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Identité d'application | Renommez ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprenez quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionnez et mettez à l'échelle la charge de travail avec le HPA, choisissez entre VPA et HPA, et apprenez quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Donnez à Grafana sa véritable URL publique et un mot de passe administrateur provenant de Secret Manager, et observez les valeurs ayant l'apparence d'identifiants être automatiquement converties en Secret Kubernetes |
| Lab 6 — Backend GKE et cluster | Isolez l'espace de noms avec un NetworkPolicy tout en permettant à Grafana d'atteindre sa base de données, et ajustez les minutages d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Convertissez Grafana en StatefulSet avec un disque par pod à `/var/lib/grafana` et **prouvez** la persistance avec une séquence écriture–redémarrage–lecture |
| Lab 8 — Quota de ressources | Plafonnez ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les mises à jour progressives fonctionnent toujours |
| Lab 9 — Fiabilité | Maintenez l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartissez les réplicas entre les zones |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), et ajoutez un test de disponibilité (uptime check) et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des Jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint par une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la stratégie ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Montez le partage NFS partagé dans Grafana, prouvez que les fichiers survivent à un redémarrage, et comprenez pourquoi NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod Grafana avec GCS Fuse, écrivez dedans en tant qu'utilisateur de Grafana, et chiffrez-le avec CMEK |
| Lab 15 — Cache Redis | Découvrez quelles variables Redis le module injecte, pourquoi Grafana les ignore, et ce dont Grafana a réellement besoin pour utiliser Redis |
| Lab 16 — Backend de base de données | Ajoutez des extensions PostgreSQL et des alias de connexion à la base de données de Grafana et effectuez une véritable rotation de mot de passe que Grafana surmonte |
| Lab 17 — Sauvegarde et maintenance | Programmez le CronJob d'exportation de base de données, effectuez une sauvegarde à la demande et découvrez ce dont une restauration a besoin |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Accès et mise en réseau | Relisez l'équilibreur de charge Gateway par lequel Grafana est publié par défaut (certificat `nip.io`, vérification de santé, IP statique) et déplacez-le vers votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google devant l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et voyez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre VPC Service Controls en mode simulation (dry-run) |
