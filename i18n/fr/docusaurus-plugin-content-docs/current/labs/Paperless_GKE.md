---
title: "Paperless-ngx sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Paperless-ngx sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Paperless_GKE.md @ ce7fdd13 sha256:0ad3cd2806f4 -->

# Paperless on GKE Autopilot — Guide de lab {#paperless-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Paperless_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, la plus grande partie étant consacrée à l'attente du premier
déploiement et du certificat de la Gateway ; chaque lab thématique 15 à 40 minutes ; l'ensemble des labs de bout en bout environ
9 à 10 heures.

Paperless-ngx est un système de gestion de documents open-source : il ingère des documents numérisés ou importés, exécute une reconnaissance optique de caractères (OCR) dessus (Tesseract) et les rend interrogeables et étiquetables via une interface web et une API REST. Le module **Paperless on GKE Autopilot** le déploie sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, adossé à Cloud SQL pour PostgreSQL 15 via un sidecar Cloud SQL Auth Proxy, avec une Gateway, un certificat géré par Google et un nom d'hôte `nip.io` en façade. Il s'agit d'un wrapper léger. Les éléments spécifiques à Paperless proviennent de la configuration partagée de l'application Paperless : une image personnalisée construite `FROM ghcr.io/paperless-ngx/paperless-ngx` dont le script de démarrage mappe les variables `DB_*` de la plateforme sur les noms propres `PAPERLESS_DB*` de Paperless, puis passe le relais au superviseur de processus de l'image (`/init`, s6-overlay), qui lance le serveur web (port 8000) et les workers d'arrière-plan de Paperless (le worker de tâches Celery, le planificateur et le consommateur de documents) dans le même conteneur ; le job `db-init` qui crée le rôle et la base de données ; ainsi que deux secrets générés, la clé secrète `PAPERLESS_SECRET_KEY` de Paperless et le mot de passe du premier administrateur. Les documents stockés vont dans un bucket Cloud Storage, `media`, monté avec GCS Fuse sur `/usr/src/paperless/media`, la racine des médias de Paperless. Le broker de Celery est le serveur Redis situé sur la machine virtuelle NFS partagée. Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités documentaires de Paperless. Il s'agit de plusieurs labs en un : chacun déploie et vérifie un socle de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1–2).** Déployer une référence avec les valeurs par défaut et la vérifier, incluant la première connexion en tant qu'utilisateur administrateur généré. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Paperless avec les valeurs par défaut, se connecter en tant qu'administrateur généré via la Gateway, et identifier chaque ressource créée | 35–50 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et voir ce que `application_version` modifie ou non | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurez le Service Kubernetes (affinité), la stratégie de déploiement et le délai de grâce, et verrouillez l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica, le placer là où Paperless conserve son index de recherche, et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Go par réplica) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajoutez un test de disponibilité et une alerte personnalisée, et découvrez quels paramètres de sonde de ce groupe sont inactifs | 20 min | Petit (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage et voir pourquoi NFS est également ce qui fournit Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Ajoutez un bucket et un point de montage GCS Fuse sans perdre le montage media, chiffrez avec CMEK et ajustez les sondes qui pilotent le contrôle de santé de la Gateway | 35 min | Petit (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--module-settings-group-15) | 15 | Configurer le fuseau horaire et la langue OCR de Paperless, et apprendre quels paramètres d'utilisateur administrateur ne s'appliquent qu'une seule fois | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Trouver l'identité de la base de données de Paperless, ajouter des alias de variables d'environnement, et exécuter une rotation de mot de passe de bout en bout | 40 min | Petit (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifiez le CronJob d'export de la base de données, exécutez une sauvegarde à la demande et voyez quel fichier une restauration lit | 25 min | Petit (bucket de sauvegarde) | Un dump personnel à restaurer (facultatif) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Lisez la Gateway existante du socle, déplacez-la vers votre propre domaine et maintenez la connexion active | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir l'unique variable Redis que Paperless lit et pourquoi deux déploiements Paperless d'un même tenant partagent une file d'attente, et attacher une WAF Cloud Armor à la Gateway | 30 min | Oui (règle Armor) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Paperless depuis la plateforme RAD, se connecter en tant qu'administrateur généré et localiser l'ensemble des ressources provisionnées.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL,
  Redis/NFS, Artifact Registry et les comptes de service partagés dont dépend
  ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme
  détecte automatiquement s'il existe déjà dans le projet cible et, sinon, le
  provisionne avant ce module (voir la tâche 1).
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
export APP="paperless"          # application_name (Group 3) — change if you chose another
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

`NS`, `SERVICE`, `PREFIX` et `DB_SECRET` sont vides tant que le premier déploiement n'est pas terminé ; relancez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, donc la tâche 1 y affecte également `LB_IP`.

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

Ce que les valeurs par défaut vous procurent : un réplica Paperless (2 vCPU / 2 Go) avec un HPA dont la limite basse et la limite haute sont toutes deux fixées à 1 (chaque réplica exécute le planificateur de tâches, le récupérateur de courrier et le consommateur de dossiers de Paperless, la valeur par défaut est donc d'un réplica) ; un Deployment doté de la stratégie de mise à jour `Recreate` (car NFS est monté sur `/mnt/nfs`) ; un sidecar Cloud Auth Proxy, permettant à Paperless de joindre PostgreSQL sur `127.0.0.1` ; une Gateway avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets `PAPERLESS_SECRET_KEY`, admin-password et database-password dans Secret Manager ; le bucket `gcs-<service>-media` monté sur `/usr/src/paperless/media` ainsi que la ressource `gcs-<service>-backups` du socle ; un CronJob nocturne d'export de base de données ; et `PAPERLESS_REDIS` pointant vers le serveur Redis sur la VM NFS.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Paperless-ngx (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Paperless avec Cloud Build, crée les secrets, l'espace de noms, les Secret Kubernetes synchronisés depuis Secret Manager ainsi que les buckets, et exécute les jobs uniques : `nfs-setup` et `db-create` du socle, suivis de `db-init` de Paperless. Enfin, elle crée le Deployment, dont le premier démarrage exécute les migrations de Paperless et crée l'utilisateur administrateur avant que le serveur web ne réponde (la sonde de disponibilité (readiness) accorde environ 6 minutes après un délai de 60 secondes), ainsi que la Gateway. Un premier déploiement prend généralement **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de variables d'environnement de **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `DB_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est active, le service Paperless est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`. Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et le certificat `nip.io` met généralement 10 à 60 minutes à devenir `ACTIVE` ; patientez avant d'effectuer un diagnostic.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources. Utilisé comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région. (ex. : 'us-central1') |
| `project_id` | *(required)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Paperless est opérationnel via la Gateway. `/accounts/login/` est le chemin de la sonde de vivacité et répond 200 sans session ; `/` y redirige :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/"     # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                    # expect 302
   ```

   L'enregistrement de test a mesuré ces deux réponses au niveau du réplica (302 pour `/`, 200 pour `/accounts/login/`).

2. Vérifiez le câblage attribué à Paperless. `kubectl exec` lance un nouveau processus avec les variables du conteneur, ce qui les affiche bien que le PID 1 soit le superviseur s6 :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo PAPERLESS_URL=$PAPERLESS_URL; echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo PAPERLESS_REDIS=$PAPERLESS_REDIS NFS=$NFS_SERVER_IP'
   ```

   Attendez-vous à ce que `PAPERLESS_URL` et `GKE_SERVICE_URL` soient tous deux `https://<ip-with-dashes>.nip.io` (identique à `$URL`), que `DB_HOST=127.0.0.1` (le sidecar proxy) soit présent, que `DB_NAME`/`DB_USER` soient égaux au nom du service avec des traits de soulignement, et que `PAPERLESS_REDIS=redis://<NFS VM IP>:6379` possède la même IP que `NFS_SERVER_IP`. Les variables `PAPERLESS_DB*` lues par Paperless sont définies par le script de démarrage et n'apparaissent pas ici.

3. Vérifiez le chemin de la sonde au niveau du pod, de la manière dont kubelet l'appelle, sans suivre les redirections. La vérification de santé de la Gateway nécessite un code 200 littéral :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
     "import http.client as h; c=h.HTTPConnection('127.0.0.1',8000,timeout=5); c.request('GET','/accounts/login/'); print(c.getresponse().status)"
   # 200
   ```

4. Connectez-vous. Récupérez le mot de passe généré et ouvrez `$URL` dans un navigateur :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~paperless-admin-password" --format="value(name)" --limit=1)"
   ```

   Connectez-vous en tant que `admin`. Téléchargez ensuite un petit PDF ou une image (**Documents → Upload**, ou glissez-le sur le tableau de bord) et attendez qu'il apparaisse dans la liste des documents — le lab 14 l'utilise.

**Connectez-vous via l'adresse approuvée par Paperless.** Paperless dérive ses origines approuvées pour les formulaires à partir de `PAPERLESS_URL`, que le module définit sur une seule URL, celle affichée ici sous le nom de `$URL`. Conformément au contrôle d'origine de Django, un formulaire envoyé en HTTPS depuis n'autre adresse — l'IP nue de la Gateway, un domaine personnalisé (lab 19) — est refusé avec l'erreur **403 CSRF verification failed**, même si les pages se chargent. Ce comportement n'a pas été reproduit sur ce module.

5. Découvrez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~paperless" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne faites pas pivoter le secret de clé Paperless** (`…-paperless-key`) à la légère : il s'agit de la clé secrète Django `SECRET_KEY` de Paperless ; une nouvelle clé déconnecte tous les utilisateurs.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs auxquels l'accès au projet Google Cloud et aux alertes de surveillance doit être accordé. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "Paperless"
```

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord nommé d'après `display_name` (`Paperless-ngx - Document Management System …`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/accounts/login/" >/dev/null; done`) pour voir les panneaux de requêtes et de CPU bouger.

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

> **Objectif :** Modifier ce que les opérateurs voient concernant Paperless sans perturber aucun nom de ressource, identifier quel champ d'identité ne doit jamais changer, et découvrir ce que fait `application_version` dans ce module.

**Vous allez :** définir un nom d'affichage et une description et voir où ils apparaissent · comprendre pourquoi `application_name` est fixe · constater que `application_version` réétiquette l'image sans choisir la version de Paperless.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du lab 2 permet d'afficher le tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"paperless"` | **Non** | Identifiant interne de l'application. Doit être en minuscules, commencer par une lettre et ne pas contenir d'espace (par exemple, « paperless »). |
| `display_name` | voir `variables.tf` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'UI de la plateforme (par exemple, « Paperless-ngx Document Manager »). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image conteneur. (par ex., '2.13.5', 'latest') |

**Ce que fait réellement chaque paramètre dans ce module.** `display_name` nomme le tableau de bord de surveillance du déploiement ; `description` est enregistré sur la charge de travail. `application_display_name` et `application_description` (Annexe) ne sont pas transmis et ne modifient rien.
- `application_version` devient le **tag** d'image et la variable `APP_VERSION`, et toute modification déclenche un build et une nouvelle révision. Cela ne choisit **pas** la version de Paperless : le Dockerfile de la configuration Paperless lit un argument de build nommé `APPLICATION_VERSION` pour sa ligne `FROM`, et le socle transmet la version uniquement sous forme de `APP_VERSION`. Chaque build part donc de `ghcr.io/paperless-ngx/paperless-ngx:latest`, peu importe ce que vous saisissez ici, et un nouveau build peut vous faire passer à une version plus récente de Paperless sans avertissement.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name = "Paperless GKE (lab)"                  # shows up in the dashboard title
description  = "Paperless GKE lab walkthrough"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Le tableau de bord est mis à jour sur place ; aucun déploiement progressif. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Paperless GKE (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Changement de version :** définissez `application_version = "v4.2.0"`. Cloud Build s'exécute, le tag de l'image devient `v4.2.0` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`) et le pod est remplacé — mais la version signalée par Paperless (au bas de la barre latérale) est celle à laquelle se trouvait `ghcr.io/paperless-ngx/paperless-ngx:latest` au moment du build.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier apply.** Les deux sont intégrés dans chaque nom de ressource, y compris le bucket de médias.
- Chaque nouveau build peut récupérer une version plus récente de Paperless, dont les migrations s'exécutent alors sur votre base de données ; effectuez d'abord une sauvegarde (lab 17). La stratégie `Recreate` entraîne également une courte indisponibilité lors de chaque déploiement.

#### Rétablir {#revert-1}

```hcl
display_name        = "Paperless-ngx - Document Management System"
description         = "Paperless-ngx - open-source document management system with OCR, full-text search, and automated tagging"
application_version = "latest"     # only if you changed it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** consulter le HPA (un seul pod par défaut), puis augmenter vous-même sa limite basse et sa limite haute et observer l'apparition d'un deuxième pod · augmenter le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et le voir être remplacé · constater que le plan refuse un VPA dont le minimum est supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour les ressources CPU/mémoire demandées (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définir sur true pour déployer l'infrastructure de l'application. Si false, seules les ressources partagées sont créées. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical de pods (VPA). Lorsqu'il est activé, le HPA basé sur le processeur/la mémoire est désactivé pour éviter les conflits. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définissez sur 1 ou plus pour garantir que Paperless-ngx est toujours disponible (par exemple, 1). |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coût. Doit être supérieur ou égal à min_instance_count. Par défaut 1 : chaque conteneur exécute le planificateur de tâches, le récupérateur d'e-mails et le consommateur de dossiers de Paperless, de sorte qu'avec plus d'un réplica, le même e-mail ou document peut être traité plusieurs fois. N'augmentez cette valeur que si vous l'acceptez (par exemple, 1). |
| `timeout_seconds` | `300` | Oui | Délai d'expiration de la requête en secondes (0-3600). L'OCR sur les grands documents peut être lente ; 300 s ou plus recommandés. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy dans le pod GKE, permettant des connexions sécurisées par socket Unix à Cloud SQL. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de GHCR. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU pour chaque instance de conteneur. L'OCR est gourmande en CPU ; 2 vCPUs recommandés (par exemple, « 2000m »). |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire pour chaque instance de conteneur. (par ex., '2Gi') |
| `container_port` | `8000` | Oui | Port TCP sur lequel le serveur gunicorn de Paperless-ngx écoute à l'intérieur du conteneur. Par défaut : 8000. |
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget pour garantir une disponibilité minimale des pods lors de la maintenance des nœuds. |
| `pdb_min_available` | `1` | Oui | Nombre minimal de pods qui doivent rester disponibles pendant les perturbations. Utilisé uniquement lorsque enable_pod_disruption_budget est true. (par ex., 1) |

**Remarques spécifiques au module.** Sur ce module, `cpu_limit` et `memory_limit` sont les paramètres de taille en direct ; ils parviennent au pod via la configuration de Paperless, et le paramètre `container_resources` du socle (qui est ici une variable de câblage de la plateforme) est ignoré. `container_port` doit rester `8000`, là où Paperless écoute (`PAPERLESS_PORT`). `enable_pod_disruption_budget` crée un PodDisruptionBudget (`<PREFIX>-pdb`) exigeant `pdb_min_available` pods lors des perturbations volontaires telles que les mises à niveau de nœuds ; le socle ne le crée que lorsque `max_instance_count` est supérieur à 1, donc pas avec la valeur par défaut de 1.

**Un seul pod Paperless est la valeur par défaut (`max_instance_count = 1`), et ce pour une bonne raison.** Chaque pod exécute son propre serveur web, worker Celery, planificateur de tâches, récupérateur d'e-mails et consommateur de dossiers sur la même file d'attente Redis et la même base de données. Par conséquent, avec plusieurs pods, le même e-mail ou document peut être pris en compte plusieurs fois. Les sessions et les documents sont partagés (PostgreSQL et le bucket media), mais Paperless conserve également son index de recherche et son modèle de classification sous `PAPERLESS_DATA_ROOT` (`/usr/src/paperless/data`), qui dans ce module se trouve sur le propre disque de chaque pod. D'après le code, un document indexé par le worker d'un pod ne se trouve donc pas dans l'index d'un autre pod, et un nouveau pod démarre sans aucun index. Ce comportement n'a pas été mesuré. N'augmentez `max_instance_count` que si vous acceptez ces deux aspects. Le lab 7 montre comment attribuer un disque persistant à ce répertoire.

#### Étape 1 — Configurer {#step-1--configure-2}

Lisez d'abord la valeur par défaut : `kubectl get hpa "$SERVICE" -n "$NS"` affiche `MINPODS 1  MAXPODS 1`.

Les valeurs ci-dessous augmentent `max_instance_count` au-delà de la valeur par défaut de manière délibérée, afin de voir le HPA à l'œuvre. Pendant que deux pods s'exécutent, chacun récupère des e-mails et des documents, de sorte qu'un même e-mail ou document peut être pris en compte plusieurs fois. Effectuez cette manipulation sur un déploiement de lab et annulez-la ensuite.

```hcl
min_instance_count = 2          # HPA floor: a second pod starts (opt-in; the default is 1)
max_instance_count = 5          # HPA ceiling / cost cap (opt-in; the default is 1)
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"   # the pod is replaced with this size (see Verify)
memory_limit       = "4Gi"
enable_pod_disruption_budget = true   # created only while max_instance_count > 1
pdb_min_available            = 1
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

kubectl get pdb -n "$NS"                                              # $PREFIX-pdb  MIN AVAILABLE 1
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Avec la stratégie `Recreate` (NFS monté), un déploiement arrête chaque pod avant d'en démarrer de nouveaux, de sorte qu'un PodDisruptionBudget protège contre le drainage des nœuds, mais pas contre vos propres déploiements.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_pod_disruption_budget = false
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

L'HPA redimensionne le déploiement à un seul pod.

---


---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application sous forme de paires clé-valeur. |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom d'une variable d'environnement au nom d'un secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. (par ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/accounts/login/"   # sentinel replaced with the service URL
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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<ip-with-dashes>.nip.io/accounts/login/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<ip-with-dashes>.nip.io/accounts/login/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Paperless ignore les variables `LAB_*` ; elles servent uniquement à illustrer le mécanisme. Les véritables paramètres de Paperless que l'image lit depuis l'environnement (par exemple `EMAIL_SERVER`, `EMAIL_FROM` et, en tant que secret, `EMAIL_PASSWORD`) vont dans ces mêmes deux maps, et une valeur définie dans `environment_variables` remplace la propre valeur de la configuration Paperless pour le même nom.

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un `secretKeyRef` indémoulable empêche un pod de démarrer.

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

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** commuter l'affinité de session · définir le délai de grâce et le délai d'attente du déploiement · activer la segmentation réseau et prouver que l'application dessert toujours le trafic et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDRs `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état et PVC). |
| `termination_grace_period_seconds` | `60` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après un SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. (par ex. 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de déploiement. Laissez vide pour un générer un automatiquement. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session : 'ClientIP' ou 'None'. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# one port to 8000, sessionAffinity None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/"            # 200 through the Gateway
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,socket; s=socket.create_connection((os.environ['REDIS_HOST'],int(os.environ['REDIS_PORT'])),5); print('redis reachable')"
```

La NetworkPolicy autorise explicitement les plages de l'équilibreur de charge et des sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les Google APIs, l'accès sortant vers l'adresse IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une modification de version : deux réplicas se supervoient brièvement. Avec le système NFS monté, c'est exactement la situation que l'élément déduit `Recreate` évite.
- `service_type` n'a d'importance qu'avec la Gateway désactivée (Lab 19) : tant que la Gateway est activée, le Service est `ClusterIP` quel que soit votre paramètre. Se connecter via un `kubectl port-forward` échoue avec l'erreur 403 (CSRF), ne l'utilisez donc que pour l'API ou un test de disponibilité.
- Connectez-vous après le déploiement : les sessions Paperless résident dans la base de données, vous restez donc connecté d'un pod à l'autre, quelle que soit l'affinité.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `extra_service_ports` est déclaré sur ce module mais **n'est pas transmis**, il ne modifie donc rien ici.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Activer le Persistent Volume Claim pour le StatefulSet. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet (par ex., « 20Gi »). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté (par ex., « /data »). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Laissez à null pour utiliser celle par défaut du cluster. |
| `stateful_headless_service` | `null` | **Non** | Créer un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés. Utilisez « OrderedReady » ou « Parallel ». |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez « RollingUpdate » ou « OnDelete ». |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

**Placez le disque là où Paperless écrit, et non à l'emplacement par défaut.** La valeur par défaut
du module, `stateful_pvc_mount_path`, `/data`, n'est pas un chemin Paperless : avec elle, le StatefulSet
provisionne et monte un disque sur lequel Paperless n'écrit jamais. Les documents sont déjà durables (PostgreSQL
et le bucket `media`). Ce que Paperless conserve sur le propre disque du pod est sa racine de données,
`/usr/src/paperless/data` (index de recherche, modèle de classification, logs), c'est donc là que ce lab
monte le disque. Paperless s'exécute en tant qu'uid/gid 1000 (`USERMAP_UID`/`USERMAP_GID`), de sorte que le lab définit
`stateful_fs_group = 1000` pour rendre le disque accessible en écriture par son groupe. Cette combinaison n'a pas
été testée sur ce module ; le mécanisme du StatefulSet est celui vérifié sur `App_GKE`. Ne montez pas
le disque par-dessus `/usr/src/paperless/media` : le bucket de médias y est déjà monté.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/usr/src/paperless/data"   # PAPERLESS_DATA_ROOT; NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # Paperless runs as uid/gid 1000
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /usr/src/paperless/data /mnt/nfs   # a real block device + the NFS share
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -la /usr/src/paperless/data   # Paperless's index directory appears after start

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /usr/src/paperless/data/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /usr/src/paperless/data/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/"   # still serving: 200
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *« Un conteneur ne peut pas monter deux volumes sur le même chemin. »*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Recherchez un mot de votre document de la Tâche 2 après le remplacement du pod : avec la racine de données sur le disque, l'index que le pod a construit est toujours présent.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé, chaque pod dispose donc toujours de son propre index de recherche (Lab 4).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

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

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajouter une surveillance synthétique et basée sur des métriques, et apprendre quels paramètres de sonde de ce groupe sont sans effet sur ce module.

**Vous allez :** créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une politique d'alerte personnalisée · constater que `startup_probe_config` et `health_check_config` ne changent rien ici.
**Temps :** 20 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs.** Sur ce module, les sondes du pod, ainsi que la vérification de santé
de la Gateway qui les reflète, proviennent de `liveness_probe` et `startup_probe` (Groupe 14, Lab 14) via la
configuration Paperless. `startup_probe_config` et `health_check_config` dans ce groupe ne sont **pas
utilisés**, quelles que soient leurs descriptions ; les modifier applique du vert et ne change rien.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/accounts/login/"       # public, answers 200 without a session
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

**Update**. Un test de disponibilité et une politique d'alerte sont créés ; aucun déploiement (rollout). ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <ip-with-dashes>.nip.io   /accounts/login/   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-6}

- Définissez `health_check_config = { enabled = true, path = "/nope" }` et appliquez : les sondes du pod et
  le `HealthCheckPolicy` restent sur `/accounts/login/` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}'`).
  Remettez-le en place ensuite.

#### Points de vigilance {#watch-out-for-6}

- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable ; la Gateway de la base avec `enable_custom_domain = true` remplit cette condition.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur et la valeur par défaut est utilisée.
- Ne pointez pas le test de disponibilité vers `/` ou toute page nécessitant une connexion : il redirige vers `/accounts/login/`, et l'API répond 401 sans jeton.

#### Rétablir {#revert-6}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un sidecar `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation (par exemple, configuration de la base de données). IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, pas leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une attente de 45 s (sleep) et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Liste des CronJobs à déployer. |
| `additional_services` | `[]` | **Non** | Liste des services Kubernetes supplémentaires à déployer en même temps que Paperless-ngx. À utiliser pour ajouter Gotenberg (conversion de documents) ou Tika (extraction de contenu). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

**Ce que le module exécute par défaut.** Un job d'initialisation, `db-init` (image `postgres:15-alpine`, script
`db-init.sh` de la configuration Paperless) : il crée ou met à jour le rôle avec le mot de passe
actuel, crée la base de données possédée par celui-ci et lui accorde le schéma `public`. Les
migrations de Paperless et l'administrateur ne sont pas des jobs : l'image les exécute dans chaque pod au démarrage.
Le paramètre `script_path` rappelé ci-dessous est résolu à partir du répertoire du module du socle. Les jobs
arrêtent eux-mêmes le sidecar proxy lorsqu'ils se terminent, de sorte qu'ils atteignent `Complete`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Paperless-ngx PostgreSQL database and user"
    image            = "postgres:15-alpine"
    script_path      = "../Paperless_Common/scripts/db-init.sh"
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status, r.read(60))"
# 200 b'<!DOCTYPE html>...'
```

#### Pour aller plus loin {#explore-further-7}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-7}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods frères sont facturés comme n'importe quel pod.
- Les propres workers d'arrière-plan de Paperless ne sont pas des entrées `additional_services` : ils s'exécutent à l'intérieur du
  conteneur principal sous s6. La description de la variable suggère Apache Tika et Gotenberg, que
  Paperless peut utiliser pour les documents Office et les e-mails ; les utiliser nécessite également
  `PAPERLESS_TIKA_ENABLED`, `PAPERLESS_TIKA_ENDPOINT` et `PAPERLESS_TIKA_GOTENBERG_ENDPOINT`
  (Lab 5). Cela n'a pas été testé sur ce module.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-7}

```hcl
initialization_jobs = []      # the Paperless configuration's own db-init comes back
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur Cloud Build automatisé pour la CI/CD. |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée. (par exemple, 'https://github.com/username/repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. (par exemple, '12345678') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline de CI/CD automatisé. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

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

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-8}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-8}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-8}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers surviennent à un remplacement de pod, et constater que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST`.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. Requis lorsque enable_redis est à true et qu'aucun redis_host externe n'est fourni. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Pourquoi Paperless a NFS activé.** Paperless ne stocke rien sur le partage — ses documents se trouvent
dans le bucket `media`. `enable_nfs` est activé car la VM NFS exécute également le serveur Redis dont Paperless
a besoin pour sa file d'attente de tâches Celery : `PAPERLESS_REDIS` et `REDIS_HOST` désignent tous deux `NFS_SERVER_IP`. Un partage vide ici est attendu,
ce n'est pas du gaspillage. `nfs_instance_name` et `nfs_instance_base_name` sélectionnent le serveur NFS (une VM existante par
son nom, ou le nom de base pour celle que ce déploiement crée lorsqu'aucune n'est trouvée) ; laissez les deux sur leurs
valeurs par défaut sur un socle `Services_GCP`. `job_active_deadline_seconds` est déclaré mais non
transféré par ce module.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # Paperless writes nothing here; any free path works
nfs_volume_name             = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST PAPERLESS_REDIS=$PAPERLESS_REDIS'   # same IP
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-9}

- Définir `enable_redis = true` tout en définissant `enable_nfs = false` et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est indispensable (load-bearing), même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou pointé ailleurs), la stratégie inférée devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-9}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-9}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Ajouter un bucket d'application et un montage GCS Fuse sans perdre le montage média de Paperless, prouver qu'un document stocké survit au remplacement d'un pod, chiffrer les buckets avec une clé gérée par le client, et ajuster les sondes qui pilotent également la vérification de santé de la Gateway.

**Vous allez :** lire le montage média · ajouter un bucket `assets` et le monter (en rappelant le montage
média) · écrire depuis le pod et le retrouver dans le bucket · remplacer le pod et voir que votre téléchargement
de la Tâche 2 est toujours là · allonger la sonde de démarrage (startup probe).
**Durée :** 35 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** le document que vous avez téléchargé dans la Tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage supplémentaires à créer. Le bucket de médias Paperless-ngx est créé automatiquement. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. Un volume de médias par défaut est auto-monté sur /usr/src/paperless/media. Vos propres entrées y sont ajoutées. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque défini à true, crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur vrai (true), active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (par ex., 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition à 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) pour Paperless-ngx. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) pour Paperless-ngx. Sonde /accounts/login/, et non "/" : Paperless redirige (302) "/" vers la page de connexion. kubelet considère un code 3xx comme une sonde réussie, donc "/" SEMBLE correct — le pod passe Ready et le reste — mais la vérification de santé du Backend Service GCP derrière la Gateway exige exactement un 200, de sorte que le backend reste UNHEALTHY et la Gateway renvoie une erreur 503 sur une application pourtant parfaitement saine. App_GKE génère la politique HealthCheckPolicy de la Gateway à partir de cette variable, le chemin spécifié ici doit donc renvoyer un littéral 200. Vérifié depuis l'intérieur du cluster avec Host défini sur l'IP du pod (ce que kubelet envoie, et que Django ALLOWED_HOSTS rejetterait) : "/" renvoie 302, /accounts/login/ renvoie 200. |

**Où Paperless conserve ses fichiers.** Les originaux, les PDF archivés et les miniatures vont dans le répertoire racine des médias de Paperless, `/usr/src/paperless/media`, que la configuration de Paperless monte depuis `gcs-<service>-media` avec le pilote CSI GCS Fuse en tant qu'uid/gid 1000 (l'utilisateur sous lequel Paperless s'exécute). Vos propres `gcs_volumes` y sont ajoutés ; seule une entrée avec `mount_path = "/usr/src/paperless/media"` prend sa place. (Lu depuis le code ; non réexécuté.) Le répertoire de consommation, `/usr/src/paperless/consume`, se trouve également sur le disque du pod ; effectuez les téléversements via l'interface utilisateur web ou l'API, et non en y copiant des fichiers.

**`liveness_probe` et `startup_probe` sont les paramètres des sondes de vivacité.** Ils parviennent au pod via la configuration de Paperless, et le socle met en miroir `liveness_probe` dans le `HealthCheckPolicy` de la Gateway, qui nécessite un 200 littéral. `liveness_probe` utilise par défaut HTTP sur `/accounts/login/` (200), et non `/`, qui renvoie un 302 : kubelet accepterait la redirection, mais pas la vérification de santé de la Gateway. `startup_probe` reste sur `/` (kubelet accepte le 302) et autorise 30 échecs espacés de 10 secondes après un délai de 60 secondes. Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne changent rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets; the media bucket stays regardless
  versioning_enabled = true
}]
gcs_volumes = [
  {
    name = "assets", bucket_name = "", mount_path = "/srv/gcs", readonly = false   # bucket derived from name_suffix
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s", "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
  },
]
manage_storage_kms_iam = true          # CMEK on the module's buckets
startup_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 10, failure_threshold = 60   # ~11 min for an upgrade's migrations
}
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne peuvent pas être mis à jour en toute sécurité). Un bucket
et éventuellement une clé KMS sont créés, et le pod est recréé avec les deux montages. ~8 minutes. |

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /usr/src/paperless/media and /srv/gcs among the mounts
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'   # 60

gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key)"                  # versioning enabled, a storage-key
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs

# Your Task 2 upload is in the media bucket and survives a pod replacement
gcloud storage ls -r "gs://gcs-$SERVICE-media/" | head
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -R /usr/src/paperless/media | head
```

Ouvrez le document que vous avez téléversé à la tâche 2 : son aperçu et son téléchargement fonctionnent toujours. Cela n'a pas été mesuré sur ce module ; le mécanisme de montage est celui vérifié sur `Odoo_GKE`.

#### Pour aller plus loin {#explore-further-10}

- Importez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et
  listez-le depuis le pod après l'expiration du cache stat (60 s). |
- `kubectl get healthcheckpolicy -n "$NS" -o yaml | grep -A3 requestPath` affiche `/accounts/login/` — la Gateway suit `liveness_probe`, et non `health_check_config` (lab 10).

#### Points de vigilance {#watch-out-for-10}

- **Ne placez pas de volume personnel sur `/usr/src/paperless/media`** à moins que son bucket ne contienne les fichiers : il prend la place du montage des médias et requiert les options `uid=1000` et `gid=1000`, car Paperless s'exécute en tant qu'uid 1000 et doit pouvoir y écrire.
- `storage_buckets` n'est **pas** sécurisé contre les mises à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée que vous avez ajoutée supprime ce bucket **avec son contenu**. Le bucket `media` appartient à la configuration de Paperless et n'est pas affecté par cette liste.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Un chemin de vivacité qui répond par 3xx ou 204 maintient kubelet heureux mais laisse la Gateway renvoyer 503. |

#### Rétablir {#revert-10}

```hcl
gcs_volumes            = []        # the media mount stays
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
startup_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30
}
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Paramètres du module (Groupe 15) | {#lab-15--module-settings-group-15}

> **Objectif :** définir le fuseau horaire et la langue OCR de Paperless, et apprendre quels paramètres administrateur ne s'appliquent qu'une seule fois.

**Vous allez :** modifier le fuseau horaire et la langue OCR puis les relire · constater que les paramètres de l'utilisateur administrateur ne s'appliquent qu'au premier démarrage · créer un deuxième administrateur via `admin_user`.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `time_zone` | `"UTC"` | Oui | Fuseau horaire pour les horodatages de documents Paperless-ngx et les tâches planifiées. (ex. : 'UTC', 'Europe/London') |
| `ocr_language` | `"eng"` | Oui | Langue OCR principale pour Tesseract. Utilisez le code ISO 639-2/T. Combinez-en plusieurs avec '+'. (ex. : 'eng', 'deu', 'fra+eng') |
| `admin_user` | `"admin"` | Oui | Nom d'utilisateur pour le compte administrateur Paperless-ngx créé automatiquement au premier démarrage. (ex. : 'admin') |
| `admin_email` | `"admin@example.com"` | Oui | Adresse e-mail du compte administrateur Paperless-ngx créé automatiquement. (ex. : 'admin@example.com') |

**Ce que fait réellement chaque paramètre.** |

- `time_zone` devient `PAPERLESS_TIME_ZONE`, la zone utilisée par Paperless pour les dates de documents et ses tâches planifiées ; cela prend effet lorsque le pod est recréé.
- `ocr_language` devient `PAPERLESS_OCR_LANGUAGE`, la ou les langues Tesseract utilisées par l'OCR pour les nouveaux documents. Cela ne relance pas l'OCR sur les documents déjà stockés. Une langue dont les données Tesseract ne se trouvent pas dans l'image ne peut pas être utilisée ; Paperless documente une variable `PAPERLESS_OCR_LANGUAGES` distincte qui installe des packs de langues supplémentaires au démarrage du conteneur (définissez-la dans `environment_variables`, lab 5). Cela n'a pas été testé sur ce module.
- `admin_user` et `admin_email` deviennent `PAPERLESS_ADMIN_USER` et `PAPERLESS_ADMIN_MAIL` ; le mot de passe est le secret généré `PAPERLESS_ADMIN_PASSWORD`. Au démarrage, l'image crée un superutilisateur avec ce nom et ce mot de passe **uniquement si aucun utilisateur portant ce nom n'existe**. Modifier `admin_email` ultérieurement ne change donc rien pour un utilisateur existant, et modifier `admin_user` crée un superutilisateur **supplémentaire** avec le même mot de passe généré ; l'ancien n'est ni renommé ni supprimé.
- Le mot de passe généré reste dans Secret Manager. Le modifier dans les paramètres propres de Paperless est la bonne méthode pour le changer ; le secret devient alors obsolète.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
time_zone    = "Europe/London"
ocr_language = "deu+eng"            # German and English
admin_user   = "labadmin"
admin_email  = "<your-admin-email>"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le pod est recréé avec les nouvelles valeurs (~5 minutes).

#### Étape 3 — Vérifier {#step-3--verify-11}

*Non vérifié sur aucun module :* ces quatre paramètres appartiennent à Paperless et n'ont pas été testés dans le cadre d'un test de référence.

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $PAPERLESS_TIME_ZONE $PAPERLESS_OCR_LANGUAGE $PAPERLESS_ADMIN_USER $PAPERLESS_ADMIN_MAIL'
# Europe/London deu+eng labadmin <your-admin-email>
```

Connectez-vous en tant que `labadmin` avec le même mot de passe généré que `admin` ; les deux comptes existent désormais (**Settings → Users & Groups**). Téléversez un document en allemand et vérifiez son onglet de contenu pour y voir le texte reconnu.

#### Pour aller plus loin {#explore-further-11}

- Modifiez uniquement `admin_email` dans un sens puis dans l'autre : rien ne change pour les utilisateurs existants. |

#### Points de vigilance {#watch-out-for-11}

- Supprimez les utilisateurs administrateurs dont vous n'avez plus besoin directement dans Paperless ; le module n'en supprime jamais aucun.
- `time_zone` doit être un nom de zone IANA valide, et `ocr_language` doit désigner des langues que l'image peut utiliser ; une valeur incorrecte peut empêcher Paperless de démarrer ou faire échouer l'OCR sur tous les documents. La stratégie `Recreate` arrête d'abord l'ancien pod, de sorte qu'un pod qui ne devient jamais prêt entraîne une panne jusqu'à ce que vous effectuiez un retour arrière.

#### Rétablir {#revert-11}

```hcl
time_zone    = "UTC"
ocr_language = "eng"
admin_user   = "admin"
admin_email  = "admin@example.com"
```

Supprimez l'utilisateur `labadmin` dans Paperless si vous n'en avez plus besoin.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** trouver l'identité PostgreSQL de Paperless, l'exposer sous des noms de variables d'environnement supplémentaires et faire pivoter son mot de passe sans perturber Paperless.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à l'intérieur du pod · ajouter des alias `LAB_DB_*` · activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64 (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `db_name` | `"paperless"` | Oui | Nom de la base de données PostgreSQL à créer pour Paperless-ngx. (ex. : 'paperless') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, cette dernière et son utilisateur portent le nom du déploiement. |
| `db_user` | `"paperless"` | Yes | Nom d'utilisateur de l'utilisateur PostgreSQL créé pour Paperless-ngx (par exemple, « paperless »). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_mysql_plugins` | `false` | Yes | Active l'installation automatique des plugins MySQL. Non applicable pour Paperless-ngx (utilise PostgreSQL). |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer. Non applicable pour Paperless-ngx. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer l'application. (par ex., 90) |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce que chaque paramètre fait réellement ici.** Paperless n'a pas besoin d'alias : son script de démarrage copie les variables canoniques `DB_HOST` (ou `DB_IP`), `DB_NAME`, `DB_USER` et `DB_PASSWORD` dans les variables `PAPERLESS_DBHOST`, `PAPERLESS_DBNAME`, `PAPERLESS_DBUSER` et `PAPERLESS_DBPASS` lues par Paperless ; sur GKE, l'hôte est le sidecar proxy sur `127.0.0.1`. Les cinq paramètres `db_*_env_var_name` ajoutent des copies supplémentaires sous d'autres noms pour les outils qui les attendent. `db_name` et `db_user` ne nomment rien : la base de données et l'utilisateur portent toujours le nom du service (les tirets sont remplacés par des underscores). `enable_mysql_plugins` et `mysql_plugins` s'appliquent uniquement à MySQL ; Paperless utilise ici PostgreSQL (`PAPERLESS_DBENGINE = postgresql`).

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST_ALIAS"
db_port_env_var_name           = "LAB_DB_PORT_ALIAS"
db_user_env_var_name           = "LAB_DB_USER_ALIAS"
db_password_env_var_name       = "LAB_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "LAB_DB_NAME_ALIAS"
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`, et redémarre Paperless avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST_ALIAS $DB_NAME=$LAB_DB_NAME_ALIAS $DB_USER=$LAB_DB_USER_ALIAS"'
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

# Restart Paperless so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/accounts/login/"                          # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "password authentication|OperationalError"   # nothing
```

Connectez-vous et ouvrez la liste des documents — cela lit la base de données.

#### Pour aller plus loin {#explore-further-12}

- Définissez `db_name = "labdb"` et faites un apply : `kubectl exec … printenv DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-12}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien ; les connexions échouent jusqu'à ce que le job de base de données soit réexécuté (Tâche 3). La rotation est la méthode prise en charge pour changer le mot de passe.

#### Rétablir {#revert-12}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide) et les cinq paramètres `db_*_env_var_name` reviennent à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier la planification et la rétention du CronJob de sauvegarde · lancer une exportation immédiate et trouver le fichier dans le bucket de sauvegarde · voir quel fichier lit une restauration.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun ; une restauration nécessite un dump personnel dans le bucket de sauvegardes.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées de la base de données. (par ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique de la sauvegarde de la base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

**Il n'y a pas de dump d'exemple pour Paperless.** `backup_file` nomme un fichier dans `gs://gcs-<SERVICE>-backups/`, et rien n'en prépare un, donc activer `enable_backup_import` sans avoir préalablement mis en ligne un dump génère un job d'importation sans fichier à lire. La restauration n'a pas été exécutée sur ce module.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-13}

- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-13}

- Le dump de la base de données n'inclut pas les images et pièces jointes téléchargées : celles-ci se trouvent dans `gs://gcs-$SERVICE-media`. Copiez également ce bucket.
- Un dump provenant d'une version de Paperless plus récente que celle en cours d'exécution peut ne pas se charger.
- L'export n'inclut pas les documents eux-mêmes : ce sont des objets dans `gs://gcs-$SERVICE-media`. Copiez également ce compartiment (bucket), pris au même moment.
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
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://). |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe du chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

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

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-14}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-14}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.
- Utilisez vos propres tables, et non celles de Paperless : les migrations de Paperless gèrent ce schéma, et son index de recherche ne verrait pas une modification effectuée de cette manière.

#### Rétablir {#revert-14}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre la Gateway que le socle exécute déjà, déplacer Paperless vers votre propre domaine et y maintenir la connexion fonctionnelle.

**Vous allez :** lire la Gateway, le certificat et le test de disponibilité · voir l'unique URL à laquelle Paperless fait confiance pour la connexion · (éventuellement) ajouter votre propre domaine et l'origine de confiance correspondante.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** le socle paie déjà pour un équilibreur de charge d'application externe global (global external Application Load Balancer) et une IP statique globale · **Prérequis / configuration externe :** aucun pour la lecture ; un domaine et la capacité de créer un enregistrement DNS `A` pour le déplacer.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. La balise par défaut 'nfsserver' est requise pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via l'API Kubernetes Gateway avec des certificats SSL. |
| `application_domains` | `[]` | **No** | Liste de domaines personnalisés pour l'application (par exemple, ['paperless.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |

**Le socle intègre déjà ceci.** `enable_custom_domain = true` sans `application_domains` fournit une Gateway sur une IP globale réservée avec un certificat pour `<ip-with-dashes>.nip.io`, et `PAPERLESS_URL` — à partir de laquelle Paperless dérive ses origines de confiance et ses hôtes CORS — est défini sur cette URL unique. Un domaine personnalisé obtient son propre certificat, mais Paperless ne fait toujours confiance qu'à l'origine de `PAPERLESS_URL`, de sorte qu'une connexion envoyée depuis le domaine personnalisé devrait échouer avec l'erreur 403 (CSRF). Paperless documente `PAPERLESS_CSRF_TRUSTED_ORIGINS` (une liste séparée par des virgules) pour les origines supplémentaires. Ni l'échec ni la substitution (override) n'ont été testés sur ce module. `network_tags` ne change rien : la valeur est calculée mais jamais appliquée à quoi que ce soit (l'affirmation du README selon laquelle NFS a besoin du tag `nfsserver` est fausse).

#### Étape 1 — Configurer (domaine propre uniquement) {#step-1--configure-own-domain-only}

```hcl
enable_custom_domain = true
application_domains  = ["paperless.<your-domain>"]
reserve_static_ip    = true
environment_variables = {
  # Paperless reads a comma-separated list
  PAPERLESS_CSRF_TRUSTED_ORIGINS = "https://<ip-with-dashes>.nip.io,https://paperless.<your-domain>"
}
```

Après l'apply, créez un enregistrement `A` pour `paperless.<your-domain>` pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Un certificat pour votre domaine est ajouté au mappage de certificats, et le pod redémarre avec
la nouvelle variable. Environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 14)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /accounts/login/

curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/"                 # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL; echo $PAPERLESS_URL; echo $PAPERLESS_CSRF_TRUSTED_ORIGINS'
```

Connectez-vous ensuite sur `https://paperless.<your-domain>/accounts/login/` dans un navigateur. Avec les deux origines listées, le formulaire devrait être accepté ; cela n'a pas été testé.

#### Pour aller plus loin {#explore-further-15}

- **Confirmer qu'il n'y a pas de seconde porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  sans IP externe tant que la passerelle est active.
- **Renommage d'IP statique (non sûr pour une mise à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat — et `PAPERLESS_URL` suit ce changement ; une substitution (override) dans `PAPERLESS_CSRF_TRUSTED_ORIGINS` ne le suit pas.

#### Points de vigilance {#watch-out-for-15}

- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également mais n'a pas de certificat, et Paperless ne lui fait pas confiance.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la passerelle.
- Désactiver `enable_custom_domain` supprime la Gateway et attribue à Paperless une adresse L4 régionale sur HTTP en clair, et `PAPERLESS_URL` suit ce changement. C'est la configuration qu'a testée l'enregistrement de test : `PAPERLESS_URL` était `http://<LB IP>` et la connexion fonctionnait. Le HTTP en clair transmet le mot de passe non chiffré ; ne l'utilisez que dans un lab.

#### Rétablir {#revert-15}

```hcl
enable_custom_domain  = true
application_domains   = []
static_ip_name        = ""
environment_variables = {}
```

Supprimez tous les enregistrements DNS que vous avez créés.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy (IAP) pour l'authentification via Kubernetes Gateway. Nécessite que enable_custom_domain soit défini sur true. |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail d'utilisateurs autorisés à accéder via IAP. |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est à true. |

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

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur en étant connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion propre à Paperless. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-16}

- Les clients API utilisant un token Paperless doivent désormais également passer par IAP ; prévoyez-le avant de l'activer sur une instance appelée par d'autres systèmes.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-16}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-16}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** Voir la variable Redis lue par Paperless, la façon dont un mot de passe la modifie et pourquoi deux déploiements Paperless au sein d'un même tenant partagent une file d'attente, et associer un WAF Cloud Armor à la Gateway.

**Vous allez :** lire les variables Redis injectées · voir ce que modifierait `redis_auth` · activer
Cloud Armor et prouver que les sondes de type XSS et injection SQL sont bloquées.
**Durée :** 30 min · **Coût :** une règle Cloud Armor · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis ; la passerelle est déjà active).

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge. |
| `enable_redis` | `true` | Yes | Active Redis en tant que broker de tâches Celery et backend de résultats pour Paperless-ngx. Requis pour le traitement des documents en arrière-plan. Lorsque la valeur est true et qu'aucun redis_host n'est fourni, utilise par défaut l'IP du serveur NFS. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'IP du serveur NFS. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'authentification n'est pas requise. Traité comme une donnée sensible. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce que Paperless utilise.** Les workers Celery de Paperless utilisent Redis comme broker, de sorte que le traitement en arrière-plan ne fonctionne pas sans lui. Paperless lit une variable, `PAPERLESS_REDIS`, que la configuration de Paperless construit sous la forme `redis://<host>:<port>` — `redis_host`, ou la VM NFS lorsque cette dernière est vide. `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`, également injectées par le socle, ne sont pas lues par Paperless. Le Redis de la VM NFS partagée n'a pas de mot de passe ; par conséquent, ne définissez `redis_auth` qu'en association avec un `redis_host` qui l'exige : si `redis_host` est vide, l'URL avec mot de passe conserve un espace réservé `$(NFS_SERVER_IP)` non résolu (le socle ne remplit les espaces réservés que dans les variables simples), et le script de démarrage la reconstruit à partir de `NFS_SERVER_IP` sans le mot de passe.

**Un seul Paperless par tenant.** Mesuré le 18-11-2026 sur un tenant de test : le Celery de Paperless utilise le Redis **partagé** du tenant, base de données 0, avec le nom de file d'attente par défaut `celery` (`_kombu.binding.celery`). Deux déploiements Paperless au sein d'un même tenant partageraient donc une unique file d'attente de tâches, et un worker de l'un pourrait récupérer les tâches de l'autre. Le module ne dispose d'aucun paramètre pour les séparer. Conservez un seul déploiement Paperless par tenant, ou attribuez à un second son propre serveur Redis avec `redis_host`.

**Les paramètres de Cloud Armor** se trouvent également dans ce groupe. `enable_cloud_armor` crée la politique propre au module, `<SERVICE>-waf-policy`, et l'associe au backend de la Gateway (`cloud_armor_policy_name` n'est pas appliqué) ; `admin_ip_ranges` liste les plages sources que la politique autorise en permanence ; `enable_cdn` active Cloud CDN pour le backend (cette option ne peut pas être combinée avec IAP, lab 20).

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_redis       = true
enable_cloud_armor = true
admin_ip_ranges    = []                  # add "<your-ip>/32" to always allow yourself
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. La règle Cloud Armor est créée ou réutilisée et attachée au backend via le `GCPBackendPolicy`. Environ 5 minutes ; les règles ont mis environ 7 minutes pour prendre effet en périphérie lors du test de référence.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep -E "^REDIS|^PAPERLESS_REDIS|^NFS_SERVER_IP"'
# PAPERLESS_REDIS=redis://<NFS VM IP>:6379; REDIS_HOST = NFS_SERVER_IP, REDIS_PORT=6379, REDIS_URL=redis://<ip>:6379

kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.securityPolicy}{"\n"}'
curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/"                                            # 200
curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/?q=%3Cscript%3Ealert(1)%3C/script%3E"        # 403
curl -s -o /dev/null -w "%{http_code}\n" "$URL/accounts/login/?id=1%27%20OR%20%271%27=%271"                # 403
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `PAPERLESS_REDIS = redis://<NFS VM IP>:6379` en texte brut ; ainsi que `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`, que Paperless ignore |
| définir | `PAPERLESS_REDIS` (l'URL contenant le mot de passe) et `REDIS_AUTH` provenant d'un Secret Kubernetes ; `REDIS_HOST`, `REDIS_PORT` — **pas de `REDIS_URL`** |

#### Pour aller plus loin {#explore-further-17}

- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (et son mot de passe dans `redis_auth`) pour détacher Paperless du Redis partagé de la VM NFS — c'est la méthode pour isoler un second Paperless.
- Examinez les règles de la politique : `gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT"`.

#### Points de vigilance {#watch-out-for-17}

- Ne définissez pas `enable_redis = false` : les workers d'arrière-plan de Paperless ont besoin de Redis, et les documents ne seraient plus traités.
- Le WAF inspecte également les envois de formulaires (form posts) et les appels d'API ; une requête légitime qui ressemble à du SQL ou à un script (un titre de document ou une note contenant un tel texte) peut être bloquée avec le code 403.

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
redis_auth         = ""
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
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

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/accounts/login/" >/dev/null     # generate traffic; secret reads appear on the next pod start
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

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

2. **Mettez à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (mettre à jour) sur la page des détails du déploiement. Le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le nouvel apply suivant). Le plafond par défaut est fixé à 1 : chaque pod exécute le planificateur de tâches, le récupérateur d'e-mails et le consommateur de dossiers de Paperless. Par conséquent, avec plus d'un réplica, le même e-mail ou document risque d'être pris en charge plusieurs fois. Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate tant que le NFS est monté, attendez-vous donc à une courte interruption).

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

7. **Inspectez la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB=$DB_NAME@$DB_HOST'
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Paperless web server, Celery worker, consumer and migration log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="paperless"` (le `application_name`) pour l'application uniquement, ou `severity>=ERROR` en cas d'échec.

2. **Surveillance (Monitoring)** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → le tableau de bord nommé d'après `display_name`**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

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
- **Paperless renvoie 500 ou le pod ne devient jamais prêt avec des erreurs de base de données dans ses logs :** vérifiez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending pod) :** les événements `kubectl describe pod` indiquent la raison — `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Une `Pending` de PVC sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

### Notes spécifiques à Paperless {#paperless-specific-notes}

- **Jour 2 — Mises à niveau.** L'image est toujours construite à partir de `ghcr.io/paperless-ngx/paperless-ngx:latest` (lab 3), de sorte que tout nouveau build peut mettre à niveau Paperless, et ses migrations s'exécutent au démarrage du nouveau pod. Effectuez d'abord un export de base de données (lab 17) et copiez le bucket media.
- **Jour 2 — Un seul Paperless par tenant.** Un second déploiement Paperless dans le même tenant partagerait la file d'attente Celery du premier sur le Redis partagé (lab 21).
- **Jour 2 — Plusieurs pods.** La valeur par défaut est un seul pod (`max_instance_count = 1`). Avec un nombre supérieur, le même e-mail ou document peut être pris en charge plusieurs fois, et chaque pod conserve son propre index de recherche (lab 4).
- **Dépannage — Documents importés mais jamais traités.** Lisez les logs du pod pour le worker Celery et sa connexion Redis (tâche 4), et vérifiez `PAPERLESS_REDIS` (lab 21).
- **Dépannage — Échec de la vérification CSRF 403 lors de la connexion.** Vous utilisez une adresse autre que `PAPERLESS_URL` (tâche 2, lab 19).
- **Dépannage — Lecture de l'environnement.** Ne lisez pas `/proc/1/environ` : le PID 1 est le superviseur s6. Utilisez `kubectl exec … printenv` ou la spécification du Deployment.
- **Résolution des problèmes — Gateway 503 derrière un pod prêt.** Vérifiez que le chemin de vivacité (liveness path) renvoie un code 200 littéral au niveau du pod (Tâche 2, étape 3) et que le `HealthCheckPolicy` le nomme (Lab 14).
- **Dépannage — Disparition de documents.** Vérifiez que le montage media pointe toujours sur `/usr/src/paperless/media` (lab 14).
- **Suppression.** La suppression du déploiement supprime le bucket media et tous les documents stockés ; copiez-le au préalable si vous avez besoin des fichiers.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | `"https://docs.paperless-ngx.com"` | **No** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `application_database_name` | `"gkeappdb"` | Oui | **Inerte** : la base de données porte toujours le nom de `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Oui | **Inerte** : l'utilisateur porte toujours le nom de `SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description en texte libre pour la plateforme et la documentation. |
| `application_display_name` | `"App_GKE Application"` | Oui | Nom explicite utilisé dans le titre du tableau de bord de surveillance et la description de l'adresse IP statique. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre du chemin de socket (socket path). Sur GKE, le proxy écoute sur le TCP de boucle locale (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_image` | `""` | Yes | URI d'image pour `prebuilt`, ou image source lors de la mise en miroir. |
| `container_image_source` | `"custom"` | Yes | `custom` build avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue s'il est vide). |
| `container_protocol` | `"http1"` | Yes | `h2c` annonce `appProtocol: kubernetes.io/h2c` sur le port de service pour que les backends de la Gateway parlent HTTP/2 en clair (gRPC). |
| `container_resources` | see `variables.tf` | Yes | Limites plus `cpu_request` optionnel, `mem_request` (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Par défaut, les requests sont égales aux limits. |
| `database_type` | `"POSTGRES"` | **No** | `POSTGRES`, `MYSQL`, une version épinglée telle que `POSTGRES_17`, ou `NONE`. `NONE` nécessite également `enable_cloudsql_volume = false` (vérification lors du plan). Modifier le moteur ultérieurement pointera l'application vers une base de données différente et vide. |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (par ex., 'POSTGRES', 'POSTGRES_17'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante PostgreSQL lorsque défini sur true). La liste des extensions et le fanion d'activation sont injectés depuis la configuration du module d'application lorsque ce module socle est appelé par un wrapper tel que Django_GKE ; définir cette variable lors du déploiement d'App_GKE de manière autonome n'a aucun effet. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `network_name` | `""` | Yes | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est déduite de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement depuis cette variable. Définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **No** (Non) | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommez ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms de ressources, et découvrez ce que `application_version` modifie et ne modifie pas |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod, placez-le là où Paperless conserve son index de recherche, et **prouvez** la persistance avec une séquence écriture–redémarrage–lecture |
| Lab 10 — Observability | Ajouter un test de disponibilité et une alerte personnalisée, et identifier les paramètres de sonde inertes dans ce groupe |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Déplacez le montage NFS partagé, prouvez que les fichiers survivent à un redémarrage, et découvrez pourquoi le NFS fournit également Redis |
| Lab 14 — Cloud Storage | Ajouter un bucket et un point de montage GCS Fuse sans perdre le montage média, chiffrer avec CMEK et ajuster les sondes qui pilotent le test de santé de la Gateway |
| Lab 15 — Module settings | Définissez le fuseau horaire et la langue OCR de Paperless, et apprenez quels paramètres utilisateur administrateur n'agissent qu'une seule fois |
| Lab 16 — Database Backend | Identifiez l'identité de base de données de Paperless, ajoutez des alias de variables d'environnement et exécutez une rotation de mot de passe de bout en bout |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier le fichier lu par une restauration |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Lire la Gateway configurée par défaut dans le socle, la déplacer vers votre propre domaine et veiller à ce que la connexion continue de fonctionner |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Redis Cache | Découvrez l'unique variable Redis lue par Paperless et pourquoi deux déploiements Paperless dans un même tenant partagent une file d'attente, et associez un WAF Cloud Armor à la Gateway |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
