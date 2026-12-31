---
title: "Budibase sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Budibase sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Budibase_GKE.md @ ce7fdd13 sha256:734ee05ae568 -->

# Budibase sur GKE Autopilot — Guide de lab {#budibase-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Budibase_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 et 2) environ 45 à 60 minutes, dont une grande partie passée à attendre la construction de l'image, le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

Budibase est une plateforme open source low-code permettant de créer des outils internes, des formulaires et des portails à partir de vos données. Le module **Budibase on GKE Autopilot** exécute l'image tout-en-un `budibase/budibase`, qui regroupe CouchDB, MinIO, Redis ainsi que le serveur, le worker et le proxy nginx de Budibase dans **un seul conteneur** servant du HTTP sur le port 80. Le module construit une image wrapper légère avec Cloud Build (`FROM budibase/budibase:<application_version>`, par défaut `3.39.29` ; il épingle seulement le tag) et l'exécute en tant que **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, avec un disque persistant de 20 Gio (PVC) monté à l'emplacement **`/data`** — où CouchDB conserve ses bases de données (`/data/couch/dbs`) et MinIO ses objets (`/data/minio`). Il n'y a **aucune base de données Cloud SQL** (`database_type = "NONE"`) ni aucun sidecar proxy Cloud SQL. L'application est publiée via une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'un wrapper léger : les éléments spécifiques à Budibase (le Dockerfile du wrapper, sept identifiants internes générés dans Secret Manager — `INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD` —, le mot de passe généré du premier administrateur, et l'environnement `BUDIBASE_ENVIRONMENT=PRODUCTION`, `SELF_HOSTED=1`, `COUCH_DB_USER`, `LOG_LEVEL`) proviennent de la configuration d'application Budibase partagée, tandis que tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de création d'applications de Budibase. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Core (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris en vous connectant en tant que premier administrateur Budibase. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière (rollback). Deux groupes (base de données, SQL personnalisé) n'ont aucune action à mener car il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les protections.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Budibase avec les valeurs par défaut, se connecter en tant qu'administrateur et trouver chaque ressource créée | 45–60 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Budibase, comprendre pourquoi il doit rester à un seul réplica et découvrir quels paramètres de runtime ne prennent effet qu'à la création | 20 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy, vérifier que Budibase dessert toujours le trafic via la Gateway, et affiner les délais d'arrêt et de déploiement (rollout) | 25 min | Non | Le service mesh / multi-cluster nécessite des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Lire le StatefulSet et le disque `/data` que possède déjà la référence, et **prouver** que les données de Budibase survivent au remplacement d'un pod | 25 min | Non (le disque de référence) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Budibase à réplica unique n'a pas de PodDisruptionBudget, et ajouter des contraintes de répartition par zone | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi Budibase n'y écrit jamais | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir précisément quelles variables Redis le module injecterait, et pourquoi Budibase conserve son propre serveur Redis intégré | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de Budibase et les vérifications au moment du plan (plan-time guards) qui garantissent sa cohérence | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Examiner la sauvegarde planifiée du disque `/data`, définir la durée de conservation des archives et exporter également vos applications Budibase | 15 min | Non | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Budibase, qui ne possède pas de base de données SQL | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter l'équilibreur de charge Gateway API par lequel Budibase est publié par défaut, son certificat `nip.io` et son test de disponibilité (readiness), et ajouter votre propre domaine | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Budibase depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée dans le cluster et le projet.
- Prouver que les données de Budibase résident sur son disque persistant et survivent au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la section Task 1).
- Un projet Google Cloud avec la **facturation activée** et un quota régional `SSD_TOTAL_GB` pour un disque de 20 GiB.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Un accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="budibase"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # StatefulSet / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="sts/$SERVICE"                   # Budibase runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de nom dérivé après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque le socle App_GKE a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert tout en ne changeant rien (ils sont signalés dans la section *Attention à* de chaque lab). Un apply vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent : un pod Budibase (2 vCPU / 4 GiB) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true`) avec un disque `standard-rwo` de 20 GiB monté à `/data` ; aucune base de données, aucun proxy Cloud SQL, aucun NFS et aucun Redis provenant de la plateforme (`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`) ; une Gateway dotée d'une adresse IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; les sept identifiants internes et le mot de passe administrateur dans Secret Manager, synchronisés dans l'espace de noms ; ainsi que les buckets `gcs-<service>-data`, `gcs-<service>-storage` (ajouté par la configuration de Budibase) et `gcs-<service>-backups`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Budibase (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image wrapper avec Cloud Build (`FROM budibase/budibase:3.39.29`), crée les secrets, l'espace de noms, les Secrets Kubernetes synchronisés depuis Secret Manager et les buckets, puis le StatefulSet (dont le PVC est créé en même temps) et la Gateway. Budibase initialise lui-même son CouchDB et son MinIO intégrés au premier démarrage ; il n'y a pas de job d'installation. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` (`1/1` — pas de sidecar proxy), un PVC `data-$SERVICE-0` de 20Gi, aucun job de base de données, le CronJob `$SERVICE-files-export` (Lab 17) et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le Service Budibase est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/builder` est le chemin des sondes de vivacité et de disponibilité (readiness), ainsi que du test de disponibilité de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/builder"                    # 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/"           # 301 …/builder
   curl -s "${URL}/api/system/status"; echo                                     # {"health":{"passing":true},…}
   ```

   *Ces trois éléments ont été observés via la Gateway dans la référence du 2026-09-11.* `/api/system/status` reçoit une réponse du processus worker, et non du serveur, ce qui indique que le worker est opérationnel ; `/builder` indique que le serveur l'est.

   > Un certificat géré par Google flambant neuf et une Gateway peuvent prendre **5 à 15 minutes** après la fin du déploiement avant de répondre en HTTPS, et le certificat jusqu'à une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/builder`.

2. **Vérifier les paramètres transmis à Budibase** (uniquement les noms pour les secrets) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in BUDIBASE_ENVIRONMENT SELF_HOSTED COUCH_DB_USER LOG_LEVEL REDIS_HOST NFS_SERVER_IP DB_HOST; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(INTERNAL_API_KEY|JWT_SECRET|MINIO_ACCESS_KEY|MINIO_SECRET_KEY|API_ENCRYPTION_KEY|REDIS_PASSWORD|COUCH_DB_PASSWORD)$"'
   ```

   Attendu : `BUDIBASE_ENVIRONMENT=PRODUCTION`, `SELF_HOSTED=1`, `COUCH_DB_USER` et `LOG_LEVEL` ; `REDIS_HOST`, `NFS_SERVER_IP` et `DB_HOST` vides ; et les sept noms d'identifiants présents. *`REDIS_HOST` non défini avec Redis s'exécutant à l'intérieur du pod a été observé dans la référence du 2026-09-11.*

3. **Connectez-vous en tant qu'administrateur.** Budibase a déjà créé le compte, de sorte que personne d'autre ne peut s'approprier
   le site. Lisez le mot de passe (le nom du secret est également la sortie de déploiement
   `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~budibase AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL/builder` dans un navigateur, connectez-vous avec l'e-mail indiqué dans `admin_email` (par défaut
   `admin@example.com`) et ce mot de passe, modifiez le mot de passe, puis créez une application pour confirmer que les écritures fonctionnent.

4. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the Budibase container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data                 # the 20G block disk
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /data                    # couch, minio, …
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~budibase" --format="value(name)"
   ```

   Attendez-vous aux trois buckets listés dans la Tâche 1 (rien ne les monte) et aux huit secrets `secret-<tenant><hash>-budibase-…` (sept identifiants et `…-admin-password`). *`/data` en tant que PVC de bloc ext4 contenant `/data/couch/dbs` et `/data/minio` a été observé lors de la référence (baseline) du 11-09-2026.*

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
| `resource_labels` | `{}` | Oui | Libellés clé-valeur appliqués à toutes les ressources. (ex. &#123; environment = "dev", team = "support" }) |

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
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/builder" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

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
| `application_name` | `"budibase"` | **No** | Identifiant interne de l'application. Doit être en minuscules. (par ex. 'budibase') |
| `application_display_name` | `"Budibase"` | Yes | Nom lisible par l'homme pour l'application. (par ex. 'Budibase Low-code Platform') |
| `application_description` | see `variables.tf` | Yes | Brève description de l'application. (par ex. 'Budibase low-code platform on GKE Autopilot') |
| `application_version` | `"3.39.29"` | Yes | Version de Budibase à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée 'v4.6.0', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez la configuration. |
| `admin_email` | `"admin@example.com"` | **No** | Adresse e-mail de connexion du premier administrateur, créée avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`). Utilisé uniquement tant que le site ne compte encore aucun utilisateur. (par ex., 'admin@example.com') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Budibase (lab)"                    # shows up in the dashboard title
application_description  = "Budibase lab deployment"           # recorded as the workload description
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Budibase (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Attendu : le titre du tableau de bord contient `Budibase (lab)` ; la charge de travail est toujours `$SERVICE`. *Vérifié le `App_GKE` ; non rejoué sur Budibase.*

#### Pour aller plus loin {#explore-further-1}

- **Version bump :** définissez `application_version` sur un tag exact de la page `budibase/budibase` de Docker Hub. Il est transmis au build du wrapper sous le nom `BUDIBASE_VERSION` (et non `APP_VERSION`, que le module socle définit lui-même), de sorte que le tag que vous choisissez est le tag que vous obtenez. Surveillez **Cloud Build → History** pour le build, puis confirmez la nouvelle image : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Le pod est remplacé et Budibase met à niveau les données sur `/data` en place — exportez vos applications au préalable (Lab 17) ; il n'y a pas de retour arrière possible vers l'ancien tag avec les données mises à niveau.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste autant Cloud Build que le module. Un tag qui n'existe pas fait échouer le build et la charge de travail conserve l'image précédente.
- Budibase s'exécute sous la forme d'un StatefulSet à réplica unique, de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête et libère le disque avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Budibase"
application_description  = "Budibase Open-source Low-code Platform on GKE Autopilot"
application_version      = "3.39.29"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objective :** dimensionner le pod Budibase, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution sont appliqués uniquement lors de la création de la charge de travail.

**You will :** relire les paramètres d'exécution · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · comprendre pourquoi un deuxième réplica diviserait les données de Budibase.
**Time :** 20 min · **Cost :** le pod plus grand est facturé pour sa taille jusqu'à ce que vous reveniez en arrière · **Prerequisites / external setup :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active Vertical Pod Autoscaling pour l'ajustement automatique des requêtes de CPU et de mémoire. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. 'prebuilt' ou 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pod. (ex. 1) |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods. Budibase s'exécute en tant que StatefulSet à instance unique (un PVC sur /data contient tout l'état), maintenez donc la valeur à 1. |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image compilée ou l'image par défaut. |
| `container_port` | `80` | Yes | Port TCP sur lequel Budibase écoute à l'intérieur du conteneur. Le proxy nginx de l'image tout-en-un dessert toute l'application sur le port 80 — le container_port et les sondes K8s DOIVENT être 80. |
| `container_resources` | see `variables.tf` | Yes | Limites et requêtes de processeur/mémoire pour le conteneur Budibase. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un pod backend. (par ex., 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du Service Kubernetes. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry. Toujours vrai pour Budibase (image Docker Hub). |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un sidecar Cloud SQL Auth Proxy pour les connexions PostgreSQL. Budibase intègre son propre CouchDB et n'utilise aucune base de données SQL externe, cette valeur est donc fausse par défaut. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

**Why one replica.** Chaque réplica de StatefulSet obtient son **propre** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, etc.) et par conséquent son propre CouchDB et MinIO. Un deuxième pod serait un deuxième Budibase vide, et la Gateway enverrait les utilisateurs vers l'un ou l'autre. Conservez
`min_instance_count = max_instance_count = 1`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds    = 600        # LB backend timeout — long builder requests and imports
container_resources = {
  cpu_limit    = "3000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "6Gi"
  cpu_request  = "1000m"
  mem_request  = "4Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le délai d'expiration (timeout) du backend est mis à jour sur la règle de la Gateway, et le pod est remplacé par la
nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (`3` processeur / `6Gi` limites, `1` processeur / `4Gi` requêtes ; Autopilot peut arrondir une taille à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille.
*La nouvelle taille est lue à partir du code (`App_GKE/container_sizes.tf`) ; le reste est vérifié sur
`App_GKE`, Groupe 4 ; non rejoué sur Budibase.*

**The Budibase sizing.** La configuration de Budibase définit 2 vCPU / 4 Go via
`container_resources` ; cinq processus (CouchDB, MinIO, Redis, server, worker, derrière nginx) se les partagent. Ne descendez pas en dessous de 4 Go sans mesurer : une interruption pour manque de mémoire (out-of-memory kill) redémarre chacun d'entre eux.

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) remplace le HPA par un
  VPA qui redimensionne le pod en le recréant — lisez sa recommandation avec
  `kubectl get vpa -n "$NS"` avant de lui faire confiance. *Code uniquement sur Budibase.*
- `container_image_source = "prebuilt"` avec `container_image = "budibase/budibase:<tag>"` permettrait
  de contourner le build du wrapper et de mettre en miroir l'image amont (*code uniquement*).

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `container_port` doit rester 80 (le nginx groupé), et `enable_cloudsql_volume = true` est refusé
  au moment de la planification : il n'y a pas de base de données pour le proxy. `cloudsql_volume_mount_path` et
  `container_protocol` n'ont aucune cible sur laquelle agir.

#### Rétablir {#revert-2}

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques injectées dans le conteneur Budibase. (par ex., &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret. (par ex., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/builder"   # placeholder replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/builder / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/builder
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
JWT_SECRET_ID=$(gcloud secrets list --project="$PROJECT" --filter="name~budibase-jwt-secret" --format="value(name.basename())" --limit=1)
gcloud secrets describe "$JWT_SECRET_ID" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `Running` constitue en soi une preuve ici : un `secretKeyRef` indémarrable empêche un pod de démarrer. Budibase ignore les variables `LAB_*` ; elles démontrent uniquement la livraison. **Ne remplacez pas et ne faites pas pivoter les sept identifiants internes** — Budibase y associe ses données stockées, et une nouvelle valeur rendrait illisibles les données existantes sur `/data`. *Vérifié sur `App_GKE`, Groupe 5 ; non rejoué sur Budibase.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objective :** isoler l'espace de noms Budibase avec une NetworkPolicy et affiner les minutages d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de l'équilibreur de charge.

**Vous allez :** activer la segmentation réseau ; prouver que Budibase dessert toujours les requêtes via la Gateway ; ajuster le délai de grâce et le délai d'expiration du rollout.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite une flotte enregistrée ; le maillage de services nécessite Cloud Service Mesh — tous deux sont facultatifs et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. (par ex., 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur. (par ex., 60) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée un NetworkPolicy ; le modèle de pod change (délai de grâce), le pod Budibase est donc remplacé (ses données restent sur le PVC). 5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Budibase still serves through the Gateway; its bundled services talk over localhost, so
# the policy has nothing inside the pod to block
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/builder"                            # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages des équilibreurs de charge et sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis. Budibase n'utilise aucun de ces trois derniers ; ses appels sortants vers vos sources de données (API REST, bases de données externes) nécessitent une règle d'egress que la règle ne possède peut-être pas — testez une source de données après l'avoir activée. *Code uniquement pour ce cas.* *Vérifié sur `Odoo_GKE`, Groupe 6 ; non re-exécuté sur Budibase.*

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Budibase directement — cela doit expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/builder`.
- Lisez les règles d'egress ; la règle Cloud SQL est présente bien que Budibase n'ait pas de base de données.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` s'applique uniquement à un Deployment. Budibase est un StatefulSet, qui remplace son unique pod sur place (`stateful_update_strategy`, Lab 7) : l'ancien pod s'arrête et libère le disque avant que le nouveau ne le monte.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** lire le disque du StatefulSet et `/data` que la référence possède déjà, et prouver que les données de Budibase survivent à un remplacement de pod.

**Vous allez :** lire le StatefulSet, le PVC et le point de montage · écrire un marqueur et créer une application Budibase, supprimer le pod et retrouver les deux · déplacer les futurs disques vers du HDD.
**Durée :** 25 min · **Coût :** la référence paie déjà pour un disque de 20 Gio (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Active les templates de PVC dans la spécification du StatefulSet. Budibase conserve TOUT l'état (documents CouchDB groupés + objets MinIO) sur /data, donc cela DOIT être vrai — un PVC bloc monté sur /data (voir stateful_pvc_mount_path). Définir à true résout automatiquement la charge de travail en un StatefulSet. |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC StatefulSet. Le stockage d'objets CouchDB + MinIO de Budibase grandit avec les données et pièces jointes des applications, prévoyez donc large (par exemple, « 20Gi »). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin à l'intérieur du pod où le PVC par pod est monté. (par ex., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass pour les PVC du StatefulSet. (par ex., 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables. Par défaut, utilise la logique intégrée du module lorsqu'il est nul. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création des pods dans le StatefulSet. Par défaut à 'OrderedReady' lorsqu'il est nul. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Par défaut, utilise la logique intégrée du module lorsqu'il est nul. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour ne pas le définir. |

**Il s'agit du stockage de Budibase.** `stateful_pvc_enabled = true` avec `workload_type` à la `null`
transforme la charge de travail en un StatefulSet doté d'un disque de 20 Gio à l'`/data`, et CouchDB (`/data/couch/dbs`)
ainsi que MinIO (`/data/minio`) y conservent l'ensemble des données. Aucun autre élément du module ne conserve de données Budibase.

#### Étape 1 — Configurer {#step-1--configure-5}

Commencez par l'étape 3 pour relire la configuration de base. Ensuite, vous pouvez éventuellement ajouter un Service sans tête (headless) et fixer la classe de stockage pour tout disque futur :

```hcl
stateful_headless_service  = true
stateful_pvc_storage_class = "rad-hdd-rwo"    # HDD for NEW disks only; the existing PVC keeps its class
```

Laissez `stateful_pvc_enabled`, `stateful_pvc_mount_path` et `stateful_pvc_size` tels quels.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Un Service sans tête (headless) est ajouté ; le PVC existant reste inchangé (pas de diff de plan pour sa classe). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data      # a real block device, ~20G

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/lab7-marker.txt'
# ...and in the browser, create an app called "lab7" in the Budibase builder
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/builder"                     # 200
```

Reconnectez-vous ensuite : l'administrateur et l'application `lab7` sont toujours présents. *Un test d'écriture, redémarrage et lecture
suite au remplacement d'un pod a été validé sur Budibase lors de la référence du 11-09-2026 : le marqueur relu est identique octet pour octet,
CouchDB a conservé ses bases de données et MinIO ses objets. Le Service headless et la modification de la classe de stockage sont
vérifiés sur `App_GKE` (Groupe 7).*

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/opt/budibase/storage"` avec `enable_nfs = true` : le
  plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `workload_type = "Deployment"` alors que le PVC est toujours actif : le plan échoue au lieu de
  supprimer silencieusement le disque.

#### Points de vigilance {#watch-out-for-5}

- **Ne définissez jamais `stateful_pvc_enabled = false` et ne modifiez jamais `stateful_pvc_mount_path`** sur un
  Budibase en cours d'exécution : le nouveau pod possède un `/data` vide, ce qui correspond à un nouveau Budibase. L'ancien disque est conservé mais
  n'est plus monté.
- `stateful_pvc_size` est la taille des **nouveaux** disques. Le formulaire permet une valeur plus grande par la suite, mais
  l'agrandissement du PVC existant n'est pas pris en charge par ce module ; vérifiez `kubectl get pvc` après toute
  modification.
- `stateful_fs_group` (par défaut `0`, non défini) s'applique uniquement à la création sur un StatefulSet : le modifier ultérieurement
  s'affiche en vert et ne change rien.
- La classe par défaut repose sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ;
  la mise à l'échelle à zéro **conserve** le PVC.
- `stateful_pod_management_policy` et `stateful_update_strategy` n'ont d'importance qu'avec plus d'un
  réplica ou lors d'un déploiement progressif ; Budibase n'en exécute qu'un seul.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un
  bug du fournisseur). Le changement a généralement été pris en compte : relancez **Update** sans modification. Le problème est apparu sur Budibase
  lors de la référence du 11-09-2026, et un simple nouvel apply a permis la convergence.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

Supprimez le marqueur si vous le souhaitez : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /data/lab7-marker.txt`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeurs, de mémoire et d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements progressifs (rollouts) normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Limites de CPU totales autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Yes | Total des demandes de mémoire autorisées sur l'ensemble des réplas (doit utiliser un suffixe binaire, par ex. '4Gi'). |
| `quota_memory_limits` | `""` | Yes | Total des limites de mémoire autorisées sur l'ensemble des réplas (doit utiliser un suffixe binaire, par ex. '8Gi'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

`quota_max_pods`, `quota_max_services` et `quota_max_pvcs` sont déclarés sur ce module mais **ne sont pas
transmis** par `Budibase_GKE/main.tf`, de sorte que les valeurs par défaut du socle s'appliquent à ces quotas,
quelles que soient vos configurations.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

L'élément `Used` montre le pod Budibase en cours d'exécution (il n'y a pas de proxy sidecar) sous `Hard`. Dimensionnez le quota pour les requêtes équivalentes à **deux** pods (4 vCPU / 8 GiB avec les valeurs par défaut) afin qu'un pod de remplacement puisse toujours être admis. *Vérifié sur `App_GKE`, Groupe 8 ; non retesté sur Budibase.*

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

> **Objectif :** comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un Budibase à réplica unique.

**Vous allez :** constater qu'aucun PodDisruptionBudget n'existe pour un seul réplica · ajouter des contraintes de répartition topologique (topology spread constraints) et les lire sur la spécification du pod · comprendre pourquoi un second réplica ne constitue pas une option de haute disponibilité ici.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Crée un objet Kubernetes PodDisruptionBudget pour limiter l'indisponibilité simultanée des réplas. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal de réplas disponibles lors de perturbations volontaires (par ex. '1', '50%'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des contraintes TopologySpreadConstraints pour répartir uniformément les réplas entre les zones. |
| `topology_spread_strict` | `false` | Yes | Si défini sur true, utilise 'DoNotSchedule' lorsque whenUnsatisfiable est rencontré. |

**Pourquoi la méthode habituelle ne s'applique pas.** La fiabilité sur GKE implique généralement deux réplicas ou plus et un PodDisruptionBudget qui permet d'en évacuer un. Un deuxième réplica Budibase obtient son propre PVC et sa propre base CouchDB vide (Lab 4), il ne s'agit donc pas d'une solution de secours. Avec `max_instance_count = 1`, le module **ignore le PDB** bien que `enable_pod_disruption_budget = true`, car un budget sur un seul pod interdirait toute évacuation (bloquant les mises à niveau de nœuds) ou ne protégerait rien. Budibase subit par conséquent une brève interruption lorsque Autopilot draine son nœud ; le pod de remplacement est planifié dans la zone de son disque et monte le même PVC.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_topology_spread = true
topology_spread_strict = false   # safe with one replica
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le modèle de pod intègre les contraintes de répartition (spread constraints), de sorte que le StatefulSet remplace son pod (les données restent sur le PVC). Il est possible que vous rencontriez l'erreur « Missing Resource Identity » du fournisseur — relancez **Update**. ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`, Groupe 9 — contraintes de répartition ; non retesté sur Budibase.* L'omission du PDB à un réplica est lue dans le code (`App_GKE/pdb.tf`) — *code uniquement*. Avec un seul pod, les contraintes n'ont rien à répartir ; elles ne comptent que si vous décidez d'en exécuter davantage.

#### Points de vigilance {#watch-out-for-7}

- `pdb_min_available` n'est lu que lorsqu'un PDB est créé, ce qui nécessite plus d'un réplica.
- Un disque persistant zonal associe le pod à la zone du disque ; la répartition topologique ne peut pas le déplacer.

#### Rétablir {#revert-7}

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Kubernetes pour Budibase. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes pour Budibase. App_GKE répercute cette sonde dans la Gateway HealthCheckPolicy, et le backend service GCP exige un 200 littéral tandis que kubelet accepte n'importe quel code 2xx/3xx. Mesuré sur l'IP du pod : / -> 301 (vers /builder), /api/health -> 404, /health -> 200, /api/system/status -> 200, /builder -> 200. Sonder / laissait la passerelle (Gateway) renvoyer indéfiniment 503 derrière un pod Ready. /builder est préféré délibérément au point de terminaison dédié /health : le serveur nginx intégré relaie /health et /api/system/* au WORKER sur 127.0.0.1:4002, tandis que /, /builder et /app — tout le trafic utilisateur réel — vont au SERVER sur 127.0.0.1:4001. Une vérification sur /health renverrait donc 200 depuis un worker vivant même si le serveur était mort, et la passerelle continuerait d'acheminer les utilisateurs vers un pod incapable de servir une page. La vérification de santé doit solliciter l'amont que les requêtes réelles atteignent. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Quels champs de sonde sont actifs sur ce module.** Les sondes de Budibase proviennent de `startup_probe` et `liveness_probe`, que la configuration de l'application Budibase transmet au socle. `liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness), et la passerelle `HealthCheckPolicy` le répercute. `startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle ne les lit pas tant que la configuration de l'application fournit des sondes ; les modifier se solde donc par un apply vert sans rien changer sur le pod. La configuration de Budibase définit également un `readiness_probe` que personne ne lit. Les valeurs par défaut :

- `startup_probe` — **HTTP** `GET /`, délai initial de 60 s, délai d'expiration (timeout) de 10 s, toutes les 15 s, 30 échecs autorisés (environ 8 minutes). `/` répond 301, que kubelet accepte.
- `liveness_probe` — **HTTP** `GET /builder`, délai initial de 60 s, délai d'expiration (timeout) de 5 s, toutes les 30 s, 3 échecs. `/builder` renvoie un 200 littéral depuis le processus **server** de Budibase, ce dont la vérification de santé de la passerelle a besoin.

Ajoutez la surveillance :

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/builder"    # the server process; a literal 200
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

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /builder, initialDelaySeconds 60, timeoutSeconds 5, periodSeconds 30, failureThreshold 3
# startup:            httpGet /,        initialDelaySeconds 60, periodSeconds 15, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /builder

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /builder   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions. *La sonde `/builder` et la vérification de santé de la passerelle ont été vérifiées sur Budibase dans la version de référence (baseline) du 11-09-2026 ; le test de disponibilité et la règle d'alerte sur `App_GKE` (Groupe 10).*

#### Pour aller plus loin {#explore-further-7}

- Remplacez `health_check_config.path` par `/nope` et lancez un apply : les sondes du pod ne changent pas — relisez-les comme décrit ci-dessus. Il s'agit du champ inerte, ainsi démontré.
- Comparez `/health` et `/builder` au niveau du pod : les deux renvoient 200, mais `/health` fait l'objet d'un proxy vers le worker sur le port 4002 et `/builder` vers le serveur sur le port 4001. Une vérification sur `/health` resterait verte alors que le serveur serait arrêté.
- Provoquez intentionnellement une panne de la sonde de vivacité (`liveness_probe.path = "/nope"`) : Budibase renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre une augmentation des redémarrages. Rétablissez la situation sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la passerelle (qui exige un 200 littéral). Le chemin `/` de Budibase renvoie 301 — c'est exactement le défaut corrigé lors de la série de référence — ne configurez donc jamais `liveness_probe.path = "/"`.
- `/api/health` n'existe pas sur Budibase (404).

#### Rétablir {#revert-8}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (Budibase n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire (sibling) `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs y s'achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou auxiliaires déployés aux côtés de Budibase. La suppression d'une entrée dotée d'un volume persistant (persistent_volume) entraîne la suppression de ce disque et de ses données. |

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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- node -e \
  "fetch(process.env.NGINX_URL).then(r => console.log(r.status))"
# 200
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Budibase.* L'ajout de `additional_services` modifie le modèle de pod, ce qui entraîne le remplacement du pod Budibase ; ses données restent sur le PVC.

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Budibase n'a **aucun job d'initialisation par défaut**, il n'y a donc rien à reformuler ; les jobs s'exécutent dans leurs propres pods et ne peuvent atteindre CouchDB à l'intérieur du pod Budibase que par l'intermédiaire de ses points de terminaison HTTP.
- Budibase ignore `NGINX_URL` ; le service auxiliaire sert uniquement à illustrer l'URL injectée. L'appel `node -e` suppose que le Node.js de l'image dispose de `fetch` (Node 18+) — *non vérifié sur cette image*.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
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
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée des déclencheurs — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module mais **n'est pas transmis** par `Budibase_GKE/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW` : chaque image s'exécute) s'applique quelle que soit votre configuration.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Budibase.*

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Budibase est déjà construit à partir d'un Dockerfile (le wrapper d'une ligne dans la configuration Budibase), si bien qu'un dépôt contenant ce Dockerfile suffit pour qu'un déclencheur le compile ; chaque build remplace le pod et met à niveau les données sur `/data`. Avec un dépôt et un jeton (token), vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.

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

> **Objectif :** Monter le partage NFS partagé, prouver que les fichiers qui y sont écrits survivent au remplacement d'un pod, et comprendre pourquoi Budibase n'y écrit jamais lui-même.

**Vous allez :** activer le NFS sur un nouveau chemin · écrire, redémarrer, lire · confirmer que les données propres à Budibase restent sur `/data` · désactiver à nouveau le NFS.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes Budibase. VALEUR PAR DÉFAUT : FALSE — l'image tout-en-un de budibase/budibase conserve TOUT l'état sous /data, ce que stateful_pvc_enabled couvre déjà avec un vrai périphérique bloc. Mesuré en conditions réelles avec enable_nfs = true : le partage s'est monté correctement sur /opt/budibase/storage (nfs4, 9,8 Go) et contenait ZÉRO fichier, tandis que /data contenait 1 693 fichiers / 49 Mo — MinIO s'exécute en tant que 'minio server /data/minio' et la configuration effective de CouchDB est database_dir = /data/couch/dbs. Aucune variable d'environnement ne fait référence à /opt/budibase/storage. Vérifié par rapport à la règle selon laquelle un partage vide peut tout de même jouer un rôle critique lorsque la VM NFS héberge également Redis : ce n'est PAS le cas ici — REDIS_HOST n'est pas défini et redis-server s'exécute dans le pod sur le port 6379, donc rien ne dépend de la VM NFS. Le module équivalent CloudRun a déjà cette valeur par défaut à false. |
| `nfs_mount_path` | `"/opt/budibase/storage"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex. '/opt/budibase/storage') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

(`job_active_deadline_seconds` est déclaré sur ce module mais n'est pas transmis par
`Budibase_GKE/main.tf`, de sorte que le délai d'expiration du job par défaut du socle s'applique, quelle que soit la valeur définie.)

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et le StatefulSet remplace son pod (le PVC est conservé). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Budibase does not write here: the share holds only your marker; its data is still on /data
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; du -sh /data'
# NFS is not carrying Redis for Budibase: REDIS_HOST stays empty (Redis is bundled in the pod)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, groupe 13 — montage déplacé et écriture-redémarrage-lecture avérés ; non re-exécuté sur Budibase.* *Le fait que le partage Budibase par défaut (`/opt/budibase/storage`) ne contienne aucun fichier tandis que `/data` contient l'ensemble des données, et que `REDIS_HOST` ne soit pas défini, a été mesuré sur Budibase lors de la base de référence du 2026-09-11 ; c'est pourquoi `enable_nfs` a désormais pour valeur par défaut `false`.*

#### Pour aller plus loin {#explore-further-10}

- Définir `enable_redis = true` tout en définissant `enable_nfs = false` et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est indispensable (load-bearing), même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou pointé ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Pour Budibase, il s'agit de `/data`, qui doit se trouver sur le disque bloc (lab 7) : CouchDB et MinIO ne doivent pas s'exécuter sur NFS. Un montage au mauvais chemin donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture-redémarrage-lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/opt/budibase/storage"
nfs_volume_name             = "nfs-data-volume"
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
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **No** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **No** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **No** | Si défini sur true, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (par ex., 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. (par ex., 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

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
  # writable by the user that writes to it — read it first (see below)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Avant d'appliquer, lisez l'utilisateur sous lequel l'écriture de test s'exécutera et remplacez `<uid>` / `<gid>` par ses valeurs : `kubectl exec -n "$NS" "$WL" -c "$APP" -- id`. Non vérifié pour cette image.

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE`, groupe 14 (en tant qu'uid 999) ; non re-exécuté sur Budibase.*

La liste `storage_buckets` ci-dessus **remplace** l'entrée de bucket `data` par défaut ; réaffirmez `{ name_suffix = "data" }` si vous souhaitez la conserver. Le propre bucket `storage` de la configuration de Budibase est ajouté séparément et est conservé. Budibase ne lit jamais `/srv/gcs` : **ne montez pas de bucket sur `/data`** — CouchDB et MinIO ont besoin du disque bloc, et GCS Fuse ne fournit aucun verrouillage de fichier.

#### Pour aller plus loin {#explore-further-11}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Le montage appartiendra alors à root et un processus non-root obtiendra généralement `Permission denied` — le pilote GKE Fuse ne configure pas par défaut un propriétaire inscriptible pour les utilisateurs non-root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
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
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Lire exactement quelles variables Redis le module injecte, avec et sans mot de passe, et pourquoi Budibase conserve son propre Redis groupé.

**Vous allez :** modifier le port Redis · définir `redis_auth` et observer la disparition de `REDIS_URL` ainsi que l'apparition de `REDIS_AUTH` en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** Redis est **désactivé** par défaut pour Budibase et doit le rester ; n'exécutez ce lab que pour lire les variables et revenez en arrière immédiatement. **Remarque :** avec `enable_nfs = false` (la valeur par défaut de Budibase) et sans `redis_host`, `enable_redis = true` est refusé lors du plan, car l'hôte Redis par défaut est le serveur NFS — définissez `enable_nfs = true` (lab 13) pour la durée du lab.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis. Budibase intègre son propre Redis interne dans l'image tout-en-un et n'utilise pas ce paramètre ; laissez-le à false. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_nfs   = true                        # the default Redis host is the NFS server
enable_redis = true                        # off by default for Budibase
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicite est mis à jour et le pod est redémarré (rolling). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Avec `enable_redis = true` et sans mot de passe, `REDIS_URL=redis://<nfs-ip>:<port>` est présent et `REDIS_AUTH` est absent ; la base de référence Budibase ne comporte aucun de ces éléments. *Vérifié sur `App_GKE`, groupe 15 ; non re-exécuté sur Budibase.*

**Budibase l'utilise-t-il ?** Budibase exécute son propre `redis-server` à l'intérieur du pod, protégé par le
généré `REDIS_PASSWORD`, et ses services le trouvent via leurs propres paramètres. Le fait que les
variables `REDIS_URL` / `REDIS_HOST` injectées les redirigeraient vers le Redis du serveur NFS — qui ne
possède ni le mot de passe de Budibase ni ses données — n'est *pas testé*. C'est pourquoi le module
conserve `enable_redis = false`. *Le fait que `REDIS_HOST` ne soit pas défini alors que `redis-server` s'exécute dans le pod a été observé dans la base de référence du 2026-09-11.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le comportement par défaut de Budibase.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** Comprendre la configuration « sans base de données » de Budibase et les protections qui en garantissent la cohérence.

**Vous allez :** confirmer l'absence de base de données, d'utilisateur ou de proxy Cloud SQL · voir le plan refuser la rotation et le proxy · apprendre quels champs de ce groupe n'ont aucun effet sur Budibase.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Budibase intègre sa propre instance CouchDB à l'intérieur de l'image tout-en-un, il ne provisionne donc AUCUNE base de données gérée externe. |
| `application_database_name` | `"budibase"` | Oui | Nom de la base de données PostgreSQL pour Budibase. (ex. : 'budibase'). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"budibase"` | Oui | Utilisateur PostgreSQL pour Budibase. (ex. : 'budibase'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16-64. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL après le provisionnement. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par Budibase (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par Budibase. |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE. (ex. : 90) |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |

**Ce qui s'applique ici.** `database_type = "NONE"` est la valeur par défaut de Budibase et doit le rester :
le CouchDB de Budibase se trouve dans le pod, sur `/data`. Avec lui, le socle ne crée ni base de données, ni
utilisateur, ni secret de mot de passe pour l'app, ni proxy sidecar, ni job de base de données. Par conséquent,
`application_database_name`, `application_database_user` et `database_password_length` ne changent
rien ; les paires `postgres_extensions` et `mysql_plugins` n'ont pas de base de données sur laquelle agir ; les
alias `db_*_env_var_name` n'ont aucune connexion à laquelle s'associer ; et `rotation_propagation_delay_sec` est
uniquement lu lors de la rotation.

#### Étape 1 — Configurer {#step-1--configure-14}

Soumettez, un par un, chacun de ces éléments et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Chacun échoue au plan avec un message nommant `database_type` `"NONE"` ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

*Les gardes se trouvent dans la validation du socle (`App_GKE/validation.tf`) ; la configuration "sans base de données" sur GKE n'a pas été testée. L'exécution propre de Budibase (la référence du 2026-09-11) a montré un
pod `1/1` sans proxy.*

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_type`.** Un moteur Cloud SQL créerait une base de données que Budibase ne
  lit jamais, ajouterait un proxy sidecar et des jobs de base de données, et activerait la rotation et les sauvegardes pour rien.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** comprendre comment le socle sauvegarde le disque `/data` de Budibase sans base de données Cloud SQL, comment une sauvegarde est restaurée, et comment exporter également vos apps Budibase.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation des archives · effectuer une sauvegarde · prendre un snapshot du disque `/data`.
**Durée :** 15 min · **Coût :** un snapshot de disque (quelques centimes par Go et par mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron des sauvegardes automatisées (par ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde (par exemple 7). |
| `enable_backup_import` | `false` | **Non** | Restaure une sauvegarde pendant le déploiement (dans un nouveau site ; voir *Restaurer* ci-dessous). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

**Ce qui s'applique ici.** Budibase ne dispose pas de base de données Cloud SQL, le socle ne crée donc pas de CronJob `db-export`.
Un site qui conserve ses données sur son propre disque obtient à la place le CronJob `$SERVICE-files-export`,
sur `backup_schedule`. Chaque exécution prend un snapshot du disque `data-$SERVICE-0` pendant
que Budibase s'exécute, crée un disque temporaire à partir de celui-ci, permet au job `$SERVICE-files-archive` de lire ce disque
en lecture seule, puis supprime à nouveau les trois éléments. L'application en cours d'exécution n'est pas touchée. Le résultat est
`backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à
ce moment-là (`nfs_files/`) et une copie vérifiée de chaque base de données SQLite (`sqlite_copies/`).
Le CouchDB et le MinIO de Budibase conservent leurs données sous forme de fichiers sous `/data` ; l'archive conserve ces fichiers
tels qu'ils étaient au moment du snapshot, comme après une coupure de courant. Il ne s'agit pas d'un export réalisé par
CouchDB : seules les bases de données SQLite bénéficient d'une copie vérifiée.
Le compartiment (bucket) `gcs-$SERVICE-storage` est copié vers `files/` dans le compartiment des sauvegardes.
`backup_retention_days` correspond à la durée de conservation des archives par le job : une fois qu'une nouvelle archive est terminée, il
supprime celles qui sont plus anciennes que ce nombre de jours, tout en conservant toujours les trois plus récentes. Il ne s'agit pas d'une règle
de cycle de vie de bucket. `enable_backup_import` restaure une telle archive dans un **nouveau** site (voir
*Restauration* ci-dessous) ; `backup_source` doit rester `"gcs"`, `backup_file` nomme l'archive, et
`backup_format` n'est pas lu par cette restauration. **`backup_uri` est déclaré dans le formulaire de ce module mais
n'est jamais transmis au socle** — il est inerte quelle que soit la valeur saisie.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Lu à partir du code du socle (`App_GKE/files_backup.tf` et ses scripts) ; non exécuté sur Budibase. Le
guide du socle le décrit en détail : [App_GKE](../modules/App_GKE.md), Groupe 17.*

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now (not while a scheduled run is in progress) and find the archive
kubectl create job lab-files-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-files-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"                            # backup-<time>.tar.gz
```

La nouvelle rétention apparaît lors d'une exécution ultérieure : dès qu'une nouvelle archive est terminée, les archives de plus de 21
jours sont supprimées et les trois plus récentes sont conservées.

La **restauration** s'effectue dans un **nouveau** site, jamais dans celui-ci. Déployez le nouveau site avec
`deploy_application = false`, copiez l'archive (et le dossier `files/`, s'il y en a un) dans son
compartiment de sauvegardes, puis mettez-le à jour avec `deploy_application = true`, `enable_backup_import = true` et
`backup_file = "backups/backup-<time>.tar.gz"`. Le pod bénéficie d'une première étape, `files-import`, qui
s'exécute avant le démarrage de Budibase : elle décompresse l'archive sur le nouveau disque, met en place les copies vérifiées de la base de données
et recopie les compartiments. Elle ne décompresse jamais par-dessus des fichiers existants et effectue son travail une seule fois.
Uniquement à partir du compartiment des sauvegardes, et non de Google Drive. **Ne définissez pas `enable_backup_import = true` sur
ce site en cours d'exécution :** son disque contient déjà des fichiers, l'étape se solde donc par une erreur et le pod
ne démarre pas.

**Deux couches supplémentaires**, en plus de la sauvegarde planifiée :

1. **Exporter les apps** depuis le builder (menu de chaque app → export) vers un fichier sur votre poste de travail ; vous
   pouvez l'importer dans n'importe quel Budibase. *Comportement du produit Budibase, non testé ici.*
2. **Prendre un snapshot du disque** qui héberge `/data` — utilisateurs, apps, données et fichiers ensemble :

   ```bash
   PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
   DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
   ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
   gcloud compute snapshots create "budibase-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
     --source-disk-zone="$ZONE" --project="$PROJECT"
   ```

   Un snapshot d'un CouchDB en cours d'exécution est cohérent en cas de plantage, mais pas cohérent au niveau de l'application ; pour obtenir une
   copie propre, réduisez d'abord le StatefulSet à 0, puis remettez-le à 1 ensuite. *Code uniquement.*

#### Points de vigilance {#watch-out-for-15}

- Le compartiment des sauvegardes est supprimé avec le déploiement, et les sauvegardes planifiées avec lui. Copiez une
  archive ailleurs pour tout ce que vous devez conserver.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment de la génération du plan (plan-time).
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** |Exécute des scripts SQL personnalisés à partir d'un bucket GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Budibase n'en a pas — son CouchDB se trouve
dans le pod et ne gère pas le SQL.

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-16}

La dernière opération du déploiement affiche l'échec du plan, et Budibase continue de servir
(`curl -s -o /dev/null -w "%{http_code}\n" "$URL/builder"` → 200). *La garde se trouve dans
la validation du socle ; "pas de base de données" sur GKE n'a pas été testé.*

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre le répartiteur de charge global Gateway API par lequel Budibase est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le basculer vers votre propre domaine.

**Vous allez :** relire la passerelle (Gateway) déjà créée par la référence · voir sa sonde de santé refléter la sonde de vivacité de Budibase · ajouter votre propre domaine · comprendre l'impact du renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un Application Load Balancer externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["apps.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update**. Un certificat Certificate Manager pour votre domaine est ajouté à la carte de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`) et consultez le nouvel hôte une fois que le DNS est résolu. Budibase ne se voit attribuer aucun paramètre d'URL publique par ce module, il dessert donc l'hôte que vous utilisez ; connectez-vous sur l'hôte que vous comptez conserver.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /builder

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/builder"   # 200
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période. *Il a été observé sur Budibase lors de la base de référence du 2026-09-11 que la Gateway répond par 200 sur `/builder` avec `requestPath /builder` ; les domaines personnalisés et le renommage d'IP statique sont vérifiés sur `App_GKE` (Groupe 19).*

#### Pour aller plus loin {#explore-further-13}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP globale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée et le Service devient un `LoadBalancer` L4 en HTTP simple. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`. Réactivez-la ensuite. *Code uniquement sur Budibase.*
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, le retour arrière (rollback) réadresse à nouveau la passerelle (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (la valeur par défaut du socle, `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan (plan-time guards) s'activent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active Identity-Aware Proxy pour l'authentification des identités Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups auxquels l'accès est accordé via IAP. |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | Email de support affiché sur l'écran de consentement OAuth pour IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/builder` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de Budibase — IAP est une deuxième barrière, et non un remplacement des comptes Budibase. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. *Les vérifications au moment du plan ont été vérifiées sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20) ; non réexécutées sur Budibase.*

#### Pour aller plus loin {#explore-further-14}

- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.
- Les applications Budibase publiées et les webhooks utilisés par des appelants externes sont également protégés par IAP ; les appelants ne disposant pas d'une identité Google figurant sur la liste se voient refuser l'accès.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Yes | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur le backend GKE Ingress. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement : `enable_cloud_armor` ne peut pas être modifié sans redéployer). La politique est créée et associée au backend de la Gateway existant ; l'adresse ne change pas. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/builder"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the probes use "/", which Budibase itself answers with a 301 — a 301 means the WAF let it through)
```

*Vérifié sur `Odoo_GKE`, Groupe 21 — 403 XSS/SQLi après ~7 min ; non réexécuté sur Budibase.*

Les règles OWASP peuvent également bloquer des requêtes légitimes de créateurs qui contiennent du code ou du texte de type SQL (une requête, une liaison JavaScript). Si l'enregistrement dans le créateur commence à renvoyer 403, consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée.

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-15}

- Envoyer 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/builder"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- La mise en cache CDN en amont de Budibase peut renvoyer la réponse d'un utilisateur à un autre si la réponse est cacheable ; laissez le CDN désactivé à moins d'avoir vérifié les en-têtes de cache.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée. La Gateway reste, car `enable_custom_domain` est toujours `true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Yes | ID d'organisation GCP pour la règle VPC-SC Access Context Manager. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs détaillés pour tous les services GCP. |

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, Groupe 22 ; non réexécuté sur Budibase.*

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-16}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Scale** — pour Budibase, ne le faites pas : conservez `min_instance_count = max_instance_count = 1`, car chaque réplica supplémentaire est un Budibase distinct et vide sur son propre disque (Lab 4). Sur d'autres modules, vous modifieriez `min_instance_count` / `max_instance_count` et cliqueriez sur **Update** (mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que le dimensionnement est un changement de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** (mettre à jour) sur la page des détails du déploiement ; l'image conteneur wrapper est re-buildée avec Cloud Build et le StatefulSet remplace son pod (une courte interruption ; les données restent sur `/data` et sont mises à niveau sur place). Exportez d'abord vos applications (Lab 17).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs only; Budibase has none
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Vérifier ce qui utilise le disque** avant qu'il ne soit saturé (CouchDB se compacte, mais MinIO conserve chaque
   fichier téléchargé) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /data; du -sh /data/* 2>/dev/null'
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # pm2: CouchDB, MinIO, Redis, server, worker, nginx
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="budibase"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** indique l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests du socle App_GKE groupe par groupe sur un projet en direct, et ceux propres à Budibase.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **Gateway 503 alors que le pod est Ready :** testez `/builder` au niveau du pod (`kubectl port-forward`, Tâche 2). La sonde de santé de la Gateway nécessite un 200 littéral ; si quelqu'un a défini `liveness_probe.path = "/"`, la redirection 301 passe le kubelet mais échoue auprès de la Gateway — le défaut corrigé lors de la série de base de référence.
- **Les applications et les autres utilisateurs ont disparu :** le pod a démarré avec un `/data` vide — le PVC a été désactivé, redirigé ou remplacé (Lab 7). Vérifiez `kubectl get pvc -n "$NS"` et le chemin de montage avant toute autre chose.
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

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms (et avec eux le disque `/data`), les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la Gateway et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Jobs manuels (`lab-cron-manual`) | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Captures instantanées de disque que vous avez prises de `/data` | `gcloud compute snapshots list --filter="name~budibase-lab"`, puis `gcloud compute snapshots delete` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (APIs et services > Identifiants) |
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

### Remarques spécifiques à Budibase pour les tâches 3 à 6 {#budibase-specific-notes-for-tasks-36}

- **`/data` est le déploiement.** Les utilisateurs, les applications, les données et les fichiers résident tous sur le PVC `data-$SERVICE-0`. Ne désactivez jamais le PVC et ne modifiez jamais son chemin de montage sur un Budibase en cours d'exécution (Lab 7), et effectuez une capture instantanée de celui-ci avant les mises à niveau (Lab 17).
- **Ne jamais faire pivoter les identifiants internes.** `INTERNAL_API_KEY`, `JWT_SECRET`, les clés MinIO,
  `API_ENCRYPTION_KEY`, `REDIS_PASSWORD` et `COUCH_DB_PASSWORD` sont générés une seule fois
  (`secret-<tenant><hash>-budibase-…`) ; une nouvelle valeur rendrait les données de `/data` illisibles.
- **Premier administrateur.** Budibase crée `admin_email` avec le mot de passe provenant de Secret Manager lors de
  son démarrage sans utilisateur. Un mot de passe modifié ultérieurement dans Budibase n'est pas réécrit.
- **Un seul réplica.** Chaque réplica de StatefulSet possède son propre disque et son propre CouchDB (Lab 4).
- **Chemins de santé.** `/builder` atteint le processus serveur dont dépendent les utilisateurs ; `/health` et
  `/api/system/status` atteignent le worker. Utilisez `/builder` pour les sondes et les tests de disponibilité.
- **Suppression (tear-down).** La suppression du déploiement supprime l'espace de noms — et le disque `/data` avec lui —
  ainsi que les buckets (`force_destroy`) et les secrets. Exportez les applications ou faites un snapshot du disque au préalable.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ces éléments ne s'affichent jamais sur le formulaire ; la plateforme les définit. Bon nombre d'entre eux ne sont déclarés que pour refléter le socle : `Budibase_GKE/main.tf` ne les transmet pas, donc les modifier n'a aucun effet — ces lignes le signalent.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Décrit l'objectif du module. |
| `module_documentation` | see `variables.tf` | **No** | URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **No** (Non) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Dockerfile/Context pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | see `variables.tf` | Yes | Email du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Yes | Compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell. |
| `network_name` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Stratégie de sélection du cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de pods autorisés dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de Services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'une instance Cloud SQL existante. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `sql_instance_base_name` | `"app-sql"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** CIDR pour le sous-réseau GKE intégré (inline). Non référencé dans ce module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `backup_file` | `"backup.sql"` | Oui | Chemin de l'archive dans le bucket de sauvegardes pour une restauration (`backups/backup-<time>.tar.gz`). Lu lorsque `enable_backup_import = true` : `main.tf` le transmet au socle (Lab 17). |
| `explicit_secret_values` | `{}` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Valeurs sensibles brutes à injecter directement dans les Kubernetes Secrets. Non référencé dans ce module. |
| `scripts_dir` | `""` | Oui | **Non transmis ; ce wrapper transmet à la place le répertoire de scripts propre à la configuration Budibase.** Chemin vers le répertoire des scripts. Dérivé de module.budibase_app.path et transmis au module socle. |
| `elasticsearch_url` | `""` | Yes (Oui) | **Inert: declared but never read by this module or the foundation** (Inerte : déclaré mais jamais lu par ce module ou le socle) (aucune variable Elasticsearch ne parvient à Budibase). Point de terminaison (endpoint) HTTP Elasticsearch pour la recherche en texte intégral de Budibase. Définissez-le sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Yes (Oui) | **Inert: declared but never read by this module or the foundation** (Inerte : déclaré mais jamais lu par ce module ou le socle) (aucune variable Elasticsearch ne parvient à Budibase). Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à faux (false). |
| `ingress_settings` | `"all"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Paramètres d'Ingress. Non référencé — l'Ingress GKE est géré par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Paramètre d'egress VPC. Non référencé dans les modules GKE. |
| `display_name` | `"Budibase"` | Oui | **Non transmis ; le socle et la configuration Budibase reçoivent `application_display_name` (Lab 3) à la place.** Nom d'affichage explicite. Non référencé dans ce module GKE. |
| `description` | voir `variables.tf` | Oui | **Non transmis ; la description de la charge de travail provient de `application_description` (Lab 3) à la place.** Description de l'application. Non référencé dans ce module GKE. |
| `elasticsearch_password_secret` | `""` | Yes (Oui) | **Inert: declared but never read by this module or the foundation** (Inerte : déclaré mais jamais lu par ce module ou le socle) (aucune variable Elasticsearch ne parvient à Budibase). ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant que elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté en tant que ELASTICSEARCH_PASSWORD et le socle accorde à la charge de travail le rôle secretAccessor sur le SA. Laissez vide pour un cluster non authentifié. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Tag de l'image du sidecar proxy (mis en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Une seule étape est desservie par la Gateway à la fois. La valeur par défaut 'dev' est l'étape que Terraform provisionne toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est à false (par ex., 'dev', 'staging', 'prod'). |
| `job_execution_wait_timeout` | `900` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de stagner jusqu'au délai d'attente global du build. Définissez cette valeur au moins sur le temps d'exécution propre du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Substitution de sous-réseau VPC intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Substitution de plage de pods du cluster intégrée (inline). Intégré (inline) uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper : la valeur par défaut du socle s'applique.** Remplacement intégré de la plage de services du cluster. Intégré uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Oui | **Non transmis par ce wrapper : la valeur par défaut du socle s'applique.** Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut, 80 pour les applications HTTP standard. À définir pour correspondre au port natif de l'application lorsque les clients doivent s'y connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Oui | **Non transmis par ce wrapper : la valeur par défaut du socle s'applique.** Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod.reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui rend exactement le même Service que ce module rendait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper : la valeur par défaut du socle s'applique.** `/28` intégré du plan de contrôle du cluster. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | **Non transmis par ce wrapper : la valeur par défaut du socle s'applique.** Budget temps réel pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit approvisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, la valeur par défaut propre à App_GKE s'applique donc — le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionnez le pod Budibase, comprenez pourquoi il doit rester à un seul réplica, et découvrez quels paramètres d'exécution (runtime) ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isolez l'espace de noms avec une NetworkPolicy, prouvez que Budibase continue de servir via la passerelle (Gateway), et ajustez les délais d'arrêt et de déploiement (rollout) |
| Lab 7 — StatefulSet / PVC | Lisez le StatefulSet et le disque `/data` déjà présents dans le socle de base, et **prouvez** que les données de Budibase survivent au remplacement d'un pod |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Découvrez pourquoi un Budibase à réplica unique ne dispose d'aucun PodDisruptionBudget, et ajoutez des contraintes de répartition par zone |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Montez le partage NFS mutualisé, prouvez que les fichiers survivent à un redémarrage, et comprenez pourquoi Budibase n'y écrit jamais |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Redis Cache | Lisez précisément quelles variables Redis le module injecterait, et pourquoi Budibase conserve son propre Redis intégré |
| Lab 16 — Database Backend | Comprenez la configuration « sans base de données » de Budibase et les gardes-fous au moment du plan (plan-time guards) qui garantissent sa cohérence |
| Lab 17 — Backup & Maintenance | Consultez la sauvegarde planifiée du disque `/data`, définissez la durée de conservation des archives et exportez également vos applications Budibase |
| Lab 18 — Custom SQL Scripts | Découvrez pourquoi les scripts SQL personnalisés sont refusés sur Budibase, qui ne possède aucune base de données SQL |
| Lab 19 — Access & Networking | Relisez la configuration de l'équilibreur de charge Gateway API par lequel Budibase est publié par défaut, son certificat `nip.io` et sa sonde de santé, puis ajoutez votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
