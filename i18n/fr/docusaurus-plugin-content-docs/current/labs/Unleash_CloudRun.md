---
title: "Unleash sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Unleash sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---
<!-- translated-from: docs/labs/Unleash_CloudRun.md @ ce7fdd13 sha256:44e1140036aa -->

# Unleash sur Cloud Run — Guide de lab {#unleash-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Unleash_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 et 2) environ 40 à 50 minutes, la plus grande partie étant l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Unleash est une plateforme open-source de gestion de feature flags (indicateurs de fonction) et de bascules pour la livraison progressive, les tests A/B et les déploiements progressifs, dotée d'une interface d'administration et d'une API REST adossée à PostgreSQL. Le module **Unleash sur Cloud Run** la déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port **4242**, adossé à Cloud SQL pour PostgreSQL 15. C'est une fine surcouche : les éléments spécifiques à Unleash proviennent de la configuration applicative partagée d'Unleash — une image personnalisée construite avec Cloud Build (`FROM unleashorg/unleash-server:<application_version>`, par défaut `7.6.5`) dont le point d'entrée assemble les `DATABASE_URL` d'Unleash à partir des variables `DB_*` de la plateforme au démarrage du conteneur, puis exécute le serveur Unleash ; un job `db-init` (`postgres:15-alpine`) qui crée le rôle de base de données et la base de données ; et un secret généré, le jeton API d'administration d'amorçage, injecté en tant que `INIT_ADMIN_API_TOKENS`. Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Unleash conserve tout son état (indicateurs, stratégies, utilisateurs, jetons) dans PostgreSQL et applique ses propres migrations de schéma au démarrage ; le module ne crée aucun bucket d'application ni aucun montage NFS pour celui-ci, et Redis est désactivé.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de feature flags d'Unleash. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Core (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant la première connexion et l'évaluation d'un feature flag via l'API. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Unleash avec les valeurs par défaut, se connecter, évaluer un indicateur via l'API et trouver chaque ressource créée | 30–40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Unleash avec son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Cloisonnement (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'app, incrémenter `application_version` et tracer la nouvelle image et la révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid (cold starts), voir ce que l'image personnalisée apporte par rapport à l'image préconstruite, et répartir le trafic entre révisions | 30–40 min | Oui (instance chaude) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant l'interface Unleash — et comprendre pourquoi cela perturbe les clients SDK | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement simples et issues de Secret Manager, observer le déplacement automatique d'une variable nommée d'après un secret vers Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'App |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'app | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Unleash, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un montage GCS Fuse, prouver qu'un fichier survit à une nouvelle révision, et comprendre pourquoi Unleash lui-même n'a besoin de ni l'un ni l'autre | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données de l'app et ses identifiants, ajouter des alias de variables d'environnement pour ceux-ci, et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter un job Cloud Run planifié, un service Cloud Run compagnon et un sidecar intégré à la révision, et prouver que le service compagnon n'est accessible que via le VPC | 30–40 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes `/health` d'Unleash, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Restreindre le trafic entrant (ingress), acheminer tout le trafic sortant (egress) par le VPC et différencier les trois types d'erreurs 404 de Cloud Run | 20–30 min | Non | Aucune |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Voir exactement quelles variables Redis le module injecte, et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit logging détaillé et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |
| [Lab 99](#lab-99--module-settings-group-99) | 99 | Attribuer au compte d'exécution d'Unleash un rôle de projet supplémentaire et constater que sa suppression ne le révoque pas | 10 min | Non | Aucune |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Unleash depuis la plateforme RAD, vous connecter, évaluer un feature flag via l'API et localiser chaque ressource provisionnée.
- Expliquer comment le module transforme les variables `DB_*` de la plateforme et le socket Cloud SQL en `DATABASE_URL` d'Unleash, et pourquoi cela nécessite l'image personnalisée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant le service déployé, le job, le bucket, le secret ou la politique.
- Identifier les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si ces éléments existent déjà dans le projet cible et les provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Toutes les autres entrées — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET`, `ADMIN_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Les rejets au moment du plan sont attendus et instructifs.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de sécurité qui fonctionne.
- **Un lab à la fois.** Appliquez (apply), vérifiez, puis effectuez un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérification par lecture de l'objet déployé.** Un apply réussi prouve seulement que Terraform est arrivé à terme. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module wrapper. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans son propre lab.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Unleash (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Unleash dans Cloud Build, crée le mot de passe de la base de données et le secret du jeton administrateur (admin-token), exécute le job `db-create` du socle et le job `db-init` d'Unleash (tous deux créent le rôle et la base de données de manière idempotente), et démarre le service. Au premier démarrage, Unleash applique ses migrations de schéma avant de répondre à `/health`, ce que la sonde de démarrage (startup probe) autorise (jusqu'à 30 vérifications espacées de 10 s après un délai de 30 s). Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la compilation de l'image occupent la majeure partie du temps ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~unleash" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~unleash-admin-token" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "Admin token secret: $ADMIN_SECRET"
   ```

Le socle avec les valeurs par défaut : 1 vCPU / 512 Mo, mise à l'échelle à zéro (`min_instance_count = 0`), jusqu'à trois instances, facturation du CPU basée sur les requêtes (`cpu_always_allocated = false`), une sonde de démarrage HTTP et une sonde de vivacité HTTP sur `/health`, la socket Cloud SQL montée sur `/cloudsql`, pas de NFS (`enable_nfs = false`), pas de Redis (`enable_redis = false`), pas de bucket d'application (`storage_buckets = []`) — uniquement le bucket de sauvegardes du socle — et un export de base de données nocturne. Aucun test de disponibilité (uptime check) n'est configuré par défaut (`uptime_check_config.enabled = false`).

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. (ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms (namespace) séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (ex. prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant à 30 caractères l'ID du compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (ex. 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/health` est public et non authentifié, et constitue le chemin d'accès des deux sondes :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   curl -s "$SERVICE_URL/health"; echo                                # Unleash's health JSON
   ```

   *Le fait que le déploiement par défaut a servi du trafic a été enregistré dans le socle du 18-08-2026 ; le corps exact (body) n'a pas été enregistré.*

2. **Vérifiez la configuration transmise à Unleash** (noms et valeurs non secrètes uniquement) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_IP','DB_PORT','DB_NAME','DB_USER','DB_PASSWORD','INIT_ADMIN_API_TOKENS','DATABASE_URL')})"
   ```

   Attendu : `DB_HOST` est le répertoire de sockets Cloud SQL `/cloudsql/<project>:<region>:<instance>` ;
   `DB_NAME` et `DB_USER` sont les noms que le socle a dérivés du nom du service (et non `unleash`) ;
   `DB_PASSWORD` et `INIT_ADMIN_API_TOKENS` sont des références de secrets. `DATABASE_URL`
   ne se trouve **pas** dans la révision (revision) — le point d'entrée le construit au démarrage. Étant donné que `DB_HOST` commence
   par `/`, il utilise le format de socket `postgres://<user>:<password>@/<db>?host=<socket-dir>` avec
   SSL désactivé ; le journal de démarrage affiche `DB host : /cloudsql/…` :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -E "Starting Unleash|DB host|DB name|Found Unleash entry point"
   ```

3. **Connectez-vous.** Ouvrez `$SERVICE_URL` dans un navigateur. Connectez-vous en tant qu'**`admin`** avec le mot de passe généré par le déploiement : `gcloud secrets versions access latest --secret=<admin_password_secret>`
   (le nom du secret se trouve dans les sorties du déploiement).

4. **Évaluez un feature flag via l'API.** Le module intègre un jeton d'API administrateur à accès complet (`*:*.<48 random characters>`) dans Secret Manager et le transmet à Unleash sous la forme de
   `INIT_ADMIN_API_TOKENS` :

   ```bash
   ADMIN_TOKEN=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   # create a flag in the default project and enable it in "development"
   curl -s -X POST "$SERVICE_URL/api/admin/projects/default/features" \
     -H "Authorization: $ADMIN_TOKEN" -H "Content-Type: application/json" \
     -d '{"name":"welcome-banner","type":"release"}'
   curl -s -X POST "$SERVICE_URL/api/admin/projects/default/features/welcome-banner/environments/development/on" \
     -H "Authorization: $ADMIN_TOKEN"
   # a client token, the credential an SDK uses (never ship the admin token to clients)
   curl -s -X POST "$SERVICE_URL/api/admin/api-tokens" \
     -H "Authorization: $ADMIN_TOKEN" -H "Content-Type: application/json" \
     -d '{"tokenName":"lab-client","type":"client","environment":"development","projects":["default"]}'
   export CLIENT_TOKEN="<secret-from-response>"
   curl -s "$SERVICE_URL/api/client/features" -H "Authorization: $CLIENT_TOKEN" \
     | python3 -c "import sys,json; [print(f['name'], f['enabled']) for f in json.load(sys.stdin)['features']]"
   ```

   Attendu : `welcome-banner True`. Une erreur `401` lors du premier appel signifie que le jeton d'amorçage (bootstrap token) n'a pas été injecté — consultez le journal de démarrage. *Code uniquement : ce flux provient du lab précédent du module et de l'API d'Unleash ; il n'a pas été exécuté dans le socle.* Le flag est une ligne dans PostgreSQL, il survit donc à la mise à l'échelle à zéro (scale-to-zero) et à chaque nouvelle révision — confirmez cela après tout lab qui génère une nouvelle révision en listant à nouveau `$SERVICE_URL/api/admin/projects/default/features`.

5. **Découvrez ce que le socle a créé d'autre :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~unleash-admin-token" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   Attendez-vous à trouver le secret du mot de passe de la base de données et `secret-<tenant><hash>-unleash-admin-token`, les jobs
   `$SERVICE-db-create`, `$SERVICE-db-init` et `$SERVICE-db-export`, ainsi que le bucket
   `gcs-$SERVICE-backups`.

   **Traitez le jeton administrateur comme un identifiant d'amorçage (bootstrap credential).** Unleash lit `INIT_ADMIN_API_TOKENS` au
   démarrage pour initialiser un jeton ; l'effet d'une modification de la valeur du secret sur le jeton déjà stocké dans la base de données n'a pas été testé. Donnez aux intégrations leurs propres jetons clients (comme ci-dessus) plutôt que le jeton administrateur.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Unleash avec son propre compte de service à moindre privilège dans un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
attribué qu'au niveau de l'**organisation** (ou du dossier) — le propriétaire (Owner) d'un projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles de réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application. Il ne peut donc pas lire les secrets des autres applications, et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement de compte sur un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application dans un projet partagé : ses secrets, buckets, service et jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé perd ses accès à l'échelle du projet sur ces ressources. Nécessite dedicated_service_account_id. L'acteur du déploiement a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources isolées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "platform" } # lowercase keys/values
dedicated_service_account_id = "unleash-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM, à la création du compte dédié (lors de sa première utilisation), à des canaux de notification et trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: unleash-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~unleash-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"   # the only bucket Unleash has

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Unleash still works under the new identity (its secrets and the database are reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
```

Le compte dédié doit pouvoir lire les deux secrets d'Unleash — le mot de passe de la base de données et le jeton administrateur —, faute de quoi la révision ne pourra pas démarrer. *Vérifié sur `Odoo_CloudRun`, Groupe 2 (s'exécute sous le compte dédié ; la barrière a refusé sans le rôle au niveau de l'organisation) ; non rejoué sur Unleash.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Barrière (parcours guidé en lecture seule si vous ne disposez pas des rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne tous les jobs ainsi que le service ; effectuez cette opération pendant une période creuse. Vider ce champ replace Unleash sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors d'une destruction** (le compte est propre à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` correspond à de véritables attributions IAM sur le projet, et pas seulement à des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé lors de l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et le versionnage de l'application, et suivre la montée en version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"unleash"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. (ex. : 'unleash', 'unleash-analytics') |
| `application_display_name` | `"Unleash"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme et la console Cloud Run. (ex. : 'Unleash', 'Unleash Analytics') |
| `application_description` | `"Unleash Analytics on Cloud Run"` | Oui | Brève description de l'objectif de l'application. (ex. : 'Unleash on Cloud Run') |
| `application_version` | `"7.6.5"` | Oui | Tag de version pour l'image unleashorg/unleash-server. 'latest' est redirigé vers un tag épinglé au moment du build (ex. : '7.6.5', 'latest'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Unleash (lab)"                       # free text, safe to change any time
application_description  = "Unleash feature flags on Cloud Run"  # the shipped default says "Unleash Analytics" — see Watch out for
application_version      = "<a newer 7.x tag>"                   # was 7.6.5 — forces a new build + revision
```

Choisissez un tag qui existe pour `unleashorg/unleash-server`, jamais un tag antérieur à la version déjà en cours d'exécution : Unleash modifie sa base de données au démarrage et ne peut pas revenir en arrière. À partir de la version 8.0, Unleash adopte une autre licence (AGPL) ; lisez-la avant de choisir cette version. Le build est `FROM unleashorg/unleash-server:<application_version>`, par conséquent un tag inexistant fera échouer Cloud Build. La valeur est transmise au Dockerfile en tant qu'argument de build `UNLEASH_VERSION` (et non le paramètre générique `APP_VERSION`, injecté par le socle et qui serait écrasé).

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Le changement de version exécute Cloud Build (~3–5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/unleash:<your tag> (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect your tag

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# Unleash came back, migrated, and kept its data
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # 200
```

Le drapeau (flag) `welcome-banner` de la tâche 2 est toujours répertorié — il réside dans PostgreSQL et non dans la révision. Unleash applique toutes les migrations de schéma nécessaires pour la nouvelle version au démarrage.
*Vérifié sur `Odoo_CloudRun`, Groupe 3 ; non rejoué sur Unleash.*

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et relancez l'apply : le module fait correspondre `latest` au tag épinglé `7.6.5` au moment du build (`UNLEASH_VERSION = … == "latest" ? "7.6.5" : …`), de sorte que `latest` **ne suit pas** l'amont (upstream). Lisez le condensé (digest) de l'image à partir de la révision pour voir ce qui s'exécute réellement.
- Relancez l'apply avec la *même* version : aucun nouveau build ni aucune nouvelle révision ne sont créés — une recompilation nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un tout nouveau service, une nouvelle base de données et de nouveaux secrets — y compris un nouveau jeton administrateur — tout en rendant les anciens orphelins ou en les détruisant.
- **La rétrogradation (downgrade) n'est pas prise en charge par les migrations d'Unleash.** Rétrograder `application_version` fait démarrer un serveur plus ancien sur un schéma migré par un serveur plus récent ; conservez une sauvegarde (Lab 7) avant tout changement de version.
- La valeur par défaut fournie `application_description`, `Unleash Analytics on Cloud Run`, provient d'un autre module ; Unleash n'est pas un produit d'analytique. Il s'agit uniquement d'un texte d'affichage.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Unleash"` et la description par défaut. Laissez `application_version` à la valeur incrémentée plutôt que de rétrograder.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Unleash, éliminer les démarrages à froid (cold starts), comprendre ce que fait l'image personnalisée que celle pré-compilée ne peut pas faire, et déployer en toute sécurité avec la répartition du trafic.

**Vous allez :** augmenter le CPU/la mémoire · maintenir une instance active · autoriser davantage d'instances · lire la configuration de build derrière l'image personnalisée · tagguer et répartir le trafic entre les révisions.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance active 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Unleash. |
| `container_image_source` | `"custom"` | **No** | Détermine l'origine de l'image de conteneur. Utilisez 'custom' (par défaut) pour compiler une image wrapper via Cloud Build avec mappage automatique de DB_* vers DATABASE_URL, ou 'prebuilt' pour déployer directement l'image officielle Unleash (nécessite une configuration manuelle de DATABASE_URL). |
| `container_image` | `"ghcr.io/unleash-software/unleash"` | Yes | URI complet de l'image de conteneur à déployer. Par défaut, l'image officielle Unleash provenant du GitHub Container Registry. Remplacez cette valeur pour utiliser une image personnalisée ou une copie mise en miroir (par exemple, 'us-docker.pkg.dev/my-project/my-repo/unleash:latest'). |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build pour Cloud Build lorsque container_image_source vaut 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" &#125;. |
| `enable_image_mirroring` | `true` | Yes | Met l'image de conteneur en miroir dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux du GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur (par exemple, '1000m', '2000m'). |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur (par exemple, '512Mi', '1Gi', '2Gi'). |
| `min_instance_count` | `0` | Yes | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer le scale-to-zero. Plage valide : 0–1000. |
| `max_instance_count` | `3` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1000. |
| `container_port` | `4242` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Unleash utilise le port 4242 par défaut. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard ou 'h2c' pour HTTP/2 en clair. |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes que Cloud Run autorise pour une seule requête. Plage valide : 0–3600 (par exemple, 300). |
| `cpu_always_allocated` | `false` | Yes | Lorsqu'il est défini sur true (par défaut), le conteneur Cloud Run se voit allouer du CPU à tout moment, et pas seulement lors du traitement des requêtes. Définissez sur false pour les charges de travail à faible trafic où la limitation du CPU entre les requêtes est acceptable. |
| `enable_cloudsql_volume` | `true` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix pour les connexions par socket vers Cloud SQL. Le point d'entrée résout automatiquement les chemins de socket vers TCP localhost. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté (par exemple, '/cloudsql'). |
| `traffic_split` | `[]` | Yes | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource du service Cloud Run. |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "2000m"   # 2 vCPU
memory_limit        = "1Gi"     # headroom above the 512 MiB default
min_instance_count  = 1         # no cold start (Unleash connects to PostgreSQL and checks migrations on boot)
max_instance_count  = 5         # Unleash is stateless; any instance can serve any request
timeout_seconds     = 300
service_labels      = { tier = "feature-flags" }
service_annotations = { "lab/owner" = "<your-email>" }
```

Laissez `cpu_always_allocated = false`. Le travail d'Unleash est piloté par les requêtes (évaluation des indicateurs et API d'administration) ; un examen préalable de ce module a conclu que son travail planifié est une consolidation de métriques (roll-up) et ne nécessite pas de CPU toujours alloué à `min = 0`.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '5'`, `cpu-throttling: 'true'` (CPU basé sur les requêtes), `timeoutSeconds: 300`, ainsi que votre libellé et votre annotation. Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête — elle devrait répondre sans démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
```

*Vérifié sur `Odoo_CloudRun`, Groupe 4 (2 vCPU / 4 Go, min 1 / max 2 lus) ; non réexécuté sur Unleash.*

**L'image personnalisée (`container_build_config`, `container_image_source`).** Lisez ce que fait le build au lieu de le modifier :

```bash
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime,images)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # an Artifact Registry path, not Docker Hub
```

Le wrapper construit toujours `Dockerfile` à partir du répertoire `scripts` de la configuration d'Unleash (`FROM unleashorg/unleash-server:${UNLEASH_VERSION}` plus `unleash-entrypoint.sh`). Le paramètre `container_build_config` du formulaire est transmis au socle (foundation), où ses champs non vides remplacent ceux de la configuration d'Unleash et ses `build_args` sont fusionnés (avec `APP_VERSION` ajouté en dernier). La valeur par défaut, `{ enabled = true }`, laisse donc le build d'Unleash intact. Le point d'entrée convertit `DB_HOST`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` en `DATABASE_URL` (encodage URL du mot de passe) et sélectionne la forme socket, loopback ou IP privée à partir de `DB_HOST`.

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

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée de révision sans `revision`, font échouer le plan. Les deux révisions communiquent avec la même base de données, de sorte qu'un déploiement canary qui migre le schéma affecte également la révision stable.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **`container_image_source = "prebuilt"` ignore le point d'entrée**, de sorte que rien ne construit `DATABASE_URL` et qu'Unleash ne peut pas joindre PostgreSQL à moins que vous ne le fournissiez vous-même (la description de la variable le précise). De plus, l'image pré-compilée utiliserait la valeur par défaut de `container_image`, `ghcr.io/unleash-software/unleash`, qui n'est **pas** l'image `unleashorg/unleash-server` utilisée par le build personnalisé. *Code uniquement — le chemin pré-compilé n'a jamais été déployé.* Conservez `custom`.
- `container_port` doit rester `4242` ; le Dockerfile l'expose et les sondes le ciblent.
- `memory_limit` ne peut pas descendre en dessous de `512Mi` sur gen2, qui est la valeur par défaut du module.
- `enable_cloudsql_volume = false` fait de `DB_HOST` l'IP privée de l'instance ; le point d'entrée utilise ensuite `?ssl=true` avec la vérification des certificats **activée** (`DATABASE_SSL_REJECT_UNAUTHORIZED=true`) et aucune CA fournie, tandis que le certificat de serveur de Cloud SQL ne contient aucun SAN IP — attendez-vous à ce que la connexion échoue. *Code uniquement.* Conservez le socket.
- `container_build_config` avec `enabled = false`, ou un `dockerfile_path`/`context_path` qui n'est pas l'élément `Dockerfile` d'Unleash, remplace le build d'Unleash — le point d'entrée, et avec lui `DATABASE_URL`, disparaît. Utilisez `build_args` uniquement pour des arguments supplémentaires ; `UNLEASH_VERSION` est piloté par `application_version`.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 3
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (revert) crée une révision supplémentaire et permet à nouveau au service de repasser à zéro instance.

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quelles réseaux peuvent atteindre l'URL `run.app` d'Unleash et exiger une authentification Google avant que quiconque n'affiche la page de connexion Unleash — et comprendre l'impact sur les SDK.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. (ex. : 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification d'identité Google avant que les utilisateurs ne puissent accéder à Unleash. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (ex. : ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe nécessaire) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/health` renvoie 200.
*Vérifié sur `Odoo_CloudRun`, Groupe 5 (lecture de l'ingress et de l'egress ; barrière IAP refusée sans marque OAuth) ; non réexécuté sur Unleash.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion Unleash.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` montre
  l'agent de service IAP comme invokateur et aucun `allUsers`.
- **Barrières de sécurité, sans marque :** définissez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est intentionnel : activer IAP supprime l'accès public lors du même apply, donc un échec ultérieur laisserait Unleash injoignable par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants d'Unleash (webhooks et intégrations que vous configurez, e-mails) via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; le 404 propre d'Unleash = mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le lab 10 (`enable_cdn`).
- IAP ajoute une connexion en amont d'Unleash ; Unleash requiert toujours sa propre connexion en aval.
- **IAP bloque également tous les SDK et clients côté serveur** appelant `/api/client/*` ou
  `/api/frontend/*` avec un jeton Unleash, car ces appelants ne peuvent pas terminer une connexion Google. N'utilisez IAP que lorsqu'aucun・e application n'a besoin d'atteindre cette URL directement ; préférez une restriction par ingress (ou Cloud Armor, lab 10) le cas échéant.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver IAP restaure la liaison d'invocation publique.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair portant un nom d'identifiant en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution (runtime). À utiliser pour la configuration Unleash non sensible (ex. : &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (ex. : &#123; APP_SECRET = "unleash-app-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (ex. : '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300. (ex. : 30) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les politiques d'organisation restreignant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. `LOG_LEVEL` est l'un des paramètres propres d'Unleash, la nouvelle révision journalise donc à ce niveau ; Unleash ignore `LAB_PASSWORD` et `API_KEY`, qui ne servent qu'à démontrer la transmission. Ne définissez pas `DATABASE_URL` ici : le point d'entrée (entrypoint) exporte le sien au démarrage et l'écrase.

*Vérifié sur `Odoo_CloudRun`, Groupe 6 (variable d'env en clair et référence Secret Manager sur le conteneur) ; non réexécuté sur Unleash.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de la base de données PostgreSQL d'Unleash, en exécuter une à la demande et savoir comment en restaurer une.

**Vous allez :** modifier le planning et la conservation des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir comment fonctionne une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun. Une restauration (Étape 4) nécessite un deuxième déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données s'exécute. Laissez vide pour désactiver les sauvegardes planifiées. (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `enable_backup_import` | `false` | **Non** | Exécute le job `$SERVICE-backup-import` lors de l'apply, en restaurant `backup_file` dans une base de données **vide**. Cette opération refuse une base de données qui contient déjà des tables. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql') |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. (par ex., 'sql', 'gz', 'tar', 'auto') |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de conservation du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui efface uniquement `unfinished-backups/` après 2 jours
(les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/`
plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau `backup-<time>.tar.gz`.
Pour interroger directement la base de données, ouvrez **Cloud SQL → votre instance → Cloud SQL Studio** et connectez-vous
à la base de données `$SERVICE` (les tirets deviennent des underscores) en tant qu'utilisateur `$SERVICE` avec le mot de passe provenant
de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`.

*Planning, conservation et export vérifiés le `Odoo_CloudRun`, Groupe 7 ; non réexécuté sur Unleash.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données. Tout ce qu'Unleash connaît — indicateurs (flags), stratégies, utilisateurs, jetons d'API — s'y trouve, l'export nocturne constitue donc la sauvegarde complète de l'application. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un deuxième déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais
   ne démarre pas Unleash.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant qu'Unleash ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et vérifiez vos indicateurs et jetons d'API. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et mettez à jour une fois de plus. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Unleash.*

#### Explorer plus en détail {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`.
- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"*, et l'apply échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- `backup_file` est un nom de fichier, pas un URI. Un nom incorrect fait échouer le job d'importation, et l'apply avec lui.
- Une importation qui échoue avec `password authentication failed` signifie généralement que le mot de passe et le secret de la base de données ont divergé (voir le Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances · voir une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un token d'accès personnel (Personal Access Token, avec les portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build qui compile et déploie automatiquement l'application lorsqu'un code est poussé (push) sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Oui | Détermine si le déclencheur Cloud Build CI/CD crée des releases Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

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

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable en toute sécurité : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche. Un dépôt que vous connectez doit contenir une définition d'image Unleash compilable ; y pousser une application non liée remplace Unleash.

*Vérifié le `Odoo_CloudRun`, Groupe 8 (Binary Authorization `default` sur le service ; la CI/CD nécessite des identifiants externes et n'a pas été exécutée) ; non réexécuté sur Unleash.*

#### Explorer plus en détail {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur fonctionnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela est défini dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **deuxième chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement pré-construit Cloud Deploy met en miroir son image comme le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez définis). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket de sauvegardes du socle (`gcs-$SERVICE-backups`), que possède chaque déploiement ; n'importe quel bucket du projet convient.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est défini sur true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Cloud Run utilisé pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour la découvrir automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée. L'ID de déploiement est ajouté pour garantir l'unicité. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un ordre erroné échoue de manière flagrante :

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

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`. Les scripts s'exécutent dans la propre base de données d'Unleash ; évitez que leurs noms de tables n'interfèrent avec le schéma d'Unleash.

*Vérifié sur `Odoo_CloudRun`, Groupe 9 (script exécuté) ; non réexécuté sur Unleash.*

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide ne ferait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.
- **N'écrivez jamais dans les propres tables d'Unleash** à partir de ces scripts. Unleash gère son propre schéma et le migre à chaque changement de version ; une ligne créée manuellement peut casser une migration ultérieure.
- `nfs_volume_name`, `nfs_instance_name` et `nfs_instance_base_name` se trouvent dans ce groupe sur le formulaire mais appartiennent à la fonctionnalité NFS (Lab 11). Ils sont transmis au socle et ne comptent que lorsque `enable_nfs = true` : le nom du volume Cloud Run, une VM NFS existante à utiliser et le nom de base pour une VM NFS intégrée lorsqu'aucun `Services_GCP` n'est trouvé. Unleash n'utilise pas NFS, laissez-les donc à leurs valeurs par défaut.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers stockés : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Unleash derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'applications web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à Unleash sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (ex. : ['analytics.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définir sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Unleash through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le taux, et les deux URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun`, Groupe 10 (HTTPS via nip.io, XSS/SQLi 403, CDN activé, run.app 404) ; non réexécuté sur Unleash.*

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `flags.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["flags.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers le HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/health" | grep -i location`.
- Vérifiez le comportement du CDN sur un asset d'interface statique : ouvrez l'interface via `https://$LB_HOST`, copiez l'URL d'un asset depuis le panneau Réseau du navigateur, et faites un `curl -sI` de celle-ci à deux reprises pour rechercher les en-têtes `age`/`cache`. Ne vous attendez pas à la mise en cache des réponses `/api/*` — l'état des indicateurs (flags) ne doit pas être servi de manière obsolète.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, l'URL `run.app` est fermée : pointez l'interface **et chaque SDK** vers le nom d'hôte de l'équilibreur de charge. Le module ne définit aucun `UNLEASH_URL`, de sorte que les liens générés par Unleash lui-même (dans les e-mails, par exemple) ne sont pas réécrits vers le nouvel hôte — *code uniquement*.
- Les règles préconfigurées du WAF inspectent les corps de requêtes et les chaînes de requête (query strings). Les contraintes de stratégie ou les descriptions de flags contenant du texte ressemblant à du SQL ou à du script peuvent être bloquées avec un code 403 lors de leur enregistrement via l'interface ou l'API d'administration ; testez votre propre contenu avant d'appliquer la règle.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse au service Unleash, prouver qu'un fichier qui y est écrit est persistant et comprendre pourquoi Unleash n'a pas besoin de stockage de fichiers en soi.

**Ce que vous allez faire :** ajouter un bucket versionné · le monter avec GCS Fuse · effectuer une séquence écriture-redémarrage-lecture sur le point de montage · voir où réside le véritable état d'Unleash.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés et des clés KMS ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **No** | Liste des buckets GCS à provisionner en même temps que le déploiement d'Unleash. Unleash ne nécessite pas de stockage de fichiers ; conservez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `enable_nfs` | `false` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | Si défini sur true, crée un anneau de clés CMEK KMS et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

#### Étape 1 — Configurer {#step-1--configure-9}

Unleash stocke tout dans PostgreSQL ; la valeur par défaut `storage_buckets` du module est vide et
rien n'est monté. Ce lab ajoute du stockage uniquement pour tester le socle :

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "exports", versioning_enabled = true },   # a new bucket gcs-<service>-exports
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` avec le versionnement et déploie une nouvelle révision avec le volume. Comptez
environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-exports at /mnt/exports, and /cloudsql
```

**Écriture-redémarrage-lecture.** Cloud Run ne dispose pas de la commande exec, écrivez donc via le bucket et relisez-le
à travers une nouvelle révision :

```bash
echo "lab $(date +%s)" | gcloud storage cp - "gs://gcs-$SERVICE-exports/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-exports/lab.txt"
```

L'objet survit à la nouvelle révision. Unleash ne lit jamais `/mnt/exports` ; ses indicateurs survivent pour
une autre raison : ce sont des lignes dans Cloud SQL. Confirmez cela avec le paramètre de la tâche 2 :
`curl -s "$SERVICE_URL/api/admin/projects/default/features" -H "Authorization: $ADMIN_TOKEN"`
contient toujours `welcome-banner`. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ;
cela est sans conséquence.)

*Vérifié sur `Odoo_CloudRun`, Groupe 11 (bucket et volume GCS sur la révision ; options CMEK non testées) ; non réexécuté sur Unleash.*

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-exports" --format="value(default_kms_key)"`.
- `enable_nfs = true` monterait le partage NFS partagé sur `nfs_mount_path` ; Unleash n'y écrit
  rien, cela ajoute donc uniquement une dépendance envers la machine virtuelle NFS.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket ainsi que son contenu
  (`force_destroy` a la valeur true par défaut). La variable n'est pas sécurisée pour les mises à jour pour cette raison.
- Activer `enable_nfs` nécessite également l'environnement d'exécution gen2 (valeur par défaut) et un serveur NFS
  que le socle peut découvrir.
- Rien ici ne sauvegarde Unleash. L'export de la base de données (Lab 7) constitue la sauvegarde.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-exports` et retire le point de montage.

---


---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver et utiliser l'identité de la base de données de l'application, l'exposer sous les noms attendus par une application et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Ce que vous allez faire :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Moteur de base de données Cloud SQL à provisionner. Unleash nécessite PostgreSQL. (ex. : 'POSTGRES_15') |
| `application_database_name` | `"unleash"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : 'unleash') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données à partir du NOM DU SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"unleash"` | Yes | Nom d'utilisateur de la base de données créé pour l'application Unleash. (ex. : 'unleash') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel à partir du NOM DU SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS interrompt l'authentification à la base de données. Elle régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toute connexion à la base de données échoue alors jusqu'à ce que le job de création de base de données soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run. (ex. : 90) |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'identifiant de déploiement est ajouté pour garantir l'unicité. (ex. : 'app-sql') |
| `db_password_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés du DB_PASSWORD standard. Laissez vide pour utiliser uniquement DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés du DB_HOST standard. Laissez vide pour utiliser uniquement DB_HOST. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés du DB_USER standard. Laissez vide pour utiliser uniquement DB_USER. |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés du DB_NAME standard. Laissez vide pour utiliser uniquement DB_NAME. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés du DB_PORT standard. Laissez vide pour utiliser uniquement DB_PORT. |
| `service_url_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run aux côtés du CLOUDRUN_SERVICE_URL standard. Laissez vide pour utiliser uniquement CLOUDRUN_SERVICE_URL. |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL répertoriées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation de plugins MySQL. Non applicable à Unleash (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer. Non applicable à Unleash (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
service_url_env_var_name = "UNLEASH_URL"   # Unleash's own public-URL setting (see below)
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

Unleash n'a pas besoin des alias `MYAPP_*` — son point d'entrée lit les noms canoniques `DB_*` —
ils démontrent donc uniquement ce que le socle peut injecter. `UNLEASH_URL` est différent : il s'agit du
paramètre utilisé par Unleash pour les liens qu'il génère, et le module ne définit rien pour lui par défaut.
Exposer l'URL du service sous ce nom donne à Unleash sa véritable adresse. *Code uniquement — non exécuté sur
Unleash.*

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute les alias (nouvelle révision) et le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_|APP_PUBLIC_URL"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils diffèrent intentionnellement** : une application reliée à l'alias se connecte via TCP à l'adresse IP privée et nécessite `sslmode=require` ; une application lisant `DB_HOST` utilise le socket. `MYAPP_DB_PASSWORD` est une référence de secret.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===`, une nouvelle version `ENABLED` avec la précédente `DISABLED` (conservée pour le retour arrière), et `/health` toujours à 200. Les instances lisent le mot de passe au démarrage — le point d'entrée d'Unleash construit `DATABASE_URL` à partir de `DB_PASSWORD` une seule fois, au démarrage du conteneur — donc pour prouver qu'une *nouvelle* instance utilise le nouveau mot de passe, forcez-en une : appliquez une **Mise à jour** avec une modification inoffensive (ex. `environment_variables = { ROTATION_CHECK = "1" }`), appelez à nouveau `/health` et listez le paramètre de la tâche 2.

*Vérifié sur `Odoo_CloudRun`, Groupe 12 (vraie rotation plus une révision fraîche, zéro échec d'authentification) ; non réexécuté sur Unleash.*

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé. Un bloc de validation sur une variable ne prouve pas qu'elle est consommée.
- `database_type = "NONE"` : soumettez-le alors que `enable_cloudsql_volume` est toujours à `true` et lisez l'erreur du plan. **N'allez pas plus loin sur Unleash** — il ne peut pas fonctionner sans PostgreSQL, et son point d'entrée se replierait sur `127.0.0.1:5432`, où rien n'écoute.
- **Extensions et plugins.** `enable_postgres_extensions` + `postgres_extensions` installent des extensions PostgreSQL dans la base de données d'Unleash après le provisionnement (par exemple `["pg_stat_statements"]` pour le diagnostic des requêtes) ; Unleash n'en a pas besoin. `enable_mysql_plugins` / `mysql_plugins` s'appliquent uniquement à MySQL et n'ont aucun effet ici. *Extensions Cloud Run Postgres vérifiées sur `Wikijs_CloudRun` (exécuté de référence le 18/11/2026) ; non réexécuté sur Unleash.*

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` perturbe la connexion en cas de modification sur un déploiement en cours.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données détient toujours l'ancien mot de passe. Récupérez la situation en réexécutant le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour changer les mots de passe.
- **Ne modifiez pas `database_type` sur un déploiement en cours.** Le formulaire l'autorise, mais cela déplace Unleash vers un autre moteur (ou aucun), et Unleash ne prend en charge que PostgreSQL. Sur un socle `Services_GCP`, `MYSQL` exige également que le socle fournisse une instance MySQL — sinon le plan échoue.
- `application_database_name` / `application_database_user` sont inerts (leurs descriptions le stipulent) : le socle nomme la base de données et le rôle d'après le service. Les valeurs par défaut `db_name`/`db_user` de la configuration d'Unleash (`unleash`) ne servent que de repli pour le point d'entrée lorsque `DB_NAME`/`DB_USER` ne sont pas définis, ce qui n'est jamais le cas ici.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative non SSL de psql, et non à un défaut TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Remettez les six champs `*_env_var_name` à `""` (ou conservez `service_url_env_var_name = "UNLEASH_URL"` si vous souhaitez qu'Unleash connaisse son adresse) et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter des traitements en parallèle du service principal — un job planifié, un service Cloud Run secondaire (sibling) et un sidecar intégré à la révision — et démontrer comment joindre le service secondaire.

**Vous allez :** ajouter un job déclenché par Cloud Scheduler · déployer un service secondaire et voir son URL injectée · ajouter un conteneur sidecar · prouver que le service secondaire est joignable depuis l'intérieur du VPC.
**Temps :** 30 à 40 min · **Coût :** faible (un service supplémentaire, passage à zéro) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Unleash exécute automatiquement les migrations Prisma au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées sous forme de jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run additionnels déployés aux côtés de l'application principale. |

#### Étape 1 — Configurer {#step-1--configure-11}

Récupérez d'abord le format de la future URL du service secondaire : c'est `https://$SERVICE-api-$PROJECT_NUMBER.$REGION.run.app`. Affichez-la et collez-la dans le job cron ci-dessous :

```bash
echo "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"
```

```hcl
additional_services = [{
  name  = "api"                 # becomes service $SERVICE-api, URL injected as API_URL
  image = "nginx:alpine"
  port  = 80
}]

additional_containers = [{
  name    = "sidecar"           # runs inside the main revision
  image   = "curlimages/curl:8.11.1"
  command = ["sh", "-c"]
  args    = ["while true; do sleep 3600; done"]
}]

cron_jobs = [{
  name     = "sibling-probe"    # job $SERVICE-sibling-probe, trigger $SERVICE-sibling-probe-trigger
  schedule = "0 3 * * *"        # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # %%{ escapes HCL's template syntax; curl receives %{http_code}
  args     = ["curl -sS -o /dev/null -w 'SIBLING_HTTP=%%{http_code}\\n' --max-time 30 <sibling-url-from-above> || echo SIBLING_UNREACHABLE"]
}]

vpc_egress_setting = "ALL_TRAFFIC"   # Group 15 — REQUIRED for the internal-only sibling to be reachable (see Watch out for)
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Crée le service secondaire, le job cron et son déclencheur de planification, ainsi qu'une nouvelle révision à deux conteneurs du service principal (~4 à 6 min).

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
# The sibling service exists with internal-only ingress
gcloud run services describe "$SERVICE-api" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "ingress"

# Its URL was injected into the main container
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers)" | grep -A1 API_URL

# The main revision now has two containers
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[].name)"

# Scheduler trigger and job
gcloud scheduler jobs describe "$SERVICE-sibling-probe-trigger" --project="$PROJECT" --location="$REGION" \
  --format="value(schedule,state)"                    # expect 0 3 * * *   ENABLED

# Run the job now and read its result
gcloud run jobs execute "$SERVICE-sibling-probe" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-sibling-probe\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect SIBLING_HTTP=200
```

Depuis votre station de travail, le service secondaire n'est **pas** joignable — il est réservé à un usage interne : `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` renvoie 404. Unleash ignore `API_URL` et le sidecar ; ils servent uniquement à démontrer le mécanisme.

*Vérifié sur `App_CloudRun`, son Groupe 7 (service secondaire, sidecar, job cron) ; les jobs d'initialisation du cron et de l'appelant également sur `Odoo_CloudRun`, Groupe 13 ; non réexécuté sur Unleash.*

**`initialization_jobs` (également dans ce groupe).** Sa valeur par défaut est `[]`, ce qui signifie *utiliser la liste des jobs de la configuration d'Unleash* : un job, `db-init`, exécutant `create-db-and-user.sh` dans `postgres:15-alpine` avec `DB_PASSWORD` et `ROOT_PASSWORD` provenant de Secret Manager. Il attend la base de données, crée ou redéfinit le mot de passe du rôle, crée la base de données dont il est propriétaire et accorde les privilèges ; il enregistre l'arrêt de son proxy Cloud SQL en tant qu'intercepteur (trap) `EXIT` avant son premier `exit`. Lisez sa dernière exécution :

```bash
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
  --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E "Database|Role|Privileges|completed"
```

Votre propre exécution de `initialization_jobs` s'exécute à côté de ce job ; seul un job nommé lui-même `db-init` le remplace. Le schéma d'Unleash n'est pas créé par un job : le serveur le migre au démarrage.

#### Pour aller plus loin {#explore-further-11}

- Définissez `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (la valeur par défaut), ré-appliquez et relancez le job : il affiche désormais `SIBLING_HTTP=404`. L'URL injectée est le nom d'hôte public `run.app` du service secondaire, de sorte qu'avec l'accès par plages privées, l'appel n'entre jamais dans le VPC et le service secondaire interne le rejette.
- Définissez `paused = true` sur le job cron et confirmez que l'état du planificateur devient `PAUSED` tandis que le job reste exécutable manuellement.

#### Points de vigilance {#watch-out-for-11}

- Les jobs d'initialisation s'exécutent pendant l'apply, avant le service ; les jobs cron s'exécutent selon un calendrier et ne bloquent jamais l'apply.
- `additional_services` héritent de `cpu_always_allocated` ; avec un processeur toujours actif (always-on), ils ont besoin d'au moins 1000m / 512Mi (les valeurs par défaut).
- Dans les chaînes HCL, `%{` démarre une directive de modèle — échappez-la sous la forme `%%{`.
- Un sidecar doté de `mount_nfs = true` monte le partage à **son propre** `nfs_mount_path` (par défaut `/data/db`), et non au chemin du conteneur principal.

#### Rétablir {#revert-11}

```hcl
additional_services   = []
additional_containers = []
cron_jobs             = []
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
```

Le service secondaire, le job et le déclencheur sont supprimés, et la révision principale revient à un seul conteneur.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes `/health` d'Unleash à son temps de démarrage, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/health` · ajouter une alerte sur le volume de requêtes · voir quelles variables de sonde sont dynamiques.
**Temps :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage de Cloud Run. Unleash expose /health pour les tests de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage de Cloud Run transmise à Unleash_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité de Cloud Run transmise à Unleash_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Quelles variables de sonde sont dynamiques.** La configuration d'Unleash transmet `startup_probe` et `liveness_probe` au socle, et le socle construit les sondes de la révision à partir de ces deux éléments. `startup_probe_config` et `health_check_config` sont également transférés mais **ne sont pas** utilisés pour les sondes — les modifier ne change rien. Les deux paires utilisent HTTP `/health` par défaut.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "unleash-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
  per_series_aligner = "ALIGN_RATE"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (quand `support_users` est défini) et votre politique d'alerte, et déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité sur `/health` avec `periodSeconds: 60`, la sonde de démarrage inchangée (`/health`, `failureThreshold: 30`) ; un test de disponibilité `$SERVICE-uptime-check` sur `/health` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-unleash-request-volume`. Dans la console, **Monitoring → Uptime checks** (Tests de disponibilité) montre que le test réussit depuis plusieurs régions en quelques minutes.

*Vérifié sur `Odoo_CloudRun`, Groupe 14 (test de disponibilité et politique d'alerte créés) ; non réexécuté sur Unleash.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et ré-appliquez : le test de disponibilité est supprimé. C'est délibéré — un test ciblant un service à mise à l'échelle à zéro le signale soit comme arrêté pendant qu'il dort, soit le maintient éveillé et le facture silencieusement comme toujours actif.
- Modifiez `startup_probe_config` (par exemple `failure_threshold = 5`) et observez l'absence de changement sur la révision — confirmant que `startup_probe` est la variable active.

#### Points de vigilance {#watch-out-for-12}

- Maintenez les sondes sur `/health`. Les API d'administration et client d'Unleash (`/api/admin/*`, `/api/client/*`) nécessitent un jeton, de sorte qu'une sonde placée à cet endroit obtient une erreur 401 et la révision ne devient jamais prête.
- Ne raccourcissez pas trop la fenêtre de démarrage : sur une base de données fraîche, ou après une montée de version, Unleash exécute ses migrations avant que `/health` ne réponde. La valeur par défaut autorise 30 s plus 30 × 10 s.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors même que le service se porte bien.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 15 — Accès et réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** contrôler qui peut accéder au service et comment il se connecte à l'extérieur, et interpréter correctement les erreurs 404 de Cloud Run.

**Vous allez :** restreindre l'ingress à l'interne et observer la 404 d'ingress interne · acheminer tout l'egress par le VPC · épingler le réseau par son nom · découvrir les trois types de 404.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_name` | `""` | Oui | VPC à rattacher ; vide = découvre le réseau `Services_GCP`. |

#### Étape 1 — Configurer {#step-1--configure-13}

Recherchez le réseau utilisé actuellement par le service, puis épinglez-le explicitement et restreignez l'ingress :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
ingress_settings   = "internal"                  # no direct internet access
vpc_egress_setting = "ALL_TRAFFIC"               # all outbound traffic through the VPC
network_name       = "<services-gcp-network>"    # the network shown above, e.g. vpc-network-<tenant-prefix>
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Met à jour l'ingress du service et crée une nouvelle révision suite à la modification de l'egress / du réseau (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 404
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

Trois 404 différentes se présentent comme une « 404 sans logs de conteneur » ; le titre permet de les différencier :

| Titre | Signification | Correctif |
|---|---|---|
| `404 Not Found` (la page de l'application) | Le chemin n'existe pas dans l'application | Utiliser un chemin valide |
| `Error 404 (Not Found)!!1` (la page de Google) | `run.invoker` manquant pour l'appelant, ou chemin géré par le front-end (`/healthz`) | Vérifier `gcloud run services get-iam-policy` ; éviter `/healthz` de l'extérieur |
| `404 Page not found` | L'ingress a rejeté la requête (interne uniquement) | Appeler depuis l'intérieur du VPC ou assouplir `ingress_settings` |

Avec un ingress `internal`, tous les SDKs et navigateurs situés hors du VPC perdent également l'accès à Unleash – seuls les appelants situés dans le VPC (ou passant par l'équilibreur de charge du Lab 10, avec `internal-and-cloud-load-balancing`) peuvent encore l'atteindre.

*Vérifié sur `App_CloudRun`, son Groupe 15 ; non re-exécuté sur Unleash.*

#### Pour aller plus loin {#explore-further-13}

- Avec un ingress `internal`, ajoutez le job cron du Lab 13 pointant vers `$SERVICE_URL/health` : depuis l'intérieur du VPC avec un egress `ALL_TRAFFIC`, il obtient un code 200.
- Unleash ne dispose pas d'endpoint d'écho de requêtes, les modifications d'egress sont donc invisibles de l'extérieur : l'ingress régit qui accède à Unleash, tandis que l'egress détermine uniquement la manière dont Unleash se connecte à l'extérieur (webhooks, intégrations).

#### Points de vigilance {#watch-out-for-13}

- `PRIVATE_RANGES_ONLY` envoie les appels vers des adresses *publiques* (y compris l'URL `run.app` d'un autre service) directement sur Internet, en dehors du VPC. Les cibles internes uniquement les rejettent alors (Lab 13).
- `ALL_TRAFFIC` modifie l'adresse IP sortante de l'application pour utiliser l'adresse Cloud NAT du VPC.
- Épingler `network_name` sur un réseau autre que `Services_GCP` désactive la découverte de la base de données partagée et du serveur NFS, et le plan échoue si l'application en a besoin.

#### Rétablir {#revert-13}

```hcl
ingress_settings   = "all"
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
network_name       = ""
```

---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** observer exactement ce que le module transmet à l'application concernant Redis, et l'impact de la définition d'un mot de passe.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active la configuration Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Unleash ne nécessite pas Redis ; laissez sur false sauf en cas d'intégration d'une instance Redis externe. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true (par exemple, '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide – vérifiez les deux dans la même sortie.
Unleash n'intègre pas Redis en natif : ces variables parviennent au conteneur sans qu'aucun processus ne les lise, le service continue donc de fonctionner exactement comme avant. Notez que `enable_redis = true` avec un `redis_host` vide s'appuie sur la VM NFS, qui héberge également Redis.

*Vérifié sur `Odoo_CloudRun`, Groupe 21 (Redis dans le formulaire de ce module ; `REDIS_HOST` injecté) ; non re-exécuté sur Unleash.*

#### Pour aller plus loin {#explore-further-14}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car aucun hôte de repli n'est disponible.

#### Points de vigilance {#watch-out-for-14}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire elle-même l'URL à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas. Des valeurs incorrectes empêchent l'application de se connecter tout en permettant au déploiement de réussir.
- Laissez `enable_redis = false` désactivé pour Unleash, qui n'utilise pas Redis ; l'activer ajoute uniquement des variables et une dépendance envers la VM NFS.

#### Rétablir {#revert-14}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` est restitué et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ / DATA_WRITE / ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui – les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour le VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier requiert `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide (par exemple, ['10.0.0.0/16']). |
| `vpc_sc_dry_run` | `true` | Oui | Si activé, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées – recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, les logs affichent `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit néanmoins.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. *Vérifié sur `Odoo_CloudRun`, Groupe 22 (appliqué alors que le service renvoyait toujours des 200) ; non re-exécuté sur Unleash.* Un périmètre réellement créé autour d'un déploiement Unleash n'est que du *code*. Lorsque le VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** – le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-15}

- Lisez un secret (`gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"`) et repérez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) – elle n'existe que si la journalisation d'audit est activée. Chaque lecture du jeton d'administration d'Unleash devient ainsi imputable.

#### Points de vigilance {#watch-out-for-15}

- `vpc_sc_dry_run = false` lors d'une première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, le VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

### Lab 99 — Paramètres du module (Groupe 99) {#lab-99--module-settings-group-99}

> **Objectif :** accorder au compte sous lequel s'exécute Unleash un rôle de projet supplémentaire, et comprendre pourquoi sa suppression ultérieure ne le révoque pas.

**Vous allez :** ajouter un rôle · le relire sur la politique IAM du projet · le supprimer de la liste et retirer le binding manuellement.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `additional_cloudrun_sa_roles` | `[]` | **Non** | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. |

Unleash ne nécessite aucun rôle supplémentaire : il communique uniquement avec sa base de données et avec Secret Manager, ce que le socle accorde déjà. Ce lab illustre le mécanisme pour un module qui en a besoin.

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
additional_cloudrun_sa_roles = ["roles/cloudtrace.agent"]   # a harmless, read-mostly example
```

Owner, Editor, `roles/iam.*`, `roles/resourcemanager.*`, `roles/orgpolicy.*`,
`roles/accesscontextmanager.*` et `roles/billing.*` sont refusés lors du plan, de même que tout ce qui n'a pas la forme `roles/<name>`.

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Un `gcloud projects add-iam-policy-binding` ponctuel s'exécute pour le compte sous lequel s'exécute Unleash — le compte partagé du tenant `cloudrun-sa-…`, ou le compte dédié du Lab 2. Pas de nouvelle révision.
Environ 1 à 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members:serviceAccount:$SA" --format="value(bindings.role)" | grep cloudtrace
# expect roles/cloudtrace.agent
```

*Code uniquement* — aucun test de groupe n'a exercé cette variable ; le comportement ci-dessus est lu à partir de `App_CloudRun/prerequisites.tf` (`inline_cloudrun_sa_additional_roles`).

#### Pour aller plus loin {#explore-further-16}

- Comparez la liste des rôles du compte partagé avec celle d'un compte dédié (Lab 2) : sur le compte partagé, le rôle supplémentaire est visible par toutes les applications du tenant.

#### Points de vigilance {#watch-out-for-16}

- **Les attributions sont en création seule.** La suppression d'un rôle de la liste ne le révoque pas — le module n'exécute jamais `remove-iam-policy-binding`, afin qu'un teardown ne puisse pas retirer un rôle dont une autre application dépend.
- Sur le compte **partagé**, le rôle s'applique à toutes les applications Cloud Run du tenant.

#### Rétablir {#revert-16}

```hcl
additional_cloudrun_sa_roles = []
```

Retirez ensuite le binding vous-même :
`gcloud projects remove-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="roles/cloudtrace.agent" --condition=None`.

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les entrées des instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non un edit `gcloud` manuel (un edit manuel serait annulé lors du apply suivant). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** — par exemple avant un changement `application_version`, étant donné qu'Unleash migre son schéma vers l'avant au démarrage : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée est généralement en IP privée uniquement, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service always-on consomme du quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro révision tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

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

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU et de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 14) — aucun n'existe par défaut ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 15) — erreur 404 de l'application, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le front-end tel que `/healthz`), ou erreur 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais l'application est cassée :** `/health` est le signal de disponibilité (readiness) ; pour prouver le bon fonctionnement du chemin de la base de données de bout en bout, listez les indicateurs (flags) avec le jeton administrateur (`$SERVICE_URL/api/admin/projects/default/features`). Un `401` à cet endroit avec un `/health` sain signifie que le jeton d'amorçage n'a pas été initialisé.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` qui suit correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Service dépendant inaccessible (`404` de l'intérieur) :** `additional_services` sont réservés à un usage interne et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 13).
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 16). Unleash n'utilise pas Redis, cela ne peut donc pas le perturber.
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` à travers le front-end ; utilisez `/health` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro ou n'a jamais été activé.
- **Données manquantes après un redémarrage :** Unleash conserve tout dans PostgreSQL ; si les indicateurs ont disparu, le service pointe vers une autre base de données (vérifiez `DB_NAME` sur la révision) plutôt que vers des fichiers perdus (Lab 11).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour être effectives après le apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes s'activent avant toute modification (Labs 5, 2, 10).
- **Échec du build ou de la mise en miroir d'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec sous Cloud Build → Historique (History).
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière activée, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux au démarrage à froid :** le quota de CPU Cloud Run régional est épuisé par les services always-on ; réduisez la voilure des autres services avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les subtilités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (supprimer)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket disparaissent avec lui) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 99 | Rôle supplémentaire accordé au compte `cloudrun-sa-…` **partagé** | `gcloud projects remove-iam-policy-binding` (expliqué dans le Lab 99) |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou à supprimer intentionnellement |
| Lab 22 | Règle d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec l'erreur `resourceInUseByAnotherResource` sur le réseau peu après la suppression du service, GCP est encore en train de libérer les réservations d'IP serverless du service — patientez 20 à 30 minutes et relancez **Delete** (supprimer).

---

### Notes propres à Unleash pour les tâches 3 à 6 {#unleash-specific-notes-for-tasks-36}

- **Day-2 — première connexion.** Connectez-vous en tant que `admin` avec le mot de passe généré (Task 2) et créez des utilisateurs nommés avant toute autre chose.
- **Day-2 — tokens.** Attribuez à chaque application son propre token client ou frontend depuis l'interface ou `/api/admin/api-tokens`. Le token admin de bootstrap dans `secret-…-unleash-admin-token` dispose de droits d'administration pour tous les projets et environnements.
- **Day-2 — URL publique.** Le module ne définit aucun `UNLEASH_URL` ; configurez `service_url_env_var_name =
  "UNLEASH_URL"` (Lab 12) si les liens générés par Unleash doivent porter la véritable adresse.
- **Dépannage — la révision ne devient jamais prête.** Lisez les lignes de démarrage `Starting Unleash on
  :4242`, `DB host : …` et `Found Unleash entry point: …`. `DB host : /cloudsql/…` est le chemin de socket attendu. La présence de `ECONNREFUSED 127.0.0.1:5432` signifie que `DB_HOST` était vide, le point d'entrée s'est donc replié sur le loopback — vérifiez que le volume Cloud SQL est toujours monté (`enable_cloudsql_volume = true`).
- **Dépannage — échec de `db-init`.** Ses logs affichent d'abord `DB_HOST`, `DB_USER` et `DB_NAME`, puis `Waiting for database... (n/60)`. Soixante tentatives échouées signifient que le job n'a pas pu joindre l'instance ; `ERROR: ROOT_PASSWORD is not set` signifie que le secret du mot de passe root n'a pas été injecté.
- **Suppression.** La suppression du déploiement supprime la base de données d'Unleash ainsi que tout son contenu — feature flags, stratégies, utilisateurs, tokens. Exportez au préalable (Lab 7) si vous risquez d'en avoir besoin.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais dans le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) pour décider quels indicateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le parcours de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est obtenue par tout déploiement automatisé ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais demandée d'office par une chaîne de dépendances automatisée. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services sur la plateforme. Métadonnées uniquement. |
| `credit_cost` | voir `75` | **Non** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si défini à true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez à true pour qu'il soit listé publiquement dans le catalogue ; à false pour le restreindre aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Exige que le module Services_GCP soit déployé avant ce module. Lorsque défini à true, le déploiement échoue lors de la phase de plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez à false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs pouvant afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs chargés d'assurer le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | Adresse e-mail du compte de service dont l'identité doit être empruntée lors des appels aux API GCP depuis des scripts shell. Laisser vide pour utiliser les identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez à 0 pour désactiver le nettoyage. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole non HTTP/loopback que la communication de service à service Cloud Run ne peut pas acheminer, par exemple une base MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (`cpu_request`, `mem_request` facultatifs). |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué échoue rapidement lors de l'apply au lieu de stagner jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins à la durée maximale du job multipliée par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Oui | ID de secrets Secret Manager pour lesquels le SA de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts post-installation écrivent des valeurs dans SM. Laisser vide en cas de déploiement autonome. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR du sous-réseau primaire du VPC **intégré** (en mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | voir `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des labels de coûts, et exécuter Unleash avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid (cold starts), voir ce qu'apporte l'image personnalisée par rapport à l'image préconstruite, et répartir le trafic entre les révisions |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL de `run.app` et placer une authentification Google devant l'interface utilisateur d'Unleash — et comprendre pourquoi cela perturbe les clients SDK |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée selon ses identifiants vers Secret Manager, et étiqueter/annoter le service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et comprendre le fonctionnement d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Déposer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Unleash, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un point de montage GCS Fuse, prouver qu'un fichier survit à une nouvelle révision, et comprendre pourquoi Unleash n'a besoin ni de l'un ni de l'autre |
| Lab 12 — Backend de base de données | Identifier la base de données et les identifiants de l'application, ajouter des alias de variables d'environnement correspondants, et exécuter de bout en bout une rotation automatique de mot de passe |
| Lab 13 — Jobs Cron, services additionnels et sidecars | Ajouter un job Cloud Run planifié, un service Cloud Run sémantiquement lié (sibling) et un sidecar intégré à la révision, et prouver que ce service n'est accessible que via le VPC |
| Lab 14 — Observabilité et santé | Ajuster les sondes `/health` d'Unleash, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 15 — Accès et mise en réseau | Restreindre le trafic entrant, acheminer tout le trafic sortant (egress) par le VPC, et différencier les trois types d'erreurs 404 de Cloud Run |
| Lab 16 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment la modification de `redis_auth` les fait évoluer |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
| Lab 99 — Paramètres du module | Attribuer un rôle de projet supplémentaire au compte sous lequel s'exécute Unleash, et comprendre pourquoi sa suppression ne le révoque pas |
