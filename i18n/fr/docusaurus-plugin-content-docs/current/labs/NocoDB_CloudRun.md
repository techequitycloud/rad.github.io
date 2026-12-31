---
title: "NocoDB on Cloud Run — Guide de lab"
description: "Lab pratique : déployer NocoDB sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/NocoDB_CloudRun.md @ ce7fdd13 sha256:ceb73f218a97 -->

# NocoDB on Cloud Run — Guide de lab {#nocodb-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/NocoDB_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 et 2) environ 30 à 40 minutes, la majeure partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

NocoDB est une plateforme de base de données no-code open source : elle ajoute une interface de type tableur, des formulaires, des vues et une API REST par-dessus une base de données SQL. Le module **NocoDB on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) sur le port 8080, adossé à Cloud SQL pour PostgreSQL 15 via l'IP privée de l'instance. Il s'agit d'une surcouche légère : les éléments spécifiques à NocoDB proviennent de la configuration d'application NocoDB partagée — une image personnalisée construite `FROM nocodb/nocodb` avec un script de démarrage qui assemble la chaîne de connexion `NC_DB` de NocoDB à partir des variables de base de données de la plateforme (en encodant le mot de passe en URL et en activant SSL pour la connexion par IP privée) et définit l'URL publique ; le job `db-init` qui crée le rôle et la base de données ; et deux secrets générés, `NC_AUTH_JWT_SECRET`, qui signe les jetons de connexion de NocoDB, et le premier mot de passe du super administrateur `admin@example.com`. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

NocoDB conserve ses propres métadonnées et les tables que vous créez dans PostgreSQL. **Les pièces jointes ne le sont pas** : le module crée un bucket `uploads` et le monte sur `/usr/app/data`, où NocoDB les écrit, de sorte que les pièces jointes sont conservées dans le bucket lorsque l'instance disparaît (lab 11). La configuration de base passe à zéro lorsqu'elle est inactive.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités no-code de NocoDB. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployer une base avec les valeurs par défaut et la vérifier, y compris la création du premier compte (super administrateur) de NocoDB. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer NocoDB avec les valeurs par défaut, vous connecter en tant qu'administrateur et trouver chaque ressource créée | 25–35 min | Base | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter NocoDB sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Modifier le nom d'affichage et la description, épingler `application_version` à une version de NocoDB et tracer la nouvelle image et la nouvelle révision | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid (cold starts), choisir la source d'image en toute sécurité et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, placer la connexion Google devant NocoDB et accorder des rôles supplémentaires au compte de service | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et provenant de Secret Manager, voir une variable nommée d'après un identifiant être automatiquement déplacée vers Secret Manager, et étiqueter/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier lit une restauration | 20–30 min | Faible | Un dump personnel à restaurer (optionnel) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer NocoDB derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Voir où sont conservées les pièces jointes de NocoDB, relire le montage GCS Fuse par défaut et prouver qu'un fichier survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Voir comment NocoDB trouve sa base de données via les alias `NC_DB_*`, ajouter une extension et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Étendre la chaîne de jobs d'initialisation sans perdre `db-init`, ajouter un job Cloud Run planifié et un service Cloud Run compagnon, et prouver que le compagnon n'est accessible que via le VPC | 30–40 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de NocoDB, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Épingler le réseau VPC auquel le service se connecte | 10 min | Non | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Activer Redis pour NocoDB et voir exactement quelle variable le transporte, avec et sans mot de passe | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer NocoDB depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service déployé, le job, le bucket, le secret ou la politique.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, et savoir où les données de NocoDB persistent ou non.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des labs de fonctionnalités — sont modifiés ultérieurement à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Modifications sans risque vs avec risque.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'*Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue lors du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Vérification par lecture de l'objet déployé.** Un apply réussi (vert) prouve seulement que Terraform s'est terminé. Chaque étape de *Verify* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres appliqués avec succès qui n'ont eu aucun effet ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais dans le formulaire** — elles sont définies par la plateforme ou par un module wrapper. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **NocoDB (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image NocoDB dans Cloud Build, crée le mot de passe de la base de données, le secret JWT
   et le premier mot de passe administrateur, crée les buckets, exécute le job `db-init` (il crée le rôle et la base de données),
   et démarre le service. NocoDB crée ses propres tables lors de son premier démarrage. Les premiers déploiements prennent
   environ **15 à 30 minutes**.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~nocodb" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 1 Go, mise à l'échelle à zéro (`min_instance_count = 0`,
`max_instance_count = 3`) avec facturation du processeur uniquement pendant les requêtes, sondes de démarrage HTTP et de vivacité sur
`/api/v1/health`, **aucun** socket Cloud SQL (NocoDB se connecte à l'IP privée via SSL), ni NFS,
ni Redis, et trois buckets : `gcs-$SERVICE-data` (provenant de `storage_buckets`), `gcs-$SERVICE-uploads`
(provenant de la configuration de NocoDB) et le bucket `gcs-$SERVICE-backups` du socle. Le bucket `uploads`
est monté dans le conteneur à l'emplacement `/usr/app/data` ; les deux autres ne le sont pas.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant à 30 caractères l'ID du compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que NocoDB est en cours d'exécution. `/api/v1/health` est l'URL appelée par les deux sondes :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"   # expect 200
   ```

   La première requête après une période d'inactivité attend un démarrage à froid (cold start).

2. Lisez le câblage transmis à NocoDB :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'].startswith(('NC_','DB_','GCS_'))})"
   ```

   Attendu : `DB_HOST` et `NC_DB_HOST` sont l'IP privée Cloud SQL, `NC_DB_NAME`/`NC_DB_USER`
   correspondent aux noms préfixés par le tenant créés par le socle, `NC_PUBLIC_URL` est l'URL du service,
   et `NC_DB_PASSWORD`, `DB_PASSWORD` et `NC_AUTH_JWT_SECRET` sont des références de secrets. `NC_DB`,
   la chaîne de connexion réellement lue par NocoDB, ne figure pas dans la révision : le script de démarrage la
   construit à partir des valeurs `NC_DB_*`. `GCS_BUCKET_NAME` n'est pas utilisé (Lab 11).

3. **Connectez-vous en tant qu'administrateur.** Lors de son premier démarrage, avant que le site ne soit public, NocoDB crée
   le super administrateur `admin@example.com` avec un mot de passe généré. La section **Sorties** (Outputs) du déploiement indique
   `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec ce mot de passe. Vous pourrez ensuite le modifier dans
   NocoDB. Les visiteurs peuvent toujours créer des comptes ordinaires ; l'IAP (Lab 5) les bloque.

4. Découvrez ce que la baseline a également créé :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~nocodb" --format="value(name)"
   # the DB password, …-nocodb-jwt-secret and …-nocodb-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   Faire pivoter `NC_AUTH_JWT_SECRET` déconnecte tous les utilisateurs ; cela ne entraîne aucune perte de données.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** router les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter NocoDB avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Ce que vous allez faire :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · lire le fonctionnement de la barrière IAM-deny optionnelle et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** nul · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire (Owner) de projet seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés comme destinataires pour les alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Paires clé-valeur de libellés appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et qu'elles ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement sur un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM (IAM deny) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes pouvant toujours accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : la personne qui la déploie et les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "data" } # lowercase keys/values
dedicated_service_account_id = "nocodb-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: nocodb-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~nocodb-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-uploads" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# NocoDB still starts under the new identity (secrets and DB reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour observer l'attribution par secret :
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Barrière (visite guidée en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les autorisations de l'identité de déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une règle de refus bloquant tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération au cours d'une période creuse. Le vider remet NocoDB sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` constituent de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par l'apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier la manière dont NocoDB est nommé ainsi que la version de NocoDB qu'il exécute, et suivre un changement de version jusqu'à une nouvelle image et une nouvelle révision.

**Ce que vous allez faire :** définir un nom d'affichage et une description · épingler `application_version` à une version de NocoDB et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"nocodb"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. (ex. : 'nocodb', 'nocodb-hr') |
| `application_display_name` | `"NocoDB"` | Oui | Nom lisible par l'humain pour l'application. Affiché dans l'interface de la plateforme et la console Cloud Run. (ex. : 'NocoDB', 'NocoDB Production') |
| `application_description` | `"NocoDB on Cloud Run"` | Oui | Brève description de l'objet de l'application. (ex. : 'NocoDB sur Cloud Run') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image conteneur et utilisé pour le suivi des déploiements. (ex. : '0.204.0', 'latest') |

**Ce que chaque paramètre fait réellement dans ce module.** `application_display_name` nomme le tableau de bord de surveillance du déploiement et `application_description` devient la description du service ; tous deux passent par la configuration de NocoDB. `application_version` correspond à la version de NocoDB : la configuration de NocoDB la transmet au Dockerfile en tant que `NOCODB_VERSION`, qui sélectionne le tag `nocodb/nocodb` à partir duquel l'image est construite, et cela devient également le tag de l'image. Le paramètre par défaut `latest` suit la version la plus récente au moment du build.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "NocoDB (lab)"                  # free text, safe to change any time
application_description  = "NocoDB lab walkthrough"
application_version      = "<a NocoDB release tag>"        # a tag that exists on Docker Hub for nocodb/nocodb
```

Choisissez la version parmi les tags `nocodb/nocodb` sur Docker Hub. Aller de **l'avant** par rapport à la version que vous exécutez est la direction sûre ; NocoDB migre ses métadonnées au démarrage et ne revient pas en arrière.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Le changement de version lance Cloud Build (~3–5 min) et crée une nouvelle révision ; les champs de nom sont mis à jour sur place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/nocodb:<your tag>
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

L'étape `FROM` du journal de build nomme `nocodb/nocodb:<your tag>`. Connectez-vous à nouveau : vos bases sont toujours là, car elles résident dans Cloud SQL.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un nouveau service, une nouvelle base de données et de nouveaux secrets.
- Un tag qui n'existe pas fait échouer le build, et le service conserve la révision précédente.
- Effectuez une sauvegarde (Lab 7) avant un changement de version ; les migrations de métadonnées de NocoDB ne vont que de l'avant.

#### Rétablir {#revert-1}

```hcl
application_display_name = "NocoDB"
application_description  = "NocoDB on Cloud Run"
```

Laissez `application_version` là où il est, ou définissez `latest` (un autre build) — pas une version plus ancienne.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner NocoDB, supprimer les démarrages à froid (cold starts) si nécessaire, sécuriser la source de l'image et effectuer un déploiement avec répartition du trafic.

**Ce que vous allez faire :** augmenter le CPU/la mémoire et maintenir une instance active · étudier les paramètres de source d'image et comprendre pourquoi `prebuilt` présente des risques ici · étiqueter et répartir le trafic entre les révisions.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` facture une instance en continu ·
**Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'il fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run doit être déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur NocoDB. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image du conteneur. Utilisez 'custom' (par défaut) pour compiler une image wrapper via Cloud Build avec le mapping automatique des variables d'environnement DB_* → NC_DB_*, ou 'prebuilt' pour déployer directement l'image officielle NocoDB (nécessite une configuration manuelle NC_DB_*). (par ex. 'prebuilt' ou 'custom') |
| `container_image` | `"nocodb/nocodb"` | Oui | URI complet de l'image du conteneur à déployer. Par défaut, il s'agit de l'image officielle NocoDB provenant de Docker Hub. Remplacez-la pour utiliser une image personnalisée ou une copie mise en miroir. (par ex. 'us-docker.pkg.dev/my-project/my-repo/nocodb:latest') |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub en production. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (par ex. '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. (par ex. '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero). Plage valide : 0 à 1 000. |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1 à 1 000. |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. NocoDB utilise le port 8080 par défaut. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes autorisée par Cloud Run pour une seule requête. Plage valide : 0 à 3 600. (par ex. 300) |
| `cpu_always_allocated` | `false` | Oui | Lorsque cette option est activée (par défaut), le conteneur Cloud Run se voit allouer du CPU en permanence, et pas seulement lors du traitement des requêtes. Désactivez-la (false) pour les charges de travail à faible trafic ou sensibles aux coûts où le bridage du CPU (throttling) entre les requêtes est acceptable. Correspond au paramètre Cloud Run v2 'cpu_idle = !cpu_always_allocated'. |
| `enable_cloudsql_volume` | `false` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run sous forme de volume exposant un socket de domaine Unix pour les connexions par socket à Cloud SQL. Désactivé par défaut pour NocoDB car celui-ci construit les URL de base de données via new URL(), ce qui rejette les chemins de socket Unix — la connexion TCP par IP privée est utilisée à la place. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. (par ex. '/cloudsql') |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou blue-green. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. |

**Notes spécifiques au module.**

- `cpu_always_allocated` est défini par défaut sur **false** (facturation basée sur les requêtes), indépendamment de ce que sa description indique concernant « true (default) ». NocoDB répond aux requêtes et n'exécute rien de particulier entre celles-ci, le paramètre par défaut lui convient donc parfaitement.
- `container_image_source = "custom"` compile le Dockerfile de la configuration NocoDB, dont le script de démarrage connecte NocoDB à Cloud SQL. **`prebuilt` déploie `container_image` (`nocodb/nocodb`) sans ce script**, de sorte que `NC_DB` n'est jamais défini et NocoDB se replie sur une base de données SQLite locale sur le disque du conteneur — une application qui a l'air de fonctionner mais qui perd tout dès l'instance suivante. N'utilisez pas `prebuilt` avec ce module.
- `container_build_config` ajuste cette compilation (par exemple avec des `build_args` supplémentaires) ; la configuration NocoDB conserve le Dockerfile et le contexte dont elle a besoin.
- `enable_cloudsql_volume` (par défaut `false`) ajoute le socket Cloud SQL. NocoDB ne l'utilise pas : le script de démarrage se connecte via `NC_DB_HOST`, qui correspond dans les deux cas à l'IP privée.
- `container_port` doit rester `8080`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"
memory_limit       = "2Gi"     # large imports and big views
min_instance_count = 1         # no cold starts
max_instance_count = 3
traffic_split      = []
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '3'` et `cpu-throttling: 'true'` (CPU actif uniquement pendant les requêtes, valeur par défaut). L'appel de santé répond sans délai de démarrage à froid.

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / déploiement canary.** Envoyez 10 % du trafic vers la révision la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan (plan-time).

#### Points de vigilance {#watch-out-for-2}

- Plusieurs instances fonctionnent très bien avec les données de NocoDB, qui se trouvent dans PostgreSQL. **Les pièces jointes sont stockées dans le bucket `uploads`, que chaque instance monte** (Lab 11), de sorte qu'un fichier importé via une instance est visible depuis une autre. Ce cas n'a pas été testé avec deux instances.
- `memory_limit` doit rester supérieur ou égal à 512Mi (la limite minimale de Cloud Run gen2).

#### Rétablir {#revert-2}

```hcl
cpu_limit          = "1000m"
memory_limit       = "1Gi"
min_instance_count = 0
max_instance_count = 3
traffic_split      = []
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de NocoDB, exiger une authentification Google avant d'afficher la page de connexion de NocoDB et accorder des rôles supplémentaires au compte de service.

**Ce que vous allez faire :** restreindre le trafic entrant (ingress) et observer le comportement spécifique du 404 · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et observer les règles de validation au moment du plan (plan-time guardrails).
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé depuis la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'il fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. (par ex. 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification d'identité Google avant que les utilisateurs ne puissent accéder à NocoDB. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex. ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex. ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Oui | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. À utiliser lorsque l'application nécessite des autorisations GCP non incluses dans la liste des rôles de base (par ex. roles/datastore.owner pour la gestion des utilisateurs Firestore). |

**`additional_cloudrun_sa_roles`** attribue des rôles IAM supplémentaires au niveau du projet au compte de service sous lequel s'exécute la révision. Cette option est destinée à une application qui appelle une API Google non couverte par l'ensemble de rôles standard ; NocoDB n'en a pas besoin. Sur le compte partagé du locataire (tenant-shared account, par défaut au Lab 2), l'attribution s'applique à toutes les applications qui le partagent, préférez donc un compte dédié dans le cas contraire.

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (ingress, sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ni de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/v1/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite de nouveau `ingress_settings = "all"` et vérifiez que `/api/v1/health` renvoie bien 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de NocoDB. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique que l'agent de service IAP fait office d'invoker, sans `allUsers`.
- **Règles de protection (guardrails), sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet dépourvu d'écran de consentement. Le plan échoue avant toute modification. C'est un comportement voulu : activer IAP supprime l'accès public lors de la même application (apply), de sorte qu'un échec ultérieur laisserait NocoDB inaccessible par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de NocoDB (webhooks, sources de données externes) via Cloud NAT. Vérifiez que le service répond toujours avec un code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne bloqué ; la page `Error 404 (Not Found)!!1` de Google = permission d'invoker manquante ; la réponse propre de NocoDB = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du Lab 10.
- IAP ajoute une authentification en amont de NocoDB ; NocoDB requiert toujours sa propre authentification en aval, et les clients d'API utilisant un token NocoDB doivent désormais également passer par IAP. Les vues partagées et les formulaires destinés au public cessent de fonctionner pour quiconque ne figure pas dans la liste IAP.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP rétablit l'association d'invoker public.

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · voir une variable en texte clair portant un nom d'identifiant convertie en secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration NocoDB non sensible. (ex. &#123; NC_DISABLE_TELE = "true" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (ex. &#123; NC_AUTH_JWT_SECRET = "nocodb-jwt-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (ex. '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300. (ex. 30) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies d'organisation restreignant l'emplacement) :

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

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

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

NocoDB ignore les variables `LAB_*` et `API_KEY` ; elles illustrent uniquement le mécanisme. Les paramètres NocoDB réels (par exemple `NC_SMTP_HOST`, `NC_SMTP_FROM` et, en tant que secret, `NC_SMTP_PASSWORD`, ou les paramètres de stockage `NC_S3_*` du lab 11) se placent dans ces mêmes deux maps.

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant, le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec du apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (lab 12), rien n'est soumis à une rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par le apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning de sauvegarde et la rétention · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage en bucket) · **Prérequis / configuration externe :** aucun ; une restauration nécessite un dump personnel dans le bucket de sauvegardes.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron définissant le moment où le job de sauvegarde automatisée de la base de données s'exécute. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. 7, 30) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'importation de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true. (ex. 'backup.sql') |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. (ex. 'sql', 'gz', 'tar', 'auto') |

**Il n'y a pas d'exemple de dump pour NocoDB.** `backup_file` nomme un fichier situé à l'intérieur de `gs://gcs-$SERVICE-backups/`, et aucun mécanisme n'en prépare un. Par conséquent, activer `enable_backup_import` sans avoir préalablement téléversé de dump produit un job d'importation sans fichier à lire. La restauration n'a pas été exécutée sur ce module.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump.

#### Pour aller plus loin {#explore-further-5}

- **Restauration (lue dans le code, non exécutée sur ce module).** Une sauvegarde ne s'applique que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez un deuxième déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Le dump de base de données contient les métadonnées de NocoDB et vos tables, mais pas les pièces jointes (lab 11).
- `backup_file` est un nom de fichier, pas un URI.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer lautorisation binaire (Binary Authorization) pour le service, observer ses effets, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses éléments associés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (autorisation binaire) / 40 min et plus (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un trigger Cloud Build qui compile et déploie automatiquement l'application lorsqu'un code est poussé sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le trigger Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est défini sur true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Oui | Le trigger crée des releases Cloud Deploy au lieu de mettre à jour le service. Nécessite `enable_cloud_deploy` (vérification au moment du plan). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) permet à chaque image de s'exécuter. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (aucune configuration externe) :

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le trigger (~3 min).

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

Si vous avez configuré la CI/CD :

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Règles de protection (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le trigger opérationnel, configurez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à l'instar du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le trigger et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql`. Ce lab utilise le bucket `gcs-$SERVICE-data` de la base de référence.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données. Requis lorsque enable_custom_sql_scripts est true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est true. (ex. : 'scripts/init/') |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour effectuer une découverte automatique ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée. L'ID de déploiement y est ajouté pour garantir l'unicité. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

**`nfs_volume_name`, `nfs_instance_name` et `nfs_instance_base_name`** font également partie de ce groupe.
Ils nomment le volume NFS et choisissent le serveur NFS (une VM existante par son nom, ou le nom de base pour
celle que ce déploiement crée), et n'ont d'importance qu'avec `enable_nfs = true` (Lab 11), que la
base de référence laisse désactivé. Conservez leurs valeurs par défaut.

Une table créée de cette manière n'apparaît dans NocoDB que si vous ajoutez la base de données en tant que
source de données externe ; les propres bases de NocoDB utilisent les tables qu'il gère lui-même. Ne modifiez pas les tables de NocoDB de cette façon.

#### Étape 1 — Configurer {#step-1--configure-7}

Stockez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière flagrante :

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

**Update**. Crée et exécute le job (~2–3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à voir `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez l'exécution avec `use_root = false`, puis `true`, pour observer quelles instructions nécessitent l'utilisateur root.
- Configurez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait silencieusement rien).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; appliquez. Supprimez les fichiers stockés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` demeure dans la base de données.

---


---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer NocoDB derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application Web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder
à NocoDB sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend la majeure partie du temps) · **Coût :** oui — une règle
de forwarding globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous gérez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS mondial (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (ex. : ['nocodb.example.com']) |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, conformément à Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, conformément à Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de forwarding) ainsi qu'à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# NocoDB through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux (rate-based ban), et les deux
URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `nocodb.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["nocodb.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/api/v1/health" | grep -i location`.
- Vérifiez les accès servis par le CDN en récupérant deux fois le même élément statique (un chemin issu de la source de la page) et
  en cherchant un en-tête `Age` ; les réponses de l'API de NocoDB sont dynamiques.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **`NC_PUBLIC_URL` indique toujours l'URL `run.app`**, de sorte que les liens générés par NocoDB (vues partagées,
  e-mails d'invitation) pointent vers l'adresse fermée. Remplacez cette valeur dans `environment_variables`
  (Lab 6) avec `https://$LB_HOST` ou votre domaine. Cela n'a pas été testé sur ce module.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec l'IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** découvrir où sont conservées les pièces jointes de NocoDB, consulter le point de montage GCS Fuse par défaut et
> prouver qu'un fichier joint survit à une nouvelle révision.

**Vous allez :** confirmer que le compartiment `uploads` est monté par défaut · attacher un fichier,
forcer une nouvelle révision et l'ouvrir à nouveau · observer ce que NFS modifierait ou non.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent
un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Détermine si le module provisionne les compartiments (buckets) GCS définis dans storage_buckets. |
| `storage_buckets` | voir `variables.tf` | **No** | Liste des compartiments GCS à provisionner pour l'application NocoDB. |
| `enable_nfs` | `false` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | Liste des compartiments GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur via GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque défini sur true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle Chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Lorsque défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur à l'aide d'une clé gérée par le client. |

**Où NocoDB stocke ses données.** Les métadonnées de NocoDB et les tables que vous créez se trouvent dans PostgreSQL.
**Les pièces jointes se trouvent dans le compartiment `uploads`.** La configuration de NocoDB crée
`gcs-$SERVICE-uploads` et le monte sur `/usr/app/data` avec GCS Fuse. NocoDB écrit les fichiers
importés sous ce chemin, de sorte qu'une pièce jointes reste présente même après la disparition de
l'instance qui l'a reçue. Le wrapper injecte également une variable `GCS_BUCKET_NAME` ; aucun élément de NocoDB ou du
script de démarrage ne la lit. Testé sur `NocoDB_GKE` le 25 décembre 2026 : un fichier joint était toujours présent,
identique, après un redémarrage et un second apply. Cloud Run utilise le même point de montage, mais cela n'a pas été testé.
Le fait que les fichiers soient perdus sans le point de montage est le comportement par défaut documenté de NocoDB ; nous ne l'avons pas testé.

**Si ce déploiement est antérieur au point de montage, téléchargez vos pièces jointes avant d'effectuer une mise à jour.**
Les fichiers importés avant la mise à jour se trouvent à l'intérieur du conteneur. La mise à jour remplace le conteneur et
ceux-ci sont perdus. Rien ne les copie automatiquement dans le compartiment.

NocoDB dispose de ses propres paramètres de stockage pour les pièces jointes (un compartiment compatible S3 configuré via
les variables `NC_S3_*` ou les paramètres de l'application). La connexion de ceux-ci à l'API compatible S3 de Cloud Storage n'a pas été testée ici.
`enable_nfs` monte le partage NFS sur `nfs_mount_path`, mais NocoDB n'y écrit
rien à moins que vous n'y pointiez son répertoire de données, ce qui n'a pas non plus été testé.

#### Étape 1 — Configurer {#step-1--configure-9}

Le point de montage est présent par défaut, il n'y a donc rien à configurer. Voici les valeurs par défaut :

```hcl
create_cloud_storage = true
storage_buckets      = [{ name_suffix = "data" }]
gcs_volumes          = []     # the module adds the uploads mount at /usr/app/data itself
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Rien à appliquer sur un déploiement qui possède déjà le point de montage. Sur un déploiement plus ancien, téléchargez d'abord
vos pièces jointes, puis exécutez une **Update** (mise à jour) : cela déploie une nouvelle révision incluant le volume. Comptez environ
3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Non exécuté sur ce module.* Le point de montage a été testé sur `NocoDB_GKE` le 25 décembre 2026.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# gcs-$SERVICE-data, -uploads and -backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"                              # gcs-$SERVICE-uploads at /usr/app/data
```

**Attacher, redémarrer, ouvrir.** Dans NocoDB, ajoutez un champ **Attachment** (pièce jointe) à une table, joignez un petit fichier à
un enregistrement, et téléchargez-le une fois. Confirmez ensuite que le fichier se trouve dans le compartiment, forcez une nouvelle révision, et
vérifiez qu'il y est toujours :

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-uploads/" | head      # the attached file is listed
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -r "gs://gcs-$SERVICE-uploads/" | head      # the same object
```

Ouvrez à nouveau l'enregistrement dans NocoDB et téléchargez la pièce jointe : il s'agit du même fichier.

La **Update** suivante supprime `LAB_RESTART` ; cela est sans conséquence.

#### Pour aller plus loin {#explore-further-9}

- Monter un second compartiment : ajoutez `{ name_suffix = "media" }` à `storage_buckets` et
  `{ name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false }` à
  `gcs_volumes`. Vos entrées sont ajoutées au point de montage `uploads`. Seule une entrée dotée
  de `mount_path = "/usr/app/data"` prend sa place (vérifié dans un plan, pas sur
  un site en cours d'exécution).
- `manage_storage_kms_iam = true` chiffre les compartiments à l'aide d'une clé gérée par le client.

#### Points de vigilance {#watch-out-for-9}

- `storage_buckets` remplace la liste par défaut, qui contient `data` ; redéfinissez-la lorsque vous ajoutez une
  entrée. Le compartiment `uploads` provient de la configuration de NocoDB et existe dans tous les cas. Un compartiment
  que vous supprimez de la liste est supprimé avec son contenu (`force_destroy` est défini sur true par défaut).
- Avec `create_cloud_storage = false`, le module ne crée aucun compartiment mais monte tout de même
  `gcs-$SERVICE-uploads`. Créez d'abord un compartiment portant ce nom, sinon le service ne démarrera pas
  (constaté dans le code, non testé).
- Avec `enable_nfs = true` et `nfs_mount_path = "/usr/app/data"`, le montage du compartiment cède sa place et
  les pièces jointes sont alors stockées sur le partage NFS (vérifié dans un plan, pas sur un site en cours d'exécution).
- Les liens vers les pièces jointes sont temporaires (signés). Un lien enregistré cesse de fonctionner ; ouvrez à nouveau l'enregistrement.
- Le compartiment `uploads` est supprimé en même temps que le déploiement et ne figure pas dans la sauvegarde de la base de données. Copiez
  d'abord les fichiers si vous devez les conserver.

#### Rétablir {#revert-9}

Rien à annuler, sauf si vous avez ajouté le second compartiment sous la section *Explore further* :

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** voir comment NocoDB trouve sa base de données, ajouter une extension PostgreSQL et faire pivoter le mot de passe de la base de données sans perturber NocoDB.

**Vous allez :** lire les alias `NC_DB_*` et comprendre leur importance · installer une extension · activer la rotation automatique et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. NocoDB prend en charge PostgreSQL et MySQL. (ex. : 'POSTGRES_15', 'MYSQL_8_0', 'NONE') |
| `application_database_name` | `"nocodb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : 'nocodb', 'nocodb_db') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles (Foundations) déduisent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"nocodb"` | Oui | Nom d'utilisateur de la base de données créé pour l'application NocoDB. (ex. : 'nocodb', 'nocodb_svc') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles (Foundations) déduisent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16–64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run. (ex. : 90) |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'utiliser la découverte. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour une instance intégrée (standalone uniquement). |
| `db_password_env_var_name` | `"NC_DB_PASSWORD"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés du standard DB_PASSWORD. Défini par défaut sur NC_DB_PASSWORD afin que l'image officielle NocoDB puisse le lire directement. (ex. : 'NC_DB_PASSWORD') |
| `db_host_env_var_name` | `"NC_DB_HOST"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés du standard DB_HOST. Défini par défaut sur NC_DB_HOST afin que l'image officielle NocoDB puisse le lire directement. (ex. : 'NC_DB_HOST') |
| `db_user_env_var_name` | `"NC_DB_USER"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés du standard DB_USER. Défini par défaut sur NC_DB_USER afin que l'image officielle NocoDB puisse le lire directement. (ex. : 'NC_DB_USER') |
| `db_name_env_var_name` | `"NC_DB_NAME"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés du standard DB_NAME. Défini par défaut sur NC_DB_NAME afin que l'image officielle NocoDB puisse le lire directement. (ex. : 'NC_DB_NAME') |
| `db_port_env_var_name` | `"NC_DB_PORT"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés du standard DB_PORT. Défini par défaut sur NC_DB_PORT afin que l'image officielle NocoDB puisse le lire directement. (ex. : 'NC_DB_PORT') |
| `service_url_env_var_name` | `"NC_PUBLIC_URL"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run aux côtés du standard CLOUDRUN_SERVICE_URL. Défini par défaut sur NC_PUBLIC_URL afin que l'image officielle NocoDB puisse le lire directement. (ex. : 'NC_PUBLIC_URL') |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante PostgreSQL (ex. : 'POSTGRES', 'POSTGRES_15'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante PostgreSQL lorsqu'il est défini sur true). La liste des extensions et l'indicateur d'activation sont injectés depuis la configuration du module d'application lorsque ce module de socle est appelé à partir d'un wrapper tel que Django_CloudRun ; définir cette variable lors du déploiement de App_CloudRun en mode autonome n'a aucun effet. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est déduite de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé à partir d'un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet sur le déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL listés dans mysql_plugins après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante MySQL (ex. : 'MYSQL', 'MYSQL_8_0'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante MySQL lorsqu'il est défini sur true). L'installation des plugins est injectée depuis la configuration du module d'application lorsque ce module de socle est appelé à partir d'un wrapper ; définir cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (renforcement de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est déduite de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé à partir d'un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet sur le déploiement. |

**Les alias jouent un rôle déterminant ici.** Contrairement à la plupart des modules, les valeurs par défaut de NocoDB définissent les cinq paramètres `db_*_env_var_name` sur `NC_DB_HOST`, `NC_DB_PORT`, `NC_DB_USER`, `NC_DB_PASSWORD` et `NC_DB_NAME`, et `service_url_env_var_name` sur `NC_PUBLIC_URL`. Le script de démarrage privilégie les noms `NC_DB_*` lorsqu'il construit `NC_DB`. Sur Cloud Run, le socle remplit toujours un hôte alias avec l'IP privée, ce qui explique pourquoi NocoDB se connecte via TCP avec SSL. Ne les effacez pas.

`application_database_name` et `application_database_user` ne nomment rien : la base de données et l'utilisateur portent toujours le nom du service (les tirets sont remplacés par des underscores). `sql_instance_name` et `sql_instance_base_name` choisissent l'instance Cloud SQL (une instance existante par son nom, ou le nom de base pour celle que ce déploiement crée) ; laissez-les sur un socle `Services_GCP`.
`enable_mysql_plugins`/`mysql_plugins` s'appliquent uniquement à MySQL.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Exécute le job d'extensions et ajoute le job de rotation, un service de répartition, un déclencheur Eventarc et un compte de service dédié au rotateur (~5 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "NC_DB_|DB_HOST|NC_PUBLIC_URL"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-extensions\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -i -E "extension|pg_trgm"
```

Attendez-vous à ce que `NC_DB_HOST` soit égal à `DB_HOST` (l'IP privée), que `NC_DB_PASSWORD` soit une référence de secret, et que le job d'extensions indique `pg_trgm`. Le comportement des extensions sur Cloud Run est vérifié sur `Wikijs_CloudRun` (exécution représentative du 18-11-2026). Procédez maintenant à la rotation :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une nouvelle version `ENABLED` et à ce que la précédente soit `DISABLED`. NocoDB lit le mot de passe au démarrage d'une instance ; forcez-en un nouveau (un **Update** avec une modification inoffensive telle que `environment_variables = { ROTATION_CHECK = "1" }`), connectez-vous et ouvrez une base, puis vérifiez le journal :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|ECONNREFUSED|knex"
```

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_host_env_var_name = ""` sur un déploiement jetable et lisez le journal de démarrage : le script se replie sur `DB_HOST` (uniquement sûr tant qu'il s'agit de l'IP privée).

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Rétablissez la situation en réexécutant `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
- **Ne modifiez pas `database_type`.** Le script de démarrage construit une connexion PostgreSQL (`pg://`).

#### Rétablir {#revert-10}

```hcl
enable_postgres_extensions    = false
postgres_extensions           = []
enable_auto_password_rotation = false
```

L'extension reste dans la base de données (sans incidence).

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter des traitements en parallèle du service principal — un job planifié, un service Cloud Run jumeau et un sidecar intégré à la révision — et prouver comment le jumeau peut être joint.

**Vous allez :** voir le job d'initialisation par défaut · ajouter un job déclenché par Cloud Scheduler · déployer un service jumeau et voir son URL injectée · prouver que le jumeau est accessible depuis l'intérieur du VPC.
**Temps :** 30 à 40 min · **Coût :** faible (un service supplémentaire, passage à zéro) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste de jobs Cloud Run exécutés une seule fois pendant le déploiement pour initialiser l'application. NocoDB gère ses propres migrations de base de données au premier démarrage. |
| `cron_jobs` | `[]` | Oui | Liste de tâches récurrentes planifiées déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste de services Cloud Run additionnels déployés aux côtés de l'application principale. |

**`initialization_jobs`** fait également partie de ce groupe. Par défaut, la configuration de NocoDB exécute un job,
`db-init` (image `postgres:15-alpine`, script `create-db-and-user.sh`) : il attend PostgreSQL,
crée ou met à jour le rôle avec le mot de passe actuel, crée la base de données dont il est propriétaire et
accorde les privilèges ; il s'exécute à nouveau chaque fois qu'un job ou son image change. Vérifiez qu'il s'est exécuté :
`gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --limit=1`.
`PROJECT_NUMBER` ci-dessous a été défini dans les **Prérequis**.

#### Étape 1 — Configurer {#step-1--configure-11}

Obtenez d'abord le format de la future URL du jumeau : c'est `https://$SERVICE-api-$PROJECT_NUMBER.$REGION.run.app`. Affichez-la et collez-la dans le job cron ci-dessous :

```bash
echo "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"
```

```hcl
additional_services = [{
  name  = "api"                 # becomes service $SERVICE-api, URL injected as API_URL
  image = "nginx:alpine"
  port  = 80
}]


cron_jobs = [{
  name     = "sibling-probe"    # job $SERVICE-sibling-probe, trigger $SERVICE-sibling-probe-trigger
  schedule = "0 3 * * *"        # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # %%{ escapes HCL's template syntax; curl receives %{http_code}
  args     = ["curl -sS -o /dev/null -w 'SIBLING_HTTP=%%{http_code}\\n' --max-time 30 <sibling-url-from-above> || echo SIBLING_UNREACHABLE"]
}]

vpc_egress_setting = "ALL_TRAFFIC"   # Group 5 — REQUIRED for the internal-only sibling to be reachable (see Watch out for)
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update** (Mise à jour). Crée le service jumeau, le job cron et son déclencheur de planification, ainsi qu'une nouvelle révision du service principal avec `API_URL` (~4 à 6 min).

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The sibling service exists with internal-only ingress
gcloud run services describe "$SERVICE-api" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "ingress"

# Its URL was injected into the main container
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers)" | grep -A1 API_URL


# Scheduler trigger and job
gcloud scheduler jobs describe "$SERVICE-sibling-probe-trigger" --project="$PROJECT" --location="$REGION" \
  --format="value(schedule,state)"                    # expect 0 3 * * *   ENABLED

# Run the job now and read its result
gcloud run jobs execute "$SERVICE-sibling-probe" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-sibling-probe\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect SIBLING_HTTP=200
```

Depuis votre poste de travail, le jumeau n'est **pas** accessible — il est strictement interne : `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` renvoie 404.

#### Pour aller plus loin {#explore-further-11}

- Définissez `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (la valeur par défaut), réappliquez et relancez le job : il affiche désormais `SIBLING_HTTP=404`. L'URL injectée est le nom d'hôte public `run.app` du jumeau, donc avec l'acheminement (egress) par plages privées, l'appel n'entre jamais dans le VPC et le jumeau strictement interne le rejette.
- Définissez `paused = true` sur le job cron et confirmez que l'état du planificateur devient `PAUSED` tandis que le job reste exécutable manuellement.

#### Points de vigilance {#watch-out-for-11}

- Les jobs cron s'exécutent selon un calendrier et ne bloquent jamais l'apply ; les jobs d'initialisation (ci-dessous) s'exécutent avant la mise à jour du service, chaque fois qu'un job ou son image a changé.
- Les jobs que vous transmettez dans `initialization_jobs` s'exécutent aux côtés de `db-init`. Un job nommé `db-init` le **remplace** ; il nécessite alors `script_path = "scripts/create-db-and-user.sh"` (par rapport au répertoire de configuration de NocoDB dans ce module), `image = "postgres:15-alpine"`, `execute_on_apply = true` et `secret_env_vars = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }`.
- `additional_services` héritent de `cpu_always_allocated` ; avec un processeur toujours actif (always-on CPU), ils ont besoin d'au moins 1 000 m / 512 Mo (les valeurs par défaut).
- Dans les chaînes HCL, `%{` initie une directive de modèle — protégez-la sous la forme `%%{`.
- `additional_containers` (les sidecars) est déclaré sur ce module mais **pas transmis** ; le modifier ne change rien.

#### Restaurer {#revert-11}

```hcl
additional_services   = []
cron_jobs             = []
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
```

Le service jumeau, le job et le déclencheur sont supprimés, et `API_URL` est retiré de la révision principale.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de NocoDB, configurer un test de disponibilité (uptime check) qui vous alerte par pageur et ajouter votre propre alerte de métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont actives · créer un test de disponibilité
sur `/api/v1/health` · ajouter une alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible (une instance toujours active et un test de disponibilité) · **Prérequis :**
`min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) pour les notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) de Cloud Run. NocoDB expose /api/v1/health pour les vérifications de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/api/v1/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte à seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service via
la configuration de NocoDB. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** dans
ce module, quelles que soient leurs descriptions. Les valeurs par défaut sont des sondes HTTP sur `/api/v1/health` :
la sonde de démarrage commence après 30 secondes et autorise 30 échecs espacés de 10 secondes ; la sonde de
vivacité s'exécute toutes les 30 secondes.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/v1/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "nocodb-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 50
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (quand `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : les deux sondes sur `/api/v1/health` ; un test de disponibilité `$SERVICE-uptime-check` ; une politique
`$SERVICE-nocodb-request-volume`.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé, délibérément.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal (front end) de Cloud Run répond lui-même à ce chemin.
- `/api/v1/health` prouve que le serveur est en marche ; il ne teste pas une base de données. Une connexion (sign-in) constitue
  la vérification la plus robuste après toute modification de base de données.

#### Restaurer {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/v1/health" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 15 — Accès et réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** épingler le réseau VPC auquel le service se rattache, et savoir quand le faire.

**Vous allez :** lire le réseau utilisé actuellement par le service · l'épingler par son nom · observer l'effet d'un nom erroné.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `network_name` | `""` | Yes | VPC à rattacher ; vide = découvrir le réseau `Services_GCP`. |

**Ce que ce groupe contient ici.** Uniquement `network_name`. L'ingress, l'egress et l'IAP se trouvent dans le Groupe 5
(Lab 5). Une valeur vide signifie « découvrir le réseau `Services_GCP` », ce que la base utilise.

#### Étape 1 — Configurer {#step-1--configure-13}

Recherchez le réseau utilisé actuellement par le service, puis épinglez-le explicitement :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
network_name = "<services-gcp-network>"    # the network shown above
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Avec le même réseau, le plan n'indique aucune modification du service.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"     # 200
```

#### Points de vigilance {#watch-out-for-13}

- Épingler `network_name` à un réseau autre que celui de `Services_GCP` désactive la découverte de la base de données
  partagée, et le plan échoue ou NocoDB ne parvient pas à joindre l'adresse IP privée de Cloud SQL.

#### Rétablir {#revert-13}

```hcl
network_name = ""
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** activer Redis pour NocoDB et identifier précisément quelle variable le prend en charge, avec et sans mot de passe.

**Vous allez :** activer Redis sur la VM NFS partagée · lire `NC_REDIS_URL` · observer comment `redis_auth` le déplace dans un secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active Redis en tant que backend de cache NocoDB. Si défini à true, configure redis_host et redis_port. |
| `redis_host` | `null` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est défini à true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Port TCP sur lequel le serveur Redis est à l'écoute. (ex. : '6379') |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement en clair, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce que NocoDB utilise.** NocoDB lit une seule variable, `NC_REDIS_URL`, et utilise Redis comme cache lorsqu'elle
est définie. La configuration de NocoDB la construit sous la forme `redis://<host>:<port>`, où l'hôte est
`redis_host`, ou l'adresse du serveur NFS lorsque `redis_host` est vide ; le script de démarrage renseigne
cette adresse. La base a Redis désactivé ; NocoDB s'exécute sans. Son activation n'a pas été testée sur
ce module.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
enable_nfs   = true          # Group 11: the NFS VM is where Redis runs when redis_host is empty
redis_host   = ""
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Une nouvelle révision avec les variables Redis et le montage NFS (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep -i -E "Expanded NC_REDIS_URL|redis"
```

| `redis_auth` | What NocoDB gets |
|---|---|
| `""` | `NC_REDIS_URL = redis://$(NFS_SERVER_IP):6379` (renseigné au démarrage ; les journaux affichent `Expanded NC_REDIS_URL: redis://<ip>:6379`), plus les variables `REDIS_HOST`/`REDIS_PORT`/`REDIS_URL` du socle |
| défini | `NC_REDIS_URL` en tant que référence de secret, contenant le mot de passe ; `REDIS_URL` retiré |

Le comportement de `REDIS_*` par le socle est vérifié sur `Odoo_CloudRun` ; les lignes `NC_REDIS_URL` proviennent du
code de configuration de NocoDB.

#### Points de vigilance {#watch-out-for-14}

- `enable_redis = true` avec `redis_host` vide et `enable_nfs = false` ne laisse aucun hôte à utiliser.
- Le Redis de la VM NFS partagée n'a pas de mot de passe ; ne définissez `redis_auth` que pour un serveur qui l'exige.

#### Rétablir {#revert-14}

```hcl
enable_redis = false
enable_nfs   = false
redis_auth   = ""
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un tel périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si vide. (ex. : ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | Si défini à true, les violations VPC-SC sont consignées mais non bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Yes | ID de l'organisation GCP pour la stratégie Access Context Manager VPC-SC. Découvert automatiquement à partir du projet si vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs détaillés pour tous les services GCP pris en charge dans le projet. |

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

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, les journaux affichent `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit malgré tout.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-13}

- Lire un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et rechercher l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-15}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant la saisie de la version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` s'exécutent également à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée disposant généralement uniquement d'une IP privée, utilisez **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe depuis `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveiller les quotas régionaux.** Un service "always-on" mobilise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de comptabiliser `Ready`.

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU/de la mémoire. Le module crée des règles d'alerte sur le CPU et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépannage et correction [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais paramètre `container_port` ou une sonde de démarrage (startup probe) sur un chemin que l'application ne dessert pas empêche définitivement la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — la 404 de l'application, la 404 de Google (absence de `run.invoker` ou un chemin géré par le frontal comme `/healthz`), ou la 404 d'entrée (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. L'erreur `password authentication failed` après un apply ayant touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job nommé `db-init` dans `initialization_jobs` remplace la configuration de base de données intégrée.
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 21).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le frontal ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un test écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant toute modification (Labs 5, 2, 10).
- **Échec de la compilation ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **Quota de CPU Cloud Run régional épuisé / `Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota est saturé par les services "always-on" ; réduisez la voilure des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités par paramètre.

---

## Tâche 6 — Suppression [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; inoffensif |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression (destroy) échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — patientez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à NocoDB {#nocodb-specific-notes}

- **Jour 2 — Mises à niveau.** `application_version` sélectionne la version de NocoDB (Lab 3) ; effectuez d'abord une sauvegarde de la base de données (Lab 7), car NocoDB met à jour ses métadonnées au démarrage.
- **Jour 2 — Pièces jointes.** Celles-ci se trouvent dans le compartiment `uploads`, monté sur `/usr/app/data`, et ne sont pas incluses dans la sauvegarde de la base de données (Lab 11).
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement ne modifie jamais un compte existant et le secret ne suit pas un mot de passe choisi dans NocoDB.
- **Dépannage — NocoDB démarre avec une instance vide après une modification.** Vérifiez que `container_image_source` est toujours `custom` (Lab 4) ; `prebuilt` supprime le script de démarrage et NocoDB se replie sur un fichier SQLite local.
- **Dépannage — Erreurs `password authentication failed` ou SSL au démarrage.** Vérifiez que les alias `NC_DB_*` sont toujours définis (Lab 12) et relancez `$SERVICE-db-init`.
- **Suppression.** Exportez toute base que vous souhaitez conserver (téléchargement CSV/Excel depuis NocoDB) avant la suppression.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent 1:1 aux noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que reçoit chaque déploiement automatisé ; basculer vers Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si vrai, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour le rendre public dans le catalogue ; faux le réserve aux utilisateurs autorisés uniquement. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée (impersonation) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que le service à service Cloud Run ne peut pas acheminer, par ex. un MongoDB auquel l'application se connecte à 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (`cpu_request`, `mem_request` facultatifs). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin de l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'au délai d'attente global du build. Définissez-le au moins sur les temps de tâche propres au job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |

**Non transmis par ce wrapper.** `additional_containers` et `container_resources` n'atteignent aucune ressource dans ce module, quelles que soient leurs descriptions ; `cpu_limit`/`memory_limit` (Lab 4) sont les paramètres de dimensionnement en direct.

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et d'étiquettes de coût, et exécution de NocoDB sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Modification du nom d'affichage et de la description, épinglage de `application_version` à une version de NocoDB, et suivi de la nouvelle image et révision |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du CPU/de la mémoire, suppression des démarrages à froid, choix sécurisé de la source d'image et répartition du trafic entre les révisions |
| Lab 5 — Entrée, VPC et IAP | Contrôle des accès à l'URL `run.app`, intégration de la connexion Google devant NocoDB et attribution de rôles supplémentaires au compte de service |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et via Secret Manager, observation du déplacement automatique d'une variable nommée avec des informations d'identification vers Secret Manager, et étiquetage/annotation du service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammation de la sauvegarde de la base de données, exécution d'une sauvegarde à la demande et identification du fichier lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Mise en scène de scripts SQL ordonnés dans un compartiment et exécution de ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Protection de NocoDB par un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Localisation des pièces jointes de NocoDB, lecture du point de montage GCS Fuse par défaut et vérification qu'un fichier survit à une nouvelle révision |
| Lab 12 — Base de données principale | Compréhension de la manière dont NocoDB trouve sa base de données via les alias `NC_DB_*`, ajout d'une extension et exécution de bout en bout d'une rotation automatique de mot de passe |
| Lab 13 — Tâches cron, services supplémentaires et sidecars | Extension de la chaîne de jobs d'init sans perdre `db-init`, ajout d'un Cloud Run Job planifié et d'un service Cloud Run sémélle, et preuve que le service sémélle n'est accessible que via le VPC |
| Lab 14 — Observabilité et santé | Réglage des sondes de NocoDB, création d'un test de disponibilité (uptime check) et d'une politique d'alerte personnalisée |
| Lab 15 — Accès et mise en réseau | Épinglage du réseau VPC auquel le service se rattache |
| Lab 21 — Cache Redis | Activation de Redis pour NocoDB et identification exacte de la variable qui le transporte, avec et sans mot de passe |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activation de la journalisation d'audit détaillée et tentative de création d'un périmètre VPC-SC, avec vérification de sa création effective |
