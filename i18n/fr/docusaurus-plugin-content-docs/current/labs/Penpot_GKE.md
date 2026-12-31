---
title: "Penpot sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Penpot sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Penpot_GKE.md @ ce7fdd13 sha256:a18249402e56 -->

# Penpot sur GKE Autopilot — Guide de lab {#penpot-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Penpot_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, la plus grande partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 8 à 9 heures.

Penpot est une plateforme de conception et de prototypage open source — conception vectorielle, prototypes interactifs et bibliothèques de composants partagés, éditables dans le navigateur et en collaboration en temps réel. Le module **Penpot on GKE Autopilot** déploie les trois composants de Penpot sous forme de trois Deployments dans un même espace de noms :

- **Le backend** — la charge de travail principale du module (`$SERVICE`), `penpotapp/backend:<application_version>`, l'API Java sur le port 6060, avec un sidecar Cloud SQL Auth Proxy. Un wrapper de démarrage construit `PENPOT_DATABASE_URI` à partir des variables de base de données injectées et `PENPOT_REDIS_URI` à partir de `REDIS_HOST`, puis exécute le script de démarrage de Penpot ; Penpot applique lui-même ses migrations de base de données.
- **Le frontend** — `$SERVICE-frontend`, `penpotapp/frontend`, nginx sur le port 8080 servant l'application web et faisant office de proxy pour `/api` et `/ws` vers le Service interne au cluster du backend. Il dispose de **son propre Service `LoadBalancer` sur une adresse IP régionale réservée** (`$SERVICE-frontend-ip`), sur le port 80 en HTTP simple. **C'est l'adresse sur laquelle vous ouvrez Penpot.**
- **L'exporteur** — `$SERVICE-exporter`, `penpotapp/exporter`, Chromium sans interface graphique sur le port 6061 pour les exports PDF/PNG/SVG, joignable uniquement à l'intérieur du cluster.

L'adresse publique de Penpot (`PENPOT_PUBLIC_URI`) commence par `http://<frontend IP>` et devient l'adresse HTTPS de la Gateway lorsque le site passe en HTTPS (Lab 19) ; `public_uri` la surcharge. La configuration partagée de Penpot ajoute un job `db-init` (rôle de base de données et base de données), un job `penpot-first-admin` qui crée le premier compte, un objet `PENPOT_SECRET_KEY` généré, et un bucket `assets` que Penpot n'utilise pas. Les images et polices importées vont sur le disque réseau partagé (NFS), écrit par le backend et lu par le serveur. Redis est obligatoire (collaboration en temps réel) ; lorsque `redis_host` est vide, il s'exécute sur la même VM de serveur NFS `Services_GCP`. Par conséquent, `enable_nfs` a pour valeur par défaut `true`. Tout le reste — le cluster, la synchronisation des secrets, les jobs, les sauvegardes, la sécurité, la surveillance — provient du socle App_GKE.

**Une valeur par défaut à comprendre rapidement : la Gateway.** `enable_custom_domain` a pour valeur par défaut `true`, de sorte que le socle construit également une Gateway dotée d'une adresse IP globale et d'un certificat `nip.io` géré devant le frontend. Un nouveau site démarre en HTTP simple et passe en HTTPS lors du premier apply après que le certificat est prêt (Lab 19).

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de conception de Penpot. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploiter, observer, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Penpot avec les valeurs par défaut, vous connecter avec le premier compte sur l'adresse du frontend et identifier chaque ressource créée | 35–45 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et étiqueter chaque ressource avec des libellés d'attribution des coûts, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, épingler la version de Penpot pour les trois images et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle le backend de Penpot avec le HPA, ajouter un budget de perturbation et redimensionner un pod en cours d'exécution | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence d'identifiants vers un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce (grace period), et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucune |
| [Lab 8](#lab-8--module-settings-group-8) | 8 | Fournir à Penpot un serveur SMTP pour les invitations et les réinitialisations de mot de passe, et fournir le mot de passe requis | 15–20 min | Non | **Un compte de fournisseur de messagerie** |
| [Lab 10](#lab-10--observability-group-10) | 10 | Vérifier les paramètres de sonde actifs, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe joint par l'application via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la règle ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage et identifier les deux rôles de NFS pour Penpot | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Identifier l'emplacement des imports Penpot, ajouter un bucket et un montage GCS Fuse, et chiffrer les buckets avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Trouver la base de données et les identifiants de Penpot, ajouter des alias de variables d'environnement pour ceux-ci et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de base de données, exécuter une sauvegarde à la demande et identifier le fichier réellement lu lors d'une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés à partir d'un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter la Gateway construite par défaut par le module, observer le passage du site en HTTPS et contrôler son IP statique | 40 min | Oui (équilibreur de charge global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Activer IAP pour l'application web et l'API de Penpot | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Examiner les variables Redis dont dépend Penpot et la manière dont un mot de passe Redis parvient au backend ; lire ce que couvrirait Cloud Armor | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Penpot depuis la plateforme RAD, vous connecter avec le premier compte sur l'adresse du frontend et localiser chaque ressource qu'il provisionne, y compris ses trois Deployments.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant la charge de travail déployée, le job, le bucket, le secret ou la politique.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, ainsi que l'adresse sur laquelle le site est servi.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, la VM du serveur NFS qui exécute également Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que l'`gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` requiert au moins **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres entrées — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="penpot"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # backend Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # the backend; becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~${SERVICE}$" --format="value(name)" --limit=1)
export FRONT="http://$(gcloud compute addresses describe "$SERVICE-frontend-ip" --region="$REGION" \
  --project="$PROJECT" --format="value(address)")"     # Penpot's web app; after the move to https use "https://$HOST"
echo "Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE  Penpot=$FRONT"
```

`NS`, `SERVICE`, `PREFIX`, `DB_SECRET` et `FRONT` sont vides jusqu'à ce que le premier déploiement soit terminé ; réexécutez le bloc après la Tâche 1. La Tâche 1 ajoute `HOST` et `URL`, l'adresse HTTPS de la Gateway. Une fois que le site est passé en https (Lab 19), `$FRONT` ne répond plus que par une redirection : définissez
`export FRONT="$URL"` à la place.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres nommés dans le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les fragments HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable sans risque (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme modifiable sans risque peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce repère affiche un avertissement avant sa modification, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est réglé sur **Enforce Update Safe**, les champs non marqués sont en lecture seule : il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade de la **planification** (plan) avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'attribution d'un effet à sa cause.
- **Vérifiez en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement dans le pod, un `curl` du point de terminaison, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Une application réussie (verte) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent : le backend (2 vCPU / 2 Go, tas JVM 512 Mo–1 Go) mis à l'échelle automatiquement de 1 à 3 pods par un HPA, avec un sidecar Cloud SQL Auth Proxy pour que Penpot accède à PostgreSQL sur `127.0.0.1` ; le frontend (1 vCPU / 512 Mo) sur son IP réservée `LoadBalancer` ; l'exporteur (2 vCPU / 2 Go, toujours un pod) ; des sondes de démarrage et de vivacité TCP sur le port 6060 du backend ; le partage NFS sur `/mnt/nfs` et par conséquent la stratégie de mise à jour `Recreate` ; une Gateway dotée d'une IP globale et d'un certificat `<ip-with-dashes>.nip.io` devant le frontend ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; le mot de passe de la base de données et `PENPOT_SECRET_KEY` dans Secret Manager ; le bucket `assets` et le `gcs-<service>-backups` du socle ; un CronJob nocturne d'export de base de données ; et Redis sur la VM NFS partagée. Les trois images sont pré-construites et mises en miroir dans Artifact Registry ; rien n'est compilé (build).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Penpot (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis met en miroir les images, réserve l'IP du frontend, crée les secrets, le bucket, l'espace de noms et les Secrets Kubernetes synchronisés depuis Secret Manager, exécute les jobs `nfs-setup` et `db-create` du socle ainsi que les jobs `db-init` et `penpot-first-admin` de Penpot, et crée les trois Deployments et la Gateway. Le backend crée le schéma de Penpot lors de son premier démarrage. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de la section **Prerequisites**, puis listez le contenu de l'espace de noms et trouvez les deux adresses :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   # deploy: $SERVICE (backend), $SERVICE-frontend, $SERVICE-exporter
   # svc:    $SERVICE ClusterIP, $SERVICE-frontend LoadBalancer (EXTERNAL-IP = the frontend IP), $SERVICE-exporter ClusterIP
   kubectl get gateway,httproute,healthcheckpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"
   export URL="https://${HOST}"      # the Gateway: Penpot over https once the certificate is ready
   echo "Penpot web app: $FRONT     over https (Lab 19): $URL"
   ```

   Le Service du backend est `ClusterIP` car la Gateway est activée. Une nouvelle Gateway peut renvoyer
   `404`/`502` ou refuser TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` prend généralement entre 10 et 60 minutes pour devenir `ACTIVE`.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite est fixée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que l'application web de Penpot répond à l'adresse du frontend :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$FRONT/"     # 200 and the web app's size
   kubectl get pods -n "$NS"     # backend 2/2 (app + cloud-sql-proxy), frontend 1/1, exporter 1/1
   ```

   Dans l'enregistrement du 08-09-2026, cette adresse servait l'application web Penpot (268 666 octets, identique à
   celle du contrôle Cloud Run). La taille varie selon les versions de Penpot.

2. Vérifiez ce qui a été communiqué à chaque composant concernant les autres :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo PUBLIC=$PENPOT_PUBLIC_URI EXPORTER=$PENPOT_EXPORTER_URI; echo DB_IP=$DB_IP REDIS=$REDIS_HOST NFS=$NFS_SERVER_IP; echo UPLOADS=$PENPOT_OBJECTS_STORAGE_FS_DIRECTORY'
   kubectl exec -n "$NS" deploy/"$SERVICE"-frontend -- sh -c 'echo PUBLIC=$PENPOT_PUBLIC_URI BACKEND=$PENPOT_BACKEND_URI'
   ```

   Attendez-vous à ce que `PENPOT_PUBLIC_URI` = `$FRONT` sur les deux, que le `PENPOT_BACKEND_URI` du frontend pointe vers
   `http://$SERVICE.$NS.svc.cluster.local:80`, que la base de données soit sur `127.0.0.1` (le proxy sidecar),
   que `REDIS` soit égal à `NFS`, et que `UPLOADS` = `/mnt/nfs/assets` sur le disque partagé.

3. Vérifiez le backend au niveau du pod, de la même manière que kubelet le fait. Ses sondes sont en TCP sur le port 6060, un port en écoute
   est donc tout ce qu'elles exigent :

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.tcpSocket}{" "}{.spec.template.spec.containers[0].livenessProbe.tcpSocket}{"\n"}'
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "migrat|started|exception" | tail -10
   ```

4. Ouvrez `$FRONT` dans un navigateur et connectez-vous avec `admin@example.com` (ou votre
   `admin_email`). L'inscription étant fermée, le job `penpot-first-admin` a créé ce premier compte avant
   l'ouverture du site ; il n'y a pas d'assistant de configuration. Son mot de passe se trouve dans le secret
   `secret-<prefix>-penpot-admin-password`, que la sortie `admin_password_secret` nomme :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~penpot-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"
   ```

   **Tant que le site n'est pas en https (Lab 19)**, votre mot de passe transite sur le réseau sans chiffrement, il est donc
   préférable de terminer la migration d'abord. Si vous vous êtes déjà connecté, modifiez le mot de passe dans Penpot par la suite.

5. Voyez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~penpot" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" --format="table(name,address,addressType,region)"
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$URL/"     # the Gateway: 200 once the certificate is ACTIVE
   ```

   **Ne faites jamais pivoter `PENPOT_SECRET_KEY` à la légère** : il signe les sessions et les jetons de Penpot, et
   le remplacer déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et recevant les notifications d'alerte de surveillance. |
| `resource_labels` | `{}` | Oui | Libellés sous forme de paires clé-valeur appliqués à toutes les ressources. |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service (Service account) et les buckets. Rien n'est remplacé. Environ 5 minutes.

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Résultat attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$FRONT/" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles de nommage des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier ce que voient les opérateurs sans perturber aucun nom de ressource, faire passer Penpot à une version épinglée (pinned), et identifier quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · épingler
`application_version` et observer la mise à jour des trois images · comprendre pourquoi `application_name` est
fixe.
**Durée :** 10 à 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2
permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"penpot"` | **Non** | Identifiant interne de l'application. Doit être en minuscules sans espaces (par exemple, 'penpot'). |
| `display_name` | `"Penpot - Open Source Design Tool"` | Oui | Nom lisible par l'homme affiché dans l'interface de la plateforme. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"latest"` | Oui | Tag de version appliqué aux images de conteneur (par exemple, 'latest', '2.3.0'). |

**Ce que fait réellement chaque paramètre dans ce module.**

- `display_name` devient le nom d'affichage de l'application pour le socle : le titre du tableau de bord de surveillance et la description de l'IP statique.
- `description` devient la description de l'application (documentation uniquement).
- `application_version` est le tag des **trois** images — `penpotapp/backend`,
  `penpotapp/frontend` et `penpotapp/exporter`. Elles sont préconstruites et mises en miroir, et non compilées.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Penpot (lab)"
description         = "Penpot lab deployment"
application_version = "<a Penpot release tag>"   # 2.20.0 or newer; published for penpotapp/backend, frontend and exporter
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Les images sont mises en miroir et les trois Deployments subissent un rolling update ; le backend est remplacé par
`Recreate` (NFS est monté), ce qui rend Penpot brièvement indisponible, et applique les nouvelles migrations au
démarrage. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; la gestion des images préconstruites est *vérifiée sur `Homepage`* (exécution représentative du 18-11-2026). Cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Penpot (lab)"
for d in "$SERVICE" "$SERVICE-frontend" "$SERVICE-exporter"; do
  kubectl get deploy "$d" -n "$NS" -o jsonpath='{.metadata.name}{"\t"}{.spec.template.spec.containers[0].image}{"\n"}'
done                                                    # three images on your tag
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT/"       # 200
```

Vos projets et fichiers sont préservés : ils résident dans Cloud SQL et sur le disque partagé, et non dans les pods.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés
  dans chaque nom de ressource ; une modification crée un nouvel espace de noms (namespace), une nouvelle base de données, un nouveau bucket, une nouvelle IP frontend et
  `PENPOT_SECRET_KEY`, tout en rendant les anciens orphelins.
- Les migrations de Penpot ne s'exécutent pas en arrière ; effectuez une sauvegarde (Lab 17) avant de modifier la version.
- `latest` installe **2.20.0**, la version avec laquelle le module a été testé, et non la toute dernière version de Penpot.

#### Rétablir {#revert-1}

```hcl
display_name        = "Penpot - Open Source Design Tool"
description         = "Penpot - Open-source design and prototyping tool for teams"
application_version = "latest"   # 2.20.0. If you installed a newer release, keep that tag instead
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de réplicas de pods de backend en cours d'exécution et leur taille, ajouter un budget de perturbation et redimensionner le backend actif.

**Vous allez :** augmenter le plancher et le plafond du HPA · ajouter un PodDisruptionBudget · redimensionner le backend actif · constater que le plan refuse l'autoscaling VPA (Vertical Pod Autoscaling) avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour son CPU/sa mémoire demandée (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'application. Si false, seules les ressources partagées sont créées. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le VPA (Vertical Pod Autoscaling). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods de backend. Défini à 1 ou plus. |
| `max_instance_count` | `3` | Oui | Nombre maximal de réplicas de pods de backend. Doit être >= min_instance_count. |
| `timeout_seconds` | `3600` | Oui | Délai d'attente (timeout) des requêtes en secondes (0-3600). À augmenter pour les opérations d'export volumineuses. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy dans le pod GKE. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir les images de conteneurs dans Artifact Registry. Recommandé pour éviter les limites de taux de Docker Hub. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU pour le conteneur de backend Penpot. (par ex., '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire pour le conteneur de backend Penpot. (par ex., '2Gi') |
| `container_port` | `6060` | Oui | Port TCP sur lequel le backend Penpot écoute à l'intérieur du conteneur. Par défaut à 6060. |
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget pour garantir une disponibilité minimale des pods pendant la maintenance. |
| `pdb_min_available` | `1` | Oui | Nombre minimal de pods disponibles pendant les perturbations. Utilisé uniquement lorsque enable_pod_disruption_budget est à true. |

**Ce qui dimensionne quoi sur ce module.** `cpu_limit` et `memory_limit` dimensionnent le conteneur de **backend**
(par défaut 2 vCPU / 2 GiB) ; le frontend (1 vCPU / 512 MiB) et l'exportateur (2 vCPU / 2 GiB) sont fixés
par le module. `container_resources` ne se trouve pas sur le formulaire de ce module. Une nouvelle taille est appliquée à un backend en cours d'exécution
lors du prochain **Update**, ce qui remplace ses pods.
`min_instance_count` et `max_instance_count` pilotent le HPA du backend et sont également transmis au
frontend ; l'exportateur conserve toujours un seul pod. Gardez `jvm_max_heap` (Lab 5) à l'intérieur de `memory_limit`.
`container_port` doit rester à 6060 : le backend de Penpot est configuré pour écouter sur ce port.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count           = 2      # HPA floor: a second backend pod starts
max_instance_count           = 4
enable_pod_disruption_budget = true
pdb_min_available            = 1
memory_limit                 = "4Gi"  # resizes the backend: its pods are replaced
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place, un PDB est créé, et les pods du backend sont remplacés par la
nouvelle taille (`Recreate`, Penpot est donc brièvement indisponible). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa,pdb -n "$NS"                                   # backend HPA MINPODS 2 MAXPODS 4; PDB MIN AVAILABLE 1
kubectl get pods -n "$NS"                                      # two backend pods 2/2
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].resources}{"\n"}'
```

Attendu : deux pods de backend, un PDB, et une limite de mémoire de 4Gi sur le backend (Autopilot peut ajuster légèrement
les chiffres). Ouvrez Penpot dans
deux navigateurs et modifiez un fichier depuis les deux ; les modifications de l'un doivent apparaître chez l'autre, car
les deux pods de backend partagent Redis (la collaboration multi-pod n'a pas été testée sur ce module).

#### Pour aller plus loin {#explore-further-1}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2` ; la mise à jour échoue au stade du plan.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur le Service en cours d'exécution : apply
  vert, pas de diff, aucun changement.
- `max_instance_count` × les connexions à la base de données par pod de backend doit rester inférieur au maximum de Cloud SQL
  `max_connections`.

#### Rétablir {#revert-2}

```hcl
min_instance_count           = 1
max_instance_count           = 3
enable_pod_disruption_budget = false
memory_limit                 = "2Gi"
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre en toute sécurité des configurations et des secrets au pod (valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod).

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton (token) devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `penpot_flags` | voir `variables.tf` | Oui | Indicateurs de fonctionnalités (feature flags) Penpot séparés par des espaces. (par ex., 'disable-registration enable-login disable-demo-users') |
| `public_uri` | `""` | Oui | URL publique accessible par le navigateur du frontend Penpot (par ex. 'http://&lt;frontend-lb-ip>'). La SPA appelle /api sur cet hôte, il doit donc s'agir de l'URL LoadBalancer EXTERNE, et non du DNS interne au cluster. L'IP du LB frontend n'est attribuée qu'après le premier apply — définissez ceci et redéployez. Laissez vide pour utiliser par défaut le DNS du cluster (inutilisable par le navigateur). |
| `jvm_max_heap` | `"1g"` | Oui | Taille de tas (heap) maximale de la JVM pour le backend Penpot. (par ex., '1g') |
| `jvm_min_heap` | `"512m"` | Oui | Taille de tas (heap) initiale de la JVM pour le backend Penpot. (par ex., '512m') |
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le backend Penpot. |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets Secret Manager. (par ex., '2592000s') |

**Paramètres propres à Penpot dans ce groupe.**

- `penpot_flags` devient `PENPOT_FLAGS` sur le backend, le frontend et l'exportateur (par défaut
  `disable-registration enable-login disable-demo-users`). Un indicateur d'inscription
  ici est ignoré : `registration_open` détermine si les visiteurs peuvent créer un compte.
- `jvm_max_heap` / `jvm_min_heap` deviennent `JVM_OPTS = "-Xmx<max> -Xms<min>"` sur le backend ; conservez
  la taille du tas (heap) dans `memory_limit` (Lab 4).
- `public_uri` remplace `PENPOT_PUBLIC_URI` sur le backend et le frontend. Une valeur vide (par défaut)
  désigne l'adresse du site lui-même : `http://<frontend IP>`, et l'adresse https de la Gateway après le déplacement
  (Lab 19). Laissez vide sauf si un autre de vos composants sert le frontend.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica sur votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)"      # sentinel replaced with the service (Gateway) URL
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
# -> 5 / https://<a-b-c-d>.nip.io / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod `2/2 Running` constitue en soi une preuve ici : une variable `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-2}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes prend environ **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double underscore (`LAB__KEY`) et observez le rejet de la synchronisation.
- Définissez `registration_open = true` et `jvm_max_heap = "1536m"`,
  puis relisez-les : `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $PENPOT_FLAGS; echo $JVM_OPTS'`.
  Le lien **Créer un compte** apparaît sur `$FRONT` ; remettez-le à `false` ensuite.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner (rotate) rien du tout — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** configurer la manière dont la charge de travail est exposée dans le cluster et dont elle se met à jour, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un second port de Service · basculer l'affinité de session · définir le délai de grâce et le délai d'expiration du rollout · activer la segmentation réseau et prouver que l'application répond toujours et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'un service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes : 'ClusterIP', 'LoadBalancer' ou 'NodePort'. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes : 'Deployment' ou 'StatefulSet'. |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après un SIGTERM avant de terminer brutalement le conteneur. Plage valide : 0–3600. |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de déploiement. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une modification qui le change est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session : 'ClientIP' ou 'None'. ClientIP est recommandé pour la stabilité des WebSockets de Penpot. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes que Terraform attend pour que le rollout Kubernetes se termine. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (sans interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez vide pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Sur ce module :** le Service configuré ici est celui du **backend**, que le nginx du frontend appelle
dans le cluster sur le port 80 ; `session_affinity = "ClientIP"` (la valeur par défaut) maintient un client — ici, un
pod frontend — sur un pod backend, ce qui convient aux WebSockets de Penpot. `deployment_strategy` est
transmis au socle bien que sa description indique « Non référencé » ; laissé à `null`, le
socle choisit `Recreate` car NFS est monté. `extra_service_ports` ne figure pas sur le formulaire de ce module
et n'est pas transmis.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across backend pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un rollout. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->6060/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy must not cut Penpot off: the web app, its API calls, the database and Redis
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT/"                  # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --since=10m | grep -i -E "redis|connection refused|timeout" | tail -5
```

Connectez-vous ensuite sur `$FRONT` et ouvrez un fichier : la connexion passe par frontend → backend → base de données, et l'édition en direct
utilise Redis. Si l'un d'eux échoue, la politique bloque un chemin dont Penpot a besoin (non testé sur
ce module).

#### Pour aller plus loin {#explore-further-3}

- Définissez `deployment_strategy = "RollingUpdate"` et modifiez une version : deux pods backend se
  chevauchent brièvement. Avec NFS monté, c'est ce que le paramètre déduit `Recreate` évite.
- `service_type = "ClusterIP"` ne change rien de visible tant que la Gateway est activée (le backend est
  déjà `ClusterIP`).

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et l'équilibreur de charge (LB) ; les appels frontend → backend et backend → exporter de Penpot restent dans l'espace de noms.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à chaque réplica son propre disque de bloc persistant en basculant la charge de travail vers un StatefulSet, et prouver que les données survit au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service headless · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active la revendication de volume persistant (PVC) pour le StatefulSet. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC. (ex. '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du conteneur où le PVC par pod est monté. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC. (ex. 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service headless pour le StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Politique de gestion des pods pour le StatefulSet : 'OrderedReady' ou 'Parallel'. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet : 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `null` | Oui | fsGroup pour le contexte de sécurité des pods du StatefulSet. |

**Sur ce module, le StatefulSet est le backend**, et le backend ne conserve rien sur son propre disque —
les envois vont sur le disque partagé et tout le reste vers Cloud SQL — donc un PVC n'offre rien à persister
pour Penpot. Ce lab montre le mécanisme ; il n'y a aucune raison liée à Penpot de le conserver.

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être modifiés en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT/"   # 200: the frontend still reaches the backend
```

#### Pour aller plus loin {#explore-further-4}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *« Un conteneur ne peut pas monter deux volumes sur le même chemin. »*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de même que les compagnons de taille/chemin s'ils sont absents.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` démarre uniquement après que `-0` soit Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement à la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut est basée sur SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *« Missing Resource Identity After Update »* (un bug du provider). Le changement a généralement été appliqué : relancez **Update** sans modification ; l'opération se termine.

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
stateful_fs_group              = null
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 8 — Paramètres du module (Groupe 8) {#lab-8--module-settings-group-8}

Donnez à Penpot un serveur SMTP pour les invitations, la réinitialisation des mots de passe et les notifications, et fournissez le mot de passe dont il a besoin.

**Vous allez :** activer le SMTP · transmettre le mot de passe SMTP sous forme de secret · relire les paramètres de messagerie depuis le pod du backend · envoyer un e-mail de test via Penpot.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** **un compte auprès d'un fournisseur de messagerie** (hôte, port, nom d'utilisateur et mot de passe). Non testé sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `smtp_enabled` | `false` | Yes | Activer l'envoi d'e-mails SMTP pour les invitations et les notifications. |
| `smtp_from` | `""` | Yes | Adresse e-mail de l'expéditeur par défaut. |
| `smtp_reply_to` | `""` | Yes | Adresse e-mail de réponse par défaut. |
| `smtp_host` | `""` | Yes | Nom d'hôte du serveur SMTP. |
| `smtp_port` | `587` | Yes | Port du serveur SMTP (par ex., 587 pour STARTTLS). |
| `smtp_username` | `""` | Yes | Nom d'utilisateur pour l'authentification SMTP. |
| `smtp_use_tls` | `true` | Yes | Activer STARTTLS pour le SMTP. |
| `smtp_use_ssl` | `false` | Yes | Activer SSL/TLS pour le SMTP. |

**Ce que fait réellement chaque paramètre.** Avec `smtp_enabled = false` (la valeur par défaut), le backend reçoit uniquement `PENPOT_SMTP_ENABLED = "false"`. Avec `true`, le backend reçoit également `PENPOT_SMTP_DEFAULT_FROM`, `PENPOT_SMTP_DEFAULT_REPLY_TO`, `PENPOT_SMTP_HOST`, `PENPOT_SMTP_PORT`, `PENPOT_SMTP_USERNAME`, `PENPOT_SMTP_USE_TLS` et `PENPOT_SMTP_USE_SSL`. **Il n'y a pas de variable de mot de passe SMTP** : fournissez `PENPOT_SMTP_PASSWORD` via `secret_environment_variables` (lab 5), comme indiqué ci-dessous.

#### Étape 1 — Configurer {#step-1--configure-6}

Stockez d'abord le mot de passe dans Secret Manager, épinglé à votre région :

```bash
printf '%s' '<smtp-password>' | gcloud secrets create penpot-smtp-password --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
smtp_enabled  = true
smtp_host     = "smtp.<your-provider>"
smtp_port     = 587
smtp_username = "<smtp-user>"
smtp_use_tls  = true      # STARTTLS on 587
smtp_use_ssl  = false     # true (with port 465) for implicit TLS
smtp_from     = "penpot@<your-domain>"
smtp_reply_to = "penpot@<your-domain>"
secret_environment_variables = { PENPOT_SMTP_PASSWORD = "penpot-smtp-password" }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le composant de synchronisation Secret Manager récupère le mot de passe et le backend effectue un retour arrière (roll) (`Recreate`). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`* pour voir comment les valeurs en clair et secrètes parviennent à un pod ; la distribution des e-mails de Penpot n'a pas été testée sur ce module.

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep ^PENPOT_SMTP_ | sed "s/^PENPOT_SMTP_PASSWORD=.*/PENPOT_SMTP_PASSWORD=<set>/"'
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep SMTP_PASSWORD
```

Attendez-vous aux valeurs `PENPOT_SMTP_*`, `PENPOT_SMTP_PASSWORD=<set>`, et au mot de passe transmis par un Secret Kubernetes. Utilisez ensuite **Forgot password** sur la page de connexion de Penpot pour votre compte et vérifiez la boîte de réception, ou invitez un collègue dans votre équipe.

#### Points de vigilance {#watch-out-for-6}

- Le port et le mode TLS doivent correspondre : 587 avec `smtp_use_tls = true`, ou 465 avec `smtp_use_ssl = true`.
- Si la segmentation réseau est activée (lab 6), le trafic SMTP sortant sur les ports 587/465 ne figure pas dans la liste des flux de sortie autorisés.

#### Rétablir {#revert-6}

```hcl
smtp_enabled                 = false
smtp_host                    = ""
smtp_username                = ""
smtp_from                    = ""
smtp_reply_to                = ""
secret_environment_variables = {}
```

Supprimez ensuite le secret : `gcloud secrets delete penpot-smtp-password --project="$PROJECT" --quiet`.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** voir quels paramètres de sonde sont actifs sur ce module et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes actives du backend · voir les deux variables de sonde inertes de ce groupe · créer un test de disponibilité (uptime check) ciblant l'hôte de la Gateway · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le paramètre `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité Kubernetes. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage Kubernetes. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité. |
| `alert_policies` | `[]` | Yes | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs.** `health_check_config` et `startup_probe_config` dans ce groupe **ne sont pas utilisés**. Les sondes du backend proviennent de `startup_probe` et `liveness_probe`, affichées par le formulaire dans le **Groupe 14** (lab 14) : toutes deux utilisent TCP sur le port 6060, et la sonde de vivacité pilote également la sonde de disponibilité (readiness). Les valeurs par défaut de leur type indiquent HTTP `/api/health`, mais le commentaire du module indique que le backend ne possède pas un tel point de terminaison (il renvoie une erreur 404) — conservez TCP.

**Où pointe un test de disponibilité.** Lorsque la Gateway est activée, le test sonde l'hôte de la Gateway, ce qui mène au frontend. Le chemin par défaut de `uptime_check_config`, `/api/health`, n'existe pas dans Penpot ; utilisez `/`, auquel le frontend répond avec l'application Web.

#### Étape 1 — Configurer {#step-1--configure-7}

Vérifiez d'abord le chemin à travers la Gateway (une fois le certificat `ACTIVE`) :

```bash
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"      # 200
```

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/"           # the web app, served by the frontend
  check_interval = "60s"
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

**Update**. Un test de disponibilité et une règle d'alerte sont créés ; aucune modification de charge de travail. ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}{"\n"}{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}'
# tcpSocket port 6060 on all three
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** affiche le résultat du test provenant de plusieurs régions.

#### Pour aller plus loin {#explore-further-5}

- Modifiez `health_check_config.path` en `/nope` et appliquez : les sondes sur le pod ne changent pas — ce qui confirme que la variable est ici inerte.
- Le test de disponibilité surveille uniquement l'application Web : `/` répond même si le backend est potentiellement arrêté. Surveillez le backend via ses pods et ses logs (tâche 4).

#### Points de vigilance {#watch-out-for-7}

- Un test de disponibilité dont le chemin renvoie une erreur 404 déclenche des alertes en continu alors que Penpot est sain ; vérifiez d'abord le chemin, comme indiqué ci-dessus.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée.

#### Rétablir {#revert-7}

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec un remplacement à l'identique de la valeur par défaut `db-init`) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation. Penpot exécute ses propres migrations de base de données au démarrage. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | CronJobs à déployer aux côtés de Penpot. |
| `additional_services` | `[]` | **No** | Services Kubernetes supplémentaires à déployer aux côtés de Penpot. Le frontend et l'exportateur sont déjà inclus ; utilisez cette option pour tout service supplémentaire. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

**Sur ce module**, deux jobs s'exécutent toujours : le job `db-init` (`postgres:15-alpine`) de Penpot, qui crée le rôle et la base de données, et le job `penpot-first-admin`, qui s'exécute après lui et crée le premier compte sur un site qui n'en a pas. Les jobs que vous listez s'ajoutent à ceux-ci ; un job portant le même nom remplace celui intégré. Un chemin relatif `script_path` est résolu à partir du répertoire du socle (`modules/App_GKE`). Vos services auxiliaires sont ajoutés après le frontend et l'exportateur propres à Penpot, qui sont conservés.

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

**Update**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif de l'application (elle reçoit `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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
  curl -s -o /dev/null -w "%{http_code}\n" "http://$SERVICE-nginx:80"
# 200
```

#### Pour aller plus loin {#explore-further-6}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` force Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle provoque une erreur du plan en mentionnant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- L'un de vos jobs nommé `db-init` ou `penpot-first-admin` **remplace** le job intégré. Sans le job `db-init` de Penpot, un déploiement neuf ne dispose d'aucun utilisateur de base de données, et le backend ne peut pas démarrer.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods auxiliaires sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []     # your jobs go; Penpot's own stay
cron_jobs           = []
additional_services = []
```

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ses effets, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Ce que vous allez faire :** activer Binary Authorization et consulter la configuration du cluster et la règle du projet · constater que la règle par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active le déclencheur Cloud Build automatisé pour la CI/CD. |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée. |
| `github_token` | `""` | Yes | Token d'accès personnel GitHub (Personal Access Token). Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration du déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Active Google Cloud Deploy pour le pipeline géré. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien par soi-même : la règle par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque le cluster les vérifie et que la règle du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire prévient : non sécurisé pour les mises à jour). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La règle du projet reste inchangée. Environ 5 à 8 minutes.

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

**Cela ne bloque rien par soi-même.** Avec la règle par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la règle du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** builder et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-7}

- Une règle qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la règle, y compris les retours arrière. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-9}

- La règle Binary Authorization est un **singleton à l'échelle du projet** : son renforcement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé lors du plan — les releases proviennent exclusivement du pipeline.
- Avec Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans les espaces de noms propres à chaque étape.

#### Rétablir {#revert-9}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS mutualisé utilisé par l'application, prouver que les fichiers survivent au remplacement d'un pod, et constater que la VM NFS héberge également Redis.

**Ce que vous allez faire :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` à `REDIS_HOST` · définir l'échéance (deadline) du Job.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisionne un dossier réseau partagé (NFS). Requis lorsqu'aucun redis_host externe n'est fourni. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du conteneur pour le montage NFS. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **No** | Nom de la VM GCE NFS existante. Laissez vide pour la découvrir automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base de la VM GCE NFS lors de la création automatique. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce que fait NFS pour Penpot.** Le backend écrit les images et polices importées dans `<nfs_mount_path>/assets`,
et le frontend les sert depuis ce même partage, qui y est monté en lecture seule sur `/opt/data`. La VM du serveur
NFS fait également office d'hôte Redis par défaut pour Penpot ; l'étape 3 montre que `NFS_SERVER_IP` est égal à `REDIS_HOST`. Déplacer le
montage modifie uniquement le chemin à l'intérieur du backend : les fichiers restent sur le partage.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod est modifié et le pod est recréé (stratégie Recreate). Environ 5 minutes.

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

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-8}

- Définissez `enable_nfs = false` alors que `enable_redis = true` est défini et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` identiques montrent que NFS transporte à la fois Redis et les fichiers importés.
- Avec `enable_nfs = false` (et Redis désactivé ou pointé ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez plutôt un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** voir où Penpot conserve les fichiers importés, ajouter un bucket et un point de montage GCS Fuse, et chiffrer les buckets du module avec une clé gérée par le client (CMEK).

**Vous allez :** découvrir l'emplacement indiqué à Penpot pour stocker les imports · ajouter un bucket `media` et le monter sur `/srv/gcs` en tant qu'utilisateur attitré de Penpot · chiffrer les buckets avec CMEK.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer. |
| `gcs_volumes` | `[]` | **Non** | Montage de volumes GCS FUSE via le pilote CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Active le chiffrement CMEK des images de conteneur dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas -- vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas -- vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) pour le backend Penpot. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) pour le backend Penpot. |

**Où Penpot conserve les fichiers importés.** Le backend de Penpot stocke les images et les polices importées sous forme de fichiers sur le disque partagé (`PENPOT_OBJECTS_STORAGE_BACKEND = "fs"`, `PENPOT_OBJECTS_STORAGE_FS_DIRECTORY =
/mnt/nfs/assets`, Lab 13), et non dans un bucket. Le module crée tout de même le bucket `gcs-<service>-assets`, mais Penpot n'y écrit rien. D'après le code, les imports n'ont pas été testés lors du test du 08-09-2026.

`startup_probe` et `liveness_probe` se trouvent également dans ce groupe sur le formulaire ; il s'agit des sondes en direct du backend (TCP sur le port 6060), couvertes par le Lab 10.

#### Étape 1 — Configurer {#step-1--configure-11}

Trouvez l'utilisateur sous lequel le backend de Penpot s'exécute, pour les options de montage :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id        # note uid and gid
```

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "media"         # -> gs://gcs-<SERVICE>-media; do NOT reuse "assets"
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "media"                 # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid from the id output above
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne peuvent pas être modifiés sans risque). Un bucket et éventuellement une clé KMS sont créés, et le backend est recréé avec le conteneur secondaire (sidecar) Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Where Penpot keeps uploads, and which buckets exist
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep ^PENPOT_OBJECTS_STORAGE'   # fs, /mnt/nfs/assets
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"

# Upload an image in Penpot (drag one onto a file's canvas), then look for files
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /mnt/nfs/assets -type f | head'

# The new mount
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="yaml(versioning,default_kms_key)"
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-media/probe.txt"                         # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir à l'intérieur du conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-9}

- Supprimez les options `uid`/`gid`/mode et relancez l'apply : sur un Deployment, le montage appartiendra alors à root, et un processus sans privilèges renverra généralement `Permission denied`.
- Le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- **N'ajoutez pas `assets` à `storage_buckets`.** Votre entrée remplacerait celle du module.
- `storage_buckets` n'est **pas** modifiable sans risque et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée efface le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — veillez à toujours réénumérer `implicit-dirs` et les TTL de cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne changent rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-media and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** identifier l'identité de la base de données de Penpot, l'exposer sous des noms de variables d'environnement supplémentaires, et faire pivoter son mot de passe sans interrompre Penpot.

**Vous allez :** consulter les variables à partir desquelles le backend construit sa connexion · ajouter des alias `PENPOT_DB_*` · constater que `db_name` et `db_user` ne désignent rien · activer la rotation automatique et exécuter un cycle complet de rotation.
**Durée :** 30–40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, ce qui ne laisse aucune possibilité de retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce comportement est DIFFÉRENT de celui de enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `db_name` | `"penpot"` | Oui | Nom de la base de données PostgreSQL à créer (ex. 'penpot'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur portent le nom du déploiement. |
| `db_user` | `"penpot"` | Oui | Utilisateur de base de données pour Penpot (ex. 'penpot'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur portent le nom du déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation automatique des plugins MySQL. Non applicable pour Penpot (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable pour Penpot. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer les pods. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant l'utilisateur de la base de données. |

**Comment Penpot accède à sa base de données.** Le socle crée la base de données et l'utilisateur sous des noms dérivés du nom du service et injecte `DB_NAME`, `DB_USER`, `DB_PASSWORD` et `DB_IP` (`127.0.0.1`, le sidecar proxy). Le wrapper de démarrage du backend combine `PENPOT_DATABASE_URI = postgresql://$DB_IP:5432/$DB_NAME` ainsi que le nom d'utilisateur et le mot de passe à partir de ces éléments. **`db_name` et `db_user` ne désignent rien**, quelles que soient leurs descriptions. Les cinq paramètres `db_*_env_var_name` sont actifs : chacun ajoute une variable supplémentaire transportant la même valeur. Penpot ne nécessite aucune extension PostgreSQL.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "PENPOT_DB_HOST_ALIAS"
db_port_env_var_name           = "PENPOT_DB_PORT_ALIAS"
db_user_env_var_name           = "PENPOT_DB_USER_ALIAS"
db_password_env_var_name       = "PENPOT_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "PENPOT_DB_NAME_ALIAS"
db_name                        = "labdb"                  # to prove it is inert
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le job de rotation `<service>-pw-rotator` ainsi que le déclencheur Eventarc `<service>-pw-rot-trigger`, et redémarre le backend avec les variables d'alias. 8–15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases equal the standard variables; DB_NAME is still the service-derived name, not labdb
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$PENPOT_DB_HOST_ALIAS $DB_NAME=$PENPOT_DB_NAME_ALIAS $DB_USER=$PENPOT_DB_USER_ALIAS"'
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labdb   # 0
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant un cycle de rotation de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart the backend so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl logs -n "$NS" "$WL" -c "$APP" --since=10m | grep -i -E "password authentication|PSQLException" || echo "no DB auth errors"
```

Connectez-vous ensuite sur `$FRONT` et ouvrez votre liste de projets, qui lit la base de données.

#### Points de vigilance {#watch-out-for-12}

- **Redémarrage après une rotation.** Le backend en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions à la base de données émanant de ce pod risquent d'échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien ; les connexions échouent jusqu'à ce que le job de configuration de la base de données soit relancé (tâche 3). La rotation est la méthode prise en charge pour modifier le mot de passe.

#### Rétablir {#revert-12}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), remettre les cinq paramètres `db_*_env_var_name` à `""`, `db_name = "penpot"`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'export de la base de données, effectuer une sauvegarde à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning du CronJob de sauvegarde et la durée de rétention · exécuter un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir quel fichier une restauration lit réellement.
**Durée :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées de la base de données. (ex. '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde. |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique de la sauvegarde de la base de données lors du déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser à `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non une URI gs:// : le module construit lui-même l'URI. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (ex. 'backup.sql', '2024-01-15-dump.sql.gz') |

**`backup_file` est le fichier lu lors d'une restauration**, sous forme de nom de fichier simple dans `gs://gcs-$SERVICE-backups/` (valeur par défaut `backup.sql`). Rien ne prépare ce fichier pour Penpot ; par conséquent, une restauration nécessite que vous ayez préalablement téléversé votre propre dump sous ce nom. La sauvegarde couvre la base de données, le disque partagé contenant les images et polices téléversées par Penpot, ainsi que les buckets du module (`backup_include_buckets`, activés par défaut).

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-10}

- **Restaurer via le module (non exécuté sur ce module).** Téléversez un dump PostgreSQL en tant que `gs://gcs-$SERVICE-backups/backup.sql`, définissez `enable_backup_import = true` (avec `backup_source = "gcs"`, `backup_format = "sql"`) et appliquez, puis remettez-le à `false`. Une restauration ne s'effectue que sur une base de données sans tables ; utilisez-la donc sur un nouveau site.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-13}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- Un dump de la base de données seul ne contient pas les images téléversées ; l'archive écrite par le job de sauvegarde, en revanche, les contient.
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-13}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données Penpot pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre a de l'importance · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre d'exécution.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS. |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-14}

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

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-11}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quels cas root est nécessaire.

#### Points de vigilance {#watch-out-for-14}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Ne modifiez pas les tables propres de Penpot de cette manière : ses migrations gèrent ce schéma.
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fera en sorte que le Job ne trouve rien.

#### Rétablir {#revert-14}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** inspecter la passerelle (Gateway) que ce module déploie par défaut, voir ce qu'elle dessert réellement et contrôler son IP statique.

**Vous allez :** lire la passerelle (Gateway), la route et le certificat · voir le site répondre en https et l'ancienne adresse y rediriger · voir ce que change la désactivation de la passerelle.
**Durée :** 30 à 40 min · **Coût :** la passerelle (un équilibreur de charge applicatif externe global et une IP statique globale) est déjà facturée dans la configuration de base · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Activer un domaine personnalisé via l'API Kubernetes Gateway avec des certificats SSL. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'application. (ex. ['penpot.example.com']) |
| `reserve_static_ip` | `true` | Yes | Réserver une IP externe statique pour une configuration de point de terminaison prévisible. |
| `static_ip_name` | `""` | **No** | Nom de l'IP statique réservée. Laisser vide pour une génération automatique. |

**Ce que dessert la passerelle par défaut.** `enable_custom_domain = true` étant la valeur par défaut, la passerelle existe dès le premier déploiement. Elle mène au frontal (frontend), dont le serveur nginx transmet `/api`, `/assets` et le WebSocket au dorsal (backend) à l'intérieur du cluster.

**Quand le passage au https se produit.** Le certificat n'est émis qu'après le premier déploiement ; par conséquent, un nouveau site démarre sur son adresse http non chiffrée. La première mise à jour (**Update**) après que le certificat est devenu ACTIVE déplace le site : son adresse publique devient `https://$HOST`, et l'ancienne adresse répond à chaque requête par une redirection 308 vers celle-ci. Un site installé avant cette fonctionnalité nécessite deux mises à jour, espacées d'une dizaine de minutes : la première dirige le protocole https vers les pages, la seconde déplace le site. Si une mise à jour s'arrête avec une erreur pendant le déplacement, relancez-la ; l'ancienne adresse continuera de fonctionner jusque-là. La sortie `https_status` indique pourquoi un site est, ou n'est pas encore, en https. Avec votre propre domaine, le changement attend que le domaine pointe vers la passerelle. Avec `enable_cloud_deploy = true`, les pages restent sur l'adresse non chiffrée, car la passerelle mène alors à une étape du dorsal.

**Ne vous connectez pas tant que le site est en http :** le mot de passe circule en clair. Attendez que `https_status` indique `https answers`.

**Modifier le domaine d'un site déjà en https** l'interrompt le temps de la mise à jour : l'ancien nom cesse de fonctionner immédiatement. Si cette mise à jour échoue, relancez-la ; d'ici là, le site sera inaccessible. Ensuite, le site est en http jusqu'à ce que le nouveau certificat soit prêt, et la mise à jour suivante le fait passer en https.

#### Étape 1 — Configurer {#step-1--configure-15}

Rien à modifier pour la première partie : inspectez la configuration de base.

#### Étape 2 — Appliquer {#step-2--apply-15}

Aucune.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'     # TCP, mirroring the liveness probe

OLD="http://$(kubectl get svc "$SERVICE-frontend" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')"

# The pages have their own Service behind the Gateway
kubectl get httproute -n "$NS" -o jsonpath='{range .items[0].spec.rules[*]}{.backendRefs[0].name}{"\n"}{end}'   # the last one: $SERVICE-frontend-pages

# After the certificate is ACTIVE and one more Update:
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$OLD/"      # 308 https://<a-b-c-d>.nip.io/
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                  # 200: Penpot
```

Résultat attendu : la passerelle dessert Penpot, et l'ancienne adresse du frontal redirige uniquement vers celle-ci.

#### Pour aller plus loin {#explore-further-12}

- **Désactiver la passerelle** (`enable_custom_domain = false`, non compatible avec la mise à jour sécurisée) : la passerelle, le certificat et l'IP globale sont supprimés. Le Service dorsal suit alors `service_type` (`LoadBalancer`) avec sa propre IP régionale réservée — une seconde adresse publique pour l'API. Définissez `service_type = "ClusterIP"` en même temps si vous ne le souhaitez pas. L'application Web revient à son adresse http non chiffrée.
- `static_ip_name` renomme l'IP de la passerelle (nouvelle adresse, nouvel hôte `nip.io`, nouveau certificat).
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change.

#### Points de vigilance {#watch-out-for-15}

- Une nouvelle passerelle peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes.

#### Rétablir {#revert-15}

```hcl
enable_custom_domain = true
service_type         = "LoadBalancer"
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'un utilisateur n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement, la création programmatique est dépréciée) ; la Gateway active (l'élément `enable_custom_domain = true` du lab 19, ou l'élément `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans configuration externe : les vérifications au moment du plan de l'étape 2 s'exécutent même sans cela.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy pour l'authentification via la Gateway Kubernetes. |
| `iap_authorized_users` | `[]` | Oui | Adresses e-mail des utilisateurs autorisés à accéder via IAP. |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requin lorsque enable_iap a la valeur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap a la valeur true. |

**Ce qui est couvert.** IAP se place sur la Gateway, en amont des pages et de l'API. L'ancienne adresse http du frontend ne fait que rediriger tant qu'IAP est activé, et ce également avant que https ne soit prêt. La connexion Google en elle-même n'a pas été testée sur ce module.

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Interne* si votre projet se trouve dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et lancez un **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur Penpot. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-13}

- Essayez `enable_cdn = true` avec IAP activé : le plan échoue avec l'erreur *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-16}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir la section *Explore further* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les associez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui donne également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-16}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau le code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** Pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours son propre élément `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge. |
| `enable_redis` | `true` | Oui | Active Redis en tant que bus d'événements de publication/abonnement (pub/sub) WebSockets pour Penpot. Obligatoire pour la collaboration en temps réel. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide pour les instances sans authentification. Définir une valeur MODIFIE également ce que le module socle injecte : tant que ce champ est vide, le module socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Redis est obligatoire pour Penpot** — la collaboration en temps réel et l'exportateur l'utilisent. Les wrappers de démarrage du backend et de l'exportateur définissent `PENPOT_REDIS_URI` : lorsque le Redis partagé du tenant possède un mot de passe, à partir de l'adresse de la plateforme qui le détient ; avec l'élément `redis_auth` défini, à partir du secret que le module construit avec votre mot de passe ; sinon en tant que `redis://$REDIS_HOST:$REDIS_PORT/<database>` sans mot de passe. L'élément `redis_auth` décrit un serveur Redis qui vous appartient : définissez-le conjointement avec `redis_host`. Cela a été lu à partir du code et non testé. Avec le mot de passe fictif de l'étape 1, Penpot ne peut pas utiliser Redis : lisez les variables, puis effectuez un retour arrière.

**Cloud Armor et le CDN** (`enable_cloud_armor`, `admin_ip_ranges`, `enable_cdn`) se trouvent également dans ce groupe. Ils s'attachent à la Gateway, en amont des pages et de l'API ; l'ancienne adresse http ne fait que rediriger tant que Cloud Armor est activé. L'élément `cloud_armor_policy_name` n'est pas utilisé. Pour observer le mécanisme, définissez `enable_cloud_armor = true` avec votre plage dans `admin_ip_ranges` et lisez la règle en retour avec `gcloud compute security-policies list --project="$PROJECT"`. L'application d'une règle prend quelques minutes.

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_redis = true
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Le Secret explicite est mis à jour et le pod est redémarré (rolling update). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6379
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la configuration de référence, où `REDIS_URL` était présent et `REDIS_AUTH` absent.

#### Pour aller plus loin {#explore-further-14}

- Ne définissez pas `enable_redis = false` : le backend de Penpot se replie alors de toute façon sur l'IP du serveur NFS pour Redis, et la collaboration en dépend.
- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un service Redis géré.

#### Points de vigilance {#watch-out-for-17}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et ne provoque d'échec qu'au sein de l'application. Lorsque la segmentation réseau (lab 6) est activée, la NetworkPolicy autorise le trafic sortant vers l'hôte Redis configuré.

#### Rétablir {#revert-17}

```hcl
redis_auth = ""
```

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les Cloud Audit Logs détaillés pour le projet et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai, les violations VPC-SC sont consignées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP du projet. |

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

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$FRONT/" >/dev/null           # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut perturber simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne parque pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une courte interruption).

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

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

6. **Relancer un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "migrat|PSQLException|password authentication" | tail -5
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Penpot backend (JVM) log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="penpot"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche l'utilisation du processeur, de la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requête, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (plan)** avec la mention *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique un **arrêt par la sonde**, et non un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du pod (Task 2, step 3).
- **L'application web de Penpot se charge mais la connexion ou l'édition échoue, ou le journal du backend affiche des erreurs de base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle NetworkPolicy de Cloud SQL. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan plutôt que de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en crée pas un), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota processeur du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP traversant l'équilibreur de charge.
- **Un paramètre a été appliqué ("applied") mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec "Missing Resource Identity After Update" :** un bogue du fournisseur. Exécutez **Update** à nouveau sans modification ; lors des tests, la deuxième exécution s'est déroulée avec succès dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module fait cela pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques aux paramètres.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les IP statiques, la stratégie Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que laissent les labs pratiques — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 8 | Secret `penpot-smtp-password` que vous avez créé | `gcloud secrets delete penpot-smtp-password --project="$PROJECT"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clé dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL préparé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lorsque la passerelle est supprimée |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; stratégie de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Remarques spécifiques à Penpot pour les tâches 3 à 6 {#penpot-specific-notes-for-tasks-36}

- **Quelle adresse ouvrir.** `$FRONT` jusqu'à ce que le site soit en https, puis l'adresse de la passerelle
  `https://$HOST` ; l'ancienne adresse y redirige (Lab 19).
- **Mise à niveau de Penpot.** Épinglez `application_version` (Lab 3) ; les trois images évoluent ensemble et le
  backend applique ses migrations au démarrage. Effectuez d'abord une sauvegarde (Lab 17).
- **Backend non Ready.** Lisez son journal (log) : une erreur de base de données indique le sidecar proxy ou `db-init` ; une
  erreur Redis indique que la VM NFS/Redis est arrêtée ou que `redis_host` est erroné (Lab 21) ; un conteneur arrêté
  pour cause de mémoire indique que `jvm_max_heap` ne convient pas à `memory_limit` (Labs 4–5).
- **Échec des exportations.** Vérifiez que `$SERVICE-exporter` est en cours d'exécution et que le `PENPOT_EXPORTER_URI`
  du backend pointe vers celui-ci (Tâche 2).
- **Échec des transferts (uploads).** Vérifiez que le disque partagé est monté dans le backend sur `/mnt/nfs` et dans le
  frontend sur `/opt/data` (Lab 13).
- **Suppression.** La suppression du déploiement supprime la base de données Penpot, son dossier sur le disque partagé contenant
  les transferts, ses buckets (y compris les sauvegardes) et l'IP du frontend. Effectuez d'abord une sauvegarde (Lab 17) et copiez-la
  en dehors du projet.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels basculements (toggles) create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité (impersonation) lors de l'appel aux API GCP depuis des scripts shell. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple situé dans le bucket de sauvegardes. Modifier ceci ne change rien ; la variable est conservée afin que les configurations existantes continuent d'être analysées. |
| `application_database_name` | `"gkeappdb"` | Oui | **Inerte** : la base de données est toujours nommée d'après `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Oui | **Inerte** : l'utilisateur est toujours nommé d'après `SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description en texte libre pour la plateforme et la documentation. |
| `application_display_name` | `"App_GKE Application"` | Oui | Nom lisible par l'homme utilisé dans le titre du tableau de bord de surveillance et la description de l'IP statique. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre du chemin de socket. Sur GKE, le proxy écoute sur la boucle locale TCP (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_image` | `""` | Oui | URI d'image pour `prebuilt`, ou image source lors de la mise en miroir. |
| `container_image_source` | `"custom"` | Oui | `custom` effectue les builds avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue s'il est vide). |
| `container_protocol` | `"http1"` | Oui | `h2c` annonce `appProtocol: kubernetes.io/h2c` sur le port de service afin que les backends de la passerelle parlent HTTP/2 en clair (gRPC). |
| `container_resources` | voir `variables.tf` | Oui | Limites plus `cpu_request`, `mem_request` optionnels (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Les requêtes utilisent les limites par défaut. |
| `database_type` | `"POSTGRES"` | **Non** | `POSTGRES`, `MYSQL`, une version épinglée telle que `POSTGRES_17`, ou `NONE`. `NONE` nécessite également `enable_cloudsql_volume = false` (vérification au moment du plan). Modifier le moteur ultérieurement dirige l'application vers une base de données différente et vide. |
| `enable_postgres_extensions` | `false` | Oui | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (par exemple, 'POSTGRES', 'POSTGRES_17'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante PostgreSQL lorsque la valeur est true). La liste des extensions et l'indicateur d'activation sont injectés depuis la configuration du module d'application lorsque ce module socle est appelé à partir d'un wrapper tel que Django_GKE ; définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai externe du build. Définissez-le au moins sur la durée d'exécution propre du job plus une marge. |
| `network_name` | `""` | Oui | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Requiert enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est déduite de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non directement à partir de cette variable. Définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc le définir n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget calendaire pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — selon le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminez les alertes de surveillance vers les équipes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommez ce que voient les opérateurs, fixez la version de Penpot pour les trois images et comprenez quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionnez et mettez à l'échelle le backend Penpot avec le HPA, ajoutez un budget de perturbation et redimensionnez un pod en cours d'exécution |
| Lab 5 — Environment Variables & Secrets | Injectez une configuration simple et des secrets Secret Manager dans le pod, et observez les valeurs d'apparence sensible être automatiquement converties en Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurez le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouillez l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un cycle écriture-redémarrage-lecture |
| Lab 8 — Module settings | Fournissez à Penpot un serveur SMTP pour les invitations et la réinitialisation des mots de passe, ainsi que le mot de passe requis |
| Lab 10 — Observability | Découvrez quels paramètres de sonde sont actifs, et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécutez des Jobs d'initialisation ordonnés, un CronJob planifié et un service compagnon que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la stratégie ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Déplacez le montage NFS partagé, prouvez que les fichiers survivent à un redémarrage et observez les deux rôles d'NFS pour Penpot |
| Lab 14 — Cloud Storage | Découvrez où Penpot stocke les fichiers téléversés, ajoutez un bucket et un montage GCS Fuse, et chiffrez les buckets avec des CMEK |
| Lab 16 — Database Backend | Trouvez la base de données et les identifiants de Penpot, ajoutez-leur des alias de variables d'environnement et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 17 — Backup & Maintenance | Programmez le CronJob d'export de la base de données, exécutez une sauvegarde à la demande et identifiez le fichier qu'une restauration lit réellement |
| Lab 18 — Custom SQL Scripts | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Inspectez la Gateway créée par défaut par le module, observez le passage du site en https et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Activez IAP pour l'application web et l'API de Penpot |
| Lab 21 — Redis Cache | Découvrez les variables Redis dont dépend Penpot et la manière dont un mot de passe Redis parvient au backend ; lisez ce que Cloud Armor couvrirait |
| Lab 22 — VPC Service Controls & Audit Logging | Activez l'audit des journaux du projet ; examinez un périmètre VPC Service Controls en mode simulation (dry-run) |
