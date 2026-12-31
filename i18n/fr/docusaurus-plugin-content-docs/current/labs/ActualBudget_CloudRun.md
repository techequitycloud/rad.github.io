---
title: "ActualBudget sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez ActualBudget sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/ActualBudget_CloudRun.md @ ce7fdd13 sha256:1b1c26f71b4c -->

# ActualBudget sur Cloud Run — Guide de lab {#actualbudget-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/ActualBudget_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1–2) environ 25 à 35 minutes, la majeure partie étant consacrée à l'attente du build de l'image et du premier apply ; chaque lab de fonctionnalité 5 à 30 minutes ; l'ensemble des labs de bout en bout environ 5 à 6 heures.

Actual Budget est une application de finances personnelles open source, orientée local-first, conçue autour de la budgétisation par enveloppes. Son serveur, `actual-server`, dessert l'application web et synchronise les fichiers de budget entre les appareils. Le module **ActualBudget on Cloud Run** construit une image de wrapper légère avec Cloud Build (`FROM actualbudget/actual-server:<tag>`, le tag provenant de `application_version` ; la valeur par défaut `latest` résout vers le tag épinglé `26.12.0`) et l'exécute en tant que service Cloud Run v2 (gen2, 1 vCPU / 1 Go, processeur basé sur les requêtes) écoutant sur le port **5006**, avec exactement une seule instance (`min_instance_count = max_instance_count = 1`). Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`) : Actual conserve tout — sa base de données de comptes, ses fichiers de serveur et chaque fichier de budget — dans des fichiers SQLite sous `/data`, et le module y monte le bucket `gcs-$SERVICE-storage` avec **GCS Fuse** (`ACTUAL_SERVER_FILES=/data/server-files`, `ACTUAL_USER_FILES=/data/user-files`). C'est un wrapper léger : les éléments spécifiques à ActualBudget (le Dockerfile du wrapper, le bucket de stockage et son point de montage, l'environnement, le mot de passe de serveur généré, et une clé API aléatoire optionnelle dans Secret Manager injectée sous forme de `ACTUAL_TOKEN`) proviennent de la configuration de l'application ActualBudget partagée, et tout le reste — mise en réseau, secrets, jobs, sécurité et surveillance — provient du socle App_CloudRun.

> **SQLite sur GCS Fuse.** Le stockage réseau ne peut pas fournir le verrouillage de fichiers sur lequel SQLite s'appuie, c'est pourquoi ce module conserve exactement une instance (`max_instance_count = 1`) pour écarter tout écrivain concurrent. Un test écriture → nouvelle révision → relecture a réussi sur cette configuration (voir *Ce qui a été testé*), mais des écritures soutenues ou concurrentes n'ont jamais été exercées. Traitez la variante Cloud Run comme adaptée à un usage personnel léger ; la variante GKE place `/data` sur un disque persistant.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de budgétisation d'Actual. C'est un lab aux multiples facettes : tout le monde déploie et vérifie un socle de base, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Core (Tâches 1–2).** Déployez un socle de base avec les valeurs par défaut et vérifiez-le, y compris la connexion avec le mot de passe de serveur généré par Actual. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle de base, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière. Deux groupes (SQL personnalisé, base de données) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les sécurités. Le groupe de sauvegarde sauvegarde le bucket d'Actual au lieu d'une base de données.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3–6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer ActualBudget avec les valeurs par défaut, se connecter avec le mot de passe de serveur généré et identifier chaque ressource créée | 25–35 min | Socle | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter ActualBudget sous son propre compte de service au lieu de celui partagé par les tenants | 20–25 min | Non | Clôture (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'app, épingler `application_version`, tracer la nouvelle image et la nouvelle révision, et voir ce que fait réellement le basculeur de clé API | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le vCPU/la mémoire, comprendre pourquoi ActualBudget s'exécute avec exactement une instance, et attribuer un libellé au service | 20–30 min | Faible (l'instance est déjà active en permanence) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, voir la protection par clé API sur l'ingress public, et placer la connexion Google devant Actual | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et comment copier les données d'Actual hors de son bucket | 10 min | Non | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer l'autorisation binaire (Binary Authorization) et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + token ou installation d'Application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur ActualBudget, qui ne dispose pas de base de données SQL | 5 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant ActualBudget, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Relire le montage `/data`, ajouter un bucket et un second montage GCS Fuse sans le perdre, et prouver que les données d'Actual survivent à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » d'ActualBudget et les sécurités au moment du plan qui la maintiennent cohérente | 10 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation en chaîne et un job planifié qui rapporte la taille du montage de données | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes d'ActualBudget, voir quels champs de sonde sont actifs, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée, et tenter de configurer un périmètre VPC-SC en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer ActualBudget à partir de la plateforme RAD, vous connecter avec son mot de passe de serveur et localiser chaque ressource qu'il provisionne.
- Expliquer où Actual conserve ses données sur Cloud Run, et ce que protège le paramètre d'instance unique.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tous les autres paramètres — y compris l'ensemble des labs de fonctionnalités — sont modifiés par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les snippets HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Mise à jour sécurisée (update-safe) ou non.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur mentionnant le nom de la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** avant de démarrer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous attribuez le même nom à une nouvelle entrée.
- **Vérification par lecture directe de l'objet déployé.** Un apply réussi au vert prouve seulement que Terraform est arrivé à terme. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'étaient appliqués correctement sans le moindre effet ; la relecture est le seul indicateur fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur (wrapper). Consultez l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **ActualBudget (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme crée le bucket de stockage, les secrets pour le mot de passe du serveur et la clé API, compile l'image conteneur avec Cloud Build (`FROM actualbudget/actual-server:26.12.0` pour la valeur par défaut `latest`) et démarre le service avec le bucket monté sur `/data`. Il n'y a ni base de données ni job d'initialisation.
   Les premiers déploiements prennent généralement entre **10 et 20 minutes**, la majeure partie de ce temps étant consacrée au build de l'image.

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~actualbudget" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 1 Go, UC basé sur les requêtes (request-based CPU), exactement une instance, gen2, trafic public entrant (ingress public) (`ingress_settings = "all"`, que le module n'accepte qu'en association avec `enable_api_key = true`), pas de base de données (`database_type = "NONE"`, `enable_cloudsql_volume = false`), pas de NFS, pas de Redis, et deux buckets : `gcs-$SERVICE-storage` (ajouté par la configuration d'ActualBudget et monté sur `/data`) et `gcs-$SERVICE-backups` (toujours créé par le socle).

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour le nommage des ressources. Partagé par chaque module déployé pour le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (ex. prod, dev, t1) — la limite est imposée par la règle de GCP restreignant l'ID du compte de service à 30 caractères. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée en secours lorsque la découverte réseau ne permet pas de déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez qu'Actual répond. Les sondes de démarrage (startup) et de vivacité (liveness) appellent toutes deux `/` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   ```

   Attendez-vous à recevoir `200`. *ActualBudget a répondu 200 directement sur la baseline du 2026-08-15.*

2. Vérifiez ce que le câblage de démarrage a transmis à Actual :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'] in ('ACTUAL_PORT','ACTUAL_SERVER_FILES','ACTUAL_USER_FILES','ACTUAL_TOKEN','DB_HOST')}); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])])"
   ```

   Attendu : `ACTUAL_PORT = 5006`, `ACTUAL_SERVER_FILES = /data/server-files`, `ACTUAL_USER_FILES = /data/user-files`, `ACTUAL_TOKEN` en tant que `<secret>`, un `DB_HOST` vide (il n'y a pas de base de données Cloud SQL) et un volume monté sur `/data`.

3. Lisez le mot de passe du serveur généré (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~actualbudget AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec ce mot de passe ; Actual ne demande pas de nom d'utilisateur. Le module a défini ce mot de passe avant que le site ne soit accessible, empêchant quiconque de s'approprier le serveur. Modifiez-le dans Actual ; le secret conserve l'ancienne valeur. Créez ensuite un budget (ou importez-en un) pour confirmer que les écritures fonctionnent.

4. Examinez les données présentes dans le bucket — c'est là que réside chaque budget :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/" | head -20
   ```

   Vous y verrez `server-files/account.sqlite` ; après avoir créé un budget, un répertoire par budget apparaîtra sous `user-files/`.

Ce que la baseline a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # none
gcloud secrets list --project="$PROJECT" --filter="name~actualbudget" --format="value(name.basename())"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendez-vous à l'absence de jobs, aux deux secrets `secret-actualbudget<tenant><hash>-actualbudget-admin-password` et `…-actualbudget-api-key`, ainsi qu'aux deux buckets listés ci-dessus.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter ActualBudget avec son propre compte de service bénéficiant du moindre privilège au sein d'un projet partagé.

**Ce que vous allez faire :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière IAM-deny optionnelle et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordée qu'au niveau de l'**organisation** (ou du dossier) ; le propriétaire (Owner) d'un seul projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice versa. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement de compte sur un déploiement en cours peut perturber une application qui dépendait des accès à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM (IAM deny policy) ne permet qu'à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du locataire (tenant) perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : quiconque déploie l'application, ainsi que les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "finance" } # lowercase keys/values
dedicated_service_account_id = "actualbudget-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles associations IAM (bindings) et à la création du compte dédié (lors de sa première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: actualbudget-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~actualbudget-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# ActualBudget still works under the new identity (API-key secret + data bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de toutes les applications du locataire ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour observer l'attribution spécifique au secret :
  `gcloud secrets get-iam-policy "$(gcloud secrets list --project="$PROJECT" --filter="name~actualbudget-api-key" --format="value(name.basename())" --limit=1)" --project="$PROJECT"`.
- **Barrière (guide pas à pas en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan analyse d'abord les autorisations de l'identité de déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment de la planification** avec un message indiquant l'autorisation manquante, avant qu'une quelconque ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` associée aux ressources de l'application ainsi qu'une règle de refus bloquant tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération pendant une période creuse. La suppression de cette valeur ramène ActualBudget sur le compte partagé. La nouvelle identité doit également pouvoir accéder à `gcs-$SERVICE-storage` pour `/data` ; le socle lui accorde l'accès aux buckets propres de l'application.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; le compte partagé du locataire ne l'est pas.
- `support_users` correspondent à de véritables attributions IAM sur le projet, et non à de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé lors de l'apply.

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière n'y a pas non plus été testée (elle nécessite des rôles d'organisation) ; non relancé sur ActualBudget.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et le versionnage de l'application, et suivre la mise à jour d'une version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Ce que vous allez faire :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"actualbudget"` | **Non** | Identifiant interne du service ActualBudget. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter de 1 à 20 caractères alphanumériques minuscules ou tirets. (ex. : 'actualbudget', 'actualbudget-prod') |
| `application_display_name` | `"ActualBudget"` | Oui | Nom convivial affiché dans l'interface utilisateur de la plateforme et dans la console Cloud Run. (ex. : 'ActualBudget') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement. (ex. : 'ActualBudget pour les applications d'IA') |
| `application_version` | `"latest"` | Oui | Balise de version de l'image Docker ActualBudget. Utilisez 'latest' pour la version la plus récente ou épinglez une version spécifique. (ex. : 'latest', 'v1.9.0') |
| `enable_api_key` | `true` | **Non** | Génère une clé API aléatoire et la stocke dans Secret Manager. Lorsque cette option est activée, ActualBudget démarre avec ACTUAL_TOKEN afin que les appels API exigent ce jeton. Obligatoire lorsque ingress_settings = 'all' (valeur par défaut du module), car la règle de validation de validation.tf rejette l'accès public (ingress) sans protection par clé API. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "ActualBudget (lab)"              # free text
description              = "ActualBudget lab deployment"     # becomes the Cloud Run service description
application_version      = "<an exact actualbudget/actual-server tag>"   # default "latest" builds 26.12.0
```

**Ce que font les champs ActualBudget de ce groupe :**

- `application_display_name` est le nom affiché sur la plateforme et sur le tableau de bord de surveillance.
- `description` est transmis à la configuration de l'application ActualBudget, et le socle l'utilise comme description du service Cloud Run.
- `application_version` correspond à la balise `actualbudget/actual-server` avec laquelle l'image du conteneur wrapper est construite `FROM`. Cette valeur est passée en tant qu'argument de build `ACTUALBUDGET_VERSION` (et non `APP_VERSION`, que le socle définit lui-même). La valeur `latest` est convertie vers la version épinglée `26.12.0`, de sorte que le build par défaut soit reproductible ; toute autre valeur est utilisée telle quelle comme balise. Les balises d'Actual sont des versions simples telles que `26.12.0` (l'exemple `v1.9.0` du formulaire ne correspond pas à ce schéma).
- `enable_api_key` (par défaut `true`, non modifiable sans risque) génère une valeur aléatoire de 32 caractères dans Secret Manager (`secret-actualbudget<tenant><hash>-actualbudget-api-key`) et l'injecte dans le conteneur en tant que `ACTUAL_TOKEN`. Le texte du formulaire indique que cela oblige les "appels API à exiger le jeton" ; le code du module se contente de créer le secret et d'injecter la variable — le fait que `actual-server` applique réellement cette restriction n'est pas démontré par ce module ni par aucun test enregistré, et la connexion par navigateur utilise le mot de passe serveur de la tâche 2. Considérez cet interrupteur comme *l'exigence imposée par la garde d'accès public* (Lab 5) plutôt que comme une couche d'authentification.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** en mode avancé. Un changement de version lance un build **Cloud Build** de l'image wrapper (quelques minutes) et crée une nouvelle révision ; la description met à jour le service en place. Vos budgets résident dans le bucket `/data` et non dans le conteneur, de sorte qu'une nouvelle révision les préserve.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# ActualBudget lab deployment   …/actualbudget:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Ouvrez ensuite l'URL et connectez-vous avec le mot de passe du serveur obtenu à la tâche 2 : il fonctionne toujours sur la nouvelle révision, car `server-files/account.sqlite` se trouve dans le bucket. *La mise à jour de version, le build et la nouvelle révision ont été vérifiés sur `App_CloudRun` ; la persistance du mot de passe malgré une nouvelle révision a été observée sur ActualBudget lors d'un test antérieur (12/09/2026).*

#### Pour aller plus loin {#explore-further-1}

- Soumettez `enable_api_key = false` alors que `ingress_settings` est toujours réglé sur `"all"` : le plan échoue avec le message *"Setting ingress_settings = 'all' (public internet access) without enable_api_key = true …"*. Le Lab 5 présente la combinaison acceptée.
- Lisez les métadonnées de la valeur générée (et non la valeur elle-même) :
  `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~actualbudget-api-key" --format="value(name.basename())" --limit=1)" --project="$PROJECT"`.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; toute modification crée un service, des buckets et des secrets flambant neuf, tout en abandonnant ou en détruisant les anciens — y compris `gcs-$SERVICE-storage`, qui contient l'ensemble des budgets.
- `application_name` et `tenant_id` combinés doivent respecter la limite de 63 caractères pour les noms — un contrôle effectué lors de la planification rejette les noms trop longs.
- Une balise inexistante fait échouer l'étape Cloud Build ; le service conserve sa révision précédente.
- L'exécution d'une version `application_version` plus ancienne sur des données écrites par une version plus récente n'a pas été testée. Copiez le bucket avant de changer de version (Lab 7).

#### Rétablir {#revert-1}

```hcl
application_display_name = "ActualBudget"
description              = "ActualBudget — self-hosted personal finance and budgeting"
application_version      = "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur d'ActualBudget, comprendre pourquoi il exécute exactement une instance chaude et voir quels changements d'exécution placeraient deux rééditeurs sur ses fichiers SQLite.

**Ce que vous allez faire :** augmenter le CPU, la mémoire et le délai d'expiration des requêtes · étiqueter et annoter le service · découvrir pourquoi `max_instance_count`, `traffic_split` et le scaling à zéro ne sont pas modifiés sur ce module.
**Durée :** 20 à 30 min · **Coût :** faible — la base conserve déjà une instance chaude (`min_instance_count = 1`) ; l'augmentation du CPU/de la mémoire accroît son prix · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Contrôle si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer ActualBudget. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (ex. : '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. actual-server est léger (Node) ; des limites modestes suffisent. (ex. : '1Gi', '4Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Définissez sur 1 ou plus pour éviter les démarrages à froid. (ex. : 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour les tâches effectuées par l'application sans requête : planificateurs, workers de files d'attente, jobs temporisés. Valeur par défaut `false` : CPU uniquement lorsqu'une requête est traitée, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance unique d'ActualBudget, maintenez à 1 pour la cohérence des données. (ex. : 1) Au maximum un conteneur s'exécute, même avec une valeur plus élevée. |
| `container_port` | `5006` | Oui | Port TCP sur lequel le conteneur ActualBudget écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. La valeur par défaut est 5006 (serveur de synchronisation Actual Budget). (ex. : 5006) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant de renvoyer un délai d'attente 504. Plage valide : 0 à 3 600. (ex. : 300) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. (ex. : &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource du service Cloud Run. (ex. : &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur ActualBudget dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit l'attribution du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. Toutes les entrées doivent totaliser exactement 100. Laissez vide pour envoyer tout trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le HTTP/1.1 standard, ou 'h2c' pour le HTTP/2 en clair (rarement nécessaire pour ActualBudget). (ex. : 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — ActualBudget n'a pas de base de données Cloud SQL. |

**Pourquoi les valeurs par défaut sont ainsi.** `actual-server` est un processus Node unique ; 1 vCPU / 1 Go est la valeur par défaut du module. `min_instance_count = 1` évite un démarrage à froid lorsque vous ouvrez l'application. `max_instance_count = 1` est la plus importante : chaque budget est un fichier SQLite sur le montage GCS Fuse à `/data`, et GCS Fuse ne peut pas fournir les verrous de SQLite, de sorte qu'une deuxième instance constituerait un deuxième rédacteur non coordonné sur les mêmes fichiers. Le module n'expose pas `cpu_always_allocated`, de sorte que la valeur par défaut du socle s'applique : le CPU n'est alloué que pendant le traitement d'une requête, ce qui convient à un serveur qui ne fait rien entre les requêtes.

#### Étape 1 — Configurer {#step-1--configure-2}

Ne modifiez que les paramètres qui n'ajoutent pas de rédacteur :

```hcl
cpu_limit           = "2000m"
memory_limit        = "2Gi"
timeout_seconds     = 600                    # long imports
service_labels      = { tier = "finance" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les ressources, les étiquettes et les annotations font partie du modèle). Les budgets dans le seing (bucket) ne sont pas touchés. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'` (CPU basé sur les requêtes), `execution-environment: gen2`, `timeoutSeconds: 600`, ainsi que votre étiquette et votre annotation. *Vérifié le `App_CloudRun` ; non réexécuté sur ActualBudget.*

#### Pour aller plus loin {#explore-further-2}

- **Lisez, sans les modifier, les paramètres du nombre de rédacteurs.** `traffic_split` servirait une partie du trafic à partir d'une révision plus ancienne — une deuxième instance en cours d'exécution sur les mêmes fichiers `/data`. `max_instance_count = 2` permet à Cloud Run d'en ajouter un sous charge. Les deux violent l'hypothèse d'un rédacteur unique sur laquelle repose le module ; aucun des deux n'a été testé ici.
- `min_instance_count = 0` effectue un scaling à zéro après environ 15 minutes d'inactivité. Les données restent dans le bucket, rien n'est donc perdu, mais la visite suivante subit un démarrage à froid, et le test de disponibilité du lab 14 n'est alors pas créé. *Code uniquement.*
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester `5006` : le module définit également `ACTUAL_PORT = 5006`, et les deux sondes appellent ce port.
- `execution_environment = "gen1"` n'est pas pris en charge pour les volumes GCS Fuse ; conservez `gen2`.
- `cloudsql_volume_mount_path` et `container_protocol` n'ont rien à gérer ici (pas de base de données ; Actual parle HTTP/1.1).
- Cloud Run superpose les révisions lors d'un déploiement : pendant un court instant, l'ancienne et la nouvelle révision peuvent s'exécuter simultanément sur `/data`. Cette fenêtre est inhérente à chaque mise à jour et faisait partie du test round-131 qui a réussi ; évitez de modifier un budget pendant qu'une mise à jour se déploie.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` d'ActualBudget, voir la propre protection du module sur l'ingress public et exiger une connexion Google avant quiconque n'atteigne Actual.

**Ce que vous allez faire :** restreindre l'ingress et observer le 404 distinct · choisir un mode d'egress · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** nul · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour un accès Internet public (nécessaire pour accéder directement à l'interface Web), 'internal' pour un accès VPC uniquement, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge (Load Balancer). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918, ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. (ex. : ['group:engineering@example.com']) |

**La protection propre d'ActualBudget.** `ActualBudget_CloudRun/validation.tf` refuse `ingress_settings = "all"` à moins que `enable_api_key = true` (les deux sont les valeurs par défaut). Toute autre valeur d'ingress est acceptée avec ou sans la clé.

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200. *Vérifié le `App_CloudRun` ; non réexécuté sur ActualBudget.*

#### Pour aller plus loin {#explore-further-3}

- **La protection.** Avec `ingress_settings = "all"`, soumettez `enable_api_key = false` : le plan échoue en nommant les deux variables. Avec `ingress_settings = "internal"`, la même modification est acceptée. *La précondition se trouve dans le code du module ; elle n'a pas été exercée dans un test enregistré.*
- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : un appel `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` non authentifié renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion d'Actual. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique que l'agent de service IAP est l'appelant (invoker) et sans `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait ActualBudget inaccessible à tous.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants d'Actual (par exemple les fournisseurs de synchronisation bancaire, si vous les configurez) via Cloud NAT. Vérifiez que le service sert toujours du 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'appel (invoker) manquante ; la propre réponse d'Actual = mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du lab 10.
- IAP ajoute une connexion en amont d'Actual ; Actual demande toujours son mot de passe de serveur en aval.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'appelant public.

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · voir une variable en clair dont le nom évoque un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des étiquettes de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run. (p. ex., &#123; TZ = "UTC" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. Permet la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300. (p. ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. (p. ex., '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui respecte les stratégies d'organisation restreignant l'emplacement) :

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

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure —, pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié le `App_CloudRun` ; le groupe 6 a également été appliqué sur ActualBudget lors de l'enregistrement de test du 15/08/2026 (`environment_variables` et `secret_rotation_period`), qui a réussi.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec : les secrets référencés doivent exister avant le déploiement.
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'affecte pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification ; rien n'est soumis à rotation (ActualBudget n'a pas de mot de passe de base de données à faire pivoter — Lab 12).
- **Ne remplacez pas les variables propres d'ActualBudget** ici, sauf intention explicite : `ACTUAL_SERVER_FILES` et `ACTUAL_USER_FILES` pointent Actual vers le montage `/data`, et le socle fusionne `environment_variables` par-dessus les valeurs du module. Par conséquent, une entrée portant l'un ou l'autre de ces noms déplace les données d'Actual vers l'emplacement indiqué — en dehors du compartiment si le chemin se situe hors de `/data`. `ACTUAL_TOKEN` provient du secret du Lab 3.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30` et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** découvrir ce que la sauvegarde planifiée du socle copie sur un module sans base de données, et apprendre à effectuer vous-même une copie des données d'Actual.

**Vous allez :** identifier le job de sauvegarde de fichiers et son planning · voir ce que fait `backup_retention_days` ici · comprendre l'effet d'un import ici · copier le compartiment `/data`.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver. (p. ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le compartiment de sauvegarde GCS. (p. ex., 7) |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'import de sauvegarde unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive. (p. ex., 'gcs') |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le compartiment de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (p. ex., 'tar') |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL, il ne crée donc aucun job `db-export`. Comme ce site dispose de son propre compartiment, il crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-storage` dans `files/storage/` du compartiment de sauvegardes `gcs-$SERVICE-backups` ; un site sans dossier sur le disque partagé n'obtient pas d'archive `backups/backup-<time>.tar.gz`, mais uniquement cette copie. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne possédant que des compartiments n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais purgée. `enable_backup_import = true` n'est plus refusé au moment du plan ; la fin de l'Étape 3 indique son rôle ici. `backup_source` et `backup_format` ne sont lus que lors d'un import, et `backup_uri` n'est pas transmis du tout au socle par `ActualBudget_CloudRun/main.tf` (le socle lit `backup_file`).

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Seul le paramètre de rétention du job de sauvegarde est modifié ; le service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde de fichiers, le plan la refusait (*"enable_backup_import = true requires database_type to be set to a valid database engine (not "NONE")."*). Désormais, l'update crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé ne possède pas d'archive, ce qui permet à `backup_file` de rester tel quel : le job recrée chaque compartiment à partir de `files/<bucket>/` du compartiment de sauvegardes du site, et ce uniquement lorsqu'aucun compartiment du site ne contient de fichier. Sur ce site en cours d'exécution, dont le compartiment contient des fichiers, l'opération s'arrête avec le message *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* (ou, si aucune sauvegarde n'a encore été exécutée, avec *"… holds no copy of a bucket of this site, so there is nothing to restore."*) et l'update échoue. Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` du compartiment de sauvegardes de l'ancien site dans le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis effectuez un update avec `deploy_application = true` et `enable_backup_import = true`. Reportez-vous à la section *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur ActualBudget. La configuration "sans base de données" est validée sur `App_CloudRun`.*

**Protéger vos budgets.** Tout ce qu'Actual stocke se trouve dans `gcs-$SERVICE-storage`, une copie de ce compartiment constitue donc une sauvegarde complète. Effectuez-en une pendant que personne ne modifie les données :

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://gcs-$SERVICE-backups/manual-$(date +%Y%m%d)/"
gcloud storage ls "gs://gcs-$SERVICE-backups/"
```

Actual permet également d'exporter un budget unique depuis sa propre page de paramètres (*Export data*), que vous pouvez importer dans n'importe quel serveur Actual. *Comportement du produit, non testé ici.* Le Lab 13 présente la copie de compartiment sous forme de job planifié.

#### Points de vigilance {#watch-out-for-5}

- `backup_retention_days` s'applique uniquement aux archives du job de sauvegarde dans `backups/` : une copie que vous placez vous-même dans le compartiment de sauvegardes n'est jamais supprimée par celui-ci. Effectuez une copie ailleurs pour une conservation à long terme.
- Le compartiment de sauvegardes et le compartiment de stockage sont tous deux supprimés lors de la suppression du déploiement (`force_destroy`). Téléchargez une copie avant de tout détruire.
- Une copie effectuée pendant qu'Actual écrit des données peut capturer un fichier SQLite au milieu d'une mise à jour ; réalisez-la lorsque l'application est inactive.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire sur le service, observer ses effets, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses dépendances · observer une protection à l'étape du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging, puis prod.
**Durée :** 20 min (Autorisation binaire) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portée `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (par ex. 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Token d'accès personnel (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application Cloud Build GitHub. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline géré Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique l'exige via des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **non transmis** par
`ActualBudget_CloudRun/main.tf`, la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique donc quel que soit votre
choix ; l'autorisation binaire est enregistrée sur le service, mais rien n'est bloqué.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans redéployer : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *L'autorisation binaire a été vérifiée sur `App_CloudRun` ; le pipeline GitHub relève d'une configuration externe et ne fait pas partie de cet enregistrement.*

ActualBudget est déjà construit à partir d'un Dockerfile (l'enveloppe légère dans la
configuration d'ActualBudget), un dépôt contenant ce Dockerfile suffit donc pour que le déclencheur lance le build.

#### Pour aller plus loin {#explore-further-5}

- **Protection (Guard rail).** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : l'opération échoue lors du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris pour les retours arrière (rollbacks).
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service et ses propres jobs. Il n'a pas été vérifié si chaque étape obtient son propre montage de bucket `/data` sur ActualBudget ; vérifiez les volumes des services d'étape avant d'y saisir de vraies données.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestataire et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données, et que le module les refuse
> plutôt que de ne rien faire en silence.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · découvrir le rôle des deux champs
NFS renseignés dans ce groupe.
**Durée :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à ActualBudget (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Non applicable à ActualBudget. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Non applicable à ActualBudget. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root. Non applicable à ActualBudget. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (par ex. 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet, le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. ActualBudget n'en a pas — ses données se trouvent dans des fichiers SQLite sur le point de montage `/data`.

Les deux champs NFS de ce groupe sont associés au lab 11 : `nfs_instance_name` cible une VM de serveur
NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP, et `nfs_instance_base_name`
nomme une VM NFS intégrée dans un déploiement isolé. Tous deux sont transmis au socle, mais ne sont
lus que lorsque `enable_nfs = true` est activé, ce que ne fait pas ActualBudget.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to
a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu
uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement indique l'échec du plan et montre que le service continue de desservir sa révision actuelle
(`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → 200). *La protection réside dans la validation du
socle ; l'absence de base de données est confirmée sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer ActualBudget derrière un équilibreur de charge HTTPS global doté d'un pare-feu
> d'application web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder
à Actual sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle
de transmission globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée devant un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages d'adresses IP CIDR autorisées pour l'accès administratif. (par ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste de noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. (par ex. ['actualbudget.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (par ex. true)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définir à 0 pour désactiver. (par ex. 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transmission) et à une modification du trafic entrant sur le service. L'apply prend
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

# ActualBudget through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage fondé sur le taux, et les deux
URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur ActualBudget. L'enregistrement de test du 2026-08-15 a appliqué les champs de rétention d'images de ce groupe sur ActualBudget (`max_images_to_retain = 4`, `delete_untagged_images = false`, `image_retention_days = 14`) et a réussi ; Cloud Armor lui-même a été ignoré car externe.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `budget.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["budget.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200
  jusqu'à ce que ce soit le cas. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur et tout client Actual vers le nom d'hôte de l'équilibreur de charge une fois Cloud Armor activé ;
  l'URL `run.app` est fermée.
- Les règles OWASP inspectent le corps des requêtes ; une synchronisation ou un import de budget signalé par le WAF renvoie 403.
  Si la synchronisation commence à échouer, consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée. *Non
  testé sur ActualBudget.*
- Le module ne définit aucune politique de mise en cache CDN propre ; les valeurs par défaut de Cloud CDN déterminent ce qui est mis en cache.
  Vérifiez les en-têtes ci-dessus lors d'une requête de synchronisation avant de compter sur le CDN pour Actual.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer
  l'Artifact Registry partagé qui appartient à Services_GCP (voir le tableau).
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et remet le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** relire le point de montage GCS Fuse qui contient chaque budget, ajouter un bucket et un deuxième
> montage sans le perdre, et prouver que les données d'Actual survit à une nouvelle révision.

**Vous allez :** lire le montage `/data` depuis la révision · ajouter un bucket et un deuxième montage
GCS Fuse à côté · effectuer une écriture → une nouvelle révision → une relecture.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage ActualBudget est créé automatiquement. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex. '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers via GCS Fuse. Le bucket de stockage ActualBudget est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

**Comment ActualBudget utilise ce groupe.** La configuration d'ActualBudget ajoute le bucket
`gcs-$SERVICE-storage` (via la propre liste de buckets du module, de sorte qu'il existe peu importe ce que vous mettez dans
`storage_buckets`) et un volume GCS Fuse nommé `storage` monté sur **`/data`**. Actual écrit sa
base de données de comptes dans `/data/server-files` et chaque budget dans `/data/user-files`.

**Vos entrées `gcs_volumes` sont ajoutées au montage `/data`.** Le socle combine votre liste
et celle du module par `name`. Seule une entrée nommée `storage` remplace le montage du module, n'utilisez donc pas
ce nom : avec un autre chemin, Actual démarrerait sur le disque vide du conteneur. *Lu depuis
le code.*

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "lab-files"
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab-files` et une nouvelle révision avec les deux volumes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"
# expect gcs-$SERVICE-storage at /data and gcs-$SERVICE-lab-files at /mnt/lab-files
```

**Écriture → nouvelle révision → relecture.** Dans Actual, ajoutez une transaction à un budget. Forcez ensuite une nouvelle
révision et relisez-la :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reconnectez-vous avec le mot de passe du serveur et ouvrez le budget : la transaction doit toujours être présente,
et `gcloud storage ls -r "gs://gcs-$SERVICE-storage/user-files/"` affiche les fichiers du budget. (La
**mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.) *Montages GCS Fuse
vérifiés sur `Odoo_CloudRun` ; sur ActualBudget,
un test antérieur (2026-09-12) a prouvé que le mot de passe du serveur survit à une nouvelle révision forcée — une transaction
dans un fichier de budget ne faisait pas partie de ce test.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.
- `enable_nfs = true` monterait le partage NFS partagé sur `nfs_mount_path` (`/mnt/nfs`), ce
  qu'Actual n'utilise pas. Pointer les données d'Actual vers NFS au lieu de GCS Fuse n'est *pas testé et n'est
  pas pris en charge par ce module*.

#### Points de vigilance {#watch-out-for-8}

- **Ne nommez pas une entrée `gcs_volumes` de nom `storage`** (ci-dessus). Si vous l'avez fait, les données sont en sécurité dans le
  bucket ; la suppression de l'entrée rétablit le montage `/data` lors de la révision suivante.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut). Le bucket `storage` est ajouté par le module lui-même et n'est pas affecté.
- GCS Fuse ne prend pas en charge le verrouillage par plage d'octets. Avec `max_instance_count = 1`, il y a un seul rédacteur ; n'ajoutez pas
  de montage vers lequel un deuxième service écrit dans les mêmes fichiers simultanément.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []     # the module's own /data mount stays
```

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » du module et les règles de cohérence qui l'encadrent.

**Vous allez :** confirmer l'absence de base de données Cloud SQL ou de proxy · voir le plan refuser la rotation · apprendre quels champs de ce groupe n'ont aucun effet sur ce module.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Non référencé — ActualBudget n'a pas de base de données SQL ; database_type est défini sur NONE par ActualBudget_Common. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — ActualBudget n'a pas de base de données SQL. Transmis au socle pour raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie la rotation automatisée des mots de passe de base de données. Non applicable — ActualBudget n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — ActualBudget n'a pas de base de données SQL. (ex. : 90) |

**Ce qui s'applique ici.** La configuration d'ActualBudget fixe `database_type = "NONE"`, et le socle récupère le type de base de données depuis la configuration de l'application, et non depuis le formulaire : le champ `database_type` est transmis mais ignoré, sa modification ne provisionne donc rien (le même comportement a été observé sur AdGuardHome_CloudRun lors d'un test précédent). Sans base de données, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données. `database_password_length` ne modifie donc rien (son avertissement décrit une base de données que ce module ne possède pas), et `rotation_propagation_delay_sec` n'est lu que lors d'une rotation. Le proxy Cloud SQL est désactivé dans le wrapper lui-même (`enable_cloudsql_volume = false` dans `ActualBudget_CloudRun/main.tf`).

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez ceci et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour (Update)**. L'opération échoue au stade du plan avec le message *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* ; rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

Le service intègre bien `DB_NAME` et `DB_USER` (tous deux correspondant au nom du service), `DB_PORT = "0"` ainsi qu'un champ `DB_HOST` vide : le socle les injecte quel que soit le type de base de données (mesuré sur AdGuardHome_CloudRun lors d'un test précédent). Actual ne les lit pas. *`database_type = "NONE"` avec `enable_cloudsql_volume = false` a été vérifié sur `App_CloudRun` ; non retesté sur ActualBudget.*

#### Points de vigilance {#watch-out-for-9}

- La règle de validation lit le champ `database_type` du formulaire. Lui attribuer un moteur permettrait à la rotation de passer sa vérification au moment du plan alors que le socle ne provisionne toujours aucune base de données ; laissez-le sur `NONE`.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et périodiques aux côtés d'ActualBudget.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui monte le bucket `/data` et en rapporte la taille · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Cloud Run exécutés pendant le déploiement. ActualBudget ne requiert aucun job d'initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou des tâches de migration. |
| `cron_jobs` | `[]` | Yes | Tâches planifiées récurrentes déployées en tant que Cloud Run jobs. (ex. : pour des sauvegardes de répertoires de données ou des tâches de maintenance). |

ActualBudget n'a **pas de job d'initialisation par défaut** — `actual-server` crée ses fichiers au premier démarrage —, il n'y a donc rien à redéfinir. Les jobs s'exécutent en tant que Cloud Run Jobs séparés ; ils peuvent monter le même volume `storage` (`mount_gcs_volumes = ["storage"]`) mais ne doivent y lire que lorsque le service est en cours d'exécution, SQLite sur GCS Fuse ne gérant pas le verrouillage entre les deux.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First lab job"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab first job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },        # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab second job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "data-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /data/server-files /data/user-files && ls /data/user-files"]
  mount_gcs_volumes = ["storage"]                         # the module's /data volume, by name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-size` ainsi que le déclencheur Cloud Scheduler, et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-data-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-data-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-data-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # sizes and the budget directories
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED` avec votre expression cron ; l'exécution manuelle journalise les tailles des deux répertoires de données. *Vérifié sur `Odoo_CloudRun` (ordonnancement des jobs du Lab 13 et planificateur) ; non retesté sur ActualBudget.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et appliquez à nouveau : le job du planificateur devient `PAUSED`.
- Transformez le job cron en une copie nocturne du bucket de données (Lab 7) à l'aide de `image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim"` et `args = ["gcloud storage cp -r gs://<storage-bucket>/* gs://<backups-bucket>/nightly/"]` (noms de buckets littéraux — Cloud Run ne développe pas `$(VAR)`). *Code uniquement.*

#### Points de vigilance {#watch-out-for-10}

- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.
- `mount_gcs_volumes` nomme un volume issu de la liste des volumes GCS du service. Le volume `storage` du module reste dans cette liste lorsque vous ajoutez le vôtre au Lab 11.
- N'écrivez pas dans `/data` depuis un job pendant que le service est en cours d'exécution.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes d'ActualBudget, voir quels champs de sonde sont actifs, puis ajouter un test de disponibilité et votre propre alerte.

**Vous allez :** lire les sondes actives · ajouter un test de disponibilité sur `/` · ajouter une alerte sur le volume de requêtes · voir quels champs de sonde sont inactifs.
**Temps :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage Cloud Run. ActualBudget répond sur / une fois entièrement prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité Cloud Run. actual-server répond GET / avec un code 200 dès que son serveur HTTP est à l'écoute, / est donc utilisé comme chemin de vivacité. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Yes | Configuration alternative de la sonde de vivacité. Utilise / (point de terminaison de vivacité dédié d'ActualBudget). |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service ActualBudget. |
| `alert_policies` | `[]` | Yes | Règles d'alerte basées sur des seuils de métriques notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes actives proviennent de `startup_probe` et `liveness_probe`**, que la configuration d'ActualBudget transmet au socle :

- `startup_probe` — **HTTP** `GET /`, délai initial de 15 s, toutes les 10 s, jusqu'à 10 échecs.
- `liveness_probe` — **HTTP** `GET /`, délai initial de 30 s, toutes les 30 s, 3 échecs.

`startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle utilise à la place les sondes de la configuration de l'application ; leur modification n'a donc aucun effet sur la révision.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "actualbudget-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

`min_instance_count` vaut déjà 1, le test de disponibilité est donc créé (le socle l'ignore sur un service à mise à l'échelle à zéro).

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour (Update)**. Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte ; la révision reste inchangée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path / on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # / 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~actualbudget-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non retesté sur ActualBudget.*

#### Pour aller plus loin {#explore-further-9}

- Modifiez `health_check_config.path` en `/nope` et appliquez : la sonde de vivacité de la révision appelle toujours `/`. C'est la démonstration du champ inactif.
- `actual-server` répond également à `/health` avec un code 200 (observé via l'équilibreur de charge de la variante GKE lors d'un test précédent) ; l'un ou l'autre chemin convient pour un test de disponibilité.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, ce qui ferait échouer indéfiniment un test externe alors que le service est sain.
- Définir `min_instance_count = 0` (Lab 4) supprime le test de disponibilité lors de l'apply suivant — un test effectuant des requêtes sur un service à mise à l'échelle à zéro signalera soit qu'il est hors service pendant qu'il dort, soit le maintentera éveillé.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il en a été créé un.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont enregistrées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-10}

- Lisez les métadonnées du secret de la clé API (`gcloud secrets describe <the actualbudget-api-key secret> --project="$PROJECT"`) et trouvez l'entrée correspondante dans l'explorateur de journaux (Logs Explorer) — les entrées d'accès aux données n'existent que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-12}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

*Vérifié le `App_CloudRun`, journalisation d'audit et chemin d'évitement de VPC-SC ; non réexécuté sur ActualBudget.*

#### Rétablir {#revert-13}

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

2. **Mettez à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une
   modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez
   `max_instance_count = 1` (Lab 4).

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; l'image conteneur wrapper est reconstruite par Cloud Build et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~actualbudget" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # your jobs only
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage du -s "gs://gcs-$SERVICE-storage"                                                   # Actual's data
   ```

5. **Copiez le bucket de données avant d'effectuer des modifications risquées** (un changement de version, une modification du stockage, un
   démantèlement) — le Lab 7 présente la commande. Il n'y a pas de jobs de base de données à relancer.

6. **Surveillez les quotas régionaux.** Un service actif en permanence (always-on) monopolise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez l'échelle avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-data-size\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Recherchez dans les journaux du service `SQLITE`, `database is locked` ou `malformed` — les messages qu'un
   problème SQLite sur le montage GCS Fuse produirait.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes,
   la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur
   et de la mémoire. Le module crée des stratégies d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Stratégies (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journalisation (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur
du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
  journaux à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` (il doit être 5006) ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être jamais prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — la réponse de l'application, la 404 de Google (absence de `run.invoker` ou un chemin géré par le front-end comme `/healthz`), ou la 404 d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Les budgets ont disparu et seul le mot de passe généré fonctionne :** `/data` n'est pas monté. Vérifiez les montages de volumes de la révision (Tâche 2, étape 2) ; la cause habituelle est une entrée `gcs_volumes` personnelle nommée `storage` avec un autre chemin (Lab 11). Les données sont toujours dans `gcs-$SERVICE-storage`.
- **Le plan échoue avec « Setting ingress_settings = 'all' … without enable_api_key = true » :** la protection de trafic d'entrée public du module (Lab 5). Réactivez la clé ou restreignez le trafic d'entrée.
- **Le job d'initialisation a échoué :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Le test de disponibilité (uptime check) échoue sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/` (Lab 14). Aucun test de disponibilité du tout : `min_instance_count` a été abaissé à 0 (Lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière de protection (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant qu'un changement ne soit effectué (Labs 2, 5, 10).
- **La création ou la mise en miroir de l'image a échoué :** examinez l'historique de Cloud Build pour le journal
  du build défaillant sous Cloud Build → Historique (History). Un tag `application_version` inexistant échoue ici.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et
  assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière de protection activée, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de CPU Cloud Run régional est épuisé par les services actifs en permanence ; réduisez l'échelle des autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour les subtilités
spécifiques aux paramètres.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, le bucket de stockage **ainsi que tous les budgets qu'il contient** (`force_destroy`), le bucket de sauvegardes, le secret de la clé API, les jobs Cloud Run et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici. Téléchargez une copie de `gcs-$SERVICE-storage` au préalable si vous souhaitez conserver vos budgets.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Élément | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; inoffensif |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP serverless du service — patientez 20 à 30 minutes et relancez **Delete**.

---

### Remarques spécifiques à ActualBudget pour les tâches 3 à 6 {#actualbudget-specific-notes-for-tasks-36}

- **Vos données constituent le bucket.** `gcs-$SERVICE-storage` contient `server-files/` (la base de données du compte) et `user-files/` (un répertoire par budget). Une copie de ce bucket constitue une sauvegarde complète, et la suppression du déploiement le supprime.
- **Un seul rédacteur (writer).** Conservez `max_instance_count = 1` et évitez `traffic_split` ; tous deux ajouteraient une seconde instance écrivant dans les mêmes fichiers SQLite via GCS Fuse.
- **Premier accès.** Le mot de passe du serveur est généré et stocké dans Secret Manager (Tâche 2). Il est lu uniquement tant que le serveur n'a pas de mot de passe : modifier le secret par la suite ne modifie pas Actual.
- **Mot de passe de serveur oublié.** Non couvert par ce module ni testé ici ; la documentation d'Actual explique comment le réinitialiser, ce qui, sur ce déploiement, implique de modifier des fichiers dans le bucket de stockage — copiez d'abord le bucket.
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; le wrapper est re-buildé par Cloud Build.

## Annexe — Variables de liaison de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Bon nombre d'entre elles ne sont déclarées que pour refléter le socle : `ActualBudget_CloudRun/main.tf` ne les transmet pas, les modifier n'a donc aucun effet — ces lignes le signalent. Les alias `db_*_env_var_name` sont transmis, mais sans base de données, ils ne feraient que répéter les valeurs fictives `DB_*` décrites dans le Lab 12.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module (par ex., « ActualBudget Cloud Run : Déploie le serveur de finances personnelles Actual Budget sur Google Cloud Run. »). |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement (par ex., ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer quels indicateurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP à 1:1. create_redis et create_filestore_nfs doivent rester à false pour le parcours de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement (par ex., 50). |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Indique si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Impose le déploiement du module Services_GCP avant ce module. Lorsque cette option est activée, le déploiement échoue au stade du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur (runner) (par ex., 'deployer@my-project.iam.gserviceaccount.com'). |
| `enable_cloudsql_volume` | `false` | Oui | **Non transmis — `ActualBudget_CloudRun/main.tf` transmet `enable_cloudsql_volume = false` au socle quelle que soit la valeur définie ici.** Injecte un sidecar Cloud SQL Auth Proxy. ActualBudget n'utilise pas Cloud SQL. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application de Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de révisions Cloud Run à conserver. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin de socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run en plus de la variable standard CLOUDRUN_SERVICE_URL. Laissez vide pour n'injecter que CLOUDRUN_SERVICE_URL (par ex., 'NC_PUBLIC_URL'). |
| `additional_containers` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Conteneurs SIDECAR au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole autre que HTTP/loopback que la communication de service à service de Cloud Run ne peut pas acheminer, par ex. une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste de services Cloud Run supplémentaires déployés aux côtés de l'application principale. À utiliser pour les modèles de type sidecar tels qu'un service Redis, worker ou proxy dédié dont l'application principale dépend. L'URL de chaque service supplémentaire peut être injectée dans l'application principale en tant que variable d'environnement à l'aide de output_env_var_name. Exemple : [&#123; name = "worker", image = "my-worker:latest", port = 8080, output_env_var_name = "WORKER_URL" }]. |
| `application_database_name` | `"crappdb"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application sous la forme de la variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'app_db', 'crm_production'). REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application sous la forme de la variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'app_user', 'crm_svc'). REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de base de données. Les deux socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `application_description` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme (par ex., 'API Backend pour l'application mobile'). |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module génère lui-même `gs://gcs-$SERVICE-backups/<file>`. |
| `container_build_config` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Configuration de build pour Cloud Build lorsque container_image_source vaut 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `container_image` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** URI complet de l'image de conteneur à déployer sur Cloud Run. Utilisé directement lorsque container_image_source vaut 'prebuilt', ou comme référence d'image de base lors de la mise en miroir (par ex., 'us-docker.pkg.dev/cloudrun/container/hello', 'nginx:latest'). |
| `container_image_source` | `"custom"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Détermine la provenance de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement l'URI d'une image existante, ou 'custom' pour builder l'image à partir du code source à l'aide de Cloud Build (par ex., 'prebuilt' ou 'custom'). |
| `container_resources` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Limites de ressources CPU et mémoire pour le conteneur. cpu_limit accepte les millicores (par ex., '1000m' = 1 vCPU). memory_limit accepte les Mo (Mi) ou Go (Gi) (par ex., '512Mi', '2Gi'). Les requêtes (requests) sont facultatives et prennent par défaut les valeurs des limites. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi" }. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (le même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des plugins MySQL répertoriés dans mysql_plugins une fois la base de données approvisionnée. S'applique uniquement lorsque database_type est une variante MySQL (par ex., 'MYSQL', 'MYSQL_8_4'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (valide que database_type est une variante MySQL lorsqu'il est défini sur true). L'installation des plugins est injectée à partir de la configuration du module d'application lorsque ce module de socle est appelé à partir d'un wrapper ; la définition de cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet. |
| `enable_postgres_extensions` | `false` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des extensions PostgreSQL répertoriées dans postgres_extensions une fois la base de données approvisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (par ex., 'POSTGRES', 'POSTGRES_17'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (valide que database_type est une variante PostgreSQL lorsqu'il est défini sur true). La liste des extensions et l'indicateur d'activation sont injectés à partir de la configuration du module d'application lorsque ce module de socle est appelé à partir d'un wrapper tel que Django_CloudRun ; la définition de cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet. |
| `enable_redis` | `false` | Oui | **Non transmis — `ActualBudget_CloudRun/main.tf` transmet `enable_redis = false` au socle quelle que soit la valeur définie ici.** ActualBudget n'utilise pas Redis. |
| `job_execution_wait_timeout` | `900` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'interrompre l'opération. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se suspendre jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur les durées de délai d'expiration de la tâche du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Obligatoire lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom du volume Kubernetes/Cloud Run utilisé pour le montage NFS. À remplacer lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct (par ex., 'nfs-data-volume', 'nfs-media-volume'). |
| `postgres_extensions` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Remplacement du CIDR du sous-réseau primaire VPC intégré. Lorsqu'il est vide (par défaut), le socle déduit un /24 unique par déploiement à partir de l'ID de déploiement aléatoire. Définissez-le sur la valeur précédemment appliquée (par ex., '10.200.0.0/24') sur les déploiements existants pour éviter le remplacement de ressources. |
| `redis_auth` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que cette variable est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'elle est définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis vaut true. Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS (par ex., '10.0.0.5', 'redis.internal.example.com'). |
| `redis_port` | `"6379"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Port TCP du serveur Redis injecté en tant que variable d'environnement REDIS_PORT. Utilisé uniquement lorsque enable_redis vaut true (par ex., '6379'). |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base pour l'instance Cloud SQL intégrée créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité entre les déploiements (par ex., 'app-sql'). |
| `sql_instance_name` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou pour utiliser l'instance intégrée créée par ce déploiement. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter ActualBudget avec son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, épingler `application_version`, tracer la nouvelle image et la nouvelle révision, et observer l'effet réel de l'indicateur de clé d'API |
| Lab 4 — Exécution et passage à l'échelle | Dimensionner le CPU et la mémoire, comprendre pourquoi ActualBudget exécute exactement une instance, et libeller le service |
| Lab 5 — Ingrès, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app`, observer la protection par clé d'API sur les ingrès publics, et placer la connexion Google en amont d'Actual |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et libeller/annoter le service |
| Lab 7 — Sauvegarde et maintenance | Voir ce que copie la sauvegarde planifiée lorsqu'il n'y a pas de base de données, et découvrir comment extraire les données d'Actual de son bucket |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur ActualBudget, qui ne possède pas de base de données SQL |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer ActualBudget derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Relire le montage `/data`, ajouter un bucket et un second montage GCS Fuse sans le perdre, et prouver que les données d'Actual survivent à une nouvelle révision |
| Lab 12 — Back-end de base de données | Comprendre la configuration « sans base de données » d'ActualBudget et les gardes-fous au moment du plan qui garantissent sa cohérence |
| Lab 13 — Jobs et tâches planifiées | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui rapporte la taille du point de montage des données |
| Lab 14 — Observabilité et santé | Lire les sondes d'ActualBudget, voir quels champs de sonde sont dynamiques, et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 23 — VPC Service Controls et journaux d'audit | Activer la journalisation d'audit détaillée et tenter de mettre en place un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
