---
title: "Listmonk sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Listmonk sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, exploitation, observabilité et suppression)."
---

<!-- translated-from: docs/labs/Listmonk_GKE.md @ 3ab7d334 sha256:00627e1260f7 -->

# Listmonk sur GKE Autopilot — Guide de lab {#listmonk-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Listmonk_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (Tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie d'attente pour le premier déploiement et le certificat `nip.io` ; chaque lab thématique 15 à 40 minutes ; l'ensemble du lab de bout en bout environ 9 à 10 heures.

Listmonk est un gestionnaire de newsletters et de listes de diffusion auto-hébergé, écrit en Go : abonnés, listes, modèles et campagnes, interface d'administration et API REST, le tout adossé à PostgreSQL. Le module **Listmonk sur GKE Autopilot** l'exécute sous forme de Deployment Kubernetes à réplica unique sur le cluster GKE Autopilot partagé, à l'écoute sur le port 9000, avec un sidecar Cloud SQL Auth Proxy connecté à Cloud SQL pour PostgreSQL 15 et un équilibreur de charge Gateway API protégé par un certificat `nip.io` géré par Google. Les éléments spécifiques à Listmonk proviennent de la configuration de l'application Listmonk partagée : une image personnalisée construite à partir de la version `listmonk/listmonk` indiquée dans `application_version` (par défaut `v6.2.0`) avec le client PostgreSQL ajouté, dont le script de démarrage installe le schéma de manière idempotente, le met à niveau lorsqu'une version plus récente l'exige, écrit l'URL publique du déploiement dans le paramètre `app.root_url` de Listmonk et régénère un utilisateur d'API programmatique (`rad-api`) à chaque démarrage ; le job `db-init` qui crée le rôle de base de données et la base de données ; un compartiment `uploads` ; et deux secrets générés, le mot de passe administrateur et le jeton d'API. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE. Listmonk conserve son état dans PostgreSQL, à l'exception des médias téléchargés qu'il écrit dans `/listmonk/uploads`, où le compartiment `uploads` est monté par défaut.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de campagne de Listmonk. C'est un lab multiple en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion. Tout le monde fait cela.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → revenir en arrière.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Listmonk avec les valeurs par défaut, y accéder en HTTPS, vous connecter en tant qu'administrateur et trouver chaque ressource créée | 45-60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Reconstruire Listmonk avec un nouveau `application_version` et voir quels champs d'identité ce module ignore | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Lire le paramètre de réplica unique et comprendre pourquoi Listmonk doit le conserver, puis observer un changement de CPU/mémoire remplacer le pod | 25 min | Oui (pod plus grand) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et voir les valeurs ressemblant à des identifiants être automatiquement déplacées dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes, la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic | 30 min | Non | Aucune |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (disque de 10 Gio) | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Listmonk à réplica unique ne dispose pas de PodDisruptionBudget, et ce que cela implique lors des mises à niveau de nœuds | 15 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes TCP de Listmonk et la vérification de santé de la Gateway associée, puis ajouter un test de disponibilité sur un chemin public et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Enchaîner vos propres Jobs après le job `db-init` de Listmonk, ajouter un CronJob planifié et un service connexe que le pod de Listmonk atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Activer le montage NFS partagé (que Listmonk n'utilise pas lui-même), prouver que les fichiers qui s'y trouvent survivent à un redémarrage, et observer le changement de stratégie de déploiement | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Voir le compartiment `uploads` monté là où Listmonk écrit ses médias, et prouver qu'un téléchargement survit au remplacement d'un pod | 30 min | Faible (stockage en compartiment) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis et voir exactement quelles variables atteignent le pod — que Listmonk ne lit jamais lui-même | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier les paramètres de base de données qui nomment réellement la base de données de Listmonk, ajouter des alias de variables d'environnement et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'exportation de la base de données, exécuter une sauvegarde à la demande et voir quel fichier une restauration lit réellement | 25 min | Faible (compartiment de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés à partir d'un compartiment GCS sur la base de données Listmonk | 20 min | Négligeable | Vous préparez un compartiment |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel Listmonk s'exécute déjà, le déplacer vers votre propre domaine et voir les liens de Listmonk s'ajuster | 30 min | Oui (équilibreur de charge global + IP, déjà inclus dans la base de référence) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant Listmonk avec IAP, et observer l'impact sur les liens des abonnés | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Joindre une WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et voir ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Listmonk depuis la plateforme RAD, y accéder en HTTPS, vous y connecter en tant qu'administrateur et localiser toutes les ressources qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant l'objet Kubernetes, le job, le bucket, le secret ou la règle déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** [Get verification code], d'exécuter les commandes indiquées en tant que Propriétaire du projet, puis de cliquer sur **Vérifier** [Verify]) et d'octroyer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque paramètre des labs de fonctionnalités ci-dessous — sont modifiés ultérieurement à l'aide de **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.
- **Pour envoyer de vraies campagnes :** un serveur SMTP que vous contrôlez (configuré dans Listmonk sous **Paramètres → SMTP** [Settings → SMTP]). Aucun des labs n'en a besoin.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="listmonk"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION="$REGION"
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
export ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~$PREFIX AND name~listmonk-admin-password" --format="value(name)" --limit=1)
export API_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~$PREFIX AND name~listmonk-api-token" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` et les noms de secrets sont vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la Tâche 1. La Tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, de sorte que la Tâche 1 définit également `LB_IP` sur cette valeur.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Déploiements** (Deployments), cliquez sur **Mettre à jour** (Update), cochez **Activer le mode avancé** (Enable advanced mode) pour afficher tous les groupes, modifiez uniquement les paramètres nommés par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les fragments HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Compatible ou non avec la mise à jour (Update-safe).** Le tableau des paramètres de chaque lab comporte une colonne **Mise à jour sécurisée** (Update-safe) issue des propres métadonnées du module. Un champ signalé comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce signal affiche un avertissement avant que vous ne le modifiiez, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Appliquer la sécurité des mises à jour** (Enforce Update Safe), les champs non signalés sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Retour arrière** (Revert) (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : **un** pod Listmonk (1 vCPU / 512 Mio) doté d'un autoscaler qui n'ajoute jamais de pod — `min_instance_count` et `max_instance_count` valent tous les deux 1, de sorte que le HPA reste à 1, et il n'y a pas de PodDisruptionBudget ; un Deployment avec la stratégie `RollingUpdate` (NFS est désactivé) ; un sidecar Cloud SQL Auth Proxy, permettant à Listmonk d'accéder à PostgreSQL sur `127.0.0.1` ; des sondes TCP de démarrage et de vivacité sur le port 9000 ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets admin-password, API-token et database-password dans Secret Manager ; un bucket `gcs-<service>-uploads` (monté sur `/listmonk/uploads` par défaut — Lab 14) et le `gcs-<service>-backups` du socle ; ainsi qu'un CronJob nocturne d'export de base de données. NFS et Redis sont désactivés.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Listmonk (GKE)** depuis la liste **Platform Modules**, et choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (How would you like to configure this deployment ?) (le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (Deployment Confirmation) et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Listmonk avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : le `db-create` du socle, puis le `db-init` de Listmonk. Enfin, elle crée le Deployment, dont le script de démarrage exécute `./listmonk --install --idempotent --yes` et `./listmonk --upgrade --yes`, définit `app.root_url` et insère ou met à jour (upsert) l'utilisateur `rad-api` avant que Listmonk n'écoute, ainsi que la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et les noms de secrets soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Listmonk est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21). Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de diagnostiquer quoi que ce soit.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. (ex. : 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (ex. prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Listmonk est opérationnel via la passerelle :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"       # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"   # expect 403: /api/* needs auth
   ```

   `/health` est l'endpoint de santé public de Listmonk ; tout ce qui se trouve sous `/api/` nécessite une connexion ou un jeton d'API (enregistré dans les résultats des tests pour ce module). C'est pourquoi le module effectue des sondes sur TCP plutôt que sur HTTP sur `/api/health`, le chemin indiqué par ses variables de sonde (Lab 10).

2. Vérifiez l'URL et les paramètres de base de données fournis à Listmonk :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo API_USER=$LISTMONK_API_USER'
   ```

   Attendez-vous à ce que `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (le même que `$URL`), `DB_HOST=127.0.0.1` (le sidecar proxy), `DB_NAME`/`DB_USER` égal au nom du service avec des underscores, et `API_USER=rad-api`. Le script de démarrage associe `DB_*` aux propres paramètres `LISTMONK_db__*` de Listmonk (avec `ssl_mode = disable`, adapté au proxy de boucle locale) et écrit `GKE_SERVICE_URL` dans `app.root_url`, afin que les liens dans les e-mails et sur les pages d'abonnement publiques utilisent l'adresse de la passerelle.

3. Vérifiez que Listmonk répond au niveau du pod, de la manière dont kubelet l'atteindrait. L'image est basée sur Alpine, elle dispose donc de BusyBox `wget` mais pas de `curl` :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -q -S -O /dev/null http://127.0.0.1:9000/health 2>&1 | head -1
   # a 200 status line
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "schema install|app.root_url|API user|Starting listmonk"
   ```

   Le journal indique chaque étape de démarrage dans l'ordre : `Running listmonk schema install (idempotent)...`, `Setting app.root_url to …`, `API user 'rad-api' ensured (token re-asserted from secret)` et `Starting listmonk...`.

4. Connectez-vous. Récupérez le mot de passe administrateur, ouvrez `$URL/admin` et connectez-vous en tant que **`admin`** :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   La configuration de Listmonk transmet `admin_username` en tant que `LISTMONK_ADMIN_USER` et le secret en tant que `LISTMONK_ADMIN_PASSWORD`, que l'installation utilise pour créer le super-administrateur sur une base de données neuve. Si vous voyez la page de configuration de premier lancement de Listmonk au lieu d'une connexion, créez l'administrateur directement à cet endroit — jusqu'à ce que cela soit fait, quiconque trouve l'adresse `nip.io` peut le faire. Changez le mot de passe dans **Users** (utilisateurs) après la première connexion ; le secret n'est lu que lors de la première installation de la base de données.

5. Prouvez que l'utilisateur d'API programmatique fonctionne :

   ```bash
   TOKEN=$(gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT")
   curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: token rad-api:$TOKEN" "$URL/api/lists"   # expect 200
   ```

6. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~listmonk OR name~$SERVICE" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne faites pas pivoter le secret du jeton d'API à la légère.** Tout ce qui appelle Listmonk avec celui-ci doit recevoir la nouvelle valeur en même temps, et le pod en cours d'exécution conserve l'ancien jusqu'à son redémarrage.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes désignées et appliquer des étiquettes d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des destinataires des alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les étiquettes soient **mises à jour en place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les étiquettes doivent être des clés/valeurs en minuscules (règles des étiquettes GCP). Une étiquette invalide fait échouer l'apply sur la première ressource GCP qui la rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner Listmonk de manière délibérée et savoir quels champs d'identité ce module ignore.

**Vous allez :** modifier la version `application_version` et observer un nouveau build et un nouveau déploiement · confirmer ce que la version sélectionne · voir quels champs de nommage sont inactifs.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"listmonk"` | **Non** | Identifiant interne de l'application. Doit être en minuscules sans espaces. (ex. 'listmonk') |
| `application_display_name` | `"Listmonk"` | Oui | Nom explicite de l'application. (ex. 'Listmonk') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"v6.2.0"` | Oui | Tag de version appliqué à l'image conteneur. (ex. 'v6.2.0', 'v3.0.0') |
| `admin_username` | `"admin"` | Oui | Nom de connexion du premier administrateur, utilisé uniquement lors de la configuration d'un nouveau site. Au moins 3 caractères. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` **choisit la version de Listmonk**. C'est le tag de l'image `listmonk/listmonk` à partir de laquelle le build démarre, et le tag de l'image construite. `latest` est la seule exception : il désigne la version avec laquelle ce module a été testé, qui est `v6.2.0` aujourd'hui, et non la plus récente. Un tag qui n'existe pas fait échouer le build, et le site en cours d'exécution reste tel qu'il était. Passer à une version plus récente peut mettre à niveau la base de données, ce qui ne peut pas être annulé sans sauvegarde.
- `application_display_name` et `application_description` sont transmis à la configuration de Listmonk en tant que nom d'affichage et description ; le nom d'affichage intitule le tableau de bord (Lab 2).
- `admin_username` nomme le premier super-administrateur et n'est utilisé que lors de la première installation de la base de données. Le modifier ultérieurement ne renomme rien ; renommez le compte dans Listmonk sous **Users** (utilisateurs).

Ce lab utilise `latest`. Il construit la même version que `v6.2.0` sous un autre tag d'image, de sorte que vous voyez un nouveau build et un nouveau déploiement, et rien n'est mis à niveau.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version      = "latest"             # was "v6.2.0" — same release, new image tag
application_display_name = "Listmonk (lab)"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le changement de version exécute Cloud Build (environ 3 à 5 minutes), puis le pod est remplacé (`RollingUpdate` : le nouveau pod démarre avant que l'ancien ne s'arrête).

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/listmonk:latest
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                  # 200
```

Vos listes et abonnés survivent : ils résident dans Cloud SQL, et non dans le pod. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même téléchargée.

#### Pour aller plus loin {#explore-further-1}

- Définissez `admin_username = "lab-admin"` et appliquez : l'administrateur existant conserve le nom `admin`.

#### Points de vigilance {#watch-out-for-1}

- **Une version plus récente peut mettre à niveau votre base de données.** À chaque démarrage, le script de démarrage exécute `--install --idempotent` puis `--upgrade`, ce qui ne fait rien lorsque la base de données est à jour. Ainsi, un `application_version` plus récent peut mettre à niveau la base de données lorsque le nouveau pod démarre. Le passage de la version 5.1.0 à la version 6.2.0 a été testé : un abonné, une campagne et un paramètre modifié ont été conservés. Une mise à niveau ne peut pas être annulée sans sauvegarde, effectuez donc d'abord un export (Lab 17) et lisez le journal du pod si le nouveau pod ne devient jamais Ready — avec `RollingUpdate`, l'ancien pod continue de servir entre-temps.
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données et de nouveaux secrets — incluant un nouveau jeton d'API — et rend les anciens orphelins.

#### Rétablir {#revert-1}

```hcl
application_version      = "v6.2.0"
application_display_name = "Listmonk"
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** comprendre pourquoi Listmonk s'exécute avec exactement un réplica, le dimensionner et apprendre quels paramètres d'exécution sont appliqués uniquement lors de la création de la charge de travail.

**Vous allez :** consulter les paramètres de réplication et confirmer que l'autoscaler se maintient à un seul réplica · modifier la taille du pod et observer son remplacement · voir le plan refuser un minimum supérieur au maximum.
**Temps :** 25 min · **Coût :** le pod plus grand est facturé pour sa taille jusqu'à ce que vous fassiez un retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez « prebuilt » ou « custom ». |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définit le minReplicas du HPA (ex. : 1). |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods. DOIT rester à 1 : Listmonk met en cache les utilisateurs de l'API PAR INSTANCE. Par conséquent, tout utilisateur de l'API créé à l'exécution n'est utilisable que sur le réplica qui l'a créé et renvoie une erreur 403 « invalid API credentials » depuis les autres — un échec intermittent ayant l'apparence d'un problème d'authentification et qui ressemble à une absence de persistance de la base de données. Mesuré avec 2 réplicas : un utilisateur créé via POST /api/users sur le pod A s'est authentifié avec succès (200) auprès du pod A et a échoué (403) auprès du pod B, tandis que les données ordinaires (une liste créée sur le pod A) ÉTAIENT visibles depuis le pod B, confirmant que la base de données partagée est cohérente et que seul le cache utilisateur ne l'est pas. Le jeton rad-api injecté au démarrage n'est pas affecté car chaque réplica le réaffirme depuis Secret Manager à chaque démarrage. Préférez un dimensionnement vertical (cpu_limit / memory_limit). |
| `container_image` | `"listmonk/listmonk:latest"` | Oui | URI complet de l'image de conteneur. Utilisé lorsque container_image_source est défini sur « prebuilt ». (ex. : 'listmonk/listmonk:latest') |
| `container_port` | `9000` | Oui | Port TCP sur lequel Listmonk écoute à l'intérieur du conteneur. Par défaut à 9000. |
| `container_resources` | voir `variables.tf` | Oui | Requêtes et limites de ressources processeur et mémoire pour le conteneur. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur « custom ». |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour des connexions sécurisées par socket Unix vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource Service Kubernetes. |

**Pourquoi un seul réplica.** Listmonk met en cache les utilisateurs de l'API par processus. Mesuré sur ce module le 10-09-2026
avec deux réplicas : un utilisateur de l'API créé via l'interface d'administration ou `POST /api/users` sur un pod
s'est authentifié avec succès (**200**) sur celui-ci et a échoué (**403**) sur l'autre, tandis que les données ordinaires telles que les listes étaient
visibles depuis les deux, et le jeton `rad-api` configuré au démarrage fonctionnait sur les deux car chaque pod le réaffirme
au démarrage. C'est pourquoi `max_instance_count` a pour valeur par défaut 1 et que sa description indique qu'il doit y rester. Avec `max_instance_count = 1`, le HorizontalPodAutoscaler reste à 1 pod, et il n'y a pas de
PodDisruptionBudget (Lab 9). Dimensionnez plutôt Listmonk verticalement via `container_resources`.

`container_port` doit rester à 9000 (la configuration de Listmonk définit
`LISTMONK_app__address = "0.0.0.0:9000"`).

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 1
max_instance_count = 1
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour (Update)**. L'apply se termine avec succès (vert). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'       # 1

# The size of the running pod
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : un HPA fixé à 1 et un seul réplica. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur supérieure autorisée) : les pods sont remplacés par la nouvelle taille. *Extrait du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan (plan guard) :** définissez `min_instance_count = 2` avec `max_instance_count = 1`. La mise à jour
  échoue lors de la phase de plan car le minimum dépasse le maximum.

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez pas `max_instance_count` au-dessus de 1.** Un second réplica fait échouer par intermittence, avec une erreur 403, chaque utilisateur d'API que vous créez vous-même — un échec qui ressemble à une perte de données.
- `service_annotations` et `service_labels` ne s'appliquent qu'à **la création** sur un déploiement en cours d'exécution : apply vert, pas de différence (diff), pas de modification.
- Sur Autopilot, vous payez pour les **requêtes (requests)**. Si vous ne définissez pas les requêtes, elles deviennent égales aux limites.

#### Rétablir {#revert-2}

```hcl
min_instance_count  = 1
max_instance_count  = 1
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre en toute sécurité des configurations et des secrets au pod — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair ayant l'apparence de secrets automatiquement extraites de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · consulter le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod GKE à l'exécution. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement dans le pod GKE. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… vers le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer (ex. : 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets. Définissez sur null pour désactiver (ex. : '2592000s'). |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica dans votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite, dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour (Update)**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolled). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Listmonk ignore les variables `LAB_*` ; elles illustrent uniquement le mécanisme. Listmonk lit sa propre
configuration à partir des variables `LISTMONK_*` avec un **double underscore** entre les sections
(`LISTMONK_app__address`) ; celles-ci fonctionnent en tant qu'éléments `environment_variables` en clair, mais pas en tant qu'éléments
`secret_environment_variables`, car la synchronisation Secret Manager rejette `__` dans les noms de clés. C'est
également la raison pour laquelle ce module laisse `db_password_env_var_name` vide sur GKE : le script de démarrage associe
lui-même `DB_PASSWORD` à `LISTMONK_db__password`. La plupart des paramètres de Listmonk, tels que SMTP, résident dans
sa base de données et se modifient dans l'interface d'administration.

Un pod dont tous les conteneurs sont `Running` constitue en soi une preuve ici : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, de sorte qu'en ~1 à 2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double underscore (`LAB__KEY`) et observez la synchronisation le rejeter.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- `secret_rotation_period` n'effectue aucune rotation — il planifie uniquement des notifications.
- Les valeurs ayant fait l'objet d'une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et comment elle se met à jour, et isoler l'espace de noms (namespace) avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** basculer l'affinité de session · définir le délai de grâce (grace period) · activer la segmentation réseau et prouver que l'application sert toujours des requêtes et accède toujours à sa base de données.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. Utilisez 'LoadBalancer' pour un accès externe ou 'ClusterIP' pour un accès interne. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. |
| `workload_type` | `null` | **Non** | Contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour une charge sans état (stateless) ou 'StatefulSet' pour une charge avec état (stateful). |
| `termination_grace_period_seconds` | `30` | Oui | Secondes que Kubernetes attend après un signal SIGTERM avant de procéder à une interruption forcée. Plage valide : 0–3600. (par ex. 60) |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour le générer automatiquement à partir de application_name. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | Affinité de session pour le Service Kubernetes. Utilisez 'ClientIP' ou 'None'. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour l'inférer : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # no effect with one pod, but visible on the Service
termination_grace_period_seconds = 45       # time for an in-flight campaign batch to finish
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un rollout. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->9000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"     # 200
```

Appelez ensuite l'API avec le jeton `rad-api` (Tâche 2, étape 5) : `/api/lists` lit la base de données, donc
un code 200 prouve que le pod atteint toujours Cloud SQL via le proxy. Redis est désactivé sur ce module, sauf
si vous l'avez activé lors du Lab 15. Le trafic SMTP sortant vers un fournisseur de messagerie sur le port 587 ou 25 n'est **pas** inclus dans
la liste d'autorisation de la politique — voir la section *Watch out for*.

La NetworkPolicy autorise explicitement les plages du répartiteur de charge (load balancer) et des sondes de santé, le trafic client sur le port du conteneur (un répartiteur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les Google APIs, l'egress vers l'IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "Recreate"` et effectuez une modification de version : l'ancien pod s'arrête avant que le nouveau ne démarre, il y a donc une courte interruption mais jamais deux processus Listmonk en même temps. La valeur par défaut `RollingUpdate` est inférée car NFS est désactivé.
- `service_type` n'a aucun effet visible lorsque la Gateway est active : le Service est de toute façon créé en tant que `ClusterIP` (Lab 19). Accédez-y directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et le LB ; tout le reste est bloqué — pour Listmonk, cela inclut **le SMTP vers votre fournisseur de messagerie** sur les ports 25, 465 ou 587, ce qui arrêterait l'envoi des campagnes. Non testé sur ce module.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque persistant par blocs en basculant la charge de travail vers un StatefulSet, et prouver que les données survit au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC (PVC templates) dans la spécification du StatefulSet. S'applique uniquement lorsque workload_type est 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC de StatefulSet. (par ex. '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin à l'intérieur de chaque pod où le PVC propre au pod est monté. (par ex. '/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass pour les PVC du StatefulSet. Laissez à null pour utiliser la classe par défaut du cluster. |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS stables par pod de StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Ordre de création/suppression des pods pour le StatefulSet. Utilisez 'OrderedReady' ou 'Parallel'. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour laisser non défini. |

**Sur ce module, le PVC est un exercice technique.** Listmonk conserve ses données dans PostgreSQL et
n'écrit rien dans `/srv/appdata` ; le fichier marqueur ci-dessous est le vôtre. Le seul chemin dans lequel Listmonk
écrit réellement est `/listmonk/uploads` (media) — voir *Explore further*.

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
stateful_fs_group              = 1000            # the Listmonk image runs as root (USER root), so this is not needed to write
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-5}

- Pointez plutôt le disque vers le chemin des médias de Listmonk : `stateful_pvc_mount_path = "/listmonk/uploads"`. Le montage de bucket par défaut (Lab 14) cède alors sa place et les téléversements effectués sous **Campaigns → Media** sont conservés sur le disque et non dans le bucket. Vérifié dans un plan (plan), et non sur un site en cours d'exécution.
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de concert avec les options de taille et de chemin associées si elles sont absentes.
- Avec un plus grand nombre de réplicas, chaque pod du StatefulSet obtiendrait son **propre** PVC — le stockage par pod n'est pas du stockage partagé. Listmonk doit de toute façon rester à un seul réplica (Lab 4).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'au moment de la création sur un StatefulSet : le modifier ultérieurement s'applique en vert mais ne change rien.
- Modifier `stateful_pvc_storage_class` par la suite n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans écart dans le plan (plan diff).
- La classe par défaut est basée sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). Le changement a généralement bien eu lieu : exécutez de nouveau **Update** sans modification ; l'opération se termine.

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
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour éviter de continuer à payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre comment le module protège la disponibilité lors des perturbations volontaires, et pourquoi un Listmonk à réplica unique ne dispose pas de PodDisruptionBudget.

**Vous allez :** confirmer qu'aucun PDB n'existe avec les valeurs par défaut · comprendre pourquoi · voir l'impact d'une mise à niveau de nœud sur une application à un seul pod.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles pendant les perturbations. Accepte un entier ou un pourcentage (ex. « 1 », « 50% »). |

**Un PDB nécessite au moins deux réplicas pour être utile.** Avec `pdb_min_available = "1"` et un seul réplica, un PDB autoriserait zéro perturbation volontaire et bloquerait chaque évacuation de nœud ainsi que chaque mise à niveau GKE. Le socle omet donc le PDB dès que `max_instance_count` vaut 1 — ce qui est toujours le cas sur Listmonk, car un deuxième réplica corrompt les identifiants d'API créés par l'utilisateur (Lab 4). Ainsi, `enable_pod_disruption_budget` est activé par défaut mais ne crée rien ici.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
```

Ce sont les valeurs par défaut ; il n'y a rien à modifier pour une application à réplica unique.

#### Étape 2 — Appliquer {#step-2--apply-6}

Aucun apply n'est nécessaire. Si vous lancez quand même un apply, rien n'est créé.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb -n "$NS"                                              # No resources found
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.replicas}{" "}{.spec.strategy.type}{"\n"}'   # 1 RollingUpdate
```

#### Pour aller plus loin {#explore-further-6}

- Lors d'une mise à niveau de nœud Autopilot, le pod unique est évacué et replanifié ; attendez-vous à une courte coupure pendant que le nouveau pod démarre et exécute ses étapes de démarrage. La stratégie de mise à jour étant `RollingUpdate`, un *déploiement* (rollout, mise à jour de version) ne présente pas cette coupure — le nouveau pod devient Ready avant que l'ancien ne s'arrête.
- Planifiez vos campagnes en dehors de la fenêtre de maintenance du cluster si quelques minutes d'indisponibilité comptent.

#### Points de vigilance {#watch-out-for-6}

- N'augmentez pas `max_instance_count` pour obtenir un PDB : le problème du cache des utilisateurs d'API (Lab 4) est pire qu'un redémarrage rapide.
- Un `pdb_min_available` égal au nombre de répliques bloquerait toute évacuation ; le module refuse cette combinaison au moment du plan pour les applications qui effectuent un scale.

#### Rétablir {#revert-6}

Rien à annuler.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** comprendre les sondes de Listmonk et la vérification de santé de la Gateway qu'elles alimentent, puis ajouter une surveillance synthétique et basée sur des métriques sur un chemin valide.

**Vous allez :** lire les sondes actives et la vérification de santé de la Gateway · identifier quelle variable de sonde est active sur ce module · créer un test de disponibilité (uptime check) sur le chemin de santé public de Listmonk · ajouter une règle d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** la variable `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) Kubernetes. Listmonk expose /api/health. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) Kubernetes. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check) Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs.** Ce module ne possède pas de variable `liveness_probe` distincte : son wrapper associe `health_check_config` à la sonde de vivacité de la configuration Listmonk et `startup_probe_config` à sa sonde de démarrage, de sorte que sur Listmonk **les deux sont actives**. `health_check_config` pilote les sondes de vivacité *et* de disponibilité (readiness) de kubelet et, comme le socle la met en miroir dans le champ `HealthCheckPolicy` de la Gateway, elle pilote également la vérification de santé de l'équilibreur de charge.

Toutes deux utilisent par défaut **TCP** sur le port 9000. Leur champ `path` indique `/api/health`, mais une sonde TCP ignore le chemin — ce qui importe, car `/api/health` nécessite une authentification et répond par 403. Ne basculez aucune des deux sondes en HTTP sur ce chemin : kubelet marquerait le pod comme non prêt (unready) et la Gateway renverrait une erreur 503. Si vous souhaitez une sonde HTTP, utilisez `/health`, l'endpoint public de Listmonk. `uptime_check_config` est un contrôle HTTP et **utilise** bien son chemin, et sa valeur par défaut est également `/api/health` — un test de disponibilité laissé sur la valeur par défaut échouerait donc indéfiniment. Définissez-la sur `/health`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/health"               # public; the default /api/health answers 403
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

**Mise à jour**. Un test de disponibilité et une règle d'alerte sont créés ; le pod n'est pas modifié. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.tcpSocket.port}{"  "}{.spec.template.spec.containers[0].readinessProbe.tcpSocket.port}{"  "}{.spec.template.spec.containers[0].startupProbe.tcpSocket.port}{"\n"}'
# 9000  9000  9000
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# a TCP check on the serving port

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- Basculez la sonde de vivacité en HTTP sur le chemin public et observez qu'elle devient une sonde `httpGet` et un contrôle de santé HTTP : `health_check_config = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }`. Exécutez la sonde comme le ferait kubelet (Tâche 2, étape 3). Non testé sur ce module.
- Un contrôle TCP prouve seulement qu'un service écoute sur le port 9000 ; le test de disponibilité sur `/health` prouve que Listmonk répond en HTTP sur l'ensemble du parcours.

#### Points de vigilance {#watch-out-for-7}

- **Ne donnez jamais à une sonde le chemin `/api/health` avec le type `HTTP`.** Elle renvoie une erreur 403 : le pod ne devient jamais prêt (démarrage) ou redémarre en boucle (vivacité), et la Gateway renvoie 503.
- Modifiez les sondes dans `health_check_config` et `startup_probe_config` sur ce module — il ne possède pas de variable `liveness_probe`.
- Un `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; c'est la réponse HTTP à travers la Gateway qui constitue le signal.

#### Rétablir {#revert-7}

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié, et un service annexe que l'application contacte via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs init (avec le remplacement à l'identique du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service annexe `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes exécutés une seule fois lors du déploiement pour initialiser l'application. Le job db-init par défaut crée la base de données PostgreSQL et l'utilisateur. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette valeur est ici fausse par défaut. Un job dépendant est donc créé dès que l'objet Job de son prédécesseur existe, sans attendre que ce dernier réussisse — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 secondes et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches planifiées récurrentes déployées sous forme de CronJobs Kubernetes. |
| `additional_services` | `[]` | **Non** | Déploiements Kubernetes supplémentaires aux côtés de l'application principale. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Listmonk Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../Listmonk_Common/scripts/db-init.sh"
    secret_env_vars  = { ROOT_PASSWORD = "database_password_secret", DB_PASSWORD = "database_password_secret" }   # as in the default
    execute_on_apply = true
    max_retries      = 1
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

**Mise à jour**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un rollout de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Comptez environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -q -S -O /dev/null "$NGINX_URL" 2>&1 | head -1'
# a 200 status line
```

#### Pour aller plus loin {#explore-further-8}

- Retirez `execute_on_apply = true` de `lab-base` et relancez l'apply (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` force Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs mal positionnés.
- Définissez `suspend = true` sur le CronJob et vérifiez que `kubectl get cronjob` indique `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en même temps** que le job intégré `db-init`. Un job portant le même nom **remplace** le job intégré et doit donc accomplir la même tâche.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods annexes sont facturés comme n'importe quel pod. Listmonk n'utilise pas `NGINX_URL` ; cela sert uniquement à illustrer le mécanisme.
- Le job `db-init` crée le rôle et la base de données de Listmonk. Une liste sans ce job laisse un déploiement neuf sans utilisateur de base de données, empêchant Listmonk de démarrer. L'installation du schéma et l'initialisation des utilisateurs d'API ne sont pas des jobs — elles s'exécutent dans le script de démarrage du pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son comportement, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Ce que vous allez faire :** activer Binary Authorization et consulter la configuration du cluster ainsi que la stratégie du projet · constater que la stratégie par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build qui lance un build automatique lors d'un push sur GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub pour la CI/CD. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application Cloud Build GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image conteneur pour Binary Authorization. Cela ne bloque rien en soi : la stratégie par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la stratégie du projet exige des attestations. Ces deux éléments sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
# binauthz_evaluation_mode is a platform-wiring variable here (Appendix); its default
# "ALWAYS_ALLOW" audits everything and blocks nothing
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire avertit que ce paramètre n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La stratégie du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la stratégie par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la stratégie du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** builder et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une stratégie plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la stratégie, y compris pour les retours arrière.

#### Points de vigilance {#watch-out-for-9}

- La stratégie Binary Authorization est un **élément unique à l'échelle du projet** (singleton) : la durcir affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé lors du plan (plan time) — les releases proviennent exclusivement du pipeline.
- Avec Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-9}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** activer le montage NFS partagé, vérifier que les fichiers qu'il contient survivent au remplacement d'un pod, et observer comment le NFS modifie la stratégie de déploiement et fournit Redis.

**Ce que vous allez faire :** activer le NFS sur un chemin de votre choix · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · voir la stratégie de mise à jour basculer vers `Recreate`.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base d'une VM GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Listmonk n'utilise pas le partage.** Il conserve ses données dans PostgreSQL et écrit les médias dans `/listmonk/uploads`, que ce module rend durable en y montant par défaut le bucket `uploads` (Lab 14), et non un partage NFS. Le NFS est désactivé par défaut. L'activer relève de l'exercice technique — et constitue le prérequis du Lab 15, car l'hôte Redis par défaut est le serveur NFS. `nfs_instance_name` et `nfs_instance_base_name` nomment le serveur NFS à utiliser ou à créer ; ne les modifiez pas sur un socle `Services_GCP` (foundation).

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # anywhere Listmonk does not already use
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (avertissement : `enable_nfs` n'est pas update-safe). Le modèle de pod (pod template) change, la stratégie de mise à jour devient `Recreate`, et le pod est remplacé — entraînant une courte interruption de service. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS would also carry Redis (empty REDIS_HOST unless Lab 15 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-10}

- Définissez `enable_redis = true` sans `redis_host` alors que le NFS est désactivé : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS.
- Avec `nfs_mount_path = "/listmonk/uploads"`, le montage de bucket par défaut (Lab 14) cède sa place et les médias sont conservés sur le partage à la place (vérifié dans un plan, pas sur un site en cours d'exécution). Le montage de bucket est la configuration par défaut et ne nécessite pas de NFS.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seul un cycle écriture-redémarrage-lecture permet de le prouver.
- Avec le NFS activé, chaque déploiement arrête l'ancien pod avant de démarrer le nouveau : les montées de version s'accompagnent d'une courte interruption de service qui n'existait pas auparavant.

#### Rétablir {#revert-10}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

La stratégie revient à `RollingUpdate`. Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lors de la suppression du déploiement.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** voir le bucket `uploads` du module monté là où Listmonk écrit ses médias, prouver qu'un fichier uploadé survit au remplacement d'un pod, et chiffrer les buckets avec une clé gérée par le client.

**Vous allez :** relire le montage par défaut de `gcs-<service>-uploads` sur `/listmonk/uploads` avec le pilote CSI GCS Fuse ·
uploader une image dans Listmonk et la retrouver dans le bucket · remplacer le pod et confirmer que l'image
charge toujours · activer éventuellement CMEK.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner. Utilisé uniquement lorsque create_cloud_storage est à true. |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers à l'aide du pilote CSI GCS Fuse. Le bucket d'uploads est également toujours monté sur /listmonk/uploads, afin que les médias uploadés survit à un redémarrage ; vos entrées y sont ajoutées. Une entrée avec ce chemin de montage prend sa place. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée une clé KMS CMEK pour le chiffrement du stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définir à 0 pour désactiver (par ex. 7). |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 jours, valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définir à 0 pour désactiver (par ex. 30). REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 jours, valeur de Services_GCP). |

**Où Listmonk écrit.** La configuration de Listmonk définit `LISTMONK_upload__provider =
filesystem` et `LISTMONK_upload__filesystem__upload_path = /listmonk/uploads`, et crée le
bucket `gcs-<service>-uploads`. Le module monte toujours ce bucket sur `/listmonk/uploads`, de sorte que
chaque image uploadée sous **Campaigns → Media** est écrite dans le bucket et s'y trouve toujours
après le remplacement du pod suivant. Vos propres entrées `gcs_volumes` sont ajoutées à ce montage. Il est
omis uniquement lorsque votre propre entrée, un partage NFS ou un disque persistant est monté sur `/listmonk/uploads` ;
les uploads sont alors conservés à cet endroit (vérifié dans un plan Terraform, pas sur un site en cours d'exécution). Ce lab montre le montage
et le prouve.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
gcs_volumes = []                       # leave empty: the module mounts gcs-<service>-uploads at /listmonk/uploads by default
# manage_storage_kms_iam = true        # optional: CMEK on the module's buckets
```

L'image Listmonk s'exécute en tant que root, les options de montage par défaut suffisent donc pour écrire ; une application s'exécutant
en tant qu'utilisateur non root aurait également besoin des options de montage `uid`/`gid`.

#### Étape 2 — Appliquer {#step-2--apply-11}

Rien à appliquer pour le montage : il est présent par défaut et le pod s'exécute déjà avec le sidecar GCS
Fuse. Exécutez **Update** uniquement si vous avez activé CMEK. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

Le montage par défaut et le cycle upload-redémarrage-lecture ont été testés sur un site Listmonk GKE réel le 25 décembre 2026. L'option CMEK n'a pas été exécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /listmonk/uploads; echo probe > /listmonk/uploads/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-uploads/probe.txt"                                  # probe
```

Passons maintenant au test réel. Dans l'interface d'administration, ouvrez **Campaigns → Media** et uploadez une petite image, puis :

```bash
gcloud storage ls "gs://gcs-$SERVICE-uploads/"                     # your image is in the bucket
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
```

Rechargez **Media** et ouvrez l'image : elle doit toujours s'afficher. Testé sur un site réel le 25 décembre
2026 : le fichier était toujours présent, identique, après un redémarrage et après un second apply.

#### Pour aller plus loin {#explore-further-11}

- Avec le code précédent, qui ne montait pas le bucket, les mêmes opérations d'upload et de redémarrage faisaient perdre le
  fichier : l'enregistrement du média survivait mais pas le fichier.
- Avec `manage_storage_kms_iam = true`, vérifiez
  `gcloud storage buckets describe "gs://gcs-$SERVICE-uploads" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-11}

- L'ajout de vos propres entrées `gcs_volumes` conserve le montage par défaut. L'une de vos entrées montée sur
  `/listmonk/uploads` prend sa place, et les uploads vont alors dans votre bucket (vérifié dans un plan Terraform,
  pas sur un site en cours d'exécution).
- **Sites existants :** les fichiers uploadés avant cette modification se trouvent à l'intérieur du pod, et non dans le bucket.
  La mise à jour remplace le pod et ils sont perdus. Rien ne les copie. Téléchargez-les depuis la
  page Media avant de faire la mise à jour, puis uploadez-les à nouveau ensuite.
- Le bucket `uploads` a le paramètre `force_destroy` défini : la suppression du déploiement supprime tous les fichiers
  uploadés. Copiez-les d'abord (notes de la Tâche 6).
- Un volume PVC (Lab 7) ou NFS (Lab 13) monté sur `/listmonk/uploads` prend la place du montage
  du bucket : les uploads se trouvent alors sur ce disque, et non dans le bucket (vérifié dans un plan Terraform, pas sur un site en cours d'exécution).
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un
  socle `Services_GCP`, dont le registre partagé gère sa propre politique.

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
manage_storage_kms_iam = false
```

Le montage reste en place : c'est le paramètre par défaut, et les uploads continuent d'aller dans le bucket. Les trousseaux de clés et clés KMS ne peuvent pas être supprimés dans
GCP ; une clé que vous avez créée reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître sous forme de secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun — l'étape 1 active également NFS, car l'hôte Redis par défaut est le serveur NFS et Listmonk est livré avec NFS désactivé.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis. Listmonk ne nécessite pas Redis ; cette variable est fournie pour la compatibilité de la plateforme. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est à true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Laisser vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
enable_nfs   = true                        # Group 13: without it or a redis_host the plan fails
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le secret explicit-secrets est mis à jour et le pod est remplacé (NFS impose la stratégie `Recreate`). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la ligne de base, où Redis est désactivé et où aucune variable `REDIS_*` n'est présente. Sans
`redis_auth`, la même commande affiche `REDIS_URL=redis://<nfs-ip>:6380` au lieu de `REDIS_AUTH`.

**Ce que Listmonk en fait : rien.** Listmonk ne prend pas en charge Redis et ne lit aucune variable `REDIS_*` ;
la description `enable_redis` du module le précise. Considérez ce lab comme la lecture de la
configuration injectée par le socle.

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour les applications qui n'utilisent pas Redis.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un service Redis géré.

#### Points de vigilance {#watch-out-for-12}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL afin de ne pas y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-12}

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** voir quels paramètres de base de données nomment réellement la base de données de Listmonk, ajouter des alias de variables d'environnement et exécuter une véritable rotation de mot de passe sans interrompre Listmonk.

**Vous allez :** confirmer que `application_database_name`/`user` ne renomment rien · ajouter des variables d'environnement d'alias pour l'hôte, l'utilisateur, le nom et le port · activer la rotation automatique des mots de passe, la déclencher et confirmer que Listmonk se reconnecte.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run de rotation, un service de répartition et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation de mot de passe de base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer l'application. (ex. : 90) |
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Listmonk nécessite PostgreSQL. |
| `application_database_name` | `"listmonk"` | Oui | Nom de la base de données à créer dans Cloud SQL. (ex. : 'listmonk') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée pour compatibilité et INERTE : la modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"listmonk"` | Oui | Nom d'utilisateur de la base de données pour l'application Listmonk. (ex. : 'listmonk') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16–64. (ex. : 32) AVERTISSEMENT : modifier ceci sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur n'a aucune étape de propagation. Définissez-le une fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL. Listmonk ne nécessite pas d'extensions supplémentaires. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation de plugins MySQL. Non applicable pour Listmonk (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable pour Listmonk. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Notes spécifiques à Listmonk.**

- `application_database_name` et `application_database_user` ne sont **pas utilisées pour le nommage** (leurs descriptions le disent explicitement) : le module socle crée la base de données et l'utilisateur sous des noms dérivés du nom de service et les injecte sous les noms `DB_NAME` et `DB_USER`, que le script de démarrage de Listmonk associe à `LISTMONK_db__database` et `LISTMONK_db__user`.
- `database_type` doit rester `POSTGRES_15` : le script de démarrage et le job `db-init` utilisent tous deux `psql`, et Listmonk ne prend en charge que PostgreSQL. `enable_mysql_plugins` et `mysql_plugins` ne s'appliquent pas ; Listmonk n'a besoin d'aucune extension PostgreSQL.
- Listmonk n'a pas besoin des alias `DB_*` ; ceux ci-dessous illustrent uniquement le mécanisme. Laissez `db_password_env_var_name` vide : le nom propre que lui donne Listmonk, `LISTMONK_db__password`, contient un double underscore, que la synchronisation des secrets GKE rejette, et le script de démarrage associe de toute façon `DB_PASSWORD` à celui-ci.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
application_database_name      = "labgkedb"          # set to prove it is inert
application_database_user      = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le pod bascule avec les nouvelles variables d'environnement ; le job de rotation, le répartiteur et le déclencheur sont créés. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

À présent, effectuez une vraie rotation du mot de passe, puis faites en sorte que Listmonk le prenne en compte :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "password authentication|API user|Starting listmonk"
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: token rad-api:$TOKEN" "$URL/api/lists"   # 200
```

Les étapes `psql` du script de démarrage et Listmonk lui-même se connectent avec le nouveau mot de passe ; l'appel d'API lit la base de données.

#### Pour aller plus loin {#explore-further-13}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` fait échouer le plan — lisez l'erreur, mais n'appliquez pas de `NONE` fonctionnel : Listmonk ne peut pas s'exécuter sans PostgreSQL.

#### Points de vigilance {#watch-out-for-13}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit une nouvelle version de secret tandis que la base de données conserve l'ancien mot de passe — chaque connexion échoue jusqu'à ce que `db-create` soit réexécuté. Utilisez plutôt la rotation.
- Après une rotation, le pod conserve le mot de passe avec lequel il a démarré jusqu'à ce qu'il redémarre ; redémarrez après l'intervalle de synchronisation (l'étape ci-dessus s'en charge).
- La rotation modifie **uniquement** le mot de passe de la base de données. Le mot de passe administrateur et le jeton `rad-api` sont des secrets distincts et ne font pas l'objet d'une rotation.

#### Rétablir {#revert-13}

```hcl
application_database_name      = "listmonk"
application_database_user      = "listmonk"
db_host_env_var_name           = ""
db_user_env_var_name           = ""
db_name_env_var_name           = ""
db_port_env_var_name           = ""
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

La désactivation de la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (ayant fait l'objet d'une rotation) reste valide.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier la planification du CronJob de sauvegarde et la rétention · exécuter un export immédiat et trouver le fichier dans le bucket de sauvegarde · voir quel fichier une restauration lit.
**Durée :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare d'exemple de sauvegarde pour Listmonk.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de base de données lors du déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors de l'établissement du plan. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à importer. (ex. : 'backup.sql') |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. Laissez vide pour désactiver. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**Quel fichier une restauration lit.** L'importation lit `backup_file`, un nom de fichier brut dans `gs://gcs-$SERVICE-backups/` — sur ce module, il se présente sous la forme, par défaut `backup.sql`, de sorte que `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/backup.sql`. Rien ne prépare ce fichier pour Listmonk ; consultez la section *Pour aller plus loin*. La sauvegarde couvre uniquement la base de données — abonnés, listes, campagnes, modèles et paramètres — et non les médias importés (Lab 14).

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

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

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu.
- **Restauration (à lire dans le code, non exécutée sur ce module).** Une sauvegarde s'effectue uniquement dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Effectuez donc un second déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Redémarrez le pod par la suite pour que le script de démarrage réapplique `app.root_url` et l'utilisateur `rad-api` aux lignes restaurées.

#### Points de vigilance {#watch-out-for-14}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* (contient déjà … tables, la sauvegarde n'a donc pas été restaurée), et la mise à jour échoue. Configurez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-14}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données après le provisioning. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root de la base de données. |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job des scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-15}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque afin que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés en toute sécurité.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent dans l'ordre alphabétique des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Conservez vos tables séparées de celles de Listmonk : son installateur est propriétaire de ce schéma.
- Les scripts doivent exister avant l'update ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel Listmonk s'exécute déjà, le déplacer vers votre propre domaine si vous en avez un, et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par la ligne de base · éventuellement basculer vers votre propre domaine et observer les liens de Listmonk suivre ce changement · apprendre ce que fait le renommage de l'IP statique.
**Durée :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale — déjà inclus dans la ligne de base · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE pour le ciblage des règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est à true. |
| `reserve_static_ip` | `true` | Oui | Provisionne une IP externe statique globale pour l'équilibreur de charge. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour générer automatiquement. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Listmonk : la ligne de base s'exécute déjà derrière la Gateway** (tâche 1, étape 3), de sorte que les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, puis soit la déplacer vers votre propre domaine (`application_domains = ["lists.example.com"]`, puis un enregistrement `A` pointant vers l'IP de la Gateway), soit, dans la section *Explore further*, la désactiver. Les liens publics de Listmonk suivent `GKE_SERVICE_URL` : le script de démarrage l'écrit dans `app.root_url` à chaque démarrage de pod.

#### Étape 2 — Appliquer {#step-2--apply-16}

Uniquement si vous définissez un domaine : **Update** (avertissement : `enable_custom_domain` n'est pas update-safe). La Gateway `$PREFIX-gateway`, HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # a TCP check

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

Après un changement de domaine, redémarrez le pod et vérifiez que la ligne de log `Setting app.root_url to …` mentionne le nouvel hôte.

#### Pour aller plus loin {#explore-further-16}

- **Confirmer qu'il n'y a pas de seconde porte.** `kubectl get svc "$SERVICE" -n "$NS"` montre `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que rien n'atteint les pods en contournant IAP ou Cloud Armor. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un véritable `LoadBalancer` avec sa propre IP et `GKE_SERVICE_URL` suit la nouvelle adresse au prochain démarrage du pod. Les liens `app.root_url` de Listmonk le suivent lors de ce démarrage, et les navigateurs y accèdent en HTTP simple — non testé sur ce module.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour Listmonk.

#### Points de vigilance {#watch-out-for-16}

- Changer l'adresse publique déplace l'URL propre de Listmonk avec elle. Les liens de désabonnement, d'acceptation (opt-in) et d'archivage dans les e-mails **déjà envoyés** pointent vers l'ancienne adresse et cessent de fonctionner.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

C'est la ligne de base. Si vous avez désactivé la Gateway, la réactiver crée une nouvelle IP globale, un nouvel hôte `nip.io` et un nouveau certificat : relancez la tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`. Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan (plan-time) de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via IAP. Utilisez le format 'user:email@example.com'. |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés à accéder via IAP. Utilisez le format 'group:name@example.com'. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth. Requis lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (API et services → Écran de consentement OAuth) : configurez-le (type *Internal* si votre projet est dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (API et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est défini sur true, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, IAP est désactivé silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Remplissez-les ensuite et faites un **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de Listmonk. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-17}

- **IAP bloque également les liens d'abonné.** Les liens d'abonnement, de désabonnement et d'archivage dans les e-mails, ainsi que le formulaire d'abonnement public, passent tous par la Gateway. Par conséquent, les abonnés qui ne figurent pas sur la liste se voient refuser l'accès par IAP. Les intégrations appelant l'API avec le jeton `rad-api` ne possèdent pas non plus d'identité Google. IAP convient à un Listmonk interne, et non à un outil qui envoie des e-mails au public.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés en même temps.)

#### Points de vigilance {#watch-out-for-17}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le guide *Explore further* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisation vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/health` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un pare-feu applicatif (WAF) Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la stratégie associée au service backend de la Gateway · voir les sondes d'attaques SQLi/XSS passer de 200 à 403 · activer Cloud CDN hors bande (out-of-band).
**Durée :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor placé derrière un équilibreur de charge HTTPS mondial (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours son propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune stratégie n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend Ingress de GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_cloud_armor` n'est pas sécurisé contre les mises à jour). Si la Gateway n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP de l'équilibreur de charge régional est libérée. Environ 10 minutes, plus le temps de génération du certificat.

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

Activez CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-18}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de stratégie — seule la stratégie propre au module est toujours attachée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (*Explore further* du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors d'une réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée ; si aucune autre fonctionnalité des groupes 19 à 21 ne maintient la Gateway, celle-ci est supprimée et une adresse IP d'équilibreur de charge régional est à nouveau réservée (relisez `LB_IP`).

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque ce paramètre est activé, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie VPC-SC. Découvert automatiquement si le champ est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

**Update** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé le service VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre : le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-19}

- Dans **IAM & Admin → Audit Logs** (IAM et administration > Journaux d'audit), consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément le chargement des images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-19}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Ne procédez pas à un scale-out.** Listmonk s'exécute avec un seul réplica et doit le rester (Lab 4). Le module gère la spécification de la charge de travail, de sorte qu'un `kubectl scale` manuel est annulé lors du prochain apply. Pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et le pod est remplacé (`RollingUpdate`, ou `Recreate` si vous avez activé NFS).

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image poussée à nouveau :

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

6. **Relancer un job de configuration de la base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue propre de l'application plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "schema install|root_url|API user|error" | tail -5
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Listmonk output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="listmonk"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** (Charges de travail) affiche l'utilisation du processeur, de la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** (Services réseau > Équilibrage de charge) affiche le taux de requêtes, la latence et l'état des serveurs principaux (backends), et les décisions Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Résoudre les problèmes et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types d'incidents observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les anciennes versions considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a bien été découvert, mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à un **arrêt par la sonde (probe kill)**, et non à un dépassement de mémoire (qui indique `OOMKilled`). Sur ce module, les sondes sont de type TCP ; un arrêt par la sonde signifie que Listmonk a cessé d'écouter sur le port 9000, ou que quelqu'un a basculé une sonde en HTTP sur `/api/health` (Lab 10).
- **Le journal du pod s'arrête avant `Starting listmonk...`, ou affiche `password authentication failed` :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation (init job) a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement sans effet.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` en indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en expose aucun sur son formulaire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, vérifiez que `HealthCheckPolicy` reflète toujours une sonde TCP (Lab 10). `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Points de vigilance* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `admin_username`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle) et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour de StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur (provider). Relancez **Update** sans modifier les paramètres ; lors des tests, la deuxième tentative a abouti dans les deux cas.
- **Échec de la compilation ou de la mise en miroir de l'image (Image build or mirror failed) :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités liées à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé : la charge de travail
Kubernetes et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les IP statiques, la politique Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL préparé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, attendez et réessayez.

---

### Notes propres à Listmonk pour les tâches 3 à 6 {#listmonk-specific-notes-for-tasks-36}

- **Mise à niveau de Listmonk.** Définissez `application_version` sur une version plus récente (Lab 3). Le script
  de démarrage met à niveau la base de données au démarrage du nouveau pod. Une mise à niveau ne peut pas être annulée sans
  sauvegarde, effectuez donc d'abord un export (Lab 17) et surveillez les logs du nouveau pod.
- **Réplica unique.** Conservez `max_instance_count = 1` (Lab 4) ; les utilisateurs de l'API que vous créez vous-même sont
  mis en cache par processus.
- **Jeton d'API pour les intégrations.** L'utilisateur `rad-api` et son jeton basé sur un secret sont réinitialisés à
  chaque démarrage ; pointez les intégrations vers le secret du jeton plutôt que vers un jeton copié depuis l'interface utilisateur.
- **Les liens dans les e-mails pointent vers le mauvais hôte.** `app.root_url` est réécrit à partir de `GKE_SERVICE_URL`
  à chaque démarrage de pod (Lab 19) ; le modifier sous **Settings** ne persiste pas.
- **Médias manquants après un redémarrage.** Le bucket `uploads` est monté par défaut ; lisez le
  point de montage pour voir ce qui se trouve à `/listmonk/uploads` (Lab 14). Les fichiers téléversés avant
  la mise à jour qui a ajouté le montage par défaut se trouvaient à l'intérieur du pod et sont perdus.
- **Démantèlement.** La suppression du déploiement supprime la base de données Listmonk — tous les abonnés, listes et
  campagnes —, ainsi que le bucket `uploads`. Effectuez d'abord un export (Lab 17) et copiez les médias :
  `gcloud storage cp -r "gs://gcs-$SERVICE-uploads" ./listmonk-uploads`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifiez les noms des modules dont dépend ce module. |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Spécifiez les services du module. |
| `credit_cost` | `110` | **Non** | Spécifiez le coût du module. |
| `require_credit_purchases` | `false` | **Non** | Définissez sur true pour exiger l'achat de crédits. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (par ex. 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Compte de service à emprunter lors de l'appel aux API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — n'a aucun effet dans ce module. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes. Non référencé — n'a aucun effet dans ce module. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts d'initialisation. Utilise par défaut les scripts intégrés du module. Non référencé — n'a aucun effet dans ce module. |
| `container_protocol` | `"http1"` | Oui | `h2c` annonce `appProtocol: kubernetes.io/h2c` sur le port de service afin que les backends de la passerelle parlent HTTP/2 en clair (gRPC). |
| `job_execution_wait_timeout` | `900` | Oui | Secondes maximales pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'abandonner, de sorte qu'un job bloqué échoue rapidement à l'apply au lieu de se bloquer jusqu'à l'expiration du délai externe du build. Définissez-le au moins sur le temps d'exécution propre du job plus une marge. |
| `network_name` | `""` | Oui | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré. Intégré uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `timeout_seconds` | `300` | Oui | Délai d'attente du backend écrit dans `GCPBackendPolicy` de la passerelle (`timeoutSec`). Prend effet une fois que la passerelle existe (Labs 19–21). |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget temporel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB, et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit approvisionné et cette attente est déduite de ce budget avant que tout travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Reconstruire Listmonk avec une nouvelle `application_version` et observer quels champs d'identité ce module ignore |
| Lab 4 — Runtime & Scaling | Lire le paramètre à réplica unique et comprendre pourquoi Listmonk doit le conserver, puis voir un changement de CPU/mémoire remplacer le pod |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence d'identifiants être déplacées automatiquement dans un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes, la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant et **prouver** la persistance avec une séquence écriture-redémarrage-lecture |
| Lab 9 — Reliability | Comprendre pourquoi un Listmonk à réplica unique ne dispose pas de PodDisruptionBudget, et ce que cela implique lors des mises à niveau de nœuds |
| Lab 10 — Observability | Lire les sondes TCP de Listmonk et la vérification de santé de la Gateway qu'elles alimentent, puis ajouter un test de disponibilité sur un chemin public et une alerte personnalisée |
| Lab 11 — Workload Automation | Enchaîner vos propres jobs après le `db-init` de Listmonk, ajouter un CronJob planifié et un service auxiliaire que le pod de Listmonk atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Activer le montage NFS partagé (que Listmonk n'utilise pas lui-même), prouver que les fichiers qu'il contient survivent à un redémarrage, et observer le changement de stratégie de déploiement |
| Lab 14 — Cloud Storage | Voir le bucket `uploads` monté là où Listmonk écrit ses médias, et prouver qu'un téléversement survit au remplacement d'un pod |
| Lab 15 — Redis Cache | Activer Redis et voir exactement quelles variables atteignent le pod — que Listmonk ne lit jamais lui-même |
| Lab 16 — Database Backend | Découvrir quels paramètres de base de données nomment réellement la base de Listmonk, ajouter des alias de variables d'environnement et effectuer une rotation de mot de passe en conditions réelles |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir quel fichier une restauration lit réellement |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données Listmonk |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel Listmonk s'exécute déjà, le déplacer vers votre propre domaine et voir les liens de Listmonk s'adapter |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant Listmonk avec IAP et voir l'impact sur les liens des abonnés |
| Lab 21 — Cloud Armor & CDN | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et voir ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'enregistrement des audits de projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
