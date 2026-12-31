---
title: "Homebox sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Homebox sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Homebox_GKE.md @ ce7fdd13 sha256:720f32bb568a -->

# Homebox sur GKE Autopilot — Guide de lab {#homebox-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Homebox_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le premier
déploiement et le certificat `nip.io` ; chaque lab de fonctionnalité 15 à 40 minutes ; l'ensemble du lab de bout en bout environ
9 à 10 heures.

Homebox est un système d'inventaire domestique open source : vous y enregistrez des articles, des emplacements, des étiquettes, des garanties
et des reçus, et vous y joignez des photos et des documents. Le module **Homebox on GKE Autopilot**
l'exécute en tant que Deployment Kubernetes sur le cluster GKE Autopilot partagé, à l'écoute sur le port 7745,
avec un sidecar Cloud SQL Auth Proxy connecté à Cloud SQL pour PostgreSQL 15 et, par défaut, un équilibreur de charge Gateway API
équipé d'un certificat géré par Google `nip.io` en façade. Il s'agit d'une fine surcouche. Les
éléments spécifiques à Homebox proviennent de la configuration applicative partagée de Homebox : l'image officielle préconstruite `ghcr.io/sysadminsmedia/homebox`
(mise en miroir dans Artifact Registry, aucun build) ;
`HBOX_DATABASE_DRIVER = "postgres"` (Homebox utilise sinon un fichier SQLite intégré) ; le
bucket `gcs-<service>-data` monté sur `/data` avec le pilote CSI GCS Fuse pour les photos et
les pièces jointes ; le job `db-init` qui crée le rôle et la base de données ; et un secret généré,
`HBOX_AUTH_API_KEY_PEPPER`. La surcouche GKE ajoute `HBOX_DATABASE_SSL_MODE = "disable"`
(le sidecar proxy sert du PostgreSQL en clair sur la boucle locale) et associe les variables de base de données de la plateforme
aux propres noms de Homebox (`HBOX_DATABASE_HOST`, `_PORT`, `_USERNAME`, `_PASSWORD`, `_DATABASE`).
Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du
socle App_GKE.

**Où résident les données d'état et pourquoi les règles de verrouillage de SQLite ne s'appliquent pas.** Les enregistrements de Homebox résident dans
PostgreSQL. Seules les photos et les pièces jointes atterrissent sur `/data` — le bucket GCS Fuse par défaut, ou un
disque par pod si vous basculez vers un StatefulSet (lab 7). Ce sont des écritures de fichiers complets, ce que
le stockage d'objets gère très bien ; le verrouillage par plage d'octets dont SQLite et les magasins similaires ont besoin sur le stockage réseau
ne se produit jamais. Le premier compte d'un nouveau site est créé avant que le site ne soit public.

Ce lab consiste à exploiter **le module GKE et la plateforme Google Cloud**, et non les fonctionnalités propres de Homebox. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris
  la première connexion. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (lab 4 = groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploiter, observer, dépannorer, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce
catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code
  de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Homebox avec les valeurs par défaut, vous connecter et trouver toutes les ressources créées | 45–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et étiqueter chaque ressource pour l'attribution des coûts, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, épingler la version de Homebox et comprendre quels champs d'identité sont immuables | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une connexion Google devant l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Définir les variables d'environnement et les secrets propres à Homebox, isoler l'espace de noms avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement | 30 min | Non | Aucune |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Déplacer le dossier `/data` de Homebox du bucket vers un disque par pod sur un StatefulSet et **prouver** qu'une photo survit au remplacement d'un pod | 35 min | Oui (un disque de 10 Gio par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les rolling updates continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir Homebox disponible lors des mises à niveau des nœuds avec un PodDisruptionBudget, répartir les réplicas entre les zones et exécuter vos propres scripts SQL | 30 min | Oui (un deuxième pod) | Vous préparez un bucket (scripts SQL uniquement) |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes `/api/v1/status` de Homebox (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Enchaîner vos propres jobs après le job `db-init` de Homebox, ajouter un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Activer le montage NFS partagé (dont Homebox n'a pas besoin) et prouver que les fichiers qui s'y trouvent surviennent à un redémarrage | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Ajouter un bucket et un point de montage GCS Fuse sans perdre le montage photo `/data` de Homebox, prouver qu'une photo atteint le bucket et la chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis et voir exactement quelles variables atteignent le pod — et constater que Homebox n'en lit aucune | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Consulter les alias `HBOX_DATABASE_*` dont dépend Homebox, ajouter une extension et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob de sauvegarde, exécuter une sauvegarde à la demande, voir ce qu'elle contient en plus de la base de données et identifier le fichier qu'une restauration lit réellement | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà Homebox, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Oui (équilibreur de charge global + IP, déjà présent dans la base de référence) | Domaine personnel facultatif (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et XSS ainsi que le trafic abusif (rate-limiting), et observer ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (règle Cloud Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Homebox depuis la plateforme RAD, vous connecter et localiser chaque ressource provisionnée par le module.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant l'objet Kubernetes, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable : la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installés, ainsi que l'élément `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; les éléments `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. L'élément `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- Les éléments `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et chaque lab ci-dessous les réutilisent :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="homebox"            # application_name (Group 3) — change if you chose another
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

Les éléments `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la tâche 1. La tâche 1 ajoute les éléments `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à l'élément `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la tâche 1 définit également l'élément `LB_IP` sur cette dernière.

L'image Homebox ne contient ni l'élément `curl` ni l'élément `python3`. Pour les tests HTTP depuis l'intérieur du cluster, ces labs utilisent un pod jetable `curlimages/curl` ; le conteneur BusyBox `wget` de l'application fonctionne également pour un contrôle rapide.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres mentionnés dans le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable à chaud ou non (Update-safe vs not).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ signalé comme modifiable à chaud (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule : il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, élément `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec un message d'erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en consultant la ressource déployée.** Chaque étape de vérification lit l'objet en direct : élément `kubectl get … -o jsonpath`, élément `gcloud … describe`, une variable d'environnement à l'intérieur du pod, l'élément `curl` du point de terminaison, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans modifier quoi que ce soit (ce point est signalé dans la section *Watch out for* de chaque lab). Un succès (apply vert) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (éléments `project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous procurent : un pod Homebox (1 vCPU / 512 Mio) géré par un HPA avec l'élément `max_instance_count = 1` (l'élément `min_instance_count = 0` exécute toujours un pod — le socle ne planifie jamais moins d'un pod) ; un Deployment (élément `workload_type = "Deployment"`) avec la stratégie `RollingUpdate`, aucun NFS n'étant monté ; un conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy permettant à Homebox d'accéder à PostgreSQL sur l'élément `127.0.0.1` sans TLS ; le bucket `gcs-<service>-data` monté sur l'élément `/data` via le sidecar GCS Fuse ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (élément `enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets de mot de passe de base de données et l'élément `HBOX_AUTH_API_KEY_PEPPER` dans Secret Manager ; le bucket `gcs-<service>-backups` du socle ; ainsi qu'un CronJob nocturne d'export de base de données, qui copie également le bucket `data` (Lab 17). NFS et Redis sont désactivés.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Homebox (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez l'élément `project_id` et laissez tout le reste à sa valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux (logs) en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'en est pas doté, met en miroir l'image Homebox dans Artifact Registry (aucun build n'est requis), crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager ainsi que les buckets, puis exécute les jobs ponctuels : l'élément `db-create` du socle, puis l'élément `db-init` de Homebox (rôle et base de données). Enfin, elle crée le Deployment et la Gateway. Homebox crée ses propres tables lors de son premier démarrage. Un premier déploiement prend généralement entre **20 et 35 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que les éléments `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et recherchez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` dont le pod intègre les conteneurs `homebox` et `cloud-sql-proxy` ainsi que le sidecar GCS Fuse à l'état Ready (3/3 lors du cycle de test), un job `…-db-init` terminé, un CronJob `…-db-export` et une Gateway `${PREFIX}-gateway`. La Gateway constitue l'unique point d'entrée public : lorsqu'elle est active, le service Homebox est créé sous la forme `ClusterIP` bien que l'élément `service_type` ait pour valeur par défaut `LoadBalancer`. Une Gateway fraîchement créée peut renvoyer les codes `404`/`502` ou refuser le transport TLS pendant 5 à 15 minutes après avoir affiché l'état `PROGRAMMED`, et le certificat `nip.io` prend généralement de 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant d'entamer un diagnostic. Un redémarrage de pod au cours de la première minute correspond à la course au démarrage classique du proxy et ne constitue pas une anomalie.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |
| `project_id` | *(requis)* | **No** | ID du projet GCP où les ressources sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour mutualiser les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques en minuscules, sans tirets (par ex. prod, dev, t1) — la limite est imposée par la règle des 30 caractères maximum pour l'ID du compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Vérifiez le chemin de la sonde de la même manière que kubelet et la Gateway l'appellent.** La sonde de vivacité (qui
   devient également le test de disponibilité de la Gateway) est `/api/v1/status`, un point de terminaison public. La Gateway a besoin
   d'un **200 littéral** à cet endroit, interrogez donc d'abord le pod directement, puis via la Gateway :

   ```bash
   POD_IP=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}')
   kubectl run hb-probe -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
     curl -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:7745/api/v1/status"     # 200
   curl -s "$URL/api/v1/status"; echo                                                 # JSON with the version
   ```

   *Dans l'enregistrement du 11-09-2026, `/api/v1/status` a renvoyé la version `v0.26.2` sur un L4 `LoadBalancer` ;
   le chemin de la Gateway n'a pas été mesuré.* Si la Gateway répond **503** alors que le pod est Ready, lisez
   le lab 10.

2. **Connectez-vous** avec l'adresse `admin@example.com` à l'aide du mot de passe généré, puis modifiez-le :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~homebox.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les personnes non invitées ne peuvent pas créer de compte. Il est toujours possible de rejoindre l'application via un lien d'invitation.

3. **Vérifiez comment Homebox accède à sa base de données et où vont les photos.**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'echo DRIVER=$HBOX_DATABASE_DRIVER HOST=$HBOX_DATABASE_HOST PORT=$HBOX_DATABASE_PORT SSL=$HBOX_DATABASE_SSL_MODE DB=$HBOX_DATABASE_DATABASE'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'mount | grep " /data "'
   ```

   Attendez-vous à `DRIVER=postgres`, `HOST=127.0.0.1` (le sidecar proxy), `SSL=disable`, ainsi qu'à une base de données
   portant le nom du service ; `/data` est un montage `fuse` du bucket `data`.

4. **Prouvez qu'une photo atteint le bucket.** Créez un emplacement et un élément, joignez une photo, puis :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-data/" | tail -5
   ```

   La pièce jointe apparaît sous forme d'objet. *Non exécuté dans les enregistrements réutilisés.*

5. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # the DB password plus secret-<tenant-prefix>-homebox-api-key-pepper
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # gcs-$SERVICE-data and gcs-$SERVICE-backups
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne faites pas pivoter `HBOX_AUTH_API_KEY_PEPPER`.** Homebox y associe les clés API stockées ; une nouvelle
   valeur invalide chaque clé déjà émise.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs auxquels l'accès au projet et aux alertes de surveillance doit être accordé. |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module (par ex., &#123; environment = "dev", team = "platform" }). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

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
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/v1/status" >/dev/null; done`) pour observer l'évolution des graphiques de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes Google Cloud. Il ne crée aucun compte Homebox ; l'accès à l'application est contrôlé par IAP (lab 5) et par la propre authentification de Homebox.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La suppression (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et identifier quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est fixe · épingler `application_version` à une version de Homebox.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le `support_users` du lab 2 permet d'afficher le tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"homebox"` | **No** | Identifiant interne de l'application (par ex., 'homebox', 'homebox-analytics'). |
| `application_display_name` | `"Homebox"` | Yes | Nom lisible par l'homme pour l'application (par ex., 'Homebox', 'Homebox Analytics'). |
| `application_description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application (par ex., 'Homebox on GKE'). |
| `application_version` | `"latest"` | Yes | Tag de version appliqué à l'image conteneur (par ex., 'latest', '2.1.0'). Homebox publie un véritable tag 'latest'. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Homebox"                       # shows up in the dashboard title
application_description  = "Homebox lab deployment"            # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour en place ; aucune modification de la charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Le nom d'affichage n'est pas transmis à Homebox lui-même ; l'interface web de Homebox reste inchangée.

#### Pour aller plus loin {#explore-further-1}

- **Épinglage de version :** définissez `application_version = "<a Homebox release tag>"` (un tag publié pour `ghcr.io/sysadminsmedia/homebox` ; la valeur par défaut est `latest`). Il n'y a pas de build : l'image est mise en miroir et le pod effectue un redémarrage (roll). Confirmez avec `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'` et `curl -s "$URL/api/v1/status"`, qui indique la version en cours d'exécution. *Livraison précompilée vérifiée sur Homepage (exécution représentative du 18-11-2026).*

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés
  dans chaque nom de ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données, un nouveau bucket et de nouveaux secrets, tout en rendant les anciens orphelins (photos comprises).
- Homebox migre son schéma au démarrage, une nouvelle version modifie donc la base de données. Effectuez d'abord une
  sauvegarde (lab 17) ainsi qu'une copie du bucket `data` ; un retour à une version antérieure n'est pas
  garanti de fonctionner.
- Le socle utilise `RollingUpdate`, de sorte que le nouveau pod démarre avant que l'ancien ne s'arrête ; les deux partagent brièvement
  la base de données et le bucket.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Homebox"
application_description  = "<the module default from variables.tf>"
application_version      = "latest"     # or keep your pinned tag
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de pods exécutés et leur taille, choisir entre autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres de runtime sont appliqués uniquement lors de la création de la charge de travail.

**Vous allez :** augmenter les seuils minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur et de mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | `custom` ajoute le script de démarrage qui crée le premier compte d'un nouveau site. `prebuilt` exécute l'image officielle sans ce script : n'importe qui peut alors s'inscrire. |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods. Définit le champ HPA minReplicas. (ex. : 1, 2) |
| `max_instance_count` | `1` | Oui | Nombre maximal autorisé de réplicas de pods. Définit le champ HPA maxReplicas. (ex. : 10, 20) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `7745` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Homebox utilise 7745 par défaut. |
| `container_resources` | voir `variables.tf` | Oui | Limites CPU/mémoire pour le conteneur Homebox. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Dockerfile / Contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur de son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de débit des registres. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un conteneur secondaire (sidecar) Cloud SQL Auth Proxy dans le pod GKE pour des connexions sécurisées par socket Unix à Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix de Cloud SQL Auth Proxy est monté. (ex. : '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **Non** | Type de contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour les charges de travail sans état (par défaut pour Homebox). |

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

**Update**. Le HPA est mis à jour sur place et dimensionne le Deployment à 2 pods en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au plan avec *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` indique `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image pré-construite :** ce module exécute déjà l'image pré-construite de Homebox
  (`container_image_source = "prebuilt"`) ; laissez `container_image` vide pour l'utiliser au tag
  `application_version`. `container_build_config` n'est utilisé qu'avec `custom`, et la configuration
  de Homebox n'embarque aucun Dockerfile, ne basculez donc pas vers `custom`. *Distribution pré-construite vérifiée sur
  la page d'accueil (exécution représentative du 18-11-2026).*

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucune modification.
- Sur Autopilot, vous payez pour les **requêtes**. Ne pas définir de requêtes les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- Plusieurs pods Homebox partagent la base de données et le compartiment `data`, de sorte que deux réplicas sont sûrs en
  principe ; cela n'a pas été testé sur ce module. Sur un StatefulSet (Lab 7), chaque pod obtient son **propre**
  disque, les photos se répartiraient donc entre les pods — conservez un seul réplica dans ce cas.
- `container_port` doit rester `7745`, là où Homebox écoute.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA repromptement à un seul pod.

#### Also in this group — `workload_type` {#also-in-this-group--workload_type}

`workload_type` choisit le contrôleur Kubernetes : `"Deployment"` (valeur par défaut du module — un compartiment
`/data` partagé pour chaque pod) ou `"StatefulSet"` (un disque par pod, Lab 7). Ce paramètre n'est pas sécurisé pour les mises à jour :
le modifier supprime la charge de travail et crée l'autre type. Laissez-le sur `"Deployment"` ici ; le Lab 7
le définit conjointement avec `stateful_pvc_enabled`, car définir le disque sans lui entraîne l'échec du plan.

---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objectif :** exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création par programmation est dépréciée) ; la Gateway active (`enable_custom_domain = true`, ce qui correspond à la valeur par défaut de ce module) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les protections de l'étape 2 (plan-time) se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Homebox. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | Adresse e-mail de support affichée sur l'écran de consentement IAP. Requise lorsque enable_iap est défini sur true. Non affichée dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** : configurez-le (type *Internal* si votre projet est dans une organisation, sinon *External*), avec votre adresse e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en y substituant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et effectuez une **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion de Homebox. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par l'IAP.

#### Pour aller plus loin {#explore-further-3}

- L'IAP se place en amont de tout, y compris de l'API de Homebox. Les applications mobiles et les scripts de Homebox utilisant des clés d'API Homebox ne possèdent pas d'identité Google et reçoivent donc la redirection IAP au lieu d'une réponse.
- Essayez `enable_cdn = true` avec l'IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-3}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé en tant que `ClusterIP`, de sorte qu'il n'y a pas de deuxième adresse (voir le Lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-3}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` à `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** attribuer à Homebox ses propres paramètres et secrets, isoler son namespace avec une NetworkPolicy, et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin du load balancer.

**Vous allez :** désactiver l'inscription · activer la segmentation réseau ; vérifier que Homebox accède toujours à Cloud SQL et au bucket, et que le chemin Internet fonctionne toujours ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution. À utiliser pour la configuration non sensible de Homebox (par ex., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes dans lequel la charge de travail Homebox est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. (par ex., 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Oui | Affinité de session du Service Kubernetes. Utilisez 'None' pour le mode sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Oui | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Injecte des proxies sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Oui | Secondes pendant lesquelles Kubernetes attend que le pod se termine avant de le supprimer de force. (par ex., 30) |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes à attendre que le déploiement GKE atteigne un état sain avant de signaler un échec. (par ex., 600) |
| `network_tags` | `[]` | Oui | Tags réseau GCE appliqués aux nœuds GKE du cluster. Utilisés pour les règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique les règles NetworkPolicy Kubernetes pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-3}

**Environnement et secrets dans ce groupe.** `environment_variables` et
`secret_environment_variables` déterminent la configuration de Homebox — ses paramètres sont des
variables d'environnement `HBOX_*`. Les propres valeurs du module (`HBOX_DATABASE_DRIVER`, `HBOX_DATABASE_SSL_MODE`
et les alias `HBOX_DATABASE_*`) sont définies pour vous ; ne les remplacez pas. Avec
`protect_sensitive_environment_variables = true` (la valeur par défaut), une valeur simple dont le nom se termine par
`PASSWORD`, `SECRET`, `TOKEN`, `API_KEY` et similaires est déplacée dans le Secret Kubernetes
`<PREFIX>-explicit-secrets`. `secret_rotation_period` définit le rappel de rotation sur les
secrets du module, et `secret_propagation_delay` correspond au temps d'attente de l'apply après la création d'un secret.
`network_tags` n'est appliqué à aucun élément de ce module ; laissez-le vide.

```hcl
registration                     = "closed"   # also on a site from an older module version
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce et nouvelle variable), ce qui entraîne la mise à jour (roll) de Homebox. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The LB path still works, and the new setting reached the pod
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/status"                       # 200
kubectl logs -n "$NS" "$WL" -c "$APP" | grep first-account   # registration is closed.
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

Connectez-vous ensuite et ouvrez un élément avec une photo : la page lit la base de données via le proxy et la photo via le montage GCS Fuse. Le lien **Register** ne crée plus de comptes.

```bash
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du load balancer et des sondes de santé de Google, le DNS, l'adresse IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre Homebox directement — cela devrait expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/v1/status`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible la véritable adresse IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas update-safe : les modifier déplace
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous les épinglez un jour, épinglez-les aux
  valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` **est** transmis à la foundation par ce wrapper, bien que sa description indique "Not referenced". Avec NFS désactivé, la valeur déduite est `RollingUpdate` ; définissez `"Recreate"` si vous souhaitez que l'ancien pod soit arrêté avant le démarrage du nouveau. Vérifiez avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`. *Code uniquement sur ce module.*
- La règle Google-APIs de la NetworkPolicy est ce qui permet au sidecar GCS Fuse d'atteindre le bucket. Si les photos s'arrêtent de charger alors que la segmentation est activée, lisez les logs du sidecar (`kubectl logs -n "$NS" <pod> -c gke-gcsfuse-sidecar`).
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente entraîne l'échec de l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`, `session_affinity = "None"`. Remettez `registration` à `auto`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** déplacer le dossier `/data` de Homebox du bucket partagé vers un disque bloc par pod sur un StatefulSet, et prouver qu'une photo survit au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un disque HDD de 10 Go sur `/data` · voir le point de montage du bucket et son sidecar disparaître · importer une photo, supprimer le pod, et retrouver la photo.
**Durée :** 35 min · **Coût :** un disque persistant HDD de 10 Go par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job de sauvegarde automatisée de la base de données. Laissez vide pour désactiver. (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles PersistentVolumeClaim dans la spécification du StatefulSet. Non nécessaire pour Homebox (sans état). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est à true. (par ex., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. (par ex., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. (par ex., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) parallèlement au StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par ex., 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définir à 0 pour laisser fsGroup non défini. |

**`/data` n'a qu'un seul propriétaire.** Par défaut, la configuration de Homebox monte le bucket `data`
sur `/data`. `stateful_pvc_mount_path` a également pour valeur par défaut `/data`, de sorte que le module supprime le montage du bucket
dès que `stateful_pvc_enabled = true`. Avant cette protection, le plan passait mais l'apply échouait avec
l'erreur `mountPath: Invalid value: "/data": must be unique` (enregistrement du 11-09-2026). **Les photos déjà présentes dans le
bucket ne sont pas copiées sur le disque** : après le basculement, Homebox affiche des éléments dont il ne peut pas
trouver les photos. Copiez-les d'abord (voir *Explore further*), ou effectuez ce lab sur un nouveau déploiement. Le
bucket en lui-même est conservé.

`backup_schedule` et `backup_retention_days` se trouvent également dans ce groupe ; elles contrôlent la sauvegarde
et sont traitées dans le Lab 17. Le disque ne contient pas la base de données. Une fois le disque en place, la sauvegarde change :
le CronJob `$SERVICE-files-export` prend le relais sur la planification, sauvegarde d'abord la base de données puis
archive un instantané de ce disque, et `$SERVICE-db-export` est suspendu (Lab 17). Cela nécessite un disque
capable de prendre un instantané : la classe HDD propre à GKE `standard` ne le peut pas, ce lab utilise donc `rad-hdd-rwo`, une
classe HDD créée par la foundation (`standard-rwo` et `premium-rwo`, en SSD, le peuvent également).

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
workload_type                  = "StatefulSet"   # required: the module default is "Deployment"
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"         # where Homebox writes photos; replaces the bucket mount
stateful_pvc_storage_class     = "rad-hdd-rwo"   # HDD that can take the backup's snapshot; keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0               # Homebox runs as root, so no fsGroup is needed
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une brève interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS"            # 2/2: the GCS Fuse sidecar is gone
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data   # a real block device (ext4), not fuse

# Persistence: upload a photo to an item in the web UI, then replace the pod
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -R /data | tail -5'   # the new attachment
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -R /data | tail -5'   # still there
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/status"   # 200: still serving
```

Rechargez l'élément : la photo s'affiche toujours. *Dans l'enregistrement du 11-09-2026, le pod fonctionnait en 2/2 avec un
disque de 10 Go lié monté sur `/data` au format ext4 et un seul point de montage à cet endroit ; l'importation d'une photo n'a pas
été testée. Cet enregistrement utilisait la classe `standard` et est antérieur à la sauvegarde de disque ; `rad-hdd-rwo` et
la sauvegarde du disque n'ont pas été exécutés sur Homebox.*

#### Pour aller plus loin {#explore-further-5}

- **Copier les photos existantes sur le disque.** Le StatefulSet étant en cours d'exécution, diffusez le contenu du
  bucket dans le pod : `gcloud storage cp -r "gs://gcs-$SERVICE-data/*" ./hb-data/` puis
  `kubectl cp ./hb-data/. "$NS/$SERVICE-0:/data" -c "$APP"`. Inversez la direction avant de revenir en arrière.
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue avant
  que quoi que ce soit ne soit modifié.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` obtient son **propre** disque
  `data-$SERVICE-1`, de sorte qu'une photo importée via un pod est absente sur l'autre. Le stockage par pod n'est
  pas un stockage partagé ; conservez un seul réplica sur un StatefulSet.

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` est applicable uniquement lors de la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert et ne change rien.
- La description de `stateful_pvc_enabled` indique qu'il "n'est pas nécessaire pour Homebox (sans état)". Homebox n'est pas sans état — ses photos résident sur `/data` — mais le montage du bucket les rend déjà durables, de sorte que le disque relève d'un choix, et non d'une exigence.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bug du fournisseur). Le changement a généralement bien eu lieu : exécutez **Update** à nouveau sans modification ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`) et le montage du bucket
revient sur `/data`. **Les photos importées pendant que le disque était utilisé se trouvent sur le disque, et non dans le
bucket** : copiez-les (`kubectl cp "$NS/$SERVICE-0:/data" ./hb-data -c "$APP"`, puis
`gcloud storage cp -r ./hb-data/* "gs://gcs-$SERVICE-data/"`) **avant** de faire le retour arrière (revert). **Les PVC ne sont
pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements normaux.

**Vous allez :** créer une ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à celle-ci · constater que le plan rejete une valeur mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Crée un objet ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Yes | Total des requêtes de CPU autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas définir de quota (par ex. '4', '4000m'). |
| `quota_cpu_limits` | `""` | Yes | Total des limites de CPU autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas définir de quota (par ex. '8', '8000m'). |
| `quota_memory_requests` | `""` | Yes | Total des requêtes de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par ex. '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total des limites de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par ex. '8Gi', '16384Mi'). |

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

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique que le ou les pods en cours d'exécution — l'application ainsi que le sidecar proxy — se trouvent largement en dessous de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant toute modification.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de débordement est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir Homebox accessible malgré les perturbations volontaires telles que les mises à niveau des nœuds Autopilot, répartir les réplica entre les domaines de panne et exécuter vos propres scripts SQL sur sa base de données.

**Vous allez :** exécuter deux réplica avec un PDB autorisant exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les visualiser sur le spec du pod · découvrir quels valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root. |
| `enable_pod_disruption_budget` | `true` | Yes | Crée un objet PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre ou pourcentage minimal de pods qui doivent rester disponibles lors de perturbations volontaires (par ex. '1', '50%'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des contraintes TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsqu'il est défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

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

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un rollout) et le HPA effectue un scale à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), il est possible que vous rencontriez l'erreur du fournisseur « Missing Resource Identity » — réexécutez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica est arrondi à l'entier supérieur (soit un), ce qui signifie qu'un pod unique ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplica bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplica est généralement planifié sans problème sur Autopilot ; avec plus de réplica que de zones, surveillez la présence d'événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplica bloque chaque drain et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module omet le PDB lorsque `max_instance_count` est égal à 1.
- Deux réplica nécessitent le stockage `/data` par défaut basé sur un bucket. Sur un StatefulSet (Lab 7), chaque réplica dispose de son propre disque.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 0
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

#### Also in this group — custom SQL scripts {#also-in-this-group--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path` et
`custom_sql_scripts_use_root` exécutent chaque fichier `.sql` situé sous un préfixe de bucket sur la base de données
Homebox, dans l'ordre alphabétique, sous forme de Job. Utilisez votre propre table ; les migrations de Homebox gèrent son propre schéma. N'utilisez pas
`gcs-$SERVICE-data`, qui héberge les photos de Homebox.

```bash
export SQL_BUCKET="$SERVICE-lab-sql"
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION"
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<service>-lab-sql"   # the real name, $SERVICE expanded
custom_sql_scripts_path     = "sqlscripts/"
custom_sql_scripts_use_root = false                 # run as the Homebox database user
```

```bash
kubectl get jobs -n "$NS" | grep -i sql
kubectl logs -n "$NS" job/"$(kubectl get jobs -n "$NS" -o name | grep -i sql | head -1 | cut -d/ -f2)" --all-containers | tail -20
# CREATE TABLE then INSERT 0 1, in that order
```

*Vérifié sur `Odoo_GKE`, qui fait appel au même
code de socle ; cette étape n'a pas été réexécutée sur ce module.* Rétablissez la configuration avec
`enable_custom_sql_scripts = false` et supprimez le bucket (`gcloud storage rm -r "gs://$SQL_BUCKET"`) ;
la table `lab_order` est conservée et reste inoffensive.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand Homebox est démarré, vivant et prêt (ce qui pilote également la vérification de santé de la Gateway), et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** définir les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). Homebox expose /health pour les vérifications de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs sur ce module.** Contrairement à la plupart des modules GKE, Homebox_GKE transmet
`startup_probe_config` et `health_check_config` à la configuration de Homebox en tant que sondes de démarrage et de vivacité,
donc **ce sont ces deux-là qui sont actives** ici. `health_check_config` pilote les sondes de
vivacité *et* de disponibilité (readiness) de kubelet et, comme le socle la reflète dans la
`HealthCheckPolicy` de la Gateway, la vérification de santé du répartiteur de charge également — laquelle requiert un **200 littéral**. Toutes deux
valent par défaut `/api/v1/status` sur le port 7745 (démarrage : délai de 30 s, toutes les 10 s, jusqu'à 30 échecs ;
vivacité : délai de 30 s, toutes les 30 s, 3 échecs). `/api/v1/status` est public et renvoyait le statut JSON de Homebox lors du test effectué ; sa réponse à travers la Gateway n'a pas été mesurée. Les exemples des descriptions
mentionnent `/health` ; le chemin de Homebox est `/api/v1/status`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/status"
  initial_delay_seconds = 10
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 30      # up to ~5 min for a first start that creates the schema
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/status"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/status"     # the module default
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

**Mise à jour (Update)**. Le modèle de pod change (un déploiement progressif / rollout), un test de disponibilité et une règle d'alerte sont créés. ~5-8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /api/v1/status, initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            path /api/v1/status, initialDelaySeconds 10, timeoutSeconds 5, periodSeconds 10, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/v1/status

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/status   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Interrompre intentionnellement la sonde de vivacité (`health_check_config.path = "/nope"`) : kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, `kubectl get pods` montre une augmentation des redémarrages, et la Gateway commence à renvoyer des 503. Rétablissez la situation sans tarder.
- `uptime_check_config` est signalé comme non sécurisé pour les mises à jour (not update-safe) : sa modification remplace le test au lieu de le modifier.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'end-point dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé, ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde renvoyant 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la Gateway (qui requiert un 200 littéral). La racine de l'interface web de Homebox n'est pas un chemin de sonde sûr pour cette raison ; conservez `/api/v1/status`.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'est d'aucune utilité ; la réponse HTTP à travers la Gateway constitue le signal.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
health_check_config  = { enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/api/v1/status" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** enchaîner vos propres jobs après le job `db-init` de Homebox, exécuter un CronJob planifié et ajouter un service frère (sibling) que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec un remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service frère `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.

**Le propre job du module.** La configuration de Homebox fournit toujours un job, `db-init` (`postgres:15-alpine`, script
`Homebox_Common/scripts/create-db-and-user.sh`), qui crée le rôle et la base de données ; Homebox
crée ses propres tables au démarrage. Vos jobs s'exécutent en parallèle ; un job portant
le même nom le remplace. Un
chemin relatif `script_path` est résolu à partir du répertoire du socle App_GKE, d'où la présence de `../` ci-dessous.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'init. Jobs Kubernetes à exécuter avant le démarrage de l'application. Homebox initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT (COMPLETION). execute_on_apply contrôle également si Terraformattend la fin du job (wait_for_completion), et cette valeur est ici définie sur false par défaut, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, sans attendre que ce dernier réussit — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a véritablement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative (retry) bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init y s'achèvent avant que le service ne soit créé. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées. (par ex. '0 2 * * *') |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée dotée d'un volume persistant (persistent_volume) supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Homebox Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../Homebox_Common/scripts/create-db-and-user.sh"
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
    timeout_seconds  = 600
    execute_on_apply = true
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

**Mise à jour (Update)**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60'
# <!DOCTYPE html>...   (Homebox itself makes no use of NGINX_URL)
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son `args` afin que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` pousse Terraform à attendre leur **achèvement** (completion).
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous répertoriez dans `initialization_jobs` s'exécutent **en parallèle** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans changement laisse les jobs terminés tranquilles.
- Les pods frères (sibling pods) comptent pour un ResourceQuota (lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce que cette fonctionnalité fait ou ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Recommandé pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est défini sur true. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Cloud Deploy géré par Google Cloud. Nécessite que enable_cicd_trigger soit défini sur true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes Cloud Deploy. Définit le pipeline de promotion. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire avertit que ce paramètre n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez l'onglet **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms (namespace) par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestor, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail (workloads) de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé lors du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Activer le montage NFS partagé, prouver que les fichiers qu'il contient persistent après le remplacement d'un pod, et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job (Job deadline).
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. (par ex., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume pour le montage NFS. (par ex., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée. L'ID de déploiement y est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

**Homebox n'utilise pas le partage.** Ses enregistrements se trouvent dans PostgreSQL et ses photos sur `/data`. Le NFS est désactivé par défaut ; ce lab l'active uniquement pour illustrer le mécanisme. Ne pointez pas `nfs_mount_path` vers `/data` : deux volumes sur un même chemin sont refusés. Le fichier marqueur ci-dessous vous appartient.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod est modifié et, le NFS étant désormais monté, la stratégie inférée devient `Recreate`. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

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

- Définissez `enable_nfs = false` alors que `enable_redis = true` est activé et qu'aucun `redis_host` n'est présent : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs identiques pour `NFS_SERVER_IP` et `REDIS_HOST` signifient que le NFS est indispensable au fonctionnement, même si le partage est vide.
- Avec `enable_nfs = false` (valeur par défaut du module), la stratégie inférée est `RollingUpdate` — vérifiez `.spec.strategy.type` avant et après.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage à l'endroit où l'application **écrit réellement**. Un montage sur un mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez plutôt un disque par pod (Lab 7) pour ces cas d'usage.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lors de la suppression du déploiement.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** ajouter un bucket et un deuxième montage GCS Fuse sans casser le montage `/data` propre à Homebox, prouver que les écritures atteignent le bucket, et chiffrer les buckets avec une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec le versionage · le monter sur `/srv/gcs` à côté du montage `/data` de Homebox · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.

**D'où vient le bucket de Homebox.** `gcs-$SERVICE-data` et son montage `/data` sont fournis par
la configuration de Homebox, et non par `storage_buckets` (qui prend par défaut la valeur `[]` ici — la mention
« Homebox ne requiert pas de stockage de fichiers » dans sa description est inexacte pour ce module). Vos entrées `gcs_volumes` sont ajoutées à ce montage ; seule une entrée nommée `data` le remplace, n'utilisez donc pas ce nom.
Homebox s'exécute en tant que root, le
module monte donc `/data` avec `uid=0,gid=0`.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Homebox ne requiert pas de stockage de fichiers ; conservez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et accorde au compte de service GCS le rôle Chiffreur/dechiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas -- vérifié en conditions réelles : la définition à 7 jours a laissé la politique du dépôt à 30 jours, valeur de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas -- vérifié en conditions réelles : la définition à 7 jours a laissé la politique du dépôt à 30 jours, valeur de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [
  { # a new mount; bucket_name derived from storage_buckets entry "assets"
    name       = "assets"
    mount_path = "/srv/gcs"
    readonly   = false
    # mount_options REPLACES the defaults, so restate them; uid/gid set the owner of the
    # mounted files — 0 matches the Homebox process
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "uid=0", "gid=0", "file-mode=0664", "dir-mode=0775"]
  },
]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui fait appel au même code de Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'mount | grep -E " /data | /srv/gcs "'      # both fuse
```

Joignez ensuite une photo à un élément et confirmez qu'elle apparaît dans `gcs-$SERVICE-data` — ce qui prouve que le montage `/data` propre au module fonctionne toujours.

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Le pilote GKE Fuse n'attribue pas par défaut un propriétaire inscriptible aux utilisateurs non-root. Homebox s'exécutant en tant que root, il n'est pas concerné ; une application s'exécutant sous un autre UID nécessite cet UID dans `mount_options`.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod une fois le cache stat expiré (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **n'est pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur une foundation Services_GCP, dont le registre partagé applique sa propre politique.
- Un chemin de montage GCS ne doit pas être identique au chemin de montage du PVC (vérification au moment du plan). Le montage `/data` propre au module est supprimé automatiquement lorsque le disque du Lab 7 est activé ; ce n'est pas le cas pour une entrée personnelle sur `/data`, n'en ajoutez donc jamais.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []        # back to the module's own /data mount
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux et clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre précisément quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** activer Redis · modifier le port Redis · lire exactement ce qui est injecté.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `enable_nfs = true` (Lab 13) ou un `redis_host`, car l'hôte Redis par défaut est le serveur NFS et NFS est désactivé sur ce module.

**Homebox ne lit aucune de ces variables.** Il ne dispose d'aucun mécanisme d'intégration Redis, ce qui explique
pourquoi `enable_redis` a pour valeur par défaut `false`. `redis_auth` est une variable de câblage de plateforme sur ce module
(Annexe) et **n'est pas transmise à la foundation par ce wrapper** ; la définir n'injecte donc rien
et ne retire pas `REDIS_URL`. Ce lab se contente de lire la configuration injectée par la foundation.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Requiert un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications n'utilisant pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = IP du serveur NFS (Redis est hébergé sur la même machine virtuelle NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_nfs   = true                        # the default Redis host is the NFS server
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le pod est redémarré avec les nouvelles variables. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui fait appel au même code de Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_URL   redis://10.x.x.x:6380
```

Comparez avec la configuration de référence, où Redis est désactivé et aucune variable `REDIS_*` n'est présente. Homebox
se comporte exactement comme avant.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le paramètre adapté pour Homebox.
- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un service Redis managé.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit la construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL afin de ne pas y intégrer le mot de passe en clair.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et ne provoque d'échec qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est active, la NetworkPolicy autorise l'accès sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
enable_nfs   = false
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** voir les alias `HBOX_DATABASE_*` dont dépend Homebox, ajouter une extension et faire pivoter son mot de passe sans casser Homebox.

**Vous allez :** lire les alias et les variables qu'ils reflètent ; installer `pg_trgm` ; activer la rotation automatique et exécuter un cycle de rotation complet.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Homebox nécessite PostgreSQL ; laissez la valeur par défaut. (ex. : 'POSTGRES_15') |
| `application_database_name` | `"homebox"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : 'homebox') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles déduisent le vrai nom de la base de données à partir du seul NOM DU SERVICE (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"homebox"` | Oui | Nom de l'utilisateur de base de données créé pour l'application. (ex. : 'homebox') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles déduisent le vrai utilisateur à partir du seul NOM DU SERVICE (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERT : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données contient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application. (ex. : ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL. Ne s'applique pas à Homebox (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Ne s'applique pas à Homebox (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Temps d'attente en secondes, après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager, avant de redémarrer les pods GKE. (ex. : 90) |
| `db_host_env_var_name` | `"HBOX_DATABASE_HOST"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés de DB_HOST standard. Homebox lit son hôte Postgres depuis HBOX_DATABASE_HOST. (ex. : 'DB_HOSTNAME') |
| `db_name_env_var_name` | `"HBOX_DATABASE_DATABASE"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés de DB_NAME standard. Homebox lit son nom de base de données Postgres depuis HBOX_DATABASE_DATABASE. (ex. : 'DB_DATABASE') |
| `db_password_env_var_name` | `"HBOX_DATABASE_PASSWORD"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés de DB_PASSWORD standard. Homebox lit son mot de passe Postgres depuis HBOX_DATABASE_PASSWORD. (ex. : 'WORDPRESS_DB_PASSWORD') |
| `db_port_env_var_name` | `"HBOX_DATABASE_PORT"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés de DB_PORT standard. Homebox lit son port Postgres depuis HBOX_DATABASE_PORT. (ex. : 'DB_PORT_NUMBER') |
| `db_user_env_var_name` | `"HBOX_DATABASE_USERNAME"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés de DB_USER standard. Homebox lit son utilisateur Postgres depuis HBOX_DATABASE_USERNAME. (ex. : 'DB_USERNAME') |

**Notes spécifiques à Homebox.**

- **Les alias sont porteurs de charge.** Homebox ne lit que ses propres noms, de sorte que les cinq valeurs par défaut `db_*_env_var_name` sont `HBOX_DATABASE_HOST`, `_PORT`, `_USERNAME`, `_PASSWORD` et `_DATABASE`. **Laissez-les telles quelles** : modifier ou effacer l'une d'entre elles déconnecte Homebox de sa base de données.
- `application_database_name` et `application_database_user` sont inertes, comme le disent leurs propres descriptions : la base de données et l'utilisateur sont toujours nommés d'après le service.
- `database_type` a pour valeur par défaut `"POSTGRES_15"`. **Ne le modifiez pas** : Homebox est configuré pour PostgreSQL.
- Homebox n'a besoin d'aucune extension PostgreSQL ; `pg_trgm` ci-dessous est inoffensif et montre seulement le job d'extensions. `enable_mysql_plugins` et `mysql_plugins` ne s'appliquent pas.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]     # harmless; Homebox does not need it
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-13}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator` et le déclencheur Eventarc `<service>-pw-rot-trigger`. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Extensions: the image has no psql, so read the extensions job's log
kubectl get jobs -n "$NS" | grep -i ext
kubectl logs -n "$NS" job/"$(kubectl get jobs -n "$NS" -o name | grep -i ext | head -1 | cut -d/ -f2)" --all-containers | tail -10
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$HBOX_DATABASE_HOST $DB_NAME=$HBOX_DATABASE_DATABASE $DB_USER=$HBOX_DATABASE_USERNAME"'
# 127.0.0.1=127.0.0.1 <db>=<db> <user>=<user>
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant un cycle de rotation complet :

```bash
echo "$DB_SECRET"     # set in Prerequisites — the DB password, not the API-key pepper
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Homebox so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/status"                       # 200
```

Homebox lit `HBOX_DATABASE_PASSWORD` une seule fois, au démarrage du processus. Après le redémarrage, connectez-vous et ouvrez un élément : cela lit la base de données avec le mot de passe pivoté.

#### Pour aller plus loin {#explore-further-14}

- Surveillez les logs du pod redémarré pour détecter les erreurs de base de données avec `kubectl logs -n "$NS" "$WL" -c "$APP" | grep -i -E "database|password|connect" | head`.
- Essayez `postgres_extensions = ["not_a_real_ext"]` et lisez les logs du job d'extensions pour voir une erreur signalée clairement.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions de base de données provenant de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit relancé. La rotation (ci-dessus) est la méthode prise en charge pour modifier le mot de passe.
- `application_database_name` / `application_database_user` ne changent rien ; la base de données et l'utilisateur sont toujours nommés d'après le service (`printenv DB_NAME` indique le vrai nom).
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle au moment du plan), et Homebox aurait alors besoin de son mode SQLite, que ce module ne configure pas.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la base de données — sans danger), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide). Les champs `db_*_env_var_name` n'ont pas été modifiés.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier la sauvegarde, en lancer une à la demande, voir ce qu'elle contient en plus de la base de données et identifier le fichier lu lors d'une restauration.

**Vous allez :** modifier la planification et la rétention du CronJob de sauvegarde (paramètres du groupe 7) · lancer une sauvegarde immédiate et vérifier ce qu'elle a écrit dans le bucket de sauvegarde · voir quel fichier est lu lors d'une restauration.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare de sauvegarde d'exemple pour Homebox.

**Ce que contient une sauvegarde.** Les pièces jointes ne se trouvent pas dans PostgreSQL : elles résident dans `gcs-$SERVICE-data` ou sur le disque si vous avez suivi le lab 7.

- **De base (le bucket).** Le CronJob `$SERVICE-db-export` s'exécute selon le planning. Il écrit
  l'archive de la base de données `backups/backup-<time>.tar.gz`, puis copie les fichiers du bucket
  `data` dans `files/data/` au sein du bucket de sauvegardes (`backup_include_buckets`, activé par défaut). Cette copie
  est mise à jour à chaque exécution et n'est jamais purgée.
- **Avec le disque du lab 7.** Le site dispose alors d'une base de données SQL, de son propre disque et d'une planification unique :
  le CronJob `$SERVICE-files-export`. Chaque exécution sauvegarde d'abord la base de données (un job
  `$SERVICE-files-database`, créé à partir du modèle `db-export`), puis archive un instantané (snapshot)
  du disque. Les deux archives portent le même nom : `backups/backup-<time>.tar.gz` et
  `disk-backups/backup-<time>.tar.gz`. `$SERVICE-db-export` est conservé, suspendu ; un job créé manuellement
  à partir de celui-ci ne sauvegarde que la base de données. Un disque de la classe `standard` ne peut pas prendre d'instantané : l'archive de la base de données est créée et l'exécution se termine en échec avec l'erreur "THE DISK IS NOT IN IT".

Dans les deux cas, le job supprime ses propres archives antérieures à `backup_retention_days` une fois qu'une nouvelle est terminée et conserve les trois plus récentes ; une archive de disque est supprimée lorsque son archive de base de données correspondante a été supprimée. Tout
cela est supprimé avec le déploiement, conservez donc une copie en dehors de celui-ci, par exemple
`gcloud storage cp -r "gs://gcs-$SERVICE-data/*" "gs://<your-archive-bucket>/homebox-data/"`. Consultez
le [guide App_GKE](../modules/App_GKE.md), groupe 17. *Lu depuis le code du socle ; la sauvegarde
sur disque a été exécutée sur Vaultwarden, pas sur Homebox.*

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser à `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à importer. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde (ex. : 'sql', 'tar', 'gz', 'auto'). |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

`backup_file` est un chemin à l'intérieur de `gs://gcs-$SERVICE-backups/` (pour une sauvegarde de ce site
`backups/backup-<time>.tar.gz`), et ce wrapper le transmet bien au Job d'import. Rien ne prépare de `backup.sql` pour Homebox ; consultez la section *Pour aller plus loin* pour effectuer une restauration.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour (Update)**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)


# Take a backup now (baseline: no disk of its own)
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # backup-<time>.tar.gz: the database
gcloud storage ls "gs://gcs-$SERVICE-backups/files/data/"    # the copy of the data bucket (no objects until a photo is uploaded)
```

Si vous avez conservé le disque du lab 7, la planification se trouve sur `$SERVICE-files-export` et `$SERVICE-db-export`
indique `SUSPEND True`. Effectuez plutôt la sauvegarde à partir de `files-export` ; un job provenant de `db-export` omettrait le
disque :

```bash
kubectl get cronjob -n "$NS"                                     # …-files-export; …-db-export SUSPEND True
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"        # backup-<time>.tar.gz: the database
gcloud storage ls -l "gs://gcs-$SERVICE-backups/disk-backups/"   # backup-<time>.tar.gz, same time: the disk
```

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'archive que vous venez de créer (`gcloud storage cp gs://gcs-$SERVICE-backups/backups/<file> .`) et examinez son contenu : il s'agit du dump que vous restaureriez avec `backup_file = "backups/<file>"`.
- **Restauration (lu à partir du code, non exécuté sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec d'autres `application_name` et `deploy_application = false`, puis copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Restaurez également la copie correspondante de `/data`, sous peine d'avoir des éléments pointant vers des photos manquantes.
- **Restaurer un site doté du disque du lab 7 (non exécuté sur ce module).** Restaurez dans un nouveau site :
  déployez-le avec `deploy_application = false` et les mêmes paramètres de disque, copiez
  `backups/backup-<time>.tar.gz` et `disk-backups/backup-<time>.tar.gz` dans son bucket de sauvegardes,
  puis configurez `deploy_application = true`, `enable_backup_import = true`,
  `backup_format = "auto"` et `backup_file = "backups/backup-<time>.tar.gz"`. La première étape du pod `files-import` restaure le
  disque à partir de l'archive portant le même nom. Si elle est manquante, le pod ne démarre pas et l'étape
  le signale ; un objet vide `disk-backups/backup-<time>.none` permet de poursuivre sans le disque de
  manière intentionnelle. Sur un site en cours d'utilisation, l'étape s'arrête, car elle n'effectue jamais d'extraction par-dessus des fichiers existants. La restauration lit uniquement le bucket de
  sauvegardes, et non Google Drive.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Pièges à éviter {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Configurez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un chemin à l'intérieur du bucket de sauvegardes, et non un URI `gs://`.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Retour arrière {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel Homebox s'exécute déjà, le basculer sur votre propre domaine si vous en avez un, et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé (health check) créés par le socle · basculer éventuellement sur votre propre domaine · voir l'effet d'une désactivation de la Gateway (configuration testée) ou d'un renommage de l'IP statique.
**Durée :** 30 min · **Coût :** un équilibreur de charge applicatif externe global et une IP statique globale — déjà inclus dans le socle · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement `A` DNS si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true (ex. : ['analytics.example.com']). |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laisser vide pour générer automatiquement. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Homebox : le socle s'exécute déjà derrière la Gateway** (tâche 1, étape 3),
de sorte que les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, puis soit la déplacer vers votre
propre domaine (`application_domains = ["homebox.example.com"]`, puis un enregistrement `A` pointant vers
l'IP de la Gateway), soit, dans la section *Pour aller plus loin*, la désactiver. La description de `enable_custom_domain`
mentionne un Ingress ; le module construit quant à lui une passerelle Gateway API.

#### Étape 2 — Appliquer {#step-2--apply-15}

Uniquement si vous avez défini un domaine : **Mise à jour (Update)** (attention : `enable_custom_domain` n'est pas modifiable sans risque). La
Gateway `$PREFIX-gateway`, la ressource HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale
`$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. Environ 10 minutes, puis jusqu'à
une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors health_check_config (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/status

curl -s "https://$HOST/api/v1/status"; echo            # Homebox's JSON status
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Homebox construit ses liens à partir de la requête qu'il reçoit, il ne nécessite donc aucun paramètre d'URL publique.

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'obtention du certificat prend généralement de 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre.

#### Pour aller plus loin {#explore-further-16}

- **Confirmer qu'il n'y a pas de deuxième porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` indique `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé avec la valeur `ClusterIP`, de sorte qu'aucun trafic ne contourne IAP ou Cloud Armor pour atteindre les pods. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false`. C'est la configuration qu'a utilisée le test du 11-09-2026 (avec `reserve_static_ip = false`) : le Service devient un véritable L4 `LoadBalancer` et Homebox est servi sur `http://<ip>:80` sans TLS. Les mots de passe transitent alors en clair sur Internet, conservez donc la Gateway pour un usage réel.
- Lorsque la Gateway est active, `uptime_check_config = { enabled = true, path = "/api/v1/status" }` (lab 10) sonde `https://<a-b-c-d>.nip.io`.
- **Renommer l'IP statique (non modifiable sans risque) :** `static_ip_name = "lab-gke-ip"` réattribue la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Configurez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag, NFS est toujours monté).

#### Pièges à éviter {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : lorsqu'elle est activée, l'IP du LB régional est libérée ; lorsqu'elle est désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également l'adresse mais ne dispose pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Retour arrière {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = []
```

C'est l'état du socle. Si vous avez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP
globale, un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`.
Supprimez tout enregistrement DNS que vous auriez créé.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle (Gateway) avec un certificat `nip.io` même sans le Lab 19) · trouver la stratégie rattachée au service de backend de la passerelle · observer les sondes d'injection SQL (SQLi) et de XSS passer de 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une stratégie de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration. Adresses IP autorisées pour l'accès privilégié. (par ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune stratégie n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas compatible avec la mise à jour). Si la passerelle n'était pas déjà active (Lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'adresse IP de l'équilibreur de charge régional est libérée. ~10 minutes, plus le temps d'émission du certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/v1/status"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/api/v1/status?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/api/v1/status?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-17}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/status"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre adresse IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors le code 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne permet pas de sélectionner une stratégie — seule la stratégie propre au module est systématiquement attachée.
- Armor ne protège que la passerelle. Une adresse IP L4 externe restante sur le Service (*Explore further* du Lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle (Gateway controller) de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée ; si aucune autre fonctionnalité des Labs 19 à 21 ne maintient la passerelle, celle-ci est supprimée et une adresse IP d'équilibreur de charge régional est de nouveau réservée (relisez `LB_IP`).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique des périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex. ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée sur Vrai (true), les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager VPC-SC. Découvert automatiquement à partir du projet lorsqu'il est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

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

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/api/v1/status" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-18}

- Dans **IAM et administration → Journaux d'audit** (IAM & Admin → Audit Logs), observez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de configurer `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit s'appliquent **à l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut perturber simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-18}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload** — contrôleur, pods, autoscaler, budget de perturbation (disruption budget) et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** (mettre à l'échelle) en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (mettre à jour) sur la page des détails du déploiement — le module détient la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne parque pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Update the application version** (mettre à jour la version de l'application) en modifiant `application_version` via **Update** sur la page des détails du déploiement ; l'image Homebox associée à ce tag est mise en miroir (pas de build) et le pod est remplacé (`RollingUpdate`, puisque NFS est désactivé). Effectuez d'abord un export et une copie de `/data` ; Homebox migre son schéma au démarrage.

4. **Restart pods** (redémarrer les pods) pour prendre en compte les secrets renouvelés ou une image redéployée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs** (gérer les secrets, le stockage et les jobs) :

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export (with the Lab 7 disk: files-export, and db-export suspended), your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Re-run a database setup job** (relancer un job de configuration de base de données, par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspect the database** (inspecter la base de données) — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue propre de l'application plutôt qu'en vous y connectant depuis votre poste de travail :

   ```bash
   curl -s "$URL/api/v1/status"; echo      # Homebox answering through the Gateway
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Homebox's request and error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="homebox"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et les nombres de redémarrages par réplica.

3. **Vue de l'équilibreur de charge** — une fois la passerelle active (Labs 19 à 21), **Network services → Load balancing** indique le taux de requêtes, la latence et l'intégrité des backends, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types de pannes observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a aucune charge de travail (aucun espace de noms, aucun réplica).** Le module découvre le cluster et lit son état en effectuant un emprunt d'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions plus anciennes considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour reproduire le problème. Corrigez l'autorisation d'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Réplica non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à un **arrêt par la sonde**, et non à un dépassement de mémoire (qui indique `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du réplica (Task 2, étape 3).
- **Homebox ne démarre pas ou les pages renvoient 500 :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle NetworkPolicy pour Cloud SQL. Après une rotation de mot de passe, redémarrez les réplicas (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de l'exécuter silencieusement sans effet.
- **Réplica en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez d'autres applications). Un volume PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Absence d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du réplica — la vérification de santé de la passerelle nécessite un code `200` littéral, tandis que le kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP renvoyée par l'équilibreur de charge.
- **Un paramètre a été « applied » mais rien n'a changé :** consultez la section *Watch out for* (Attention à) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bogue de fournisseur. Exécutez à nouveau **Update** sans modifier les paramètres ; lors des tests, la deuxième exécution est allé au bout dans les deux cas.
- **Échec de build ou de mise en miroir d'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation de la part de l'application :** le réplica s'exécute avec le compte de service Kubernetes associé via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service l'autorisation `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **poubelle** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cette action supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données et son utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor ainsi que les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs fonctionnels laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 9 | Votre bucket SQL étagé (staged) | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 5 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur, note et clé de signature Binary Authorization ; politique de projet | Partagés avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Homebox pour les tâches 3 à 6 {#homebox-specific-notes-for-tasks-36}

- **Réplica non Ready ou en boucle de plantage (crash-looping).** Lisez les journaux de l'application pour identifier les erreurs de base de données. Une erreur TLS signifie que `HBOX_DATABASE_SSL_MODE` a été remplacé ; une erreur de connexion indique généralement qu'un alias `HBOX_DATABASE_*` a été modifié (Lab 16). Un redémarrage au cours de la première minute correspond à un problème de concurrence au démarrage du proxy.
- **Réplica Ready mais la passerelle renvoie 503.** Le chemin de vivacité (liveness) doit répondre par un code 200 littéral ; conservez `health_check_config.path = "/api/v1/status"` (Lab 10).
- **Photos manquantes.** Vérifiez ce qui gère `/data` (`mount | grep " /data "` dans le réplica) : le bucket sur un Deployment, le disque sur un StatefulSet (Lab 7). Une entrée `gcs_volumes` personnalisée nommée `data` avec un autre chemin (Lab 14) remplace le point de montage, et chaque nouveau téléversement est perdu lors du remplacement suivant du réplica.
- **Mise à niveau de Homebox.** Épinglez un tag de version dans `application_version` (Lab 3) ; Homebox migre son schéma au démarrage, veillez donc à effectuer au préalable un export et une copie de `/data` (Lab 17).
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Homebox ainsi que le bucket `gcs-$SERVICE-data` contenant toutes les photos. Exportez l'ensemble au préalable si vous pensez en avoir besoin ultérieurement.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ces variables ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est vraie, le déploiement échoue au stade du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-le sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour la découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur. Liaisons IAM (par exemple, 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à emprunter lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | voir `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour la découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Kubernetes Secrets, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de la base de données (db-create) se termine avant d'interrompre l'opération. Ainsi, un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Surcharge du sous-réseau VPC intégré. Intégré uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que cette valeur est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'elle est définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service rendu auparavant par ce module. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps pour un Kubernetes Job, mesuré à partir de la CRÉATION DU JOB — et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, c'est donc la valeur par défaut propre à App_GKE qui s'applique — le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs, épingler la version de Homebox et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exiger une connexion Google devant l'application avec IAP |
| Lab 6 — GKE Backend & Cluster | Définir les variables d'environnement et les secrets propres à Homebox, isoler l'espace de noms avec une NetworkPolicy et ajuster le timing d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Déplacer l'élément `/data` de Homebox du compartiment (bucket) vers un disque par pod sur un StatefulSet et **prouver** qu'une photo survit au remplacement d'un pod |
| Lab 8 — Resource Quota | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné de manière à ce que les mises à jour progressives fonctionnent toujours |
| Lab 9 — Reliability | Maintenir Homebox disponible lors des mises à niveau des nœuds avec un PodDisruptionBudget, répartir les réplicas entre les zones et exécuter vos propres scripts SQL |
| Lab 10 — Observability | Ajuster les sondes `/api/v1/status` de Homebox (qui pilotent également le test de santé de la Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Enchaîner vos propres Jobs après l'élément `db-init` de Homebox, ajouter un CronJob planifié et un service complémentaire que l'application atteint par une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Activer le montage NFS partagé (dont Homebox n'a pas besoin) et prouver que les fichiers qui s'y trouvent surviennent à un redémarrage |
| Lab 14 — Cloud Storage | Ajouter un bucket et un montage GCS Fuse sans perdre le montage photo `/data` de Homebox, prouver qu'une photo atteint le bucket et la chiffrer avec CMEK |
| Lab 15 — Redis Cache | Activer Redis et voir exactement quelles variables atteignent le pod — et constater que Homebox n'en lit aucune |
| Lab 16 — Database Backend | Découvrir les alias `HBOX_DATABASE_*` dont dépend Homebox, ajouter une extension et exécuter une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Programmer le CronJob de sauvegarde, exécuter une sauvegarde à la demande, voir ce qu'elle contient en plus de la base de données et identifier le fichier qu'une restauration lit réellement |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà Homebox, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 21 — Cloud Armor & CDN | Attacher un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et voir ce que fait (et ne fait pas) l'élément `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'enregistrement des audits du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) |
