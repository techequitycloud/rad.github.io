---
title: "Langfuse sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Langfuse sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Langfuse_GKE.md @ 3ab7d334 sha256:d750e701154d -->

# Langfuse sur GKE Autopilot — Guide de lab {#langfuse-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Langfuse_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie à attendre le premier déploiement et le certificat `nip.io` ; chaque lab de fonctionnalité prend 15 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

Langfuse est une plateforme d'ingénierie LLM open source : traçage, gestion des prompts, évaluations et métriques pour les applications construites sur des grands modèles de langage. Le module **Langfuse sur GKE Autopilot** exécute Langfuse **v2** en tant que Deployment Kubernetes sur le cluster GKE Autopilot partagé, à l'écoute sur le port 3000, avec un sidecar Cloud SQL Auth Proxy connecté à Cloud SQL pour PostgreSQL 15 et un équilibreur de charge Gateway API protégé par un certificat `nip.io` géré par Google. Les éléments spécifiques à Langfuse proviennent de la configuration d'application Langfuse partagée : une image personnalisée construite à partir de `langfuse/langfuse` (tag `application_version`, valeur par défaut `2.95.11`) dont le point d'entrée assemble le fichier `DATABASE_URL` de Prisma à partir des variables `DB_*` de la plateforme, définit `NEXTAUTH_URL` comme URL publique du déploiement et lance le script de démarrage propre à l'image (qui applique les migrations Prisma et démarre le serveur Next.js) ; le job `db-init` qui crée le rôle et la base de données ; et trois secrets générés injectés en tant que `NEXTAUTH_SECRET`, `SALT` et `LANGFUSE_INIT_USER_PASSWORD` (le premier mot de passe de l'administrateur).
Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Langfuse v2 conserve l'ensemble des données — utilisateurs, organisations, projets, clés API, traces et prompts — dans PostgreSQL. Le module épingle intentionnellement la branche v2 : Langfuse v3 nécessite également ClickHouse, Redis et un stockage d'objets compatible S3, et ce module n'en déploie aucun. Il n'y a donc pas de partage NFS (`enable_nfs = false`) ni de Redis (`enable_redis = false`) dans la configuration de base.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de traçage de Langfuse. C'est un lab polyvalent : tout le monde déploie et vérifie une configuration de base, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une configuration de base avec les valeurs par défaut et la vérifier, y compris la première connexion. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun précise son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes : configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploiter, observer, dépannage, suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Langfuse avec les valeurs par défaut, y accéder via HTTPS, vous connecter en tant qu'administrateur et répertorier chaque ressource créée | 45-60 min | Socle | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alertes/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Remplacer le nom d'affichage fourni par ce module, épingler `application_version` et comprendre quels champs d'identité sont immuables | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et identifier quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter des configurations simples et des secrets Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms Langfuse avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin via la Gateway | 25 min | Non | Service mesh / Multi-Cluster Services facultatifs, non requis |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance via un cycle écriture-redémarrage-lecture (Langfuse n'en a pas besoin en soi) | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible lors des mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes HTTP de Langfuse sur `/`, constater que `liveness_probe` pilote également la vérification de santé de la Gateway, et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire joint par l'application via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS mutualisé à l'emplacement de votre choix, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi Langfuse n'a pas besoin de partage | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire des données et les chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Identifier les variables Redis que le module injecterait et comprendre pourquoi Langfuse n'en a pas besoin | 15 min | Non | L'IP du serveur NFS en tant que `redis_host` |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Trouver l'identité de la base de données de Langfuse, identifier les paramètres de base de données inerts et exécuter une rotation automatique des mots de passe de bout en bout | 40 min | Faible (job de rotation et déclencheur) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier le fichier lu par une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel s'exécute déjà Langfuse, le basculer vers votre propre domaine et contrôler son IP statique | 30 min | Déjà inclus dans le socle | Domaine propre facultatif (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une authentification Google en amont de Langfuse avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher une WAF Cloud Armor qui bloque les injections SQL, les failles XSS et applique une limitation de débit, et observer le rôle de `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Langfuse depuis la plateforme RAD, y accéder en HTTPS, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en lisant l'objet Kubernetes déployé, le job, le bucket, le secret ou la politique.
- Reconnaître les paramètres affichés par ce module mais non utilisés, ainsi que ceux qui ne s'appliquent qu'au moment de la création de la charge de travail.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que l'élément `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. L'élément `kubectl` requiert au minimum le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [obtenir le code de vérification], d'exécuter les commandes indiquées en tant que Propriétaire du projet, puis de cliquer sur **Verify** [vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Chaque autre paramètre — y compris tous les paramètres des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** [mettre à jour] sur la page du déploiement après avoir coché **Enable advanced mode** [activer le mode avancé], qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- Les éléments `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="langfuse"           # application_name (Group 3) — change if you chose another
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
export AUTH_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~langfuse-secret-key" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

Les éléments `NS`, `SERVICE`, `PREFIX`, `DB_SECRET` et `AUTH_SECRET` restent vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la tâche 1. La tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique).
Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à l'élément `LB_IP` ; sur ce module, l'équivalent est l'adresse de la paserelle (Gateway), de sorte que la tâche 1 définit également `LB_IP` sur cette dernière.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments** [déploiements], cliquez sur **Update** [mettre à jour], cochez **Enable advanced mode** [activer le mode avancé] pour afficher tous les groupes, modifiez uniquement les paramètres nommés par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sécurisée (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ signalé comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant que vous ne le modifiiez, car la modification peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est réglé sur **Enforce Update Safe** [forcer la sécurité des mises à jour], les champs non signalés sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec un erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** [retour arrière] (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un problème.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un élément `curl` de l'interface, ou une opération écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Points de vigilance* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent : un pod Langfuse (2 vCPU / 4 GiB) mis à l'échelle automatiquement (autoscaled) de 1 à 5 pods par un HPA ; un Deployment avec la stratégie `RollingUpdate` (il n'y a pas de partage NFS, donc le socle n'infère pas `Recreate`) ; un conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy, de sorte que Langfuse accède à PostgreSQL sur `127.0.0.1` ; des sondes de démarrage et de vivacité HTTP sur `/` ; une passerelle (Gateway) dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets `NEXTAUTH_SECRET` (`…-langfuse-secret-key`), `SALT` (`…-langfuse-superuser-password`), administrator-password (`…-langfuse-admin-password`) et database-password dans Secret Manager ; un bucket `gcs-<service>-data`, un bucket `gcs-<service>-storage` que la configuration de Langfuse crée mais qu'aucun élément ne monte, ainsi que l'élément `gcs-<service>-backups` du socle ; un CronJob d'exportation de base de données nocturne ; et un PodDisruptionBudget. NFS et Redis sont désactivés.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Langfuse (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous la rubrique *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Cliquez sur **Deploy Module** [déployer le module], examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** [soumettre] (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [confirmer]). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis construit l'image Langfuse avec Cloud Build, crée les secrets, l'espace de noms (namespace), les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : l'élément `db-create` du socle, puis l'élément `db-init` de Langfuse. Enfin, elle crée le Deployment, dont le premier démarrage applique les migrations Prisma de Langfuse avant que Next.js n'écoute, ainsi que la passerelle (Gateway). Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX`, `DB_SECRET` et `AUTH_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La passerelle (Gateway) constitue le seul point d'entrée public : lorsqu'elle est activée, le service Langfuse est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`, afin que rien ne puisse contourner IAP (Lab 20) ou Cloud Armor (Lab 21). Une passerelle fraîchement créée peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` met typiquement 10 à 60 minutes à devenir `ACTIVE` ; patientez avant de poser un diagnostic.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite supérieure est fixée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Langfuse fonctionne via la Gateway :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download} %{redirect_url}\n" "$URL/"
   ```

   L'enregistrement réutilisé a mesuré `/` à `200`, 2 838 octets et aucune redirection : Langfuse v2 affiche sa
   page de connexion à `/` au lieu d'y rediriger. C'est pourquoi `/` fonctionne comme chemin de
   sonde du module — la vérification de santé de la Gateway nécessite un 200 littéral (Lab 10). Langfuse publie
   également `/api/public/health` ; l'enregistrement ne l'a pas mesuré sur ce module.

2. Vérifiez ce que le point d'entrée a composé. `DATABASE_URL` et `NEXTAUTH_URL` ne sont pas dans la spécification du pod —
   le point d'entrée les construit au démarrage et affiche d'abord un résumé :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A3 "cloud-entrypoint" | head -8
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER'
   ```

   Attendez-vous à `DATABASE host : 127.0.0.1` (le conteneur d'accompagnement proxy, donc `sslmode=disable`), `NEXTAUTH_URL`
   égal à `GKE_SERVICE_URL` (l'adresse `https://<ip-with-dashes>.nip.io` de la Gateway, identique à
   `$URL`), `PORT : 3000`, et `DB_NAME`/`DB_USER` égal au nom du service avec des tirets bas.
   Comme ces deux éléments sont composés par le point d'entrée, un shell `kubectl exec` ne les affiche pas ;
   le PID 1 les possède (`kubectl exec … -- cat /proc/1/environ | tr '\0' '\n' | grep NEXTAUTH_URL`).

3. Vérifiez le chemin de sonde au niveau du pod, de la manière dont kubelet l'appelle, avec `node` (toujours présent dans cette
   image) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "require('http').get('http://127.0.0.1:3000/',r=>console.log(r.statusCode))"
   # 200
   ```

4. **Connectez-vous en tant qu'administrateur.** Langfuse a créé ce compte lors de son premier démarrage, ainsi que
   qu'une organisation nommée Main. Les **Outputs** (sorties) du déploiement indiquent `admin_password_secret`, le nom
   du secret Secret Manager qui contient le mot de passe :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous avec l'adresse dans `admin_email` (par défaut
   `admin@example.com`) et ce mot de passe. L'inscription est fermée : le module définit
   `AUTH_DISABLE_SIGNUP = "true"` tandis que `registration_open` vaut `false`. Pour laisser entrer une autre personne,
   suivez la section *Explore further* du Lab 3.

5. Dans l'organisation Main, créez un **Project**, puis allez dans **Project → Settings → API Keys → Create new
   API key**, et envoyez une trace comme le font les SDK :

   ```bash
   PUBLIC_KEY="pk-lf-..."; SECRET_KEY="sk-lf-..."; TS=$(date -u +%Y-%m-%dT%H:%M:%SZ)
   curl -s -u "$PUBLIC_KEY:$SECRET_KEY" -X POST "$URL/api/public/ingestion" \
     -H "Content-Type: application/json" \
     -d '{"batch":[{"id":"'"$(uuidgen)"'","type":"trace-create","timestamp":"'"$TS"'","body":{"id":"'"$(uuidgen)"'","name":"lab-hello-trace","input":"ping"}}]}'
   ```

   La réponse liste l'événement sous `successes`, et `lab-hello-trace` apparaît sous
   **Tracing**. Cette étape ne fait pas partie de l'enregistrement réutilisé.

6. Voyez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~langfuse OR name~$SERVICE" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne faites jamais pivoter `SALT` ou `NEXTAUTH_SECRET` à la légère.** `SALT` hache chaque clé d'API, de sorte qu'une nouvelle
   valeur rend toutes les clés invalides ; `NEXTAUTH_SECRET` signe les sessions. Leurs noms Secret Manager
   (`…-langfuse-secret-key` et `…-langfuse-superuser-password`) ne l'indiquent pas. Le
   second n'est pas un mot de passe de connexion ; celui de l'administrateur se trouve dans `…-langfuse-admin-password`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms, un Deployment et un compartiment **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant obtenir un accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Paires clé-valeur appliquées comme libellés à toutes les ressources. (par ex., &#123; environment = "dev", team = "support" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les compartiments. Rien n'est remplacé. Environ 5 minutes.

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

Résultat attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20) et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner Langfuse de manière délibérée, définir ce que les opérateurs voient sur le tableau de bord et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** épingler `application_version` et observer un nouveau build et un nouveau déploiement progressif · définir le nom d'affichage et trouver où il apparaît · comprendre pourquoi `application_name` est fixe.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où s'affiche le nom d'affichage.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"langfuse"` | **Non** | Identifiant interne de l'application. Doit être en minuscules. (par ex., 'langfuse') |
| `application_display_name` | `"Langfuse Helpdesk"` | Oui | Nom lisible par l'homme pour l'application. (par ex., 'Langfuse Helpdesk') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'application. (par ex., 'Langfuse helpdesk on GKE Autopilot') |
| `application_version` | `"2.95.11"` | Oui | Version de Langfuse à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '2.95.11', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que '2' suit chaque nouvelle version sans test et n'est pas recommandé. |
| `admin_email` | `"admin@example.com"` | **Non** | Adresse e-mail avec laquelle l'administrateur se connecte. Langfuse crée ce compte lors de son premier démarrage, avec une organisation nommée Main ; le mot de passe se trouve dans Secret Manager (sortie admin_password_secret). Un compte possédant déjà cette adresse conserve son mot de passe. (par ex., 'you@example.com') |
| `registration_open` | `false` | Oui | Indique si les visiteurs peuvent créer eux-mêmes un compte sur Langfuse. Par défaut à false : seul l'administrateur possède un compte. Langfuse ne peut pas ajouter une personne n'ayant pas de compte ; pour en ajouter une, définissez cette valeur à true, laissez-la s'inscrire, puis remettez-la à sa valeur initiale. Les comptes existants continuent de fonctionner dans les deux cas. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `langfuse/langfuse` à partir duquel l'image est construite (l'argument de build
  `LANGFUSE_VERSION`). La valeur par défaut `2.95.11` est une version v2 exacte ; `latest` est
  également mappé sur `2.95.11`, car une image v3 nécessite ClickHouse, Redis et un stockage S3 que ce module ne
  déploie pas. Restez sur la branche v2.
- `application_display_name` nomme le tableau de bord de surveillance (Lab 2). Sa valeur par défaut, `Langfuse
  Helpdesk`, est copiée d'un module de centre d'assistance ; Langfuse n'est pas un centre d'assistance.
- `application_description` relève uniquement de la documentation ; sa valeur par défaut (`Langfuse Open-source Helpdesk
  on GKE Autopilot`) est erronée pour la même raison.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Langfuse"
application_description  = "Langfuse - LLM observability, tracing and prompt management"
application_version      = "<a Langfuse 2.x release tag>"   # an exact 2.x tag published for langfuse/langfuse; was "2.95.11"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le changement de version exécute Cloud Build (environ 5 à 10 minutes), puis les pods sont remplacés
(déploiement progressif ou rolling update) ; lors de son premier démarrage, la nouvelle image applique d'éventuelles nouvelles migrations Prisma. Le
nom du tableau de bord est mis à jour sur place.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                        # 200
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "langfuse"   # if Lab 2 created one
```

Vos utilisateurs, projets et traces sont préservés : ils résident dans Cloud SQL et non dans le pod. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite
sous un tag réutilisé est tout de même récupérée.

#### Pour aller plus loin {#explore-further-1}

- Relancez l'apply avec la même version : aucun build ne s'exécute et les pods ne sont pas remplacés.
- **Laissez une autre personne s'inscrire.** L'inscription est fermée et Langfuse ne peut pas ajouter une personne n'ayant pas
  de compte. Ouvrez-la uniquement le temps nécessaire :
  1. Définissez `registration_open = true` et effectuez un apply avec **Update**.
  2. La personne ouvre `$URL` et choisit **Sign up**.
  3. Définissez `registration_open = false` et effectuez un nouvel apply. Le nouveau compte continue de fonctionner.

  Pendant que l'inscription est ouverte, toute personne pouvant accéder à l'URL peut créer un compte.

#### Points de vigilance {#watch-out-for-1}

- **Ne définissez pas de tag 3.x.** Langfuse v3 refuse de démarrer sans ClickHouse et ses autres
  services.
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés
  dans le nom de chaque ressource ; une modification crée un nouvel espace de noms, une nouvelle base de données et de nouveaux secrets — incluant de nouvelles
  valeurs pour `SALT` et `NEXTAUTH_SECRET` — et rend les anciens orphelins.
- Une modification de version reconstruit l'image ; si le build échoue, la charge de travail conserve l'image précédente.
- Les migrations Prisma ne s'exécutent pas en sens inverse ; effectuez une sauvegarde (Lab 17) avant de modifier la version.

#### Rétablir {#revert-1}

```hcl
application_version = "2.95.11"     # triggers another build
```

Conservez le nom d'affichage et la description corrigés.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres d'exécution ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** augmenter le minimum et le maximum du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et le voir remplacé · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical (Vertical Pod Autoscaling) pour l'ajustement automatique des requêtes de CPU/mémoire. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. 'prebuilt' ou 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods (ex. : 1). |
| `max_instance_count` | `5` | Oui | Nombre maximal de réplicas de pods (ex. : 5). |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image compilée ou par défaut. |
| `container_port` | `3000` | Oui | Port TCP sur lequel Langfuse écoute à l'intérieur du conteneur. Langfuse fonctionne via Granian, qui écoute par défaut sur le port 8080. Sur GKE, la variable d'environnement PORT n'est PAS injectée (contrairement à Cloud Run), donc Granian utilise sa valeur par défaut 8080 — le container_port et les sondes K8s DOIVENT par conséquent être configurés sur 8080, sous peine de pointer vers un port inactif et d'empêcher le pod de devenir Ready, même si l'application est saine. |
| `container_resources` | voir `variables.tf` | Oui | Limites et requêtes de CPU/mémoire pour le conteneur Langfuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un pod backend (ex. : 300). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du Service Kubernetes. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry. Toujours vrai pour Langfuse (image Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du socket Unix Cloud SQL Auth Proxy (ex. : '/cloudsql'). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

**Notes spécifiques au module.** `container_resources` est le paramètre de taille en direct ici : le wrapper transmet ses `cpu_limit` et `memory_limit` à la configuration Langfuse et au socle. Conservez `memory_limit` à 2 GiB ou plus. `container_port` doit rester `3000`, là où Langfuse écoute.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "3000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "6Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une ou deux minutes. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur autorisée la plus proche) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouvez la garde du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec le message *“enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED”*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found**.
- **Image précompilée :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez pour voir le message. Une véritable image précompilée doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont **uniquement applicables à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, pas de modification.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas de requêtes, elles sont égalées aux limites.
- `max_instance_count` multiplié par les connexions de base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 5
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne l'ensemble à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre la configuration et les secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · voir une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur Langfuse (ex. : &#123; NGINX_SERVER_NAME = "_" }). |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets (ex. : '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Nombre de secondes à attendre après la création ou la mise à jour d'un secret (ex. : 30). |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/"     # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redéployé (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Langfuse ignore les variables `LAB_*` ; elles servent uniquement à illustrer le mécanisme. Vos `environment_variables` sont fusionnées après celles du module, ne définissez donc pas `AUTH_DISABLE_SIGNUP` ici : cela écraserait `registration_open` (Lab 3). Ne faites pas référence à `NEXTAUTH_SECRET` ou `SALT` ici : le module injecte déjà les deux, et remplacer `SALT` invaliderait chaque clé d'API.

Un pod dont tous les conteneurs sont `Running` constitue en soi un indice : un élément `secretKeyRef` irrésolvable empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation environ toutes les **120 s**, de sorte qu'en ~1 à 2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double underscore (`LAB__KEY`) et observez le rejet par la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exiger d'exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- `secret_rotation_period` ne fait pas pivoter quoi que ce soit — il programme uniquement des notifications.
- Les valeurs modifiées atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms Langfuse avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin du répartiteur de charge.

**Vous allez :** activer la segmentation réseau ; prouver que Langfuse joint toujours Cloud SQL et que le chemin Internet fonctionne toujours ; ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes (par exemple, « Deployment » ou « StatefulSet »). |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur (par exemple, 60). |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session pour le service Kubernetes. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine (par exemple, 1800). |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : « RollingUpdate » (zéro interruption, deux pods se chevauchent brièvement) ou « Recreate » (arrête complètement l'ancien pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), donc Langfuse fait un rollout. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The LB path still works, and the pod still reaches the database through the proxy
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                                # 200
kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20                         # new connections, no errors
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

Connectez-vous ensuite et ouvrez **Tracing**, qui lit la base de données. L'image Langfuse n'a pas de `psql`, la vérification de la base de données passe donc par l'application elle-même.

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du répartiteur de charge et des sondes de santé (health-check) de Google, le DNS, HTTPS vers les API Google, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez de joindre Langfuse directement — cela devrait expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible l'IP privée réelle de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour les mises à jour : les modifier déplace l'application (et recrée la Gateway ainsi que son IP réservée). Si vous les épinglez un jour, épinglez-les sur les valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- La référence de ce module utilise déjà `RollingUpdate` (aucun partage NFS n'est monté), de sorte que deux pods Langfuse se chevauchent brièvement sur la même base de données lors d'une mise à jour ; chacun applique ses migrations Prisma au démarrage. Définissez `deployment_strategy = "Recreate"` si vous préférez un court intervalle à un chevauchement. Vérifiez avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme correspondante en amont fait échouer l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à chaque réplica son propre disque de blocs persistant en basculant la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans la spécification du StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est à null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC de StatefulSet (par exemple, « 20Gi »). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin à l'intérieur du pod où le PVC propre à chaque pod est monté (par exemple, « /var/lib/data »). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass pour les PVC du StatefulSet (par exemple, « standard-rwo »). |
| `stateful_headless_service` | `null` | **Non** | Crée un service Kubernetes sans tête (headless) pour des entrées DNS stables. Utilise par défaut la logique intégrée du module lorsqu'il est à null. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création des pods dans le StatefulSet. Vaut par défaut « OrderedReady » lorsqu'il est à null. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilise par défaut la logique intégrée du module lorsqu'il est à null. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définir à 0 pour laisser non défini. |

**Sur ce module, le PVC est un exercice technique uniquement.** Langfuse conserve ses données dans PostgreSQL et n'écrit rien dans `/srv/appdata` ; le fichier marqueur ci-dessous est le vôtre.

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
stateful_fs_group              = 1000            # Langfuse's image runs as root, so this is not needed to write
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas sécurisés pour les mises à jour. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une brève interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata          # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # 200: still serving
```

#### Pour aller plus loin {#explore-further-5}

- Avec `enable_nfs = true` (Lab 13), essayez de définir `stateful_pvc_mount_path` égal à `nfs_mount_path` : le plan échoue — *« A container cannot mount two volumes at one path. »*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les options de taille/chemin associées si elles sont absentes.
- Augmentez `min_instance_count` à 2 : un second pod `$SERVICE-1` démarre uniquement après que `-0` est Ready (`OrderedReady`) et obtient **son propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; réduire à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec l'erreur *« Missing Resource Identity After Update »* (un bug du provider). Le changement a généralement bien été appliqué : exécutez **Update** à nouveau sans modification ; l'opération se termine.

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

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner la quantité totale de CPU, de mémoire et le nombre d'objets que l'espace de noms peut utiliser, avec une taille permettant aux déploiements continus normaux de passer sans encombre.

**Vous allez :** créer une ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à celle-ci · voir le plan rejeter une valeur mémoire exprimée sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées pour l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées pour l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Oui | Requêtes mémoire totales autorisées pour l'ensemble des pods (doit utiliser un suffixe binaire, ex. « 4Gi »). |
| `quota_memory_limits` | `""` | Oui | Limites mémoire totales autorisées pour l'ensemble des pods (doit utiliser un suffixe binaire, ex. « 8Gi »). |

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

**Mise à jour**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique que le ou les pods en cours d'exécution (l'application plus le sidecar proxy) sont largement en dessous de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation de la variable avant que quoi que ce soit ne change.
- Réduire le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuer une augmentation de version ou `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension est refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application en service lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB autorisant exactement une suppression (eviction) · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité simultanée des pods. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles pendant les perturbations volontaires (ex. « 1 », « 50% »). |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir uniformément les pods entre les zones. |
| `topology_spread_strict` | `false` | Oui | Si défini sur true, utilise 'DoNotSchedule' lorsque l'état insatisfaisant se présente (whenUnsatisfiable). |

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

**Mise à jour**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un déploiement progressif est déclenché) et le HPA passe à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de voir l'erreur « Missing Resource Identity » du fournisseur — relancez **Mise à jour** (**Update**).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définir `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définir `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplicas bloquerait définitivement les drainages de nœuds.
- `topology_spread_strict = true` avec deux réplicas s'exécute généralement sans problème sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et chaque mise à niveau GKE. Conservez une marge.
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

> **Objectif :** comprendre les sondes de Langfuse et la façon dont son chemin de vivacité détermine si la Gateway l'expose, puis ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes en direct et le contrôle de santé de la Gateway · découvrir quelles variables de sonde sont actives sur ce module · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** l'élément `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes pour Langfuse. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes pour Langfuse. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la configuration de Langfuse. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce module. `liveness_probe` pilote les sondes de vivacité et de disponibilité *(readiness)* du kubelet et, comme le socle la met en miroir dans l'élément `HealthCheckPolicy` de la Gateway, elle alimente également le test de santé de l'équilibreur de charge. Ce contrôle nécessite un **code 200 littéral**, tandis que le kubelet accepte n'importe quel code 2xx ou 3xx. Les deux valeurs par défaut sondent **HTTP `/`** :

- `startup_probe` : après 60 s, toutes les 15 s, jusqu'à 30 échecs (environ huit minutes pour les migrations Prisma lors d'un premier démarrage).
- `liveness_probe` : après 60 s, toutes les 30 s, délai d'attente de 5 s, 3 échecs.

`/` constitue un chemin sûr pour cette application car il répond par un code 200 plutôt que d'effectuer une redirection — mesuré à 200 (2 838 octets, sans redirection) lors d'un test précédent, qui a également validé l'élément `HealthCheckPolicy` sur `/` avec le backend sain.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # answers a literal 200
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

**Mise à jour**. Le modèle de pod est modifié (un déploiement progressif est déclenché), et un test de disponibilité ainsi qu'une politique d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet path /, periodSeconds 60; startup: httpGet path /, periodSeconds 15, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Modifier `health_check_config` et appliquer : les sondes du pod et l'élément `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active.
- Exécuter la sonde de la même manière que le kubelet (Tâche 2, étape 3).

#### Points de vigilance {#watch-out-for-8}

- **Conservez `liveness_probe.path` sur un chemin qui répond par un code 200 littéral.** Un chemin qui effectue une redirection ou répond par 204 maintient le pod à l'état Ready alors que la Gateway renvoie des 503.
- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable — ici, la Gateway avec `enable_custom_domain = true` (valeur par défaut).
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans générer d'erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; la réponse HTTP passant par la Gateway constitue le signal pertinent.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des Jobs de configuration uniques dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs init (avec un remplacement équivalent du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant ont tous deux affiché active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas : les init jobs s'y achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou assistants déployés aux côtés de Langfuse. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Creates the Langfuse PostgreSQL database and role (idempotent)"
    image            = "postgres:15-alpine"
    script_path      = "../Langfuse_Common/scripts/db-init.sh"
    execute_on_apply = true
    max_retries      = 3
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

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. De nouveaux Jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (elle gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('http').get(process.env.NGINX_URL,r=>console.log(r.statusCode))"
# 200
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez l'apply (modifiez son `args` pour que le Job soit recréé). Les deux Jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** de job ; seul `execute_on_apply = true` fait en sorte que Terraform attende l'**achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **aux côtés** du `db-init` intégré. Un job portant le même nom **remplace** le job intégré, il doit donc accomplir le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les Jobs terminés tranquilles.
- Les pods auxiliaires comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod. Langfuse n'utilise pas `NGINX_URL` ; cela illustre uniquement le mécanisme.
- Le job `db-init` crée le rôle et la base de données de Langfuse ; Langfuse applique ses propres migrations au démarrage, il n'y a donc pas de job de migration. Une liste sans `db-init` laisse un déploiement neuf sans utilisateur de base de données, et Langfuse ne peut pas démarrer.
- Supprimez les Jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement exact et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Yes | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée des déclencheurs — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **No** | Fait basculer la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, configurée dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la politique, retours arrière compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail (workloads) de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers surviennent au remplacement d'un pod et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un partage NFS et le monte dans le conteneur. Laissez à FALSE : Langfuse ne dispose d'aucun mode de stockage par système de fichiers, quelle que soit la version. Le montage ne peut donc jamais être utilisé. La v2 — que ce module épingle (voir LANGFUSE_VERSION dans le Dockerfile) — conserve les traces, les utilisateurs, les projets et les clés API entièrement dans Postgres ; la v3 ajoute le stockage d'objets (blob storage) mais communique uniquement avec un point de terminaison compatible S3, jamais avec un répertoire. L'ancienne valeur par défaut (true) a été confirmée en conditions réelles le 12-09-2026 : elle montait un véritable partage de 9,7 Go sur /opt/langfuse/storage que l'application n'a jamais touché. La commande find(1) a rapporté 0 entrée, aucune variable d'environnement ne nommait le chemin, et après avoir effectué une inscription, une connexion et du trafic sur les pages, les seuls fichiers écrits n'importe où sur le disque étaient les fichiers propres à Kubernetes (/etc/hosts, /etc/hostname et /etc/resolv.conf). Le coût ne se résume pas à un partage gaspillé : le montage NFS est établi AVANT l'exécution du point d'entrée (entrypoint), de sorte qu'un serveur NFS injoignable ou saturé fait échouer le conteneur au démarrage avec l'erreur 'Application exec likely failed' et aucune sortie de script, c'est-à-dire qu'il ajoute une dépendance de démarrage critique sans contrepartie. Notez que enable_redis est également faux ici, de sorte que le partage NE double PAS le rôle de répartiteur Redis co-hébergé. |
| `nfs_mount_path` | `"/opt/langfuse/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex., '/opt/langfuse/storage') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (inline). (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Langfuse n'utilise pas le partage.** Un test précédent a révélé que le partage que le module montait
auparavant sur `/opt/langfuse/storage` contenait **0 fichier** après l'inscription, la connexion et le trafic
sur les pages, ce qui explique pourquoi `enable_nfs` a désormais pour valeur par défaut `false`.
Ce lab l'active sur un chemin de votre choix pour montrer le mécanisme ; le fichier marqueur ci-dessous
est le vôtre. L'activation de NFS amène également le socle (foundation) à déduire la stratégie
`Recreate`, entraînant une courte interruption lors d'un déploiement (rollout).

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

- Définissez `enable_nfs = false` alors que `enable_redis = true` est activé et qu'aucun `redis_host` n'est présent : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est indispensable, même si le partage est vide.
- Rétablissez `enable_nfs = false` (et désactivez Redis ou pointez-le ailleurs) et la stratégie inférée revient à `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur le verrouillage (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/opt/langfuse/storage"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versioning · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Si vrai (true), active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si vrai (true), active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. (par ex., 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

**Langfuse ne lit ni n'écrit dans ces buckets.** Ses données résident dans PostgreSQL. Le bucket
par défaut `data` et la configuration `gcs-$SERVICE-storage` de Langfuse sont créés mais non montés.
Les buckets et montages que vous ajoutez ici sont destinés à votre propre usage.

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
  # writable by a non-root process (Langfuse's image runs as root, so it can write either way)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

- Le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root, ce à quoi servent les options `uid`/`gid`. Le conteneur de Langfuse s'exécute en tant que root, donc sur ce module l'écriture réussit avec ou sans elles ; une application s'exécutant en tant qu'utilisateur non-root obtiendrait `Permission denied` sans elles.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTLs du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []        # back to the wrapper's default
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** un hôte Redis. `enable_nfs` est désactivé sur ce module, le plan nécessite donc un `redis_host` explicite ; sur un socle Services_GCP, il s'agit de l'IP interne du serveur NFS, qui héberge aussi Redis.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis. Langfuse utilise une file d'attente et un cache basés sur Postgres (VALKEY_URL vide), donc laissez à false sauf si vous externalisez vers Redis. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par exemple, « 6379 »). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si aucun n'est requis. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```bash
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" \
  --format="table(name,networkInterfaces[0].networkIP,status)"
```

```hcl
enable_redis = true
redis_host   = "<the NFS server's internal IP>"   # required: enable_nfs is off
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicite est mis à jour et le pod redémarre. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la ligne de base, où Redis est désactivé et où aucune variable `REDIS_*` n'est présente. Sans `redis_auth`, la même commande affiche `REDIS_URL=redis://<host>:6380` au lieu de `REDIS_AUTH`.

**Ce que Langfuse en fait : rien.** La configuration de Langfuse ne définit rien de spécifique à Redis (Langfuse v2 conserve ses données dans PostgreSQL). Considérez ce lab comme la lecture de la configuration injectée par le socle, et non comme l'activation d'un cache.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true` avec `redis_host = ""` : le plan échoue, car `enable_nfs` est désactivé et il n'y a pas d'hôte de repli.
- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour Langfuse.
- Pointez `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL pour éviter d'y inclure le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et n'échoue que dans l'application. Si la segmentation réseau (Lab 6) est active, la NetworkPolicy autorise l'accès sortant vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** identifier l'identité de la base de données de Langfuse, comprendre quels paramètres de base de données sont inactifs ou dangereux, et faire pivoter son mot de passe sans perturber Langfuse.

**Vous allez :** ajouter des variables d'environnement alias et les relire · confirmer que `application_database_name`/`user` ne renomment rien · activer la rotation automatique et exécuter une rotation de bout en bout.
**Temps :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Langfuse requiert PostgreSQL 15+ (par exemple, « POSTGRES_15 »). |
| `application_database_name` | `"langfuse"` | Oui | Nom de la base de données PostgreSQL pour Langfuse (par exemple, « langfuse »). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le vrai nom de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INACTIF : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"langfuse"` | Oui | Utilisateur PostgreSQL pour Langfuse (par exemple, « langfuse »). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent le vrai utilisateur du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INACTIF : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Plage valide : 16-64 (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL après le provisioning. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par Langfuse (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisés par Langfuse. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE (par exemple, 90). |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la BD. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la BD (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la BD. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la BD. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la BD. |

**Remarques spécifiques à Langfuse.**

- `application_database_name` et `application_database_user` ne sont **pas utilisés pour le nommage** : le socle crée la base de données et l'utilisateur sous des noms dérivés du nom du service et les injecte en tant que `DB_NAME` et `DB_USER`. Le point d'entrée de Langfuse construit `DATABASE_URL` à partir de `DB_HOST` (`127.0.0.1`, le proxy), `DB_USER`, `DB_PASSWORD` et `DB_NAME`, avec `sslmode=disable`.
- Langfuse ne nécessite aucune extension PostgreSQL ni aucun alias `DB_*` ; les alias ci-dessous illustrent uniquement le mécanisme. `enable_mysql_plugins`/`mysql_plugins` ne s'appliquent pas : une vérification au moment du plan rejette MySQL.
  **Ne modifiez pas `database_type`.**

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
application_database_name      = "labgkedb"          # set to prove it is inert
application_database_user      = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Le pod redémarre avec les nouvelles variables d'environnement ; le job de rotation `<service>-pw-rotator`, un répartiteur et le déclencheur Eventarc `<service>-pw-rot-trigger` sont créés. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~$SERVICE"
```

Faites maintenant pivoter le mot de passe pour de vrai, puis faites-le prendre en compte par l'application :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "P1000|P1001|authentication" || echo "no Prisma auth errors"
```

Connectez-vous ensuite à Langfuse et ouvrez **Tracing** — cela lit la base de données avec le nouveau mot de passe, que le point d'entrée a placé dans `DATABASE_URL` lors du redémarrage du pod.

#### Pour aller plus loin {#explore-further-14}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` fait échouer le plan — lisez l'erreur, mais n'appliquez pas de `NONE` fonctionnel : Langfuse ne peut pas fonctionner sans PostgreSQL.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions à la base de données depuis ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté (Tâche 3, étape 6). La rotation est la méthode prise en charge pour modifier le mot de passe.
- Sur GKE, chaque variable d'hôte de BD, y compris `DB_IP` et l'alias d'hôte, se résout en `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résout en l'IP privée de l'instance.

#### Rétablir {#revert-14}

```hcl
application_database_name      = "langfuse"
application_database_user      = "langfuse"
db_host_env_var_name           = ""
db_user_env_var_name           = ""
db_name_env_var_name           = ""
db_port_env_var_name           = ""
db_password_env_var_name       = ""
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

La désactivation de la rotation supprime le job, le répartiteur et le déclencheur ; le mot de passe actuel (ayant subi la rotation) reste valide.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning et la rétention du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · voir quel fichier lit une restauration.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Rien ne prépare une sauvegarde d'exemple pour Langfuse.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planning Cron pour les sauvegardes automatisées de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'import lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**`backup_uri` n'est pas utilisé.** L'import lit le fichier nommé dans `backup_file` sur le formulaire (par défaut `backup.sql`)
depuis `gs://gcs-$SERVICE-backups/`. Rien ne prépare ce
fichier pour Langfuse ; voir *Explore further*.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code Socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu.
- **Restauration (lue dans le code, non exécutée sur ce module).** Une sauvegarde va uniquement dans une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Les clés d'API d'un dump provenant d'un autre déploiement ne fonctionnent qu'avec le `SALT` de ce déploiement.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec l'erreur *"already has … tables, so the backup was not restored"*, et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire le journal (log) du Job prouvant l'ordre d'exécution.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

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

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code Socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand l'utilisateur root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait que le Job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge Gateway API derrière lequel Langfuse s'exécute déjà, le déplacer vers votre propre domaine si vous en avez un, et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par la ligne de base (baseline) · basculer éventuellement vers votre propre domaine · apprendre ce que fait le renommage de l'IP statique.
**Durée :** 30 min · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale — déjà inclus dans la ligne de base · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une IP externe statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laisser vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Langfuse : la ligne de base s'exécute déjà derrière la Gateway** (Tâche 1, étape 3), donc les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, puis déplacez-la soit vers votre propre domaine (`application_domains = ["langfuse.example.com"]`, puis un enregistrement `A` pointant vers l'IP de la Gateway), soit, dans *Explore further*, désactivez-la. `NEXTAUTH_URL` prend la suite de `GKE_SERVICE_URL` au prochain démarrage du pod ; pointez également l'hôte de vos SDKs vers la nouvelle adresse.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous définissez un domaine : **Update** (avertissement : `enable_custom_domain` n'est pas update-safe). La
Gateway `$PREFIX-gateway`, HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale
`$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté. ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code Socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                    # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

Un test précédent a enregistré le `HealthCheckPolicy` sur `/` via HTTP et le backend de la Gateway sain.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme
  `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. `NodePort` n'est pas converti
  et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un vrai
  `LoadBalancer` avec sa propre IP et `GKE_SERVICE_URL` suit la nouvelle adresse au prochain démarrage
  du pod, et les navigateurs y accèdent en HTTP non sécurisé — non testé sur ce module.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réattribue la Gateway
  — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouvelle URL publique pour Langfuse.

#### Points de vigilance {#watch-out-for-17}

- Modifier l'adresse publique déplace l'URL propre de Langfuse avec elle, et chaque application instrumentée doit être pointée vers le nouvel hôte.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

C'est la ligne de base. Si vous avez désactivé la Gateway, la réactiver crée une nouvelle IP globale, un nouvel hôte `nip.io` et un nouveau certificat : relancez la Tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`.
Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant qu'un utilisateur n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · observer une requête anonyme redirigée vers la page de connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est déconseillée) ; la Gateway active (`enable_custom_domain = true` du lab 19 ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications du plan du Étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy pour l'authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs ayant obtenu l'accès via IAP (ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google ayant obtenu l'accès via IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini à true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth pour IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet appartient à une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID client ni le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et lancez un **Update**. ~5-10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à la page de connexion de Langfuse. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-18}

- **IAP bloque également l'API d'ingestion.** Les SDKs Langfuse envoient des traces à `/api/public/ingestion` avec une clé d'API et ne peuvent pas effectuer de connexion Google ; par conséquent, avec IAP activé, ils sont rejetés. IAP convient à une utilisation de Langfuse exclusivement depuis des navigateurs situés au sein de votre organisation. Non testé sur ce module.
- Essayez d'activer `enable_cdn = true` avec IAP : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé sous le nom `ClusterIP`, de sorte qu'il n'y a pas de seconde adresse (voir le lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui expose également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer tout accès par défaut.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau un code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le taux de requêtes des clients, et observer précisément le comportement de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service backend de la Gateway · observer des probes d'injection SQL et XSS passer d'un code 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5-10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend GKE Ingress. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre instance `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend GKE Ingress. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (attention : `enable_cloud_armor` n'est pas update-safe). Si la Gateway n'était pas déjà active (lab 19 annulé), elle est créée à présent avec un certificat `nip.io`, et l'adresse IP de l'équilibreur de charge régional est libérée. ~10 minutes, plus le temps d'émission du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN par vous-même (le module ne peut pas le faire), puis vérifiez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; le probe XSS renvoie alors un code 200, car la priorité 100 vous autorise l'accès avant l'application des règles WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur un probe d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne permet pas de sélectionner une règle — seule la règle propre au module est toujours associée.
- Cloud Armor protège uniquement la Gateway. Une adresse IP L4 externe restante sur le Service (voir le lab 19 *Explore further*) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle (Gateway controller) de GKE, qui peut le réinitialiser lors d'une réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée ; si aucune autre fonctionnalité des groupes 19 à 21 ne maintient la passerelle active, celle-ci est supprimée et une adresse IP d'équilibreur de charge régional est de nouveau réservée (relisez `LB_IP`).

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les Cloud Audit Logs détaillés pour le projet et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données (data-access audit logs) et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai, les violations VPC-SC sont enregistrées dans les logs mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP. |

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

**Update** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui appelle le même code socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre : le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures de Secret Manager.

#### Rétablir {#revert-20}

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail (workload spec) et le HPA, la mise à l'échelle constitue donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous d'un réplica, `min_instance_count = 0` ne met donc pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les réplicas (pods) sont remplacés (une mise à jour propagée (rolling update) avec NFS désactivé, comme dans la base de référence).

4. **Redémarrer les réplicas (pods)** pour prendre en compte des secrets renouvelés ou une image repoussée :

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
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i prisma | tail -5   # migrations and connection errors
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Langfuse (Next.js) output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="langfuse"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par réplica (pod).

3. **Vue de l'équilibreur de charge (load balancer)** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes d'échec observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de réplicas (pods)).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions plus anciennes traitaient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (fail the plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Réplica (Pod) non prêt (Not Ready) / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde (probe kill)**, et non un problème de mémoire insuffisante (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du réplica (pod) (tâche 2, étape 3).
- **Langfuse affiche une page d'erreur après la connexion, ou le journal affiche Prisma `P1000`/`P1001` :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Avec la segmentation réseau activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les réplicas (pods) (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Réplica (Pod) en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du réplica (pod) — la vérification de santé de la passerelle nécessite un code `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP traversant l'équilibreur de charge (LB).
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement lors de la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (inactifs sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bogue de fournisseur (provider bug). Relancez **Update** sans modification ; lors des tests, la deuxième exécution a réussi les deux fois.
- **La construction ou la mise en miroir d'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **403 / erreurs d'permission provenant de l'application :** le réplica (pod) s'exécute en tant que compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Suppression [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete** (supprimer)). La suppression entraîne l'exécution de `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (à partir de la même boîte de dialogue **Delete** (supprimer)) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la Gateway et les IP statiques, la politique Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs thématiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** (Sécurité → Gestion des clés) si nécessaire |
| Lab 18 | Votre bucket SQL préparé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (API et services → Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibrage de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Remarques spécifiques à Langfuse pour les tâches 3 à 6 {#langfuse-specific-notes-for-tasks-36}

- **Mise à niveau de Langfuse.** Définissez `application_version` sur le tag exact d'une version 2.x plus récente (Lab 3). L'image est reconstruite
  à partir de ce tag et Langfuse applique ses migrations Prisma au démarrage du nouveau pod. Effectuez d'abord un export
  (Lab 17) : une migration ne peut pas être annulée par un retour arrière de l'image. Un tag 3.x nécessite
  ClickHouse, Redis et un stockage S3 que ce module ne déploie pas.
- **`SALT` et `NEXTAUTH_SECRET` ne servent pas à la rotation.** `SALT` hache chaque clé d'API et
  `NEXTAUTH_SECRET` signe les sessions (tâche 2, étape 6).
- **Pod Ready mais la Gateway renvoie 503.** Le chemin de vivacité ne répond plus par un 200 littéral —
  vérifiez `liveness_probe` (Lab 10) et `HealthCheckPolicy`.
- **Le pod n'est jamais Ready.** Lisez les journaux du pod : *Invalid environment variables* provenant de la validation
  de démarrage de Langfuse signifie que `NEXTAUTH_SECRET` ou `SALT` est manquant (vérifiez `$PREFIX-secrets`) ; une
  erreur de connexion Prisma indique le sidecar proxy ou le job `db-init` ; les lignes `cloud-entrypoint` indiquent
  quel hôte a été testé (tâche 2, étape 2).
- **La redirection de connexion pointe vers le mauvais hôte.** L'URL publique a changé (Lab 19) ; redémarrez le pod pour que
  le point d'entrée prenne en compte le nouveau `GKE_SERVICE_URL`, ou définissez `NEXTAUTH_URL` dans `environment_variables`
  (Lab 5) — le point d'entrée conserve la valeur que vous avez définie.
- **Comptes inattendus.** L'inscription est fermée par défaut. Vérifiez que `registration_open` est défini sur `false`
  (Lab 3) et que `environment_variables` ne définit pas `AUTH_DISABLE_SIGNUP`.
- **Sites existants.** Les comptes existants continuent de fonctionner ; seules les nouvelles inscriptions sont bloquées. Lors de son prochain démarrage,
  Langfuse ajoute également le compte administrateur et l'organisation Main.
- **Suppression.** La suppression du déploiement supprime la base de données Langfuse — chaque utilisateur, projet, clé
  d'API, trace et prompt. Effectuez d'abord un export (Lab 17) et conservez les valeurs `SALT` et
  `NEXTAUTH_SECRET` correspondantes si vous prévoyez de la restaurer ailleurs.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP actuellement en vigueur. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent fidèlement (1:1) les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à un Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde des crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de l'apport d'un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile/Context pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Oui | Compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP à partir de scripts shell. |
| `network_name` | `""` | Oui | Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | CIDR pour le sous-réseau GKE intégré (inline). Non référencé dans ce module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier à importer, dans le bucket des sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes. Non référencé dans ce module. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts. Dérivé de module.langfuse_app.path et transmis au module socle (foundation). |
| `elasticsearch_url` | `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche textuelle de Langfuse. Définissez-le sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `ingress_settings` | `"all"` | Oui | Paramètres d'entrée (ingress). Non référencé — l'entrée GKE est gérée par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Paramètre de sortie VPC (egress). Non référencé dans les modules GKE. |
| `display_name` | `"Langfuse Helpdesk"` | Oui | Nom d'affichage lisible par l'homme. Non référencé dans ce module GKE. |
| `description` | voir `variables.tf` | Oui | Description de l'application. Non référencé dans ce module GKE. |
| `elasticsearch_password_secret` | `""` | Oui | ID du secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté en tant qu'ELASTICSEARCH_PASSWORD et le socle (foundation) accorde au compte de service de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image du sidecar proxy (mis en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Une seule étape est desservie par la Gateway à la fois. La valeur par défaut 'dev' est l'étape que Terraform configure toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est à false. (par exemple, 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'abandonner, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur le temps d'exécution propre au job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement de la plage de pods du cluster intégré (inline). Intégré (inline) uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement de la plage de services du cluster intégré (inline). Intégré (inline) uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Yes | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Yes | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa modification n'a donc aucun effet ici. Par défaut, une liste vide, ce qui génère exactement le Service que ce module générait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **No** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit approvisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. Il s'agit également d'un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers des personnes et apposer des labels d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés |
| Lab 3 — Application Identity | Remplacer le nom d'affichage fourni par ce module, épingler `application_version` et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, comparer VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer la relocalisation automatique des valeurs ressemblant à des identifiants dans un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isoler l'espace de noms Langfuse avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin Gateway |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica et **prouver** la persistance avec un cycle écriture-redémarrage-lecture (ce que Langfuse n'exige pas en soi) |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre plusieurs zones |
| Lab 10 — Observability | Lire les sondes HTTP de Langfuse sur `/`, constater que `liveness_probe` pilote aussi la vérification de santé de la Gateway, et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS mutualisé à l'emplacement de votre choix, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi Langfuse n'a pas besoin de partage |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Découvrir quelles variables Redis le module injecterait et pourquoi Langfuse n'en a pas besoin |
| Lab 16 — Database Backend | Identifier l'identité de la base de données de Langfuse, repérer les paramètres de base de données inactifs et exécuter de bout en bout une rotation automatique de mot de passe |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, lancer une sauvegarde à la demande et identifier le fichier lu par une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel Langfuse s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de Langfuse avec IAP |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et comprendre le rôle exact de `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit logging du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) |
