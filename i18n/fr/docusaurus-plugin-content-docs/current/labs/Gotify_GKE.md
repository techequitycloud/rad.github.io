---
title: "Gotify sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Gotify sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Gotify_GKE.md @ ce7fdd13 sha256:097b08403655 -->

# Gotify sur GKE Autopilot — Guide de lab {#gotify-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gotify_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie est consacrée à l'attente du build de l'image, de Cloud SQL et du certificat de la Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 8 à 9 heures.

Gotify est un serveur open-source auto-hébergé pour les notifications push en temps réel : les applications envoient des messages via une petite API REST avec un *jeton d'application* (*application token*) et les clients les reçoivent instantanément via un flux WebSocket avec un *jeton client* (*client token*). Le module **Gotify on GKE Autopilot** crée une image de wrapper légère avec Cloud Build (`FROM ghcr.io/gotify/server:<GOTIFY_VERSION>` ; le `application_version = "latest"` par défaut est épinglé à `2.9.1` par le module) et l'exécute sous forme de **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, en écoutant sur le port **80**. Le script de démarrage du wrapper associe les variables `DB_*` de la plateforme à `GOTIFY_DATABASE_DIALECT=postgres` et `GOTIFY_DATABASE_CONNECTION` de Gotify, attend jusqu'à 60 secondes que le sidecar Cloud SQL Auth Proxy accepte les connexions et lance `/app/gotify-app`. L'état réside à deux endroits : les messages, utilisateurs, applications et clients dans **Cloud SQL pour PostgreSQL**, et les images d'application et plugins importés sous **`/app/data`**, qui est un disque persistant HDD de 10 Gio (PVC). L'application est publiée via une Gateway avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'un wrapper léger : les éléments spécifiques à Gotify (le Dockerfile et le script de démarrage, le job `db-init` qui crée le rôle de base de données et la base de données, ainsi que le mot de passe administrateur généré dans Secret Manager) proviennent de la configuration de l'application Gotify partagée, et tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de Gotify. C'est plusieurs labs en un : tout le monde déploie et vérifie un socle, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer un socle avec les valeurs par défaut et le vérifier, y compris la première connexion et l'envoi et la réception d'un message. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Le formulaire de Gotify regroupe certains paramètres différemment des autres modules (IAP est le Groupe 5, les variables d'environnement se trouvent avec les paramètres du backend Kubernetes dans le Groupe 6, la planification des sauvegardes se trouve avec le StatefulSet dans le Groupe 7, le SQL personnalisé se trouve avec la fiabilité dans le Groupe 9) ; chaque lab couvre exactement les paramètres affichés par son groupe. Après le socle, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Gotify avec les valeurs par défaut, se connecter, envoyer un message et le recevoir sur le flux, et identifier chaque ressource créée | 45–60 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Petit | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Injecter la configuration et les secrets de Secret Manager dans Gotify, configurer le service Kubernetes et verrouiller l'espace de noms avec une NetworkPolicy sans perturber la base de données ni le flux | 35 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Prouver que les images importées de Gotify survit au remplacement d'un pod sur le disque par réplica par défaut, ajuster le StatefulSet et déplacer le calendrier des sauvegardes | 30 min | Déjà dans le socle (disque HDD de 10 Gio) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi Gotify ne reçoit pas de PodDisruptionBudget avec un seul réplica, lire les paramètres de répartition et exécuter vos propres scripts SQL sur sa base de données | 25 min | Négligeable | Vous préparez un bucket (SQL personnalisé) |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Comprendre pourquoi Gotify utilise un disque par réplica plutôt que le partage NFS partagé, et ce qu'impliquerait le déplacement de `/app/data` vers NFS | 15 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod Gotify avec GCS Fuse, y écrire et le chiffrer avec CMEK | 30 min | Petit (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Voir quelles variables Redis le module injecte (Gotify n'utilise pas Redis lui-même) et pourquoi le paramètre a besoin d'un hôte | 10 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Ajouter des extensions PostgreSQL et des alias de connexion à la base de données de Gotify, et exécuter une véritable rotation de mot de passe que Gotify supporte | 40 min | Petit (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Effectuer une sauvegarde à la demande, voir ce qu'elle contient de la base de données et du disque, et voir ce qu'une restauration nécessite | 25 min | Petit (bucket de sauvegarde) | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire le load balancer Gateway par lequel Gotify est publié par défaut (certificat `nip.io`, sonde de santé, IP statique) et le déplacer vers votre propre domaine | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Gotify depuis la plateforme RAD, vous connecter, envoyer un message et le recevoir via le flux WebSocket, et localiser chaque ressource que le module provisionne dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module (voir
  la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre station de travail, et un client WebSocket pour le test de flux — `websocat` (recommandé) ou `curl` 8.x.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="gotify"             # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Gotify runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. Trois variables supplémentaires proviennent du déploiement en cours d'exécution et sont définies dans les tâches 1 et 2 : `HOST` (le nom d'hôte HTTPS public), `URL` et `ADMIN_PW`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Gotify (1 vCPU / 512 Mio) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true` et `workload_type` sont laissés vides) avec un disque HDD de 10 Gio (`rad-hdd-rwo`) à `/app/data` ; un sidecar Cloud SQL Auth Proxy vers l'instance PostgreSQL partagée, avec une base de données et un utilisateur nommés d'après le service ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; les secrets de mot de passe administrateur et de mot de passe de base de données dans Secret Manager, synchronisés dans l'espace de noms ; un CronJob de sauvegarde nocturne (`…-files-export` : la base de données, puis le disque `/app/data` ; Lab 17) ; et ni NFS ni Redis.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Gotify (GKE)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistante conversationnelle** (Conversational Assistant) si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Si un Gotify s'exécute déjà sur le même locataire dans ce projet, définissez `application_name` (Groupe 3) sur autre chose, tel que `gotify-lab`, et mettez à jour `APP` dans vos variables d'environnement pour qu'elles correspondent. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image Gotify avec Cloud Build, crée les secrets, l'espace de noms et les secrets Kubernetes synchronisés depuis Secret Manager, et exécute les jobs uniques : le `db-create` du socle, puis le `db-init` de Gotify (il crée ou met à jour le rôle de base de données et la base de données de manière idempotente). Elle crée ensuite le StatefulSet — dont le PVC est créé avec lui — et la Gateway. Gotify crée son schéma lui-même au premier démarrage (migration automatique GORM) et crée le premier administrateur à partir de `GOTIFY_DEFAULTUSER_NAME` / `GOTIFY_DEFAULTUSER_PASS`. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` (`2/2` : Gotify plus le proxy), un PVC `data-$SERVICE-0` de 10 Gio, des jobs terminés `…-db-create` et `…-db-init`, les CronJobs `…-files-export` (la sauvegarde nocturne) et `…-db-export` (suspendu ; Lab 17), et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Gotify est créé en tant que `ClusterIP` même si `service_type` est défini par défaut sur `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 5) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/health` est public, rend compte à la fois du serveur et de sa base de données, et constitue le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness) ainsi que du test de santé de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s -w "\n%{http_code}\n" "${URL}/health"    # {"health":"green","database":"green"}  200
   ```

   *Observé dans l'enregistrement de test du 12-09-2026, avec le backend de la Gateway signalé comme HEALTHY.*

   > Un certificat et une Gateway flambant neufs gérés par Google peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis `curl -s http://localhost:8080/health`.

2. **Connexion.** Le premier administrateur est **`admin`** (la valeur par défaut du script de démarrage pour `GOTIFY_DEFAULTUSER_NAME`) ; son mot de passe est généré par le module et stocké dans Secret Manager :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${APP}-admin-password" --format="value(name)" --limit=1)
   export ADMIN_PW=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   curl -s -u "admin:$ADMIN_PW" "$URL/current/user"; echo     # your user record, with "admin":true
   ```

   Ouvrez ensuite `$URL` dans un navigateur et connectez-vous avec les mêmes identifiants. Gotify n'applique l'utilisateur d'amorçage que lors de la première initialisation de la base de données, il est donc sûr de modifier le mot de passe dans l'interface utilisateur par la suite — mais la valeur de Secret Manager ne correspond alors plus, enregistrez donc la nouvelle vous-même. *Code uniquement : le flux administrateur est lu à partir du module Common et n'a pas été exercé dans l'enregistrement de test.*

3. **Envoyer et recevoir un message.** Un jeton (*token*) d'*application* envoie ; un jeton (*token*) de *client* s'abonne :

   ```bash
   APP_TOKEN=$(curl -s -u "admin:$ADMIN_PW" -H "Content-Type: application/json" \
     -d '{"name":"lab-app","description":"lab notifications"}' "$URL/application" \
     | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')
   CLIENT_TOKEN=$(curl -s -u "admin:$ADMIN_PW" -H "Content-Type: application/json" \
     -d '{"name":"lab-client"}' "$URL/client" \
     | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')

   # Terminal 1 — subscribe (leave it running)
   websocat "wss://$HOST/stream?token=$CLIENT_TOKEN"

   # Terminal 2 — send
   curl -s "$URL/message?token=$APP_TOKEN" -F "title=Deploy complete" -F "message=Gotify is live on GKE" -F "priority=5"
   ```

   Le message apparaît dans le terminal 1. *Code uniquement : le flux traversant la Gateway n'a pas
   été testé dans le rapport de test.* Un WebSocket maintenu ouvert par le biais de l'équilibreur de charge est soumis
   au délai d'attente du backend (`timeout_seconds`, Groupe 4, valeur par défaut de 300 s) ; la question de savoir si les pings keep-alive de Gotify le maintiennent ouvert plus longtemps n'a pas été mesurée sur ce module.

4. **Voir ce que le socle a provisionné :**

   ```bash
   # Containers in the pod: Gotify plus the Cloud SQL Auth Proxy
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'
   # /app/data is the block disk, not the container layer
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /app/data
   # What Gotify was told (no secret values)
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in DB_HOST DB_PORT DB_NAME DB_USER; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(DB_PASSWORD|GOTIFY_DEFAULTUSER_PASS)$"'
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -E "database endpoint ready|Starting Gotify"
   gcloud secrets list --project="$PROJECT" --filter="name~${APP}" --format="value(name)"
   ```

   Attendu : les conteneurs `gotify` et `cloud-sql-proxy` ; `/app/data` sur un périphérique de bloc
   (`/dev/nvme…`, environ 10G) ; `DB_HOST=127.0.0.1`, `DB_PORT=5432` et `DB_NAME` / `DB_USER`
   égaux au nom du service avec des traits de soulignement à la place des tirets (pas `gotify`) ; les deux noms de secret
   présents. *`/app/data` en tant que périphérique de bloc ext4 et la ligne de journal `database endpoint ready after 2s`
   ont été observés dans le rapport de test du 12-09-2026.* Le script de démarrage exporte lui-même `GOTIFY_DATABASE_*` au démarrage, de sorte qu'ils n'apparaissent pas
   dans `printenv` provenant de `kubectl exec`.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Gotify - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Groupe 2 ; non re-exécuté sur Gotify.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 5), et non par cette liste.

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
| `application_name` | `"gotify"` | **Non** | Identifiant interne de l'application. (par ex., 'gotify', 'gotify-analytics') |
| `application_display_name` | `"Gotify"` | Oui | Nom lisible par l'homme pour l'application. (par ex., 'Gotify', 'Gotify Analytics') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex., 'Gotify sur GKE') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur. Utilisez un tag préfixé par postgresql (par ex., « latest », « postgresql-v2.11.3 »). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab GKE App"                       # shows up in the dashboard title
application_description  = "App_GKE lab deployment"            # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non re-exécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur une version numérique de Gotify publiée sur `ghcr.io/gotify/server` (consultez d'abord le registre — le build échoue sur un tag qui n'existe pas ; `latest` est épinglé à `2.9.1` par le module). Ignorez l'indication du champ concernant les tags préfixés par `postgresql-` : le wrapper construit `FROM ghcr.io/gotify/server:<version>`. Surveillez **Cloud Build → History** (Historique) pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Gotify est un StatefulSet à réplica unique, de sorte qu'un déploiement de version entraîne une brève interruption pendant que `$SERVICE-0` est arrêté et remplacé.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Gotify"
application_description  = "App_GKE Custom Application - Flask App with Database"
application_version      = "latest"     # only if you bumped it; triggers another build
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
| `container_image_source` | `"custom"` | **Non** | Détermine la provenance de l'image de conteneur. Utilisez 'custom' (par défaut) pour construire une image wrapper via Cloud Build, ou 'prebuilt' pour déployer directement l'image Gotify officielle. |
| `min_instance_count` | `1` | Yes | Nombre minimal de répliques de pods. Définit le champ minReplicas du HPA (par exemple, 1, 2). |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods autorisés. Définit le champ maxReplicas du HPA. (ex. : 10, 20) |
| `container_image` | `""` | Yes | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `80` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Gotify utilise par défaut le port 80. |
| `container_resources` | voir `variables.tf` | Oui | Limites CPU/Mémoire pour le conteneur Gotify. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build. Dockerfile / contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de débit des registres. |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions par socket Unix sécurisées vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail. Laissé à NULL pour que App_GKE le résolve automatiquement en un StatefulSet, ce que stateful_pvc_enabled = true exige — les deux sont comparés au moment du plan et la combinaison 'Deployment' + stateful_pvc_enabled échoue systématiquement. L'ancienne valeur par défaut rigide de 'Deployment' est ce qui rendait le point de montage /data mal placé invisible : l'activation du PVC faisait échouer le plan, de sorte que personne n'arrivait au point de découvrir que le chemin de montage était également erroné. |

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

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le StatefulSet à 2 pods (`$SERVICE-1` obtient son propre disque) en une à deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

*Vérifié sur `App_GKE`, Groupe 4 ; non re-exécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- **Gotify doit s'exécuter avec un seul réplica.** Son bus de messages est géré en interne, de sorte qu'un client ne reçoit que les
  messages livrés au pod auquel il est connecté, et sur un StatefulSet, chaque réplica de pod obtient son
  **propre** disque `/app/data`, si bien qu'une image téléchargée via un pod est absente sur l'autre. Traitez l'étape à deux pods ci-dessus comme un exercice de mise à l'échelle et annulez-la.
- **`workload_type`** est laissé vide intentionnellement : avec `stateful_pvc_enabled = true`, le module socle résout cette valeur en `StatefulSet`. Définir `workload_type = "Deployment"` alors que le PVC est actif fait échouer le plan ; désactiver le PVC pour obtenir un Deployment remet `/app/data` au niveau de la couche conteneur (voir le Lab 7). Relisez cette valeur avec `kubectl get sts,deploy -n "$NS"`.
- **`container_image_source = "prebuilt"`** ignore le build du wrapper et son script de démarrage. Le
  script est ce qui mappe `DB_*` sur `GOTIFY_DATABASE_CONNECTION`, de sorte qu'une image `gotify/server`
  préconstruite n'atteindrait pas Cloud SQL à moins que vous ne définissiez vous-même `GOTIFY_DATABASE_*` (*code uniquement*).

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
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
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Gotify. |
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

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion propre à Gotify — l'IAP est une deuxième barrière, et non un remplacement des comptes Gotify. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé par l'IAP.

*Vérifié sur `App_GKE`, Groupe 20 ; non re-exécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-3}

- **L'IAP filtre également l'API.** Les expéditeurs publiant vers `/message` et les clients ouvrant `/stream` doivent désormais
  présenter également une identité Google, ce que les clients Gotify ordinaires (application mobile, scripts) ne peuvent pas faire.
  L'IAP convient à un Gotify réservé aux administrateurs ; pour un point de terminaison de notification public, utilisez plutôt Cloud Armor (Lab 21).
  *Code uniquement sur Gotify.*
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

`curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"` renvoie de nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** injecter la configuration et les secrets Secret Manager dans Gotify, structurer le service Kubernetes et isoler l'espace de noms avec une NetworkPolicy tout en permettant à Gotify d'atteindre sa base de données.

**Vous allez :** ajouter des variables d'environnement simples et secrètes et voir comment chacune est transmise ; observer le déplacement d'une valeur en clair d'apparence sensible vers un Kubernetes Secret ; activer la segmentation réseau et vérifier que `/health` signale toujours la base de données comme étant au vert ; ajuster le délai de grâce (grace period) et le délai d'expiration du rollout (rollout timeout).
**Durée :** 35 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (vous créez un secret). Multi-Cluster Services nécessite un fleet enregistré et un service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non utilisés ici.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution (runtime). À utiliser pour la configuration Gotify non sensible (par exemple, &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes dans lequel la charge de travail Gotify est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. (ex. : 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Affinité de session du Service Kubernetes. Utilisez 'None' pour un service sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Yes | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Yes | Secondes pendant lesquelles Kubernetes attend la fin de l'exécution du pod avant de le supprimer de force (kill). (ex. : 30) |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (ex. : 600) |
| `network_tags` | `[]` | Oui | Balises réseau GCE appliquées aux nœuds GKE du cluster. Utilisées pour les règles de pare-feu. Non affichées dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique des règles Kubernetes NetworkPolicy pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

Sur le formulaire de Gotify, ce groupe associe deux éléments que d'autres modules séparent : les paramètres d'environnement et de secret (les cinq premières lignes) et les paramètres du backend Kubernetes (le reste).

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica
à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  GOTIFY_REGISTRATION = "false"               # a Gotify setting: no self-registration
  LAB_SELF_URL        = "$(GKE_SERVICE_URL)"  # sentinel replaced with the service URL
  LAB_API_TOKEN       = "not-really-secret"   # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"             # env name -> Secret Manager secret name
}                                             # single underscores: the sync rejects "__"
secret_propagation_delay         = 45
enable_network_segmentation      = true       # default-deny with explicit allow rules
termination_grace_period_seconds = 60         # let open streams close cleanly
deployment_timeout               = 2400
```

Ne définissez **pas** `GOTIFY_DATABASE_*` ou `GOTIFY_SERVER_PORT` ici : le script de démarrage les exporte à partir des variables `DB_*` de la plateforme à chaque démarrage, vos valeurs seraient donc écrasées.

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour** (avertissement : `enable_network_segmentation` ne gère pas les mises à jour sans risque). Le secret est ajouté au SecretSync, une NetworkPolicy est créée et le modèle de pod change, ce qui entraîne le remplacement de `$SERVICE-0`. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
# How each variable is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LAB_|GOTIFY_REGISTRATION)"
# GOTIFY_REGISTRATION  false
# LAB_SELF_URL         https://<a-b-c-d>.nip.io
# LAB_API_KEY          <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN        <PREFIX>-explicit-secrets   (moved out of plain text)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv LAB_API_KEY'   # lab-secret-value

# The NetworkPolicy, and Gotify still reaching Cloud SQL through it
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40
curl -s "$URL/health"; echo                                  # {"health":"green","database":"green"}
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

Un pod qui est `2/2 Running` constitue une preuve en soi : un `secretKeyRef` résolu de manière erronée empêche un pod de démarrer, et `/health` ne signale `"database":"green"` que lorsque la propre connexion de Gotify fonctionne.
*Vérification de la transmission des secrets sur `App_GKE` (Groupe 5) ; la NetworkPolicy avec une application PostgreSQL derrière sur `Odoo_GKE` (Groupe 6) ; non réexécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre Gotify directement — cela doit expirer : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`.
- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`) :
  le Secret Kubernetes suit en deux minutes environ, mais le processus en cours d'exécution conserve l'ancienne
  valeur jusqu'à `kubectl rollout restart "$WL" -n "$NS"`.

#### Points de vigilance {#watch-out-for-4}

- **Ne surchargez jamais `GOTIFY_DEFAULTUSER_PASS`** avec une variable simple : il s'agit du mot de passe administrateur généré par le module, et Gotify ne l'applique de toute façon que lors de la première initialisation de la base de données.
- `secret_rotation_period` programme uniquement des **notifications** de rotation Secret Manager ; il ne fait
  rien pivoter.
- `deployment_strategy` s'applique uniquement à un Deployment. Gotify s'exécute en tant que StatefulSet, qui utilise `stateful_update_strategy` (Lab 7) à la place, donc le définir ici ne change rien. (Sa description indique qu'il n'est jamais référencé ; le socle le lit toutefois pour les Deployments.)
- `network_tags` est calculé par le socle mais aucune ressource ne le lit, il ne modifie donc rien.
- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour les mises à jour : les modifier déplace l'application — un nouvel espace de noms implique un nouveau StatefulSet et un **nouveau PVC vide**, de sorte que les images importées ne suivent pas. Fixez-les uniquement aux valeurs que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `service_type` n'est pas utilisé lorsque la Gateway est active (le Service est `ClusterIP`) ; il n'a d'importance
  qu'avec `enable_custom_domain = false`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

```hcl
environment_variables            = {}
secret_environment_variables     = {}
secret_propagation_delay         = 30
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** prouver que les images importées de Gotify survivent au remplacement d'un pod sur le disque par pod que le socle possède déjà, ajuster le StatefulSet et déplacer la sauvegarde nocturne.

**Vous allez :** importer une image d'application et la relire après avoir supprimé le pod ; lire le disque, la classe et les politiques du StatefulSet ; modifier le calendrier et la rétention des sauvegardes (ils se trouvent dans ce groupe sur le formulaire de Gotify).
**Durée :** 30 min · **Coût :** le disque HDD de 10 Go du socle (déjà présent) · **Prérequis / configuration externe :** `ADMIN_PW` et `APP_TOKEN` de la tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job automatisé de sauvegarde de base de données. Laissez vide pour désactiver. (par exemple, '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `stateful_pvc_enabled` | `true` | **Non** | Monte un véritable PersistentVolume par bloc au chemin stateful_pvc_mount_path (/app/data). Doit rester TRUE : Gotify écrit les images d'application importées et les plugins dans ce répertoire. Sans volume, ils résident sur la couche éphémère du conteneur et sont détruits par tout redémarrage ou replanification. Confirmé en direct le 12-09-2026 : une image d'application importée via POST /application/1/image a atterri dans /app/data/images/&lt;name>.png et df a signalé ce chemin comme étant 'overlay' sur '/' — le système de fichiers éphémère du conteneur. Après avoir remplacé le pod, la ligne d'application Postgres portait toujours image=image/&lt;name>.png tandis qu'un GET sur cette URL renvoyait 404 et que /app/data/images était VIDE. La base de données conserve la référence et le blob a disparu, l'interface affiche donc une IMAGE CASSÉE (BROKEN IMAGE) au lieu d'une erreur à chaque redémarrage. Nécessite que workload_type soit nul afin qu'App_GKE résolve la charge de travail en un StatefulSet ; définir workload_type = 'Deployment' en même temps échoue lors de la phase de plan. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/app/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. Doit être /app/data : il s'agit du répertoire de données de Gotify, qui contient les images d'application importées (/app/data/images) et les plugins (/app/data/plugins). L'ancienne valeur par défaut '/data' est un chemin qui N'EXISTE PAS du tout dans l'image gotify/server. Ainsi, l'activation du PVC montait un volume sur lequel rien n'écrivait jamais, tandis que les données réelles restaient sur la couche éphémère — un opérateur qui aurait repéré la perte de données et activé le PVC n'y aurait rien gagné. Confirmé en direct le 12-09-2026 : une image d'application importée via POST /application/1/image a atterri dans /app/data/images/&lt;name>.png et df a signalé ce chemin comme étant 'overlay' sur '/' — le système de fichiers éphémère du conteneur. Après avoir remplacé le pod, la ligne d'application Postgres portait toujours image=image/&lt;name>.png tandis qu'un GET sur cette URL renvoyait 404 et que /app/data/images était VIDE. La base de données conserve la référence et le blob a disparu, l'interface affiche donc une IMAGE CASSÉE (BROKEN IMAGE) au lieu d'une erreur à chaque redémarrage. |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | StorageClass pour le PVC par pod. Par défaut à rad-hdd-rwo (pd-standard, HDD ; une classe créée par le module, car un disque de la classe 'standard' propre à GKE ne peut pas prendre le snapshot dont la sauvegarde a besoin) plutôt qu'à standard-rwo (Balanced PD, SSD) : Gotify stocke une poignée de petits fichiers PNG et de plugins, le quota SSD_TOTAL_GB régional est serré (~500 Go sur les projets de lab contre ~4500 Go pour le HDD), et un scaling à zéro CONSERVE le PVC. Le HDD reste un véritable périphérique bloc. |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) en plus du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par exemple, 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

**Ce qui s'applique ici.** Contrairement à la plupart des modules, Gotify démarre sous forme de StatefulSet : `stateful_pvc_enabled`
a pour valeur par défaut `true` et le disque est monté sur **`/app/data`**, où Gotify conserve les images
d'application importées (`/app/data/images`) et les plugins (`/app/data/plugins`). Désactiver le PVC
replace ce répertoire sur la couche conteneur, ce qui perd chaque import au redémarrage suivant —
le défaut corrigé dans l'enregistrement de test. `backup_schedule` et `backup_retention_days` se trouvent dans ce
groupe sur le formulaire de Gotify mais pilotent la sauvegarde : le CronJob `$SERVICE-files-export`, qui sauvegarde
la base de données puis ce disque (voir le Lab 17).

#### Étape 1 — Configurer {#step-1--configure-4}

Le test de persistance ne nécessite aucune modification. Pour tester les paramètres qui peuvent être modifiés sans risque sur un StatefulSet en cours d'exécution : |

```hcl
stateful_pvc_size              = "10Gi"       # keep: a resize is not applied to an existing disk
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
backup_schedule                = "30 4 * * *" # export daily at 04:30 UTC
backup_retention_days          = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le StatefulSet et les CronJobs de sauvegarde sont mis à jour en place avec le paramètre de rétention du job de sauvegarde ; rien n'est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                       # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /app/data      # a block device, not overlay
kubectl get cronjob "$SERVICE-files-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'       # 30 4 * * *
kubectl get cronjob "$SERVICE-db-export" -n "$NS"                                               # SUSPEND True
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Persistence: upload an image for the application you created in Task 2, replace the pod, read it back
APP_ID=$(curl -s -u "admin:$ADMIN_PW" "$URL/application" | python3 -c 'import sys,json; print([a["id"] for a in json.load(sys.stdin) if a["name"]=="lab-app"][0])')
curl -s -o /tmp/lab.png "https://www.gstatic.com/images/branding/product/1x/googleg_32dp.png"
IMG=$(curl -s -u "admin:$ADMIN_PW" -F "file=@/tmp/lab.png" "$URL/application/$APP_ID/image" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["image"])')
curl -s -o /dev/null -w "%{http_code}\n" "$URL/$IMG"                  # 200
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/$IMG"                  # still 200
```

*Mesuré sur Gotify dans l'enregistrement de test du 2026-09-12 :
avant le correctif, `/app/data` était `overlay` et l'image renvoyait une 404 après un remplacement de pod ; après
celui-ci, `/app/data` était `/dev/nvme0n2 ext4` sur un PVC Bound 10Gi `standard` et l'image renvoyait 200
(69 octets). Le planning et les paramètres de rétention sont vérifiés sur `App_GKE`
(Groupe 17).*

#### Pour aller plus loin {#explore-further-5}

- Définissez `workload_type = "Deployment"` alors que le PVC est activé : le plan échoue en citant les deux paramètres.
- Définissez `stateful_pvc_mount_path = "/data"` dans un déploiement jetable et répétez le test d'import :
  le disque se monte, rien n'y est écrit, et l'image disparaît après un remplacement de pod — l'échec
  lié au mauvais chemin que la ligne de base a corrigé. Ne l'essayez pas sur un déploiement dont vous conservez les images.
- Augmentez `min_instance_count` à 2 (Lab 4) : `$SERVICE-1` obtient son **propre** disque
  `data-$SERVICE-1`, de sorte que les images importées via un pod sont absentes sur l'autre.

#### Points de vigilance {#watch-out-for-5}

- `stateful_pvc_enabled` et `stateful_headless_service` ne sont pas compatibles avec la mise à jour en place ; désactiver le PVC
  remplace le StatefulSet par un Deployment et place `/app/data` sur la couche conteneur.
- `stateful_fs_group` a pour valeur par défaut `0` (non défini) : le processus Gotify s'exécute en tant que root dans cette image
  (le wrapper définit `USER root`), de sorte qu'il peut écrire sur le disque sans fsGroup. C'est un paramètre
  applicable uniquement à la création sur un StatefulSet.
- Modifier ultérieurement `stateful_pvc_storage_class` ou `stateful_pvc_size` n'affecte que les **nouveaux** PVC ;
  le disque existant conserve sa classe et sa taille sans différence dans le plan.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue
  du provider). Le changement a généralement bien pris effet : relancez **Update** sans modification.
- La suppression du déploiement ne supprime pas le PVC avec le StatefulSet ; voir la Tâche 6.

#### Rétablir {#revert-5}

```hcl
stateful_pod_management_policy = null
stateful_update_strategy       = null
backup_schedule                = "0 2 * * *"
backup_retention_days          = 7
```

L'image importée reste sur le disque ; supprimez l'application dans l'interface utilisateur de Gotify pour la retirer.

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

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en deçà de `Hard`.

*Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur Gotify.*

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

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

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

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`, Groupe 9 ; non réexécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement encore sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module
  omet le PDB lorsque `max_instance_count` vaut 1 — la valeur par défaut de Gotify. Deux pods Gotify sont réservés à cet
  exercice uniquement (le Lab 4 explique pourquoi Gotify ne doit en exécuter qu'un seul).

#### Partie B — Scripts SQL personnalisés {#part-b--custom-sql-scripts}

Le formulaire de Gotify place les quatre paramètres custom-SQL dans ce groupe. Ils exécutent vos propres fichiers `.sql`, par
ordre alphabétique de nom de fichier, sur la base de données PostgreSQL de Gotify dans le Job `$SERVICE-custom-sql-scripts`.

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"
custom_sql_scripts_path     = "sql"      # every .sql under sql/, sorted by name
custom_sql_scripts_use_root = false      # run as Gotify's own database user
```

```bash
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers   # 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                     # COMPLETIONS 1/1
```

*Vérifié sur `Odoo_GKE` (Groupe 18) ; non réexécuté sur Gotify.* Conservez
vos propres tables en dehors des schémas de Gotify ; la migration automatique de Gotify gère les tables qu'elle crée.
`enable_custom_sql_scripts` n'est pas compatible avec la mise à jour en place, et un `custom_sql_scripts_path` vide est refusé
au moment du plan.

#### Rétablir {#revert-7}

```hcl
min_instance_count        = 1
max_instance_count        = 1
pdb_min_available         = "1"
enable_topology_spread    = false
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Gotify expose /health pour les tests de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (Startup Probe). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration du test de disponibilité (Uptime Check). Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"    # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

*Vérifié sur `App_GKE`, Groupe 10 ; non réexécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-8}

- Modifiez `uptime_check_config.path` en `/health` : c'est un bon objectif de disponibilité pour Gotify car il signale également la base de données (`"database":"green"`).
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer le test de santé de la Gateway (qui nécessite un 200 explicite). Le `/health` de Gotify renvoie 200 ; conservez-le.
- **Sur Gotify, `health_check_config` et `startup_probe_config` sont les paramètres actifs.** Le
  wrapper mappe `health_check_config` dans la sonde de vivacité (que le socle utilise également pour la
  sonde de disponibilité (readiness) et le test de santé de la Gateway) et `startup_probe_config` dans la sonde de démarrage.
  Gotify_GKE ne déclare aucune variable `liveness_probe`. Son équivalent sur Cloud Run fonctionne dans l'autre sens,
  de sorte qu'une modification copiée de ce module ne changerait rien ici.
- Le script de démarrage de Gotify attend jusqu'à 60 s que la base de données soit prête avant de démarrer ; conservez
  le budget de démarrage (`failure_threshold × period_seconds`) au-dessus de cette valeur.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, path = "/health" }
health_check_config  = { enabled = true, path = "/health" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un sidecar `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation. Jobs Kubernetes à exécuter avant le démarrage de l'application. Gotify initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après le succès de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par ex., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Gotify_Common/scripts/create-db-and-user.sh"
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- bash -c \
  'h=${NGINX_URL#http://}; h=${h%%:*}; exec 3<>/dev/tcp/$h/80; printf "GET / HTTP/1.0\r\nHost: $h\r\n\r\n" >&3; head -1 <&3'
# HTTP/1.1 200 OK        (the Gotify image has bash but no python3 or curl)
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en même temps** que le `db-init` intégré. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail. Le `script_path` doit pointer vers le script de Gotify **par rapport au module socle** (`../Gotify_Common/scripts/create-db-and-user.sh`) : un chemin nu `scripts/…` est résolu à l'intérieur de App_GKE et le plan échoue en raison d'un fichier manquant (*code only*).
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []          # back to Gotify's built-in db-init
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

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

*Vérifié sur `App_GKE`, groupe 12 ; non re-exécuté sur Gotify.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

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

> **Objectif :** comprendre pourquoi Gotify conserve `/app/data` sur un disque par pod plutôt que sur le partage NFS partagé, et ce que son déplacement impliquerait.

**Vous allez :** voir le plan refuser le NFS et la PVC sur le même chemin · lire ce que le chemin NFS vous apporterait · apprendre quand le NFS constitue le bon choix.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/app/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté, lorsque enable_nfs est utilisé à la place de la PVC de type bloc. Doit être /app/data, le répertoire de données de Gotify. L'ancienne valeur par défaut générique « /mnt/nfs » est un chemin dans lequel Gotify n'écrit jamais. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

**Ce qui s'applique ici.** `enable_nfs` a pour valeur par défaut `false`, et `nfs_mount_path` a pour valeur par défaut le même `/app/data` que la PVC, de sorte que quel que soit le mécanisme choisi, il monte le répertoire dans lequel Gotify écrit réellement. Un seul d'entre eux peut posséder ce chemin. La référence utilise la PVC ; le NFS est l'alternative pour le composant jumeau Cloud Run de Gotify, qui ne dispose pas de périphérique de bloc. Gotify n'utilisant pas Redis, rien d'autre ne dépend du partage NFS ici.

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez ceci et lisez l'erreur du plan :

```hcl
enable_nfs = true          # while stateful_pvc_enabled = true and both mount /app/data
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le plan échoue avec le message *« enable_nfs et stateful_pvc_enabled sont tous deux à true et montent tous deux /app/data. Un conteneur ne peut pas monter deux volumes sur le même chemin. »* Rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /app/data   <the PVC volume>      (no NFS volume)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # both empty
```

*La protection se trouve dans la validation du socle (`App_GKE/validation.tf`) ; le montage NFS et ses opérations d'écriture, de redémarrage et de lecture sont vérifiés sur `App_GKE` (groupe 13) ; non re-exécutés sur Gotify.*

#### Pour aller plus loin {#explore-further-11}

- Pour déplacer `/app/data` vers NFS, vous devez configurer `stateful_pvc_enabled = false` et `enable_nfs = true` ensemble. Cela remplace le StatefulSet par un Deployment (stratégie déduite `Recreate`, de sorte que deux pods ne partagent jamais les fichiers) et monte un partage **vide** — copiez d'abord `/app/data` sinon les images existantes sont perdues. Il n'y a aucune raison de faire cela sur GKE ; c'est documenté par symétrie avec la variante Cloud Run (*code only*).
- `nfs_instance_name` épingle (pins) une VM NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP ;
  `nfs_volume_name` et `nfs_instance_base_name` ne font que renommer des éléments.

#### Points de vigilance {#watch-out-for-11}

- Montez le volume que vous utilisez **sur `/app/data`**. Un montage ailleurs donne un volume sain et vide tandis que les images restent sur la couche conteneur — seule une vérification par écriture, redémarrage et lecture le prouve.

#### Rétablir {#revert-11}

Rien à annuler : le plan échoué n'a rien modifié (`enable_nfs = false`).

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Gotify ne nécessite pas de stockage de fichiers ; conservez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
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
  # make the mount writable regardless of the process user
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=0", "gid=0", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

*Vérifié sur `App_GKE`, groupe 14 ; non re-exécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-12}

- Gotify lui-même ne lit pas dans ce bucket ; le montage sert uniquement à démontrer la livraison. Ne montez **pas** de bucket sur `/app/data` : la PVC possède ce chemin (une vérification au moment du plan refuse le conflit), et les imports de Gotify appartiennent à un disque de type bloc.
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

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun. Gotify n'utilisant pas Redis, ce lab se contente d'inspecter ce que le socle injecte.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_host   = "10.0.0.10"                 # any address: Gotify never connects to it
redis_port   = "6380"                      # visible change in the pod env
```

Gotify n'a pas de partage NFS par défaut, donc `enable_redis = true` **sans** `redis_host` fait échouer le plan — l'hôte Redis par défaut est le serveur NFS. Essayez d'abord cette option pour voir la protection.

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le secret explicite est mis à jour et le pod est redémarré (rolling). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.0.0.10
# REDIS_PORT  6380
# REDIS_URL   redis://10.0.0.10:6380
```

La référence ne présentait rien de tout cela. `redis_auth` ne figure pas sur le formulaire de Gotify : la variable est déclarée (masquée, groupe 0) mais le wrapper ne la transmet pas au socle, donc sa modification ne change rien ici.

*Vérifié sur `App_GKE`, groupe 15 ; non re-exécuté sur Gotify.*

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Gotify ignore toutes les variables `REDIS_*`. Conservez `enable_redis = false` dans les déploiements réels.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** étendre la base de données PostgreSQL de Gotify avec une extension, exposer sa connexion sous des noms de variables d'environnement supplémentaires, et exécuter une véritable rotation de mot de passe que Gotify prend en charge sans interruption.

**Vous allez :** installer `pg_trgm` · ajouter les alias `LAB_DB_*` · activer la rotation automatique, exécuter une rotation de bout en bout et redémarrer Gotify avec le nouveau mot de passe.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Gotify requiert PostgreSQL. (par exemple, 'POSTGRES_15') |
| `application_database_name` | `"gotify"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL (par exemple, « gotify »). REMARQUE : cette valeur ne sert PAS à nommer la base de données. Les deux modules socle déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"gotify"` | Oui | Nom d'utilisateur de la base de données créée pour l'application. (par exemple, 'gotify') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent le véritable utilisateur à partir du NOM DE SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application (par ex. ['uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Oui | Permet l'installation de plugins MySQL. Non applicable à Gotify (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Non applicable à Gotify (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Yes | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE (par ex. 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** Gotify se connecte avec les paramètres de la plateforme `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` et `DB_NAME`, que son script de démarrage transforme en `GOTIFY_DATABASE_CONNECTION` à chaque démarrage. Par conséquent, les alias ci-dessous constituent des copies supplémentaires que Gotify lui-même ne lit pas. `application_database_name` et `application_database_user` ne changent rien : la base de données et l'utilisateur sont toujours nommés d'après le service.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
database_type                  = "POSTGRES"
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

#### Étape 2 — Appliquer {#step-2--apply-13}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`, et remplace `$SERVICE-0` par les variables d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# The extensions job's log names what it installed
kubectl get jobs -n "$NS" | grep -i ext
kubectl logs -n "$NS" job/"$(kubectl get jobs -n "$NS" -o name | grep -i ext | head -1 | cut -d/ -f2)" --all-containers | tail -5
# Aliases equal the standard variables
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST $DB_NAME=$LAB_DB_NAME $DB_USER=$LAB_DB_USER"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

L'image Gotify n'a pas de `psql`, lisez donc l'extension dans le job log plutôt que depuis l'intérieur du pod. Lancez maintenant une rotation de bout en bout :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e admin-password -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; then restart Gotify so it reads the new password
sleep 150
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s "$URL/health"; echo                       # {"health":"green","database":"green"}
```

Le script de démarrage reconstruit `GOTIFY_DATABASE_CONNECTION` à partir de `DB_PASSWORD` à chaque démarrage, donc après le redémarrage, Gotify se connecte avec le mot de passe mis à jour par rotation, et `/health` indique que la base de données est verte uniquement lorsque cette connexion fonctionne. *Extensions, alias et rotation vérifiés sur `Odoo_GKE` (Groupe 16) ; non réexécutés sur Gotify.*

#### Pour aller plus loin {#explore-further-14}

- Observez le redémarrage : `kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | head -10` affiche les lignes `DB host`, `DB name` et `DB user` du script de démarrage ainsi que `database endpoint ready after …s`.
- Essayez `postgres_extensions = ["not_a_real_ext"]` et lisez le log du job des extensions pour voir l'échec signalé.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancienne version désactivée, les nouvelles connexions de Gotify échouent jusqu'à ce que le pod redémarre. Rien ne le redémarre à votre place.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version est détruite ; les connexions échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté. Préférez l'utilisation d'une rotation.
- `database_type = "NONE"` laisserait Gotify sans base de données à laquelle se connecter, et cela nécessite également `enable_cloudsql_volume = false` (une règle applicable lors de la définition de la formule). Gotify sur ce module a besoin de PostgreSQL.
- `"POSTGRES"` ici et `"POSTGRES_15"` dans la variante Cloud Run sont équivalents ; tous deux sélectionnent PostgreSQL.
- Les paramètres du plugin MySQL n'ont aucun effet sur PostgreSQL.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (l'extension installée reste dans la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), tous les cinq `db_*_env_var_name` de retour à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Consulter la sauvegarde planifiée de la base de données et du disque, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Vous allez :** lancer une sauvegarde dès maintenant et retrouver ce qu'elle a écrit dans le bucket de sauvegarde · voir ce qu'une restauration nécessite.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 2) nécessite un second déploiement. Le calendrier d'exportation et la période de rétention sont des paramètres du Groupe 7 sur le formulaire de Gotify (lab 7).

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment de la planification). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à importer. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. 'sql', 'tar', 'gz', 'auto'). |

**Ce que contient une sauvegarde.** Gotify conserve ses enregistrements dans PostgreSQL ainsi que ses images et plugins importés sur son propre disque (`/app/data`, lab 7). Un tel site possède un calendrier unique, le CronJob `$SERVICE-files-export`. Chaque exécution sauvegarde d'abord la base de données (un job `$SERVICE-files-database`, créé à partir du modèle du CronJob `db-export`), puis prend un instantané du disque et l'archive. Les deux archives portent le même nom : `backups/backup-<time>.tar.gz` (la base de données) et `disk-backups/backup-<time>.tar.gz` (le disque). Le CronJob `$SERVICE-db-export` est conservé, suspendu ; un job créé manuellement à partir de celui-ci sauvegarde uniquement la base de données. Le job supprime ses propres archives antérieures à `backup_retention_days` une fois qu'une nouvelle est achevée et conserve les trois plus récentes ; une archive de disque est supprimée lorsque son archive de base de données correspondante a elle-même disparu. Le [guide App_GKE](../modules/App_GKE.md), Groupe 17, fournit la description complète.

**Un site créé avant la modification du cours.** Un nouveau site Gotify dispose d'un disque de la classe `rad-hdd-rwo` (lab 7), qui peut prendre un instantané, de sorte que sa sauvegarde constitue la paire complète. Un site créé antérieurement conserve son disque `standard` : la classe d'un disque ne peut pas être modifiée, et le module ignore ce paramètre sur un site existant. Dans ce cas, l'exécution sauvegarde tout de même la base de données, et cette archive est complète et peut être restaurée. Ensuite, l'exécution se termine en échec, et son log indique la cause en se terminant par « THE DISK IS NOT IN IT ». Les images et plugins situés dans `/app/data` d'un tel site ne font l'objet d'aucune sauvegarde ; la solution pour le disque consiste à créer un nouveau site.

#### Étape 1 — Effectuer une sauvegarde {#step-1--take-a-backup}

Effectuez une sauvegarde et notez son nom :

```bash
kubectl get cronjob -n "$NS"          # …-files-export on the schedule; …-db-export with SUSPEND True
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=Ready pod -l job-name=lab-export-now -n "$NS" --timeout=300s
kubectl logs -f -n "$NS" job/lab-export-now                  # follows the run to its end
kubectl get job lab-export-now -n "$NS"                      # Complete (Failed on an older site's `standard` disk)
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # backup-<time>.tar.gz: the database
gcloud storage ls "gs://gcs-$SERVICE-backups/disk-backups/"  # backup-<time>.tar.gz with the same time: the disk
```

*La sauvegarde d'une base de données avec son disque a été exécutée sur Vaultwarden, et non sur Gotify ; ce que ce lab indique concernant `files-export`, la partie disque en échec et l'étape `files-import` est lu à partir du code du socle.*

#### Étape 2 — Une restauration, si vous en avez besoin {#step-2--a-restore-if-you-need-one}

Une sauvegarde contient la base de données (utilisateurs, applications, clients, messages) et, dans une seconde archive portant le même nom, le disque contenant les images et les plugins. La base de données ne peut être restaurée que dans une base de données **vide**, et le disque que sur un disque vide ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Restaurez par conséquent dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat :

1. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne lance pas Gotify.
2. Copiez les deux archives d'une même exécution dans le bucket du nouveau déploiement. `<NEW_SERVICE>` est le nom de service du nouveau déploiement :

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/backup-<time>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/backups/"
   gcloud storage cp "gs://gcs-$SERVICE-backups/disk-backups/backup-<time>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/disk-backups/"
   ```

   S'il n'y a pas d'archive de disque (site plus ancien doté d'un disque `standard`), indiquez explicitement que le disque n'est pas restauré en créant un objet vide du même nom :
   `echo -n | gcloud storage cp - "gs://gcs-<NEW_SERVICE>-backups/disk-backups/backup-<time>.none"`
3. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la base de données, et la première étape du pod, `files-import`, restaure le disque à partir de l'archive portant le même nom :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "backups/backup-<time>.tar.gz"   # path inside the backups bucket
   backup_format        = "auto"
   ```

4. Connectez-vous avec un compte de l' **ancien** site et vérifiez vos applications ainsi que leurs images. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe du secret du nouveau site n'est pas pris en compte.
5. Définissez `enable_backup_import = false` et relancez une mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Gotify.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'archive de la base de données (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et examinez son contenu : les tables de Gotify (`users`, `applications`, `clients`, `messages`, …) y figurent toutes. Les images d'application importées ne se trouvent **pas** dans ce fichier — elles résident sur la PVC (Lab 7), et leur archive correspond à `disk-backups/backup-<time>.tar.gz`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- Sur un site créé avant la modification du cours (un disque `standard`), les images situées dans `/app/data` ne font l'objet d'aucune sauvegarde, et chaque exécution nocturne se solde par un échec en l'indiquant. Copiez vous-même `/app/data` (`kubectl cp`) et déplacez-les vers un nouveau site.
- L'étape `files-import` ne procède jamais à une extraction par-dessus des fichiers existants : sur un disque en cours d'utilisation, elle s'arrête avec une erreur et le pod ne démarre pas.
- Si l'archive du disque est absente et qu'aucun objet `.none` n'est présent, le pod ne démarre pas et les logs de `files-import` en indiquent la raison.
- `backup_file` est un chemin au sein du bucket de sauvegardes, et non un URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

Rien à annuler sur ce site : la sauvegarde n'a modifié aucun paramètre. Si vous avez effectué un second déploiement pour une restauration et qu'il ne vous est plus utile, supprimez-le.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre le load balancer mondial Gateway API par lequel Gotify est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le rattacher à votre propre domaine.

**Vous allez :** consulter le Gateway déjà créé par le socle · observer sa sonde de santé refléter la sonde `/health` de Gotify · ajouter votre propre domaine · comprendre l'effet du renommage de l'IP statique et de la désactivation du Gateway.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un Cloud External Application Load Balancer mondial et une IP statique mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaines personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (ex. : ['analytics.example.com']) |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-14}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["push.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Un certificat Certificate Manager pour votre domaine est ajouté à la carte de certificats du Gateway ; l'IP du Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP du Gateway (`$GW_IP`). Gotify ne génère aucune URL absolue à partir de la configuration, de sorte qu'il dessert l'hôte que vous utilisez ; pointez vos émetteurs et vos clients vers l'hôte que vous conservez.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/health"; echo         # {"health":"green","database":"green"}
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Un nouveau Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module durant cette période. *Un backend de Gateway HEALTHY sur `/health` a été observé sur Gotify dans l'enregistrement de test 2026-09-12 — incluant une erreur 503 transitoire juste après le basculement Deployment-vers-StatefulSet, pendant la reconnexion du NEG, qui s'est résorbée d'elle-même. Les domaines personnalisés et le renommage d'IP statique sont vérifiés sur `App_GKE` (Groupe 19).*

#### Pour aller plus loin {#explore-further-16}

- **Confirmez l'absence d'une seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que le Gateway est actif, un paramètre `LoadBalancer` est créé sous la forme
  `ClusterIP`, de sorte qu'aucun trafic ne parvient au pod en contournant IAP ou Cloud Armor.
- **Désactivez le Gateway** (`enable_custom_domain = false`) : le Gateway, le certificat et l'IP mondiale sont supprimés, une IP
  régionale `$SERVICE-lb-ip` est réservée, et le Service devient un L4 `LoadBalancer` sur HTTP non chiffré — les
  jetons transitent alors en clair sur Internet. Lisez la nouvelle adresse à l'aide
  de `kubectl get svc "$SERVICE" -n "$NS"`. Réactivez-le ensuite. *Code uniquement sur Gotify.*
- **Renommage de l'IP statique (opération non sécurisée par une mise à jour) :** `static_ip_name = "lab-gke-ip"` réadresse le
  Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Chaque émetteur et client doit être pointé vers
  le nouvel hôte.

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver le Gateway modifie l'adresse publique. Mettez à jour les enregistrements DNS ainsi que chaque client et émetteur Gotify en conséquence.
- Utilisez la forme en **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la passerelle.
- Les flux WebSocket transitent par ce load balancer et son délai d'attente backend (`timeout_seconds`,
  Lab 4) ; les flux inactifs de longue durée via le Gateway n'ont pas été mesurés sur Gotify.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
```

Si vous avez renommé l'IP statique, l'annulation (revert) réattribue à nouveau une adresse à la Gateway — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer le passage de 200 à 403 des sondes SQLi/XSS · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et le répartiteur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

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

**Mise à jour** (avertissement : `enable_cloud_armor` n'est pas sûr pour la mise à jour). La Gateway est déjà active dans la configuration de base, la politique est donc associée à son backend. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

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

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `App_GKE`, Groupe 21 ; non rejoué sur Gotify.*

#### Pour aller plus loin {#explore-further-17}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor protège uniquement la Gateway. Si vous désactivez la Gateway (lab 19 *Pour aller plus loin*), l'IP du service L4 n'est pas protégée.
- **La règle fondée sur le taux comptabilise chaque requête, y compris celles des émetteurs.** Une application intensive publiant de nombreux messages par minute depuis une même IP peut être bannie (`429`) ; exemptez les émetteurs connus à l'aide de `admin_ip_ranges`. *Code uniquement sur Gotify.*
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée ; la Gateway reste, car `enable_custom_domain = true` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # the restarted pod reads its secrets again, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non rejoué sur Gotify.*

#### Pour aller plus loin {#explore-further-18}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Conservez un seul réplica.** Le bus de messages de Gotify fonctionne en mémoire et chaque pod du StatefulSet dispose de son propre disque `/app/data`, veuillez donc conserver `min_instance_count = max_instance_count = 1`. Les autres modules se **mettent à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle relève d'un changement de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne met pas l'application en sommeil ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et `$SERVICE-0` est remplacé (courte interruption ; le StatefulSet arrête l'ancien pod avant de démarrer le nouveau). Gotify exécute sa migration de schéma au démarrage. La version de Gotify est `GOTIFY_VERSION` dans l'image conteneur : `latest` est épinglé à `2.9.1` ; indiquez un tag numérique tel que `2.9.1` pour en choisir un autre.

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, files-export, db-export (suspended), your cron jobs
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

7. **Inspectez la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc depuis la propre vue de Gotify plutôt que de vous y connecter depuis votre poste de travail :

   ```bash
   curl -s "$URL/health"; echo                  # "database":"green" means Gotify's own connection works
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

8. **Sauvegarder les images importées.** La sauvegarde nocturne conserve la base de données et le disque `/app/data`
   (lab 17). Sur un site créé avant la modification du cours (un disque `standard`), elle ne conserve
   que la base de données : la partie disque échoue et le run le signale. Les images de l'application résident sur le PVC ; copiez-les
   si vous avez besoin de votre propre copie :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- tar czf - -C /app/data images > gotify-images.tgz
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Gotify's request log and start-up lines
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="gotify"` pour l'application seule, ou `severity>=ERROR` en cas d'échec.

2. **Surveillance (Monitoring)** — avec `support_users` activé (lab 2), ouvrez **Monitoring → Dashboards → Gotify - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, ainsi que votre alerte du lab 10) et **Uptime checks** (lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par pod.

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
- **Gotify redémarre une fois au démarrage avec `connection refused` sur `127.0.0.1:5432` :** le script de démarrage attend jusqu'à 60 s que le proxy soit prêt ; un redémarrage signifie donc que le proxy a pris plus de temps que prévu (ou qu'il échoue) ; lisez `kubectl logs "$SERVICE-0" -c cloud-sql-proxy -n "$NS"`. Avant le correctif de référence, cette condition de concurrence (race condition) faisait redémarrer chaque pod une fois.
- **`/health` signale `"database":"red"` ou les logs de Gotify indiquent `password authentication failed` :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez le pod (lab 16).
- **Une image d'application apparaît comme corrompue après un redémarrage :** `/app/data` n'est pas sur le disque. Vérifiez que `kubectl exec … -- df -h /app/data` affiche un périphérique bloc et que `stateful_pvc_mount_path` est `/app/data` (lab 7).
- **`401`/`403` depuis `/message` ou `/stream` :** les jetons d'application envoient (`/message`), les jetons client s'abonnent (`/stream`) ; ils ne sont pas interchangeables. Avec IAP activé (lab 5), chaque appel API nécessite également une identité Google.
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
| Baseline / Lab 7 | Le PersistentVolumeClaim `data-$SERVICE-0` et son disque — les images importées de Gotify | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-le, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 4 / Lab 9 | PVC supplémentaires (`data-$SERVICE-1`…) si vous avez effectué un passage à l'échelle horizontal (scale out) | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) ; l'image que vous avez importée dans le lab 7 | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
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


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Métadonnées uniquement. |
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
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 6 — GKE Backend & Cluster | Injecter la configuration et les secrets Secret Manager dans Gotify, structurer le service Kubernetes et verrouiller l'espace de noms avec une NetworkPolicy sans perturber la base de données ni le flux |
| Lab 7 — StatefulSet / PVC | Prouver que les images importées de Gotify surviennent à un remplacement de pod sur le disque par défaut par pod, ajuster le StatefulSet et déplacer le calendrier de sauvegarde |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Comprendre pourquoi Gotify ne reçoit pas de PodDisruptionBudget à un seul réplica, lire les paramètres de répartition et exécuter vos propres scripts SQL sur sa base de données |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Comprendre pourquoi Gotify utilise un disque par pod plutôt que le partage NFS mutualisé, et ce qu'impliquerait le déplacement de `/app/data` vers NFS |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod Gotify avec GCS Fuse, y écrire et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Voir quelles variables Redis le module injecte (Gotify lui-même n'utilise pas Redis) et pourquoi le paramètre nécessite un hôte |
| Lab 16 — Database Backend | Ajouter des extensions PostgreSQL et des alias de connexion à la base de données de Gotify et exécuter une véritable rotation de mot de passe que Gotify tolère |
| Lab 17 — Backup & Maintenance | Effectuer une sauvegarde à la demande, voir ce qu'elle contient de la base de données et du disque, et voir ce qu'une restauration nécessite |
| Lab 19 — Access & Networking | Relire le load balancer Gateway par lequel Gotify est publié par défaut (certificat `nip.io`, sonde de santé, IP statique) et le déplacer vers votre propre domaine |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
