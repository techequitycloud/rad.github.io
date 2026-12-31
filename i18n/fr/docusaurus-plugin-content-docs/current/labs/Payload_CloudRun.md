---
title: "Payload CMS sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Payload CMS sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

# Payload sur Cloud Run — Guide de lab {#payload-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Payload_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 40 à 50 minutes, la plus grande partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 6 à 7 heures.

Payload est un CMS headless open source natif TypeScript : les types de contenu sont définis dans le code, et Payload propose une interface d'administration ainsi que des API REST et GraphQL par-dessus. Contrairement à la plupart des modules de ce catalogue, il n'existe pas d'image Payload en amont à exécuter. La configuration partagée de l'application Payload intègre une petite application Payload 3 de première partie (un starter vierge avec deux collections, **Users** et **Media**, sur Next.js et l'adaptateur PostgreSQL) et la compile dans une image personnalisée sur une base `node:22.17.0-alpine` fixe. Le module **Payload on Cloud Run** déploie cette image en tant que service Cloud Run v2 (gen2) écoutant sur le port 3000, adossé à Cloud SQL pour PostgreSQL 15 via le socket Unix Cloud SQL. Il s'agit d'un wrapper léger. Les éléments spécifiques à Payload sont : un script de démarrage qui construit le `DATABASE_URL` de Payload à partir des variables `DB_*` de la plateforme ; deux jobs d'initialisation, `db-init` (crée le rôle et la base de données) et `payload-migrate` (applique le schéma avec `payload
migrate`, car Payload ne crée pas les tables au démarrage en production, puis crée le premier administrateur) ; et deux secrets générés, `PAYLOAD_SECRET`, qui signe les sessions de Payload, et le premier mot de passe de `admin@example.com`. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

**Les médias importés sont conservés dans un bucket.** La collection **Media** du starter écrit les fichiers dans `/app/media`. Le module crée le bucket `gcs-<application_name><prefix>-media` et l'y monte par défaut, de sorte que les fichiers survivent à une nouvelle révision et à un cycle de mise à l'échelle à zéro. Vos propres `gcs_volumes` y sont ajoutés. Sur un site déployé avant ce changement, les fichiers déjà importés se trouvent à l'intérieur du conteneur et sont perdus lorsque la mise à jour le remplace : téléchargez-les au préalable. Le Lab 11 présente le point de montage et la méthode pour prouver qu'un fichier persiste.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de contenu de Payload. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris en vous connectant en tant qu'administrateur. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Payload avec les valeurs par défaut, vous connecter en tant qu'administrateur et identifier chaque ressource créée | 30 à 40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Payload avec son propre compte de service au lieu de celui partagé par le tenant | 20 à 25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, et observer ce que `application_version` modifie ou non dans ce module | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, supprimer les démarrages à froid (cold starts), limiter le service à une seule instance et répartir le trafic entre les révisions | 30 à 40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer l'authentification Google en amont de Payload | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés et annotations au service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration | 20 à 30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40 min et plus (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20 à 30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Payload derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Examiner le bucket et le montage GCS Fuse qui conservent les médias de Payload, et prouver qu'un fichier importé survit à une nouvelle révision | 25 min | Faible | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Payload, identifier les paramètres qui les définissent réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30 à 40 min | Faible | Aucune |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Étendre la chaîne de jobs d'initialisation sans perdre `db-init` et `payload-migrate`, planifier un job cron et déployer un service frère | 25 à 30 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Payload, créer un test de disponibilité (uptime check) et ajouter une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Constater que Payload n'utilise pas le Redis configuré par ce groupe, et identifier ce qui est encore requis pour l'activer | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée, tenter d'appliquer un périmètre VPC-SC et vérifier s'il a réellement été créé | 20 à 30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Payload depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver l'effet de chaque modification en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Identifier les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même en premier — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de champs (et, dans un projet créé pour vous par RAD, guère plus que le nom du tenant et la région). Tous les autres champs — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiés ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les champs indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les snippets HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms des variables.
- **Sécurité des mises à jour.** Les champs marqués comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au stade du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérification par lecture de l'objet déployé.** Un apply réussi au vert prouve seulement que Terraform a terminé. Chaque étape de *Verify* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement mais n'avaient eu aucun effet ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais dans le formulaire** — elles sont définies par la plateforme ou par un module wrapper. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Payload CMS (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme construit l'image Payload dans Cloud Build (un build de production Next.js complet), crée le mot de passe de la base de données, `PAYLOAD_SECRET` et le premier mot de passe administrateur, exécute le job `db-init` puis le job `payload-migrate`, et démarre le service. La sonde de démarrage (startup probe) accorde jusqu'à environ 12 minutes pour la première révision. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la construction de l'image dominent ; Cloud SQL est ignoré lorsque `Services_GCP` fournit déjà la base de données).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~payload" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 2 GiB, mise à l'échelle à zéro (`min_instance_count = 0`), jusqu'à trois instances, facturation du CPU basée sur les requêtes, sondes de démarrage HTTP et de vivacité sur `/admin`, socket Cloud SQL monté sur `/cloudsql` (Payload s'y connecte), aucun montage NFS (`enable_nfs = false`), `enable_redis = true` (Payload ne l'utilise pas ; Lab 21), et un bucket d'application, `gcs-$SERVICE-media`, monté sur `/app/media` pour les médias téléversés (Lab 11), en plus du bucket de sauvegardes du socle.

**Le paramètre par défaut `enable_redis = true` nécessite un hôte Redis cible.** Lorsque `redis_host` est vide, le socle utilise le Redis présent sur le serveur NFS partagé de `Services_GCP`. Dans un projet dépourvu d'un tel serveur et sans `redis_host`, le plan échoue en affichant un message en ce sens (Lab 21).

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) — la limite est fixée par la limite de 30 caractères des ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée en secours lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Payload est actif :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/admin"     # expect 200
   ```

   `/admin` est l'URL appelée par les deux sondes ; l'enregistrement du 2026-09-11 a mesuré un code 200 à cet endroit. La première requête après une période d'inactivité entraîne l'attente d'un démarrage à froid (cold start).

2. Lisez la configuration de démarrage transmise à Payload :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_IP','DB_NAME','DB_USER','DB_PASSWORD','PAYLOAD_SECRET','REDIS_HOST','DATABASE_URL')})"
   ```

   Attendu : `DB_HOST` est le répertoire de sockets Cloud SQL `/cloudsql/<project>:<region>:<instance>` ; `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (et non `payload`) ; `DB_PASSWORD` et `PAYLOAD_SECRET` sont des références de secrets ; `REDIS_HOST` est présent mais inutilisé. `DATABASE_URL` ne figure pas dans la révision : le script de démarrage le construit au démarrage du conteneur, sous la forme de socket `postgres://<user>:<password>@/<db>?host=/cloudsql/…`.

3. Lisez la chaîne des jobs d'initialisation :

   ```bash
   for J in db-init payload-migrate; do
     gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
       --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
   done
   gcloud logging read "resource.labels.job_name=\"$SERVICE-payload-migrate\"" --project="$PROJECT" \
     --limit=30 --format="value(textPayload)"
   ```

   Les deux doivent avoir réussi, `payload-migrate` après `db-init`. Si l'un d'eux échoue, l'apply échoue également et le service n'est ni créé ni mis à jour. Le log du job indique la raison de l'échec.

4. **Connectez-vous en tant qu'administrateur.** Après les migrations, le job `payload-migrate` crée l'administrateur `admin@example.com` avec un mot de passe généré, avant la création du service. Les sorties (**Outputs**) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL/admin` dans un navigateur et connectez-vous avec ce mot de passe. Vous pourrez ensuite le modifier dans Payload.

5. Découvrez ce que la baseline a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~payload" --format="value(name)"
   # the DB password plus …-payload-secret and …-payload-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # gcs-$SERVICE-backups and gcs-$SERVICE-media
   ```

   **Ne remplacez pas `PAYLOAD_SECRET`** à la légère : il signe les sessions et les tokens de Payload ; une nouvelle valeur déconnectera tous les utilisateurs.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter
> Payload avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
attribué qu'au niveau de l'**organisation** (ou du dossier) ; un propriétaire de projet (Owner) ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés comme destinataires des alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "sales" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de compte sur un déploiement en cours peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM (deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes pouvant toujours accéder aux ressources protégées de cette application lorsque fence_enabled est actif : la personne qui effectue le déploiement et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "finance" } # lowercase keys/values
dedicated_service_account_id = "payload-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: payload-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~payload-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Payload still starts under the new identity (secrets and database reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/admin"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le
  compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié
  est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour observer l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`,
  le plan sonde d'abord les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est
  absent, il **échoue au moment du plan** avec un message nommant l'autorisation manquante, avant
  qu'une quelconque ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux
  ressources de l'application et une règle de refus (deny policy) qui bloque tous les principals à l'exception du compte dédié et de
  `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération
  pendant une période creuse. Le vider ramène Payload sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` constituent de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié
est supprimé lors du apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier la manière dont Payload est nommé sur la plateforme, et comprendre ce qu'un changement de version implique ou non dans ce module.

**Vous allez :** modifier le nom d'affichage et la description puis les relire · modifier
`application_version` et constater que cela réétiquette l'image sans modifier Payload · confirmer quel
nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"payload"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (ex. : 'payload', 'payload-prod') |
| `display_name` | `"Payload CMS"` | Yes | Nom convivial de l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (ex. : 'Payload CMS', 'Payload Production') |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. (ex. : 'Payload CMS - CMS headless natif TypeScript') |
| `application_version` | `"latest"` | Yes | Étiquette de version appliquée à l'image conteneur et utilisée pour le suivi des déploiements. Utilisez 'latest' pour la dernière version stable ou épinglez une version spécifique. (ex. : 'latest', '0.50.0') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `display_name` devient le nom du tableau de bord Cloud Monitoring du déploiement, et
  `description` la description du service Cloud Run.
- `application_version` devient l'**étiquette (tag)** de l'image et la variable `APP_VERSION`, et toute modification
  déclenche un build et une nouvelle révision. Il ne **s'agit pas** du moyen de choisir une version de Payload : l'image est
  construite à partir de la source de la configuration Payload elle-même, dont le fichier `package.json` épingle Payload `3.86.0`
  et Next.js `16.2.6`, sur une base fixe `node:22.17.0-alpine`. L'exemple de description
  `'0.50.0'` n'est pas une version de Payload. Pour changer de version de Payload, vous devez modifier cette source, et non ce champ.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Payload (lab)"                  # free text, safe to change any time
description         = "Payload lab walkthrough"
application_version = "lab-1"                          # any tag; forces a rebuild
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Un build s'exécute, les jobs d'initialisation se relancent et une nouvelle révision se
déploie ; la description du service et le nom du tableau de bord sont mis à jour sur place. Environ 10 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …:lab-1 (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/admin"        # still 200
```

Le tableau de bord se trouve dans **Monitoring → Dashboards** sous votre nom d'affichage. L'interface d'administration et votre
contenu restent inchangés : la même source a été compilée sous une nouvelle étiquette.

#### Pour aller plus loin {#explore-further-1}

- Comparez les journaux de build de deux étiquettes : l'étape `FROM node:22.17.0-alpine` et la version de
  `payload` installée sont identiques.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le
  formulaire n'émet aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; un changement crée un nouveau service,
  une nouvelle base de données et de nouveaux secrets, tout en rendant les anciens orphelins.
- Une nouvelle révision conserve les médias téléversés : `/app/media` correspond au bucket monté (Lab 11).

#### Rétablir {#revert-1}

```hcl
display_name        = "Payload CMS"
description         = "<the module default; see variables.tf>"
application_version = "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Payload, supprimer les démarrages à froid, limiter le service à une
> seule instance et déployer en toute sécurité avec la répartition du trafic.

**Vous allez :** augmenter le vCPU · garder une instance au chaud · limiter le service à une instance · étiqueter et répartir le trafic entre les révisions.
**Temps :** 30–40 min · **Coût :** oui — `min_instance_count = 1` facture une instance inactive 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run est déployé. Définissez sur false pour provisionner l'infrastructure de support sans déployer le conteneur Payload. |
| `cpu_limit` | `"1000m"` | Oui | Limite de vCPU allouée à chaque instance de conteneur. Payload nécessite au moins 1 vCPU ; 2 vCPUs recommandés pour la production. (par ex., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Payload (Next.js) a besoin d'une marge pour le serveur autonome optimisé pour le build, ainsi que pour le job d'initialisation payload-migrate (qui s'exécute sur l'ensemble de node_modules + le code source TS, et non sur le runtime allégé). (par ex., '2Gi', '4Gi') |
| `cpu_always_allocated` | `false` | Oui | Si défini sur true, le vCPU est alloué en permanence (cpu_idle=false, facturation basée sur les instances). Par défaut à false (facturation basée sur les requêtes) : ce service Cloud Run exécute UNIQUEMENT le serveur de Payload (node dist/main) — aucun processus de worker de file d'attente n'est déployé et l'enregistrement des crons est désactivé — il s'agit donc d'un fonctionnement pur requête/réponse sans traitement d'arrière-plan en cours d'exécution à limiter. Ne définissez sur true que si vous déployez un worker Payload dans ce conteneur ou exécutez d'autres jobs d'arrière-plan (automatisations, synchronisations planifiées) qui doivent s'exécuter sans requête entrante. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie en permanence. Définissez sur 0 pour un scale-to-zero ou sur 1+ pour éliminer les démarrages à froid. (par ex., 1) |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. (par ex., 3) |
| `container_port` | `3000` | Oui | Port TCP sur lequel l'application Payload écoute à l'intérieur du conteneur. Défini par défaut à 3000. (par ex., 3000) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour une meilleure prise en charge réseau. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant qu'un délai d'attente 504 ne soit renvoyé. Plage valide : 0–3600. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy dans le service Cloud Run pour des connexions sécurisées par socket Unix vers Cloud SQL. Ne désactivez que si vous vous connectez via TCP avec une IP directe. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `container_image_source` | `"custom"` | **Non** | Détermine la provenance de l'image du conteneur. Utilisez 'custom' pour compiler à partir du Dockerfile inclus via Cloud Build (par défaut), ou 'prebuilt' pour déployer directement une image existante depuis un registre. |
| `container_image` | `""` | Oui | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Payload par défaut compilée par le module. À surcharger lors du déploiement d'une image personnalisée ou pré-mise en miroir. (par ex., 'us-docker.pkg.dev/my-project/my-repo/payload:0.50.0') |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build et les arguments de build. Définissez enabled = false pour ignorer l'étape de build. |
| `max_revisions_to_retain` | `7` | Oui | Les anciennes révisions au-delà de celle-ci sont purgées après chaque apply (0 = ne jamais purger). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. (par ex., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource du service Cloud Run. (par ex., &#123; category = "crm", tier = "frontend" }) |
| `traffic_split` | `[]` | Oui | Allocation du trafic entre les révisions Cloud Run. La somme de toutes les entrées doit être égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers où le socket Unix Cloud SQL Auth Proxy est monté. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (par ex., '/cloudsql') |

**Notes spécifiques au module.** `cpu_limit`, `memory_limit`, `min_instance_count` et
`max_instance_count` atteignent le service via la configuration de Payload. Le serveur écoute sur
le port 3000, donc `container_port` doit rester `3000`. Conservez `container_image_source = "custom"` : il n'y a pas
d'image Payload en amont, et une image `prebuilt` s'exécuterait également sans le script de démarrage qui
construit `DATABASE_URL`. `container_build_config` surcharge la manière dont le propre répertoire
`scripts/` de la configuration de Payload est construit ; ne le modifiez pas à moins de compiler votre propre code Payload.
`max_revisions_to_retain` purge les anciennes révisions après chaque apply réussi.

**`cpu_always_allocated` peut rester désactivé.** Le conteneur exécute un seul processus, `node server.js` (le
serveur autonome Next.js qui héberge Payload) ; la configuration de démarrage ne configure aucune file d'attente de jobs Payload ni
de tâches planifiées, donc rien ne nécessite de vCPU entre les requêtes. La description de la variable indique que le
serveur est `node dist/main` et mentionne l'enregistrement des crons et les workers de file d'attente ; ce texte ne
correspond pas à cette image.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"    # 2 vCPUs, the description's production recommendation
min_instance_count = 1          # no cold starts
max_instance_count = 1          # cap the service at one instance
traffic_split      = []
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui utilise le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/admin"
```

Attendu : `cpu: 2000m`, `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, et aucun démarrage à froid sur
la première requête après une longue période d'inactivité.

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur
  la précédente :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
  Les deux révisions partagent la même base de données, un canary doit donc être compatible au niveau du schéma avec la version stable.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **Plus d'une instance ne sépare plus les médias.** Chaque instance monte le même bucket
  sur `/app/media` (Lab 11), donc `max_instance_count = 1` n'est pas nécessaire pour les médias. Cela découle
  du code ; un téléversement effectué via une instance et lu via une autre n'a pas été mesuré.
- `min_instance_count = 1` facture une instance inactive ; avec `cpu_always_allocated = false`, elle est facturée
  au tarif d'inactivité entre les requêtes.
- `memory_limit` doit rester supérieur ou égal à 512Mi (la limite minimale de Cloud Run gen2) ; la recommandation propre au module
  est de 2Gi.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité (uptime check) du Lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_limit          = "1000m"
min_instance_count = 0
max_instance_count = 3
traffic_split      = []
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler les réseaux pouvant atteindre l'URL `run.app` de Payload et exiger une
> connexion Google avant que quiconque n'accède à l'interface d'administration de Payload.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou
appliquer) l'IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration
externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la
Cloud Console (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour autoriser le trafic internet public, 'internal' pour un accès VPC uniquement. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le réseau VPC. Utilisez 'ALL_TRAFFIC' pour acheminer tout l'egress via le VPC, ou 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918 uniquement. |
| `enable_iap` | `false` | **Non** | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Payload. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels autorisés via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe nécessaire) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/admin" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/admin` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/admin"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à Payload.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateur, ou dans un projet sans
  écran de consentement. Le plan échoue avant toute modification. C'est voulu : activer l'IAP
  retire l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Payload joignable par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Payload (par exemple, webhooks ou
  e-mails ajoutés par vos soins) via Cloud NAT. Vérifiez que le service répond toujours 200. Cloud SQL est atteint
  via son socket dans les deux modes.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  page `Error 404 (Not Found)!!1` de Google = permission invoker manquante ; 404 propre à Payload =
  chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du lab 10.
- L'IAP ajoute une connexion Google en amont de Payload ; Payload demande toujours sa propre connexion en arrière-plan.
  Lorsque l'IAP est activé, personne hors de votre liste ne peut atteindre le formulaire de connexion. Les clients API doivent
  également franchir l'IAP.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP restaure la liaison invoker publique.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · voir une variable en clair nommée comme un identifiant être convertie en secret · ajouter une annotation personnalisée et des labels au service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration de Payload telle que SERVER_URL ou STORAGE_TYPE. Pour les valeurs sensibles, utilisez secret_environment_variables à la place. (ex. : &#123; SERVER_URL = "https://crm.example.com", STORAGE_TYPE = "local" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (ex. : &#123; SMTP_PASSWORD = "payload-smtp-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée non vide de `environment_variables` dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte sous forme de secret du même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0 à 300. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Définissez sur null pour désactiver les notifications de rotation. (ex. : '2592000s' pour 30 jours) |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation de mot de passe de base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation de mot de passe avant de redémarrer le service Cloud Run. (ex. : 90) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui respecte les règles d'organisation limitant l'emplacement) :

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

Payload ignore les variables `LAB_*` et `API_KEY` ; elles servent uniquement à illustrer le mécanisme. L'application de démarrage
ne lit que `PAYLOAD_SECRET` et `DATABASE_URL` ; les paramètres que vous ajoutez à votre propre code
Payload (par exemple, la clé API d'un fournisseur d'e-mails) vont dans ces mêmes deux maps.

**`enable_auto_password_rotation` et `rotation_propagation_delay_sec`** figurent dans ce groupe sur le formulaire
de ce module, mais elles pilotent la rotation du mot de passe de la base de données détaillée de bout en bout dans le lab 12 ;
laissez-les de côté ici et utilisez le lab 12.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` pour `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (lab 12), rien ne subit de rotation.
- N'incluez pas `PAYLOAD_SECRET` dans ces maps : le module l'injecte déjà à partir de son propre secret,
  et une valeur différente déconnecte tous les utilisateurs (tâche 2). Ne définissez pas non plus `DATABASE_URL` : le
  script de démarrage ne le construit que lorsqu'il est vide.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le calendrier et la durée de conservation des sauvegardes · exécuter une sauvegarde à la demande et retrouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les jobs automatisés de sauvegarde de base de données. Laisser vide pour désactiver (par ex. « 0 2 * * * » pour une exécution quotidienne à 02:00 UTC). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde (par ex. 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de base de données lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source du fichier de sauvegarde. Utilisez « gcs » pour Cloud Storage ou « gdrive » pour Google Drive. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (par ex. « backup.sql », « 2024-01-15-dump.sql.gz »). |

#### Étape 1 — Configurer {#step-1--configure-5}

**`backup_uri` n'est pas utilisé.** L'import lit le fichier nommé dans `backup_file` sur le formulaire (par défaut `backup.sql`)
provenant de `gs://gcs-$SERVICE-backups/` ; rien ne prépare ce fichier pour Payload, vous devez donc d'abord télécharger
votre dump sous ce nom (voir *Pour aller plus loin*).

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de conservation du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/`
après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime
les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans
le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue depuis le code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Les migrations de Payload s'exécutent uniquement dans le job d'initialisation `payload-migrate`, et non au démarrage du service.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'interrompt avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- Un dump restauré dans un déploiement différent conserve ses utilisateurs et mots de passe, mais les sessions
  signées avec le `PAYLOAD_SECRET` de l'ancien déploiement ne sont pas valides ici ; les utilisateurs doivent se reconnecter.
- Activer `enable_backup_import` sans avoir préalablement téléchargé `backup.sql` génère un job d'import
  sans fichier à lire.
- La sauvegarde couvre uniquement PostgreSQL. Les fichiers multimédias téléversés se trouvent dans le bucket multimédia (Lab 11), et non
  dans l'archive de sauvegarde. Copiez-les séparément si vous en avez besoin :
  `gcloud storage cp -r "gs://gcs-$SERVICE-media" .`

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances · observer une protection au moment du plan sur les boutons Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40 min ou plus (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build qui compile et déploie automatiquement l'application lorsqu'un code est poussé sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build (par ex. « 87654321 »). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Contrôle quelles branches et quels chemins de fichiers activent le build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait passer le pipeline CI/CD à un pipeline managé Google Cloud Deploy avec des étapes de promotion définies. Nécessite que enable_cicd_trigger soit à true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez « ALWAYS_ALLOW » (par défaut) pour la configuration initiale, « REQUIRE_ATTESTATION » pour imposer des images signées, ou « ALWAYS_DENY » pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est à true. |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Binary Authorization is set on the service (and on any additional_services sibling)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# expect run.googleapis.com/binary-authorization: default

# The project policy and its evaluation mode
gcloud container binauthz policy export --project="$PROJECT"
gcloud container binauthz attestors list --project="$PROJECT"
```

Si vous avez configuré CI/CD :

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Protections (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services de l'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image comme le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Payload dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket pour les
scripts. Le bucket propre de Payload sert aux médias importés, ce lab utilise donc le
bucket `gcs-$SERVICE-backups` du socle, qui existe toujours, sous son propre préfixe `sqlscripts/`.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter. Requin lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière flagrante.
Ils utilisent leur propre table et ne touchent pas aux tables de Payload :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                     # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job `$SERVICE-custom-sql` (~2 à 3 min) ; l'apply échoue si un
script échoue.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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
- Ne modifiez pas les tables propres de Payload de cette façon : ses migrations (le job `payload-migrate`) gèrent ce
  schéma.
- Conservez les scripts sous leur propre préfixe, à l'écart des sauvegardes dans `backups/`. Rien ne les supprime : le job de sauvegarde (Lab 7) ne supprime que ses propres anciennes archives.
- `use_root = true` exécute du SQL arbitraire avec des privilèges étendus à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket et le chemin ; faites un apply. Supprimez les
fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste
dans la base de données ; supprimez-la depuis Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Payload derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · joindre
Payload sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Temps :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. Lorsqu'elle est activée, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner les restrictions réseau pour l'accès administratif (par ex., ['203.0.113.0/24']). |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le DNS doit être configuré avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez à 0 pour désactiver (par ex., 7). |
| `delete_untagged_images` | `true` | Oui | Lorsqu'à true, supprime automatiquement les images de conteneur sans tag du dépôt Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec le socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en conditions réelles : configurer 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez à 0 pour désactiver la suppression basée sur l'âge (par ex., 30). REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec le socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en conditions réelles : configurer 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes
supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Payload through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/admin"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/admin?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/admin?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/admin"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, et les deux
URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `payload.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["payload.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/admin" | grep -i location`.
- Vérifiez les accès au CDN sur un asset statique (prenez un chemin `/_next/static/…` dans le code source de la page
  `https://$LB_HOST/admin`) avec `curl -sI "https://$LB_HOST/<asset-path>" | grep -i -E "age|cache"`
  lors de requêtes répétées ; les réponses de l'API sont dynamiques.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, ouvrez Payload via le nom d'hôte de l'équilibreur de charge ; l'URL `run.app` est
  fermée. Payload ne définit aucun `serverURL` et construit ses liens à partir de la requête, l'interface d'administration est donc censée fonctionner sur le nouvel hôte ; la connexion via l'équilibreur de charge ne faisait pas partie du
  test de référence sur ce module.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** découvrir le bucket et le point de montage GCS Fuse qui hébergent les médias de Payload, et prouver qu'un fichier importé survit à une nouvelle révision.

**Vous allez :** lire le bucket par défaut et le point de montage · importer un fichier et trouver l'objet · forcer une nouvelle révision et relire le fichier.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). Non requis pour Payload CMS ; inclus pour la compatibilité avec la plateforme. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et accorde l'identité de service AR le rôle d'encrypteur/décrypteur. |

**Où Payload stocke ses données.** Les utilisateurs et les lignes de contenu se trouvent dans PostgreSQL. Les fichiers multimédias importés vont dans `/app/media`. La collection **Media** du modèle de départ n'a pas d'adaptateur de stockage, donc la configuration de Payload ajoute un bucket, `gcs-$SERVICE-media`, et le monte sur `/app/media` avec GCS Fuse.
Les deux sont présents avec `storage_buckets = []` et `gcs_volumes = []`. Sans le point de montage, les fichiers restent à l'intérieur du conteneur : le cycle du 2026-09-11 a mesuré que sur la variante GKE, après le remplacement du pod, la ligne **Media** était toujours répertoriée mais son fichier renvoyait **HTTP 500**.
`enable_gcs_storage` (Annexe) n'est pas transmis et n'a aucun effet. `enable_nfs` est désactivé ; Payload n'a besoin de rien venant de NFS.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = []   # the default: the module adds the "media" bucket itself
gcs_volumes     = []   # the default: the module mounts that bucket at /app/media
```

Il n'y a rien à configurer. Les volumes que vous ajoutez à `gcs_volumes` sont montés à côté du point de montage par défaut.

#### Étape 2 — Appliquer {#step-2--apply-9}

Sur un déploiement effectué avec cette version du module, il n'y a rien à appliquer : le bucket et le point de montage font partie du socle. Sur un site déployé avant cette modification, téléchargez d'abord tous les fichiers déjà importés (UI d'administration → **Media**, ou `$SERVICE_URL/api/media/file/<filename>`) : ces fichiers se trouvent à l'intérieur du conteneur, la mise à jour le remplace, et rien ne les copie vers le bucket.
Cliquez ensuite sur **Update**. Cela crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le point de montage.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Testé sur ce module le 25 décembre 2026 :* avec l'ancien code, le fichier avait disparu après un redémarrage ; avec le nouveau code, il était toujours présent, identique, après un redémarrage et après un deuxième apply. Les commandes ci-dessous constituent une façon de le vérifier.

```bash
# 1. The mount and the bucket
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /app/media, plus /cloudsql
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(name,location)"

# 2. Upload a file in the admin UI (Media), then find the object and keep a copy
gcloud storage ls "gs://gcs-$SERVICE-media/"
# expect the file you uploaded
curl -s -o before.bin -w "%{http_code}\n" "$SERVICE_URL/api/media/file/<filename>"   # expect 200

# 3. Force a new revision, then read the file again
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s -o after.bin -w "%{http_code}\n" "$SERVICE_URL/api/media/file/<filename>"    # expect 200
cmp before.bin after.bin && echo "identical"
```

Résultat attendu : l'objet est dans le bucket, le fichier renvoie `200` avant et après la nouvelle révision, et les deux copies sont identiques.

#### Pour aller plus loin {#explore-further-9}

- **Ajouter un deuxième point de montage.** Définissez `storage_buckets = [{ name_suffix = "assets" }]` et `gcs_volumes = [{ name = "assets", bucket_name = "", mount_path = "/mnt/gcs-assets", readonly = false }]`.
  Votre volume est ajouté ; le bucket multimédia reste monté sur `/app/media` (vérifié dans un plan, pas sur un site en cours d'exécution).
  Relisez les deux avec la première commande de l'étape 3. Rétablissez l'état avec les deux listes vides ; `gcs-$SERVICE-assets` est alors supprimé avec son contenu.
- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Le point de montage par défaut n'est omis que si un autre élément se trouve sur `/app/media` :** l'une de vos entrées `gcs_volumes` (même chemin) ou le disque partagé (`enable_nfs` avec `nfs_mount_path` à ce chemin). Les imports vont alors vers ce point de montage (vérifié dans un plan, pas sur un site en cours d'exécution).
- **Les fichiers importés avant la mise à jour ne sont pas copiés.** Sur un site déployé avant cette modification, ils se trouvent à l'intérieur du conteneur et sont perdus lorsque la mise à jour le remplace. Téléchargez-les au préalable (Étape 2).
- La sauvegarde (Lab 7) ne couvre que PostgreSQL. Les médias sont dans le bucket, pas dans l'archive de sauvegarde.
- `gcs-$SERVICE-media` est supprimé avec le déploiement, ainsi que son contenu.
- Un bucket que vous ajoutez puis supprimez de `storage_buckets` est supprimé avec son contenu (`force_destroy` a la valeur true par défaut).

#### Rétablir {#revert-9}

Rien à annuler : les deux listes sont restées vides. Supprimez le fichier de test dans **Media** si vous ne souhaitez pas le conserver, puis supprimez les fichiers locaux `before.bin` et `after.bin`.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de Payload, voir quels paramètres la nomment réellement, et faire pivoter son mot de passe automatiquement sans interrompre Payload.

**Vous allez :** lire le nom, l'utilisateur et l'hôte de la base de données à partir de la révision · confirmer quelles variables sont inactives · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Payload nécessite PostgreSQL. |
| `db_name` | `"payload"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL. (ex. : 'payload') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"payload"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Payload. (ex. : 'payload') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Il NE s'agit PAS du même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez ce paramètre une seule fois, lors du premier déploiement. |

**`db_name` et `db_user` ne nomment rien.** Le socle crée toujours la base de données et l'utilisateur sous des noms dérivés du nom du service (`$SERVICE`, les tirets sont convertis en underscores) et les injecte en tant que `DB_NAME` et `DB_USER` ; le script de démarrage et le job `payload-migrate` construisent `DATABASE_URL` à partir de ceux-ci. Laissez ces deux paramètres sur leurs valeurs par défaut. Les deux paramètres de rotation, `enable_auto_password_rotation` et `rotation_propagation_delay_sec`, se trouvent dans le groupe 6 du formulaire de ce module (tableau du Lab 6) ; ce lab les utilise.

**Comment Payload se connecte à la base de données sur Cloud Run.** Via le socket Cloud SQL : lorsque `DB_HOST` est un chemin de socket, le script de démarrage écrit `DATABASE_URL` sous la forme `postgres://<user>:<password>@/<db>?host=/cloudsql/<instance>` (l'utilisateur et le mot de passe étant encodés en URL).
Conservez `enable_cloudsql_volume = true` (Lab 4).

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, un service de répartition, un déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au nom du service avec des underscores, et que `DB_PASSWORD` soit une référence de secret. Lancez maintenant la rotation :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne indiquant que la rotation est terminée, à une nouvelle version `ENABLED` et à la version précédente `DISABLED`. Payload lit le mot de passe lorsqu'une instance démarre. Forcez le démarrage d'une nouvelle instance (appliquez une **Update** avec une modification sans incidence telle que `environment_variables = { ROTATION_CHECK = "1" }`), connectez-vous à `/admin` et ouvrez une collection — ce qui lit la base de données — puis vérifiez les journaux :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|ECONNREFUSED|error"
```

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données détient toujours l'ancien. Pour rétablir le service, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
- **Ne modifiez pas `database_type`.** Payload n'utilise que l'adaptateur PostgreSQL (`@payloadcms/db-postgres`).

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent.

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter vos propres traitements aux côtés de Payload (des jobs uniques, un job planifié et un
> service Cloud Run secondaire) sans perdre les jobs essentiels `db-init` et `payload-migrate` du module.

**Vous allez :** enchaîner un job après les deux jobs d'init par défaut · ajouter un job planifié
qui vérifie les réponses Payload · déployer un service secondaire et voir son URL injectée.
**Durée :** 30–40 min · **Coût :** faible (un service supplémentaire, mise à l'échelle à zéro) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Le job par défaut crée la base de données et l'utilisateur Payload. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste de services Cloud Run supplémentaires déployés aux côtés de l'application principale. À utiliser pour provisionner des services sidecar ou auxiliaires tels qu'un worker d'arrière-plan dédié (requis lorsque enable_redis = true et MESSAGE_QUEUE_TYPE = bull-mq). Chaque service est déployé en tant que service Cloud Run indépendant dans le même projet et la même région. |

**Ce que font les valeurs par défaut.** Le module exécute deux jobs d'init, dans l'ordre. `db-init`
(`postgres:15-alpine`, le `db-init.sh` de la configuration Payload) crée le rôle et la base de données.
`payload-migrate` s'exécute dans l'**image Payload elle-même** (elle embarque l'ensemble des dépendances et du code source
sous `/app/cli`) après `db-init`, et applique le schéma avec `payload migrate` ; Payload ne
crée pas les tables au démarrage en production, donc sans ce job, la base de données reste vide. Il crée ensuite
le premier administrateur s'il n'y a aucun utilisateur. Les deux s'exécutent lors du
apply. Les jobs que vous transmettez dans `initialization_jobs` s'exécutent en même temps qu'eux ; un job portant le même nom
**remplace** celui intégré. Pour les entrées que vous ajoutez, la configuration
Payload complète par défaut tout ce que vous omettez (1 vCPU / 512 Mio, délai d'expiration de 1 200 s, une
nouvelle tentative, `execute_on_apply = false`).

La partie sidecar au sein de la révision du lab Foundation (`additional_containers`) n'est pas disponible
ici : ce wrapper ne transmet pas `additional_containers` (Annexe).

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  {
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["payload-migrate"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
  },
]
cron_jobs = [{
  name = "payload-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/admin && echo payload-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"            # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into Payload's container
}]
```

Les deux jobs par défaut ne nécessitent aucune entrée ici.
#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-payload-ping` et son déclencheur scheduler, ainsi que
le service secondaire ; exécute `db-init` (idempotent), `payload-migrate` (rien de nouveau à appliquer) et
`lab-marker`. Le service principal obtient une nouvelle
révision portant `LAB_HELLO_URL`. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init payload-migrate lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-payload-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"                              # expect 17 * * * *   ENABLED
gcloud scheduler jobs run "$SERVICE-payload-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-payload-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # payload-ok
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                     # the main service and the sibling
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 LAB_HELLO_URL
```

Attendu : les trois jobs d'init ont réussi, dans l'ordre ; le
scheduler est `ENABLED` avec votre cron et les logs d'exécution manuelle indiquent `payload-ok` ; un second service existe ; et `LAB_HELLO_URL`
contient l'URL du service secondaire. *L'ordre des jobs et le scheduler sont vérifiés sur `Odoo_CloudRun` ; l'élément `additional_services` fourni par l'appelant est
vérifié sur `App_CloudRun` ; non réexécuté sur
Payload.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du scheduler devient `PAUSED` tandis que
  le job reste exécutable manuellement.
- L'ingress du service secondaire est configuré par défaut sur interne uniquement, donc `curl` depuis votre ordinateur portable reçoit l'erreur 404 de l'ingress interne, tandis qu'un appelant situé dans le VPC avec `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5)
  y accède.

#### Points de vigilance {#watch-out-for-11}

- Un job nommé `db-init` ou `payload-migrate` dans `initialization_jobs` **remplace** celui intégré.
  Un job `payload-migrate` personnel nécessite également `secret_env_vars = { ADMIN_PASSWORD =
  "<admin_password_secret>" }`, sous peine de ne pas pouvoir créer le premier administrateur.
- **Un échec de `db-init` ou `payload-migrate` fait échouer le apply.** Vos propres jobs ne le font qu'avec
  `execute_on_apply = true` ; vérifiez les autres par vous-même.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.
- Les jobs d'init contournent le point d'entrée du conteneur Payload ; ce sont de simples conteneurs exécutant votre commande,
  donc un job utilisant l'image Payload ne se voit pas attribuer `DATABASE_URL`. `migrate.sh` construit
  le sien.
- La description de `additional_services` mentionne un worker d'arrière-plan "requis lorsque…
  `MESSAGE_QUEUE_TYPE = bull-mq`". Payload ne possède pas un tel paramètre et n'a pas besoin de worker séparé ; ce
  texte provient d'un autre module.
- Une entrée `additional_services` hérite de `cpu_always_allocated` du service principal et fait l'objet
  par défaut d'une sonde HTTP sur `/` ; choisissez une image qui y répond.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

Les éléments par défaut `db-init` et `payload-migrate` du module reviennent ; vos jobs, le déclencheur et le service secondaire sont
supprimés, et le service principal récupère une révision sans `LAB_HELLO_URL`.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de Payload, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte de métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont actives · créer un test de disponibilité
sur `/admin` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (une instance toujours active et un test de disponibilité) · **Prérequis :**
`min_instance_count >= 1` pour le test de disponibilité, et `support_users` (Lab 2) pour les notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. L'endpoint /admin de Payload confirme que le serveur est prêt. Les migrations s'exécutent dans leur propre job avant le démarrage du service. La fenêtre est de 12 minutes (délai initial de 120 s + 40 × 15 s). Cloud Run effectue des vérifications pendant 10 minutes au maximum, les 120 premières secondes constituant donc une attente fixe à chaque démarrage. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de liveness. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage utilisant le format d'objet structuré. A priorité sur startup_probe lorsque les deux sont définis. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de liveness utilisant le format d'objet structuré. A priorité sur liveness_probe lorsque les deux sont définis. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité (uptime check) Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à Payload. |
| `alert_policies` | voir `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service via
la configuration Payload. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** dans
ce module, quelles que soient leurs descriptions. Les deux sondes actives utilisent HTTP sur `/admin` : la sonde de démarrage
est définie sur 120 secondes plus 40 échecs espacés de 15 secondes (12 minutes) ; la plateforme transforme
cela en une attente fixe de 120 secondes, puis vérifie toutes les 5 secondes pendant 10 minutes ; la
sonde de liveness s'exécute toutes les 30 secondes avec un délai d'expiration de 5 secondes. La base de référence est déployée avec ces
sondes. Le schéma est appliqué par le job `payload-migrate` avant le démarrage du service, de sorte que la
longue fenêtre de démarrage constitue une marge de sécurité plutôt qu'un temps de migration.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/admin", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "payload-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 50
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : les deux sondes sur `/admin` ; un test de disponibilité `$SERVICE-uptime-check` sur `/admin` ; une politique
`$SERVICE-payload-request-volume`.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé, de manière délibérée.
- Modifiez `startup_probe_config` et constatez qu'aucun changement n'intervient sur la révision.

#### Points de vigilance {#watch-out-for-12}

- `/admin` restitue l'application d'administration, la sonde teste donc le serveur, et non la base de données.
- Un échec de `payload-migrate` (Tâche 2) n'est pas détecté par cette sonde.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/admin" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** constater que Payload n'utilise pas le Redis configuré par ce groupe, et ce que la valeur par défaut de `enable_redis = true` exige toujours.

**Vous allez :** lire les variables Redis injectées · confirmer qu'aucun élément de Payload ne les lit · découvrir la protection du plan (plan guard) qui lie Redis à un serveur NFS.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis pour Payload. Obligateur pour Payload v0.4+ : le stockage des sessions et du cache est codé en dur pour Redis, donc Payload ne démarrera pas sans une connexion Redis valide. Activé par défaut. Lorsqu'il est activé, MESSAGE_QUEUE_TYPE bascule sur bull-mq et la VM NFS est utilisée comme hôte Redis, sauf si redis_host est défini explicitement. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Lorsque enable_redis = true et que ce paramètre est défini, l'hôte spécifié est utilisé. Lorsque enable_redis = true et que ce champ est laissé vide, l'IP de la VM NFS de la plateforme est utilisée comme hôte Redis (nécessite enable_nfs = true). (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. Utilisé uniquement lorsque enable_redis est défini sur true. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le Socle injecte : tant que ce champ est vide, le Socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le Socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent la construire lui-même en y intégrant le mot de passe. |

**Payload n'utilise pas Redis.** Le paramètre `payload.config.ts` du starter configure uniquement l'adaptateur PostgreSQL, ses deux collections et `PAYLOAD_SECRET` ; rien dans l'application ou son script de démarrage ne lit une variable Redis. La description de `enable_redis` — « Obligatoire pour Payload v0.4+ », « MESSAGE_QUEUE_TYPE bascule sur bull-mq » — décrit un autre produit. Ce que fait réellement `enable_redis = true` ici est de demander au socle d'injecter `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL` (ou `REDIS_AUTH` en tant que secret, sans `REDIS_URL`, une fois que `redis_auth` est défini), en pointant vers `redis_host` ou vers le Redis du serveur NFS partagé. Il active également la protection du plan ci-dessous.

#### Étape 1 — Configurer {#step-1--configure-13}

Lisez les variables ; rien n'a besoin d'être modifié pour cela.

#### Étape 2 — Appliquer {#step-2--apply-13}

Rien pour la lecture. `enable_redis` n'est pas update-safe : le formulaire affiche un avertissement avant que vous ne le modifiiez.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du Socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER_IP"
```

Attendez-vous à voir `REDIS_HOST` (l'IP privée du serveur NFS lorsque `redis_host` est vide), `REDIS_PORT = 6379` et `REDIS_URL = redis://<that-ip>:6379`. Rien dans Payload ne les lit.

#### Pour aller plus loin {#explore-further-13}

- Dans un projet sans serveur NFS détectable, `enable_redis = true` avec un paramètre `redis_host` vide et `enable_nfs = false` entraîne l'échec du plan, car le socle n'a aucun hôte de repli. `enable_redis = false` supprime à la fois les variables et cette exigence. D'après le code, Payload démarre alors exactement comme avant ; cela n'a pas été testé sur ce module.

#### Points de vigilance {#watch-out-for-13}

- `redis_port` et `redis_auth` décrivent un serveur ; ils ne le modifient pas.

#### Rétablir {#revert-13}

Rien à annuler si vous avez seulement lu les variables. Si vous l'avez désactivé : `enable_redis = true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin des droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque défini sur true, les violations VPC-SC sont consignées dans les journaux mais pas bloquées. Définissez sur false pour appliquer activement le périmètre. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs détaillé pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du Socle ; cette étape n'a pas été relancée sur ce module.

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

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors d'une première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées des instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration, et non d'une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant la saisie de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** pour inspection ou maintenance. L'instance partagée dispose généralement uniquement d'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service actif en continu retient le quota de vCPU Cloud Run 24 h/24 et 7 j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à signaler `Ready`.

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou le Logs Explorer (Explorateur de journaux) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 14) ; confirmez qu'il est au vert sous Surveillance → Tests de disponibilité, et examinez Alerting → Policies (Alertes → Règles).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** (Journalisation → Explorateur de journaux) avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme, qui ne changent pas selon la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** examinez la dernière révision et ses journaux à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **La révision n'est jamais prête :** lisez le journal de la révision. Le script de démarrage affiche l'utilisateur sous lequel il s'exécute et la commande qu'il lance ; une erreur de base de données à cet endroit pointe vers `DATABASE_URL` (Lab 12). Payload n'utilise pas Redis, donc `REDIS_HOST` n'est pas la cause.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` ultérieure correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job nommé `db-init` ou `payload-migrate` dans `initialization_jobs` remplace celui intégré
  (Lab 13).
- **Service dépendant inaccessible (`404` de l'intérieur) :** `additional_services` sont strictement internes et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5).
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` (répondu par le frontal) ou `/` (un 301) ; utilisez `/admin` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** le contenu et les utilisateurs sont dans Cloud SQL ; vérifiez que vous êtes sur le même déploiement et la même base de données (Lab 12). Les fichiers multimédias importés se trouvent dans le bucket média et devraient toujours y être. S'ils ont disparu, vérifiez si les fichiers ont été importés avant la mise à jour qui a ajouté le point de montage, et si une entrée `gcs_volumes` ou un NFS se trouve désormais à `/app/media` (Lab 11).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence), Redis ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant toute modification (Labs 5, 2, 10, 21).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour le journal du build défaillant sous Cloud Build → History (Historique).
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, toute identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services actifs en permanence ; réduisez la taille d'autres services avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela retire le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Notes propres à Payload pour les tâches 3 à 6 {#payload-specific-notes-for-tasks-36}

- **Mise à niveau de Payload.** `application_version` ne modifie pas Payload (Lab 3). La version est
  épinglée dans le fichier `package.json` de la configuration de Payload ; la modifier implique de changer cette source,
  de générer toute nouvelle migration avec `payload migrate:create` et de redéployer afin que le
  job `payload-migrate` l'applique. Effectuez d'abord une sauvegarde (Lab 7).
- **`PAYLOAD_SECRET` ne sert pas à la rotation.** Il signe les sessions ; une nouvelle valeur déconnecte tout le monde.
- **Erreurs de l'interface d'administration sur un nouveau déploiement.** Lisez d'abord le journal de la dernière exécution de `$SERVICE-payload-migrate`
  (Task 2, étape 3) : un schéma vide ressemble à une erreur d'application.
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement
  ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans
  Payload.
- **Les fichiers importés renvoient des erreurs après un redémarrage.** Inattendu : les médias se trouvent dans le bucket monté
  (Lab 11). Cela se produit toujours pour les fichiers importés avant la mise à jour qui a ajouté le point de montage, et après
  qu'un de vos propres points de montage a pris la place de celui par défaut à `/app/media`.
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Payload — tous les utilisateurs et documents.
  Effectuez d'abord un export (Lab 7). Elle supprime également le bucket média contenant les fichiers importés ; l'export
  ne les contient pas, veillez donc à les copier au préalable
  (`gcloud storage cp -r "gs://gcs-$SERVICE-media" .`).


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier, sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP selon un rapport 1:1. create_redis et create_filestore_nfs doivent rester false pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à un service géré Cloud Memorystore/Filestore est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si la valeur est true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le réserve aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose le déploiement du module Services_GCP avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module, indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée (impersonation) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple situé dans le compartiment (bucket) de sauvegardes. Modifier ce paramètre ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `enable_gcs_storage` | `false` | Oui | PAS ENCORE CÂBLÉ — déclaré pour un futur adaptateur de stockage de médias basé sur GCS, mais non transmis à Payload_Common ni référencé par le fichier payload.config.ts de ce module, qui ne dispose d'aucun adaptateur de stockage configuré. Définir cette valeur sur true n'a actuellement aucun effet. Les téléversements sont conservés dans le compartiment (bucket) de médias que le module monte par défaut sur /app/media, quelle que soit cette valeur. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR au sein du pod ajoutés au **même** service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole autre qu'HTTP/loopback que la communication de service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 &#125;]. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont convertis en underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom explicite pour l'interface de la plateforme et les tableaux de bord. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur (CPU) / mémoire (`cpu_request`, `mem_request` facultatifs). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes qu'un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer rapidement l'apply au lieu de se bloquer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur le produit du délai d'expiration de la tâche (task timeout) du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans Secret Manager. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant de les activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'elle est appelée à partir d'un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (données géospatiales), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'elle est appelée à partir d'un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique généré par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

<!-- translated-from: docs/labs/Payload_CloudRun.md @ ce7fdd13 sha256:9ccdc19c0b81 -->

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement & Isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Payload sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommage du nom d'affichage et de la description de l'application, et observation de ce que `application_version` modifie ou non dans ce module |
| Lab 4 — Exécution & Passage à l'échelle | Dimensionnement du CPU et de la mémoire, suppression des démarrages à froid (cold starts), limitation du service à une seule instance, et répartition du trafic entre révisions |
| Lab 5 — Trafic entrant, VPC & IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google en amont de Payload |
| Lab 6 — Variables d'environnement & Secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable nommée d'après des identifiants vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde & Maintenance | Modification de la planification de la sauvegarde de la base de données, exécution d'une sauvegarde à la demande, et identification du fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD & Intégration GitHub | Activation de Binary Authorization et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée & SQL | Préparation de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domaines & Artifact Registry | Protection de Payload par un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Consultation du bucket et du montage GCS Fuse qui stockent les médias de Payload, et vérification qu'un import survit au déploiement d'une nouvelle révision |
| Lab 12 — Back-end de base de données | Localisation de la base de données de Payload et de ses identifiants, identification des paramètres qui les nomment réellement, et exécution de bout en bout d'une rotation automatique de mot de passe |
| Lab 13 — Cron Jobs, Services additionnels & Sidecars | Extension de la chaîne de jobs d'init sans perdre `db-init` et `payload-migrate`, planification d'un cron job, et déploiement d'un service jumeau |
| Lab 14 — Observabilité & Santé | Lecture des sondes de Payload, création d'un test de disponibilité, et ajout d'une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Observation du fait que Payload n'utilise pas le Redis configuré par ce groupe, et des prérequis nécessaires à son activation |
| Lab 22 — Contrôles de service VPC & Journaux d'audit | Activation des journaux d'audit détaillés, et tentative de mise en place d'un périmètre VPC-SC, avec vérification de sa création effective |
