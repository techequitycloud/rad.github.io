---
title: "Memos on Cloud Run \u2014 Guide du lab"
description: "Lab pratique : déployer Memos sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Memos_CloudRun.md @ ce7fdd13 sha256:1eda034a2f46 -->

# Memos sur Cloud Run — Guide du lab {#memos-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Memos_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 et 2) environ 30 à 40 minutes, la majeure partie étant consacrée à l'attente du premier déploiement ; chaque lab thématique dure entre 10 et 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

Memos est un service de prise de notes open-source, auto-hébergé et natif Markdown — un binaire Go unique avec une interface web. Le module **Memos sur Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port 5230, adossé à Cloud SQL pour PostgreSQL 15. Il s'agit d'un wrapper léger : les éléments spécifiques à Memos proviennent de la configuration de l'application Memos partagée — une image personnalisée construite à partir de `ghcr.io/usememos/memos` (le tag provient de `application_version` ; `latest` est associé à la version épinglée `0.28.0`) qui ajoute un point d'entrée (entrypoint) assemblant l'unique chaîne de connexion `MEMOS_DSN` de Memos à partir des variables `DB_*` de la plateforme (en encodant le mot de passe pour l'URL et en utilisant le format de socket Cloud SQL sur Cloud Run), avant de passer le relais au point d'entrée propre de l'image ; ainsi que les jobs `db-init` et `create-admin` qui créent le rôle de base de données et la base de données, puis le premier administrateur. Memos crée son propre schéma au démarrage. Le seul secret spécifique à Memos est le **premier mot de passe généré de l'utilisateur `admin`**, afin qu'aucun visiteur ne puisse s'approprier le site. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Memos conserve ses notes dans PostgreSQL, mais **les pièces jointes importées sont des fichiers** stockés sous `/var/opt/memos`, et non des lignes dans la base de données. Le module monte par conséquent le partage NFS partagé à cet emplacement (`enable_nfs = true`, `nfs_mount_path = "/var/opt/memos"`). Il ne crée aucun bucket applicatif, et Redis est désactivé.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de prise de notes de Memos. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle de référence (baseline), puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployer une référence avec les valeurs par défaut et la vérifier, y compris en vous connectant en tant qu'administrateur. Tout le monde réalise cette partie.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables du formulaire de déploiement, numéroté selon le groupe (Lab 4 = Groupe 4). Après la référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière (rollback).
- **Partie 3 — Exploitation, observation, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Memos avec les valeurs par défaut, vous connecter en tant qu'administrateur et trouver chaque ressource créée | 25–35 min | Référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Memos avec son propre compte de service au lieu de celui partagé par les tenants | 20–25 min | Non | Clôture uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid (cold starts), comprendre pourquoi Memos conserve un CPU basé sur les requêtes, et répartir le trafic entre révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, placer l'authentification Google en amont de Memos et accorder un rôle supplémentaire au compte d'exécution | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et étiqueter/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Modifier la planification de la sauvegarde de la base de données, en effectuer une à la demande et comprendre ce qu'une sauvegarde de base de données ne contient pas | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'App |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données Memos | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont de Memos, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Voir où Memos stocke les pièces jointes importées, prouver que l'une d'elles survit à une nouvelle révision, et ajouter un bucket avec un montage GCS Fuse | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Memos, identifier quels paramètres les nomment réellement, et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné, un job planifié qui vérifie les réponses de Memos, et un service Cloud Run compagnon dont l'URL est injectée | 30–40 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes HTTP de Memos sur `/`, créer un test de disponibilité (uptime check) et une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Restreindre le trafic entrant (ingress), acheminer tout le trafic sortant (egress) par le VPC, et distinguer les trois types d'erreurs 404 de Cloud Run | 20–30 min | Non | Aucune |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Voir quelles variables Redis le module injecte (Memos n'en lit aucune) et vérifier que `redis_auth` n'est pas transmis | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Memos depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Prouver qu'une pièce jointe importée survit à une nouvelle révision et expliquer pourquoi.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépannage et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris tout ce qui concerne les labs de fonctionnalités — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez le *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites **Revert** avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; veillez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérifiez en relisant l'objet déployé.** Un apply vert prouve uniquement que Terraform s'est terminé. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais dans le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[appendice](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Memos (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image Memos dans Cloud Build, crée les secrets du mot de passe de la base de données et du mot de passe administrateur, exécute le job `db-init` (il crée le rôle et la base de données) et le job `create-admin` (il fait créer son schéma par Memos, puis crée l'utilisateur `admin`), et démarre le service. Les premiers déploiements prennent environ **15 à 25 minutes** (la création de Cloud SQL domine lorsque `Services_GCP` ne fournit pas déjà la base de données ; Memos en soi est léger et démarre rapidement).

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres indépendants du nom, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~memos" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 512 Mio, passage à l'échelle zéro (`min_instance_count = 0`), un seul réplica au maximum, facturation du processeur basée sur les requêtes, une sonde de démarrage HTTP et une sonde de vivacité HTTP sur `/`, le socket Cloud SQL monté sur `/cloudsql`, le partage NFS monté sur `/var/opt/memos`, et aucun bucket d'application — uniquement le bucket `gcs-$SERVICE-backups` du socle.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé pour le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter entre 1 et 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite est fixée par la contrainte de 30 caractères du GCP service-account ID. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |

`region` n'est **pas sûr pour la mise à jour (not update-safe)** : le service, ses jobs et ses ressources de support régionales sont créés dans cette région, de sorte que sa modification sur un déploiement en cours d'exécution entraîne leur recréation plutôt que leur déplacement. Choisissez cette valeur une seule fois, lors du premier déploiement. (La baseline du 2026-09-10 n'a pas testé le changement de région.)

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Memos est en ligne :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"   # expect 200 and a non-zero size
   ```

   `/` est la cible appelée par les deux sondes ; dans l'enregistrement du 2026-09-10, elle a répondu par un code 200 littéral. Memos dispose également d'un point de terminaison `/healthz` dédié (qui a répondu `Service ready.` sur la variante GKE), mais **n'utilisez pas `/healthz` via l'URL `run.app`** : le frontal de Cloud Run répond lui-même à ce chemin, de sorte que depuis l'extérieur, vous obtenez la page 404 de Google et non celle de Memos.

2. Vérifiez les paramètres transmis à Memos par la configuration de démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_PORT','DB_NAME','DB_USER','DB_PASSWORD')})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -A4 "Starting Memos"
   ```

   Attendu : `DB_HOST` est le répertoire de sockets Cloud SQL `/cloudsql/<project>:<region>:<instance>` ; `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (et non `memos`) ; `DB_PASSWORD` est une référence de secret. `MEMOS_DSN` ne figure pas dans la révision : le point d'entrée le construit au démarrage et affiche une bannière (`DB host`, `DB name`, `DB user`, `Port : 5230`) sans le mot de passe.

3. **Connectez-vous en tant qu'administrateur.** Les sorties (**Outputs**) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui contient le premier mot de passe de l'utilisateur `admin` :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe. Vous pourrez ensuite modifier le mot de passe dans Memos. Les visiteurs peuvent toujours créer des comptes ordinaires : envisagez de désactiver l'inscription publique dans les paramètres de Memos si personne d'autre ne doit s'enregistrer.

4. Rédigez une note et joignez un petit fichier à une seconde — le lab 11 l'utilise pour prouver que les pièces jointes survivent à une nouvelle révision. Examinez ensuite ce que la baseline a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # the DB and administrator passwords
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # gcs-$SERVICE-backups
   ```

   L'enregistrement du 2026-09-10 a également révélé que l'API de cette version de Memos utilise Connect-RPC (`/memos.api.v1.<Service>/<Method>`, authentifiée par un jeton d'accès Bearer) et non les chemins REST de la documentation plus ancienne de Memos — une information utile si vous écrivez des scripts s'interfaçant avec elle.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Memos avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement optionnel de la barrière IAM-deny et pourquoi elle nécessite un accès au niveau de l'organisation.
**Temps :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) ; un propriétaire (Owner) de projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié reçoit uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application. Il ne peut donc pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de compte sur un déploiement en cours peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet sur ces ressources. Nécessite dedicated_service_account_id. Le déployeur doit disposer des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "notes" } # lowercase keys/values
dedicated_service_account_id = "memos-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et à la création du compte dédié (lors de sa première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: memos-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~memos-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Memos still works under the new identity (DB secret, Cloud SQL and the NFS share all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de toutes les applications du tenant ; le compte dédié est limité aux secrets de cette application, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour observer l'attribution spécifique au secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (guide pas à pas en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est absent, il **échoue au moment de la planification** avec un message indiquant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` a posteriori réaffecte chaque job et le service ; effectuez cette opération lors d'une période calme. Effacer cette valeur ramène Memos sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` correspond à de véritables attributions IAM sur le projet, et non pas seulement à des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte précédent crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé lors de l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et le versionnage de l'application, et suivre une montée de version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"memos"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. (ex. : 'memos', 'memos-analytics') |
| `application_display_name` | `"Memos"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme et dans la console Cloud Run. (ex. : 'Memos', 'Memos Analytics') |
| `application_description` | `"Memos note-taking service on Cloud Run"` | Oui | Brève description de l'objectif de l'application. (ex. : 'Memos sur Cloud Run') |
| `application_version` | `"latest"` | Oui | Étiquette de version appliquée à l'image de conteneur (ex. : 'latest', '0.28.0'). |

**Ce que fait réellement chaque paramètre dans ce module.**

- `application_version` est l'étiquette `ghcr.io/usememos/memos` à partir de laquelle l'image est construite : la configuration de Memos la transmet comme argument de build `MEMOS_VERSION`, en associant `latest` à la version épinglée `0.28.0` afin qu'un build frais ne résolve jamais une étiquette inconnue. Le socle l'injecte également dans la révision sous la forme de `APP_VERSION`.
- `application_display_name` et `application_description` sont des étiquettes pour le service ; les modifier met à jour ce dernier sur place sans toucher à Memos.
- `application_name` est intégré dans chaque nom de ressource (voir *Watch out for*).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Memos (lab)"     # free text, safe to change any time
application_version      = "0.28.0"          # was "latest" — the same Memos release, now pinned by tag
```

Épingler `0.28.0` permet de construire la version vers laquelle `latest` se résout déjà, de sorte que Memos ne migre rien ; seule l'étiquette de l'image change. Pour passer à une version plus récente de Memos, utilisez une étiquette qui existe pour `ghcr.io/usememos/memos` et effectuez d'abord une sauvegarde (Lab 7).

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (quelques minutes pour cette petite image) et crée une nouvelle révision ; le champ du nom met à jour le service sur place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect a tag of 0.28.0 (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 0.28.0

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Attendez-vous à une nouvelle référence d'image, à une nouvelle révision à 100 % et à retrouver vos notes après un rechargement : elles résident dans Cloud SQL, et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez la configuration avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.
- Avec `latest`, lisez le **condensé (digest)** de l'image à partir de la révision plutôt que de faire confiance à l'étiquette (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Les deux sont intégrés dans chaque nom de ressource ; une modification crée un nouveau service, une nouvelle base de données et un nouveau secret tout en rendant les anciens orphelins — et le nouveau service monterait un répertoire de pièces jointes vierge et vide.
- `application_name` combiné à `tenant_id` doit respecter la limite de 63 caractères pour le nommage — une vérification au moment du plan rejette les noms trop longs.
- Memos migre son schéma vers l'avant au démarrage ; une rétrogradation (downgrade) n'est pas prise en charge. Effectuez une sauvegarde avant de modifier `application_version` dans un sens ou dans l'autre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Memos"
application_version      = "latest"
```

Revenir à `latest` déclenche un nouveau build de la même version.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Memos, supprimer les démarrages à froid et déployer en toute sécurité avec la répartition du trafic — et savoir quels champs d'exécution ce module utilise réellement.

**Vous allez :** augmenter la mémoire · conserver une instance active · autoriser une seconde instance · taguer et répartir le trafic entre révisions · voir quels champs d'exécution sont actifs.
**Temps :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance active en permanence, et une instance inactive est tout de même facturée · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Memos. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'custom' (par défaut) pour build une image wrapper via Cloud Build avec le mappage automatique des variables d'environnement DB_* ou 'prebuilt' pour déployer directement l'image officielle de Memos (nécessite une configuration manuelle de la base de données). |
| `container_image` | `"ghcr.io/usememos/memos"` | Yes | URI complète de l'image de conteneur à déployer. Par défaut, l'image officielle de Memos depuis GitHub Container Registry. À surcharger pour utiliser une image personnalisée ou une copie mise en miroir (par exemple, 'us-docker.pkg.dev/my-project/my-repo/memos:latest'). |
| `container_build_config` | voir `variables.tf` | Yes | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Met l'image de conteneur en miroir dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de téléchargement (rate limits) de GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur (par exemple, '1000m', '2000m'). |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur (par exemple, '512Mi', '1Gi', '2Gi'). |
| `min_instance_count` | `0` | Yes | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero). Plage valide : 0 à 1 000. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1 à 1 000. |
| `container_port` | `5230` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Memos utilise le port 5230 par défaut. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes que Cloud Run autorise pour une seule requête. Plage valide : 0 à 3 600 (par exemple, 300). |
| `cpu_always_allocated` | `false` | Yes | Lorsque cette option est définie sur true, le conteneur Cloud Run se voit allouer du CPU à tout moment (facturation always-on). Memos étant une application simple de prise de notes de type requête/réponse sans workers en arrière-plan ni files d'attente, le module utilise par défaut une facturation basée sur les requêtes (false) — le CPU n'est facturé que lors du traitement d'une requête et le service passe à zéro lorsqu'il est inactif. |
| `enable_cloudsql_volume` | `true` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix pour les connexions par socket vers Cloud SQL. Le point d'entrée résout automatiquement les chemins de socket vers localhost TCP. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté (par exemple, '/cloudsql'). |
| `traffic_split` | `[]` | Yes | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Yes | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run. |

**Ce que font les paramètres spécifiques au module.**

- `container_image_source = "custom"` (la valeur par défaut) build l'image Memos avec le point d'entrée de ce module, qui est le seul élément transformant les variables `DB_*` de la plateforme en `MEMOS_DSN` pour Memos. `"prebuilt"` déploie `container_image` (l'image officielle de Memos) **sans** ce point d'entrée, de sorte qu'aucune chaîne de connexion n'est fournie à Memos pour la base de données Cloud SQL créée par le module — conservez `custom`. `container_image` n'importe qu'avec `prebuilt`.
- `container_build_config` est **superposé** aux paramètres de build de Memos (Dockerfile, contexte et argument de build `MEMOS_VERSION`) : tout champ non vide que vous définissez remplace la valeur Memos, et les `build_args` que vous ajoutez sont fusionnés (la fondation ajoute ensuite `APP_VERSION` en dernier). Le `{ enabled = true }` par défaut ne change rien. Ne le modifiez pas à moins d'en avoir l'intention — un argument de build `MEMOS_VERSION` ici remplace la version choisie par `application_version`, et sur cette variante, `enabled = false` n'est pas bloqué.
- `container_port` doit rester `5230` : le point d'entrée démarre Memos sur le port 5230 (`MEMOS_PORT`) quel que soit ce champ, donc une autre valeur orienterait les sondes et le trafic vers un port où rien n'écoute.
- `enable_cloudsql_volume = true` monte le socket Cloud SQL et le point d'entrée l'utilise directement (un DSN `?host=/cloudsql/…` avec `sslmode=disable`). La description du champ indique que le point d'entrée « résout les chemins de socket vers localhost TCP » — ce n'est pas le cas ; il n'y a pas de proxy localhost sur Cloud Run. Avec `false`, `DB_HOST` n'est plus un chemin de socket et le point d'entrée s'y connecte en TCP avec `sslmode=require`.
- `cpu_always_allocated` reste `false` : le module décrit Memos comme une application simple de type requête/réponse sans workers en arrière-plan, donc payer du CPU entre les requêtes n'apporte rien.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
memory_limit       = "1Gi"     # headroom for large attachments
min_instance_count = 1         # no cold starts for the first page load
max_instance_count = 2         # a second instance during bursts or rollouts
service_labels     = { tier = "notes" }
service_annotations = { "lab/owner" = "<your-email>" }
```

Avoir plus d'une instance ne pose aucun problème ici : les notes résident dans Cloud SQL et chaque instance monte le même partage NFS pour les pièces jointes.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de fondation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
```

Attendu : `memory: 1Gi`, `minScale: '1'`, `maxScale: '2'`, `cpu-throttling: 'true'` (CPU basé sur les requêtes, inchangé), ainsi que votre libellé (label) et votre annotation. Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre sans démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée de révision sans `revision`, font échouer le plan.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` inférieur à `512Mi` est refusé sur gen2, et `cpu_limit` inférieur à 1 vCPU nécessite un CPU basé sur les requêtes.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque le service NFS est activé — et Memos a besoin de NFS pour ses pièces jointes.
- `min_instance_count = 1` est ce qui rend le test de disponibilité (uptime check) du Lab 14 possible ; revenir à 0 supprime ce test de disponibilité.

#### Rétablir {#revert-2}

```hcl
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 1
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et ramène le service à la mise à l'échelle à zéro (scale-to-zero).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quelles redes peuvent atteindre l'URL `run.app` de Memos, exiger une connexion Google avant qu'iquiconque ne voie la page de connexion de Memos, et octroyer un rôle supplémentaire au compte d'exécution.

**Vous allez :** restreindre le trafic entrant (ingress) et observer le 404 distinct · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et voir les garde-fous au moment du plan · octroyer un rôle de projet supplémentaire au compte d'exécution.
**Temps :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. (par ex., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Memos. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Oui | Rôles IAM supplémentaires à octroyer au compte de service Cloud Run en plus de l'ensemble standard. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (ingress) (aucune configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise sur place (in-place update), environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Memos.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invocateur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Memos accessible à personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Memos via le VPC et Cloud NAT. Vérifiez que le service renvoie toujours 200.
- **`additional_cloudrun_sa_roles`** octroie des rôles de projet supplémentaires au compte sous lequel l'application s'exécute — le compte partagé du tenant `cloudrun-sa-…`, sauf si vous définissez `dedicated_service_account_id`
  (Lab 2). Memos n'en a pas besoin. Essayez `additional_cloudrun_sa_roles = ["roles/cloudtrace.agent"]` et
  relisez-le avec `gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members"
  --filter="bindings.role=roles/cloudtrace.agent" --format="value(bindings.members)"`. Les rôles Owner (Propriétaire), Editor (Éditeur), IAM-admin (Administrateur IAM) et similaires sont refusés au moment du plan. *Vérifié sur `App_CloudRun`* ; non réexécuté sur Memos.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invocateur manquante (ou un chemin géré par le frontal, tel que `/healthz`) ; la propre réponse de Memos = la requête a atteint l'application.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du Lab 10.
- IAP ajoute une connexion en amont de Memos ; Memos nécessite toujours son propre compte en aval.
- **Sur le compte partagé, un rôle supplémentaire atteint toutes les applications du tenant**, et la suppression d'un rôle de `additional_cloudrun_sa_roles` ne le révoque **pas** — supprimez-le vous-même avec `gcloud projects remove-iam-policy-binding`. Les rôles sur un compte dédié suivent ce compte.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
additional_cloudrun_sa_roles = []   # then revoke any role granted to the shared account by hand
```

La désactivation d'IAP restaure la liaison d'invocateur public.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair portant un nom d'identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration non sensible de Memos (par ex., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (par ex., &#123; APP_SECRET = "memos-app-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0 à 300. (par ex., 30) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation restreignant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  LOG_LEVEL    = "info"                 # plain configuration
  LAB_PASSWORD = "not-a-real-secret"    # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "frontend" }
secret_propagation_delay     = 45
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets, et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "LOG_LEVEL|LAB_PASSWORD|API_KEY"
# expect LOG_LEVEL with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'erreur — les secrets référencés doivent exister avant le déploiement.
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` entraîne l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.
- Le point d'entrée (entrypoint) de Memos définit lui-même `MEMOS_DSN`, `MEMOS_DRIVER`, `MEMOS_MODE` et `MEMOS_PORT` à chaque démarrage ; par conséquent, les entrées portant ces noms dans `environment_variables` sont écrasées avant que Memos ne les lise. Les autres paramètres `MEMOS_*` atteignent Memos sans modification.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de base de données, en effectuer une à la demande et comprendre ce qu'une sauvegarde de base de données de Memos contient ou non.

**Vous allez :** modifier le planning et la conservation des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement · comprendre pourquoi les pièces jointes ne sont pas incluses dans le dump.
**Durée :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron définissant le moment où le job automatisé de sauvegarde de base de données s'exécute. Laissez vide pour désactiver les sauvegardes planifiées. (par ex., '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'importation de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer cette option. |
| `backup_source` | `"gcs"` | **No** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. (par ex., 'sql', 'gz', 'tar', 'auto') |

**Ce qu'une restauration lit et ce qu'une sauvegarde couvre.** `backup_file` est un nom de fichier brut situé dans le bucket `gcs-$SERVICE-backups` du module ; l'importation lit exactement cet objet. La configuration de Memos ne fournit aucun exemple de dump, rien n'y est donc pré-chargé pour vous — envoyez votre propre dump sous ce nom avant d'activer l'importation. Le job de sauvegarde extrait uniquement la **base de données PostgreSQL** : notes, utilisateurs et lignes de métadonnées des pièces jointes. Les **fichiers** de pièces jointes résident sur le partage NFS à l'emplacement `/var/opt/memos` (Lab 11) et ne sont pas inclus dans le dump.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de conservation du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'exportation.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lecture à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, puis copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- **Une restauration de base de données ne restitue pas les pièces jointes.** Une note restaurée qui fait référence à une pièce jointe l'affichera comme corrompue à moins que le fichier ne se trouve toujours sur le partage NFS. Conservez une copie du contenu du partage en même temps que les dumps si les pièces jointes ont de l'importance pour vous.
- Activer `enable_backup_import` sans avoir préalablement mis en ligne le fichier génère un job d'importation sans données à lire, ce qui provoque l'échec de l'apply.
- `backup_file` est un nom de fichier, pas un URI.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses actions et ses limites, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses composants associés · observer une vérification au moment du plan sur les options Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40 min et plus (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un identifiant d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsqu'un code est poussé sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | Identifiant d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts à l'échelle d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Yes | Détermine si le déclencheur Cloud Build CI/CD crée des releases Google Cloud Deploy (true) ou met à jour directement le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` **ne figure pas dans ce formulaire** : le wrapper Memos ne le transmet pas (Annexe), de sorte qu'une politique créée par le module utilise la valeur par défaut du socle, `ALWAYS_ALLOW`. L'application des règles s'effectue donc ici en mode observation uniquement, sauf si la politique du projet indique déjà le contraire.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de l'application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Règles de validation (guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; ce paramètre est défini dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement pré-construit Cloud Deploy met en miroir son image de la même manière que le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données Memos dans le cadre d'un déploiement.

**Vous allez :** déposer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur applicatif.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket pour les scripts. Memos n'ayant pas de bucket applicatif, ce lab utilise le bucket `gcs-$SERVICE-backups` du socle, qui existe toujours, sous son propre préfixe `sqlscripts/`.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Cloud Run utilisé pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique ou pour en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (inline). L'ID de déploiement y est ajouté pour garantir l'unicité. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Les paramètres NFS de ce groupe** (`nfs_volume_name`, `nfs_instance_name`, `nfs_instance_base_name`) concernent le partage sur lequel Memos conserve ses pièces jointes (Lab 11), et non les scripts SQL. `nfs_instance_name` cible un serveur NFS spécifique par nom au lieu de découvrir celui que `Services_GCP` fournit ; `nfs_instance_base_name` nomme celui que ce déploiement crée lorsqu'aucun n'est trouvé (mode autonome uniquement) ; `nfs_volume_name` correspond uniquement au nom du volume à l'intérieur de la révision. Laissez ces trois paramètres sur leurs valeurs par défaut sur un socle `Services_GCP` : pointer un Memos en cours d'exécution vers un serveur NFS différent fait disparaître toutes les pièces jointes existantes de sa vue.

#### Étape 1 — Configurer {#step-1--configure-7}

Déposez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière visible.
Ils utilisent leur propre table et ne touchent pas aux tables de Memos :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"  # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2–3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables de Memos de cette façon : Memos possède ce schéma et le migre au démarrage.
- Conservez les scripts sous leur propre préfixe, séparés des sauvegardes dans `backups/`. Rien ne les supprime : le job de sauvegarde (Lab 7) ne supprime que ses propres anciennes archives.
- `use_root = true` exécute du SQL arbitraire avec des privilèges à l'échelle de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; appliquez. Supprimez les fichiers mis en scène : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Memos derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · joindre Memos sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transmission globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS mondial (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. : ['analytics.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez à 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transmission) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Memos through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                         # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"      # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"              # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bogue basé sur le taux (rate-based ban), et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `memos.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["memos.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers le HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN sur un élément statique : copiez l'URL d'un script ou d'une image à partir de la source de la page (outils de développement du navigateur → Network), puis demandez-le deux fois avec `curl -sI "https://$LB_HOST/<asset-path>" | grep -i -E "age|cache"`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, l'URL `run.app` est fermée : connectez-vous à Memos via le nom d'hôte de l'équilibreur de charge.
- Les téléchargements de pièces jointes volumineuses constituent des corps de requête ordinaires ; si les règles préconfigurées du WAF en rejetant un, lisez les journaux de la règle avant d'assouplir une règle.
- Le test de disponibilité (Lab 14) se déplace vers le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière (revert) supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** voir où Memos conserve les pièces jointes importées, prouver que l'une d'elles survit à une nouvelle révision et ajouter votre propre bucket avec un montage GCS Fuse.

**Vous allez :** lire le montage NFS depuis la révision · effectuer un cycle écriture-redémarrage-lecture avec une pièce jointes · ajouter un bucket et un montage GCS Fuse.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** la pièce jointe de la tâche 2. Les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner en même temps que le déploiement Memos. Memos ne nécessite pas de stockage de fichiers ; laissez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/var/opt/memos"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Où Memos stocke ses données.** Les notes, les utilisateurs et les paramètres se trouvent dans PostgreSQL. Les pièces jointes importées sont des **fichiers** que Memos écrit dans son répertoire de données, `/var/opt/memos` (l'enregistrement du 2026-09-10 les a trouvés sous `/var/opt/memos/assets`). `enable_nfs = true` avec `nfs_mount_path = "/var/opt/memos"` place ce répertoire sur le serveur NFS partagé que `Services_GCP` fournit, de sorte que les pièces jointes survivent aux révisions et à la mise à l'échelle à zéro (scale-to-zero). (Le partage est le serveur NFS `Services_GCP` — une machine virtuelle Compute Engine —, peu importe ce que dit la description `enable_nfs` concernant Filestore.) La description `storage_buckets` indiquant que Memos "ne nécessite pas de stockage de fichiers" n'est vraie que pour les buckets : Memos a besoin du partage NFS.

#### Étape 1 — Configurer {#step-1--configure-9}

Tout d'abord, effectuez le cycle écriture-redémarrage-lecture avec ce que la base contient déjà. Forcez une nouvelle révision sans rien changer d'autre :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Ajoutez ensuite un bucket et votre propre montage :

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

La mise à jour `gcloud` déploie une nouvelle révision en une minute environ (la **Update** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence). L'action **Update** crée `gcs-$SERVICE-media` et déploie une révision avec le volume supplémentaire, en 3 à 5 minutes environ.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

Dans le navigateur, rechargez la note de la tâche 2 et ouvrez sa pièce jointe après la révision forcée : elle doit toujours s'ouvrir. Lisez ensuite les montages :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect the NFS volume at /var/opt/memos, gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-media and gcs-$SERVICE-backups
```

La pièce jointe subsiste car elle se trouve sur le partage NFS, et non dans le conteneur. Le montage NFS et le montage GCS Fuse sont des comportements de Foundation prouvés sur `Odoo_CloudRun` ; pour Memos lui-même, l'enregistrement du 2026-09-10 a prouvé la correction de la pièce jointe sur la variante GKE (importation, pod remplacé, octets récupérés identiques) et a constaté qu'avant la correction, la même récupération renvoyait **404** après un redémarrage. Sur Cloud Run, le cycle écriture-redémarrage-lecture ci-dessus n'a pas été répété.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne définissez jamais `enable_nfs = false` et ne déplacez jamais `nfs_mount_path` hors de `/var/opt/memos`.** Memos écrirait alors les pièces jointes sur le propre disque du conteneur. L'importation réussit et la note semble correcte jusqu'à ce que l'instance disparaisse — avec la valeur par défaut `min_instance_count = 0`, cela se produit lors de la prochaine mise à l'échelle à zéro (scale-to-zero). La ligne de base de données de Memos correspondant à la pièce jointe subsiste tandis que le fichier disparaît, de sorte que la note affiche une **pièce jointe corrompue** plutôt qu'une erreur.
- Déplacer `nfs_mount_path` sur un déploiement en cours masque également toutes les pièces jointes déjà présentes sur le partage.
- Supprimer une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy` a pour valeur par défaut true).

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le montage supplémentaire. Le montage NFS reste inchangé.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier l'identité de la base de données de Memos, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans perturber Memos.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service répartiteur) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Memos nécessite PostgreSQL. (ex. : 'POSTGRES_15') |
| `application_database_name` | `"memos"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : 'memos') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux Foundations dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"memos"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application Memos. (ex. : 'memos') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux Foundations dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe d'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run. (ex. : 90) |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucun instance existante n'est trouvée. L'ID de déploiement y est ajouté pour garantir l'unicité. (ex. : 'app-sql') |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus du DB_PASSWORD standard. Laissez vide pour n'utiliser que DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données en plus du DB_HOST standard. Laissez vide pour n'utiliser que DB_HOST. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données en plus du DB_USER standard. Laissez vide pour n'utiliser que DB_USER. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données en plus du DB_NAME standard. Laissez vide pour n'utiliser que DB_NAME. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données en plus du DB_PORT standard. Laissez vide pour n'utiliser que DB_PORT. |
| `service_url_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run en plus du CLOUDRUN_SERVICE_URL standard. Laissez vide pour n'utiliser que CLOUDRUN_SERVICE_URL. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation de plugins MySQL. Non applicable à Memos (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable à Memos (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

**Ce que font réellement les paramètres dans ce module.**

- La base de données et l'utilisateur portent le nom du service (`DB_NAME`, `DB_USER`) ; comme l'indique le tableau, `application_database_name` et `application_database_user` sont **inertes**.
- Les alias `*_env_var_name` ajoutent des noms supplémentaires pour les mêmes valeurs, mais le point d'entrée de Memos ne lit que `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` et `DB_PASSWORD`, de sorte qu'un alias ne change rien au comportement de Memos. Notez que sur Cloud Run, un alias `db_host_env_var_name` transporte l'**adresse IP privée**, et non le chemin du socket dans `DB_HOST`.
- `enable_postgres_extensions` / `postgres_extensions` installent des extensions dans la base de données après le provisionnement. Memos n'en a pas besoin ; le mécanisme est *vérifié sur `Wikijs_CloudRun` (exécuté de référence du 2026-11-18)*. `enable_mysql_plugins` / `mysql_plugins` n'ont aucun effet pour une base de données PostgreSQL.
- `database_type` propose `POSTGRES` et `NONE`. Memos nécessite PostgreSQL (voir *Points de vigilance*).

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, un service répartiteur, un déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` (le socket par lequel Memos se connecte), `DB_IP` = l'adresse IP privée, `DB_NAME` et `DB_USER` égaux au nom du service avec des underscores, et `DB_PASSWORD` en tant que référence de secret.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne de fin de rotation (rotation-complete), à une nouvelle version `ENABLED` et à la version précédente `DISABLED` (conservée pour le retour arrière). Le point d'entrée de Memos intègre le mot de passe dans `MEMOS_DSN` une seule fois, au démarrage, forcez donc une nouvelle instance (appliquez une mise à jour **Update** avec un changement inoffensif tel que `environment_variables = { ROTATION_CHECK = "1" }`), puis connectez-vous et ouvrez vos notes — les lister permet d'interroger la base de données — et vérifiez le journal des révisions à la recherche d'erreurs d'authentification :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 \
  | grep -i -E "password authentication|failed to connect|error"
```

La rotation s'exécute également selon sa propre programmation : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` provoque des échecs de connexion s'il est modifié sur un déploiement en cours.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données détient toujours l'ancien mot de passe. Réparez la situation en réexécutant le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour changer les mots de passe.
- **Ne définissez pas `database_type = "NONE"`.** Le point d'entrée construit toujours un `MEMOS_DSN` PostgreSQL et le job `db-init` utilise `psql` ; sans base de données, Memos n'a nulle part où conserver ses notes.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à un défaut TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter vos propres traitements aux côtés de Memos — des jobs uniques, un job planifié et un service Cloud Run
> complémentaire — sans perdre les jobs essentiels `db-init` et `create-admin` du module.

**Ce que vous allez faire :** enchaîner un job après les jobs d'init par défaut · ajouter un job planifié qui
vérifie les réponses Memos · déployer un service complémentaire et voir son URL injectée.
**Durée :** 30 à 40 min · **Coût :** faible (un service supplémentaire, mise à l'échelle à zéro) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Memos initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées sous forme de jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste de services Cloud Run supplémentaires déployés aux côtés de l'application principale. |

**Que sont les valeurs par défaut.** La configuration Memos fournit deux jobs, qui s'exécutent au premier déploiement et à chaque fois qu'un job ou son image change
(`execute_on_apply = true`) : `db-init` (`postgres:15-alpine`, exécutant son
`create-db-and-user.sh`) attend la base de données et crée le rôle et la base de données s'ils
manquent ; `create-admin` crée ensuite l'utilisateur `admin` si Memos n'a pas encore d'utilisateur. Il n'y a pas de job de migration : Memos crée et migre son schéma au démarrage. Les jobs que vous transmettez dans `initialization_jobs` s'exécutent en même temps que ceux-ci ; un job portant le même nom remplace celui intégré. Pour les éléments que vous ajoutez, la configuration Memos remplit par défaut tous les champs que vous omettez (1 vCPU / 512 Mio,
délai d'attente de 1 200 s, une nouvelle tentative, `execute_on_apply = false`).

La partie sidecar intégrée à la révision du lab Socle (`additional_containers`) n'est pas disponible
ici : ce wrapper ne transmet pas `additional_containers` (Annexe).

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  {
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
  },
]
cron_jobs = [{
  name = "memos-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/ && echo memos-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"            # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into Memos's container
}]
```

Un chemin relatif `script_path` se résout à côté du module socle, c'est pourquoi l'entrée
reprise commence par `../Memos_Common` ; il s'agit du même script que celui utilisé par défaut.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-memos-ping` et son déclencheur scheduler, ainsi que le service
complémentaire ; exécute `db-init` (idempotent) puis `lab-marker`. Le service principal reçoit une nouvelle révision
comportant `LAB_HELLO_URL`. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-memos-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"                              # expect 17 * * * *   ENABLED
gcloud scheduler jobs run "$SERVICE-memos-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-memos-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # memos-ok
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                     # the main service and the sibling
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 LAB_HELLO_URL
```

Attendu : les deux jobs d'init ont réussi, `lab-marker` après `db-init` ; le planificateur est `ENABLED` avec
votre cron et les logs d'exécution manuelle `memos-ok` ; un deuxième service existe ; et `LAB_HELLO_URL` contient
l'URL du service complémentaire. *L'ordre des jobs et le planificateur ont été vérifiés sur `Odoo_CloudRun` ; les paramètres fournis par l'appelant `additional_services`
ont été vérifiés sur `App_CloudRun` ; non réexécuté sur
Memos.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED` tandis que
  le job reste exécutable manuellement.
- Le trafic entrant du service complémentaire est limité à l'interne par défaut, donc `curl` depuis votre ordinateur portable renvoie une erreur 404
  de trafic entrant interne, tandis qu'un appelant à l'intérieur du VPC avec `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5)
  l'atteint.

#### Points de vigilance {#watch-out-for-11}

- Un job nommé `db-init` ou `create-admin` dans `initialization_jobs` **remplace** celui intégré. Un
  `db-init` qui ne crée pas le rôle de base de données empêche Memos de démarrer.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.
- Les jobs d'init contournent le point d'entrée de Memos ; un job utilisant l'image Memos ne se voit pas attribuer `MEMOS_DSN`.
- Une entrée `additional_services` hérite de `cpu_always_allocated` du service principal et fait l'objet
  d'une sonde HTTP sur `/` par défaut ; choisissez une image qui y répond.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

Le `db-init` par défaut du module revient (`create-admin` n'a jamais été remplacé) ; vos jobs, le déclencheur et le service complémentaire sont
supprimés, et le service principal obtient une révision sans `LAB_HELLO_URL`.

---

### Lab 14 — Observabilité & Santé (Group 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire et ajuster les sondes de Memos, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre
> propre alerte sur métrique.

**Ce que vous allez faire :** inspecter et ajuster les sondes en direct · voir quels champs de sonde ne sont pas utilisés · créer un
test de disponibilité sur `/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Memos expose /health pour les tests de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run transmise à Memos_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run transmise à Memos_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Quels champs de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent la révision : les deux
utilisent par défaut HTTP `GET /` (démarrage : 30 s de délai initial, toutes les 10 s, jusqu'à 30 échecs ; vivacité :
toutes les 30 s, 3 échecs). `startup_probe_config` et `health_check_config` ne sont **pas utilisés** — les
sondes de la configuration Memos ont la priorité. Ignorez le `/health` dans les exemples des descriptions :
la valeur par défaut fournie est `/`, qui a répondu par un code 200 littéral dans l'enregistrement du 10-09-2026.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "memos-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte en cas d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
puis déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10
est appliqué) ; une règle `$SERVICE-memos-request-volume`. Dans la console, **Monitoring → Uptime
checks** (Tests de disponibilité) montre que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est délibéré — un
  test ciblant un service avec mise à l'échelle à zéro indique soit qu'il est arrêté pendant qu'il dort, soit le maintient actif
  et le facture silencieusement comme toujours en marche.
- Modifiez `health_check_config` et constatez qu'aucun changement n'apparaît sur la révision — confirmant ainsi quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité sur `/healthz` : l'interface front-end de Cloud Run répond elle-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain — même si Memos possède sa
  propre `/healthz`.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 15 — Accès et réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** contrôler qui peut accéder au service et comment il se connecte à l'extérieur, et interpréter correctement les erreurs 404 de Cloud Run.

**Ce que vous allez faire :** restreindre l'accès entrant (ingress) au réseau interne et observer la page 404 correspondante · acheminer tout le trafic sortant (egress) par le VPC · épingler le réseau par son nom · découvrir les trois formes de 404.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans redéployer | Action |
|---|---|---|---|
| `network_name` | `""` | Oui | VPC à rattacher ; vide = découvrir le réseau `Services_GCP`. |

#### Étape 1 — Configurer {#step-1--configure-13}

Recherchez le réseau utilisé actuellement par le service, puis épinglez-le explicitement et restreignez l'accès entrant (ingress) :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
ingress_settings   = "internal"                  # no direct internet access
vpc_egress_setting = "ALL_TRAFFIC"               # all outbound traffic through the VPC
network_name       = "<services-gcp-network>"    # the network shown above, e.g. vpc-network-<tenant-prefix>
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update** (Mise à jour). Met à jour l'accès entrant (ingress) du service et crée une nouvelle révision pour la modification du trafic sortant (egress) / du réseau (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 404
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

Trois types d'erreurs 404 apparaissent comme une « 404 sans logs de conteneur » — seul le titre permet de les distinguer :

| Titre | Signification | Correctif |
|---|---|---|
| Réponse propre de Memos | La requête a atteint Memos | Vérifier le chemin |
| `Error 404 (Not Found)!!1` (page Google) | `run.invoker` manquant pour l'appelant, ou chemin géré par le front-end (`/healthz`) | Vérifier `gcloud run services get-iam-policy` ; éviter `/healthz` de l'extérieur |
| `404 Page not found` | L'accès entrant (ingress) a rejeté la requête (interne uniquement) | Émettre l'appel depuis l'intérieur du VPC ou assouplir `ingress_settings` |

#### Pour aller plus loin {#explore-further-13}

- Avec l'accès entrant `internal`, ajoutez le job planifié du Lab 13 pointant vers `$SERVICE_URL/` : depuis l'intérieur du VPC avec un trafic sortant (egress) `ALL_TRAFFIC`, il obtient un code 200.

#### Points de vigilance {#watch-out-for-13}

- `PRIVATE_RANGES_ONLY` envoie les appels vers des adresses *publiques* — y compris l'*URL* `run.app` d'un autre service — directement sur l'internet, en dehors du VPC. Les cibles internes uniquement les rejettent alors (Lab 13).
- `ALL_TRAFFIC` modifie l'adresse IP sortante de l'application pour utiliser l'adresse Cloud NAT du VPC.
- Épingler `network_name` à un réseau autre que `Services_GCP` désactive la découverte de la base de données partagée et du serveur NFS, et le plan échoue si l'application en a besoin — Memos a besoin des deux.

#### Rétablir {#revert-13}

```hcl
ingress_settings   = "all"
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
network_name       = ""
```

---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** observer précisément ce que le module transmet à l'application concernant Redis, et l'impact d'une définition de mot de passe.

**Ce que vous allez faire :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer les éléments ajoutés et supprimés.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable sans redéployer | Action |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active la configuration Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Memos ne requiert pas Redis ; laissez cette valeur à false sauf en cas d'intégration d'une instance Redis externe. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis a la valeur true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |

**Rôle des paramètres Redis dans ce module.** Memos n'utilise pas Redis, et son point d'entrée ne lit
jamais de variable Redis. `enable_redis = true` amène le socle à injecter `REDIS_HOST` (l'
`redis_host` que vous fournissez, ou l'adresse du serveur NFS partagé, qui héberge aussi Redis), `REDIS_PORT` et
`REDIS_URL` dans la révision, et c'est tout. `redis_auth` n'est **pas transmis** par ce wrapper
(Annexe) : sa modification n'a aucun effet.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (Mise à jour). Une nouvelle révision avec les variables Redis (~2 min). `enable_redis` n'est pas modifiable sans redéployer,
le formulaire émet donc un avertissement ; rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

Attendez-vous à ce que `REDIS_HOST` soit égal à `NFS_SERVER_IP` (car `redis_host` est vide), `REDIS_PORT = 6380` et
à un `REDIS_URL`. Memos se comporte exactement de la même manière qu'avant.

#### Points de vigilance {#watch-out-for-14}

- Définir `redis_auth` dans ce module ne crée pas de secret et ne supprime pas `REDIS_URL`, contrairement au
  lab du socle : la valeur n'atteint jamais le socle.
- `redis_port` décrit le serveur ; il ne le modifie pas.

#### Rétablir {#revert-14}

```hcl
enable_redis = false
redis_port   = "6379"
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer votre demande avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur doit disposer de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier requiert `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable sans redéployer | Action |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application des périmètres VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (ex. : ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs en mode détaillé pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable (Lab 10); VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (Mise à jour) (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply aboutit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-15}

- `vpc_sc_dry_run = false` lors d'une première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Task 3 — Opérer et maintenir le service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses réplicas** (chaque déploiement crée un réplica immuable ; le trafic bascule vers le plus récent et en bonne santé) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs d'entrée min/max d'instances et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et un nouveau réplica est déployé. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` s'exécutent également à chaque **Update** (Mettre à jour).

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée n'utilise généralement que des adresses IP internes, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service toujours actif (always-on) monopolise le quota CPU Cloud Run 24h/24 et 7j/7. Réduisez l'échelle avec `min_instance_count = 0` via **Update** (Mettre à jour) ; n'utilisez jamais `gcloud run services update --scaling=0`, ce qui fixe définitivement le service à zéro instance tout en continuant à comptabiliser `Ready`.

---

## Task 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Réplica non sain / le service ne répond pas :** inspectez le dernier réplica et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un `container_port` erroné ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche le réplica d'être prêt, tandis que le trafic reste sur le réplica précédent.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 15) — erreur 404 de l'application, erreur 404 de Google (absence de `run.invoker` ou d'un chemin géré par le frontal comme `/healthz`) ou erreur 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si votre `initialization_jobs` possède son propre `db-init`, c'est celui-ci qui s'exécute à la place du job intégré.
- **Service dépendant inaccessible (`404` depuis l'intérieur) :** les `additional_services` sont réservés à un usage interne et leur URL injectée est publique — configurez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 13).
- **Test de disponibilité échouant sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/` (Lab 14). Aucun test de disponibilité du tout : le service passe à l'échelle zéro.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un test d'écriture-redémarrage-lecture (Lab 11) — un montage sur le mauvais chemin a l'air correct mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour être effectives après l'apply (Lab 10).
- **L'échec du plan concerne IAP, la barrière de protection (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections s'activent avant toute modification (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour le journal du build en échec sous Cloud Build → History.
- **403 / Erreurs de permissions :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière de protection active, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota CPU Cloud Run régional est épuisé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités propres à certains réglages.

---

## Task 6 — Tout supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 5 | Un rôle supplémentaire accordé au compte `cloudrun-sa-…` **partagé** | `gcloud projects remove-iam-policy-binding` |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources du projet partagé ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket disparaissent avec lui) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless) du service — attendez 20 à 30 minutes et exécutez de nouveau **Delete** (Supprimer).

---

### Remarques spécifiques à Memos pour les tâches 3 à 6 {#memos-specific-notes-for-tasks-36}

- **Les pièces jointes se trouvent sur le partage NFS, et non dans la base de données.** Les sauvegardes `db-export` (Lab 7) concernent
  uniquement les notes et les utilisateurs ; les fichiers de pièces jointes résident sous `/var/opt/memos` sur le
  serveur NFS `Services_GCP`. Sauvegardez-les séparément si elles sont importantes, et ne désactivez
  jamais `enable_nfs` (Lab 11).
- **Une pièce joint corrompue après un redémarrage** signifie que le fichier a été écrit ailleurs
  sur le partage. Confirmez que la révision monte le système NFS à `/var/opt/memos` (Lab 11, étape 3) ; la
  ligne de base de données qui survit alors que le fichier a disparu est précisément le symptôme
  qu'a résolu le cycle du 10-09-2026.
- **Mise à niveau de Memos.** Épinglez `application_version` à un tag de version de Memos (Lab 3) ; Memos migre
  son schéma au premier démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde —
  l'annulation (rollback) de la révision n'annule pas une migration.
- **La révision ne devient jamais prête (ready).** Lisez les journaux de la révision pour y trouver
  la bannière du point d'entrée (`Starting Memos…`, `DB host`, `DB name`, `DB user`). Un `DB host` qui n'est pas
  `/cloudsql/…` signifie que le socket n'est pas monté (`enable_cloudsql_volume`) ; une erreur d'authentification
  suite à un changement de longueur de mot de passe nécessite de réexécuter `$SERVICE-db-create` (tâche 3,
  étape 5). Un échec de build qui mentionne un tag manquant signifie que `application_version` n'est pas un
  tag Memos publié.
- **Qui est l'administrateur ?** L'utilisateur `admin`, créé par le job `create-admin`. Sur un site
  comportant déjà des utilisateurs, le job ne change rien : le tout premier compte enregistré est
  l'administrateur, vérifiez donc la liste des utilisateurs pour y repérer les comptes que vous
  ne connaissez pas.
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de
  passe. Le déploiement ne modifie jamais un compte existant, et le secret ne suit pas le mot de
  passe que vous choisissez dans Memos.
- **Suppression (tear-down).** La suppression du déploiement supprime la base de données Memos.
  Les fichiers de pièces jointes se trouvent sur le serveur NFS partagé, qui appartient à `Services_GCP` ;
  copiez tout ce que vous souhaitez conserver avant de procéder à la suppression.

## Annexe — Variables de câblage de la plateforme pour le groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées dans le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. À ne modifier que pour personnaliser le module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Table explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) afin de déterminer les bascules create_* de Services_GCP qui doivent être activées lors de l'auto-approvisionnement ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. Les paramètres create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; basculer vers Cloud Memorystore / Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | voir `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est à true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit listé publiquement dans le catalogue ; false le réserve aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose le déploiement du module Services_GCP avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan (plan time) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs chargés de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants du runner. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole autre que HTTP/loopback que la communication de service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte à l'adresse 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) au chemin nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. **Non transmis par ce wrapper**, sa définition n'a donc aucun effet ici (Lab 13). |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (optionnel `cpu_request`, `mem_request`). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer rapidement l'apply au lieu de se bloquer jusqu'à expiration du délai global du build. Réglez cette valeur au moins sur les durées de délai d'attente de la tâche du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans Secret Manager. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR de sous-réseau primaire du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle (foundation) `Services_GCP`, ce lab ne modifie donc pas ce paramètre. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification (AUTH) activée, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce qu'injecte le socle (Foundation) : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Memos avec son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Application Identity | Épingler `application_version` et tracer la nouvelle image et révision produites |
| Lab 4 — Runtime & Scaling | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid, comprendre pourquoi Memos conserve un CPU basé sur les requêtes, et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôler qui peut accéder à l'URL `run.app`, placer une authentification Google devant Memos et accorder un rôle supplémentaire au compte d'exécution |
| Lab 6 — Environment Variables & Secrets | Injecter des variables d'environnement en clair et depuis Secret Manager, observer le déplacement automatique d'une variable nommée d'après un secret vers Secret Manager, et attribuer des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et découvrir ce qu'une sauvegarde de base de données ne contient pas |
| Lab 8 — CI/CD & GitHub Integration | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Stocker des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données Memos |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Memos, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Découvrir où Memos conserve les pièces jointes téléchargées, prouver qu'elles survivent à une nouvelle révision et ajouter un bucket avec un montage GCS Fuse |
| Lab 12 — Database Backend | Trouver la base de données et les identifiants de Memos, identifier les paramètres qui les nomment réellement, et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Ajouter votre propre job d'initialisation enchaîné, un job planifié qui vérifie les réponses de Memos, et un service Cloud Run compagnon dont l'URL est injectée |
| Lab 14 — Observability & Health | Lire les sondes HTTP de Memos sur `/`, créer un test de disponibilité et une règle d'alerte personnalisée |
| Lab 15 — Access & Networking | Restreindre le trafic entrant, acheminer tout le trafic sortant par le VPC et différencier les trois types d'erreurs 404 de Cloud Run |
| Lab 16 — Redis Cache | Voir quelles variables Redis le module injecte (Memos n'en lit aucune) et constater que `redis_auth` n'est pas transmis |
| Lab 22 — VPC Service Controls & Audit Logging | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
