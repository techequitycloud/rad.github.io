---
title: "AFFiNE on Cloud Run — Guide de lab"
description: "Lab pratique : déployer AFFiNE sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Affine_CloudRun.md @ ce7fdd13 sha256:1f3902b81ffe -->

# Affine on Cloud Run — Guide de lab {#affine-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Affine_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie d'attente pour le premier déploiement et le build de l'image ; chaque lab thématique 10 à 45 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

AFFiNE est une base de connaissances open source qui combine documents, tableaux blancs et bases de données dans un même espace de travail, avec une édition collaborative en temps réel. Le module **AFFiNE on Cloud Run** déploie le serveur auto-hébergé AFFiNE en tant que service Cloud Run v2 (gen2) sur le port 3010, adossé à Cloud SQL pour PostgreSQL 15 via l'IP privée de l'instance, avec les objets (blobs) importés stockés sur le partage NFS partagé à l'adresse `/root/.affine/storage` et Redis sur le serveur NFS. C'est un wrapper léger : les éléments spécifiques à AFFiNE (une image personnalisée construite à partir de `ghcr.io/toeverything/affine`, un script de démarrage qui configure les paramètres `DATABASE_URL` d'AFFiNE et de Redis à partir des variables de la plateforme, et trois jobs — `db-init`, qui prépare l'utilisateur de la base de données, `affine-migrate`, qui exécute la migration de schéma `self-host-predeploy` d'AFFiNE, et `affine-prepare`, qui crée le premier administrateur) proviennent de la configuration d'application AFFiNE partagée. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités d'édition d'AFFiNE. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion en tant qu'administrateur. Tout le monde réalise cette étape.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploiter, observer, dépanner et supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer AFFiNE avec les valeurs par défaut, vous connecter en tant que premier administrateur et localiser toutes les ressources créées | 40–50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter AFFiNE sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Cloisonnement (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, comprendre pourquoi AFFiNE conserve une instance toujours active (always-on), et répartir le trafic entre les révisions | 30–40 min | Déjà toujours actif par défaut | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant AFFiNE | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs dont le nom évoque des identifiants migrées automatiquement vers Secret Manager | 20 min | Négligeable | Aucune |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Déposer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer AFFiNE derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse, et prouver que les objets importés sur NFS survivent à un redémarrage | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application, y ajouter des alias de variables d'environnement et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné et un job planifié qui rapporte la taille du stockage d'objets | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes d'AFFiNE, créer un test de disponibilité (uptime check) sur `/info` et une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement détaillé des audits (audit logging) et tenter d'appliquer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer AFFiNE depuis la plateforme RAD, vous connecter en tant que premier administrateur et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployé(e).
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, le serveur NFS qui héberge également Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable : la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris l'ensemble des labs thématiques — est modifié par la suite à l'aide de **Update** sur la page du déploiement après avoir coché la case **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont compris dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises (updates) à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilisera :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les saisies demandées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer les règles de sécurité de mise à jour) du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec une erreur mentionnant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** (Retour arrière) avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos saisies précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Vérifiez en relisant l'objet déployé.** Un apply réussi indique seulement que Terraform a terminé. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la règle en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement sans produire aucun effet ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'annexe [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **AFFiNE (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'assistant **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm** (Confirmer)). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image AFFiNE avec Cloud Build, crée la base de données et son secret de mot de passe, exécute le job `db-init`, puis `affine-migrate` (migration du schéma d'AFFiNE, jusqu'à 20 minutes autorisées), puis `affine-prepare` (crée l'administrateur avec un mot de passe généré) et démarre le service. Les premiers déploiements prennent environ **25 à 40 minutes** (Cloud SQL et la compilation de l'image monopolisent l'essentiel du temps ; ces deux étapes sont ignorées si `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres indépendants des noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~affine" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La version de base avec les paramètres par défaut : 2 vCPU / 4 GiB, **une seule instance toujours active** (`min_instance_count = 1`, `max_instance_count = 1`, `cpu_always_allocated = true`, car AFFiNE maintient les connexions WebSocket ouvertes pour l'édition en direct), la base de données accessible via l'IP privée de l'instance avec `sslmode=require` (`enable_cloudsql_volume = false`), Redis activé (`enable_redis = true`, servi depuis le serveur NFS), le partage NFS monté sur `/root/.affine/storage` et deux buckets : `gcs-$SERVICE-data` (depuis `storage_buckets`) et `gcs-$SERVICE-storage` (ajouté par la configuration AFFiNE). AFFiNE ne monte ni n'utilise aucun de ces deux buckets par défaut.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple prod, dev, t1) — la limite est définie par la contrainte de GCP sur la longueur maximale de l'ID de compte de service (30 caractères). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le serveur est démarré. `/info` est le point de terminaison d'information du serveur d'AFFiNE et renvoie du JSON contenant la version :

   ```bash
   curl -s "$SERVICE_URL/info"; echo
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"
   ```

   Attendez-vous à ce que `/info` renvoie du JSON tel que `{"compatibility":"…","message":"AFFiNE … Server","type":"selfhosted","flavor":"allinone"}` (cette structure exacte a été enregistrée lors du test du 2026-09-11). `/` répond par `200` ou une redirection. Il ne mène plus à `/admin/setup`, car l'administrateur existe déjà. Les sondes de démarrage et de vivacité de Cloud Run appellent `/` et acceptent une redirection.

2. **Connectez-vous en tant que premier administrateur.** Le job `affine-prepare` a créé l'administrateur avant que le site ne devienne public. Récupérez le mot de passe généré depuis Secret Manager :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~affine-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   Ouvrez `$SERVICE_URL/` dans un navigateur et connectez-vous avec l'adresse e-mail provenant de `admin_email` (`admin@example.com` sauf si vous l'avez modifiée) et ce mot de passe. Modifiez ensuite le mot de passe dans AFFiNE. Le nom du secret figure également dans la sortie du déploiement `admin_password_secret`.

3. Vérifiez les paramètres transmis à AFFiNE au démarrage. Le script de démarrage affiche ses décisions dans les journaux :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"cloud-entrypoint\"" \
     --project="$PROJECT" --limit=10 --format="value(textPayload)"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "name: (DB_HOST|DB_IP|DB_NAME|DB_USER|REDIS_HOST|NFS_SERVER_IP|AFFINE_)"
   ```

   Attendu : `DB host resolved:` indique l'IP privée avec `sslmode=require` ; `REDIS_SERVER_HOST:` est égal à `REDIS_HOST`, qui est égal à `NFS_SERVER_IP` ; `EXTERNAL_URL:` est l'URL du service (`CLOUDRUN_SERVICE_URL`) ; `DB_NAME` et `DB_USER` correspondent au nom du service avec des tirets bas (_ur_-nderscores) à la place des tirets (et non `affine`).

4. Vérifiez que les trois jobs ont bien été exécutés :

   ```bash
   for J in db-init affine-migrate affine-prepare; do
     gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
       --limit=1 --format="value(name,status.succeededCount)"
   done
   ```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter AFFiNE sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le propriétaire (Owner) d'un projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs bénéficiant d'un accès IAM et des alertes de surveillance (monitoring). (par exemple, ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clés-valeurs appliquées à toutes les ressources créées par ce module. (par exemple, &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécuter cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du locataire cloudrun-sa-&lt;tenant>. Le compte dédié se voit attribuer uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez cette option pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement d'un déploiement en cours d'exécution peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM (deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. L'utilisateur qui déploie doit disposer des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources isolées de cette application lorsque fence_enabled est activé : l'auteur du déploiement et les administrateurs de secours (break-glass). (par exemple, ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "docs" } # lowercase keys/values
dedicated_service_account_id = "affine-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et à la création du compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Durée estimée : environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: affine-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~affine-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# AFFiNE still works under the new identity (secrets + DB + NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/info"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de toutes les applications du locataire ; le compte dédié est limité aux secrets de cette application, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour observer l'attribution spécifique à ce secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (visite guidée en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'opération échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` associée aux ressources de l'application ainsi qu'une règle de refus bloquant tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup redéfinit la cible de chaque job et du service ; effectuez cette modification lors d'une période creuse. Vider ce champ ramène AFFiNE sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; ce n'est pas le cas du compte partagé du locataire.
- `support_users` correspondent à de véritables attributions IAM sur le projet, et non à de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

L'annulation (revert) du compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé lors de l'apply.

---

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la montée en version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `application_name` | `"affine"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (ex. : 'affine') |
| `display_name` | `"AFFiNE"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme. (ex. : 'AFFiNE') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Base de connaissances AFFiNE sur Cloud Run') |
| `application_version` | `"0.27.5"` | Oui | Version d'AFFiNE à exécuter : une version exacte de ghcr.io/toeverything/affine (ex. '0.27.5'). 'latest' désigne la version avec laquelle ce module a été testé (0.27.5). Pour passer à une version plus récente, indiquez son numéro exact ; un tag mobile tel que 'stable' apporte une version non testée lors du prochain build d'image. Incrémentez pour déclencher un nouveau build d'image et une nouvelle révision. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "AFFiNE (lab)"                       # free text, safe to change any time
description         = "AFFiNE lab walkthrough"
application_version = "<release-tag>"                      # was "0.27.5" — another exact AFFiNE release forces a new build + revision
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (**Update**) en mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/affine:<release-tag> (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect <release-tag>

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

`curl -s "$SERVICE_URL/info"` indique désormais la nouvelle version du serveur, et l'espace de travail que vous avez créé à la tâche 2 est toujours présent après votre connexion — les documents résident dans la base de données, qui survit à une nouvelle révision. Le job `affine-migrate` d'AFFiNE s'exécute à nouveau avant que la nouvelle révision ne serve, appliquant d'éventuelles modifications de schéma pour la nouvelle version.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez : la configuration d'AFFiNE associe `latest` à la version testée `0.27.5`. Avec un tag mobile tel que `stable`, vous ne pouvez pas deviner ce qui s'exécute d'après le tag. Lisez plutôt le **condensé** (**digest**) de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — un nouveau build nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant orphelins ou en détruisant les anciens.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour les noms — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `display_name = "AFFiNE"` et la description par défaut. Laissez `application_version` sur la version que vous avez choisie, ou remettez-la à `0.27.5` (un autre build). Ne revenez pas à une version **plus ancienne** que celle qui s'exécute actuellement : ses migrations de schéma ont déjà été appliquées.

---

**`display_name` et `description` sont les noms attribués par ce module au
`application_display_name` et au `application_description` du socle.** `display_name` est transmis au
socle en tant que nom d'affichage de l'application et à la configuration d'AFFiNE ; `description` est défini
sur le service Cloud Run. Tous deux sont effectifs : après la mise à jour, la commande grep sur `description` ci-dessus affiche
votre texte, et le tableau de bord de surveillance (lorsque `support_users` est défini, Lab 2) utilise le nom d'affichage.
`application_version` prend par défaut la version exacte `0.27.5` ; conservez une version exacte pour des
builds reproductibles. Le tag de version est transmis au build en tant que `AFFINE_VERSION`, et non `APP_VERSION`, afin que le
propre `APP_VERSION` du socle ne puisse pas l'écraser.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement AFFiNE, comprendre pourquoi il exécute une instance toujours active (always-on), et déployer
> en toute sécurité avec la répartition du trafic.

**Vous allez :** augmenter le CPU et la mémoire · relire les paramètres always-on · comprendre pourquoi `max_instance_count`
reste fixé à 1 · étiqueter et répartir le trafic entre les révisions · voir quels champs du runtime sont effectifs.
**Durée :** 30 à 40 min · **Coût :** la configuration par défaut correspond déjà à une instance toujours active de 2 vCPU / 4 GiB ;
augmenter la taille fait croître ce coût · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Affine par défaut. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (ex. : '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Affine requiert au moins 2Gi pour un fonctionnement fiable. (ex. : '4Gi') |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur TRUE pour AFFiNE : il maintient des connexions WebSocket persistantes pour la collaboration sur documents en temps réel (synchronisation Yjs), lesquelles seraient coupées et privées de CPU en cas de limitation basée sur les requêtes. Conservez cette valeur à true (associée à min_instance_count>=1) pour un éditeur collaboratif en direct ; ne passez à false que pour un déploiement monoposte à consultation privilégiée qui tolère les démarrages à froid (cold starts). |
| `container_resources` | `null` | Oui | Limites de ressources CPU et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (ex. : '2000m'). memory_limit est spécifié en Mi ou Gi (ex. : '4Gi'). Lorsqu'il est défini, il remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Défini par défaut sur 1 pour AFFiNE afin que son serveur WebSocket de collaboration en temps réel soit toujours joignable (la mise à l'échelle à zéro interromprait les sessions d'édition en direct). |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Fixé à 1 pour AFFiNE : ses blobs de collaboration résident sur le système de fichiers local/NFS et l'état d'édition en temps réel est géré par processus, de sorte qu'il n'est pas possible de le mettre à l'échelle horizontalement en toute sécurité sans magasin d'objets partagé et coordination de synchronisation inter-instances. |
| `container_port` | `3010` | Oui | Port TCP sur lequel AFFiNE écoute à l'intérieur du conteneur. Par défaut, 3010 (le port du serveur auto-hébergé AFFiNE). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé). |
| `timeout_seconds` | `300` | Oui | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (ex. : 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un proxy d'authentification Cloud SQL en tant que sidecar (socket Unix). Défini par défaut sur FALSE pour AFFiNE : il se connecte via une URL-autorité DATABASE_URL (postgresql://user:pass@host:port/db) dont l'analyseur syntaxique ne prend pas en charge les deux-points du chemin de la socket, de sorte que le point d'entrée se connecte plutôt via l'IP privée avec sslmode=require. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour Affine (image Docker Hub). |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. (ex. : 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour la socket Unix du proxy d'authentification Cloud SQL. (ex. : '/cloudsql') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "2000m"   # keep 2 vCPU
memory_limit        = "6Gi"     # more headroom for large workspaces
timeout_seconds     = 600       # long imports and exports
service_labels      = { tier = "docs" }
service_annotations = { "lab/owner" = "<your-email>" }
```

`cpu_limit` et `memory_limit` sont transmis à la configuration d'AFFiNE, qui définit les ressources de conteneur appliquées par le socle ; ils sont effectifs. `container_resources`, lorsqu'il est défini, remplace les deux.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 6Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre label et
votre annotation. Comme une instance est toujours chaude, une requête répond sans démarrage à froid :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/info"
```

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur
  la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ;
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme est différente de 100, ou une
  entrée REVISION sans `revision`, font échouer le plan. Avec `max_instance_count = 1`, chaque révision
  obtient toujours au maximum une instance, et deux révisions actives en même temps signifient deux processus AFFiNE —
  veuillez à ce que cette répartition soit de courte durée.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **Conservez `max_instance_count = 1`.** Le module l'impose car l'état d'édition en temps réel d'AFFiNE
  est géré par processus et ses blobs résident sur un système de fichiers partagé sans coordination
  inter-instances. Une deuxième instance risquerait de servir un état de document obsolète à un second éditeur.
- **Gardez l'instance toujours active (always-on).** `min_instance_count = 0` ou `cpu_always_allocated = false`
  privent ou coupent les WebSockets de collaboration d'AFFiNE ; les descriptions du module précisent de ne les modifier
  que pour un déploiement monoposte à consultation privilégiée.
- `memory_limit` en dessous de 2 GiB est inférieur aux besoins d'AFFiNE spécifiés par le module.
- `container_port` doit rester à 3010 — AFFiNE est configuré pour écouter sur ce port (`AFFINE_SERVER_PORT`).
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `enable_cloudsql_volume = true` ajoute la socket Cloud SQL, mais AFFiNE se connecte tout de même via
  l'IP privée : son `DATABASE_URL` ne peut pas transporter le chemin d'une socket, de sorte que le script de démarrage bascule
  sur `DB_IP`. Laissez-le à `false`.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "2000m"
memory_limit        = "4Gi"
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le rétablissement crée une révision supplémentaire.

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` d'AFFiNE et exiger une
> connexion Google avant qu'un utilisateur n'aperçoive la page de connexion d'AFFiNE.

**Vous allez :** restreindre le trafic entrant (ingress) et observer la différence avec l'erreur 404 · choisir un mode de trafic sortant (egress) · lire (ou
appliquer) IAP et constater les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** nul · **Prérequis / configuration
externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans
la console Cloud (APIs & Services (API et services) → Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les
nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder au service via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder au service via IAP. (ex. : ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ni de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/info` renvoie un code 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à AFFiNE.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateur, ou dans un projet dépourvu
  d'écran de consentement. Le plan échoue avant toute modification. C'est voulu : activer IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait AFFiNE joignable par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants d'AFFiNE (fournisseurs d'IA, e-mail, fournisseurs d'identité OAuth)
  via Cloud NAT. Vérifiez que le service répond toujours avec un code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation manquante ; page 404 propre à AFFiNE =
  chemin erroné.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une connexion Google en amont d'AFFiNE ; AFFiNE exige toujours sa propre connexion de compte par la suite.
- L'éditeur d'AFFiNE maintient une connexion WebSocket ouverte pour la synchronisation en temps réel ; IAP la laisse passer, mais une session de navigateur doit
  se réauthentifier auprès d'IAP lorsque le cookie IAP expire.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'invocation publique.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre des configurations et des identifiants à AFFiNE en toute sécurité, et observer le module empêcher
> que des valeurs ayant l'apparence d'identifiants n'apparaissent en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable nommée comme un identifiant en secret.
**Durée :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration non sensible d'Affine. (ex. : &#123; ZAMMAD_RAILSSERVER_HOST = "0.0.0.0" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom évoque un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer de secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. (ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets dans Secret Manager. (ex. '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, exigé par les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create affine-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                 = "UTC"
  AFFINE_LAB_MARKER  = "group-6"
  SMTP_PASSWORD      = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { AFFINE_LAB_SECRET = "affine-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à un nouveau secret (pour `SMTP_PASSWORD`), à des attributions IAM sur les secrets et à une nouvelle révision.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|AFFINE_LAB_MARKER|AFFINE_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Résultat attendu : `TZ` et `AFFINE_LAB_MARKER` comportent des lignes en clair `value:` ; `AFFINE_LAB_SECRET` et
`SMTP_PASSWORD` comportent des blocs `secretKeyRef` (pas de texte en clair) ; un secret nommé
`secret-$SERVICE-env-smtp-password-...` existe.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez un apply : `SMTP_PASSWORD` apparaît désormais
  en texte clair pour toute personne disposant d'un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement indiquant son nom (il n'échoue pas),
  puis la révision ne parvient pas à démarrer car le secret ne peut pas être résolu.
- **Remplacement de l'URL publique.** `environment_variables = { AFFINE_SERVER_EXTERNAL_URL = "https://<your-host>" }`
  prend le pas sur la valeur par défaut du script de démarrage (l'URL `run.app`) ; récupérez-la depuis la
  ligne `EXTERNAL_URL:` du journal de révision.

#### Points de vigilance {#watch-out-for-4}

- **`explicit_secret_values` n'écrit rien dans Secret Manager**, quelle que soit sa
  description. Le socle Cloud Run n'utilise que ses *clés* pour ignorer la vérification d'existence
  des secrets que vous nommez, de sorte qu'une valeur placée ici n'atteint jamais le conteneur. Créez les secrets avec
  `gcloud secrets create` et référencez-les dans `secret_environment_variables`.
- L'exemple `ZAMMAD_RAILSSERVER_HOST` de la description de `environment_variables` appartient à une autre
  application ; AFFiNE ne le lit pas.
- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par
  AFFiNE qu'lors de la révision suivante ou du redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec une réplication
  automatique (globale) est refusé par la politique de localisation.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete affine-lab-marker --project="$PROJECT" --quiet`.

---


---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de bases de données, en effectuer une à la demande et savoir comment en restaurer une.

**Vous allez :** modifier le planning et la rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir comment fonctionne une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour la sauvegarde automatique de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **No** | Exécute le job `$SERVICE-backup-import` lors du apply, en restaurant `backup_file` dans une base de données **vide**. Il refuse une base de données qui contient déjà des tables. |
| `backup_source` | `"gcs"` | **No** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à importer. Pour la source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour la source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours
(les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/`
plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau `backup-<time>.tar.gz`.
Pour interroger directement la base de données, ouvrez **Cloud SQL → votre instance → Cloud SQL Studio** et connectez-vous
à la base de données `$SERVICE` (les tirets deviennent des underscores) en tant qu'utilisateur `$SERVICE` avec le mot de passe issu de
`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`.

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données (espaces de travail, documents, utilisateurs) **ainsi que** les fichiers importés sur le disque partagé (`/root/.affine/storage`). Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'import s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   lance pas AFFiNE. Avec une version plus récente, le job `affine-migrate` met à niveau l'ancien schéma.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom du service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant qu'AFFiNE ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site, puis ouvrez un espace de travail et un document contenant une image ou une pièce jointe. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe présent dans le secret du nouveau site n'est pas utilisé.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur AFFiNE.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que les fichiers importés sous `nfs_files/`.
- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'interrompt avec le message *"already has … tables, so the backup was not restored"*, et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, pas un URI. Un nom incorrect fait échouer le job d'import, et par conséquent le apply.
- Un import qui échoue avec l'erreur `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---


---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses effets (et ses limites), et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses composants associés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un identifiant d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | Personal Access Token GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Yes | Identifiant d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Fait basculer la CI/CD des déploiements Cloud Build directs vers un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
# Binary Authorization is set on the service (and on any additional_services sibling)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# expect run.googleapis.com/binary-authorization: default

# The project policy and its evaluation mode
gcloud container binauthz policy export --project="$PROJECT"
gcloud container binauthz attestors list --project="$PROJECT"
```

Si vous avez configuré la CI/CD :

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Règles de sécurité (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images sont refusées uniquement lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à l'instar du chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le propre bucket `data` du module (`gcs-$SERVICE-data`, créé par le `storage_buckets` par défaut), ou n'importe quel bucket du projet.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts dont le second dépend du premier, de sorte qu'un mauvais ordre échoue bruyamment :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"     # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à voir `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur racine.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux sur l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer AFFiNE derrière un répartiteur de charge HTTPS mondial (load balancer) doté d'un pare-feu d'application web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée le répartiteur de charge et bascule le trafic entrant) · atteindre
AFFiNE sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor placé derrière un Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages d'adresses IP CIDR autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour le répartiteur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le Global HTTPS Load Balancer. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 selon Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (par ex. 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 selon Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# AFFiNE through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/info"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/info?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/info?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URLs de sonde retournent **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `affine.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["affine.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/info" | grep -i location`.
- Vérifiez le comportement du CDN avec `curl -sI "https://$LB_HOST/favicon.ico" | grep -i -E "age|cache"`
  lors de requêtes répétées ; seules les réponses que l'application marque comme pouvant être mises en cache le sont.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent retourner 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- AFFiNE construit ses liens publics à partir de `AFFINE_SERVER_EXTERNAL_URL`, que le script de démarrage définit
  sur l'URL `run.app` (`CLOUDRUN_SERVICE_URL`). Une fois que Cloud Armor ferme l'URL `run.app`, définissez
  `environment_variables = { AFFINE_SERVER_EXTERNAL_URL = "https://<lb-host>" }` (Lab 6) pour que les liens,
  les invitations et les redirections de connexion utilisent le nom d'hôte du répartiteur de charge.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte du répartiteur de charge lorsque Cloud Armor est activé.
- Ne combinez pas CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime le répartiteur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et des montages GCS Fuse, et prouver la durabilité des blobs (fichiers joints) uploadés par AFFiNE sur le partage NFS.

**Vous allez :** ajouter un bucket · ajouter un montage GCS Fuse · effectuer un test d'écriture-redémarrage-lecture sur une image uploadée.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été utilisées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. |
| `storage_buckets` | see `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des blobs (fichiers joints) AFFiNE, monté sur nfs_mount_path. La VM NFS partagée héberge également le Redis requis par AFFiné, conservez donc cette valeur à true sauf si un redis_host externe est fourni. |
| `nfs_mount_path` | `"/root/.affine/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. AFFiNE conserve les blobs uploadés sous /root/.affine/storage. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (inline). (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsque défini sur true, crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Lorsque défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

AFFiNE ne lit pas `/mnt/gcs-media` ; cette étape montre le mécanisme. Les propres blobs d'AFFiNE restent sur NFS à l'emplacement `/root/.affine/storage`.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media and the NFS volume at /root/.affine/storage
```

**Écriture-redémarrage-lecture sur les blobs uploadés.** Connectez-vous à AFFiNE, ouvrez un document et collez ou uploadez une petite image. Forcez ensuite une nouvelle révision et relisez-la :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rechargez le document : l'image doit toujours s'afficher. AFFiNE stocke les blobs uploadés sous `/root/.affine/storage`, qui correspond au point de montage NFS, de sorte qu'ils survivent aux révisions. (L'étape **Update** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- Notez le second bucket, `gcs-$SERVICE-storage` : la configuration d'AFFiNE l'ajoute toujours, mais rien ne le monte et AFFiNE n'écrit jamais dedans.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs` et ne déplacez pas `nfs_mount_path`.** Le partage contient les blobs d'AFFiNE, et le serveur NFS fournit également Redis, qui est requis par AFFiNE. Sans cela, les uploads sont écrits sur le disque du conteneur et perdus lors de la révision suivante.
- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` a pour valeur par défaut true).
- Un montage GCS Fuse ne remplace pas le partage NFS pour les blobs d'AFFiNE : AFFiNE a été configuré et testé avec ces derniers sur NFS.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` ainsi que son contenu.

---


---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver et utiliser l'identité de la base de données de l'application, l'exposer sous les noms attendus par une application, et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** identifier quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Affine nécessite PostgreSQL. (par ex. 'POSTGRES_15') |
| `db_name` | `"affine"` | Oui | Nom de la base de données PostgreSQL pour Affine. (par ex. 'affine') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"affine"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Affine. (par ex. 'affine') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16-64. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière (rollback). Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex. 90) |

#### Étape 1 — Configurer {#step-1--configure-10}

Ces champs d'alias se trouvent dans le Groupe 0 de ce module, ils sont donc masqués sur le formulaire ; le module les transmet au socle, et ce lab montre leur rôle. AFFiNE lit lui-même uniquement l'élément `DATABASE_URL` construit par son script de démarrage.

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
service_url_env_var_name = "APP_PUBLIC_URL"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute les alias (nouvelle révision), le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_|APP_PUBLIC_URL"
```

Attendez-vous à `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). Avec la valeur par défaut de ce module `enable_cloudsql_volume = false`, `DB_HOST` est également l'IP privée ; avec le socket activé, `DB_HOST` devient `/cloudsql/<project>:<region>:<instance>` tandis que l'alias reste l'IP. `MYAPP_DB_PASSWORD` est une référence secrète.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/info"   # still 200
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version de `ENABLED`, l'ancienne étant `DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage ; pour prouver qu'une *nouvelle* instance utilise le nouveau mot de passe, forcez-en une : appliquez une **Update** avec une modification bénigne (par ex. `environment_variables = { ROTATION_CHECK = "1" }`), attendez que la nouvelle révision soit prête et vérifiez les journaux de la révision pour détecter toute erreur de base de données. AFFiNE ne lit le mot de passe que via `DATABASE_URL`, que le script de démarrage construit à partir de `DB_PASSWORD` au démarrage de l'instance, de sorte qu'une instance en cours d'exécution conserve l'ancien mot de passe jusqu'à son remplacement.

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)" --project="$PROJECT"`) et `DB_NAME` reste inchangé. Un bloc de validation sur une variable ne prouve pas qu'elle est consommée.
- `database_type` affiche `POSTGRES_15`, mais ne choisit pas le moteur ici : modifiez-le et le plan n'affiche aucun changement de base de données, car la configuration de l'application AFFiNE fixe `POSTGRES_15` et le socle lit le moteur à partir de là.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données détient toujours l'ancien mot de passe. Récupérez la situation en réexécutant le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **`database_type` n'est pas pris en compte par ce module.** La configuration de l'application AFFiNE fixe le moteur à `POSTGRES_15`, et le socle récupère le moteur à partir de cette configuration et non de ce champ, de sorte que sa modification ne déplace rien. Laissez-le à `POSTGRES_15`.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à un défaut TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Remettez les six champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de service du rotaiteur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

**`db_name` et `db_user` ne nomment rien.** Tous deux sont transmis à la configuration de l'application AFFiNE, qui les transmet au socle, mais le socle nomme la base de données et l'utilisateur d'après le service (`$SERVICE` avec des tirets bas à la place des tirets) et ne lit jamais ces valeurs. Ils sont inertes. Le script de démarrage utilise `affine` uniquement comme solution de repli lorsque `DB_NAME`/`DB_USER` sont absents, ce qui ne se produit pas sur ce module. Vérifiez les vrais noms avec `gcloud run services describe "$SERVICE" … --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DB_NAME|DB_USER"`.

**L'utilisateur de l'application est membre de `cloudsqlsuperuser`.** Le job `db-init` d'AFFiNE accorde `cloudsqlsuperuser` à l'utilisateur de l'application (au mieux), afin que les migrations d'AFFiNE puissent créer les extensions dont elles ont besoin. Gardez cela à l'esprit avant d'exécuter du SQL personnalisé en tant qu'utilisateur (Lab 9).

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs uniques et récurrents autour d'AFFiNE sans perdre les jobs essentiels `db-init` et `affine-migrate` du module.

**Ce que vous allez faire :** chaîner votre propre job après les jobs intégrés · ajouter un job nocturne qui rapporte la taille du stockage d'objets · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés lors du déploiement pour initialiser Affine. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance d'Affine. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after the migration
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["affine-migrate"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /root/.affine/storage/lab-marker.txt && echo 'lab init job ran' && cat /root/.affine/storage/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "blob-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /root/.affine/storage && ls /root/.affine/storage"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Les jobs avec `mount_nfs = true` voient le partage au même chemin que le service, `/root/.affine/storage`, de sorte que le fichier marqueur se trouve à côté des blobs d'AFFiNE (il pèse quelques octets et AFFiNE l'ignore).

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-blob-size` ainsi que le déclencheur du planificateur, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 à 10 minutes (la migration est réexécutée).

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init affine-migrate lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-blob-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-blob-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-blob-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the share's size
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `affine-migrate`), le planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle journalise la taille.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Lisez le journal de migration : `gcloud logging read "resource.labels.job_name=\"$SERVICE-affine-migrate\"" --project="$PROJECT" --limit=20 --format="value(textPayload)"` affiche `Running node ./scripts/self-host-predeploy ...` puis `Schema migration complete.`.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en même temps** que les jobs intégrés `db-init`, `affine-migrate` et `affine-prepare`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- La liste de ce lab omet le job par défaut `affine-prepare`. C'est sans conséquence ici : le site a déjà son administrateur, et le job ne change rien sur un site qui a des utilisateurs. Un nouveau site a besoin du job, car AFFiNE ne démarre pas tant qu'il n'a pas d'utilisateurs. Le job revient lorsque vous revenez à `initialization_jobs = []`.
- `script_path` est résolu à partir du répertoire du socle (`modules/App_CloudRun`), de sorte que `../Affine_Common/scripts/…` pointe vers les scripts propres du module, tel que présenté.
- Les jobs d'initialisation contournent le point d'entrée du conteneur d'AFFiNE ; ce sont de simples conteneurs exécutant votre commande. C'est pourquoi `affine-migrate` construit sa propre URL de base de données à l'intérieur de son script.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Les valeurs par défaut du module reviennent ; vos jobs et le déclencheur sont supprimés. Le fichier marqueur ne pèse que quelques octets et peut rester en place.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** découvrez quels paramètres de sonde sont actifs sur AFFiNE, obtenez un test de disponibilité qui vous envoie des alertes, et ajoutez votre propre alerte de métrique.

**Ce que vous allez faire :** inspecter et ajuster les sondes actives · créer un test de disponibilité sur `/info` · ajouter une alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez des notifications. Le composant `min_instance_count = 1` par défaut permet déjà d'effectuer un test de disponibilité.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run. Affine a un démarrage lent en raison de la migration de schéma. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Affine a un démarrage lent en raison de la migration de schéma lors du premier démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. S'il échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/info", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "affine-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/info"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte, et déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité utilise désormais `/info` avec `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/info` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-affine-request-volume`.

#### Pour aller plus loin {#explore-further-12}

- Modifiez `startup_probe_config` ou `health_check_config` et réappliquez : les sondes de la révision ne changent pas. Sur ce module, le socle Cloud Run récupère ses sondes uniquement à partir de `startup_probe` et `liveness_probe` (transmises via la configuration d'AFFiNE), de sorte que ces deux champs sont les champs actifs et que la paire `*_config` est inerte, quelles que soient leurs descriptions.
- Définissez `min_instance_count = 0` (Lab 4) et réappliquez : le test de disponibilité est supprimé. C'est délibéré — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est hors ligne pendant qu'il dort, soit le maintient éveillé et le facture silencieusement comme étant toujours actif.

#### Points de vigilance {#watch-out-for-12}

- Pointez les tests de disponibilité vers `/info`, et non `/` : `/` peut répondre par une redirection, tandis que `/info` renvoie le JSON propre d'AFFiNE avec un code `200`.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors même que le service est sain.
- Conservez des valeurs généreuses pour la sonde de démarrage (par défaut : délai de 60 s, période de 15 s, 30 échecs). Le premier démarrage d'AFFiNE sur une base de données fraîche est lent.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

Ce sont les valeurs par défaut `liveness_probe` du module.

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la définition d'un mot de passe.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge aussi Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis pour la mise en cache des sessions d'Affine et la mise en file d'attente des jobs en arrière-plan. Requis pour les déploiements en production. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est à true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification du serveur Redis. Laissez vide si aucun n'est requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (de référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

**Ce que fait AFFiNE avec ces éléments.** AFFiNE ne lit pas directement `REDIS_HOST`/`REDIS_URL`. Son script de démarrage copie `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH` dans les variables `REDIS_SERVER_HOST`, `REDIS_SERVER_PORT` et `REDIS_SERVER_PASSWORD` d'AFFiNE, et affiche `REDIS_SERVER_HOST:` dans les journaux de la révision. Retirer `REDIS_URL` n'affecte donc pas AFFiNE. Cependant, le port et le mot de passe de ce lab décrivent un serveur Redis qui n'existe pas sur le serveur NFS : le module se contente de rapporter ces valeurs, il ne reconfigure pas Redis, donc AFFiNE ne peut pas joindre Redis tant que vous n'effectuez pas de retour arrière. Réalisez ce lab sur un déploiement où personne n'est en train d'éditer.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a aucun hôte de repli.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application incapable de se connecter alors que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` revient et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` doit être renseigné. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR du sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si activé, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal indique `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans Logs Explorer — elle n'existe qu'avec la journalisation d'audit activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors d'une première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer les administrateurs hors de la console.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées de nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une édition manuelle `gcloud` (une édition manuelle serait annulée au prochain apply). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant la saisie de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` s'exécutent également à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** pour l'inspection ou la maintenance. L'instance partagée n'a généralement qu'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service actif en permanence mobilise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à déclarer `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux (Logs Explorer) :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et consultez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance (monitoring) est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et consultez Alerting → Policies.

3. **Piste d'audit (Audit trail)** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Ce sont des diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — la 404 de l'application, la 404 de Google (`run.invoker` manquant ou chemin géré par le front-end comme `/healthz`), ou la 404 d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Le service répond mais AFFiNE est cassé :** `/` répond par une redirection même lorsque le serveur ne peut pas joindre sa base de données ou Redis. Appelez `$SERVICE_URL/info` (il renvoie le JSON propre d'AFFiNE) et lisez les lignes de démarrage du journal de révision : `[cloud-entrypoint] AFFiNE starting`, `DB host resolved:`, `REDIS_SERVER_HOST:` et `EXTERNAL_URL:`.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante est la nouvelle tentative non-SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Service dépendant inaccessible (`404` de l'intérieur) :** `additional_services` sont strictement internes et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5).
- **AFFiNE a perdu Redis :** le paramétrage de `redis_auth` retire `REDIS_URL` ; AFFiNE ne lit pas `REDIS_URL`, il n'est donc pas affecté, mais le script de démarrage doit trouver `REDIS_HOST` (Lab 21).
- **Échec du test de disponibilité (uptime check) sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/info` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un test d'écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air correct mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections s'activent avant toute modification (Labs 2, 5, 10).
- **Échec du build d'image ou de la mise en miroir :** consultez l'historique de Cloud Build pour le journal du build défaillant sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, une identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est épuisé par les services permanents (always-on) ; réduisez les autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, la base Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `affine-lab-marker` que vous avez créé | `gcloud secrets delete affine-lab-marker --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations IP sans serveur (serverless) du service — patientez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à AFFiNE pour les tâches 3 à 6 {#affine-specific-notes-for-tasks-36}

- **Première connexion.** Le job `affine-prepare` crée l'administrateur avant que le site ne soit public. Connectez-vous avec `admin_email` et le mot de passe généré depuis Secret Manager (Tâche 2), puis changez le mot de passe. AFFiNE ne démarre pas tant qu'il n'a pas d'utilisateurs : si le journal l'indique, déployez à nouveau pour que le job s'exécute. Si le journal indique que la base de données contient des espaces de travail (workspaces) mais aucun utilisateur, restaurez une sauvegarde dans un nouveau déploiement (Lab 7).
- **Mise à niveau d'AFFiNE.** Définissez `application_version` sur un tag de version exact (Lab 3). L'image est reconstruite à partir de ce tag et le job `affine-migrate` exécute le script `self-host-predeploy` d'AFFiNE (migrations de schéma) avant que la nouvelle révision ne serve. Effectuez d'abord une sauvegarde (Lab 7) : une migration ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **Les documents et les pièces jointes résident à deux endroits.** Les données des documents sont dans PostgreSQL ; les objets binaires (blobs) téléchargés (images, pièces jointes) sont des fichiers sous `/root/.affine/storage` sur le partage NFS. Une sauvegarde (Lab 7) contient les deux.
- **Conserver une seule instance.** `max_instance_count = 1` est intentionnel : l'état d'édition en temps réel d'AFFiNE est propre à chaque processus. L'augmenter peut amener deux personnes modifiant le même document à voir des versions différentes.
- **Redis est requis.** AFFiNE utilise Redis pour la synchronisation en temps réel et les files d'attente de jobs. Ne désactivez pas `enable_redis` ou `enable_nfs` (le serveur NFS est ce qui fournit Redis) à moins de définir `redis_host` sur un autre Redis.
- **Suppression (Tear-down).** La destruction du déploiement supprime la base de données. Le partage NFS appartient à Services_GCP et n'est pas effacé, mais plus rien ne référencera les anciens blobs. Copiez-les d'abord si vous en avez besoin, par exemple avec un job cron (Lab 13) qui archive `/root/.affine/storage` vers un bucket.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour déterminer quels indicateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent de manière biunivoque (1:1) aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `300` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée (impersonation) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom explicite pour l'UI de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle de conteneur d'accompagnement ou sidecar, tel qu'un Redis dédié, un worker ou un proxy). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). Le conteneur principal (d'entrée/ingress) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau primaire du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Cloud Run utilisé pour le montage NFS. À remplacer lorsqu'un déploiement nécessite un deuxième partage NFS avec un nom de volume distinct. (par ex., 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'utiliser la découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas défini sur 'NONE'. (par ex., 'app_db') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles (Foundations) dérivent le vrai nom de la base de données du NOM DU SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Oui | Nom de l'utilisateur de la base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas défini sur 'NONE'. (par ex., 'app_user') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles (Foundations) dérivent le vrai utilisateur du NOM DU SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (le même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés à partir de la configuration du module d'application lorsqu'il est appelé depuis un wrapper. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL listés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante MySQL. Utilisé pour la validation des entrées uniquement. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez-le au moins sur le produit du temps de timeout du job (max_retries + 1), plus une marge. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alerte et des libellés de coûts, et exécuter AFFiNE sous son propre compte de service au lieu de celui partagé par les tenants |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision générées |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le processeur et la mémoire, comprendre pourquoi AFFiNE conserve une instance toujours active, et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant AFFiNE |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs nommées d'après des identifiants migrées automatiquement vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et observer le fonctionnement d'un retour arrière |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Disposer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant AFFiNE, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter des buckets et un montage GCS Fuse, et prouver que les objets importés sur NFS survivent à un redémarrage |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de l'application, leur ajouter des alias de variables d'environnement et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation chaîné et un job planifié qui rend compte de la taille du stockage d'objets |
| Lab 14 — Observabilité et santé | Lire les sondes d'AFFiNE, créer un test de disponibilité sur `/info` et une stratégie d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment la configuration de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
