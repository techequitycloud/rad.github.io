---
title: "Zitadel sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Zitadel sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Zitadel_CloudRun.md @ ce7fdd13 sha256:058c93abc510 -->

# Zitadel sur Cloud Run — Guide de lab {#zitadel-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Zitadel_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 45 minutes, dont une grande partie passée à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; ensemble des labs de bout en bout environ 7 heures.

ZITADEL est une plateforme de gestion des identités et des accès (IAM) open source : un fournisseur d'identité OpenID Connect / OAuth 2.0 et SAML doté de la multilocation, d'une console de gestion et d'API gRPC/REST, écrite en Go. Le module **Zitadel on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) sur le port 8080, adossé à une base de données PostgreSQL 15 sur Cloud SQL accessible via le socket Cloud SQL. Il s'agit d'un wrapper léger : les éléments spécifiques à ZITADEL proviennent de la configuration de l'application Zitadel partagée — une image personnalisée construite `FROM ghcr.io/zitadel/zitadel` (une version `latest` est épinglée à `v4.23.2`) avec un petit shell greffé pour permettre l'exécution d'un script de démarrage ; ce script associe les variables injectées `DB_*` aux paramètres de base de données de ZITADEL, déduit le domaine externe à partir de l'URL du service et effectue ce que fait `zitadel start-from-init`, ce qui crée le schéma et la première instance ; deux secrets générés (la **masterkey** de 32 caractères qui chiffre les secrets stockés de ZITADEL, et le **mot de passe du premier administrateur**) ; le job `db-init` qui crée la base de données et le rôle ; et un bucket `storage`. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_CloudRun. ZITADEL conserve l'intégralité de son état dans PostgreSQL ; il n'utilise aucun système de fichiers partagé ni Redis.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités d'identité de ZITADEL. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris en vous connectant en tant qu'administrateur généré. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du module socle partagé et de déploiements antérieurs de ce catalogue. Tous les étapes n'ont pas été réexécutées sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer ZITADEL avec les valeurs par défaut, vous connecter en tant qu'administrateur généré et trouver chaque ressource créée | 30–45 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter ZITADEL sous son propre compte de service afin qu'aucune autre application ne puisse lire sa masterkey | 20–25 min | Non | Isolation seule : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description, incrémenter `application_version`, et tracer la nouvelle image et la nouvelle révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi ZITADEL conserve une instance chaude toujours allouée, et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active, déjà définie par défaut) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, et comprendre pourquoi l'IAP ne convient pas aux points de terminaison publics d'un fournisseur d'identité | 15–30 min | Non | IAP seul : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs dont les noms évoquent des identifiants basculer automatiquement vers Secret Manager | 20 min | Négligeable | Aucune |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer l'autorisation binaire (Binary Authorization) et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (présentés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer ZITADEL derrière un équilibreur de charge HTTPS global et un WAF, et comprendre pourquoi son domaine externe doit suivre | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse, et prouver qu'un utilisateur créé survit à un redémarrage sans aucun stockage partagé | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et l'utilisateur réellement créés par le socle, et exécuter une rotation automatique de mot de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job après le job intégré `db-init`, et ajouter un job planifié qui vérifie le point de terminaison de santé | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de ZITADEL sur `/debug/healthz`, créer un test de disponibilité et une règle d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis le module injecterait, et pourquoi ZITADEL les ignore toutes | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour le VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer ZITADEL depuis la plateforme RAD, vous connecter en tant qu'administrateur généré et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres — y compris tout ce qui concerne les labs de fonctionnalités — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET`, `ADMIN_SECRET`, `MASTERKEY_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les champs indiqués par le nom du lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Update-safe vs not.** Les champs signalés comme update-safe (colonne **Update-safe** du tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources, par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer les règles de mise à jour sécurisée) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison non valide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** avant de commencer le lab suivant, sauf si un lab indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos entrées précédentes et celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Verify by reading the deployed object back.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient correctement sans aucun effet ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Appendix](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Zitadel (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image avec Cloud Build, crée les secrets du mot de passe de la base de données, de la clé principale (*masterkey*) et du mot de passe administrateur (*administrator-password*), exécute le job `db-init` (il crée la base de données PostgreSQL et un rôle avec `CREATEDB` et `CREATEROLE`), et démarre le service. Au premier démarrage, `start-from-init` crée le schéma et la première instance — l'organisation `ZITADEL` avec un administrateur humain `zitadel-admin` dont le mot de passe est le secret généré. Les premiers déploiements prennent environ **15 à 30 minutes** (Cloud SQL est ignoré lorsque `Services_GCP` fournit déjà l'instance).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~zitadel" --format="value(metadata.name)" --limit=1)
   PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
   SERVICE_URL="https://$SERVICE-$PROJECT_NUMBER.$REGION.run.app"   # the domain ZITADEL was initialised with
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~zitadel-admin-password" --format="value(name)" --limit=1)
   MASTERKEY_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~zitadel-masterkey" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "SQL: $SQL_INSTANCE"
   ```

   **Utilisez cette `SERVICE_URL`, et non `status.url`.** Cloud Run attribue à un service deux adresses `run.app` ; ZITADEL ne répond que sur celle avec laquelle il a été initialisé (la forme avec le numéro de projet, que le module renvoie sous la forme `service_url`). L'autre renvoie une erreur 404 — le test enregistré a mesuré exactement cela lors de la découverte OIDC.

La base de référence avec les valeurs par défaut : 2 vCPU / 4 GiB, une instance toujours chaude (`min_instance_count = 1`) et un processeur toujours alloué (`cpu_always_allocated = true`), jusqu'à cinq instances, le socket Cloud SQL monté (`enable_cloudsql_volume = true`), aucun partage NFS, aucun Redis, du HTTP/1 en clair vers le conteneur (`container_protocol = "http1"`), et trois buckets : `gcs-$SERVICE-data` (provenant de `storage_buckets`), `gcs-$SERVICE-storage` (ajouté par la configuration de Zitadel ; rien ne le monte) et le bucket de sauvegardes du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID de projet GCP dans lequel toutes les ressources du module sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de locataire (tenant) utilisé pour la dénomination des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques en minuscules, sans tirets (par ex. prod, dev, t1) — la limite est fixée par la contrainte de GCP sur la longueur des ID de compte de service (30 caractères max). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que ZITADEL est opérationnel et répond sur son propre domaine :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/debug/healthz"                       # expect 200
   curl -s "$SERVICE_URL/.well-known/openid-configuration" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['issuer']); print(d['jwks_uri'])"
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ui/console"                         # expect 200
   ```

   Résultat attendu : l'émetteur (*issuer*) est égal à `$SERVICE_URL`. Les sondes de démarrage et de vivacité sont de type HTTP `GET /debug/healthz`.

2. Vérifiez le câblage de démarrage dans le journal :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep "cloud-entrypoint"
   ```

   Résultat attendu : `DB: Cloud SQL Unix socket (/cloudsql/…) ssl=disable`, puis `EXTERNALDOMAIN=<your service host> EXTERNALSECURE=true PORT=8080 tlsMode=external …` et `Handing off to: /app/zitadel start --masterkeyFromEnv --tlsMode external`. L'indicateur `--tlsMode` est dérivé intentionnellement de `ZITADEL_EXTERNALSECURE` : un indicateur fixe dans l'image surchargerait la variable.

3. **Connectez-vous en tant qu'administrateur.** Le module crée le premier administrateur pour vous, de sorte qu'il n'y a pas de page de configuration ouverte qu'un tiers pourrait s'approprier. Lisez le mot de passe et connectez-vous :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL/ui/console` et connectez-vous en tant que `zitadel-admin` — ZITADEL attend généralement le nom de connexion complet, `zitadel-admin@zitadel.<your service host>` (organisation `zitadel`, puis le domaine). Le module définit *password change required* sur false, ce qui vous permet d'accéder directement à l'application ; modifiez tout de même le mot de passe dans votre profil, car le secret reste lisible par toute personne ayant accès à Secret Manager. L'enregistrement du test n'a pas exécuté cette connexion.

4. **Conservez la clé principale en lieu sûr et ne la faites jamais pivoter.** `$MASTERKEY_SECRET` chiffre les secrets que ZITADEL stocke dans sa base de données (clés de signature, secrets clients IdP, mots de passe SMTP). Une nouvelle valeur les rendrait illisibles. Sauvegardez-la en même temps que la base de données (Lab 7).

Synthèse de ce que la base de référence a provisionné, en une seule vue :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
gcloud secrets list --project="$PROJECT" --filter="name~zitadel OR name~$SERVICE" --format="value(name.basename())"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendez-vous à trouver le job `db-init` (ainsi que les jobs de base de données et de sauvegarde du socle), la clé principale (*masterkey*), les secrets du mot de passe administrateur et de la base de données, ainsi que les trois buckets répertoriés dans la tâche 1.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter ZITADEL avec son propre compte de service à moindre privilège dans un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de l'option de barrière IAM (IAM-deny fence) et les raisons pour lesquelles elle requiert un accès au niveau de l'**organisation**.
**Durée :** 20–25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) ; le seul propriétaire (Owner) d'un projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et recevant les alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journaux à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs de cette application, ce qui lui interdit de lire les secrets des autres applications et réciproquement. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement sur un déploiement en cours peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM (IAM deny policy) n'autorise que son propre compte de service et les fence_administrators à y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Requiert dedicated_service_account_id. L'acteur du déploiement a besoin des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources isolées de cette application lorsque fence_enabled est actif : quiconque déploie l'application, ainsi que les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "identity" } # lowercase keys/values
dedicated_service_account_id = "zitadel-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles associations IAM et à la création du compte dédié (lors de sa première utilisation), à des canaux de notification ainsi qu'à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes, et à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Comptez environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: zitadel-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~zitadel-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# ZITADEL still works under the new identity (masterkey + DB reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/debug/healthz"   # expect 200
```

*Vérifié le `Odoo_CloudRun` ; non réexécuté sur Zitadel.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet pour les secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application spécifique, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour examiner l'attribution par secret :
  `gcloud secrets get-iam-policy "$MASTERKEY_SECRET" --project="$PROJECT"`.
- **Barrière (visite guidée en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` fait défaut, **l'exécution échoue au moment de la planification** avec un message indiquant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` associée aux ressources de l'application ainsi qu'une règle de refus bloquant toutes les principales, à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne l'ensemble des jobs et le service ; procédez durant une période creuse. Le fait de vider ce champ ramène ZITADEL vers le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` correspond à de véritables attributions IAM sur le projet, et non à de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte génère une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé lors de l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la répercussion d'une mise à niveau de version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · identifier le nom qui ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"zitadel"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (ex. : 'zitadel') |
| `display_name` | `"Zitadel"` | Oui | Nom convivial de l'application. Affiché dans l'interface de la plateforme. (ex. : 'Zitadel') |
| `description` | voir `variables.tf` | Oui | Brève description de la finalité de l'application. (ex. : 'Zitadel IAM sur Cloud Run') |
| `application_version` | `"latest"` | Oui | Tag de version de Zitadel. À incrémenter pour déclencher la construction d'une nouvelle image et d'une nouvelle révision. (ex. : 'v4.23.2') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Zitadel (lab)"        # monitoring dashboard name
description         = "Zitadel IdP (lab)"    # recorded on the Cloud Run service
application_version = "<an exact v4 tag>"    # a ghcr.io/zitadel/zitadel tag; latest = v4.23.2
```

**Rôle des champs spécifiques à Zitadel dans ce groupe :** `display_name` atteint la fondation via la configuration de Zitadel et nomme le tableau de bord de surveillance ; `description` est fusionné par le wrapper pour devenir la description du service Cloud Run. Aucun des deux ne modifie les éléments internes de ZITADEL. `application_version` devient le tag de l'image de base du build personnalisé.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** en mode avancé. Une modification de version exécute Cloud Build et crée une nouvelle révision ; les noms sont mis à jour en place. Aucune ressource n'est détruite. Lors du premier démarrage de la nouvelle révision, `start-from-init` exécute les propres étapes de configuration de ZITADEL (migrations de schéma) avant de traiter les requêtes. Pensez à effectuer une sauvegarde au préalable (Lab 7) — le retour arrière (rollback) d'une révision n'annule pas une migration.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # …/zitadel:<your tag> (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/debug/healthz"
```

Vos utilisateurs et projets sont toujours présents : les données se trouvent dans Cloud SQL. *Mise à niveau de version, build personnalisé et nouvelle révision vérifiés sur `App_CloudRun` et `Odoo_CloudRun` ; non réexécutés sur Zitadel.*

#### Pour aller plus loin {#explore-further-1}

- Conservez `application_version = "latest"` : le build épingle `v4.23.2`, de sorte que `latest` ne dévie pas par rapport aux versions amont. Lisez le condensé (digest) avec `gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, bien que le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; une modification crée un tout nouveau service, une nouvelle base de données, ainsi que de nouveaux buckets et secrets (incluant une **nouvelle clé principale**), tout en abandonnant ou en détruisant les anciens.
- `application_name` additionné de `tenant_id` doit respecter la limite de 63 caractères pour le nommage — une vérification au moment de la planification rejette les noms trop longs.
- Consultez les notes de version de ZITADEL avant un saut de version majeure (v2 vers v3 et versions ultérieures modifiant la connexion et les commandes de démarrage) ; le retour à une version antérieure (downgrade) n'est pas pris en charge en amont.

#### Rétablir {#revert-1}

Rétablissez `display_name = "Zitadel"` et la valeur par défaut `description`. Laissez `application_version` sur le tag vers lequel vous avez migré.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement ZITADEL, comprendre pourquoi il conserve une instance
> active et toujours allouée, et déployer en toute sécurité avec un découpage du trafic.

**Vous allez :** augmenter le CPU/la mémoire · basculer vers un CPU toujours alloué et une instance active · autoriser une
deuxième instance · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution sont dynamiques.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture
une instance 24h/24 (environ 40 $ de plus par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans ré-apply | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run est déployé. Définissez sur false pour provisionner l'infrastructure uniquement. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir des sources avec Cloud Build. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Zitadel par défaut. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Zitadel requiert au moins 2Gi pour un fonctionnement fiable. (par ex., '4Gi') |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Défini à TRUE par défaut pour Zitadel : il exécute en continu des projections d'événements en arrière-plan et un nettoyage planifié (expiration des jetons/sessions) qui doivent progresser entre les requêtes. Une facturation basée sur les requêtes réduirait ces processus à ~0 CPU en cas d'inactivité, bloquant la mise à jour des projections. Maintenez à true avec min_instance_count>=1. |
| `container_resources` | `null` | Oui | Limites de ressources CPU et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mi ou Gi (par ex., '4Gi'). Lorsqu'elle est définie, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Zitadel utilise 1 par défaut afin que ses projections d'événements en arrière-plan continuent de s'exécuter entre les requêtes et pour éviter la lenteur d'un démarrage à froid (configuration du schéma/migrations via start-from-init) ; une mise à l'échelle à zéro (0) suspendrait le traitement des projections. |
| `max_instance_count` | `5` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coût. Doit être >= min_instance_count. (par ex., 5) |
| `container_port` | `8080` | Oui | Port TCP sur lequel Zitadel écoute à l'intérieur du conteneur. Zitadel dessert gRPC + REST (HTTP/2) sur le port 8080. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé). |
| `timeout_seconds` | `300` | Oui | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour des connexions sécurisées par socket Unix PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour Zitadel (image Docker Hub). |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true      # already the default: event projections run between requests
min_instance_count   = 1         # already the default: no slow cold start for a sign-in
max_instance_count   = 2
timeout_seconds      = 600
service_labels       = { tier = "identity" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

ZITADEL intègre déjà une instance active et toujours allouée : ses projections d'événements et ses
nettoyages s'exécutent en arrière-plan, et une page de connexion qui nécessite un démarrage à froid pour s'afficher offre une mauvaise
expérience à toute application qui y redirige. Ce lab modifie le dimensionnement et le plafond.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre étiquette et
votre annotation. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zitadel.* Ensuite, confirmez qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête —
elle devrait répondre en moins d'une seconde au lieu de subir un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/debug/healthz"
```

#### Pour aller plus loin {#explore-further-2}

- **Découpage du trafic / canary.** Listez les révisions, puis envoyez 10 % sur la plus récente et conservez 90 % sur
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
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une
  entrée de REVISION sans `revision`, font échouer le plan.
- **CPU basé sur les requêtes avec une instance active.** Définissez `cpu_always_allocated = false` mais conservez
  `min_instance_count = 1` : l'instance reste active, mais le CPU est bridé entre les requêtes, ce qui
  retarde la mise à jour des projections en arrière-plan de ZITADEL ; les modifications effectuées via l'API peuvent prendre plus de temps à
  apparaître dans la console. *Code uniquement* — non mesuré.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester à 8080 — ZITADEL y écoute.
- `container_protocol = "h2c"` transporterait gRPC de bout en bout ; l'option par défaut `http1` dessert la
  console, les API OIDC et REST. Le changement n'a pas été testé.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; revenir à 0
  supprime le test de disponibilité.
- Plusieurs instances ne posent pas de problème : ZITADEL conserve tout son état dans PostgreSQL et chaque instance récupère la
  même clé maîtresse (masterkey) depuis Secret Manager.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 5
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

La réversion crée une révision supplémentaire ; l'instance active est maintenue, comme le prévoit le module.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de ZITADEL, et voir ce qu'une connexion
> Google en amont d'un fournisseur d'identité vient perturber.

**Vous allez :** restreindre l'ingress et observer le code 404 spécifique · choisir un mode d'egress · lire (ou
appliquer) l'IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration
externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé depuis la
Console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable sans ré-apply | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent accéder au service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **Non** | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs ayant obtenu l'accès via l'IAP. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google ayant obtenu l'accès via l'IAP. (par ex., ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/debug/healthz" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/debug/healthz` renvoie 200. *Vérifié sur
`App_CloudRun` ; non réexécuté sur Zitadel.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/debug/healthz"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de ZITADEL.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoquant et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant toute modification. C'est voulu : activer l'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur ne laisserait ZITADEL joignable par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de ZITADEL (SMTP, fournisseurs
  d'identité externes, actions) via Cloud NAT. Vérifiez que le service répond toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; une erreur 404 de ZITADEL = chemin
  incorrect ou hôte incorrect (l'autre adresse `run.app`, Tâche 1).
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec l'option `enable_cdn` du Lab 10.
- **L'IAP et un fournisseur d'identité ne font pas bon ménage.** Les applications et leurs back-ends appellent
  les points de terminaison de jeton, JWKS et de découverte de ZITADEL sans session Google, de sorte que l'IAP perturbe toutes les parties
  se fiant au service (relying parties). Utilisez-le uniquement sur une instance de lab, et préférez Cloud Armor (Lab 10) pour restreindre la
  console.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP restaure la liaison d'invocation publique.

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre de manière sécurisée la configuration et les identifiants à ZITADEL, et voir le module écarter les valeurs ayant l'apparence d'identifiants du texte brut.

**Vous allez :** ajouter des variables d'environnement en texte brut · référencer un secret existant dans Secret Manager · voir une variable au nom d'identifiant convertie automatiquement en secret.
**Durée :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte brut injectées dans la révision Cloud Run. À utiliser pour la configuration de Zitadel non sensible (par ex. &#123; ZAMMAD_RAILSSERVER_HOST = "0.0.0.0" }). |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer de secret existant. Toutes les valeurs sont traitées comme sensibles (par ex. &#123; MY_API_KEY = "secret-value" }). |
| `secret_propagation_delay` | `30` | Yes | Nombre de secondes à attendre après la création d'un secret avant de continuer (par ex. 30). |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager (par ex. « 2592000s » pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qu'exigent les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create zitadel-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  ZITADEL_LAB_MARKER = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { ZITADEL_LAB_SECRET = "zitadel-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à un nouveau secret (pour `SMTP_PASSWORD`), à des attributions IAM sur les secrets et à une nouvelle révision.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|ZITADEL_LAB_MARKER|ZITADEL_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ` et `ZITADEL_LAB_MARKER` comportent des lignes en texte brut `value:` ; `ZITADEL_LAB_SECRET` et `SMTP_PASSWORD` comportent des blocs `secretKeyRef` (pas de texte en clair) ; un secret nommé `secret-$SERVICE-env-smtp-password-...` existe. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zitadel.*

ZITADEL lit les variables `ZITADEL_*` en tant que configuration, et les vôtres sont fusionnées après celles du module, de sorte que `ZITADEL_EXTERNALDOMAIN` redéfinit ici le domaine dérivé (Lab 10). Les valeurs `ZITADEL_FIRSTINSTANCE_*` ne comptent que lors du tout premier démarrage.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez un apply : `SMTP_PASSWORD` apparaît désormais en texte clair pour toute personne disposant d'un accès en lecture au service — c'est pourquoi la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il ne s'arrête pas en erreur), et la révision échoue ensuite au démarrage car le secret ne peut pas être résolu.
- **Courrier sortant.** Le fournisseur SMTP de ZITADEL est configuré dans la console (paramètres par défaut → fournisseurs de notification) et stocké chiffré avec la clé principale (masterkey), et non dans des variables d'environnement.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus lorsqu'une instance démarre. L'ajout d'une nouvelle version d'un secret référencé ne parvient à ZITADEL que lors de la révision suivante ou du redémarrage de l'instance — c'est précisément pourquoi une nouvelle version de la clé principale (masterkey) romprait le fonctionnement.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la règle de localisation.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete zitadel-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et savoir en restaurer une.

**Vous allez :** modifier le planning et la rétention des sauvegardes · exécuter une sauvegarde à la demande et examiner le contenu de l'archive · comprendre le fonctionnement d'une restauration et la clé requise.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour la sauvegarde automatisée de la base de données (par ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde (par ex. 7). |
| `enable_backup_import` | `false` | **No** | Exécute le job `$SERVICE-backup-import` pendant l'apply, en restaurant `backup_file` dans une base de données **vide**. L'opération refuse une base de données qui contient déjà des tables. |
| `backup_source` | `"gcs"` | **No** | Source pour l'importation de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (par ex. 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. 'sql', 'gz'). |

#### Étape 1 — Configurer {#step-1--configure-5}

Modifiez d'abord uniquement le planning et la rétention, puis effectuez une sauvegarde :

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Modifie sur place le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (environ 1 minute) ; le service n'est pas touché.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" \
  --format="table(name.basename(),schedule,state)" | grep "$SERVICE"     # …-backup-schedule  30 4 * * *  ENABLED
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime dans `backups/` les archives de plus de 21 jours et conserve les trois plus récentes), ainsi qu'à un nouveau `backups/backup-<timestamp>.tar.gz` contenant un `pg_dump` de la base de données ZITADEL. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zitadel.*

**Le dump est inutile sans la clé principale (masterkey).** Tout ce que ZITADEL chiffre se trouve dans le dump sous forme chiffrée ; la clé réside dans `$MASTERKEY_SECRET`, qui ne figure pas dans la sauvegarde et est supprimée avec le déploiement. Conservez-en une copie dans un endroit aussi sûr que le dump.

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

**La clé ne se trouve pas dans la sauvegarde.** ZITADEL stocke les clés de signature, les secrets d'authentification multifacteur et les secrets des fournisseurs de connexion et des applications sous la clé `ZITADEL_MASTERKEY`. Le nouveau site doit l'obtenir lors de son **premier** déploiement ; sur un site existant, le paramètre ne change rien. Avec une autre clé, l'importation s'arrête avant de modifier quoi que ce soit. La sortie `data_key_secrets` de l'ancien déploiement nomme le secret ; lisez la valeur avec `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Trouvez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **une autre `application_name`**, la `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas ZITADEL. Avec `latest`, une sauvegarde de version 2 ou 3 aboutit sur la version 4 ; l'ancien site n'est pas touché.
   Fournissez-lui l'ancienne clé dès maintenant :

   ```hcl
   restore_data_keys = { ZITADEL_MASTERKEY = "<the old key>" }
   ```

3. Copiez le fichier d'un bucket à l'autre (ainsi, il conserve sa note concernant la clé). `<NEW_SERVICE>` est le nom de service du nouveau déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant le démarrage de ZITADEL :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l' **ancien** site et vérifiez vos projets et applications. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe figurant dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

ZITADEL est lié à son **domaine externe**. Attribuez au nouveau site le même domaine externe que l'ancien si possible (un domaine personnalisé, Lab 10). Avec une autre adresse, l'émetteur (issuer) change et chaque application qui s'authentifie via ZITADEL doit être modifiée.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur ZITADEL.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`.
- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *« already has … tables, so the backup was not restored »* (contient déjà ... tables, la sauvegarde n'a donc pas été restaurée) et la mise à jour échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- `backup_file` est un chemin à l'intérieur du bucket de sauvegardes, et non un URI. Un nom incorrect fait échouer le job d'importation, et l'apply avec lui.
- Le bucket de sauvegardes et la clé principale sont supprimés avec le déploiement. Copiez les deux avant la tâche 6.
- Une importation qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses effets, et comprendre (ou exécuter) le pipeline de build et de promotion Cloud Deploy orchestré par GitHub.

**Vous allez :** activer Binary Authorization et lire le paramètre sur le service et ses équivalents · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portée `repo`, `admin:repo_hook`), soit un identifiant d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification de Cloud Build. |
| `github_app_installation_id` | `""` | Oui | Identifiant d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD des déploiements directs Cloud Build vers un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des environnements de promotion pour le pipeline Cloud Deploy. Supprimer un environnement de la liste supprime la base de données et les buckets correspondants. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien par défaut : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

CI/CD (externe — uniquement si vous disposez d'un dépôt et de vos identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas modifiable sans recréer : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à trouver un déclencheur dont le nom contient votre locataire (tenant) et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub est uniquement orienté *code* ici (il a besoin de votre dépôt) ; il n'est pas réexécuté sur Zitadel.*

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent lors du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : lorsque le déclencheur fonctionne, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des environnements `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion dans `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien par défaut.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque environnement possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image comme le chemin direct.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont bien été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket de sauvegardes du déploiement (`gcs-$SERVICE-backups`).

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur administrateur (root) de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Stockez deux scripts dont le second dépend du premier, afin qu'un mauvais ordre échoue de manière visible :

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

Attendez-vous à voir `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zitadel.*

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour observer quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges de l'instance entière sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; appliquez. Supprimez les fichiers mis en scène : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

Ne modifiez jamais les schémas propres de ZITADEL à partir du SQL : la solution repose sur le sourcing d'événements (event-sourcing), et ses tables de lecture sont reconstruites à partir du magasin d'événements. Utilisez la console ou les API.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer ZITADEL derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'applications web, d'un CDN facultatif et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et bascule le trafic entrant) · accéder à ZITADEL sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et par injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend la majeure partie du temps) · **Coût :** oui — une règle de transfert mondiale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor placé devant un équilibreur de charge HTTPS mondial. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP mondiale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite passer à l'état `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Cloud Armor in front of ZITADEL (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/debug/healthz"                      # see below
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/debug/healthz?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/debug/healthz?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/debug/healthz"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux, et les deux URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zitadel.*

**La requête simple via l'équilibreur de charge peut ne pas renvoyer 200.** ZITADEL ne répond que sur le domaine avec lequel il a été initialisé (`ZITADEL_EXTERNALDOMAIN`, l'hôte `run.app`). Une requête pour `$LB_HOST` atteint le même conteneur avec un `Host` différent, et ZITADEL la rejette en tant qu'instance inconnue. Pour héberger ZITADEL sur le nouvel hôte, ajoutez-le en tant que domaine personnalisé de l'instance dans la console (ou définissez `ZITADEL_EXTERNALDOMAIN` avant le premier démarrage d'un nouveau déploiement) — *code uniquement*, non exécuté sur ce module.

#### Aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `auth.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["auth.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/debug/healthz" | grep -i location`.
- Laissez le CDN désactivé pour un fournisseur d'identité : ses réponses sont spécifiques à chaque utilisateur, et mettre en cache la mauvaise réponse pose un problème de sécurité.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection en action.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- L'émetteur (issuer) dans la découverte OIDC reste l'hôte `run.app` tant que le domaine de l'instance ne change pas, et chaque partie de confiance (relying party) a cet émetteur configuré. Définissez le domaine final **avant** d'enregistrer les applications.
- Le test de disponibilité (Lab 14) pointe vers le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la politique, le certificat et l'IP, et remet le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et un point de montage GCS Fuse, et prouver que les données de ZITADEL sont durables sans aucun système de fichiers partagé.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · effectuer une opération écriture-redémarrage-lecture sur un utilisateur · comprendre pourquoi `enable_nfs` reste désactivé.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés et des clés KMS ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **Non** | Provisionne et monte le volume NFS partagé. Par défaut FAUX : Zitadel ne l'utilise pas. Zitadel repose entièrement sur Postgres, aucun paramètre ZITADEL_ASSETSTORAGE_* n'est configuré nulle part dans ce module, et ni Zitadel_Common ni son point d'entrée ne font référence au chemin de montage — rien n'indique donc à Zitadel d'écrire à cet endroit. Mesuré sur Cloud Run le 2026-09-13 : après un démarrage complet, la découverte OIDC et un chargement de la console, le partage contenait ZÉRO fichier. Une mise en garde précédente selon laquelle un partage vide pouvait tout de même servir ne s'applique PAS ici, et cela a été vérifié plutôt que supposé : la VM NFS héberge également Redis, mais REDIS_HOST n'est pas défini du tout dans la révision tandis que NFS_SERVER_IP est 10.0.0.2, il n'y a donc aucune dépendance cachée. Cette variable indiquait auparavant qu'elle provisionnait du stockage « pour le stockage des pièces jointes de Zitadel », ce que le module n'a jamais câblé. La désactiver supprime une dépendance forte sur le fait que la VM NFS partagée soit EN COURS D'EXÉCUTION (RUNNING) — un véritable blocage de déploiement lorsqu'une zone subit une rupture de stock —, ainsi que le job de configuration NFS et son coût de démarrage, sans rien concéder en échange. |
| `nfs_mount_path` | `"/opt/zitadel/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS serait monté, si enable_nfs était activé. Conservé pour les opérateurs qui attachent leur propre stockage, mais Zitadel n'y écrit rien : aucun ZITADEL_ASSETSTORAGE_* n'est configuré et le chemin n'apparaît nulle part en dehors de ce fichier, de sorte que le montage d'un partage à cet endroit n'a aucun effet sur ce que Zitadel conserve. Les assets et tous les autres états résident dans Postgres. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si vrai, crée un anneau de clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si vrai, active le chiffrement CMEK sur le dépôt Artifact Registry. |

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

La configuration de Zitadel ajoute son propre bucket `storage` en plus de `storage_buckets`.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media and the /cloudsql socket
```

*La création de buckets et les montages GCS Fuse ont été vérifiés sur `Odoo_CloudRun` ; non réexécutés sur Zitadel.* ZITADEL ne lit pas `/mnt/gcs-media`.

**Opération écriture-redémarrage-lecture sur un utilisateur.** Dans la console, créez un utilisateur, puis forcez une nouvelle révision :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reconnectez-vous et recherchez l'utilisateur : il est toujours présent, car ZITADEL conserve tout dans PostgreSQL. (La prochaine **mise à jour** supprime à nouveau `LAB_RESTART` ; c'est sans conséquence.)

#### Aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Supprimer une entrée de `storage_buckets` (y compris le paramètre par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` est par défaut à vrai).
- **Laissez `enable_nfs` désactivé.** Aucun paramètre ZITADEL ne pointe vers `nfs_mount_path` ; le test de référence a mesuré zéro fichier dans le partage après un démarrage complet, une page de connexion et une découverte, et n'a trouvé aucun service Redis dépendant du serveur NFS non plus. L'activer ne fait qu'ajouter une dépendance envers ce serveur. `nfs_instance_name` et `nfs_instance_base_name` ne comptent que lorsqu'il est activé.
- `gcs-$SERVICE-storage` est créé par la configuration de Zitadel mais rien ne le monte.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et retire le point de montage.

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données créée par le socle et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Zitadel nécessite PostgreSQL. (ex. : 'POSTGRES_15') |
| `db_name` | `"zitadel"` | Oui | Nom de la base de données PostgreSQL pour Zitadel. (ex. : 'zitadel') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"zitadel"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Zitadel. (ex. : 'zitadel') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16-64. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (ex. : 90) |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

**Ce que font `db_name` et `db_user` :** rien. Ils sont transmis à la configuration de Zitadel, qui les transmet au socle, et le socle nomme toujours la base de données et le rôle d'après le service. Le script de démarrage copie `DB_NAME`, `DB_USER` et `DB_PASSWORD` dans les paramètres `ZITADEL_DATABASE_POSTGRES_*` de ZITADEL, en utilisant le même rôle à la fois comme utilisateur et comme administrateur. Les champs d'alias (`db_host_env_var_name` et associés) appartiennent au groupe 0 (Annexe) et ne figurent pas sur le formulaire.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service dédié au rotateur (environ 4 minutes).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/debug/healthz"
```

Attendez-vous à trouver une base de données et un rôle nommés d'après le service, `=== Rotation complete. New=… Old=… ===`, ainsi qu'une nouvelle version `ENABLED` dont la précédente est `DISABLED`. *Vérifié le `Odoo_CloudRun` ; non réexécuté sur Zitadel.*
ZITADEL lit le mot de passe au démarrage du conteneur, de sorte que seule une nouvelle instance utilise le nouveau ; avec l'instance par défaut toujours active (always-warm), vérifiez les logs du rotateur pour `Step 4b: Rolling a new revision` ou forcez-en un explicitement avec `gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --update-env-vars=ROTATION_CHECK="$(date +%s)"`.

**Seul le mot de passe de la base de données pivote.** La clé principale (masterkey) et le mot de passe administrateur sont des secrets distincts que la rotation ne touche jamais. Modifiez le mot de passe administrateur dans la console ; ne modifiez jamais la clé principale.

#### Pour aller plus loin {#explore-further-10}

- Comparez `DB_HOST` (le répertoire de sockets) avec `DB_IP` (l'IP privée) sur la révision. Avec le socket, le script de démarrage désactive le TLS de la base de données (le socket est déjà chiffré) ; avec `enable_cloudsql_volume = false`, il se connecterait à l'IP privée avec `sslmode=require`.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données contient toujours l'ancien. Réparez en réexécutant le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** ZITADEL v2 est ici configuré exclusivement pour PostgreSQL.
- Une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une erreur TLS — corrigez l'identifiant.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et faites un apply. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et périodiques autour de ZITADEL sans perdre le job essentiel `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter une tâche planifiée qui vérifie l'endpoint de santé · exécuter la tâche planifiée à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés pendant le déploiement pour initialiser Zitadel. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de Zitadel. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove ordering"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran after db-init' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "idp-check", schedule = "17 3 * * *", image = "curlimages/curl:8.8.0"
  command = ["/bin/sh", "-c"]
  args = ["curl -s -o /dev/null -w 'zitadel answered %{http_code}\\n' https://<your service host>/debug/healthz"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Remplacez `<your service host>` par la partie hôte de `$SERVICE_URL` (le format avec le numéro de projet).

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-idp-check` ainsi que le déclencheur du planificateur, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran after db-init"
gcloud scheduler jobs run "$SERVICE-idp-check-trigger" --location="$REGION" --project="$PROJECT"
gcloud logging read "resource.labels.job_name=\"$SERVICE-idp-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "zitadel answered 200"
```

*Jobs d'initialisation chaînés et tâches planifiées vérifiés le `Odoo_CloudRun` ; non réexécutés sur Zitadel.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et faites un nouvel apply : le job du planificateur devient `PAUSED`.
- Ajoutez `secret_env_vars` à un job pour lui attribuer un secret, comme le fait `db-init`.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc accomplir le même travail.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Les jobs d'initialisation contournent le script de démarrage de ZITADEL ; le schéma et la première instance sont créés par `start-from-init` à l'intérieur du service, et non par un job.
- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512Mo ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Les valeurs par défaut du module reviennent ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** affiner les sondes de ZITADEL, configurer un test de disponibilité (uptime check) qui vous alerte envoie des notifications et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en cours d'exécution · créer un test de disponibilité sur `/debug/healthz` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez recevoir des notifications. L'élément `min_instance_count = 1` par défaut permet déjà d'effectuer un test de disponibilité.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) de Cloud Run. Zitadel présente un démarrage lent en raison de la migration du schéma. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) de Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine le moment où le conteneur est prêt à recevoir du trafic après son démarrage. Zitadel présente un démarrage lent en raison de la migration du schéma au premier lancement. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant un nombre consécutif de fois égal à failure_threshold, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité (uptime check) Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/debug/healthz", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "zitadel-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/debug/healthz"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`/debug/healthz` répond sans session et ne dépend pas de l'en-tête `Host` de la même manière que les points de terminaison OIDC ; c'est donc le chemin approprié pour les sondes et le test de disponibilité.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte, et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : la sonde de vivacité affiche `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/debug/healthz` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-zitadel-request-volume`. Dans la console, **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions en quelques minutes. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zitadel.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est intentionnel — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est hors service pendant sa mise en veille, soit le maintient actif tout en le facturant silencieusement comme actif en permanence.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — ce qui confirme quels champs sont pris en compte dynamiquement.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors même que le service est sain.
- Ne raccourcissez pas la sonde de démarrage (HTTP `/debug/healthz`, délai de 60 s, jusqu'à 30 tentatives espacées de 15 s) : lors du premier démarrage et après une mise à niveau, `start-from-init` exécute ses étapes d'installation avant que le serveur n'écoute.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/debug/healthz"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module transmet à l'application concernant Redis, comment la définition d'un mot de passe modifie ce comportement — et pourquoi tout cela n'a aucune importance pour ZITADEL.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis en co-implantation).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Zitadel n'utilise pas Redis (toutes les données sont stockées dans PostgreSQL) ; laissez à false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'adresse IP du serveur NFS lorsque enable_redis est à true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par exemple, '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si aucun n'est requis. La définition d'une valeur MODIFIE également ce que le module socle injecte : tant que ce champ est vide, le module socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le module socle injecte REDIS_AUTH en tant que secret (SECRET) plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence de base) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.
*Vérifié sur `App_CloudRun` ; non réexécuté sur Zitadel.*

**ZITADEL ignore totalement ces paramètres.** Il conserve l'ensemble de son état, y compris ses caches, dans PostgreSQL, et ni le wrapper ni le script de démarrage ne mappent une variable Redis dans sa configuration. Avec `enable_redis = true` et un champ `redis_host` vide, l'hôte injecté est le serveur NFS partagé, ce qui implique que ce lab nécessite également l'existence de ce serveur.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a aucun hôte vers lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire elle-même l'URL à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas. Des valeurs erronées entraînent l'incapacité de l'application à se connecter, bien que le déploiement réussisse.
- Laissez `enable_redis = false` pour ZITADEL (valeur par défaut).

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

Les variables Redis disparaissent et le secret d'authentification est supprimé.

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id` et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs en mode détaillé pour tous les services GCP pris en charge. |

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

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

*Journalisation d'audit et chemin d'évitement VPC-SC vérifiés sur `App_CloudRun` ; non réexécutés sur Zitadel.*

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de sa première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un champ `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une édition manuelle `gcloud` (une édition manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée n'utilise généralement que des adresses IP privées, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une adresse IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service actif en permanence (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, ce qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte pour le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus courants. Il s'agit de diagnostics
au niveau de la plateforme qui ne changent pas selon la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
  journaux pour y déceler des erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Une valeur `container_port` incorrecte ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche définitivement la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — page 404 de l'application, page 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`), ou page 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **404 sur un service sain :** ZITADEL ne répond que sur son domaine externe. Utilisez l'adresse avec le numéro de projet `run.app` (Task 1), ou ajoutez le nouvel hôte en tant que domaine d'instance (Lab 10).
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 21).
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` à travers le frontal ; utilisez `/debug/healthz` (Lab 14). Aucun test de disponibilité du tout : le service est passé à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un cycle écriture-redémarrage-lecture (Lab 11) — un point de montage sur un mauvais chemin a l'air correct mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant toute modification (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et
  assurez-vous que tous les secrets référencés existent dans Secret Manager. Lorsqu'une barrière (fence) est active, toute identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run pour la région est épuisé par les services actifs en permanence ; réduisez la voilure des autres services avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les spécificités
de certains paramètres.

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (supprimer)) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas ; supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `zitadel-lab-marker` que vous avez créé | `gcloud secrets delete zitadel-lab-marker --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service. Patientez 20 à 30 minutes et relancez **Delete** (supprimer).

---

### Notes propres à ZITADEL pour les tâches 3 à 6 {#zitadel-specific-notes-for-tasks-36}

- **La clé maître est le joyau de la couronne.** N'ajoutez jamais de version à `…-zitadel-masterkey` et conservez une copie hors ligne avec vos sauvegardes de base de données ; sans elle, un dump restauré est illisible.
- **Un seul domaine.** ZITADEL est lié au domaine externe avec lequel il a été initialisé. Les requêtes adressées au mauvais hôte renvoient 404 ; un changement d'émetteur (issuer) perturbe toutes les parties de confiance. Choisissez le domaine final avant d'enregistrer les applications (Lab 10).
- **Mot de passe administrateur.** Le mot de passe généré reste lisible dans Secret Manager ; modifiez-le dans la console après la première connexion et restreignez l'accès en lecture à `…-zitadel-admin-password`.
- **Mise à niveau.** Définissez `application_version` sur un tag `ghcr.io/zitadel/zitadel` exact (Lab 3) ; `start-from-init` exécute les étapes de configuration au prochain démarrage. Effectuez d'abord une sauvegarde (Lab 7).
- **Suppression.** La destruction du déploiement supprime la base de données, les buckets et les deux secrets générés (`force_destroy`). Exportez la base de données et copiez d'abord la clé maître si vous pensez avoir à nouveau besoin des identités.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais dans le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **No** | URL pointant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **No** | Table explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé de Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **No** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `300` | **No** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. |
| `require_credit_purchases` | `false` | **No** | Applique une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **No** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **No** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **No** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment de l'analyse (plan) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **No** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **No** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Yes | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres informations d'identification de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application (enforcement) pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Yes | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Yes | Point de terminaison HTTP Elasticsearch pour la recherche textuelle de Zitadel. Définissez-le sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par ex. 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Yes | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `elasticsearch_password_secret` | `""` | Yes | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, il est injecté en tant qu'ELASTICSEARCH_PASSWORD et le socle accorde à la charge de travail le rôle secretAccessor sur le SA. Laissez vide pour un cluster non authentifié. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'homme pour l'interface de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Yes | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte du build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Yes | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle sidecar tel qu'un Redis dédié, un worker ou un proxy). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Yes | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). Le conteneur principal (d'entrée/ingress) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Yes | Identifiants de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `network_name` | `""` | Yes | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **No** | CIDR du sous-réseau principal du VPC **intégré** (inline) (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom de volume Cloud Run utilisé pour le montage NFS. À remplacer lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct. (par ex. 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **No** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Yes | Nom de la base de données à créer dans l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex. 'app_db') REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux socles dérivent le véritable nom de la base de données du NOM DU SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Yes | Nom d'utilisateur de la base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex. 'app_user') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent le véritable utilisateur du NOM DU SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante de PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés à partir de la configuration du module d'application lorsqu'il est appelé depuis un wrapper. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation des plugins MySQL listés dans mysql_plugins après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante de MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le temps d'attente (timeout) de la tâche propre au job multiplié par (max_retries + 1), plus une marge. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter ZITADEL sous son propre compte de service pour qu'aucune autre application ne puisse lire sa clé principale (masterkey) |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description, incrémenter `application_version`, et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner le CPU/la mémoire, comprendre pourquoi ZITADEL conserve une instance chaude toujours allouée, et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app`, et comprendre pourquoi IAP ne convient pas aux points de terminaison publics d'un fournisseur d'identité |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs nommées d'après des identifiants migrées automatiquement vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande, et voir comment fonctionne une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Déposer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer ZITADEL derrière un équilibreur de charge HTTPS global et un WAF, et voir pourquoi son domaine externe doit suivre |
| Lab 11 — Cloud Storage et NFS | Ajouter des buckets et un montage GCS Fuse, et prouver qu'un utilisateur créé survit à un redémarrage sans aucun stockage partagé |
| Lab 12 — Backend de base de données | Trouver la base de données et l'utilisateur réellement créés par le socle, et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job après le job intégré `db-init`, et ajouter un job planifié qui vérifie le point de terminaison de santé |
| Lab 14 — Observabilité et santé | Ajuster les sondes de ZITADEL sur `/debug/healthz`, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir quelles variables Redis le module injecterait, et pourquoi ZITADEL les ignore toutes |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit détaillée, et tenter d'établir un périmètre VPC-SC tout en vérifiant s'il a réellement été créé |
